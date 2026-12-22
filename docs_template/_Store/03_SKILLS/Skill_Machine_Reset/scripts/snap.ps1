# Shared helpers of machine-reset: read how a window is snapped, and snap it back exactly as Windows + arrow does.
# Dot-source it:  . "$PSScriptRoot\snap.ps1"
Add-Type @'
using System; using System.Runtime.InteropServices;
public class MrSnap {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor, rcWork; public int dwFlags; }
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, int f);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromPoint(POINT p, int f);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int s);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, int flags, IntPtr extra);
}
'@
# every coordinate in physical pixels (17/12/2026: without it a 125% screen scaled windows 1.25x)
[void][MrSnap]::SetThreadDpiAwarenessContext([IntPtr](-4))

function Get-WorkArea([IntPtr]$h) {
  $mi = New-Object MrSnap+MONITORINFO; $mi.cbSize = [Runtime.InteropServices.Marshal]::SizeOf($mi)
  [void][MrSnap]::GetMonitorInfo([MrSnap]::MonitorFromWindow($h, 2), [ref]$mi)
  $mi.rcWork
}

# 'left' 'right' 'max' 'tl' 'tr' 'bl' 'br' or 'none', judged on the VISIBLE frame (DWM) against the work area of its screen
function Get-SnapKind([IntPtr]$h) {
  if ([MrSnap]::IsZoomed($h)) { return 'max' }
  $f = New-Object MrSnap+RECT; [void][MrSnap]::DwmGetWindowAttribute($h, 9, [ref]$f, 16)
  $w = Get-WorkArea $h
  $midX = [int](($w.L + $w.R) / 2); $midY = [int](($w.T + $w.B) / 2); $t = 10
  $near = { param($a, $b) [Math]::Abs($a - $b) -le $t }
  $L = & $near $f.L $w.L; $R = & $near $f.R $w.R; $T = & $near $f.T $w.T; $B = & $near $f.B $w.B
  $ML = & $near $f.R $midX; $MR = & $near $f.L $midX; $MT = & $near $f.B $midY; $MB = & $near $f.T $midY
  if ($L -and $ML -and $T -and $B) { return 'left' }
  if ($MR -and $R -and $T -and $B) { return 'right' }
  if ($L -and $ML -and $T -and $MT) { return 'tl' }
  if ($MR -and $R -and $T -and $MT) { return 'tr' }
  if ($L -and $ML -and $MB -and $B) { return 'bl' }
  if ($MR -and $R -and $MB -and $B) { return 'br' }
  'none'
}

function Send-WinArrow([IntPtr]$h, [string[]]$arrows) {
  $vk = @{ Left = 0x25; Up = 0x26; Right = 0x27; Down = 0x28 }
  foreach ($a in $arrows) {
    [MrSnap]::keybd_event(0x5B, 0, 0, [IntPtr]::Zero)            # Windows down
    [MrSnap]::keybd_event([byte]$vk[$a], 0, 1, [IntPtr]::Zero)   # arrow down (extended key)
    [MrSnap]::keybd_event([byte]$vk[$a], 0, 3, [IntPtr]::Zero)   # arrow up
    [MrSnap]::keybd_event(0x5B, 0, 2, [IntPtr]::Zero)            # Windows up
    Start-Sleep -Milliseconds 350
  }
  # 17/12/2026: an Esc sent blindly fell into the Claude window when no Snap Assist opened, and interrupted that session's
  # running turn (Dashboard, Reconcile). Esc only when the snapped window lost the focus - i.e. Snap Assist holds the keys.
  Start-Sleep -Milliseconds 300
  if ([MrSnap]::GetForegroundWindow() -ne $h) {
    [MrSnap]::keybd_event(0x1B, 0, 0, [IntPtr]::Zero); [MrSnap]::keybd_event(0x1B, 0, 2, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 200
  }
}

# put a window on the screen holding (x,y), then snap it the way Windows + arrow does; returns the kind measured afterwards
function Set-Snap([IntPtr]$h, [string]$kind, [int]$x, [int]$y, [int]$w, [int]$hh) {
  [void][MrSnap]::ShowWindow($h, 9); Start-Sleep -Milliseconds 250
  if ($kind -eq 'none') {
    # a free window: its exact rectangle (twice: crossing screens of another scale resizes after the first move)
    1..2 | ForEach-Object { [void][MrSnap]::SetWindowPos($h, [IntPtr]::Zero, $x, $y, $w, $hh, 0x0044) }
    return 'none'
  }
  # 17/12/2026: Windows remembers a window is snapped, and Windows + Left on a window already on the left jumps it to the next
  # slot (left became right, right became left). Maximise then restore clears that memory; then the window goes to the
  # middle of the screen it belongs to, away from every edge, and only then is the key pressed.
  [void][MrSnap]::ShowWindow($h, 3); Start-Sleep -Milliseconds 250
  [void][MrSnap]::ShowWindow($h, 9); Start-Sleep -Milliseconds 250
  $pt = New-Object MrSnap+POINT; $pt.X = [int]($x + $w / 2); $pt.Y = [int]($y + $hh / 2)
  $mi = New-Object MrSnap+MONITORINFO; $mi.cbSize = [Runtime.InteropServices.Marshal]::SizeOf($mi)
  [void][MrSnap]::GetMonitorInfo([MrSnap]::MonitorFromPoint($pt, 2), [ref]$mi)
  $wa = $mi.rcWork; $cw = [int](($wa.R - $wa.L) * 0.6); $ch = [int](($wa.B - $wa.T) * 0.6)
  $cx = [int]($wa.L + ($wa.R - $wa.L - $cw) / 2); $cy = [int]($wa.T + ($wa.B - $wa.T - $ch) / 2)
  1..2 | ForEach-Object { [void][MrSnap]::SetWindowPos($h, [IntPtr]::Zero, $cx, $cy, $cw, $ch, 0x0044) }
  # foreground is needed for the key; an Alt tap lets a background process hand the focus over
  [MrSnap]::keybd_event(0x12, 0, 0, [IntPtr]::Zero); [MrSnap]::keybd_event(0x12, 0, 2, [IntPtr]::Zero)
  [void][MrSnap]::SetForegroundWindow($h); Start-Sleep -Milliseconds 300
  switch ($kind) {
    'left'  { Send-WinArrow $h @('Left') }
    'right' { Send-WinArrow $h @('Right') }
    'max'   { [void][MrSnap]::ShowWindow($h, 3) }
    'tl'    { Send-WinArrow $h @('Left', 'Up') }
    'tr'    { Send-WinArrow $h @('Right', 'Up') }
    'bl'    { Send-WinArrow $h @('Left', 'Down') }
    'br'    { Send-WinArrow $h @('Right', 'Down') }
  }
  Get-SnapKind $h
}
