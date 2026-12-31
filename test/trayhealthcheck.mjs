/* 托盘健康探活体检 (2026-12-15 建, 第 3 步).

   钉住 2026-12-15 第 3 步 (见 test/定案-优雅关闭与健康检查-2026-12-15.md):
   1  默认值: 间隔 30s, 短超时 3s, 连续失败阈值 3; 环境变量可覆盖 (下限保护).
   2  状态机 (Health-OnProbeResult -> Health-Decide, 从 tray.ps1 原文 dot-source, 注入桩):
      ok 清零; 端口通 + 本托盘拉起 + HTTP 失败 才计数; 第 3 次失败 -> 走重启钩子;
      端口不通不计数; 非本托盘的服务不计数; 重启成功清零; 重启失败保留计数.
   3  真机链路: 把 tray.ps1 与 server.js 复制到临时目录 (托盘用 $PSScriptRoot 当 Root,
      日志/令牌/数据/缓存全落在临时目录, 不碰 8787 与仓库 logs/), 用 NODE_OPTIONS=--require
      预加载注入一个"到点让 event loop 死循环"的钩子 (仅在触发文件出现且存在时才挂起一次):
        A 正常阶段: tray.log 有"健康探活已启动"; 连续约 4 次探活无误报; diag.log 有
                    GET 200 /api/stats 请求行 (证明探活真到了服务端);
        B 卡死阶段: 写触发文件 -> node event loop 被占住, 端口仍通 (内核 backlog 接管握手),
                    但 HTTP 不应答 -> 托盘连续 3 次探活失败 -> tray.log 先有"探活连续 3 次失败
                    ... 自动重启服务", 随后有"探活触发的自动重启成功" -> 新 PID 在端口上应答
                    /api/stats 200 (真重启, 不是假日志);
        C 退出: TRAY_EXIT_AFTER_SECONDS 到点, 托盘退出并收走它拉起的 node, 端口释放.

   ⚠ 自起临时实例; 端口默认 8808 (THPORT 可覆盖), 与 8787 不同, 所以互斥体不冲突.
   用法: node test/trayhealthcheck.mjs                                            */
if (process.env.NODE_TEST_CONTEXT) {
  console.log('SKIP: 本套件需手动跑 (node test/' + 'trayhealthcheck.mjs' + '), 见 test/README.md 的"并行污染"一节');
  process.exit(0);
}

import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = Number(process.env.THPORT || 8808);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-trayhealth-'));
const app = path.join(tmp, 'app');
fs.mkdirSync(app, { recursive: true });
const logs = path.join(app, 'logs');
const lapp = path.join(tmp, 'lapp');
const trigger = path.join(tmp, 'hang-now');
const crashTrigger = path.join(tmp, 'crash-now');
const preload = path.join(tmp, 'hang-preload.cjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (cond) { pass++; console.log('  OK  ' + label + (extra === undefined ? '' : '  [' + extra + ']')); }
  else { fail++; console.log('  XX  ' + label + (extra === undefined ? '' : '  -> ' + extra)); }
};
const portBusy = (p) => new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: p });
  const done = (v) => { try { s.destroy(); } catch {} resolve(v); };
  s.setTimeout(400, () => done(false));
  s.on('connect', () => done(true));
  s.on('error', () => done(false));
});
function httpGet(p, pathname, headers = {}, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const r = net.connect({ host: '127.0.0.1', port: p }, () => {
      r.write(`GET ${pathname} HTTP/1.0\r\nHost: 127.0.0.1:${p}\r\nConnection: close\r\n` +
        Object.entries(headers).map(([k, v]) => k + ': ' + v + '\r\n').join('') + '\r\n');
    });
    let buf = '';
    r.setTimeout(timeoutMs, () => { r.destroy(); resolve({ status: 0, text: buf }); });
    r.on('data', (d) => { buf += d.toString('utf8'); });
    r.on('end', () => { const m = /^HTTP\/1\.[01] (\d+)/.exec(buf); resolve({ status: m ? Number(m[1]) : 0, text: buf }); });
    r.on('error', () => resolve({ status: 0, text: buf }));
  });
}
function httpPost(p, pathname, headers = {}, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const hdrs = Object.assign({ Host: `127.0.0.1:${p}`, Connection: 'close', 'Content-Length': '0' }, headers);
    const r = net.connect({ host: '127.0.0.1', port: p }, () => {
      r.write(`POST ${pathname} HTTP/1.0\r\n` +
        Object.entries(hdrs).map(([k, v]) => k + ': ' + v + '\r\n').join('') + '\r\n');
    });
    let buf = '';
    r.setTimeout(timeoutMs, () => { r.destroy(); resolve({ status: 0, text: buf }); });
    r.on('data', (d) => { buf += d.toString('utf8'); });
    r.on('end', () => { const m = /^HTTP\/1\.[01] (\d+)/.exec(buf); resolve({ status: m ? Number(m[1]) : 0, text: buf }); });
    r.on('error', () => resolve({ status: 0, text: buf }));
  });
}

const children = [];
const killTree = (pid) => { try { spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} };

