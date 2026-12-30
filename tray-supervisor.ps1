# ===============================================================
#  Lan Shelf - 托盘监督器 (服务进程启停与健康探活)
#  本文件以 UTF-8(带 BOM)保存: Windows PowerShell 5.1 读无 BOM 的 .ps1 会按系统
#  ANSI 代码页解码, 中文注释与文案在非 65001 的机器上会变乱码.
#
#  职责 (T-20261216-09 从 tray.ps1 抽出): 只管"服务进程"这一层 --
#    1) 定位 node, 日志轮转, 拉起 node server.js, 确认端口真的通了;
#    2) 协作关闭 (POST /api/shutdown, 只认托盘令牌) 与 taskkill 兜底;
#    3) 健康探活: 定时打 /api/stats, 连续失败到阈值自动重启, 先留痕再动手;
#    4) 菜单"重启服务"的落地动作;
#    5) 进程退出监督: 非主动退出且退出码非 0 时按退避与上限自动重启,
#       主动 Stop/Restart 不触发, 与健康探活共用重启互斥.
#
#  不做什么: 不建窗口, 不画图标, 不弹气泡, 不碰 WinForms. 需要告诉用户什么时,
#  一律经 $script:SupUi 里的注入点, 由 tray.ps1 提供真实实现.
#
#  加载方式: 由 tray.ps1 以 dot-source 载入同一脚本作用域, 所以 $script: 下的
#  Port / Root / ServerJs / LogDir / OutLog / ErrLog / Proc / Owned 与本文件的
#  函数共享同一份状态, 与抽出前完全一致. 宿主必须提供:
#    $script:SupUi        UI 注入点, 见下
#    Write-TrayLog        日志 (tray.ps1)
#    Get-ErrText          错误文案提取 (tray.ps1)
#    Invoke-LocalApiAsync 后台请求 (tray.ps1)
#
#  $script:SupUi 的五个注入点 (缺一个就在调用处抛错, 不静默降级):
#    Balloon        (ms, title, text, icon)  弹系统托盘气泡; 内部自带"图标还没建好"的判断
#    Alert          (title, text)            模态消息框, 用于"我没法重启它"这类需要用户读的话
#    NewTimer       (ms, tickScriptBlock)     建一个周期定时器并 Start, 返回句柄
#    RestartBalloon ()                       重启成功后的气泡 (正文要等 /api/config 回来)
#    OnRestartOk    ()                       重启成功后收尾: 清待重启标记 + 刷新菜单文案 + 弹气泡
# ===============================================================
# UI 注入点. tray.ps1 在 dot-source 本文件之前赋值; 单测可直接换成桩.
# 未赋值时这里保持 $null, 调用处会抛 "不能对 Null 值表达式调用方法", 属预期失败, 不静默跳过.
if (-not (Get-Variable -Name SupUi -Scope Script -ErrorAction SilentlyContinue)) {
  $script:SupUi = $null
}
# 退出监督状态. Stopping 标记主动停止/重启窗口; SupervisorRestarting 为健康探活与退出监督共用的重启互斥.
$script:Stopping = $false
$script:SupervisorRestarting = $false
$script:ExitWatchTimer = $null
$script:ExitRestartTimer = $null
$script:ExitRestartPending = $false
$script:RapidExitCount = 0
$script:LastStartAt = $null
$script:DiagStartOffset = [long]0
$script:OutStartOffset = [long]0
$script:ServerGeneration = 0
$script:ExitGiveUpWarned = $false
# --------------------------------------------------------------- 端口 / 日志
function Test-PortBusy([int]$p) {  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $iar = $client.BeginConnect('127.0.0.1', $p, $null, $null)
    if ($iar.AsyncWaitHandle.WaitOne(400)) { $client.EndConnect($iar); return $true }
    return $false
  } catch { return $false }
  finally { $client.Close() }
}

# server.err.log 最后几行,启动失败时用来告诉用户到底为什么
function Get-ErrLogTail([int]$lines = 8) {
  try {
    if (Test-Path -LiteralPath $script:ErrLog) {
      $tail = @(Get-Content -LiteralPath $script:ErrLog -Tail $lines -ErrorAction Stop)
      if ($tail.Count) { return ($tail -join ' / ') }
    }
  } catch { }
  return ''
}

