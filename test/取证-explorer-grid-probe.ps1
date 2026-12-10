Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms

$dir = "$env:TEMP\ls-explorer-probe"

# 打开一个资源管理器窗口指向探针目录
$p = Start-Process explorer.exe -ArgumentList $dir -PassThru
Start-Sleep -Seconds 2

$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition(
  [System.Windows.Automation.AutomationElement]::ClassNameProperty, "CabinetWClass")
$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)

$target = $null
foreach ($w in $wins) {
  if ($w.Current.Name -like "*ls-explorer-probe*") { $target = $w }
}
if (-not $target) { "没找到探针窗口"; exit 1 }
"窗口: " + $target.Current.Name
"初始尺寸: " + $target.Current.BoundingRectangle

# 切到大图标视图 (Ctrl+Shift+2 是大图标, Ctrl+Shift+1 超大图标)
$hwnd = $target.Current.NativeWindowHandle
$sig = @'
using System;
using System.Runtime.InteropServices;
public class W {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool r);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
}
'@
Add-Type -TypeDefinition $sig
$h = [IntPtr]$hwnd
[W]::ShowWindow($h, 9) | Out-Null      # SW_RESTORE
[W]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 500

[System.Windows.Forms.SendKeys]::SendWait("^+2")   # 大图标
Start-Sleep -Milliseconds 800

# 量每个图标的 BoundingRectangle, 在几种窗口宽度下
function Get-IconBoxes {
  param($el)
  $ic = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::ListItem)
  $items = $el.FindAll([System.Windows.Automation.TreeScope]::Descendants, $ic)
  $out = @()
  foreach ($i in $items) {
    $r = $i.Current.BoundingRectangle
    if ($r.Width -gt 4 -and $r.Height -gt 4) { $out += ,@($r.X, $r.Y, $r.Width, $r.Height) }
  }
  return $out
}

foreach ($w in 1400, 1200, 1000, 850, 700) {
  [W]::MoveWindow($h, 60, 60, $w, 800, $true) | Out-Null
  Start-Sleep -Milliseconds 900
  $boxes = Get-IconBoxes $target
  if ($boxes.Count -eq 0) { "宽 $w : 没量到图标"; continue }
  # 取第一行的宽度众数与第一列间距
  $ws = $boxes | ForEach-Object { $_[2] } | Sort-Object -Unique
  $hs = $boxes | ForEach-Object { $_[3] } | Sort-Object -Unique
  # 同一行的图标数 = y 相同的个数
  $y0 = $boxes[0][1]
  $firstRow = ($boxes | Where-Object { [math]::Abs($_[1] - $y0) -lt 3 }).Count
  $xs = ($boxes | Where-Object { [math]::Abs($_[1] - $y0) -lt 3 } | ForEach-Object { $_[0] } | Sort-Object)
  $pitch = if ($xs.Count -ge 2) { [math]::Round(($xs[-1] - $xs[0]) / ($xs.Count - 1), 1) } else { 0 }
  "宽 $w : 图标数=$($boxes.Count) 单元宽=$($ws -join '/') 单元高=$($hs -join '/') 首行=$firstRow 列距=$pitch"
}
