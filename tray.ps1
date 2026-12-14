# ===============================================================
#  Lan Shelf - 系统托盘宿主
#  本文件以 UTF-8(带 BOM)保存:Windows PowerShell 5.1 读无 BOM 的 .ps1 会按系统
#  ANSI 代码页解码,在非 65001 的机器上所有中文(消息框,快捷方式名)都会变乱码.
#  由 启动托盘.vbs 以隐藏窗口方式调用(那个 .vbs 才是纯 ASCII,无 BOM).
#
#  职责(2026-10-21 起收窄成四条):
#    1) 通知区域放一个托盘图标 + 右键菜单,只留**网页做不到**的 OS 级动作;
#    2) 后台拉起 node server.js(无窗口),stdout/stderr 重定向到 logs\,退出时一并收掉子进程;
#    3) 开机自动启动 / 重启服务 / 复制本机与局域网地址;
#    4) 启动气泡(地址 + 还没配好的项).
#
#  ⚠ 设置界面已经**全部搬到网页**了(public/index.html 里的 #setPage,菜单"打开设置..."开它).
#    这里以前有 15 个手写坐标的 WinForms 窗口 -- 共享文件夹 / 账号密码 / 缩略图缓存 /
#    视频播放 / Sharp 路径 / 封面规则 / 运行日志 / 搜索索引 / 子文件夹权限,合计约 7600 行,
#    已整体删除. **不要再往这个文件里加设置窗口**: 网页那边表单行/开关/确认框/目录选择器
#    都是可复用的,加一页的成本远低于在这里再量一遍坐标.
#    唯一保留 WinForms 的理由是托盘图标本身(NotifyIcon / ContextMenuStrip 只存在于
#    System.Windows.Forms),"彻底移除 WinForms" = 放弃托盘图标,所以目标是压缩使用面.
# ===============================================================

$ErrorActionPreference = 'Stop'

$script:Root     = $PSScriptRoot
$script:ServerJs = Join-Path $script:Root 'server.js'
# 程序目录能不能写:装到 Program Files(默认只给 Users 读取+执行),只读共享,
# 某些 U 盘上时,托盘连自己的日志都建不出来.写不了就把日志改到用户目录去.
$script:RootWritable = $true
try {
  $probe = Join-Path $script:Root ('.write-test.' + $PID)
  Set-Content -LiteralPath $probe -Value 'x' -ErrorAction Stop
  Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue
} catch {
  $script:RootWritable = $false
}
$script:LogDir   = Join-Path $script:Root 'logs'
if (-not $script:RootWritable -and $env:LOCALAPPDATA) {
  $script:LogDir = Join-Path $env:LOCALAPPDATA 'LanShelf\logs'
}
$script:OutLog   = Join-Path $script:LogDir 'server.out.log'
$script:ErrLog   = Join-Path $script:LogDir 'server.err.log'
$script:TrayLog  = Join-Path $script:LogDir 'tray.log'

$script:Port     = 8787
if ($env:PORT) {
  $parsedPort = 0
  if ([int]::TryParse($env:PORT, [ref]$parsedPort) -and $parsedPort -ge 1 -and $parsedPort -le 65535) {
    $script:Port = $parsedPort
  }
}
# 启动气泡读不到配置时的兜底显示:以前写死一个开发机路径,
# 新机器第一次启动会显示一个用户根本没配过,也不存在的目录,所以改成留空.
$script:DataRoot = if ($env:BROWSE_ROOT) { $env:BROWSE_ROOT } else { '' }
$script:Url      = "http://127.0.0.1:$($script:Port)/"
$script:Proc     = $null
$script:Owned    = $false   # 是否由本托盘拉起(决定退出时要不要杀)
# 网页端"运行日志"分区要读 logs\ 下的两个文件,但它们是**这里**用
# -RedirectStandardOutput 写出来的,node 自己并不知道路径.见 Start-Server 里的赋值.
$env:LANSHELF_LOG_DIR = $script:LogDir

# 醒目用的 emoji 字形:**必须**用 ConvertFromUtf32 拼出来,不能在源码里写死 4 字节字符--
# Windows PowerShell 5.1 按 UTF-16 读 .ps1,遇到源码里的代理对容易出岔子;
# 用码点生成就与文件编码无关了.只给启动气泡用(右键菜单只上色,不改文字).
$script:EmojiFolder  = [char]::ConvertFromUtf32(0x1F4C1)   # 📁
$script:EmojiLock    = [char]::ConvertFromUtf32(0x1F512)   # 🔒

# 菜单里"重启服务"那一项的对象.挂到 $script: 上是因为 Set-MenuRestartText 是
# 脚本级函数,看不到主流程里的局部变量.
$script:MiRestart = $null
# 有设置已保存但本进程还没按它跑(比如手工改过 search.json 的引擎):菜单那一项要提醒.
# 状态来自 /api/config 的 search.enginePendingRestart,每次拉开菜单都刷一次.
$script:EnginePending = $false

function Write-TrayLog([string]$msg) {
  try {
    if (-not (Test-Path -LiteralPath $script:LogDir)) { New-Item -ItemType Directory -Force -Path $script:LogDir | Out-Null }
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
    # 不能用 Add-Content -Encoding UTF8:Windows PowerShell 5.1 会写入 BOM
    $enc = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::AppendAllText($script:TrayLog, $line + [Environment]::NewLine, $enc)
  } catch { }
}

function Get-ErrText($err) {
  $m = ''
  try {
    if ($err.ErrorDetails -and $err.ErrorDetails.Message) { $m = $err.ErrorDetails.Message }
  } catch { }
  if ($m) {
    try { $obj = $m | ConvertFrom-Json; if ($obj.error) { return [string]$obj.error } } catch { }
    return $m
  }
  if ($err.Exception -and $err.Exception.Message) { return $err.Exception.Message }
  return [string]$err
}

# ================================================== 后台请求(不冻结界面)
# 气泡和菜单标注都要问服务端,而消息循环跑在 UI 线程上:同步发一个请求会让托盘假死.
# 所以走后台 runspace,完成后用 WinForms 定时器回到 UI 线程.
# (网页端不存在这个问题 -- 它本来就是浏览器里跑,自己有事件循环.)