# --------------------------------------------------------------- 服务进程
function Start-Server {
  if (Test-PortBusy $script:Port) {
    Write-TrayLog "端口 $($script:Port) 已被占用,接管现有服务,不再另起进程"
    $script:Owned = $false
    return $true
  }
  if (-not (Test-Path -LiteralPath $script:LogDir)) { New-Item -ItemType Directory -Force -Path $script:LogDir | Out-Null }

  # 日志轮转:server.out.log 无限长下去迟早几个 GB(每行一个请求).
  # 趁 node 还没起来(文件没被占用)超过 5MB 就改名成 server.out.1.log 覆盖上一份.
  try {
    $maxLog = 5MB
    foreach ($pair in @(@($script:OutLog, 'server.out.1.log'), @($script:ErrLog, 'server.err.1.log'))) {
      if (-not (Test-Path -LiteralPath $pair[0])) { continue }
      $len = (Get-Item -LiteralPath $pair[0] -ErrorAction Stop).Length
      if ($len -le $maxLog) { continue }
      $old = Join-Path $script:LogDir $pair[1]
      Move-Item -LiteralPath $pair[0] -Destination $old -Force
      Write-TrayLog ("{0} 已超过 {1:N0} MB,轮转为 {2}" -f (Split-Path -Leaf $pair[0]), ($len / 1MB), $pair[1])
    }
  } catch { Write-TrayLog "日志轮转失败(不影响启动): $(Get-ErrText $_)" }

  # ── 定位 node ─────────────────────────────────────────────────────────
  # 两级: LANSHELF_NODE 显式覆盖 -> 跟随 PATH.
  # 为什么要有第一级: 便携版自带 node, 或者机器上装了好几份想钉死其中一份时,
  # 只有"跟随 PATH"就没法指定了. 本项目所有可调项都是环境变量优先, 这条照办.
  # 为什么反过来(把 "系统全局 C:\Program Files\nodejs" 提到 PATH 前面)不做:
  #   1) "系统全局"在 nvm-windows / scoop / volta / 绿色 zip 的机器上根本没有
  #      可靠定义 -- nvm 的 Program Files\nodejs 是指向 %APPDATA%\nvm\vXX 的
  #      junction, scoop 之类干脆没写注册表键, 硬钉死会漏;
  #   2) 跟随 PATH 时, 托盘用的 node 和用户在 CMD 里 `node -v` 看到的是同一个,
  #      排查时不会出现"手动跑正常, 托盘跑就挂"这种分裂.
  $nodePath = $null
  $nodeFrom = 'PATH'
  if ($env:LANSHELF_NODE) {
    # 允许带引号(从资源管理器"复制文件地址"粘过来常带), 允许 %VAR% 形式
    $cand = [Environment]::ExpandEnvironmentVariables($env:LANSHELF_NODE.Trim().Trim('"'))
    if (-not (Test-Path -LiteralPath $cand -PathType Leaf)) {
      # 给了却不存在就**明确失败**, 不静默退回 PATH:
      # 静默退回会让人以为覆盖生效了, 实际跑的还是别的那份, 排查更费时间.
      throw "LANSHELF_NODE 指向的文件不存在: $cand"
    }
    $nodePath = (Get-Item -LiteralPath $cand).FullName
    $nodeFrom = 'LANSHELF_NODE'
  } else {
    $node = (Get-Command node.exe -ErrorAction SilentlyContinue)
    if (-not $node) { $node = (Get-Command node -ErrorAction SilentlyContinue) }
    if (-not $node) { throw '未找到 node,请先安装 Node.js 并加入 PATH(或用环境变量 LANSHELF_NODE 指定 node.exe 的完整路径).' }
    $nodePath = $node.Source
  }

  # 把"这次到底用了哪个 node"写进日志.
  # 同一份 tray.ps1 从桌面双击(经 wscript, 继承**系统级** PATH)和从终端手工跑
  # (继承**当前会话** PATH)可能解析到不同版本 -- 2026-10-21 实测这台机器上分别是
  # v24.21.0 和 v22.22.2. 出问题时第一件要确认的就是跑的是哪份, 现在不用猜.
  # 探版本要起一个短命 node 进程(约 50ms), 只在启动时一次; 失败只记"版本未知",
  # 绝不因为探版本失败而影响启动.
  $nodeVer = '版本未知'
  try {
    $v = (& $nodePath -v 2>&1 | Out-String).Trim()
    if ($v) { $nodeVer = $v }
  } catch { }
  Write-TrayLog "node ($nodeFrom): $nodePath [$nodeVer]"

  # 网页"运行日志"分区要读这两个日志文件,但它们是**这里**用 -RedirectStandardOutput 写出来的,
  # node 自己并不知道路径.用环境变量告诉它(Start-Process 的子进程继承父进程环境变量),
  # 否则装到 Program Files / 只读 U 盘上时日志会跑到 %LOCALAPPDATA%,而 server.js 还去
  # 程序目录的 logs\ 找,页面上就是"日志一直是空的".
  # (文件顶部已经设过一次,这里再设是为了防止 LogDir 在中途被改动过)
  $env:LANSHELF_LOG_DIR = $script:LogDir

  $diagLogPath = Join-Path $script:LogDir 'server.diag.log'
  $script:DiagStartOffset = Get-FileLengthOrZero $diagLogPath
  $script:OutStartOffset = Get-FileLengthOrZero $script:OutLog
  $script:ServerGeneration = [int]$script:ServerGeneration + 1
  $script:LastStartAt = Get-Date

  $script:Proc = Start-Process -FilePath $nodePath `
    -ArgumentList ('"{0}"' -f $script:ServerJs) `
    -WorkingDirectory $script:Root `
    -WindowStyle Hidden `
    -RedirectStandardOutput $script:OutLog `
    -RedirectStandardError $script:ErrLog `
    -PassThru
  # 光看"进程起来了"不算数:端口没通就说明 node 自己退出了(比如 8787 被占),
  # 这时候不能报成功,否则用户打开网页只会看到空白.
  $deadline = (Get-Date).AddSeconds(6)
  while ((Get-Date) -lt $deadline) {
    if ($script:Proc.HasExited) { break }
    if (Test-PortBusy $script:Port) {
      $script:Owned = $true
      $script:LastStartAt = Get-Date
      Write-TrayLog "已启动 node (PID $($script:Proc.Id)),端口 $($script:Port)"
      return $true
    }
    Start-Sleep -Milliseconds 200
  }
  $tail = Get-ErrLogTail
  $code = ''
  try { if ($script:Proc.HasExited) { $code = "(退出码 $($script:Proc.ExitCode))" } } catch { }
  try { if (-not $script:Proc.HasExited) { $script:Proc.Kill() } } catch { }
  $script:Proc = $null
  $script:Owned = $false
  $script:LastStartAt = $null
  throw "node 启动了但端口 $($script:Port) 一直没通$code.$tail"
}

