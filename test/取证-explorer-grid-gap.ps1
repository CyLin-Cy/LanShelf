Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms

$dir = "$env:TEMP\ls-explorer-probe"

$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition(
  [System.Windows.Automation.AutomationElement]::ClassNameProperty, "CabinetWClass")
$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)
$target = $null
foreach ($w in $wins) { if ($w.Current.Name -like "*ls-explorer-probe*") { $target = $w } }
if (-not $target) { "没找到窗口"; exit 1 }

$hwnd = $target.Current.NativeWindowHandle
$sig = @'
using System;
using System.Runtime.InteropServices;
public class W2 {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool r);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
'@
Add-Type -TypeDefinition $sig
$h = [IntPtr]$hwnd
[W2]::ShowWindow($h, 9) | Out-Null
[W2]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 400
[System.Windows.Forms.SendKeys]::SendWait("^+2")
Start-Sleep -Milliseconds 600

function Get-Boxes($el) {
  $ic = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::ListItem)
  $items = $el.FindAll([System.Windows.Automation.TreeScope]::Descendants, $ic)
  $out = @()
  foreach ($i in $items) {
    $r = $i.Current.BoundingRectangle
    if ($r.Width -gt 4 -and $r.Height -gt 4) { $out += ,@([math]::Round($r.X,1), [math]::Round($r.Y,1), [math]::Round($r.Width,1), [math]::Round($r.Height,1)) }
  }
  ,$out
}

"窗口宽 | 客户区宽 | 列数 | 单元宽 | 单元高 | 列距 | 推算 gap | 右侧余量"
"-------+----------+------+--------+--------+------+----------+----------"
foreach ($w in 1500, 1400, 1300, 1200, 1100, 1000, 950, 900, 850, 800, 750, 700) {
  [W2]::MoveWindow($h, 40, 40, $w, 780, $true) | Out-Null
  Start-Sleep -Milliseconds 700
  $boxes = Get-Boxes $target
  if ($boxes.Count -eq 0) { continue }
  $y0 = $boxes[0][1]
  $row = $boxes | Where-Object { [math]::Abs($_[1] - $y0) -lt 3 }
  $xs = ($row | ForEach-Object { $_[0] } | Sort-Object)
  $unitW = ($boxes | ForEach-Object { $_[2] } | Sort-Object -Unique)[0]
  $unitH = ($boxes | ForEach-Object { $_[3] } | Sort-Object -Unique)[0]
  $cols = $xs.Count
  $pitch = if ($cols -ge 2) { ($xs[-1] - $xs[0]) / ($cols - 1) } else { 0 }
  $gap = $pitch - $unitW
  # 客户区宽: 用窗口宽近似减边框
  $wr = New-Object W2+RECT
  [W2]::GetWindowRect($h, [ref]$wr) | Out-Null
  $clientW = $wr.Right - $wr.Left
  $usedRight = $xs[-1] + $unitW
  $slack = $clientW - $usedRight
  "{0,6} | {1,8} | {2,4} | {3,6} | {4,6} | {5,4} | {6,8} | {7}" -f `
    $w, $clientW, $cols, $unitW, $unitH, ([math]::Round($pitch,1)), ([math]::Round($gap,1)), ([math]::Round($slack,1))
}
