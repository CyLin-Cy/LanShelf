# ===============================================================
#  Everything 查询助手(常驻进程)
#
#  为什么是"常驻"而不是"每次搜索起一个":
#    PowerShell 启动 + Add-Type 编译 P/Invoke 大约要 300~800 ms,
#    每次搜索都起一个的话,比项目自带的文件名索引(10~60 ms)还慢.
#    所以这里启动一次,加载一次 SDK,然后用 stdin/stdout 收请求,回结果.
#
#  协议(每行一个 JSON):
#    输入:{"q":"997","roots":["H:\\","I:\\"],"kind":"image","type":"file","max":400}
#          kind: "image" | "video" | ""(空=不限类型,只对 type=file 有意义)
#          type: "file"(默认,只要文件)| "dir"(只要文件夹)
#          probe:true = **探活**:不搜东西,只回答"Everything 现在连得上吗,索引库加载了吗"
#                      (服务端在托盘点"刷新"/开窗口时发它)
#    输出:{"ok":true,"entries":[{"p":"H:\\a\\997.jpg","s":123,"t":1690000000000}],"total":37,"ms":3,"db":true,"version":"1.4.1032"}
#          或 {"ok":false,"error":"Everything 没有在运行"}
#          探活输出:{"ok":true,"probe":true,"db":true,"version":"1.4.1032"}
#    首行:{"ready":true,"version":"1.4.1.1026","db":true}
#    **version 三处都带**:它以前只在首行报一次,而首行是在服务启动时写的 -- 那时
#    Everything 往往还没跑起来,SDK 的三个 Get*Version 全返回 0,于是界面从此永远
#    显示"版本 0.0.0"(2026-10 用户实测:装好 Everything 后一直是 0.0.0).
#    现在每条回包都带上当前版本,服务端谁带新的就用新的,状态能自己长回来.
#
#  为什么每条结果都带 db:db 是"Everything 的索引库加载了没有".以前只在启动那一行报一次,
#  于是关了 Everything 之后服务端那边还一直以为"数据库已连接".每条都带上(=每次多一次
#  Everything_IsDBLoaded,微秒级),服务端就能用真实查询的结果刷新状态.
#
#  依赖:官方 SDK 的 Everything64.dll(同目录),Everything 客户端在运行.
#  本文件 UTF-8(无 BOM)+ LF 保存.
# ===============================================================
param(
  [string]$Dll = (Join-Path $PSScriptRoot 'Everything64.dll')
)

$ErrorActionPreference = 'Stop'

# ---- 输出:UTF-8,无 BOM,每行立刻 flush(Node 端按行读)----
$stdout = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), (New-Object System.Text.UTF8Encoding($false)))
$stdout.AutoFlush = $true
function Out-Line([string]$s) { $stdout.WriteLine($s); $stdout.Flush() }

# ---- 输入也必须显式按 UTF-8 读 ----
# 坑:stdin 被重定向时,[Console]::In.ReadLine() 用的是控制台的"输入代码页"
# (中文系统上是 936/GBK),Node 写出来的是 UTF-8 字节,于是"子"这种字会被解码成乱码,
# 拿去搜就是 0 条结果.所以这里绕开 Console,直接从标准输入流按 UTF-8 读.
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), (New-Object System.Text.UTF8Encoding($false)))
function In-Line() { return $stdin.ReadLine() }

# ---- 载入 dll:SetDllDirectory 让 DllImport("Everything64.dll") 能找到同目录那份 ----
$dllDir = Split-Path -Parent $Dll
$dllName = Split-Path -Leaf $Dll
if (-not (Test-Path -LiteralPath $Dll)) { Out-Line ('{"ready":false,"error":"找不到 ' + $dllName + '(' + $Dll + ')"}'); exit 1 }
if ([IntPtr]::Size -eq 4 -and $dllName -eq 'Everything64.dll') {
  Out-Line '{"ready":false,"error":"这是 64 位 dll,但当前 PowerShell 是 32 位"}'; exit 1
}