function Stop-Server {
  $script:Stopping = $true
  try {
    Cancel-ExitRestart
    if ($script:Owned -and $script:Proc -and -not $script:Proc.HasExited) {
      $pidToKill = $script:Proc.Id
      $closed = $false
      # 2026-12-15 第 4 步: 先试协作关闭 -- POST /api/shutdown, 只认托盘令牌 x-local-token.
      # 服务正常应答后最多等 3 秒让它自己 (drain 后) 退出; 不应答/超时/拒绝走 taskkill 兜底.
      # 用同步 Invoke-RestMethod: Stop-Server 会在消息循环退出后的 finally 里被调,
      # 那时不能依赖 WinForms 定时器回调 (Invoke-LocalApiAsync 是给 UI 线程用的).
      try {
        $tok = Get-LocalToken
        if ($tok) {
          $t0 = Get-Date
          try {
            $null = Invoke-RestMethod -Uri "http://127.0.0.1:$($script:Port)/api/shutdown" -Method Post -Headers @{ 'X-Local-Token' = $tok } -TimeoutSec 2 -ErrorAction Stop
          } catch {
            Write-TrayLog "优雅关闭请求未成功: $(Get-ErrText $_)"
          }
          while (((Get-Date) - $t0).TotalMilliseconds -lt 3000) {
            if ($script:Proc.HasExited) { $closed = $true; break }
            Start-Sleep -Milliseconds 100
          }
          if ($script:Proc.HasExited) { $closed = $true }
        }
      } catch { }
      if ($closed) {
        Write-TrayLog "已优雅关闭 node (PID $pidToKill)"
      } else {
        try {
          Write-TrayLog "优雅关闭未在 3 秒内完成, 改为强制结束 node (PID $pidToKill)"
          # /T 连整棵进程树一起收:node 可能正拉着 ffmpeg / PowerShell 生成缩略图,
          # 只杀 node 会留下它们占着缓存文件
          & taskkill.exe /PID $pidToKill /T /F 2>&1 | Out-Null
          if (-not $script:Proc.WaitForExit(3000)) { $script:Proc.Kill(); $script:Proc.WaitForExit(2000) | Out-Null }
          Write-TrayLog "已结束 node (PID $pidToKill)"
        } catch {
          try { $script:Proc.Kill(); $script:Proc.WaitForExit(2000) | Out-Null; Write-TrayLog "已强制结束 node (PID $($script:Proc.Id))" }
          catch { Write-TrayLog "结束 node 失败: $(Get-ErrText $_)" }
        }
      }
    }
    $script:Proc = $null
    $script:Owned = $false
    $script:LastStartAt = $null
  } finally {
    $script:Stopping = $false
  }
}

function Restart-Server {
  Stop-Server
  Start-Sleep -Milliseconds 600
  return (Start-Server)
}

# 用户显式重启 (菜单/托盘操作): 清快速退出计数与停止告警. 健康探活/退出监督的自动重启不走这里.
function Restart-ServerExplicit {
  $script:RapidExitCount = 0
  $script:ExitGiveUpWarned = $false
  return (Restart-Server)
}

# 服务连续稳定运行超过 Get-ExitStableMs 后, 才清快速退出计数和停止告警.
function Reset-RapidExitIfStable {
  if (-not $script:Owned -or -not $script:LastStartAt) { return $false }
  $elapsed = ((Get-Date) - $script:LastStartAt).TotalMilliseconds
  if ($elapsed -lt (Get-ExitStableMs)) { return $false }
  if ($script:RapidExitCount -ne 0 -or $script:ExitGiveUpWarned) {
    $script:RapidExitCount = 0
    $script:ExitGiveUpWarned = $false
  }
  return $true
}

