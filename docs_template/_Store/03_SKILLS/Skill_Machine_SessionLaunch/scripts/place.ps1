# Where a session's window stands: kept before the session is closed, given back when it is resumed (the person 22/12: a closed
# session's place was lost). One file, ~/.claude/session-places.json, by session id; it closes and kills nothing.
#   place.ps1 -Save -Name <session>    before the kill: repo, name, id, window handle, shell pid, snap kind, rectangle
#   place.ps1 -Save                    the same for every live session
#   place.ps1 -Gone -Name <session>    after the close: exit 0 only when its claude.exe, its shell and its window are all gone
#   place.ps1 -Back -Name <session>    after `claude --resume`: its window goes back where it stood
#   place.ps1 -List                    what is kept
param([switch]$Save, [switch]$Gone, [switch]$Back, [switch]$List, [string]$Name = '')
. "$PSScriptRoot\..\..\machine-reset\scripts\snap.ps1"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class PlWin{[DllImport("user32.dll")]public static extern bool IsWindow(IntPtr h);}'
$A = [System.Windows.Automation.AutomationElement]; $Scope = [System.Windows.Automation.TreeScope]
$file = "$env:USERPROFILE\.claude\session-places.json"
$kept = @{}
if (Test-Path $file) { (Get-Content $file -Raw -Encoding UTF8 | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $kept[$_.Name] = $_.Value } }
if (($Gone -or $Back) -and -not $Name) { 'RED: -Gone and -Back need -Name'; exit 2 }

function Get-Windows {
  $c = New-Object System.Windows.Automation.PropertyCondition($A::ClassNameProperty, 'CASCADIA_HOSTING_WINDOW_CLASS')
  @($A::RootElement.FindAll($Scope::Children, $c))
}
# the title is the session's name after a spinner: compared whole, never by a part
function Find-Window([string]$n) { Get-Windows | Where-Object { ($_.Current.Name -replace '^[^\w]+', '') -eq $n } | Select-Object -First 1 }
function Get-Rect([IntPtr]$h) { $r = New-Object MrSnap+RECT; [void][MrSnap]::GetWindowRect($h, [ref]$r); $r }
function Get-Live {
  $procs = Get-CimInstance Win32_Process -Filter "Name='claude.exe'"
  foreach ($p in $procs) {
    $f = "$env:USERPROFILE\.claude\sessions\$($p.ProcessId).json"
    if (Test-Path $f) { $j = Get-Content $f -Raw -Encoding UTF8 | ConvertFrom-Json; [pscustomobject]@{ pid = $p.ProcessId; shell = $p.ParentProcessId; name = $j.name; id = $j.sessionId; repo = $j.cwd; status = $j.status } }
  }
}
function Get-Kept([string]$n) { $kept.Values | Where-Object { $_.name -eq $n } | Sort-Object savedAt -Descending | Select-Object -First 1 }