try {
  /* ---------- 1. 单元: tray.ps1 函数区原文 + Windows PowerShell 5.1 ---------- */
  console.log('\n单元 (tray.ps1 原文 dot-source + 桩)');
  const traySrc = fs.readFileSync(path.join(ROOT, 'tray.ps1'), 'utf8');
  const cut = traySrc.indexOf('# ================================================================= 主流程');
  if (cut < 0) throw new Error('tray.ps1 找不到主流程标记');
  const headPath = path.join(tmp, 'tray-funcs.ps1');
  fs.writeFileSync(headPath, traySrc.slice(0, cut), 'utf8');
  /* T-20261216-09: 监督器已抽到 tray-supervisor.ps1, tray.ps1 的函数区用
     . (Join-Path $script:Root 'tray-supervisor.ps1') 载入它. 截出来的 head 落在 tmp,
     所以 $script:Root 就是 tmp, 必须把监督器文件一并放到 tmp 才能载入. */
  fs.copyFileSync(path.join(ROOT, 'tray-supervisor.ps1'), path.join(tmp, 'tray-supervisor.ps1'));
  const psTest = path.join(tmp, 'unit.ps1');
  const unit = [
    "$ErrorActionPreference = 'Stop'",
    "$p = '" + headPath.replace(/'/g, "''") + "'",
    ". $p",
    "$ErrorActionPreference = 'Stop'",
    "$script:LogDir = '" + logs.replace(/'/g, "''") + "'",
    "$script:TrayLog = Join-Path $script:LogDir 'tray.log'",
    "$script:Port = " + PORT,
    "function ok($c,$label){ if($c){ Write-Host ('OK ' + $label) } else { Write-Host ('XX ' + $label); exit 1 } }",
    /* 监督器段: 抽离后由 SupUi 注入 UI. 默认实现由 tray.ps1 的 head 给出, 这里换成记录桩,
       用来逐字核对气泡与消息框的参数, 以及探活定时器的创建参数. */
    "$script:UiCalls = New-Object System.Collections.ArrayList",
    "$script:SupUi = @{",
    "  Balloon = { param($ms,$title,$text,$icon) [void]$script:UiCalls.Add(@{ kind='balloon'; ms=$ms; title=$title; text=$text; icon=$icon }) }",
    "  Alert = { param($title,$text) [void]$script:UiCalls.Add(@{ kind='alert'; title=$title; text=$text }) }",
    "  NewTimer = { param($ms,$onTick) $t = [pscustomobject]@{ Interval=$ms; Started=$true; Stopped=$false; Disposed=$false; Tick=$onTick }; $t | Add-Member -MemberType ScriptMethod -Name Stop -Value { $this.Stopped = $true }; $t | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $this.Disposed = $true }; [void]$script:UiCalls.Add(@{ kind='timer'; ms=$ms; tick=[bool]$onTick; handle=$t }); return $t }",
    "  RestartBalloon = { [void]$script:UiCalls.Add(@{ kind='restartBalloon' }) }",
    "  OnRestartOk = { [void]$script:UiCalls.Add(@{ kind='onRestartOk' }) }",
    "}",
    "Remove-Item Env:HEALTH_INTERVAL_MS,Env:HEALTH_TIMEOUT_SEC,Env:HEALTH_FAIL_MAX -ErrorAction SilentlyContinue",
    "ok ((Get-HealthIntervalMs) -eq 30000) 'default interval 30000'",
    "ok ((Get-HealthTimeoutSec) -eq 3) 'default timeout 3'",
    "ok ((Get-HealthFailMax) -eq 3) 'default failmax 3'",
    "$env:HEALTH_INTERVAL_MS='250'; ok ((Get-HealthIntervalMs) -eq 250) 'env interval override 250'",
    "$env:HEALTH_INTERVAL_MS='10'; ok ((Get-HealthIntervalMs) -eq 30000) 'interval below 200 ignored'",
    "Remove-Item Env:HEALTH_INTERVAL_MS",
    "$env:HEALTH_TIMEOUT_SEC='1'; ok ((Get-HealthTimeoutSec) -eq 1) 'env timeout override 1'",
    "$env:HEALTH_FAIL_MAX='5'; ok ((Get-HealthFailMax) -eq 5) 'env failmax override 5'",
    "Remove-Item Env:HEALTH_TIMEOUT_SEC,Env:HEALTH_FAIL_MAX",
    "$script:HealthFailCount = 0; $script:HealthWasFailing = $false; $script:Owned = $true",
    "$script:TestBusy = $true",
    "function Test-PortBusy([int]$p) { return [bool]$script:TestBusy }",
    "$script:RestartCalls = 0",
    "$script:HealthRestartHook = { param($n) $script:RestartCalls++; return $true }",
    "$a = Health-OnProbeResult $true ''; ok ($a -eq 'ok' -and $script:HealthFailCount -eq 0) 'ok -> ok, count 0'",
    "$a = Health-OnProbeResult $false 'timeout'; ok ($a -eq 'fail' -and $script:HealthFailCount -eq 1) '1st fail -> fail, count 1'",
    "$a = Health-OnProbeResult $false 'timeout'; ok ($a -eq 'fail' -and $script:HealthFailCount -eq 2) '2nd fail -> fail, count 2'",
    "$script:TestBusy = $false; $a = Health-OnProbeResult $false 'refused'; ok ($a -eq 'ignore' -and $script:HealthFailCount -eq 2) 'port closed -> ignore, count unchanged'",
    "$script:TestBusy = $true; $script:Owned = $false; $a = Health-OnProbeResult $false 'timeout'; ok ($a -eq 'ignore' -and $script:HealthFailCount -eq 2) 'not owned -> ignore'",
    "$script:Owned = $true; $a = Health-OnProbeResult $false 'timeout'; ok ($a -eq 'restart' -and $script:RestartCalls -eq 1) '3rd fail -> restart, hook called once'",
    "ok ($script:HealthFailCount -eq 0) 'restart success resets count'",
    "$a = Health-OnProbeResult $false 'x'; $a2 = Health-OnProbeResult $true ''; ok ($a2 -eq 'ok' -and $script:HealthFailCount -eq 0) 'recovery ok resets count'",
    "$script:HealthFailCount = 2; $script:HealthRestartHook = { param($n) return $false }",
    "$a = Health-OnProbeResult $false 'timeout'; ok ($a -eq 'restart' -and $script:HealthFailCount -eq 3) 'restart failure keeps count'",
    /* ---- 1b. UI 注入点: 参数逐字核对 (T-20261216-09) ---- */
    "$script:UiCalls.Clear()",
    "$script:HealthFailCount = 2; $script:HealthRestartHook = { param($n) return $false }",
    "$script:Owned = $true; $script:TestBusy = $true; $null = Health-OnProbeResult $false 'timeout'",
    "$b = @($script:UiCalls | Where-Object { $_.kind -eq 'balloon' })",
    "ok ($b.Count -eq 1) 'restart 失败弹一次气泡'",
    "ok ($b[0].ms -eq 4000) 'restart 失败气泡时长 4000'",
    "ok ($b[0].title -eq 'Lan Shelf - 服务没有响应') 'restart 失败气泡标题逐字'",
    "ok ($b[0].text -eq ('连续 3 次探活失败, 自动重启没有成功. 详情见 logs\\tray.log.')) 'restart 失败气泡正文逐字 (含阈值与日志路径)'",
    "ok ($b[0].icon -eq 'Warning') 'restart 失败气泡图标 Warning'",
    "$script:UiCalls.Clear()",
    /* RestartBalloon 只在没有注入测试钩子时才走 (原代码就是 if (-not $script:HealthRestartHook)), 所以这里清掉钩子. */
    "$script:HealthRestartHook = $null; $script:Owned = $true; $script:TestBusy = $true; $script:HealthFailCount = 2",
    "function Restart-Server { return $true }",
    "$null = Health-OnProbeResult $false 'timeout'",
    "ok (@($script:UiCalls | Where-Object { $_.kind -eq 'restartBalloon' }).Count -eq 1) '自动重启成功走注入的 RestartBalloon (不是直接调 Show-RestartBalloon)'",
    "ok (@($script:UiCalls | Where-Object { $_.kind -eq 'balloon' }).Count -eq 0) '自动重启成功不弹失败气泡'",
    "$script:UiCalls.Clear(); $script:HealthRestartHook = { param($n) $script:Owned = $false; $script:Proc = $null; return $true }; $script:HealthFailCount = 2; $script:HealthWasFailing = $true; $script:Owned = $true; $script:TestBusy = $true",
    "$a = Health-OnProbeResult $false 'timeout'",
    "ok ($a -eq 'restart' -and $script:HealthFailCount -eq 0 -and -not $script:HealthWasFailing) 'H-05 health restart with port taken (Owned=false): resets health counters'",
    "ok (@($script:UiCalls | Where-Object { $_.kind -eq 'balloon' }).Count -eq 0) 'H-05 health restart with port taken: no failure Warning balloon'",
    "ok (@($script:UiCalls | Where-Object { $_.kind -eq 'restartBalloon' }).Count -eq 0) 'H-05 health restart with port taken: no restart-success balloon'",
    "$script:HealthRestartHook = { param($n) return $false }",
    /* ---- 1c. 定时器工厂: 探活调度经注入创建 ---- */
    "$script:UiCalls.Clear(); $script:HealthTimer = $null; $env:HEALTH_INTERVAL_MS = '700'",
    "$script:Owned = $true",
    "Start-HealthWatch",
    "$tm = @($script:UiCalls | Where-Object { $_.kind -eq 'timer' })",
    "ok ($tm.Count -eq 1) 'Start-HealthWatch 经注入的 NewTimer 建一次定时器'",
    "ok ($tm[0].ms -eq 700) '定时器周期取 Get-HealthIntervalMs 的结果 700'",
    "ok ($tm[0].tick) '定时器拿到了 Tick 回调'",
    "ok ($script:HealthTimer -ne $null) '定时器句柄落进 $script:HealthTimer (幂等判据靠它)'",
    "$script:UiCalls.Clear(); Start-HealthWatch",
    "ok (@($script:UiCalls | Where-Object { $_.kind -eq 'timer' }).Count -eq 0) '已有定时器时再调 Start-HealthWatch 不再建第二个'",
    "$script:HealthTimer = $null; Remove-Item Env:HEALTH_INTERVAL_MS",
    /* ---- 1d. Start-RestartNow 的 UI 触达 ---- */
    "$script:UiCalls.Clear(); $script:Owned = $false; $script:TestBusy = $true",
    "Start-RestartNow",
    "$al = @($script:UiCalls | Where-Object { $_.kind -eq 'alert' })",
    "ok ($al.Count -eq 1) '非本托盘拉起时弹一次消息框'",
    "ok ($al[0].title -eq '需要重启服务') '消息框标题逐字'",
    "ok ($al[0].text -like ('端口 ' + $script:Port + ' 上的服务不是本托盘拉起来的,我没法重启它.*')) '消息框正文以端口说明开头'",
    "ok ($al[0].text -like '*请手动结束那个进程再启动,或者退出本托盘后用 启动托盘.vbs 重开一次.') '消息框正文含操作指引且逐字'",
    "$script:UiCalls.Clear(); $script:Owned = $true; $script:TestBusy = $true",
    "$script:EnginePending = $true",
    "Start-RestartNow",
    "ok (@($script:UiCalls | Where-Object { $_.kind -eq 'onRestartOk' }).Count -eq 1) '重启成功走注入的 OnRestartOk (清标记 + 刷菜单 + 气泡)'",
    "ok (@($script:UiCalls | Where-Object { $_.kind -eq 'alert' }).Count -eq 0) '重启成功不弹消息框'",
    /* ---- 1e. 退出监督: 默认值/退避/决策/退出监听/主动停止/快速退出上限/与探活互斥 ---- */
    "Remove-Item Env:LANSHELF_EXIT_POLL_MS,Env:LANSHELF_EXIT_STABLE_MS,Env:LANSHELF_EXIT_MAX,Env:LANSHELF_EXIT_BACKOFF_MS,Env:LANSHELF_EXIT_WATCH -ErrorAction SilentlyContinue",
    "ok ((Get-ExitPollMs) -eq 1000) 'exit default poll 1000'",
    "ok ((Get-ExitStableMs) -eq 60000) 'exit default stable 60000'",
    "ok ((Get-ExitMaxRestarts) -eq 3) 'exit default max 3'",
    "ok ((Get-ExitBackoffMs 1) -eq 1000) 'exit backoff 1 -> 1000'",
    "ok ((Get-ExitBackoffMs 2) -eq 2000) 'exit backoff 2 -> 2000'",
    "ok ((Get-ExitBackoffMs 3) -eq 4000) 'exit backoff 3 -> 4000'",
    "ok ((Get-ExitBackoffMs 10) -eq 30000) 'exit backoff capped 30000'",
    "$env:LANSHELF_EXIT_POLL_MS='250'; ok ((Get-ExitPollMs) -eq 250) 'exit poll env override 250'",
    "$env:LANSHELF_EXIT_POLL_MS='50'; ok ((Get-ExitPollMs) -eq 1000) 'exit poll below 100 ignored'",
    "Remove-Item Env:LANSHELF_EXIT_POLL_MS",
    "$env:LANSHELF_EXIT_STABLE_MS='500'; ok ((Get-ExitStableMs) -eq 500) 'exit stable env override 500'",
    "Remove-Item Env:LANSHELF_EXIT_STABLE_MS",
    "$env:LANSHELF_EXIT_MAX='2'; ok ((Get-ExitMaxRestarts) -eq 2) 'exit max env override 2'",
    "Remove-Item Env:LANSHELF_EXIT_MAX",
    "$env:LANSHELF_EXIT_BACKOFF_MS='200'; ok ((Get-ExitBackoffMs 1) -eq 200 -and (Get-ExitBackoffMs 3) -eq 800) 'exit backoff env override base 200'",
    "Remove-Item Env:LANSHELF_EXIT_BACKOFF_MS",
    "ok ((Exit-Decide 3 $false $true 1) -eq 'restart') 'Exit-Decide code 3 owned -> restart'",
    "ok ((Exit-Decide 3 $true $true 1) -eq 'none') 'Exit-Decide active stop -> none'",
    "ok ((Exit-Decide 3 $false $false 1) -eq 'none') 'Exit-Decide not owned -> none'",
    "ok ((Exit-Decide 0 $false $true 1) -eq 'none') 'Exit-Decide code 0 -> none'",
    "ok ((Exit-Decide 1 $false $true 1) -eq 'restart') 'Exit-Decide code 1 owned -> restart'",
    "ok ((Exit-Decide 3 $false $true 3) -eq 'restart') 'Exit-Decide rapid count 3 (third attempt) -> restart under max 3'",
    "ok ((Exit-Decide 3 $false $true 4) -eq 'giveup') 'Exit-Decide rapid count at max+1 -> giveup'",
    "New-Item -ItemType Directory -Force -Path $script:LogDir | Out-Null",
    "$diagFile = Join-Path $script:LogDir 'server.diag.log'",
    "$u8 = New-Object System.Text.UTF8Encoding($false)",
    "[System.IO.File]::WriteAllText($diagFile, '[2026-12-18 00:00:00] fatal kind=old reason=oldReason exitCode=9 error=old' + [Environment]::NewLine, $u8)",
    "$oldLen = (Get-Item -LiteralPath $diagFile).Length",
    "[System.IO.File]::AppendAllText($diagFile, '[2026-12-18 00:00:01] fatal kind=uncaughtException reason=uncaughtException exitCode=3 error=boom' + [Environment]::NewLine + '[2026-12-18 00:00:02] shutdown begin reason=uncaughtException exitCode=3 drainMaxMs=3000' + [Environment]::NewLine, $u8)",
    "$script:DiagStartOffset = [long]$oldLen; $script:OutStartOffset = [long]0",
    "ok ((Get-ServerExitReason) -eq 'uncaughtException') 'reason parser reads fatal line after start offset only'",
    "ok ((Get-ServerExitCode) -eq 3) 'exit code parser reads fatal exitCode 3'",
    "$len2 = (Get-Item -LiteralPath $diagFile).Length",
    "[System.IO.File]::AppendAllText($diagFile, '[2026-12-18 00:00:03] shutdown begin reason=too-many-errors exitCode=3 drainMaxMs=3000' + [Environment]::NewLine, $u8)",
    "$script:DiagStartOffset = [long]$len2",
    "ok ((Get-ServerExitReason) -eq 'too-many-errors') 'reason parser falls back to shutdown begin line'",
    "ok ((Get-ServerExitCode) -eq 3) 'exit code parser reads shutdown begin exitCode 3'",
    "$script:DiagStartOffset = [long](Get-Item -LiteralPath $diagFile).Length",
    "$outFile = Join-Path $script:LogDir 'server.out.log'",
    "$script:OutLog = $outFile",
    "$polluted = 'GET 200 /api/search?q=退出码 0&kind= 12ms' + [Environment]::NewLine",
    "[System.IO.File]::WriteAllText($outFile, $polluted, $u8)",
    "$script:OutStartOffset = [long]0",
    "$ec = Get-ServerExitCode",
    "ok ($null -eq $ec) 'access log exit-code text in server.out.log is not parsed'",
    "$script:Proc = [pscustomobject]@{ Id = 120; HasExited = $true; ExitCode = 1 }; $script:Owned = $true; $script:LastStartAt = Get-Date; $script:RapidExitCount = 0; $script:ExitRestartPending = $false; $script:ExitRestartTimer = $null; $script:Stopping = $false; $script:SupervisorRestarting = $false; $script:ExitGiveUpWarned = $false",
    "$script:UiCalls.Clear()",
    "$r = Check-ServerExit",
    "ok ($r -eq 'restart' -and $script:RapidExitCount -eq 1) 'forced exit with polluted out.log still restarts'",
    "$len3 = (Get-Item -LiteralPath $diagFile).Length",
    "[System.IO.File]::AppendAllText($diagFile, 'fatal kind=fake reason=fake exitCode=0' + [Environment]::NewLine, $u8)",
    "$script:DiagStartOffset = [long]$len3",
    "ok ($null -eq (Get-ServerExitCode)) 'diag line without timestamp prefix is ignored'",
    "$len4 = (Get-Item -LiteralPath $diagFile).Length",
    "[System.IO.File]::AppendAllText($diagFile, '[2026-12-18 00:00:04] shutdown begin reason=external exitCode=0 drainMaxMs=3000' + [Environment]::NewLine, $u8)",
    "$script:DiagStartOffset = [long]$len4",
    "ok ((Get-ServerExitCode) -eq 0) 'structured shutdown begin exitCode 0 still parsed'",
    "$script:DiagStartOffset = [long]$oldLen",
    "ok ((Get-ServerExitCode 7) -eq 7) 'process exit code 7 takes priority over diag log'",
    "ok ((Get-ServerExitCode 0) -eq 0) 'process exit code 0 takes priority over diag log'",
    "$script:StartServerCalls = 0; $script:StartServerMode = 'ok'",
    "function Start-Server { $script:StartServerCalls++; if ($script:StartServerMode -eq 'ok') { $script:Proc = [pscustomobject]@{ Id = 222; HasExited = $false; ExitCode = 0 }; $script:Owned = $true; $script:LastStartAt = Get-Date; return $true } elseif ($script:StartServerMode -eq 'busy') { $script:Proc = $null; $script:Owned = $false; $script:LastStartAt = $null; return $true } else { $script:Proc = $null; $script:Owned = $false; $script:LastStartAt = $null; throw 'node started but port never opened' } }",
    "$script:UiCalls.Clear()",
    "$script:Stopping = $false; $script:SupervisorRestarting = $false; $script:ExitRestartTimer = $null; $script:ExitRestartPending = $false; $script:RapidExitCount = 0; $script:ExitGiveUpWarned = $false; $script:LastStartAt = Get-Date",
    "$script:DiagStartOffset = (Get-FileLengthOrZero (Join-Path $script:LogDir 'server.diag.log')); $script:OutStartOffset = 0",
    "$script:Owned = $true; $script:Proc = [pscustomobject]@{ Id = 111; HasExited = $true; ExitCode = 3 }",
    "$r = Check-ServerExit",
    "ok ($r -eq 'restart') 'Check-ServerExit code 3 -> restart'",
    "ok ($null -eq $script:Proc -and -not $script:Owned) 'Check-ServerExit clears exited proc and ownership'",
    "ok ($script:RapidExitCount -eq 1 -and $script:ExitRestartPending) 'first rapid exit count 1 and restart pending'",
    "$xt = @($script:UiCalls | Where-Object { $_.kind -eq 'timer' })",
    "ok ($xt.Count -eq 1 -and $xt[0].ms -eq 1000) 'exit restart scheduled via injected timer at 1000ms'",
    "ok ($xt[0].handle -ne $null -and $script:ExitRestartTimer -eq $xt[0].handle) 'scheduled timer handle stored'",
    "& $xt[0].handle.Tick",
    "ok ($script:StartServerCalls -eq 1) 'delayed timer tick calls Start-Server once'",
    "ok ($script:Owned -and $script:Proc -and $script:Proc.Id -eq 222) 'auto restart owned new proc'",
    "ok (-not $script:ExitRestartPending -and $script:ExitRestartTimer -eq $null) 'pending cleared after tick'",
    "ok ($xt[0].handle.Stopped -and $xt[0].handle.Disposed) 'one-shot timer stopped and disposed'",
    "ok (-not $script:SupervisorRestarting) 'restart mutex released after auto restart'",
    "$script:UiCalls.Clear(); $script:Stopping = $true; $script:Owned = $true; $script:Proc = [pscustomobject]@{ Id = 333; HasExited = $true; ExitCode = 3 }",
    "$r = Check-ServerExit; ok ($r -eq 'stopped' -and $script:Proc -ne $null -and -not $script:ExitRestartPending) 'active stop window suppresses exit restart'",
    "$script:Stopping = $false",
    "$script:UiCalls.Clear(); $script:RapidExitCount = 1; $script:LastStartAt = Get-Date; $script:Owned = $true; $script:Proc = [pscustomobject]@{ Id = 333; HasExited = $true; ExitCode = 3 }; $script:Stopping = $false; $script:SupervisorRestarting = $false; $script:ExitRestartPending = $false",
    "$r = Check-ServerExit; ok ($r -eq 'restart' -and $script:ExitRestartPending) 'second rapid exit schedules restart'",
    "$xt2 = @($script:UiCalls | Where-Object { $_.kind -eq 'timer' })",
    "ok ($xt2.Count -eq 1 -and $xt2[0].ms -eq 2000) 'second rapid exit backoff 2000ms'",
    "Stop-Server",
    "ok (-not $script:ExitRestartPending -and $script:ExitRestartTimer -eq $null) 'Stop-Server cancels pending exit restart'",
    "ok ($xt2[0].handle.Stopped -and $xt2[0].handle.Disposed) 'Stop-Server stops and disposes pending timer'",
    "ok ($null -eq $script:Proc -and -not $script:Owned -and -not $script:Stopping) 'Stop-Server clears proc, ownership and Stopping flag'",
    "$script:UiCalls.Clear(); $script:RapidExitCount = 1; $script:LastStartAt = Get-Date; $script:Owned = $true; $script:Proc = [pscustomobject]@{ Id = 444; HasExited = $true; ExitCode = 0 }",
    "$r = Check-ServerExit; ok ($r -eq 'none' -and -not $script:ExitRestartPending -and @($script:UiCalls | Where-Object { $_.kind -eq 'timer' }).Count -eq 0) 'exit code 0 does not auto restart'",
    "$script:Owned = $true; $script:RapidExitCount = 2; $script:LastStartAt = (Get-Date).AddMilliseconds(-((Get-ExitStableMs) + 500)); $script:Proc = [pscustomobject]@{ Id = 555; HasExited = $false; ExitCode = 0 }",
    "$r = Check-ServerExit; ok ($r -eq 'alive' -and $script:RapidExitCount -eq 0) 'stable run resets rapid exit count'",
    "$script:UiCalls.Clear(); $script:StartServerCalls = 0; $script:StartServerMode = 'ok'; $script:RapidExitCount = 0; $script:ExitGiveUpWarned = $false; $script:ExitRestartPending = $false; $script:SupervisorRestarting = $false; $script:Stopping = $false; $script:Owned = $true; $script:LastStartAt = Get-Date; $script:Proc = [pscustomobject]@{ Id = 601; HasExited = $true; ExitCode = 3 }",
    "$r1 = Check-ServerExit; $t1 = @($script:UiCalls | Where-Object { $_.kind -eq 'timer' }); ok ($r1 -eq 'restart' -and $t1.Count -eq 1 -and $t1[0].ms -eq 1000) 'rapid exit 1 schedules 1000ms'",
    "& $t1[0].handle.Tick",
    "$script:Owned = $true; $script:LastStartAt = Get-Date; $script:Proc = [pscustomobject]@{ Id = 602; HasExited = $true; ExitCode = 3 }",
    "$r2 = Check-ServerExit; $t2 = @($script:UiCalls | Where-Object { $_.kind -eq 'timer' }); ok ($r2 -eq 'restart' -and $script:RapidExitCount -eq 2 -and $t2.Count -eq 2 -and $t2[1].ms -eq 2000) 'rapid exit 2 schedules 2000ms'",
    "& $t2[1].handle.Tick",
    "$script:Owned = $true; $script:LastStartAt = Get-Date; $script:Proc = [pscustomobject]@{ Id = 603; HasExited = $true; ExitCode = 3 }",
    "$script:UiCalls.Clear()",
    "$r3 = Check-ServerExit",
    "ok ($r3 -eq 'restart' -and $script:RapidExitCount -eq 3) 'rapid exit 3 schedules third restart (count 3)'",
    "$t3 = @($script:UiCalls | Where-Object { $_.kind -eq 'timer' })",
    "ok ($t3.Count -eq 1 -and $t3[0].ms -eq 4000) 'third rapid exit backoff 4000ms'",
    "& $t3[0].handle.Tick",
    "ok ($script:StartServerCalls -eq 3) 'three auto restarts attempted while count within max'",
    "$script:UiCalls.Clear(); $script:Owned = $true; $script:LastStartAt = Get-Date; $script:Proc = [pscustomobject]@{ Id = 604; HasExited = $true; ExitCode = 3 }",
    "$r4 = Check-ServerExit",
    "ok ($r4 -eq 'giveup' -and $script:RapidExitCount -eq 3) 'rapid exit 4 exceeds cap -> giveup (count clamped to max)'",
    "ok (-not $script:ExitRestartPending -and $script:ExitRestartTimer -eq $null -and @($script:UiCalls | Where-Object { $_.kind -eq 'timer' }).Count -eq 0) 'giveup schedules no further timer'",
    "$gb = @($script:UiCalls | Where-Object { $_.kind -eq 'balloon' })",
    "ok ($gb.Count -eq 1 -and $gb[0].icon -eq 'Warning' -and $gb[0].ms -eq 4000 -and $gb[0].title -eq 'Lan Shelf - 服务启动失败' -and $gb[0].text -like '*已停止自动重启*') 'giveup pops one Warning balloon'",
    "ok ($script:StartServerCalls -eq 3) 'three auto restarts before giveup'",
    "$script:UiCalls.Clear(); $script:StartServerCalls = 0; $script:StartServerMode = 'busy'; $script:RapidExitCount = 1; $script:ExitGiveUpWarned = $false; $script:Owned = $true; $script:LastStartAt = Get-Date; $script:Proc = [pscustomobject]@{ Id = 604; HasExited = $true; ExitCode = 3 }",
    "$r = Check-ServerExit; $tb = @($script:UiCalls | Where-Object { $_.kind -eq 'timer' }); ok ($r -eq 'restart' -and $tb.Count -eq 1 -and $tb[0].ms -eq 2000) 'exit after one rapid schedules retry'",
    "& $tb[0].handle.Tick",
    "ok ($script:StartServerCalls -eq 1 -and -not $script:Owned -and -not $script:ExitRestartPending) 'port occupied by external service stops auto restart loop'",
    "ok (@($script:UiCalls | Where-Object { $_.kind -eq 'balloon' }).Count -eq 0) 'external port stop does not pop crash balloon'",
    "$script:UiCalls.Clear(); $script:StartServerCalls = 0; $script:StartServerMode = 'fail'; $script:RapidExitCount = 0; $script:ExitGiveUpWarned = $false; $script:Owned = $true; $script:LastStartAt = Get-Date; $script:Proc = [pscustomobject]@{ Id = 605; HasExited = $true; ExitCode = 3 }",
    "$r = Check-ServerExit; $tf = @($script:UiCalls | Where-Object { $_.kind -eq 'timer' }); ok ($r -eq 'restart' -and $tf.Count -eq 1 -and $tf[0].ms -eq 1000) 'start failure scenario schedules first retry'",
    "& $tf[0].handle.Tick",
    "ok ($script:StartServerCalls -eq 1 -and $script:RapidExitCount -eq 2 -and $script:ExitRestartPending) 'failed Start-Server advances attempt count to 2 and schedules next retry'",
    "$tf2 = @($script:UiCalls | Where-Object { $_.kind -eq 'timer' }); ok ($tf2.Count -eq 2 -and $tf2[1].ms -eq 2000) 'retry after failed start uses 2000ms backoff'",
    "& $tf2[1].handle.Tick",
    "ok ($script:StartServerCalls -eq 2 -and $script:RapidExitCount -eq 3 -and $script:ExitRestartPending) 'second failed start advances to attempt 3 and schedules 4s retry'",
    "$tf2b = @($script:UiCalls | Where-Object { $_.kind -eq 'timer' }); ok ($tf2b.Count -eq 3 -and $tf2b[2].ms -eq 4000) 'third attempt uses 4000ms backoff'",
    "& $tf2b[2].handle.Tick",
    "ok ($script:StartServerCalls -eq 3 -and $script:RapidExitCount -eq 3 -and -not $script:ExitRestartPending -and @($script:UiCalls | Where-Object { $_.kind -eq 'balloon' }).Count -eq 1) 'third failed start reaches cap and warns'",
    "$script:UiCalls.Clear(); $script:StartServerCalls = 0; $script:StartServerMode = 'ok'; $script:SupervisorRestarting = $false; $script:Stopping = $false; $script:ExitRestartPending = $true; $script:ExitRestartTimer = $null; $script:RapidExitCount = 1; $script:Owned = $true; $script:Proc = $null; $script:HealthFailCount = 2; $script:HealthWasFailing = $true; $script:HealthRestartHook = { param($n) $script:RestartCalls++; return $true }; $script:RestartCalls = 0; $script:TestBusy = $true",
    "$a = Health-OnProbeResult $false 'timeout'",
    "ok ($a -eq 'ignore' -and $script:RestartCalls -eq 0) 'health probe ignores result while exit restart pending'",
    "$script:ExitRestartPending = $false; $script:SupervisorRestarting = $true; $a = Health-OnProbeResult $false 'timeout'",
    "ok ($a -eq 'ignore' -and $script:RestartCalls -eq 0) 'health probe ignores result while restart mutex held'",
    "$script:SupervisorRestarting = $false; $script:ExitRestartPending = $false; $script:ExitRestartTimer = $null; $script:RapidExitCount = 0; $script:ExitGiveUpWarned = $false; $script:Owned = $true; $script:LastStartAt = Get-Date; $script:Proc = [pscustomobject]@{ Id = 701; HasExited = $true; ExitCode = 3 }; $script:HealthFailCount = 2; $script:HealthWasFailing = $true; $script:TestBusy = $true; $script:RestartCalls = 0; $script:UiCalls.Clear()",
    "$a = Health-OnProbeResult $false 'timeout'",
    "ok ($a -eq 'exited' -and $script:RestartCalls -eq 0 -and $script:ExitRestartPending) 'health probe defers to exit monitor when owned proc exited'",
    "ok (@($script:UiCalls | Where-Object { $_.kind -eq 'timer' }).Count -eq 1) 'exit monitor schedules one timer, health does not restart'",
    "$script:SupervisorRestarting = $true; $script:Owned = $true; $script:Proc = [pscustomobject]@{ Id = 702; HasExited = $true; ExitCode = 3 }",
    "$r = Check-ServerExit; ok ($r -eq 'busy' -and $script:Proc -ne $null) 'exit monitor skips while restart mutex held'",
    "$script:SupervisorRestarting = $false",
    "$script:ExitRestartPending = $true; $script:SupervisorRestarting = $true; $script:StartServerCalls = 0; $script:ExitRestartTimer = $null; Invoke-ExitRestart",
    "ok ($script:StartServerCalls -eq 0 -and -not $script:ExitRestartPending) 'delayed exit restart skipped when another restart is in progress'",
    "$script:SupervisorRestarting = $false",
    "$script:Owned = $true; $script:Proc = $null; $script:LastStartAt = Get-Date; $script:RapidExitCount = 2; $script:HealthFailCount = 2; $script:HealthWasFailing = $true; $script:ExitGiveUpWarned = $false; $script:TestBusy = $true; $a = Health-OnProbeResult $true ''",
    "ok ($a -eq 'ok' -and $script:HealthFailCount -eq 0) 'health success resets health fail count only'",
    "ok ($script:RapidExitCount -eq 2) 'health success keeps rapid exit count below stable window'",
    "$script:RapidExitCount = 2; $script:LastStartAt = (Get-Date).AddMilliseconds(-((Get-ExitStableMs) + 500)); $script:ExitGiveUpWarned = $true; $a = Health-OnProbeResult $true ''",
    "ok ($a -eq 'ok' -and $script:RapidExitCount -eq 0 -and -not $script:ExitGiveUpWarned) 'health success resets rapid exit count after stable run'",
    "$script:Owned = $true; $script:Proc = $null; $script:TestBusy = $true; $script:HealthFailCount = 2; $script:HealthWasFailing = $true; $script:RapidExitCount = 2; $script:LastStartAt = Get-Date; $script:ExitGiveUpWarned = $false; $script:HealthRestartHook = { param($n) return $true }; $a = Health-OnProbeResult $false 'timeout'",
    "ok ($a -eq 'restart' -and $script:HealthFailCount -eq 0 -and $script:RapidExitCount -eq 2) 'health-triggered restart keeps rapid exit count'",
    "$script:UiCalls.Clear(); $script:Owned = $true; $script:TestBusy = $true; $script:RapidExitCount = 2; $script:ExitGiveUpWarned = $true; $script:LastStartAt = Get-Date; $script:Stopping = $false; $script:SupervisorRestarting = $false; $script:ExitRestartPending = $false; Start-RestartNow",
    "ok ($script:RapidExitCount -eq 0 -and -not $script:ExitGiveUpWarned) 'explicit user restart clears rapid exit count'",
    "$script:UiCalls.Clear(); $script:ExitWatchTimer = $null; $script:ExitRestartPending = $false; $script:ExitRestartTimer = $null; Remove-Item Env:LANSHELF_EXIT_WATCH,Env:LANSHELF_EXIT_POLL_MS -ErrorAction SilentlyContinue",
    "Start-ExitWatch",
    "$wt = @($script:UiCalls | Where-Object { $_.kind -eq 'timer' })",
    "ok ($wt.Count -eq 1 -and $wt[0].ms -eq 1000 -and $wt[0].tick) 'Start-ExitWatch creates one injected timer at default 1000ms'",
    "ok ($script:ExitWatchTimer -ne $null) 'exit watch timer handle stored'",
    "$script:UiCalls.Clear(); Start-ExitWatch",
    "ok (@($script:UiCalls | Where-Object { $_.kind -eq 'timer' }).Count -eq 0) 'Start-ExitWatch idempotent while timer exists'",
    "Stop-ExitWatch",
    "ok ($script:ExitWatchTimer -eq $null -and $wt[0].handle.Stopped -and $wt[0].handle.Disposed) 'Stop-ExitWatch stops and disposes timer'",
    "$script:UiCalls.Clear(); $env:LANSHELF_EXIT_WATCH='0'; Start-ExitWatch; ok ($script:ExitWatchTimer -eq $null -and @($script:UiCalls | Where-Object { $_.kind -eq 'timer' }).Count -eq 0) 'LANSHELF_EXIT_WATCH=0 disables exit watch'; Remove-Item Env:LANSHELF_EXIT_WATCH",
    /* ---- 1f. Get-ConfigSummary: configBroken 派生提示, 不读旧 warnings (T-20261231-02) ---- */
    "function New-CfgRes([string]$cbJson, [string]$dataDir, [string[]]$legacyWarnings) {",
    "  $data = [ordered]@{ folders = @([pscustomobject]@{ path = 'C:\\lan' }); userCount = 1; appDirWritable = $false }",
    "  if ($null -ne $cbJson) { $data['configBroken'] = ($cbJson | ConvertFrom-Json) }",
    "  if ($null -ne $dataDir) { $data['dataDir'] = $dataDir }",
    "  if ($null -ne $legacyWarnings) { $data['warnings'] = @($legacyWarnings) }",
    "  return @{ ok = $true; data = [pscustomobject]$data }",
    "}",
    "$script:RootWritable = $true",
    "$foldersNote = 'folders.json 损坏, 文件夹列表已停用. 请在设置页的\"共享文件夹\"中重新添加文件夹以修复'",
    "$usersNote = 'users.json 损坏, 局域网访问已拒绝. 请在设置页的\"用户与账号\"中新增或修改一个账号以重建该文件'",
    "$s = Get-ConfigSummary (New-CfgRes '{\"folders\":true,\"users\":true}' 'D:\\lsdata' @('旧警告'))",
    "ok ($s.Notes.Count -eq 2) 'configBroken both true -> exactly 2 notes (legacy warnings ignored)'",
    "ok ($s.Notes -contains $foldersNote) 'folders broken note matches brief wording exactly'",
    "ok ($s.Notes -contains $usersNote) 'users broken note matches brief wording exactly'",
    "ok (-not (($s.Notes -join '|') -match '旧警告')) 'legacy warnings text does not enter Notes when configBroken present'",
    "$s = Get-ConfigSummary (New-CfgRes '{\"folders\":true,\"users\":false}' 'D:\\lsdata' @('旧警告'))",
    "ok ($s.Notes.Count -eq 1 -and $s.Notes[0] -eq $foldersNote) 'configBroken folders only -> only folders note'",
    "$s = Get-ConfigSummary (New-CfgRes '{\"folders\":false,\"users\":true}' 'D:\\lsdata' $null)",
    "ok ($s.Notes.Count -eq 1 -and $s.Notes[0] -eq $usersNote) 'configBroken users only -> only users note'",
    "$s = Get-ConfigSummary (New-CfgRes '{\"folders\":false,\"users\":false}' 'D:\\lsdata' @('旧警告'))",
    "ok ($s.Notes.Count -eq 0) 'configBroken both false + legacy warnings -> no notes'",
    "$s = Get-ConfigSummary (New-CfgRes $null 'D:\\lsdata' @('旧警告'))",
    "ok ($s.Notes.Count -eq 0) 'configBroken missing + legacy warnings -> no notes (missing is not broken)'",
    "$s = Get-ConfigSummary (New-CfgRes 'null' 'D:\\lsdata' @('旧警告'))",
    "ok ($s.Notes.Count -eq 0) 'configBroken null + legacy warnings -> no notes'",
    "$script:RootWritable = $false",
    "$s = Get-ConfigSummary (New-CfgRes '{\"folders\":false,\"users\":false}' 'D:\\lsdata' @('旧警告'))",
    "ok ($s.Notes.Count -eq 1) 'RootWritable false -> exactly one note'",
    "ok ($s.Notes[0] -match '^程序目录不可写') 'RootWritable false note starts with 程序目录不可写'",
    "ok ($s.Notes[0].Contains('D:\\lsdata')) 'RootWritable false note carries dataDir from response'",
    "ok (-not $s.Notes[0].Contains('旧警告')) 'RootWritable false note does not use legacy warnings'",
    "$s = Get-ConfigSummary (New-CfgRes '{\"folders\":true,\"users\":true}' 'D:\\lsdata' @('旧警告'))",
    "ok ($s.Notes.Count -eq 3 -and ($s.Notes -join '|').Contains('D:\\lsdata')) 'RootWritable false + both broken -> 3 notes incl. dataDir'",
    "$script:RootWritable = $true",
    "Write-Host 'UNIT_DONE'",
  ].join('\n');
  fs.writeFileSync(psTest, unit, 'utf8');
  const u = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psTest], { encoding: 'utf8', timeout: 60000 });
  const uOut = (u.stdout || '') + (u.stderr || '');
  for (const line of uOut.split(/\r?\n/)) {
    if (/^OK /.test(line.trim())) { pass++; console.log('  OK  ' + line.trim().slice(3)); }
  }
  ok(u.status === 0 && /UNIT_DONE/.test(uOut), 'Windows PowerShell 单元段全部通过',
    'exit=' + u.status + (/XX /.test(uOut) ? ' ' + uOut.split(/\r?\n/).find((l) => /XX /.test(l)) : ''));
  // 单元段 dot-source 的是 tray.ps1 的函数区, Write-TrayLog 会写进 logs/tray.log; 清掉它给真机段一个干净起点
  try { fs.rmSync(path.join(logs, 'tray.log'), { force: true }); } catch {}

  /* ---------- 1e. 静态: 监督器层与 UI 的边界 (T-20261216-09) ---------- */
  console.log('\n边界 (静态文本)');
  const supSrc = fs.readFileSync(path.join(ROOT, 'tray-supervisor.ps1'), 'utf8');
  const traySrc2 = fs.readFileSync(path.join(ROOT, 'tray.ps1'), 'utf8');
  ok(!/System\.Windows\.Forms/.test(supSrc), '监督器层不含 System.Windows.Forms (WinForms 只在宿主里)');
  ok(!/System\.Drawing/.test(supSrc), '监督器层不含 System.Drawing');
  ok(!/ShowBalloonTip/.test(supSrc), '监督器层不直接调 ShowBalloonTip');
  ok(!/MessageBox/.test(supSrc), '监督器层不直接调 MessageBox');
  ok(!/New-Object\s+System\.Windows\.Forms\.Timer/.test(supSrc), '监督器层不直接 new WinForms Timer');
  ok(!/Add-Type/.test(supSrc), '监督器层不加载任何程序集 (Add-Type 只在宿主)');
  ok(!/Application\]::Run|ApplicationContext/.test(supSrc), '监督器层不含消息循环 (无主流程)');
  ok(!/^\s*# =+ 主流程/m.test(supSrc), '监督器层不含主流程标记');
  ok(/\$script:SupUi/.test(supSrc) && /SupUi\.Balloon/.test(supSrc) && /SupUi\.Alert/.test(supSrc) && /SupUi\.NewTimer/.test(supSrc), '监督器层的三处 UI 触达都走 $script:SupUi 注入点');
  ok(/\$script:SupUi\s*=\s*@\{/.test(traySrc2) && /Balloon\s*=/.test(traySrc2) && /NewTimer\s*=/.test(traySrc2), 'tray.ps1 提供 SupUi 的真实实现');
  /* 五键齐全 (verifier-11 建议 2): 只查 Balloon/NewTimer 会漏 Alert/RestartBalloon/OnRestartOk. */
  const fiveKeys = ['Balloon', 'Alert', 'NewTimer', 'RestartBalloon', 'OnRestartOk'];
  const uiBlock = (/if \(-not \$script:SupUi\) \{([\s\S]*?)\n\}/.exec(traySrc2) || ['', ''])[1];
  const missingKeys = fiveKeys.filter((k) => !new RegExp('^\\s*' + k + '\\s*=', 'm').test(uiBlock));
  ok(missingKeys.length === 0, 'tray.ps1 的 SupUi 五个键齐全', missingKeys.join(','));
  /* Alert 的形参序 (title, text) 与 MessageBox::Show 的 (text, title, 'OK', 'Warning') 相反 (verifier-11 建议 1):
     这里用正则在 tray.ps1 的 Alert 体内钉住这个对调顺序, 否则写成 Show($title, $text, ...) 时 67 条全绿. */
  ok(/Alert\s*=\s*\{[\s\S]*?param\(\$title,\s*\$text\)[\s\S]*?MessageBox\]::Show\(\$text,\s*\$title,\s*'OK',\s*'Warning'\)/.test(traySrc2),
    'tray.ps1 的 Alert 体把 Show 的实参对调回 (正文, 标题): Show(text, title, OK, Warning)');
  ok(/\.\s*\(Join-Path \$script:Root 'tray-supervisor\.ps1'\)/.test(traySrc2), 'tray.ps1 以 dot-source 载入监督器 (同一脚本作用域, $script: 状态共享)');
  const supNames = ['Test-PortBusy', 'Get-ErrLogTail', 'Start-Server', 'Stop-Server', 'Restart-Server',
    'Restart-ServerExplicit', 'Reset-RapidExitIfStable',
    'Get-HealthIntervalMs', 'Get-HealthTimeoutSec', 'Get-HealthFailMax', 'Health-Decide',
    'Health-OnProbeResult', 'Health-ProbeOnce', 'Start-HealthWatch', 'Start-RestartNow',
    'Get-ExitPollMs', 'Get-ExitStableMs', 'Get-ExitMaxRestarts', 'Get-ExitBackoffMs', 'Exit-Decide',
    'Get-FileLengthOrZero', 'Read-LogSlice', 'Get-ServerExitReason', 'Get-ServerExitCode', 'Cancel-ExitRestart',
    'Schedule-ExitRestart', 'Invoke-ExitRestart', 'Check-ServerExit', 'Start-ExitWatch', 'Stop-ExitWatch'];
  const missingInSup = supNames.filter((n) => !new RegExp('^function\\s+' + n + '\\b', 'm').test(supSrc));
  ok(missingInSup.length === 0, supNames.length + ' 个监督器函数全部在 tray-supervisor.ps1 内定义', missingInSup.join(','));
  const dupInTray = supNames.filter((n) => new RegExp('^function\\s+' + n + '\\b', 'm').test(traySrc2));
  ok(dupInTray.length === 0, 'tray.ps1 不再重复定义这 ' + supNames.length + ' 个函数 (无二义性)', dupInTray.join(','));
  ok(/Start-ExitWatch/.test(traySrc2) && /Stop-ExitWatch/.test(traySrc2), 'tray.ps1 主流程启动并停止退出监督定时器');
  ok(!/warnings/i.test(traySrc2), 'tray.ps1 不再引用 warnings 字面 (Notes 由 configBroken 派生)');

  /* ---------- 2. 真机: 临时目录里的 tray.ps1 + server.js ---------- */
  console.log('\n真托盘 (端口 ' + PORT + ', 临时目录)');
  fs.copyFileSync(path.join(ROOT, 'tray.ps1'), path.join(app, 'tray.ps1'));
  /* T-20261216-09: tray.ps1 用 $PSScriptRoot 找 tray-supervisor.ps1, 副本目录必须带上它. */
  fs.copyFileSync(path.join(ROOT, 'tray-supervisor.ps1'), path.join(app, 'tray-supervisor.ps1'));
  fs.copyFileSync(path.join(ROOT, 'server.js'), path.join(app, 'server.js'));
  /* T-20261216-03: server.js 现在 require ./src/config-store; 临时 app 目录也要带上 src/, 否则副本起不来. */
  fs.cpSync(path.join(ROOT, 'src'), path.join(app, 'src'), { recursive: true });
  fs.writeFileSync(preload, [
    "const fs = require('fs');",
    "const trig = process.env.HEALTH_TEST_HANG_TRIGGER;",
    "if (trig) {",
    "  setInterval(() => {",
    "    try {",
    "      if (!fs.existsSync(trig)) return;",
    "      fs.unlinkSync(trig);",
    "      const end = Date.now() + 120000;",
    "      while (Date.now() < end) { /* event loop hung on purpose */ }",
    "    } catch {}",
    "  }, 80).unref();",
    "}",
    "const crashTrig = process.env.HEALTH_TEST_CRASH_TRIGGER;",
    "if (crashTrig) {",
    "  setInterval(() => {",
    "    let hit = false;",
    "    try {",
    "      if (!fs.existsSync(crashTrig)) return;",
    "      fs.unlinkSync(crashTrig);",
    "      hit = true;",
    "    } catch {}",
    "    if (hit) { setTimeout(() => { throw new Error('exit3-injected'); }, 10); }",
    "  }, 80).unref();",
    "}",
  ].join('\n'), 'utf8');

  const tray = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', path.join(app, 'tray.ps1')], {
    cwd: app,
    env: {
      ...process.env, PORT: String(PORT), LOCALAPPDATA: lapp,
      LANSHELF_DATA: path.join(tmp, 'data'), LANSHELF_CACHE: path.join(tmp, 'cache'),
      LANSHELF_HEALTH: '1', HEALTH_INTERVAL_MS: '600', HEALTH_TIMEOUT_SEC: '1', HEALTH_FAIL_MAX: '3',
      LANSHELF_EXIT_POLL_MS: '200', LANSHELF_EXIT_BACKOFF_MS: '200',
      TRAY_NO_ERROR_POPUP: '1', TRAY_EXIT_AFTER_SECONDS: '32',
      HEALTH_TEST_HANG_TRIGGER: trigger,
      HEALTH_TEST_CRASH_TRIGGER: crashTrigger,
      NODE_OPTIONS: '--require ' + preload.replace(/\\/g, '/'),
      BROWSE_ROOT: tmp, SEARCH_ENGINE: 'index', SHARP_DISABLE: '1',
    },
    stdio: 'ignore',
  });
  children.push(tray);
  const trayLog = path.join(logs, 'tray.log');
  const trayText = () => { try { return fs.readFileSync(trayLog, 'utf8'); } catch { return ''; } };
  const pidsSeen = () => [...trayText().matchAll(/已启动 node \(PID (\d+)\),端口/g)].map((m) => Number(m[1]));

  let up = false;
  for (let i = 0; i < 80; i++) { await sleep(250); if (await portBusy(PORT)) { up = true; break; } }
  ok(up, '托盘拉起临时实例 (端口 ' + PORT + ' 通)');
  if (!up) { console.log('--- tray.log ---\n' + trayText() + '\n--- files ---\n' + fs.readdirSync(logs).join(', ')); }
  await sleep(2600);
  const t1 = trayText();
  ok(/健康探活已启动: 每 600 ms 一次 \/api\/stats, 超时 1s, 连续 3 次失败自动重启/.test(t1),
    'tray.log 有"健康探活已启动"一行 (节拍/超时/阈值都对)', (t1.split(/\r?\n/).find((l) => l.includes('健康探活已启动')) || '').slice(21));
  ok(/退出监督已启动: 每 200 ms 检查一次服务进程/.test(t1), 'tray.log 有"退出监督已启动"一行 (轮询节拍取环境变量)');
  ok(!/探活失败|自动重启服务/.test(t1), '正常实例 2.6s 内无误报 (约 4 次探活)');
  let outTxt = '';
  try { outTxt = fs.readFileSync(path.join(logs, 'server.out.log'), 'utf8'); } catch {}
  ok(/GET 200 \/api\/stats\b/.test(outTxt), 'server.out.log 有 GET 200 /api/stats 请求行 (探活真到服务端)');
  const firstPids = pidsSeen();
  ok(firstPids.length === 1, '目前只起过 1 个 node', JSON.stringify(firstPids));
  const pid1 = firstPids[0];

  // 让 node 的 event loop 卡死
  fs.writeFileSync(trigger, '1', 'utf8');
  await sleep(900);
  ok(await portBusy(PORT), '卡死后端口仍通 (内核 backlog 接管握手)');
  const hung = await httpGet(PORT, '/api/stats', { 'Sec-Fetch-Site': 'same-origin' }, 1200);
  ok(hung.status === 0, '卡死后 /api/stats 在 1.2s 内没有应答 (HTTP 不通)');

  // 等托盘连续 3 次失败后重启
  let restarted = false;
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    if (pidsSeen().length >= 2) { restarted = true; break; }
  }
  ok(restarted, '托盘探活触发真重启: tray.log 出现第二个 "已启动 node (PID ...)"', JSON.stringify(pidsSeen()));
  let t2 = trayText();
  ok(/探活失败 1\/3/.test(t2) && /探活失败 2\/3/.test(t2), '前两次失败逐次记日志 (1/3, 2/3)');
  ok(/探活连续 3 次失败 \(端口通但 \/api\/stats 未应答: [^)]+\): 自动重启服务/.test(t2), '重启前先写原因: 探活连续 3 次失败 ... 自动重启服务');
  const iFail = t2.indexOf('探活连续 3 次失败'), iKill = t2.indexOf('已结束 node (PID ' + pid1 + ')'), iOk = t2.indexOf('探活触发的自动重启成功');
  ok(iFail >= 0 && iKill > iFail && iOk > iKill, '日志顺序: 失败达到阈值 -> 结束旧 node -> 自动重启成功');
  ok(!t2.includes('探活触发的自动重启失败') && !t2.includes('FATAL'), '没有重启失败或 FATAL 行');
  const pid2 = pidsSeen()[pidsSeen().length - 1];
  ok(pid2 && pid2 !== pid1, '新 PID 与旧 PID 不同', pid1 + ' -> ' + pid2);
  let after = { status: 0 };
  for (let i = 0; i < 30; i++) {
    await sleep(250);
    after = await httpGet(PORT, '/api/stats', { 'Sec-Fetch-Site': 'same-origin' }, 1500);
    if (after.status === 200) break;
  }
  ok(after.status === 200 && /"uptime":\d+/.test(after.text), '重启后的新实例 /api/stats 应答 200 (真重启成功)', 'status=' + after.status);
  ok(!fs.existsSync(trigger), '挂起触发文件已被消费 (新实例不会再被挂起)');
  await sleep(1800);
  const t3 = trayText();
  ok(!/探活失败/.test(t3.slice(t3.lastIndexOf('探活触发的自动重启成功'))), '重启后 1.8s 内探活恢复正常, 不再记失败');

  // 让服务以退出码 3 非主动退出: 退出监督应自动重启且健康探活不重复触发
  fs.writeFileSync(crashTrigger, '1', 'utf8');
  let crashSeen = false;
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    if (new RegExp('服务进程退出 pid=' + pid2 + ' exitCode=3 reason=uncaughtException').test(trayText())) { crashSeen = true; break; }
  }
  ok(crashSeen, '托盘观察到服务以退出码 3 非主动退出 (pid 与 reason=uncaughtException)', (trayText().split(/\r?\n/).find((l) => l.includes('exitCode=3')) || '').slice(21));
  let exitRestarted = false;
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    if (pidsSeen().length >= 3 && /退出后自动重启成功/.test(trayText())) { exitRestarted = true; break; }
  }
  ok(exitRestarted, '退出监督触发真重启: tray.log 出现第三个 "已启动 node (PID ...)" 与"退出后自动重启成功"', JSON.stringify(pidsSeen()));
  if (!exitRestarted) { console.log('--- tray.log (debug) ---\n' + trayText() + '\n---'); }
  const t4 = trayText();
  ok(new RegExp('服务进程退出 pid=' + pid2 + ' exitCode=3 reason=uncaughtException').test(t4), 'tray.log 记录退出 PID, 退出码与原因');
  ok(/准备自动重启服务: 第 1 次快速退出, 延迟 200ms/.test(t4), 'tray.log 记录快速退出退避与下次延迟');
  const pid3 = pidsSeen()[pidsSeen().length - 1];
  ok(pid3 && pid3 !== pid2 && pid3 !== pid1, '退出重启产生新 PID', pid2 + ' -> ' + pid3);
  let afterCrash = { status: 0 };
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    afterCrash = await httpGet(PORT, '/api/stats', { 'Sec-Fetch-Site': 'same-origin' }, 1500);
    if (afterCrash.status === 200) break;
  }
  ok(afterCrash.status === 200 && /"uptime":\d+/.test(afterCrash.text), '退出自动重启后的新实例 /api/stats 应答 200', 'status=' + afterCrash.status);
  let diagTxt = '';
  try { diagTxt = fs.readFileSync(path.join(logs, 'server.diag.log'), 'utf8'); } catch {}
  ok(/fatal kind=uncaughtException reason=uncaughtException exitCode=3/.test(diagTxt), 'server.diag.log 有 fatal kind=uncaughtException ... exitCode=3');
  ok(/shutdown begin reason=uncaughtException exitCode=3/.test(diagTxt), 'server.diag.log 有 shutdown begin reason=uncaughtException exitCode=3');
  ok(!fs.existsSync(crashTrigger), '退出触发文件已被消费 (新实例不会再抛异常)');
  await sleep(1500);
  const t5 = trayText();
  ok(/退出后自动重启成功 \(PID /.test(t5), 'tray.log 记录退出后自动重启成功');
  ok((t5.match(/退出后自动重启成功/g) || []).length === 1, '退出自动重启只发生一次');
  ok((t5.match(/探活触发的自动重启成功/g) || []).length === 1, '健康探活自动重启仍只发生一次 (未与退出监督双重启)');
  ok(pidsSeen().length === 3, '总 PID 数为 3 (初始 + 健康重启 + 退出重启), 无双重启', JSON.stringify(pidsSeen()));

  // 外部正常关闭 (退出码 0) 不应自动重启
  const tok = (() => { try { return fs.readFileSync(path.join(lapp, 'LanShelf', 'local.token'), 'utf8').trim(); } catch { return ''; } })();
  ok(!!tok, '找到临时实例 local.token');
  const sd = await httpPost(PORT, '/api/shutdown', { 'x-local-token': tok }, 3000);
  ok(sd.status === 200, '外部调用 /api/shutdown 返回 200', 'status=' + sd.status);
  let zeroSeen = false;
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    if (new RegExp('服务进程退出 pid=' + pid3 + ' exitCode=0').test(trayText())) { zeroSeen = true; break; }
  }
  ok(zeroSeen, '托盘观察到服务退出码 0 (外部正常关闭)');
  ok(/服务正常退出或非异常退出, 不自动重启/.test(trayText()), '退出码 0 不触发自动重启');
  await sleep(1200);
  ok(!(await portBusy(PORT)), '退出码 0 后端口保持关闭, 未被自动重启');
  ok(pidsSeen().length === 3, '退出码 0 后没有新 PID');

  // 等托盘自己退出 (TRAY_EXIT_AFTER_SECONDS=32)
  let trayExited = false;
  for (let i = 0; i < 100; i++) { await sleep(300); if (!(await portBusy(PORT)) && /托盘已退出/.test(trayText())) { trayExited = true; break; } }
  ok(trayExited, '托盘到点退出: 日志有"托盘已退出"且端口释放');
  for (const pid of pidsSeen()) {
    let alive = true;
    try { process.kill(pid, 0); } catch { alive = false; }
    ok(!alive, 'node PID ' + pid + ' 已不在 (退出时收走)');
  }
} catch (e) {
  fail++;
  console.log('  XX 异常: ' + (e && e.stack || e));
} finally {
  // 清理: 先按日志里记录的 node PID 连树杀, 再杀托盘
  try {
    const txt = fs.readFileSync(path.join(logs, 'tray.log'), 'utf8');
    for (const m of txt.matchAll(/已启动 node \(PID (\d+)\),端口/g)) killTree(Number(m[1]));
  } catch {}
  for (const c of children) { try { c.kill(); } catch {} }
  await sleep(300);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
}

console.log('\ntrayhealthcheck: 通过 ' + pass + ' 条, 失败 ' + fail + ' 条');
process.exit(fail ? 1 : 0);
