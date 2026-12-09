#!/usr/bin/env powershell
<#
  snapshot-diff.ps1 - 比对两个快照批次, 或者从某个批次还原

  为什么要有它: snapshot.ps1 只回答"当时是什么". 要回答"改了什么 / 怎么退回去",
  还差这一半. 它不提供逐行 diff (那是 git 的活), 提供的是**文件级**的改动清单 +
  一键还原.

  用法:
    # 比对 (B 默认取 CURRENT.txt)
    powershell -File tools/dev/snapshot-diff.ps1 -A 20261210-045433-baseline

    # 指定两边
    powershell -File tools/dev/snapshot-diff.ps1 -A <批次A> -B <批次B>

    # 还原 (会先自动打一份还原前快照, 再覆盖)
    powershell -File tools/dev/snapshot-diff.ps1 -Restore <批次名>

    # 只看历史批次
    powershell -File tools/dev/snapshot-diff.ps1 -List

  退出码: 0 = 无差异 / 1 = 有差异 / 2 = 参数或环境错误.
  还原另算: 0 = 成功, 非 0 = 失败.
#>
[CmdletBinding()]
param(
  [string]$A,
  [string]$B,
  [string]$Restore,
  [switch]$List
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$BackupRoot = Join-Path $RepoRoot 'backup'

function Read-Manifest([string]$batchName) {
  $dir = Join-Path $BackupRoot $batchName
  $mf = Join-Path $dir 'MANIFEST.json'
  if (-not (Test-Path -LiteralPath $mf)) {
    throw "批次没有 MANIFEST.json: $dir"
  }
  return (Get-Content -LiteralPath $mf -Raw | ConvertFrom-Json)
}

function Get-CurrentBatch {
  $p = Join-Path $BackupRoot 'CURRENT.txt'
  if (-not (Test-Path -LiteralPath $p)) { throw '没有 backup/CURRENT.txt; 先跑 snapshot.ps1' }
  return (Get-Content -LiteralPath $p -Raw).Trim()
}

# ---------------------------------------------------------------- List
if ($List) {
  $batches = Get-ChildItem -LiteralPath $BackupRoot -Directory |
    Where-Object { Test-Path (Join-Path $_.FullName 'MANIFEST.json') } |
    Sort-Object Name -Descending
  if (-not $batches) { Write-Host '还没有任何机器快照.'; exit 0 }
  $cur = $null
  try { $cur = Get-CurrentBatch } catch { }
  Write-Host ''
  Write-Host '机器快照 (带 MANIFEST.json 的):'
  foreach ($d in $batches) {
    $m = Read-Manifest $d.Name
    $mark = if ($d.Name -eq $cur) { ' <- CURRENT' } else { '' }
    $kb = '{0,9:N1}' -f ($m.totalBytes / 1KB)
    Write-Host ("  {0}  {1} 文件 {2} KB{3}" -f $d.Name, $m.fileCount, $kb, $mark)
  }
  # 人写的过程存档 (没有 MANIFEST.json) 也列出来, 免得被误认为丢了
  $hand = Get-ChildItem -LiteralPath $BackupRoot -Directory |
    Where-Object { -not (Test-Path (Join-Path $_.FullName 'MANIFEST.json')) } |
    Sort-Object Name
  if ($hand) {
    Write-Host ''
    Write-Host '人工过程存档 (无 MANIFEST, 不由本脚本管理):'
    foreach ($d in $hand) { Write-Host ("  {0}" -f $d.Name) }
  }
  Write-Host ''
  exit 0
}

# ---------------------------------------------------------------- Restore
if ($Restore) {
  $m = Read-Manifest $Restore
  $srcDir = Join-Path (Join-Path $BackupRoot $Restore) 'pre-change'
  if (-not (Test-Path -LiteralPath $srcDir)) { throw "批次没有 pre-change/: $srcDir" }

  Write-Host ''
  Write-Host "准备从 $Restore 还原 $($m.fileCount) 个文件." -ForegroundColor Yellow
  Write-Host '还原之前先给当前状态打一份快照 (label=pre-restore), 这样这一步本身也是可退的.'
  & (Join-Path $PSScriptRoot 'snapshot.ps1') -Label 'pre-restore' | Out-Null

  $restored = 0
  $skipped = @()
  foreach ($f in $m.files) {
    $src = Join-Path $srcDir ($f.path -replace '/', '\')
    $dst = Join-Path $RepoRoot ($f.path -replace '/', '\')
    if (-not (Test-Path -LiteralPath $src)) {
      Write-Host "  [缺失] $($f.path)  (快照里没有这个文件, 跳过)" -ForegroundColor DarkYellow
      continue
    }
    $dstDir = Split-Path $dst -Parent
    if (-not (Test-Path $dstDir)) { New-Item -ItemType Directory -Force -Path $dstDir | Out-Null }
    # 文件被占用就记下来继续, 不要中途抛错终止.
    # 实测: tools/everything/Everything64.dll 在服务跑着时被 node 加载, 复制会 IOException.
    # 这种"部分还原"必须让用户看清楚, 否则会以为整批都还原了.
    try {
      Copy-Item -LiteralPath $src -Destination $dst -Force
    } catch {
      $skipped += $f.path
      Write-Host "  [占用] $($f.path)  被别的进程锁着, 未还原" -ForegroundColor DarkYellow
      continue
    }
    $now = (Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash.ToLower()
    if ($now -eq $f.sha256) { $restored++ }
    else { Write-Host "  [哈希不符] $($f.path)" -ForegroundColor Red }
  }
  Write-Host ''
  Write-Host "已还原 $restored / $($m.fileCount) 个文件." -ForegroundColor Green
  if ($skipped.Count) {
    Write-Host ''
    Write-Host "以下文件因被占用而未还原 ($($skipped.Count)):" -ForegroundColor Yellow
    foreach ($p in $skipped) { Write-Host "  ! $p" }
    Write-Host '关掉服务 (托盘 -> 退出) 再跑一次, 或者只关心源码的话可以忽略 (它们跑起来时本来就不该被替换).'
  }
  Write-Host '提醒: 这个脚本只覆盖文件内容, 不会删除"还原之后才新增的文件". 新增文件要自己清.'
  exit 0
}

# ---------------------------------------------------------------- Diff
if (-not $A) { throw '要么给 -A (可再给 -B), 要么给 -Restore <批次>, 要么给 -List' }
if (-not $B) { $B = Get-CurrentBatch }

$ma = Read-Manifest $A
$mb = Read-Manifest $B

# 按 path 建索引
$mapA = @{}
foreach ($f in $ma.files) { $mapA[$f.path] = $f.sha256 }
$mapB = @{}
foreach ($f in $mb.files) { $mapB[$f.path] = $f.sha256 }

$onlyA = @($mapA.Keys | Where-Object { -not $mapB.ContainsKey($_) } | Sort-Object)
$onlyB = @($mapB.Keys | Where-Object { -not $mapA.ContainsKey($_) } | Sort-Object)
$changed = @($mapA.Keys | Where-Object { $mapB.ContainsKey($_) -and $mapA[$_] -ne $mapB[$_] } | Sort-Object)
$same = @($mapA.Keys | Where-Object { $mapB.ContainsKey($_) -and $mapA[$_] -eq $mapB[$_] } | Sort-Object)

Write-Host ''
Write-Host "A = $A  ($($ma.createdAt))"
Write-Host "B = $B  ($($mb.createdAt))"
Write-Host ''

if ($changed.Count) {
  Write-Host "改动的文件 ($($changed.Count)):" -ForegroundColor Yellow
  foreach ($p in $changed) {
    $shortA = $mapA[$p].Substring(0, 12)
    $shortB = $mapB[$p].Substring(0, 12)
    Write-Host "  ~ $p   $shortA -> $shortB"
  }
}
if ($onlyA.Count) {
  Write-Host "只在 A 里有 ($($onlyA.Count)):  B 里被删了" -ForegroundColor Red
  foreach ($p in $onlyA) { Write-Host "  - $p" }
}
if ($onlyB.Count) {
  Write-Host "只在 B 里有 ($($onlyB.Count)):  A 之后新增的" -ForegroundColor Green
  foreach ($p in $onlyB) { Write-Host "  + $p" }
}
if (-not ($changed.Count -or $onlyA.Count -or $onlyB.Count)) {
  Write-Host "两边完全一致 ($($same.Count) 个文件)." -ForegroundColor Green
  Write-Host ''
  exit 0
}

Write-Host ''
Write-Host "未变: $($same.Count) 个"
Write-Host ''
Write-Host '这只是文件级清单. 逐行 diff 需要 git; 见桌面文档里"风险二: 无版本控制"一节.'
exit 1
