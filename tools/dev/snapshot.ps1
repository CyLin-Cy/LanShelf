#!/usr/bin/env pwsh
<#
  snapshot.ps1 - 给 LanShelf 打一份可回滚的快照

  为什么要有它: 这个项目 2026-12-10 起已由 git 接管版本控制, 但 git 只覆盖
  12-10 之后的改动; 11 月那批批次仍是"改坏了能退回哪"的唯一答案.
  而 backup/ 里 16 个批次只有 2 个含 server.js 副本, 日期跨度只有 4 天. 也就是说
  "改坏了能退回哪"一直是个凭记忆回答的问题. 这个脚本把那个问题变成"跑一条命令".

  和 backup/ 既有批次的关系: 不替代, 只补齐它们缺的部分. 既有批次是"人写的过程存档"
  (带 plan/ evidence/ EXECUTION-REPORT.md), 这个是"机器写的文件内容快照"(带哈希清单).
  两者共存, CURRENT.txt 指向最近一次机器快照.

  用法:
    pwsh tools/dev/snapshot.ps1 -Label baseline
    pwsh tools/dev/snapshot.ps1 -Label 改动描述 -Keep 5

  产物:
    backup/<YYYYMMDD-HHMMSS>-<Label>/
      pre-change/        源文件副本 (结构同项目)
      MANIFEST.sha256    sha256sum 格式, 可被 certutil / 外部工具校验
      MANIFEST.json      结构化清单
    backup/CURRENT.txt   一行: <批次目录名>

  注意: 这是**改之前**做的. 不是改完补一份.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Label,
  [int]$Keep = 0
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$BackupRoot = Join-Path $RepoRoot 'backup'

# 要快照的文件. 硬编码而不是递归整个项目, 理由与 test/fwlint.mjs 的 SKIP_DIRS 一致:
# backup/ logs/ test-manual/ node_modules/ 自己就是历史或产物, 不该进快照.
# 这份清单要覆盖"改坏了会导致程序跑不起来或行为变了"的全部文件.
$Targets = @(
  'server.js'
  'public\index.html'
  'public\favicon.svg'
  'public\cue-preview.mp4'
  'public\cue-preview.vtt'
  'tray.ps1'
  'package.json'
  'README.md'
  'tools\thumb.ps1'
  'tools\everything\ev-helper.ps1'
  'tools\everything\Everything64.dll'
)

function Get-RelPath([string]$abs) {
  return $abs.Substring($RepoRoot.Length).TrimStart('\', '/')
}

# ---- 1. 收文件并算哈希 ----
$files = @()
foreach ($rel in $Targets) {
  $abs = Join-Path $RepoRoot $rel
  if (-not (Test-Path -LiteralPath $abs)) {
    Write-Host "  [跳过] $rel  (不存在)" -ForegroundColor DarkYellow
    continue
  }
  $item = Get-Item -LiteralPath $abs
  $hash = (Get-FileHash -LiteralPath $abs -Algorithm SHA256).Hash.ToLower()
  $files += [pscustomobject]@{
    path    = ($rel -replace '\\', '/')
    abs     = $abs
    bytes   = $item.Length
    mtimeMs = [int64]($item.LastWriteTimeUtc - [datetime]'1970-01-01').TotalMilliseconds
    sha256  = $hash
  }
}

if ($files.Count -eq 0) {
  throw "一个文件都没找到, 检查 RepoRoot=$RepoRoot"
}

# ---- 2. 建批次目录 ----
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$safeLabel = ($Label -replace '[\\/:*?"<>|]', '-').Trim()
if (-not $safeLabel) { $safeLabel = 'snapshot' }
$batchName = "$stamp-$safeLabel"
$batchDir = Join-Path $BackupRoot $batchName

New-Item -ItemType Directory -Force -Path (Join-Path $batchDir 'pre-change') | Out-Null

# ---- 3. 复制 (保留相对结构) ----
foreach ($f in $files) {
  $dst = Join-Path $batchDir ('pre-change\' + ($f.path -replace '/', '\'))
  $dstDir = Split-Path $dst -Parent
  if (-not (Test-Path $dstDir)) { New-Item -ItemType Directory -Force -Path $dstDir | Out-Null }
  Copy-Item -LiteralPath $f.abs -Destination $dst -Force
}

# ---- 4. 清单 ----
$shaLines = foreach ($f in $files) { "$($f.sha256)  $($f.path)" }
Set-Content -LiteralPath (Join-Path $batchDir 'MANIFEST.sha256') -Value $shaLines -Encoding utf8 -NoNewline:$false

$manifest = [ordered]@{
  batch     = $batchName
  label     = $Label
  createdAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
  repoRoot  = $RepoRoot
  fileCount = $files.Count
  totalBytes = ($files | Measure-Object -Property bytes -Sum).Sum
  files     = @($files | ForEach-Object {
      [ordered]@{ path = $_.path; bytes = $_.bytes; mtimeMs = $_.mtimeMs; sha256 = $_.sha256 }
    })
}
Set-Content -LiteralPath (Join-Path $batchDir 'MANIFEST.json') `
  -Value ($manifest | ConvertTo-Json -Depth 6) -Encoding utf8

# ---- 5. CURRENT.txt ----
Set-Content -LiteralPath (Join-Path $BackupRoot 'CURRENT.txt') -Value $batchName -Encoding utf8

# ---- 6. 报告 ----
$totalKB = [math]::Round(($manifest.totalBytes / 1KB), 1)
Write-Host ''
Write-Host "批次: $batchName" -ForegroundColor Green
Write-Host "文件: $($files.Count) 个, 合计 $totalKB KB"
Write-Host "位置: $batchDir"
Write-Host ''
foreach ($f in $files) {
  $kb = '{0,9:N1}' -f ($f.bytes / 1KB)
  Write-Host ("  {0}  {1}  {2}" -f $f.sha256.Substring(0, 12), $kb, $f.path)
}

# ---- 7. 可选: 只保留最近 N 份 ----
if ($Keep -gt 0) {
  # 只数"机器快照" (带 MANIFEST.json 的), 不动人写的过程存档.
  $batches = Get-ChildItem -LiteralPath $BackupRoot -Directory |
    Where-Object { Test-Path (Join-Path $_.FullName 'MANIFEST.json') } |
    Sort-Object LastWriteTime -Descending
  if ($batches.Count -gt $Keep) {
    $drop = $batches | Select-Object -Skip $Keep
    foreach ($d in $drop) {
      Write-Host "  清理旧快照: $($d.Name)" -ForegroundColor DarkYellow
      Remove-Item -LiteralPath $d.FullName -Recurse -Force
    }
  }
}

Write-Host ''
Write-Host 'CURRENT.txt 已指向这个批次. 回滚方式见 snapshot-diff.ps1 的 -Restore 说明.'