<# ---------------- 健康探活 (2026-12-15 第 3 步) ----------------
   背景: Start-Server 只在启动时探一次端口, 之后再也不检查. 服务卡死时端口仍通但 HTTP 不应答.
   这里每 HEALTH_INTERVAL_MS (默认 30s) 打一次 /api/stats (短超时 3s),
   连续 HEALTH_FAIL_MAX (默认 3) 次失败 -> 自动重启并留日志.
   服务进程异常退出由退出监督 (Check-ServerExit) 处理, 健康探活只在端口通且 HTTP 不通时累计.
   四条约束 (草案 3.2):
     1) 只在端口通且 HTTP 不通时才累计失败 -- 端口都不通交给退出监督或外部停止.
     2) 请求要短超时 (HEALTH_TIMEOUT_SEC=3), 不让检测周期被拖长.
     3) 先写 tray.log 再重启, 否则自动重启看起来像无缘无故.
     4) 仅在 $script:Owned 为真时重启 (服务不是本托盘拉起的, 不去动它).
   为了可测: 状态机 Health-Decide 与 Health-OnProbeResult 是纯函数 (可 dot-source 后
   注入桩测); 网络入口是 Health-ProbeOnce (发一次请求, 回调里进状态机).
   环境变量: LANSHELF_HEALTH=0 关闭探活; HEALTH_INTERVAL_MS / HEALTH_TIMEOUT_SEC /
   HEALTH_FAIL_MAX 可覆盖 (验收用). #>
$script:HealthFailCount = 0
$script:HealthTimer = $null
$script:HealthBusy = $false
$script:HealthWasFailing = $false

function Get-HealthIntervalMs {
  $v = 0
  if ($env:HEALTH_INTERVAL_MS -and [int]::TryParse($env:HEALTH_INTERVAL_MS, [ref]$v) -and $v -ge 200) { return $v }
  return 30000
}
function Get-HealthTimeoutSec {
  $v = 0
  if ($env:HEALTH_TIMEOUT_SEC -and [int]::TryParse($env:HEALTH_TIMEOUT_SEC, [ref]$v) -and $v -ge 1) { return $v }
  return 3
}
function Get-HealthFailMax {
  $v = 0
  if ($env:HEALTH_FAIL_MAX -and [int]::TryParse($env:HEALTH_FAIL_MAX, [ref]$v) -and $v -ge 1) { return $v }
  return 3
}

<# 纯状态机: 吃一次探活结果, 回下一步动作.
   入参 ok = 这次请求成功与否; portBusy = 端口通不通; owned = 是否本托盘拉起的.
   返回 'ok' (清零继续) | 'ignore' (端口不通或不是本托盘的服务, 不动计数) | 'fail' (计数+1 未到阈值)
        | 'restart' (到阈值, 该重启了). 不碰网络/进程, 方便单测. #>
function Health-Decide([bool]$ok, [bool]$portBusy, [bool]$owned) {
  if ($ok) {
    $script:HealthFailCount = 0
    return 'ok'
  }
  if (-not $portBusy) {
    # 端口都不通: 可能是用户手动停了, 不记为"卡死"失败; 计数保持原样
    return 'ignore'
  }
  if (-not $owned) { return 'ignore' }
  $script:HealthFailCount++
  if ($script:HealthFailCount -ge (Get-HealthFailMax)) {
    return 'restart'
  }
  return 'fail'
}

<# 把一次探活的结果落到托盘动作上.
   默认走 Restart-Server; 单测时可先设 $script:HealthRestartHook = { param($n) ... } 接管. #>
function Health-OnProbeResult([bool]$ok, [string]$errText) {
  if ($script:SupervisorRestarting -or $script:ExitRestartPending) { return 'ignore' }
  if ($script:Owned -and $script:Proc -and -not $script:Stopping) {
    $procExited = $false
    try { $procExited = [bool]$script:Proc.HasExited } catch { $procExited = $false }
    if ($procExited) {
      $null = Check-ServerExit
      return 'exited'
    }
  }
  $busy = Test-PortBusy $script:Port
  $act = Health-Decide $ok $busy ([bool]$script:Owned)
  if ($act -eq 'ok') {
    if ($script:HealthFailCount -eq 0 -and $script:HealthWasFailing) {
      Write-TrayLog '探活恢复: /api/stats 重新应答, 失败计数清零'
    }
    $script:HealthWasFailing = $false
    $null = Reset-RapidExitIfStable
    return 'ok'
  }
  if ($act -eq 'ignore') { return 'ignore' }
  $script:HealthWasFailing = $true
  $max = Get-HealthFailMax
  if ($act -eq 'fail') {
    Write-TrayLog "探活失败 $($script:HealthFailCount)/$max (端口通但 /api/stats 未应答: $errText)"
    return 'fail'
  }
  # restart: 到阈值. 先留痕再动手 (约束 3)
  Write-TrayLog "探活连续 $($script:HealthFailCount) 次失败 (端口通但 /api/stats 未应答: $errText): 自动重启服务"
  if ($script:SupervisorRestarting -or $script:ExitRestartPending) {
    Write-TrayLog '探活判定需要重启, 但退出监督已安排重启或正在重启, 不重复触发'
    return 'restart'
  }
  $script:SupervisorRestarting = $true
  try {
    $fresh = $false
    if ($script:HealthRestartHook) {
      $fresh = & $script:HealthRestartHook $script:HealthFailCount
    } else {
      $fresh = Restart-Server
    }
    if ($fresh -and $script:Owned) {
      Write-TrayLog '探活触发的自动重启成功'
      $script:HealthFailCount = 0
      $script:HealthWasFailing = $false
      if (-not $script:HealthRestartHook) { try { & $script:SupUi.RestartBalloon } catch { Write-TrayLog "重启后气泡失败: $(Get-ErrText $_)" } }
    } elseif ($fresh -and -not $script:Owned) {
      # H-05: 重启调用成功但端口已被非本托盘的服务占用: 不当作"没起来"报错弹 Warning;
      # 与退出重启路径一致不接管该端口, 停止本轮探活重启并清零健康计数.
      Write-TrayLog '探活触发的自动重启停止: 端口已被非本托盘的服务占用, 不接管也不继续重启'
      $script:HealthFailCount = 0
      $script:HealthWasFailing = $false
    } else {
      Write-TrayLog '探活触发的自动重启失败: 服务没有起来'
      try { & $script:SupUi.Balloon 4000 'Lan Shelf - 服务没有响应' "连续 $max 次探活失败, 自动重启没有成功. 详情见 logs\tray.log." 'Warning' } catch { }
    }
  } catch {
    Write-TrayLog "探活触发的自动重启异常: $(Get-ErrText $_)"
  } finally {
    $script:SupervisorRestarting = $false
  }
  return 'restart'
}