# 在独立 runspace 里执行的脚本:只依赖传进去的参数,避免作用域问题
$script:AsyncWorker = @'
param($Port, $Path, $Method, $Json, $TimeoutSec, $Token)
$uri = "http://127.0.0.1:$Port$Path"
$headers = @{}
if ($Token) { $headers['X-Local-Token'] = $Token }
try {
  if ([string]::IsNullOrEmpty($Json)) {
    return @{ ok = $true; data = Invoke-RestMethod -Uri $uri -Method $Method -Headers $headers -TimeoutSec $TimeoutSec }
  }
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($Json)
  return @{ ok = $true; data = Invoke-RestMethod -Uri $uri -Method $Method -Headers $headers -Body $bytes -ContentType 'application/json; charset=utf-8' -TimeoutSec $TimeoutSec }
} catch {
  $m = ''
  try { if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $m = $_.ErrorDetails.Message } } catch { }
  if ($m) { try { $o = $m | ConvertFrom-Json; if ($o.error) { $m = [string]$o.error } } catch { } }
  if (-not $m) { $m = $_.Exception.Message }
  return @{ ok = $false; error = $m }
}
'@

# 在飞的后台任务:必须留引用,否则定时器会被 GC 掉
$script:BgTimers = New-Object System.Collections.ArrayList

function Invoke-LocalApiAsync {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [string]$Method = 'Get',
    [string]$Json = $null,
    [int]$TimeoutSec = 60,
    [scriptblock]$OnDone,
    $Tag = $null
  )
  $tok = Get-LocalToken
  $ps = [System.Management.Automation.PowerShell]::Create()
  $null = $ps.AddScript($script:AsyncWorker)
  $null = $ps.AddArgument($script:Port); $null = $ps.AddArgument($Path); $null = $ps.AddArgument($Method)
  $null = $ps.AddArgument($Json); $null = $ps.AddArgument($TimeoutSec); $null = $ps.AddArgument($tok)
  try { $handle = $ps.BeginInvoke() }
  catch {
    try { $ps.Dispose() } catch { }
    if ($OnDone) { & $OnDone $Tag @{ ok = $false; error = (Get-ErrText $_) } }
    return
  }
  $timer = New-Object System.Windows.Forms.Timer
  # 60 毫秒一查:本地接口都是个位数毫秒,这个粒度决定了"请求回来多久界面才有反应".
  $timer.Interval = 60
  # 状态挂在 Tag 上:Tick 里不能依赖本函数的局部变量(那时函数早就返回了)
  # -- 顺便把 path/开始时刻也带上:回调里要用来记"哪个接口慢了多少毫秒"
  $timer.Tag = @{ ps = $ps; handle = $handle; onDone = $OnDone; tag = $Tag; path = $Path; t0 = (Get-Date) }
  $null = $script:BgTimers.Add($timer)
  $timer.add_Tick({
    param($sender, $eventArgs)
    $st = $sender.Tag
    if (-not $st) { $sender.Stop(); return }
    if (-not $st.handle.IsCompleted) { return }
    $sender.Stop()
    $result = $null
    try {
      $out = $st.ps.EndInvoke($st.handle)
      if ($out -and @($out).Count -gt 0) {
        $result = @($out)[@($out).Count - 1]
      } elseif ($st.ps.Streams.Error.Count -gt 0) {
        $result = @{ ok = $false; error = (($st.ps.Streams.Error | ForEach-Object { $_.ToString() }) -join ' / ') }
      } else {
        $result = @{ ok = $false; error = '服务没有返回内容' }
      }
    } catch {
      $result = @{ ok = $false; error = (Get-ErrText $_) }
    } finally {
      try { $sender.Dispose() } catch { }
      try { $script:BgTimers.Remove($sender) } catch { }
      try { $st.ps.Dispose() } catch { }
    }
    if ($st.onDone) { & $st.onDone $st.tag $result }
    # 慢请求留个痕:托盘"点了没反应"这类问题,下次直接看 tray.log 就知道卡在哪个接口.
    # 只记超过 1.5 秒的(正常接口都是几十毫秒,不然日志会被刷满).
    try {
      $ms = [int]((Get-Date) - $st.t0).TotalMilliseconds
      if ($ms -ge 1500) { Write-TrayLog ("接口偏慢:{0} 用了 {1} ms(ok={2})" -f $st.path, $ms, $result.ok) }
    } catch { }
  })
  $timer.Start()
}

# 服务端一旦启用了登录,连本机的接口调用也要凭据.托盘不去猜密码,
# 而是用服务端生成的随机令牌.新版放在用户自己的 LOCALAPPDATA\LanShelf 下
# (默认权限只有这个用户能读),老版本放在安装目录里,两个位置都找一遍.
#
# ⚠ 这份令牌**只给托盘自己用**(气泡和菜单标注读 /api/config).网页端拿不到它,
#   也不该拿:网页改用"同源本机页面"放行(server.js 的 isLocalPageRequest),
#   把令牌塞进浏览器等于把"本机管理员"权限发给任何能读到那个页面的人.
function Get-LocalToken {
  $cands = @()
  if ($env:LOCALAPPDATA) { $cands += (Join-Path $env:LOCALAPPDATA 'LanShelf\local.token') }
  $cands += (Join-Path $script:Root 'local.token')
  foreach ($f in $cands) {
    try {
      $t = (Get-Content -LiteralPath $f -Raw -ErrorAction Stop).Trim()
      if ($t) { return $t }
    } catch { }
  }
  return ''
}

# --------------------------------------------------------------- 局域网地址
# 取一个"看起来真实"的 IPv4(排除回环和 WellKnown 来源).取不到就退回计算机名 --
# 那种地址不一定能打开,但比留空强.
# 注意:服务端 /api/config 也带了一份 lanUrls(见 server.js 的 lanUrls()),但那是
# **服务起来之后**才拿得到;菜单的"复制局域网地址"必须在服务没起来时也能用,所以这里
# 自己算一份,不依赖接口.
function Get-LanUrl {
  try {
    $ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
           Where-Object { $_.IPAddress -ne '127.0.0.1' -and $_.PrefixOrigin -ne 'WellKnown' } |
           Select-Object -First 1 -ExpandProperty IPAddress)
    if (-not $ip) { $ip = $env:COMPUTERNAME }
    return "http://${ip}:$($script:Port)/"
  } catch { return '' }
}