if ($Save) {
  $bad = 0
  $live = @(Get-Live | Where-Object { -not $Name -or $_.name -eq $Name })
  if (-not $live) { "RED: no live session named $Name"; exit 2 }
  foreach ($s in $live) {
    $w = Find-Window $s.name
    if (-not $w) { "RED: $($s.name): no window carries its title - place NOT kept"; $bad++; continue }
    $h = [IntPtr]$w.Current.NativeWindowHandle; $min = [MrSnap]::IsIconic($h)
    # a minimised window gives only its restore rectangle: shown without focus, read, minimised again (machine-reset save.ps1)
    if ($min) { [void][MrSnap]::ShowWindow($h, 4); Start-Sleep -Milliseconds 400 }
    $r = Get-Rect $h; $kind = Get-SnapKind $h
    if ($min) { [void][MrSnap]::ShowWindow($h, 6) }
    $tabs = @($w.FindAll($Scope::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem)))).Count
    $kept[$s.id] = [pscustomobject]@{ name = $s.name; id = $s.id; repo = $s.repo; savedAt = (Get-Date -Format s); pid = $s.pid; shell = $s.shell; handle = $h.ToInt64(); tabs = $tabs
      snap = $kind; x = $r.L; y = $r.T; w = $r.R - $r.L; h = $r.B - $r.T; minimized = $min }
    "kept  {0,-34} {1,-5} {2},{3} {4}x{5}  handle {6}  shell {7}  {8}{9}" -f $s.name, $kind, $r.L, $r.T, ($r.R - $r.L), ($r.B - $r.T), $h, $s.shell, $s.status, $(if ($tabs -gt 1) { "  $tabs TABS: close the tab, never this window" })
  }
  [IO.File]::WriteAllText($file, ($kept | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding $false))
  exit $bad
}
if ($Gone) {
  $k = Get-Kept $Name
  if (-not $k) { "RED: no place kept for $Name - run -Save before the close"; exit 2 }
  $left = @()
  if (Get-Live | Where-Object { $_.id -eq $k.id }) { $left += 'its claude.exe runs' }
  # a pid is reused by Windows: only a shell older than the save is the session's own
  $sh = Get-CimInstance Win32_Process -Filter "ProcessId=$($k.shell)"
  if ($sh -and $sh.Name -match '^(cmd|powershell|pwsh|bash)\.exe$' -and $sh.CreationDate -lt [datetime]$k.savedAt) { $left += "its shell $($k.shell) runs" }
  $h = [IntPtr][int64]$k.handle
  if ($k.tabs -le 1 -and [PlWin]::IsWindow($h)) { $left += "its window $($k.handle) is open, titled '$($A::FromHandle($h).Current.Name)'" }
  if ($left) { "RED: $Name is NOT closed: " + ($left -join '; '); exit 1 }
  "GREEN: $Name is closed: process, shell and window gone; place kept"; exit 0
}
if ($Back) {
  $k = Get-Kept $Name
  if (-not $k) { "RED: no place kept for $Name"; exit 2 }
  $w = $null; for ($i = 0; $i -lt 40 -and -not $w; $i++) { $w = Find-Window $Name; if (-not $w) { Start-Sleep -Milliseconds 500 } }
  if (-not $w) { "RED: no window titled $Name in 20 s"; exit 1 }
  $h = [IntPtr]$w.Current.NativeWindowHandle
  $same = { $r = Get-Rect $h; $r.L -eq $k.x -and $r.T -eq $k.y -and ($r.R - $r.L) -eq $k.w -and ($r.B - $r.T) -eq $k.h }
  if (-not (& $same)) {
    [void](Set-Snap $h $k.snap $k.x $k.y $k.w $k.h)
    # beside another snapped window Windows gives the half another width (22/12: 1103 for 933): the exact rectangle has the last word
    if ($k.snap -ne 'max' -and -not (& $same)) { 1..2 | ForEach-Object { [void][MrSnap]::SetWindowPos($h, [IntPtr]::Zero, $k.x, $k.y, $k.w, $k.h, 0x0014) }; Start-Sleep -Milliseconds 300 }
  }
  $ok = & $same; $r = Get-Rect $h
  if ($k.minimized) { [void][MrSnap]::ShowWindow($h, 6) }
  "{0}: {1} at {2},{3} {4}x{5}, kept {6},{7} {8}x{9}" -f $(if ($ok) { 'GREEN' } else { 'RED' }), $Name, $r.L, $r.T, ($r.R - $r.L), ($r.B - $r.T), $k.x, $k.y, $k.w, $k.h
  exit $(if ($ok) { 0 } else { 1 })
}
$kept.Values | Sort-Object savedAt | ForEach-Object { "{0}  {1,-34} {2,-5} {3},{4} {5}x{6}  {7}" -f $_.savedAt, $_.name, $_.snap, $_.x, $_.y, $_.w, $_.h, $_.id }