<# 发一次探活请求. 用 Invoke-LocalApiAsync 的短超时 (约束 2).
   不阻塞 UI: 结果在回调里进状态机. 同一时刻最多一个在飞 ($script:HealthBusy). #>
function Health-ProbeOnce {
  if ($script:HealthBusy -or $script:SupervisorRestarting -or $script:ExitRestartPending) { return }
  $script:HealthBusy = $true
  $tsec = Get-HealthTimeoutSec
  $gen = $script:ServerGeneration
  Invoke-LocalApiAsync -Path '/api/stats' -TimeoutSec $tsec -Tag $gen -OnDone {
    param($tag, $res)
    $script:HealthBusy = $false
    if ($tag -ne $script:ServerGeneration) { return }
    $ok = [bool]($res -and $res.ok)
    $errTxt = if ($ok) { '' } else { if ($res -and $res.error) { [string]$res.error } else { '无响应' } }
    $null = Health-OnProbeResult $ok $errTxt
  }
}

function Start-HealthWatch {
  if ($env:LANSHELF_HEALTH -eq '0') { Write-TrayLog '健康探活已关闭 (LANSHELF_HEALTH=0)'; return }
  if ($script:HealthTimer) { return }
  $ms = Get-HealthIntervalMs
  $tm = & $script:SupUi.NewTimer $ms {
    try { Health-ProbeOnce } catch { Write-TrayLog "探活调度异常: $(Get-ErrText $_)" }
  }
  $script:HealthTimer = $tm
  Write-TrayLog "健康探活已启动: 每 $ms ms 一次 /api/stats, 超时 $(Get-HealthTimeoutSec)s, 连续 $(Get-HealthFailMax) 次失败自动重启"
}

<# ---------------- 退出监督 (T-20261218-09 Q-08) ----------------
   服务进程非主动退出且退出码非 0 时自动重启, 退出码 0 视为外部正常关闭不重启.
   主动 Stop-Server/Restart-Server 窗口内由 $script:Stopping 屏蔽退出监听; 重启动作与
   健康探活共用 $script:SupervisorRestarting 互斥, 退出后延迟重启经 SupUi.NewTimer 调度.
   快速退出定义: 进程存活不足 Get-ExitStableMs (默认 60s) 即再次退出.
   计数语义 (H-04): RapidExitCount = 已安排/已消耗的自动重启尝试序号; 快速退出或启动失败都让序号 +1,
   每次失败的尝试只推进一次. 第 1..Get-ExitMaxRestarts (默认 3) 次尝试按 1s/2s/4s... 退避, 单次延迟上限 30s;
   超过上限 (第 max+1 次需要重启时) 停止自动重启并弹一次 Warning 气泡. 进程稳定存活超过阈值或用户显式重启时才清零计数.
   环境变量: LANSHELF_EXIT_WATCH=0 关闭退出监督; LANSHELF_EXIT_POLL_MS / LANSHELF_EXIT_STABLE_MS /
   LANSHELF_EXIT_MAX / LANSHELF_EXIT_BACKOFF_MS 可覆盖 (验收用). #>