# --------------------------------------------------------------- 提示气泡
# 所有提示统一走系统托盘气泡(Shell_NotifyIcon / NotifyIcon.ShowBalloonTip).
# 它有几条**改不掉**的限制,记在这里免得以后白花时间去"调气泡":
#   1) 整段正文只有一个颜色;标题栏固定显示宿主程序名(会显示成"Windows PowerShell")--
#      ShowBalloonTip 没有任何参数能改那一行.所以"要紧性"只能靠气泡图标
#      (Warning 图标 = 左边黄三角 + 蓝框),正文里不写颜色符号.
#   2) 时长参数在 Win10/11 上是空谈:那是 XP/Vista 时代的东西,现在由系统决定
#      (默认约 5 秒,或跟随用户的辅助功能设置).
#   3) 系统里关掉本应用的通知,或开了"专注助手"时,气泡会**静默消失**--
#      日志里还留着"启动气泡文案"那一行,屏幕上什么都没有.这才是"提醒没看到"的真正原因.
#   4) 布局完全不可控:没有内边距/圆角/富文本/按钮,换行只能靠转义换行符,
#      emoji 能不能显示取决于系统字体.想彻底不像"系统气泡",只能自绘通知窗口.
# 但**标题(第一个参数)是我们自己写的**,所以项目名要写在标题里(见下面各处的气泡调用).
#
# 气泡里**不列**文件夹路径:配好之后文件夹可能有几十个,全铺在气泡里又长又没用,
# 路径去网页设置页(共享文件夹分区)看,或者看日志里的"启动气泡:文件夹=...".
# 气泡只留:本机地址 + 还没配好的那两项 + 真问题 + 一句操作提示.

# 把 /api/config 的结果整理成气泡要用的那几块.启动气泡和重启气泡**共用**这一份,
# 免得两处各写一套,慢慢长歪 -- 以前"已重启"那条连项目名都没有,就是这么来的.
# $res 是 Invoke-LocalApiAsync 回调给的那个哈希:读失败时 ok = $false.
function Get-ConfigSummary($res) {
  $folderList = @()         # 配好的文件夹(只写日志,不进气泡)
  $notes = @()              # 真正的问题(程序目录不可写,配置损坏...)
  $noFolder = $false        # 还没添加文件夹
  $noAccount = $false       # 还没设置登录账号
  if ($res -and $res.ok) {
    foreach ($f in @($res.data.folders)) { if ($f -and $f.path) { $folderList += [string]$f.path } }
    if (-not $folderList.Count) { $noFolder = $true }
    # 服务端报的问题(程序目录不可写,配置损坏...)也带一句
    foreach ($w in @($res.data.warnings)) { if ($w) { $notes += [string]$w } }
    # 账号数单独给一个 userCount: 过滤后的 /api/config 不再带账号名单(那是管理视角的东西,
    # 不给局域网浏览者), 但托盘气泡只需要"有没有账号"这一个数.
    if ([int]($res.data.userCount) -le 0) { $noAccount = $true }
  } else {
    # 读不到配置:不知道配没配文件夹,只能按服务端环境变量兜底,兜不到就当作没配
    if ($script:DataRoot) { $folderList = @($script:DataRoot) } else { $noFolder = $true }
  }
  # 程序目录不可写时,托盘自己的日志也已经改到用户目录了,这里一并说明
  if (-not $script:RootWritable) {
    $notes = @('程序目录不可写(配置/日志已放到用户目录)') + $notes
  }
  # 提醒靠**气泡图标**表达(Warning 图标 -> 左边黄三角 + 蓝框),正文里不写警告字符:
  #   "未添加文件夹 / 未设置登录账号"里**有一项还没弄**,或者有真问题 -> Warning 图标;
  #   两项都弄好了 -> Info 图标.
  $missing = @()
  if ($noFolder) { $missing += "$($script:EmojiFolder) 未添加文件夹" }
  if ($noAccount) { $missing += "$($script:EmojiLock) 未设置登录账号" }
  $folderText = if ($folderList.Count) { $folderList -join ',' } else { '未添加文件夹' }
  return @{
    FolderList = $folderList
    FolderText = $folderText      # 只写日志用(气泡里不列路径,也不列"几个文件夹")
    Notes      = $notes            # 真问题
    Missing    = $missing          # 还没配的那两项(启动气泡才列)
    HasWarn    = ($noFolder -or $noAccount -or ($notes.Count -gt 0))
  }
}

function Show-StartupBalloon {
  Invoke-LocalApiAsync -Path '/api/config' -TimeoutSec 5 -OnDone {
    param($tag, $res)
    $ni = $script:Ni
    if (-not $ni) { return }
    $s = Get-ConfigSummary $res
    Write-TrayLog "启动气泡:文件夹=$($s.FolderText)(配置读取$(if ($res -and $res.ok) { '成功' } else { "失败:$($res.error)" }))"
    foreach ($n in $s.Notes) { Write-TrayLog "启动提醒:$n" }
    foreach ($n in $s.Missing) { Write-TrayLog "启动提醒:$n" }
    # 正文:地址 + (缺的那两项)+(真问题)+ 一句提示.**不写文件夹路径**.
    $tip = "本机:$($script:Url)"
    if ($s.Missing.Count) { $tip += "`n" + ($s.Missing -join "`n") }
    if ($s.Notes.Count) { $tip += "`n`n" + ($s.Notes -join "`n") }
    # 上面什么都没加时用单换行:以前"都配好了"的气泡里会多出一行空白.
    # 引导语改成"右键 -> 打开设置...":设置界面已经搬到网页,不再是托盘里那些小窗口.
    $tip += $(if ($s.Missing.Count -or $s.Notes.Count) { "`n`n" } else { "`n" }) + '双击图标打开网页,右键"打开设置..."改配置.'
    $icon = if ($s.HasWarn) { 'Warning' } else { 'Info' }
    Write-TrayLog ("启动气泡文案[图标=$icon]:" + ($tip -replace "`r?`n", ' | '))
    # 项目名写在**标题**里(顶部那行宿主程序名改不掉,见上面的限制说明)
    try {
      $ni.ShowBalloonTip(6000, 'Lan Shelf 已启动', $tip, $icon)
    } catch { Write-TrayLog "弹启动气泡失败: $(Get-ErrText $_)" }
  }
}