Add-Type -Namespace FbEv -Name Native -MemberDefinition @'
[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
public static extern bool SetDllDirectory(string lpPathName);
'@
[void][FbEv.Native]::SetDllDirectory($dllDir)

Add-Type -Namespace FbEv -Name Ev -MemberDefinition @'
[DllImport("Everything64.dll", CharSet = CharSet.Unicode)]
public static extern void Everything_SetSearchW(string lpString);
[DllImport("Everything64.dll")]
public static extern void Everything_SetMax(uint dwMax);
[DllImport("Everything64.dll")]
public static extern void Everything_SetRequestFlags(uint dwRequestFlags);
[DllImport("Everything64.dll", SetLastError = true)]
public static extern bool Everything_QueryW(bool bWait);
[DllImport("Everything64.dll")]
public static extern uint Everything_GetNumResults();
[DllImport("Everything64.dll")]
public static extern bool Everything_IsFileResult(uint dwIndex);
[DllImport("Everything64.dll", CharSet = CharSet.Unicode)]
public static extern uint Everything_GetResultFullPathNameW(uint dwIndex, System.Text.StringBuilder wbuf, uint wbuf_size_in_wchars);
[DllImport("Everything64.dll")]
public static extern bool Everything_GetResultSize(uint dwIndex, out long lpSize);
[DllImport("Everything64.dll")]
public static extern bool Everything_GetResultDateModified(uint dwIndex, out long lpDateModified);
[DllImport("Everything64.dll")]
public static extern void Everything_Reset();
[DllImport("Everything64.dll")]
public static extern uint Everything_GetLastError();
[DllImport("Everything64.dll")]
public static extern bool Everything_IsDBLoaded();
[DllImport("Everything64.dll")]
public static extern uint Everything_GetMajorVersion();
[DllImport("Everything64.dll")]
public static extern uint Everything_GetMinorVersion();
[DllImport("Everything64.dll")]
public static extern uint Everything_GetBuildNumber();
'@

# 请求标志:只要全路径.
# 为什么不在这里顺手把大小/时间也取回来:实测每多取一个字段就要多一次 P/Invoke marshalling,
# 400 条结果会让往返从 ~25 ms 掉到 ~100 ms.路径取回来交给 Node 自己 stat(只 stat 真正要用的那批).
# 需要时可以在请求里带 "fields":"pst" 让它连大小/时间一起回(见下).
$EvReqPath = 0x00000004
$EvReqAll = 0x00000004 -bor 0x00000010 -bor 0x00000040
# 注意:PowerShell 变量名大小写不敏感,这个名字不能叫 $REQ -- 下面的 $req(每行请求)会把它覆盖掉.

# ---- JSON 转义(路径里有反斜杠,也可能有引号/中文)----
function Esc-Json([string]$s) {
  if ($null -eq $s) { return '' }
  $sb = New-Object System.Text.StringBuilder ($s.Length + 8)
  foreach ($ch in $s.ToCharArray()) {
    switch ($ch) {
      '"'  { [void]$sb.Append('\"') }
      '\'  { [void]$sb.Append('\\') }
      "`b" { [void]$sb.Append('\b') }
      "`f" { [void]$sb.Append('\f') }
      "`n" { [void]$sb.Append('\n') }
      "`r" { [void]$sb.Append('\r') }
      "`t" { [void]$sb.Append('\t') }
      default {
        if ([int]$ch -lt 32) { [void]$sb.AppendFormat('\u{0:x4}', [int]$ch) }
        else { [void]$sb.Append($ch) }
      }
    }
  }
  return $sb.ToString()
}

# 按类型过滤用的扩展名(跟项目里的 kindOf 保持一致)
$EXT = @{
  image = 'jpg;jpeg;png;gif;webp;bmp;avif;heic;tif;tiff;ico'
  video = 'mp4;mkv;avi;mov;wmv;webm;ts;m4v;flv;mpg;mpeg;3gp;rmvb;vob'
  audio = 'mp3;flac;wav;m4a;aac;ogg;opus;wma;ape'
}

# 读 Everything 的版本号. **不能只读一次然后一直用**:
# Everything 没在运行 / 刚启动还没连上时,SDK 这三个函数全返回 0,拼出来就是 "0.0.0",
# 而 0.0.0 会被界面当成真版本显示.所以这里包成函数,允许随时重读(见主循环开头).
function Read-EvVer() {
  try {
    return ('' + [FbEv.Ev]::Everything_GetMajorVersion() + '.' +
                  [FbEv.Ev]::Everything_GetMinorVersion() + '.' +
                  [FbEv.Ev]::Everything_GetBuildNumber())
  } catch { return '' }
}

try { $dbLoaded = [FbEv.Ev]::Everything_IsDBLoaded() } catch { $dbLoaded = $false }
$ver = Read-EvVer
Out-Line ('{"ready":true,"version":"' + (Esc-Json $ver) + '","db":' + $(if ($dbLoaded) { 'true' } else { 'false' }) + ',"dll":"' + (Esc-Json $Dll) + '"}')

# ---- 主循环:一行请求 -> 一行结果 ----
while ($true) {
  $line = In-Line
  if ($null -eq $line) { break }              # 父进程关掉了 stdin -> 退出
  $line = $line.Trim()
  if (-not $line) { continue }
  try {
    $req = $line | ConvertFrom-Json
    # 版本号自愈:首行如果读到空/"0.0.0"(服务启动那一刻 Everything 还没起来),
    # 这里补读一次,读到就固定下来.三个 P/Invoke 是微秒级,一次查询本身几十毫秒,可忽略.
    if (-not $ver -or $ver -eq '0.0.0') { $ver = Read-EvVer }
    # ---- 探活:不搜东西,只回"连得上吗 + 库加载了吗" ----
    # 用一个不可能命中的词,只要 1 条:代价和一次普通查询同量级(几十毫秒),
    # 但能让服务端/窗口拿到**此刻**的真实状态,而不是启动时的快照.
    if ($req.probe) {
      # 探活顺手无条件重读版本:Everything 升级过(1.4 -> 1.5)也能当场跟上,不必重启服务
      $ver = Read-EvVer
      [FbEv.Ev]::Everything_SetSearchW('file:__fb_probe_never_matches__')
      [FbEv.Ev]::Everything_SetMax([uint32]1)
      [FbEv.Ev]::Everything_SetRequestFlags([uint32]$EvReqPath)
      $pok = [FbEv.Ev]::Everything_QueryW($true)
      if (-not $pok) {
        $perr = ''
        try { $perr = '' + [FbEv.Ev]::Everything_GetLastError() } catch { }
        $pmsg = if ($perr -eq '2') { 'Everything 没有在运行(IPC 连不上)' } else { '探活查询失败,错误码 ' + $perr }
        Out-Line ('{"ok":false,"error":"' + (Esc-Json $pmsg) + '"}')
        continue
      }
      $pdb = $false
      try { $pdb = [FbEv.Ev]::Everything_IsDBLoaded() } catch { $pdb = $false }
      Out-Line ('{"ok":true,"probe":true,"db":' + $(if ($pdb) { 'true' } else { 'false' }) + ',"version":"' + (Esc-Json $ver) + '"}')
      continue
    }
    $q = [string]$req.q
    if (-not $q) { Out-Line ('{"ok":true,"entries":[],"total":0,"ms":0,"version":"' + (Esc-Json $ver) + '"}'); continue }
    $max = 400
    if ($req.max) { $max = [int]$req.max }
    if ($max -lt 1) { $max = 1 }

    # 范围:只在配置的根里面搜(Everything 索引的是整盘)
    $scope = ''
    $roots = @($req.roots)
    if ($roots.Count -gt 0) {
      $parts = @()
      foreach ($r in $roots) { if ($r) { $parts += ('path:"' + $r + '"') } }
      if ($parts.Count) { $scope = '<' + ($parts -join '|') + '> ' }
    }
    $kindFilter = ''
    $k = [string]$req.kind
    $wantDir = ([string]$req.type) -eq 'dir'
    if (-not $wantDir -and $k -and $EXT.ContainsKey($k)) { $kindFilter = ' ext:' + $EXT[$k] }

    # file: / folder: 是必须的!Everything 的结果排序是"文件夹在前",搜单个常用字(比如"子")
    # 时前 200 条全是文件夹 -- 要文件的话就等于"搜不到"(实测"子"不带 file: 时 max=200 只回 0 个文件).
    # 反过来搜文件夹就带 folder:,否则会被一堆文件占满候选.
    $only = $(if ($wantDir) { ' folder:' } else { ' file:' })
    $search = $scope + $q + $only + $kindFilter
    $wantAll = ([string]$req.fields) -eq 'pst'      # 需要时把大小/时间也带上(默认只回路径)
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    [FbEv.Ev]::Everything_SetSearchW($search)
    [FbEv.Ev]::Everything_SetMax([uint32]$max)
    [FbEv.Ev]::Everything_SetRequestFlags([uint32]$(if ($wantAll) { $EvReqAll } else { $EvReqPath }))
    $ok = [FbEv.Ev]::Everything_QueryW($true)
    if (-not $ok) {
      $err = ''
      try { $err = '' + [FbEv.Ev]::Everything_GetLastError() } catch { }
      $msg = if ($err -eq '2') { 'Everything 没有在运行(IPC 连不上)' } else { '查询失败,错误码 ' + $err }
      Out-Line ('{"ok":false,"error":"' + (Esc-Json $msg) + '"}')
      continue
    }
    $n = [int][FbEv.Ev]::Everything_GetNumResults()
    # 这条结果顺带报一下"索引库加载了没有":服务端拿它刷新 Everything 状态(见文件头注释)
    $dbNow = $false
    try { $dbNow = [FbEv.Ev]::Everything_IsDBLoaded() } catch { $dbNow = $false }
    $sb = New-Object System.Text.StringBuilder (1024 * 64)
    [void]$sb.Append('{"ok":true,"entries":[')
    $written = 0
    $buf = New-Object System.Text.StringBuilder 4096
    for ($i = 0; $i -lt $n; $i++) {
      # 只要这一次要的那一类(要文件夹就别把文件混进来)
      $isFile = [FbEv.Ev]::Everything_IsFileResult([uint32]$i)
      if ($wantDir -eq $isFile) { continue }
      [void]$buf.Clear()
      [void][FbEv.Ev]::Everything_GetResultFullPathNameW([uint32]$i, $buf, [uint32]$buf.Capacity)
      $path = $buf.ToString()
      if (-not $path) { continue }
      if ($written -gt 0) { [void]$sb.Append(',') }
      if ($wantAll) {
        $size = [long]0; $mtime = [long]0
        [void][FbEv.Ev]::Everything_GetResultSize([uint32]$i, [ref]$size)
        [void][FbEv.Ev]::Everything_GetResultDateModified([uint32]$i, [ref]$mtime)
        # FILETIME(100ns since 1601) -> JS 毫秒时间戳
        $ms = [long]0
        if ($mtime -gt 0) { $ms = [long](($mtime / 10000) - 11644473600000) }
        [void]$sb.Append('{"p":"' + (Esc-Json $path) + '","s":' + $size + ',"t":' + $ms + '}')
      } else {
        [void]$sb.Append('{"p":"' + (Esc-Json $path) + '"}')
      }
      $written++
    }
    [void]$sb.Append('],"total":' + $written + ',"ms":' + $sw.ElapsedMilliseconds + ',"db":' + $(if ($dbNow) { 'true' } else { 'false' }) + ',"version":"' + (Esc-Json $ver) + '"}')
    Out-Line $sb.ToString()
  } catch {
    $where = ''
    try { $where = ' @L' + $_.InvocationInfo.ScriptLineNumber + ': ' + ($_.InvocationInfo.Line -replace '\s+', ' ').Trim() } catch { }
    Out-Line ('{"ok":false,"error":"' + (Esc-Json ($_.Exception.Message + $where)) + '"}')
  }
}