function Get-ExitPollMs {
  $v = 0
  if ($env:LANSHELF_EXIT_POLL_MS -and [int]::TryParse($env:LANSHELF_EXIT_POLL_MS, [ref]$v) -and $v -ge 100) { return $v }
  return 1000
}
function Get-ExitStableMs {
  $v = 0
  if ($env:LANSHELF_EXIT_STABLE_MS -and [int]::TryParse($env:LANSHELF_EXIT_STABLE_MS, [ref]$v) -and $v -ge 100) { return $v }
  return 60000
}
function Get-ExitMaxRestarts {
  $v = 0
  if ($env:LANSHELF_EXIT_MAX -and [int]::TryParse($env:LANSHELF_EXIT_MAX, [ref]$v) -and $v -ge 1) { return $v }
  return 3
}
function Get-ExitBackoffMs([int]$rapidCount) {
  $base = 1000
  $v = 0
  if ($env:LANSHELF_EXIT_BACKOFF_MS -and [int]::TryParse($env:LANSHELF_EXIT_BACKOFF_MS, [ref]$v) -and $v -ge 10) { $base = $v }
  $n = [Math]::Max(0, $rapidCount - 1)
  $d = $base * [Math]::Pow(2, $n)
  if ($d -ge 30000) { return 30000 }
  return [int]$d
}

<# 纯决策: 退出码, 是否主动停止, 是否本托盘拉起, 当前快速退出计数.
   返回 'none' (不重启) | 'restart' (允许自动重启) | 'giveup' (达到上限停止并告警). #>
function Exit-Decide([int]$code, [bool]$stopped, [bool]$owned, [int]$rapidCount) {
  if ($stopped) { return 'none' }
  if (-not $owned) { return 'none' }
  if ($code -eq 0) { return 'none' }
  # H-04: rapidCount 是"即将进行的自动重启尝试序号", 超过上限 (max+1) 才停止; 允许 1..max 共 max 次尝试.
  if ($rapidCount -gt (Get-ExitMaxRestarts)) { return 'giveup' }
  return 'restart'
}

function Get-FileLengthOrZero([string]$path) {
  try {
    if (Test-Path -LiteralPath $path) { return [long](Get-Item -LiteralPath $path -ErrorAction Stop).Length }
  } catch { }
  return [long]0
}