# 重启成功后的气泡.正文专门等 /api/config 回来再弹 -- 气泡真弹出来了,
# 就说明新进程已经在端口上应答了,这比只报一句"已重启"有用得多.
# 万一配置读不回来(极小概率),也要给一条最简的,不能让"重启成功"变成一声不响.
function Show-RestartBalloon {
  Invoke-LocalApiAsync -Path '/api/config' -TimeoutSec 5 -OnDone {
    param($tag, $res)
    $ni = $script:Ni
    if (-not $ni) { return }
    if ($res -and $res.ok) {
      $s = Get-ConfigSummary $res
      # 正文 = 地址 + **还没配好的那两项** + 真问题:
      #   - "📁 未添加文件夹 / 🔒 未设置登录账号"要写 -- 它们是要用户动手的事,重启完顺手提醒一句正好
      #   - 但**不写"有几个文件夹"**:那不是问题也不是要处理的事(用户明确说不要)
      $tip = "本机:$($script:Url)`n局域网:$(Get-LanUrl)"
      if ($s.Missing.Count) { $tip += "`n" + ($s.Missing -join "`n") }
      if ($s.Notes.Count) { $tip += "`n`n" + ($s.Notes -join "`n") }
      # 图标和启动气泡一致:有一项还没配好 / 有真问题 -> 黄叹号;都配好了 -> 普通信息.
      $icon = if ($s.HasWarn) { 'Warning' } else { 'Info' }
    } else {
      $tip = "本机:$($script:Url)`n(配置读不回来,托盘菜单里可以再看看)"
      $icon = 'Warning'
    }
    Write-TrayLog ("重启气泡文案[图标=$icon]:" + ($tip -replace "`r?`n", ' | '))
    try { $ni.ShowBalloonTip(4000, 'Lan Shelf 已重启', $tip, $icon) }
    catch { Write-TrayLog "弹重启气泡失败: $(Get-ErrText $_)" }
  }
}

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
  throw "node 启动了但端口 $($script:Port) 一直没通$code.$tail"
}

function Stop-Server {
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
}

function Restart-Server {
  Stop-Server
  Start-Sleep -Milliseconds 600
  return (Start-Server)
}

<# ---------------- 健康探活 (2026-12-15 第 3 步) ----------------
   背景: Start-Server 只在启动时探一次端口, 之后再也不检查. 而 server.js 的
   uncaughtException 处理是"记日志继续跑", 所以服务卡死时托盘一无所知.
   这里每 HEALTH_INTERVAL_MS (默认 30s) 打一次 /api/stats (短超时 3s),
   连续 HEALTH_FAIL_MAX (默认 3) 次失败 -> 自动重启并留日志.
   四条约束 (草案 3.2):
     1) 只在端口通且 HTTP 不通时才累计失败 -- 端口都不通是另一回事 (可能用户手动停了), 不计数.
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
$script:HealthRestarting = $false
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
  $busy = Test-PortBusy $script:Port
  $act = Health-Decide $ok $busy ([bool]$script:Owned)
  if ($act -eq 'ok') {
    if ($script:HealthFailCount -eq 0 -and $script:HealthWasFailing) {
      Write-TrayLog '探活恢复: /api/stats 重新应答, 失败计数清零'
    }
    $script:HealthWasFailing = $false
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
  if ($script:HealthRestarting) { return 'restart' }
  $script:HealthRestarting = $true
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
      if (-not $script:HealthRestartHook) { try { Show-RestartBalloon } catch { Write-TrayLog "重启后气泡失败: $(Get-ErrText $_)" } }
    } else {
      Write-TrayLog '探活触发的自动重启失败: 服务没有起来'
      try { if ($script:Ni) { $script:Ni.ShowBalloonTip(4000, 'Lan Shelf - 服务没有响应', "连续 $max 次探活失败, 自动重启没有成功. 详情见 logs\tray.log.", 'Warning') } } catch { }
    }
  } catch {
    Write-TrayLog "探活触发的自动重启异常: $(Get-ErrText $_)"
  } finally {
    $script:HealthRestarting = $false
  }
  return 'restart'
}

<# 发一次探活请求. 用 Invoke-LocalApiAsync 的短超时 (约束 2).
   不阻塞 UI: 结果在回调里进状态机. 同一时刻最多一个在飞 ($script:HealthBusy). #>
function Health-ProbeOnce {
  if ($script:HealthBusy -or $script:HealthRestarting) { return }
  $script:HealthBusy = $true
  $tsec = Get-HealthTimeoutSec
  Invoke-LocalApiAsync -Path '/api/stats' -TimeoutSec $tsec -OnDone {
    param($tag, $res)
    $script:HealthBusy = $false
    $ok = [bool]($res -and $res.ok)
    $errTxt = if ($ok) { '' } else { if ($res -and $res.error) { [string]$res.error } else { '无响应' } }
    $null = Health-OnProbeResult $ok $errTxt
  }
}

function Start-HealthWatch {
  if ($env:LANSHELF_HEALTH -eq '0') { Write-TrayLog '健康探活已关闭 (LANSHELF_HEALTH=0)'; return }
  if ($script:HealthTimer) { return }
  $ms = Get-HealthIntervalMs
  $tm = New-Object System.Windows.Forms.Timer
  $tm.Interval = $ms
  $tm.add_Tick({
    try { Health-ProbeOnce } catch { Write-TrayLog "探活调度异常: $(Get-ErrText $_)" }
  })
  $tm.Start()
  $script:HealthTimer = $tm
  Write-TrayLog "健康探活已启动: 每 $ms ms 一次 /api/stats, 超时 $(Get-HealthTimeoutSec)s, 连续 $(Get-HealthFailMax) 次失败自动重启"
}

