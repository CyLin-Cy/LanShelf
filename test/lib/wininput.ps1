# OS level input helper for the real Chrome window test. ASCII only, no BOM.
param(
  [string]$Action = 'rect',
  [int]$X = 0,
  [int]$Y = 0,
  [string]$Key = '',
  [string]$Out = '',
  [int]$TargetPid = 0,
  [switch]$NoClick
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type @'
using System;
using System.Runtime.InteropServices;
public class WinInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, IntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hgt, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
}
'@

function Get-ChromeWindow {
  if ($TargetPid -gt 0) {
    $p = Get-Process -Id $TargetPid -ErrorAction SilentlyContinue
    if ($p -and $p.MainWindowHandle -ne [IntPtr]::Zero) { return $p.MainWindowHandle }
  }
  $all = Get-Process chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero }
  if ($all) { return ($all | Select-Object -First 1).MainWindowHandle }
  return [IntPtr]::Zero
}

$h = Get-ChromeWindow
if ($h -eq [IntPtr]::Zero) { Write-Output '{"error":"no chrome window"}'; exit 1 }

$wr = New-Object WinInput+RECT
[void][WinInput]::GetWindowRect($h, [ref]$wr)
$cr = New-Object WinInput+RECT
[void][WinInput]::GetClientRect($h, [ref]$cr)
$pt = New-Object WinInput+POINT
$pt.X = 0
$pt.Y = 0
[void][WinInput]::ClientToScreen($h, [ref]$pt)

$info = @{
  hwnd = [int64]$h
  win = @($wr.Left, $wr.Top, $wr.Right, $wr.Bottom)
  clientSize = @($cr.Right, $cr.Bottom)
  clientOrigin = @($pt.X, $pt.Y)
  action = $Action
}

function Force-Foreground($h) {
  # Make the window topmost + foreground so a blind coordinate click lands on it.
  [void][WinInput]::SetWindowPos($h, [IntPtr]::new(-1), 0, 0, 0, 0, 0x0003)
  [void][WinInput]::ShowWindow($h, 9)
  [void][WinInput]::SetForegroundWindow($h)
  Start-Sleep -Milliseconds 120
  # One retry if the OS refused foreground.
  if ([WinInput]::GetForegroundWindow() -ne $h) {
    [void][WinInput]::SetForegroundWindow($h)
    Start-Sleep -Milliseconds 150
  }
}
# ---------------------------------------------------------------------------------------------
# Chrome "Restore pages?" / "Chrome didn't shut down correctly" bubble helpers.
#
# Why UI Automation and not image matching: the bubble is browser UI (not DOM), so it can only be
# reached through accessibility APIs. Text matching survives DPI scaling, light/dark theme, window
# size and Chrome redesigns; pixel templates do not, and a bad template match does not "find
# nothing" -- it clicks the wrong spot, and the wrong spot here is the window's own X (kills Chrome).
#
# Chinese strings are assembled from code points so this file stays pure ASCII.
$UiaRestoreCn = [string]::Join('', @([char]0x6062, [char]0x590D, [char]0x9875, [char]0x9762))
$UiaCrashCn = [string]::Join('', @([char]0x672A, [char]0x6B63, [char]0x786E, [char]0x5173, [char]0x95ED))
$UiaCloseCn = [string]::Join('', @([char]0x5173, [char]0x95ED))

function Test-BubbleName([string]$n) {
  if (-not $n) { return $false }
  if ($n.IndexOf($UiaRestoreCn) -ge 0) { return $true }
  if ($n.IndexOf($UiaCrashCn) -ge 0) { return $true }
  if ($n.IndexOf('Restore pages') -ge 0) { return $true }
  if ($n.IndexOf('shut down correctly') -ge 0) { return $true }
  return $false
}

# Find the bubble element (any text/pane whose name carries the bubble wording). Read-only.
function Find-RestoreBubble([int]$procId) {
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes
  $desktop = [System.Windows.Automation.AutomationElement]::RootElement
  $pidCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $procId)
  $tops = $desktop.FindAll([System.Windows.Automation.TreeScope]::Children, $pidCond)
  foreach ($t in $tops) {
    $all = $t.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($e in $all) {
      $n = ''
      try { $n = $e.Current.Name } catch { continue }
      if (Test-BubbleName $n) { return $e }
    }
  }
  return $null
}

