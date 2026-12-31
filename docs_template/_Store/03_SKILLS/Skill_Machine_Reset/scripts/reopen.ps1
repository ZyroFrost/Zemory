# Reopen the sessions saved by save.ps1, each resumed (same conversation) in its own Windows Terminal window, and snap every
# window back the way it was - Windows + arrow for a snapped half or quarter, maximised, or its exact rectangle when free.
# Run:  powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\machine-reset\scripts\reopen.ps1" -Skip <name>,<name>
#       -Skip: sessions not to reopen (the session running this script, a session replaced by a newer one of the same repo)
#       -PlaceOnly: start nothing, only put the windows already open back the way they were saved
#       -Model: the model every reopened session runs (a resume keeps the old one otherwise)
#       -Windowless: also open the sessions saved with no window of their own (each in a new window, not placed)
param([string[]]$Skip = @(), [switch]$PlaceOnly, [string]$Model = '', [switch]$Windowless)
$modelArg = if ($Model) { " --model $Model" } else { '' }
. "$PSScriptRoot\snap.ps1"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes

$state = Get-Content "$env:USERPROFILE\.zemory\machine-reset\state.json" -Raw | ConvertFrom-Json
$wt = 'D:\Software\Dev\WindowsTerminal\App\wt.exe'
if (-not (Test-Path $wt)) { $wt = 'wt.exe' }

if (-not $PlaceOnly) {
  # a launched window starts like one the person opens: no colour switch-off, no ids of the launching session
  Get-ChildItem Env: | Where-Object { $_.Name -match '^(NO_COLOR|FORCE_COLOR|CLAUDECODE|CLAUDE_CODE_.*|TERM|COLORTERM)$' -and
    $null -eq [Environment]::GetEnvironmentVariable($_.Name, 'User') -and $null -eq [Environment]::GetEnvironmentVariable($_.Name, 'Machine') } |
    ForEach-Object { [Environment]::SetEnvironmentVariable($_.Name, $null, 'Process') }
}

function Find-Window($name) {
  $c = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'CASCADIA_HOSTING_WINDOW_CLASS')
  [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $c) |
    Where-Object { $_.Current.Name -match ([regex]::Escape($name)) } | Select-Object -First 1
}

$todo = @()
foreach ($s in $state.sessions) {
  if ($Skip -contains $s.name) { "skip  $($s.name)"; continue }
  if (-not $s.window -and -not $Windowless) { "skip  $($s.name) (had no window of its own)"; continue }
  if (Find-Window $s.name) { "open  $($s.name) (already running)" }
  elseif ($PlaceOnly) { "miss  $($s.name) (not running)"; continue }
  else {
    Start-Process $wt -ArgumentList "-w new new-tab --title $($s.name) -d `"$($s.repo)`" claude --resume $($s.sessionId) --permission-mode bypassPermissions --name $($s.name)$modelArg"
    "start $($s.name)"
  }
  if ($s.window) { $todo += $s }
}

# place only once every window exists: a window opening later would steal the focus the snap key needs
foreach ($s in $todo) {
  $w = $null; for ($i = 0; $i -lt 40 -and -not $w; $i++) { Start-Sleep -Milliseconds 500; $w = Find-Window $s.name }
  if (-not $w) { "  window of $($s.name) not found - place it by hand"; continue }
  $h = [IntPtr]$w.Current.NativeWindowHandle
  $kind = if ($s.window.snap) { $s.window.snap } else { 'none' }
  $got = Set-Snap $h $kind $s.window.x $s.window.y $s.window.w $s.window.h
  $r = New-Object MrSnap+RECT; [void][MrSnap]::GetWindowRect($h, [ref]$r)
  $ok = if ($kind -eq 'none') { $r.L -eq $s.window.x -and $r.T -eq $s.window.y -and ($r.R-$r.L) -eq $s.window.w -and ($r.B-$r.T) -eq $s.window.h } else { $got -eq $kind }
  "  {0,-38} {1,-5} -> {2}  {3}" -f $s.name, $kind, ($(if ($kind -eq 'none') { "$($r.L),$($r.T) $($r.R-$r.L)x$($r.B-$r.T)" } else { $got })), ($(if ($ok) { 'ok' } else { 'MISMATCH' }))
  if ($s.window.minimized) { [void][MrSnap]::ShowWindow($h, 6) }
}
if ($PlaceOnly) { return }

# proof: every reopened session runs the SAME session id it had (a new id = a fresh session, not a resume)
Start-Sleep 15
Get-ChildItem "$env:USERPROFILE\.claude\sessions" -Filter '*.json' | ForEach-Object {
  $j = Get-Content $_.FullName -Raw | ConvertFrom-Json
  $p = Get-Process -Id ([int]$_.BaseName) -ErrorAction SilentlyContinue
  if ($p -and $p.ProcessName -eq 'claude') {
    $same = $state.sessions | Where-Object { $_.sessionId -eq $j.sessionId }
    "{0,-40} {1,-8} {2}" -f $j.name, $j.status, ($(if ($same) { 'resumed' } else { 'NEW SESSION ' + $j.sessionId }))
  }
}