# 菜单里"重启服务"的落地动作.
# ⚠ Start-Server 在"端口已被占用"时**返回 $true**(接管现有服务),所以不能拿返回值
#   判断成败;要看 $script:Owned -- 重启完还是 false 就说明服务不是本托盘拉起来的,
#   那种情况如实说明(以前那条 else 分支永远走不到,会弹"已重启"骗人).
function Start-RestartNow {
  if (-not $script:Owned -and (Test-PortBusy $script:Port)) {
    Write-TrayLog '重启请求被拒:端口上的服务不是本托盘拉起的'
    [System.Windows.Forms.MessageBox]::Show(
      "端口 $($script:Port) 上的服务不是本托盘拉起来的,我没法重启它.`n`n" +
      "请手动结束那个进程再启动,或者退出本托盘后用 启动托盘.vbs 重开一次.",
      '需要重启服务', 'OK', 'Warning') | Out-Null
    return
  }
  # 这里**不弹**"正在重启服务"的气球:重启实测就 1~2 秒,弹一个马上又被"已重启"顶掉
  # 的气球纯属累赘.只留"已重启"那个.
  try {
    $fresh = Restart-Server
  } catch {
    Write-TrayLog "重启服务失败: $(Get-ErrText $_)"
    [System.Windows.Forms.MessageBox]::Show("重启失败:`n`n$(Get-ErrText $_)", '需要重启服务', 'OK', 'Warning') | Out-Null
    return
  }
  if ($fresh -and $script:Owned) {
    $script:EnginePending = $false
    Set-MenuRestartText $false
    Show-RestartBalloon
    # 2026-11-12 删掉悬空调用 Queue-LegacyCacheBalloon: 全项目无此函数定义,
    # 托盘菜单[重启服务]每次都抛 CommandNotFoundException 并写一条"重启失败".
    # Show-RestartBalloon 的 320-321 行已把 Missing / Notes(含旧缓存提醒)拼进正文,
    # 这里不需要再排队弹一次. 见 test/定案-真机运行日志专项-2026-11-12.md 3 节.
  } elseif ($fresh) {
    Write-TrayLog '重启后端口被别的进程接管了(不是本托盘启动的),设置留到它下次启动时生效'
    try { $script:Ni.ShowBalloonTip(3000, 'Lan Shelf - 服务不是本托盘拉起的', "端口 $($script:Port) 上已有别的进程在提供服务,本托盘没有重启它.", 'Warning') } catch { }
  } else {
    try { $script:Ni.ShowBalloonTip(3000, 'Lan Shelf - 重启失败', '服务没有起来,详情见 logs\tray.log.', 'Error') } catch { }
  }
}

# 菜单里那一项的文案:有设置待重启时加个后缀,免得用户忘了(状态来自 /api/config 的
# search.enginePendingRestart,每次拉开菜单都会刷新)
function Set-MenuRestartText([bool]$pending) {
  if (-not $script:MiRestart) { return }
  try {
    $want = if ($pending) { '重启服务(有设置待生效)' } else { '重启服务' }
    if ($script:MiRestart.Text -ne $want) {
      $script:MiRestart.Text = $want
      if ($pending) { Write-TrayLog '菜单标注:有设置待重启' }
    }
  } catch { }
}

# --------------------------------------------------------------- 托盘图标
function New-FolderIcon {
  $bmp = New-Object System.Drawing.Bitmap(32, 32, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  try {
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)

    $blue = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 76, 154, 255))
    $dark = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 40, 110, 200))
    $white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)
    try {
      # 文件夹:标签 + 主体
      $g.FillRectangle($dark, 3, 6, 12, 6)
      $g.FillRectangle($blue, 3, 10, 26, 16)
      # 播放三角,暗示这是一个媒体浏览器
      $pts = @(
        (New-Object System.Drawing.Point(13, 13)),
        (New-Object System.Drawing.Point(13, 23)),
        (New-Object System.Drawing.Point(22, 18))
      )
      $g.FillPolygon($white, $pts)
    } finally { $blue.Dispose(); $dark.Dispose(); $white.Dispose() }
  } finally { $g.Dispose() }
  return $bmp
}

function New-TrayIcon {
  try {
    $script:IconBmp = New-FolderIcon
    return [System.Drawing.Icon]::FromHandle($script:IconBmp.GetHicon())
  } catch {
    Write-TrayLog "绘制图标失败,改用系统图标: $(Get-ErrText $_)"
    return [System.Drawing.SystemIcons]::Application
  }
}

# ------------------------------------------------------------- 开机自动启动
function Get-StartupLnk {
  $startup = [Environment]::GetFolderPath('Startup')
  return (Join-Path $startup 'Lan Shelf.lnk')
}

# 改名前那份快捷方式叫什么.改名后如果用户机器上还留着旧的,开机有可能启动两次,
# 所以托盘启动时搬一次,取消自启时也一并清掉.(这是唯一还需要提到旧名字的地方)
# 历史上用过两个旧名字,都列出来:最早是"本地文件浏览器.lnk",中间改成
# "File Browser.lnk",2026-10-20 统一改成"Lan Shelf.lnk".两份都认,谁在就搬谁.
function Get-LegacyStartupLnk {
  $startup = [Environment]::GetFolderPath('Startup')
  return @(
    (Join-Path $startup 'File Browser.lnk'),
    (Join-Path $startup '本地文件浏览器.lnk')
  )
}

# 旧快捷方式 -> 新快捷方式.先建新的再删旧的:万一建失败,旧的还在,不至于把自启弄丢.
function Update-LegacyStartupLnk {
  try {
    $new = Get-StartupLnk
    foreach ($old in (Get-LegacyStartupLnk)) {
      if ((Test-Path -LiteralPath $old) -and -not (Test-Path -LiteralPath $new)) {
        Set-AutoStart $true
        Remove-Item -LiteralPath $old -Force
        Write-TrayLog "开机自启快捷方式已改名: $((Split-Path $old -Leaf)) -> $((Split-Path $new -Leaf))"
      }
    }
  } catch { Write-TrayLog "开机自启快捷方式改名失败(不影响使用): $(Get-ErrText $_)" }
}