switch ($Action) {
  'rect' { }
  'activate' {
    Force-Foreground $h
    Start-Sleep -Milliseconds 150
  }
  # Put the window back at a known screen position (size untouched). Chrome sometimes restores a
  # remembered window position that lands partially off-screen (e.g. x = -263), and every
  # coordinate click computed from win[0]/win[1] then misses. Use before OS-level clicking.
  'place' {
    [void][WinInput]::SetWindowPos($h, [IntPtr]::Zero, $X, $Y, 0, 0, 0x0005)  # SWP_NOSIZE|SWP_NOZORDER
    Start-Sleep -Milliseconds 200
    $wr2 = New-Object WinInput+RECT
    [void][WinInput]::GetWindowRect($h, [ref]$wr2)
    $info.placedAt = @($wr2.Left, $wr2.Top)
    $info.placedSize = @(($wr2.Right - $wr2.Left), ($wr2.Bottom - $wr2.Top))
  }
  'click' {
    Force-Foreground $h
    Start-Sleep -Milliseconds 120
    [void][WinInput]::SetCursorPos($X, $Y)
    Start-Sleep -Milliseconds 80
    [WinInput]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 50
    [WinInput]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)
    # Drop topmost so it behaves normally afterwards.
    [void][WinInput]::SetWindowPos($h, [IntPtr]::new(-2), 0, 0, 0, 0, 0x0003)
    $info.clickedAt = @($X, $Y)
    $info.foreground = ([WinInput]::GetForegroundWindow() -eq $h)
  }
  'key' {
    [void][WinInput]::ShowWindow($h, 9)
    [void][WinInput]::SetForegroundWindow($h)
    Start-Sleep -Milliseconds 150
    [System.Windows.Forms.SendKeys]::SendWait($Key)
    $info.key = $Key
  }
  'shot' {
    [void][WinInput]::ShowWindow($h, 9)
    [void][WinInput]::SetForegroundWindow($h)
    Start-Sleep -Milliseconds 200
    $w = $wr.Right - $wr.Left
    $hh = $wr.Bottom - $wr.Top
    $bmp = New-Object System.Drawing.Bitmap($w, $hh)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($wr.Left, $wr.Top, 0, 0, $bmp.Size)
    $bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose()
    $bmp.Dispose()
    $info.out = $Out
    $info.size = @($w, $hh)
  }
  # Read-only check: is the bubble up right now? Never clicks anything -- the safest possible
  # primitive, meant to be run before a test (or before deciding to restart Chrome).
  'hasbubble' {
    $procId = 0
    [void][WinInput]::GetWindowThreadProcessId($h, [ref]$procId)
    $b = Find-RestoreBubble $procId
    $info.found = ($b -ne $null)
    if ($b) {
      $r = $b.Current.BoundingRectangle
      $info.text = $b.Current.Name
      $info.bubbleAt = @([int]$r.Left, [int]$r.Top, [int]$r.Width, [int]$r.Height)
    }
  }
  # Close the bubble by invoking ITS OWN close button through UI Automation.
  # Nothing is ever clicked by coordinate; if we cannot prove the button belongs to this bubble we
  # refuse (reason=...) instead of guessing -- the neighbouring control is the window's X.
  # -NoClick = locate only (rehearsal), invoke nothing.
  'dismissrestore' {
    $procId = 0
    [void][WinInput]::GetWindowThreadProcessId($h, [ref]$procId)
    $bubble = Find-RestoreBubble $procId
    $info.found = ($bubble -ne $null)
    $info.closed = $false
    $info.verified = $false
    if (-not $bubble) {
      $info.reason = 'no restore bubble found'
    } else {
      $br = $bubble.Current.BoundingRectangle
      $info.text = $bubble.Current.Name
      $info.bubbleAt = @([int]$br.Left, [int]$br.Top, [int]$br.Width, [int]$br.Height)
      $cx = $br.Left + $br.Width / 2
      $cy = $br.Top + $br.Height / 2
      $desktop = [System.Windows.Automation.AutomationElement]::RootElement
      $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
      $btnCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
      $minTop = $wr.Top + 60      # below the tab strip; the title-bar X sits above this line
      $target = $null
      $node = $bubble
      for ($lvl = 0; $lvl -lt 4 -and -not $target; $lvl++) {
        $par = $walker.GetParent($node)
        # Never look at the level whose parent is the desktop: that level IS the top-level window,
        # and its "Close" button exits Chrome. This is the one mistake we must never make.
        if ($par -eq $null -or $par -eq $desktop) { break }
        $btns = $node.FindAll([System.Windows.Automation.TreeScope]::Descendants, $btnCond)
        foreach ($b in $btns) {
          $bn = ''
          try { $bn = $b.Current.Name } catch { continue }
          if ($bn -ne $UiaCloseCn -and $bn -ne 'Close' -and
              $bn -ne [string][char]0x00D7 -and $bn -ne [string][char]0x2715) { continue }
          $r = $b.Current.BoundingRectangle
          if ($r.Width -le 0 -or $r.Height -le 0) { continue }
          if ($r.Top -lt $minTop) { continue }
          # Locality: a button belonging to THIS bubble sits within a few hundred px of the
          # bubble's own text. Keeps a stray "Close" elsewhere in the window out of reach.
          $bx = $r.Left + $r.Width / 2
          $by = $r.Top + $r.Height / 2
          if ([Math]::Abs($bx - $cx) -gt 400 -or [Math]::Abs($by - $cy) -gt 150) { continue }
          $target = $b
          $info.buttonAt = @([int]$r.Left, [int]$r.Top, [int]$r.Width, [int]$r.Height)
          break
        }
        if ($target) { break }
        $node = $par
      }
      if (-not $target) {
        $info.reason = 'bubble found but no safe close button; close it by hand (green box)'
      } elseif ($NoClick) {
        $info.dryRun = $true
        $info.reason = 'NoClick: button located, nothing invoked'
      } else {
        $pat = $null
        if ($target.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pat)) {
          $pat.Invoke()
          Start-Sleep -Milliseconds 300
          $info.closed = $true
          # Post-check: ask again whether the bubble is still there, instead of assuming success.
          $again = Find-RestoreBubble $procId
          $info.verified = ($again -eq $null)
          if (-not $info.verified) { $info.reason = 'invoked, but bubble still present' }
        } else {
          $info.reason = 'close button has no InvokePattern; close it by hand (green box)'
        }
      }
    }
  }
  default { $info.error = 'unknown action' }
}

$info | ConvertTo-Json -Compress
