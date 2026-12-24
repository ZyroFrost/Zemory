# tab_title.ps1 - skill session-open, step 1: read, and set, the name on the Windows Terminal tab of this session.
# A tab Windows Terminal keeps a fixed name on takes no title from the host (/rename, /resume, a restart, a title written to the
# console all left the old name), so the name is set the way a person does it: a double-click on the tab, the name written into
# the box that opens (UI Automation, never typed keys), Enter, then read back. ASCII only: Windows PowerShell 5.1 reads a file
# without a BOM in the ANSI code page.
#   powershell -NoProfile -ExecutionPolicy Bypass -File <this file> -ProcessId <pid> [-Title <title>]
# <pid>: the ~/.claude/sessions/<pid>.json of this session. No -Title: print the tab's name only.
# The tab is the one, in the terminal that hosts <pid>, whose name holds the repo part of the session's name (before the
# first "_"); none or several such tabs: nothing is changed.
# Exit 0: the tab carries the title (or was read); 1: the rename did not take; 2: the tab or the session was not found.
param([Parameter(Mandatory)][int]$ProcessId, [string]$Title = '')
$ErrorActionPreference = 'Stop'
$f = Join-Path $env:USERPROFILE ".claude\sessions\$ProcessId.json"
if (-not (Test-Path $f)) { [Console]::Error.WriteLine("no session record for pid $ProcessId"); exit 2 }
$s = Get-Content $f -Raw | ConvertFrom-Json
$repo = ([string]$s.name -split '_')[0]
$term = $null; $p = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId"
for ($i = 0; $i -lt 6 -and $p; $i++) { if ($p.Name -eq 'WindowsTerminal.exe') { $term = $p; break }; $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)" }
if (-not $term) { [Console]::Error.WriteLine("pid $ProcessId runs in no Windows Terminal"); exit 2 }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]
$byType = { param($t) New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $t) }
function Get-Tabs {
  $out = @()
  foreach ($w in $A::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, (New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty, [int]$term.ProcessId)))) {
    foreach ($t in $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, (& $byType ([System.Windows.Automation.ControlType]::TabItem)))) { if ($t.Current.Name -match [regex]::Escape($repo)) { $out += $t } }
  }
  ,$out
}
$tabs = Get-Tabs
if ($tabs.Count -ne 1) { [Console]::Error.WriteLine("tabs naming '$repo': $($tabs.Count) - nothing changed"); foreach ($t in $tabs) { [Console]::Error.WriteLine('  ' + $t.Current.Name) }; exit 2 }
$tab = $tabs[0]
if (-not $Title) { $tab.Current.Name; exit 0 }
if ($tab.Current.Name -eq $Title) { "already: $Title"; exit 0 }
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class TabMouse {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public struct POINT { public int X; public int Y; }
}
'@
[void][TabMouse]::SetProcessDPIAware()
$r = $tab.Current.BoundingRectangle; $x = [int]($r.X + $r.Width / 2 - 30); $y = [int]($r.Y + $r.Height / 2)
$old = New-Object TabMouse+POINT; [void][TabMouse]::GetCursorPos([ref]$old)
[void][TabMouse]::SetCursorPos($x, $y)
foreach ($i in 1, 2) { [TabMouse]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [TabMouse]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60 }
Start-Sleep -Milliseconds 600
[void][TabMouse]::SetCursorPos($old.X, $old.Y)
$edit = $tab.FindFirst([System.Windows.Automation.TreeScope]::Descendants, (& $byType ([System.Windows.Automation.ControlType]::Edit)))
if (-not $edit) { [Console]::Error.WriteLine('no rename box opened on the tab'); exit 1 }
$edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($Title)
if ($edit.Current.HasKeyboardFocus) { [TabMouse]::keybd_event(0x0D, 0, 0, [UIntPtr]::Zero); [TabMouse]::keybd_event(0x0D, 0, 2, [UIntPtr]::Zero) }
Start-Sleep -Milliseconds 800
$now = (Get-Tabs) | Where-Object { $_.Current.Name -eq $Title }
if ($now) { "tab: $Title"; exit 0 } else { [Console]::Error.WriteLine('the tab still shows another name'); exit 1 }