function Set-AutoStart([bool]$on) {
  $lnk = Get-StartupLnk
  if ($on) {
    $ws = New-Object -ComObject WScript.Shell
    $sc = $ws.CreateShortcut($lnk)
    $sc.TargetPath       = Join-Path $env:SystemRoot 'System32\wscript.exe'
    $sc.Arguments        = '"{0}"' -f (Join-Path $script:Root '启动托盘.vbs')
    $sc.WorkingDirectory  = $script:Root
    $sc.Description      = 'Lan Shelf (后台托盘运行)'
    $sc.WindowStyle      = 7
    $sc.Save()
    Write-TrayLog '已设置开机自动启动'
  } else {
    # 新名字和历史用过的两个旧名字都清掉,免得旧版留下的那份还在偷偷自启
    foreach ($f in (@($lnk) + (Get-LegacyStartupLnk))) {
      if (Test-Path -LiteralPath $f) { Remove-Item -LiteralPath $f -Force }
    }
    Write-TrayLog '已取消开机自动启动'
  }
}

# --------------------------------------------------------------- 打开东西
# 网页 / 文件夹这类"交给系统关联程序"的动作.网页做不到这一步(浏览器不许拉起本机程序),
# 所以它们必须留在托盘里.
function Open-Target([string]$target) {
  if (-not $target) { return $false }

  try { Start-Process $target -ErrorAction Stop; return $true }
  catch { Write-TrayLog "系统关联打不开[$target]:$($_.Exception.Message)" }

  # 网址再试常见浏览器(默认浏览器没设或没装的机器上很有用)
  if ($target -match '^https?://') {
    $browsers = @()
    if ($env:ProgramFiles) {
      $browsers += (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe')
      $browsers += (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe')
    }
    if (${env:ProgramFiles(x86)}) {
      $browsers += (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe')
      $browsers += (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe')
    }
    if ($env:LOCALAPPDATA) {
      $browsers += (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
    }
    foreach ($b in $browsers) {
      if ($b -and (Test-Path -LiteralPath $b)) {
        try { Start-Process -FilePath $b -ArgumentList $target -ErrorAction Stop; return $true }
        catch { Write-TrayLog "用 $b 打开失败:$($_.Exception.Message)" }
      }
    }
  }
  return $false
}

# 打开网页.$hash 是页面内的锚点标记,现在只用一个:
#   'set' -> 直接弹出网页的设置页(#setPage).托盘菜单"打开设置..."用它.
# 用同一个 Open-Target 走系统默认浏览器;打不开就给一句人话(以前这段在三个地方
# 各写了一遍消息框,现在收成一处).
function Open-WebPage([string]$hash = '') {
  $u = $script:Url
  if ($hash) { $u += '#' + $hash }
  if (Open-Target $u) { return $true }
  [System.Windows.Forms.MessageBox]::Show(
    "没能自动打开浏览器(多半是系统没设默认浏览器).`n`n请手动打开这个地址:`n$u",
    'Lan Shelf', 'OK', 'Warning') | Out-Null
  return $false
}

# 打开日志文件夹(资源管理器).留这一项不是为了看日志内容 -- 那在网页"运行日志"分区里有,
# 而是**服务起不来的时候**:那时候网页根本打不开,只有这里能看到 server.err.log 说了什么.
function Open-LogFolder {
  try {
    if (-not (Test-Path -LiteralPath $script:LogDir)) { New-Item -ItemType Directory -Force -Path $script:LogDir | Out-Null }
    $exe = Join-Path $env:SystemRoot 'explorer.exe'
    Start-Process -FilePath $exe -ArgumentList ('"{0}"' -f $script:LogDir) -ErrorAction Stop
  } catch {
    Write-TrayLog "打开日志文件夹失败: $(Get-ErrText $_)"
    [System.Windows.Forms.MessageBox]::Show("打开日志文件夹失败:`n`n$(Get-ErrText $_)`n`n路径是:`n$($script:LogDir)", 'Lan Shelf', 'OK', 'Warning') | Out-Null
  }
}

# ------------------------------------------- 菜单状态刷新(只刷"重启服务"那一项)
# 以前这里还负责把"设置共享文件夹 / 设置账号与密码"两项在没配好时标成琥珀黄.
# 那两项已经搬进网页设置页(那边的分区标题里直接写着"还没配"),菜单里不再有它们,
# 所以现在只剩一件事:服务端说"配置里的引擎 ≠ 本进程按的引擎"时,给"重启服务"加个后缀.
# 挂在菜单 Opening 上,每次拉开都是最新的(不用担心窗口里存完设置菜单还显示旧的).
function Update-MenuState {
  Invoke-LocalApiAsync -Path '/api/config' -TimeoutSec 5 -OnDone {
    param($tag, $res)
    if (-not $res -or -not $res.ok) { return }   # 读不到就保持原样,不瞎标
    $pend = $false
    try { $pend = [bool]$res.data.search.enginePendingRestart } catch { $pend = $false }
    $script:EnginePending = $pend
    Set-MenuRestartText $pend
  }
}

# ================================================================= 主流程
try {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  [System.Windows.Forms.Application]::EnableVisualStyles()

  # 界面上任何没被接住的异常,都不该再弹 .NET 那个
  # "Unhandled exception has occurred in your application"框:
  # 记进日志 + 给一句人话提示,托盘继续跑.
  # (TRAY_NO_ERROR_POPUP=1 时只记日志不弹框,方便自动化测试)
  [System.Windows.Forms.Application]::SetUnhandledExceptionMode(
    [System.Windows.Forms.UnhandledExceptionMode]::CatchException)
  [System.Windows.Forms.Application]::add_ThreadException({
    param($sender, $e)
    $ex = $e.Exception
    Write-TrayLog "界面操作出错(已拦下,托盘继续运行):$($ex.GetType().Name): $($ex.Message)"
    $first = ($ex.StackTrace -split "`r?`n")[0]
    if ($first) { Write-TrayLog "  at $first" }
    if (-not $env:TRAY_NO_ERROR_POPUP) {
      try {
        [System.Windows.Forms.MessageBox]::Show(
          "这个操作没成功(托盘还在运行,其它功能不受影响):`n`n$($ex.Message)`n`n详细错误记在日志里:`n$($script:TrayLog)",
          'Lan Shelf', 'OK', 'Warning') | Out-Null
      } catch { }
    }
  })
  [AppDomain]::CurrentDomain.add_UnhandledException({
    param($sender, $e)
    Write-TrayLog "后台线程出错: $($e.ExceptionObject)"
  })

  # 同一端口只允许一个托盘宿主.
  # 上一个托盘被任务管理器强杀时互斥体会变成"遗弃"状态,WaitOne 会抛
  # AbandonedMutexException 而不是返回 false -- 那属于可以接管的情况,不是"已在运行".
  $script:Mutex = New-Object System.Threading.Mutex($false, "Local\LanShelfTray_$($script:Port)")
  $held = $false
  try { $held = $script:Mutex.WaitOne(0) }
  catch [System.Threading.AbandonedMutexException] { $held = $true }
  if (-not $held) {
    Write-TrayLog "已有另一个托盘在端口 $($script:Port) 上运行,本次启动直接退出"
    [System.Windows.Forms.MessageBox]::Show(
      "Lan Shelf 托盘已经在运行 (端口 $($script:Port)).`n`n请在通知区域找到它的图标.",
      'Lan Shelf', 'OK', 'Information') | Out-Null
    exit 0
  }

  if (-not (Test-Path -LiteralPath $script:ServerJs)) { throw "找不到 server.js:$($script:ServerJs)" }

  # 只有拿到互斥体的那个实例会走到这里,所以搬家只做一次,也不会和别的实例抢
  Update-LegacyStartupLnk

  # $null = 接住返回值:Start-Server 成功时 return $true,裸调用会把那个 $true
  # 掉进管道(stdout 上多出一行 "True").托盘是隐藏窗口启动的,平时看不见,
  # 但从控制台手工跑或用 -File 调试时会看到,容易误以为出了什么事.
  $null = Start-Server

  $icon = New-TrayIcon
  $ni = New-Object System.Windows.Forms.NotifyIcon
  $script:Ni = $ni          # 后台回调(Show-StartupBalloon)要用,回调里看不到这里的局部变量
  $ni.Icon = $icon
  $ni.Text = "Lan Shelf - 端口 $($script:Port)"
  $ni.Visible = $true
  # 点气泡 = 打开网页.系统气泡本来就支持这个回调.
  $ni.add_BalloonTipClicked({ try { Open-WebPage } catch { Write-TrayLog "点气泡打开网页失败: $(Get-ErrText $_)" } })
  # 健康探活 (2026-12-15): 建完托盘图标就起表, 不等第一次气泡回调; 退出时 finally 里停表.
  try { Start-HealthWatch } catch { Write-TrayLog "启动健康探活失败: $(Get-ErrText $_)" }

  $menu = New-Object System.Windows.Forms.ContextMenuStrip

  # ---- 菜单结构(2026-10-21 收窄) ----
  # 12 项 -> 8 项可点.搬走的是原托盘那 15 个设置窗口(并成网页设置页的 8 个分区)和运行日志;
  # 留下的全是**网页做不到**的:开浏览器 / 开资源管理器 / 写剪贴板 / 杀进程 / 写注册表(自启).
  $miTitle = $menu.Items.Add("Lan Shelf  $($script:Url)")
  $miTitle.Enabled = $false
  $null = $menu.Items.Add('-')

  $miOpen = $menu.Items.Add('打开网页')
  $miOpen.Font = New-Object System.Drawing.Font($miOpen.Font, [System.Drawing.FontStyle]::Bold)
  # 设置页入口.以前这里是 5 个各带一个 WinForms 窗口的菜单项,现在合成一个:
  # 网页设置页那 9 个分区就是它们(字幕样式 / 共享文件夹 / 用户与账号 / 封面图 / 缓存 /
  # 视频播放 / 搜索与索引 / 运行日志 / 管理员与远程访问),手机上也能看(只读,改不了 -- 见下面的说明).
  # 这里**不写数字**: 分区加减过两次,每次都要满仓库找"6/7/8 个分区",现在直接列名字.
  $miSetup = $menu.Items.Add('打开设置...')

  $null = $menu.Items.Add('-')
  $miCopy = $menu.Items.Add('复制本机地址')
  $miLan  = $menu.Items.Add('复制局域网地址')

  $null = $menu.Items.Add('-')
  $miRestart = $menu.Items.Add('重启服务')
  # 挂到 $script: 上:Set-MenuRestartText(脚本级函数)要改它的文案(有设置待生效时加后缀)
  $script:MiRestart = $miRestart
  $miAuto = $menu.Items.Add('开机自动启动')
  $miAuto.CheckOnClick = $true
  # 启动文件夹取不到(个别机器上 GetFolderPath 返回空串)不能让它把整个托盘带崩,
  # 这里局部兜一下,取不到就当作"没设自启"
  try { $miAuto.Checked = [bool](Get-StartupLnk) -and (Test-Path -LiteralPath (Get-StartupLnk)) }
  catch { $miAuto.Checked = $false }
  $miLogDir = $menu.Items.Add('打开日志文件夹')

  $null = $menu.Items.Add('-')
  $miExit = $menu.Items.Add('退出(停止服务)')

  $miOpen.add_Click({ try { $null = Open-WebPage } catch { Write-TrayLog "打开网页失败: $(Get-ErrText $_)" } })
  $miSetup.add_Click({ try { $null = Open-WebPage 'set' } catch { Write-TrayLog "打开设置页失败: $(Get-ErrText $_)" } })
  $miCopy.add_Click({
    try {
      [System.Windows.Forms.Clipboard]::SetText($script:Url)
      $ni.ShowBalloonTip(1500, 'Lan Shelf - 已复制本机地址', $script:Url, 'Info')
    } catch {
      Write-TrayLog "复制地址失败: $(Get-ErrText $_)"
      [System.Windows.Forms.MessageBox]::Show("复制到剪贴板失败:`n`n$(Get-ErrText $_)`n`n地址是:$($script:Url)", 'Lan Shelf', 'OK', 'Warning') | Out-Null
    }
  })
  $miLan.add_Click({
    try {
      $u = Get-LanUrl
      if (-not $u) { $u = "http://$($env:COMPUTERNAME):$($script:Port)/" }
      [System.Windows.Forms.Clipboard]::SetText($u)
      $ni.ShowBalloonTip(2000, 'Lan Shelf - 已复制局域网地址', $u, 'Info')
    } catch {
      Write-TrayLog "复制局域网地址失败: $(Get-ErrText $_)"
      [System.Windows.Forms.MessageBox]::Show("取局域网地址或复制失败:`n`n$(Get-ErrText $_)", 'Lan Shelf', 'OK', 'Warning') | Out-Null
    }
  })
  $miRestart.add_Click({
    # 统一走 Start-RestartNow:它会先判断"这个服务是不是本托盘拉起来的",
    # 不是的话如实说明
    try { Start-RestartNow } catch { Write-TrayLog "重启失败: $(Get-ErrText $_)" }
  })
  $miAuto.add_Click({
    try { Set-AutoStart ([bool]$miAuto.Checked) }
    catch { Write-TrayLog "设置开机自启失败: $(Get-ErrText $_)"; $miAuto.Checked = -not $miAuto.Checked; $ni.ShowBalloonTip(3000, 'Lan Shelf - 设置失败', (Get-ErrText $_), 'Error') }
  })
  $miLogDir.add_Click({ Open-LogFolder })
  # 退出:只让消息循环结束.图标的隐藏/Dispose 统一交给下面的 finally--
  # 那两步万一抛异常(在菜单处理器里 Dispose NotifyIcon 是已知危险动作),
  # 放在 ExitThread 之前就会"图标没了,进程还在",之后再也退不出去.
  $miExit.add_Click({ [System.Windows.Forms.Application]::ExitThread() })

  $ni.ContextMenuStrip = $menu
  $ni.add_MouseDoubleClick({ try { $null = Open-WebPage } catch { Write-TrayLog "双击打开网页失败: $(Get-ErrText $_)" } })

  Show-StartupBalloon
  # 菜单里"重启服务"的文案也异步刷一次(跟气泡共用 /api/config,不额外卡启动)
  . Update-MenuState
  # 每次拉开菜单再刷一次:用户可能刚在网页里存完就右键看
  $menu.add_Opening({ . Update-MenuState })

  # 测试/自动化用:TRAY_SELFTEST=1 只跑几个后台请求,把结果写进日志后自行退出.
  # 用来验证"后台 runspace + 定时器回主线程"这条链路真的能跑通(气泡和菜单标注都靠它).
  if ($env:TRAY_SELFTEST) {
    $script:SelftestLog = @()
    $script:SelftestDone = $false
    Invoke-LocalApiAsync -Path '/api/config' -TimeoutSec 5 -OnDone {
      param($tag, $res)
      if ($res.ok) { $script:SelftestLog += "config=ok users=$(@($res.data.users).Count)" }
      else { $script:SelftestLog += "config=FAIL $($res.error)" }
      Invoke-LocalApiAsync -Path '/api/thumbcache' -TimeoutSec 20 -OnDone {
        param($t2, $r2)
        if ($r2.ok) { $script:SelftestLog += "thumbcache=ok files=$($r2.data.files)" }
        else { $script:SelftestLog += "thumbcache=FAIL $($r2.error)" }
        # 故意发一个服务端会拒绝的请求,确认错误文本能传回来
        Invoke-LocalApiAsync -Path '/api/roots' -Method Post -Json '{"bad":1}' -TimeoutSec 10 -OnDone {
          param($t3, $r3)
          $script:SelftestLog += $(if ($r3.ok) { 'badreq=ok(不该成功)' } else { "badreq=refused:$($r3.error)" })
          Write-TrayLog ('SELFTEST ' + ($script:SelftestLog -join ' | '))
          $script:SelftestDone = $true
        }
      }
    }
    $script:SelftestTimer = New-Object System.Windows.Forms.Timer
    $script:SelftestTimer.Interval = 300
    $script:SelftestTimer.add_Tick({
      if ($script:SelftestDone) {
        $script:SelftestTimer.Stop()
        [System.Windows.Forms.Application]::ExitThread()
      }
    })
    $script:SelftestTimer.Start()
  }

  # 测试/自动化用:设置 TRAY_EXIT_AFTER_SECONDS 可让托盘在 N 秒后自行退出.
  if ($env:TRAY_EXIT_AFTER_SECONDS) {
    $script:ExitTimer = New-Object System.Windows.Forms.Timer
    $script:ExitTimer.Interval = [int]$env:TRAY_EXIT_AFTER_SECONDS * 1000
    $script:ExitTimer.add_Tick({
      $script:ExitTimer.Stop()
      # 同样只结束消息循环;清理交给 finally,异常不会让退出卡住
      try { [System.Windows.Forms.Application]::ExitThread() }
      catch { Write-TrayLog "定时退出失败: $(Get-ErrText $_)" }
    })
    $script:ExitTimer.Start()
  }

  $ctx = New-Object System.Windows.Forms.ApplicationContext
  try {
    [System.Windows.Forms.Application]::Run($ctx)
  } finally {
    try { if ($script:HealthTimer) { $script:HealthTimer.Stop(); $script:HealthTimer.Dispose(); $script:HealthTimer = $null } } catch { }
    Stop-Server
    $ni.Visible = $false
    $ni.Dispose()
    if ($script:IconBmp) { $script:IconBmp.Dispose() }
    try { $script:Mutex.ReleaseMutex() } catch { }
    Write-TrayLog '托盘已退出'
  }
}
catch {
  Write-TrayLog "FATAL: $(Get-ErrText $_)"
  # 启动过程中出错也要把已经拉起的 node 收掉,避免端口被占死
  try { Stop-Server } catch { }
  try {
    Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue
    # 和上面 ThreadException 那条保持一致: 自动化测试时只记日志不弹框.
    # 不加这个的话, "LANSHELF_NODE 指向不存在文件" 这类启动期错误的验证会被
    # 模态框挂住 -- 进程卡在 MessageBox 上不退, 只能强杀, 测不出干净结果.
    if (-not $env:TRAY_NO_ERROR_POPUP) {
      [System.Windows.Forms.MessageBox]::Show(
        "启动失败:`n`n$(Get-ErrText $_)`n`n详情见:$($script:TrayLog)",
        'Lan Shelf', 'OK', 'Error') | Out-Null
    }
  } catch { }
  exit 1
}