function Read-LogSlice([string]$path, [long]$offset) {
  try {
    if (-not (Test-Path -LiteralPath $path)) { return '' }
    $fi = Get-Item -LiteralPath $path -ErrorAction Stop
    if ($offset -lt 0 -or $offset -gt $fi.Length) { $offset = [long]0 }
    $fs = [System.IO.File]::Open($path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    try {
      if ($offset -gt 0) { [void]$fs.Seek($offset, [System.IO.SeekOrigin]::Begin) }
      $sr = New-Object System.IO.StreamReader -ArgumentList $fs, ([System.Text.Encoding]::UTF8)
      try { return $sr.ReadToEnd() } finally { $sr.Dispose() }
    } finally { $fs.Dispose() }
  } catch { return '' }
}

<# 从本次进程启动后新增的日志片段里提取退出原因.
   优先 server.diag.log 的 fatal/shutdown begin 结构化行, 缺失时回退 server.out.log 的优雅关闭行. #>
function Get-ServerExitReason {
  $reason = ''
  $diagPath = Join-Path $script:LogDir 'server.diag.log'
  $diagTxt = Read-LogSlice $diagPath ([long]$script:DiagStartOffset)
  if ($diagTxt) {
    foreach ($ln in ($diagTxt -split "`r?`n")) {
      if ($ln -match 'fatal kind=(\S+) reason=(\S+) exitCode=(\d+)') { $reason = $Matches[2] }
      elseif ($ln -match 'shutdown begin reason=(\S+) exitCode=(\d+)') { if (-not $reason) { $reason = $Matches[1] } }
    }
  }
  if (-not $reason) {
    $outTxt = Read-LogSlice $script:OutLog ([long]$script:OutStartOffset)
    if ($outTxt) {
      foreach ($ln in ($outTxt -split "`r?`n")) {
        if ($ln -match '开始优雅关闭 \(([^)]+)\)') { $reason = $Matches[1] }
        elseif ($ln -match '致命未捕获异常 \(([^)]+)\)') { if (-not $reason) { $reason = $Matches[1] } }
      }
    }
  }
  if (-not $reason) { $reason = 'unknown' }
  return $reason
}

<# 提取退出码. 进程退出码可用时优先采用 (含 0); 否则只解析 server.diag.log 中带
   [YYYY-MM-DD HH:mm:ss] 时间戳前缀的 fatal/shutdown begin 结构化行, 不解析
   server.out.log (访问日志里的 "退出码 N" 文本不能当作进程退出码). 仍未知返回 $null. #>
function Get-ServerExitCode([System.Nullable[int]]$processCode = $null) {
  if ($null -ne $processCode) { return [int]$processCode }
  $code = $null
  $diagPath = Join-Path $script:LogDir 'server.diag.log'
  $diagTxt = Read-LogSlice $diagPath ([long]$script:DiagStartOffset)
  if ($diagTxt) {
    foreach ($ln in ($diagTxt -split "`r?`n")) {
      if ($ln -match '^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] fatal kind=\S+ reason=\S+ exitCode=(\d+)') { $code = [int]$Matches[1] }
      elseif ($ln -match '^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] shutdown begin reason=\S+ exitCode=(\d+)') { if ($null -eq $code) { $code = [int]$Matches[1] } }
    }
  }
  return $code
}

function Cancel-ExitRestart {
  $script:ExitRestartPending = $false
  if ($script:ExitRestartTimer) {
    $t = $script:ExitRestartTimer
    $script:ExitRestartTimer = $null
    try { $t.Stop() } catch { }
    try { $t.Dispose() } catch { }
  }
}

function Schedule-ExitRestart([int]$delayMs) {
  Cancel-ExitRestart
  $script:ExitRestartPending = $true
  try {
    $tm = & $script:SupUi.NewTimer $delayMs {
      try { Invoke-ExitRestart } catch {
        Write-TrayLog "退出后自动重启异常: $(Get-ErrText $_)"
        $script:ExitRestartPending = $false
      }
    }
    $script:ExitRestartTimer = $tm
  } catch {
    $script:ExitRestartPending = $false
    throw
  }
}

function Invoke-ExitRestart {
  $timer = $script:ExitRestartTimer
  $script:ExitRestartTimer = $null
  if ($timer) { try { $timer.Stop() } catch { }; try { $timer.Dispose() } catch { } }
  if (-not $script:ExitRestartPending) { return }
  $script:ExitRestartPending = $false
  if ($script:Stopping) { Write-TrayLog '退出后自动重启已取消: 托盘正在主动停止服务'; return }
  if ($script:SupervisorRestarting) { Write-TrayLog '退出后自动重启已跳过: 已有重启正在进行'; return }
  $script:SupervisorRestarting = $true
  try {
    $attempt = $script:RapidExitCount
    Write-TrayLog "退出后自动重启: 第 $attempt 次尝试"
    $fresh = $false
    $errText = ''
    try { $fresh = Start-Server } catch { $errText = Get-ErrText $_ }
    if ($fresh -and $script:Owned) {
      $newPid = ''
      try { $newPid = $script:Proc.Id } catch { }
      Write-TrayLog "退出后自动重启成功 (PID $newPid)"
      $script:HealthFailCount = 0
      $script:HealthWasFailing = $false
      return
    }
    if ($fresh -and -not $script:Owned) {
      Write-TrayLog '退出后自动重启停止: 端口已被非本托盘的服务占用, 不接管也不继续重启'
      return
    }
    if ($errText) { Write-TrayLog "退出后自动重启失败: $errText" } else { Write-TrayLog '退出后自动重启失败: 服务没有起来' }
    $max = Get-ExitMaxRestarts
    # H-04: 快速退出发生时 Check-ServerExit 已把本次尝试计入 RapidExitCount; 这里只有"启动失败"再推进一次,
    # 每次失败的尝试只计一次: 下一次尝试序号 = count+1, 超过 max 即达上限. 退避按序号 1s/2s/4s...
    $script:RapidExitCount++
    if ($script:RapidExitCount -gt $max) {
      $script:RapidExitCount = $max
      Write-TrayLog "连续 $max 次自动重启尝试均失败或快速退出, 已达上限 $max, 停止自动重启; 详情见 logs\tray.log"
      if (-not $script:ExitGiveUpWarned) {
        $script:ExitGiveUpWarned = $true
        try { & $script:SupUi.Balloon 4000 'Lan Shelf - 服务启动失败' "服务连续 $max 次快速退出或启动失败, 已停止自动重启. 详情见 logs\tray.log." 'Warning' } catch { }
      }
    } else {
      $delay = Get-ExitBackoffMs $script:RapidExitCount
      Write-TrayLog "准备再次自动重启: 第 $($script:RapidExitCount) 次尝试, 延迟 ${delay}ms"
      Schedule-ExitRestart $delay
    }
  } finally {
    $script:SupervisorRestarting = $false
  }
}

function Check-ServerExit {
  if ($script:Stopping) { return 'stopped' }
  if ($script:SupervisorRestarting) { return 'busy' }
  $proc = $script:Proc
  if (-not $proc) { return 'none' }
  $exited = $false
  try { $exited = [bool]$proc.HasExited } catch { return 'none' }
  if (-not $exited) {
    $null = Reset-RapidExitIfStable
    return 'alive'
  }
  $wasOwned = [bool]$script:Owned
  $procPid = 0
  try { $procPid = [int]$proc.Id } catch { }
  $rawCode = $null
  try { $null = $proc.WaitForExit(1000) } catch { }
  try { $rawCode = $proc.ExitCode } catch { $rawCode = $null }
  $loggedCode = Get-ServerExitCode $rawCode
  $code = 1
  if ($null -ne $loggedCode) { $code = [int]$loggedCode }
  elseif ($null -ne $rawCode) { $code = [int]$rawCode }
  $reason = Get-ServerExitReason
  $script:Proc = $null
  $script:Owned = $false
  $elapsedMs = -1
  if ($script:LastStartAt) { $elapsedMs = [int]((Get-Date) - $script:LastStartAt).TotalMilliseconds }
  if (-not $wasOwned) {
    Write-TrayLog "非本托盘拉起的进程对象已结束 pid=$procPid exitCode=$code, 不自动重启"
    return 'none'
  }
  $stableMs = Get-ExitStableMs
  if ($elapsedMs -lt 0 -or $elapsedMs -ge $stableMs) { $rapid = 1 } else { $rapid = $script:RapidExitCount + 1 }
  $script:RapidExitCount = $rapid
  $max = Get-ExitMaxRestarts
  $action = Exit-Decide $code $false $wasOwned $rapid
  Write-TrayLog "服务进程退出 pid=$procPid exitCode=$code reason=$reason 运行时长=${elapsedMs}ms 快速退出=$rapid/$max"
  if ($action -eq 'none') {
    Write-TrayLog '服务正常退出或非异常退出, 不自动重启'
    if ($code -eq 0) { $script:RapidExitCount = 0 }
    return 'none'
  }
  if ($action -eq 'giveup') {
    $script:RapidExitCount = $max
    Write-TrayLog "连续 $max 次自动重启尝试均快速退出, 已达上限 $max, 停止自动重启; 详情见 logs\tray.log"
    if (-not $script:ExitGiveUpWarned) {
      $script:ExitGiveUpWarned = $true
      try { & $script:SupUi.Balloon 4000 'Lan Shelf - 服务启动失败' "服务连续 $max 次快速退出, 已停止自动重启. 详情见 logs\tray.log." 'Warning' } catch { }
    }
    return 'giveup'
  }
  $delay = Get-ExitBackoffMs $rapid
  Write-TrayLog "准备自动重启服务: 第 $rapid 次快速退出, 延迟 ${delay}ms"
  Schedule-ExitRestart $delay
  return 'restart'
}

function Start-ExitWatch {
  if ($env:LANSHELF_EXIT_WATCH -eq '0') { Write-TrayLog '退出监督已关闭 (LANSHELF_EXIT_WATCH=0)'; return }
  if ($script:ExitWatchTimer) { return }
  $ms = Get-ExitPollMs
  $tm = & $script:SupUi.NewTimer $ms {
    try { $null = Check-ServerExit } catch { Write-TrayLog "退出监督调度异常: $(Get-ErrText $_)" }
  }
  $script:ExitWatchTimer = $tm
  Write-TrayLog "退出监督已启动: 每 $ms ms 检查一次服务进程"
}

function Stop-ExitWatch {
  if ($script:ExitWatchTimer) {
    $t = $script:ExitWatchTimer
    $script:ExitWatchTimer = $null
    try { $t.Stop() } catch { }
    try { $t.Dispose() } catch { }
  }
  Cancel-ExitRestart
}

# 菜单里"重启服务"的落地动作.
# ⚠ Start-Server 在"端口已被占用"时**返回 $true**(接管现有服务),所以不能拿返回值
#   判断成败;要看 $script:Owned -- 重启完还是 false 就说明服务不是本托盘拉起来的,
#   那种情况如实说明(以前那条 else 分支永远走不到,会弹"已重启"骗人).
function Start-RestartNow {
  if (-not $script:Owned -and (Test-PortBusy $script:Port)) {
    Write-TrayLog '重启请求被拒:端口上的服务不是本托盘拉起的'
    & $script:SupUi.Alert '需要重启服务' (
      "端口 $($script:Port) 上的服务不是本托盘拉起来的,我没法重启它.`n`n" +
      "请手动结束那个进程再启动,或者退出本托盘后用 启动托盘.vbs 重开一次.")
    return
  }
  # 这里**不弹**"正在重启服务"的气球:重启实测就 1~2 秒,弹一个马上又被"已重启"顶掉
  # 的气球纯属累赘.只留"已重启"那个.
  try {
    $fresh = Restart-ServerExplicit
  } catch {
    Write-TrayLog "重启服务失败: $(Get-ErrText $_)"
    & $script:SupUi.Alert '需要重启服务' "重启失败:`n`n$(Get-ErrText $_)"
    return
  }
  if ($fresh -and $script:Owned) {
    & $script:SupUi.OnRestartOk
    # 2026-11-12 删掉悬空调用 Queue-LegacyCacheBalloon: 全项目无此函数定义,
    # 托盘菜单[重启服务]每次都抛 CommandNotFoundException 并写一条"重启失败".
    # Show-RestartBalloon 的 320-321 行已把 Missing / Notes(含旧缓存提醒)拼进正文,
    # 这里不需要再排队弹一次. 见 test/定案-真机运行日志专项-2026-11-12.md 3 节.
  } elseif ($fresh) {
    Write-TrayLog '重启后端口被别的进程接管了(不是本托盘启动的),设置留到它下次启动时生效'
    try { & $script:SupUi.Balloon 3000 'Lan Shelf - 服务不是本托盘拉起的' "端口 $($script:Port) 上已有别的进程在提供服务,本托盘没有重启它." 'Warning' } catch { }
  } else {
    try { & $script:SupUi.Balloon 3000 'Lan Shelf - 重启失败' '服务没有起来,详情见 logs\tray.log.' 'Error' } catch { }
  }
}
