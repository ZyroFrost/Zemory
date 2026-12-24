# tab_title.ps1 - skill session-open, step 1: read, and set, the name on the Windows Terminal tab of this session.
# A tab Windows Terminal keeps a fixed name on takes no title from the host (/rename, /resume, a restart, a title written to the
# console all left the old name), so the name is set the way a person does it: a double-click on the tab, the name written into
# the box that opens (UI Automation, never typed keys), Enter, then read back. The person may be working in another window: it
# waits for their hands to rest for 3 s (a minute at most), never clicks where another window covers the tab, and gives back the
# window, the tab and the place of the mouse it found. ASCII only: Windows PowerShell 5.1 reads a file without a BOM in the ANSI
# code page.
#   powershell -NoProfile -ExecutionPolicy Bypass -File <this file> -ProcessId <pid> [-Title <title>]
# <pid>: the ~/.claude/sessions/<pid>.json of this session. No -Title: print the tab's name only.
# The tab is the one, in the terminal that hosts <pid>, whose name opens with the repo part of the session's name ("Zemory_...")
# and is not the name another live session holds; none or several such tabs: nothing is changed.
# Exit 0: the tab carries the title (or was read); 1: the rename did not take; 2: the tab or the session was not found.
param([Parameter(Mandatory)][int]$ProcessId, [string]$Title = '')
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:USERPROFILE '.claude\sessions'; $f = Join-Path $dir "$ProcessId.json"
if (-not (Test-Path $f)) { [Console]::Error.WriteLine("no session record for pid $ProcessId"); exit 2 }
$s = Get-Content $f -Raw | ConvertFrom-Json
$repo = ([string]$s.name -split '_')[0]
$others = @(Get-ChildItem $dir -Filter *.json | Where-Object { $_.BaseName -ne "$ProcessId" -and (Get-Process -Id ([int]$_.BaseName) -ErrorAction SilentlyContinue) } | ForEach-Object { try { (Get-Content $_.FullName -Raw | ConvertFrom-Json).name } catch { } } | Where-Object { $_ })
$term = $null; $p = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId"
for ($i = 0; $i -lt 6 -and $p; $i++) { if ($p.Name -eq 'WindowsTerminal.exe') { $term = $p; break }; $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)" }
if (-not $term) { [Console]::Error.WriteLine("pid $ProcessId runs in no Windows Terminal"); exit 2 }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]; $picks = [System.Windows.Automation.SelectionItemPattern]::Pattern
$byType = { param($t) New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $t) }
function Get-Tabs {
  $out = @()
  foreach ($w in $A::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, (New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty, [int]$term.ProcessId)))) {
    $all = @($w.FindAll([System.Windows.Automation.TreeScope]::Descendants, (& $byType ([System.Windows.Automation.ControlType]::TabItem))))
    foreach ($t in $all) { if ($t.Current.Name -match ('(^|\s)' + [regex]::Escape($repo) + '_')) { $out += [pscustomobject]@{ Tab = $t; Win = $w; All = $all } } }
  }
  ,$out
}
$tabs = Get-Tabs
if ($tabs.Count -gt 1) { $tabs = @($tabs | Where-Object { $n = $_.Tab.Current.Name; -not ($others | Where-Object { $n.EndsWith($_) }) }) }
if ($tabs.Count -ne 1) { [Console]::Error.WriteLine("tabs naming '$repo': $($tabs.Count) - nothing changed"); foreach ($t in $tabs) { [Console]::Error.WriteLine('  ' + $t.Tab.Current.Name) }; exit 2 }
$tab = $tabs[0].Tab; $win = [IntPtr]$tabs[0].Win.Current.NativeWindowHandle
if (-not $Title) { $tab.Current.Name; exit 0 }
if ($tab.Current.Name -eq $Title) { "already: $Title"; exit 0 }
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class TabMouse {
  public struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] struct LASTINPUT { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int how);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUT p);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint what);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  public static int IdleMs() { var i = new LASTINPUT(); i.cbSize = 8; return GetLastInputInfo(ref i) ? (int)((uint)Environment.TickCount - i.dwTime) : int.MaxValue; }
  // Is this window the one a click at this point would reach?
  public static bool Owns(IntPtr win, int x, int y) { var p = new POINT(); p.X = x; p.Y = y; return GetAncestor(WindowFromPoint(p), 2) == win; }
  public static void Front(IntPtr h) {
    uint me = GetCurrentThreadId(), was = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero), to = GetWindowThreadProcessId(h, IntPtr.Zero);
    AttachThreadInput(me, was, true); AttachThreadInput(me, to, true);
    BringWindowToTop(h); SetForegroundWindow(h);
    AttachThreadInput(me, to, false); AttachThreadInput(me, was, false);
  }
}
'@
[void][TabMouse]::SetProcessDPIAware()
for ($i = 0; $i -lt 120 -and [TabMouse]::IdleMs() -lt 3000; $i++) { Start-Sleep -Milliseconds 500 }
$front = [TabMouse]::GetForegroundWindow(); $small = [TabMouse]::IsIconic($win); $old = New-Object TabMouse+POINT; [void][TabMouse]::GetCursorPos([ref]$old)
$picked = $tabs[0].All | Where-Object { try { $_.GetCurrentPattern($picks).Current.IsSelected } catch { $false } } | Select-Object -First 1
$done = $false; $why = ''
try {
  if ($small) { [void][TabMouse]::ShowWindow($win, 9); Start-Sleep -Milliseconds 400 }
  $r = $tab.Current.BoundingRectangle; $x = [int]($r.X + $r.Width / 2 - 30); $y = [int]($r.Y + $r.Height / 2)
  if (-not [TabMouse]::Owns($win, $x, $y)) { [TabMouse]::Front($win); Start-Sleep -Milliseconds 400 }
  if (-not [TabMouse]::Owns($win, $x, $y)) { $why = 'another window covers the tab - nothing clicked' }
  else {
    [void][TabMouse]::SetCursorPos($x, $y)
    foreach ($i in 1, 2) { [TabMouse]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [TabMouse]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60 }
    Start-Sleep -Milliseconds 600
    $edit = $tab.FindFirst([System.Windows.Automation.TreeScope]::Descendants, (& $byType ([System.Windows.Automation.ControlType]::Edit)))
    if (-not $edit) { $why = 'no rename box opened on the tab' }
    else {
      $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($Title)
      if ($edit.Current.HasKeyboardFocus) { [TabMouse]::keybd_event(0x0D, 0, 0, [UIntPtr]::Zero); [TabMouse]::keybd_event(0x0D, 0, 2, [UIntPtr]::Zero) }
      Start-Sleep -Milliseconds 800
      $done = $tab.Current.Name -eq $Title; if (-not $done) { $why = 'the tab still shows another name' }
    }
  }
} finally {
  [void][TabMouse]::SetCursorPos($old.X, $old.Y)
  if ($picked -and $picked -ne $tab) { try { $picked.GetCurrentPattern($picks).Select() } catch { } }
  if ($small) { [void][TabMouse]::ShowWindow($win, 6) }
  if ($front -ne [IntPtr]::Zero -and $front -ne $win) { [TabMouse]::Front($front) }
}
if ($done) { "tab: $Title"; exit 0 } else { [Console]::Error.WriteLine($why); exit 1 }
