# Save every live Claude Code session of this machine and how its Windows Terminal window sits, before a reboot.
# Writes ~/.zemory/machine-reset/state.json: repo, name, sessionId, status, and the window - its snap kind (left/right/max/
# tl/tr/bl/br/none), its rectangle in physical pixels and whether it was minimised.
# Run:  powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\machine-reset\scripts\save.ps1"
. "$PSScriptRoot\snap.ps1"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes

$c = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'CASCADIA_HOSTING_WINDOW_CLASS')
$win = @{}
foreach ($w in [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $c)) {
  $t = $w.Current.Name -replace '^[^\w_]+\s*', ''      # drop the spinner Claude Code puts before the title
  $h = [IntPtr]$w.Current.NativeWindowHandle
  $min = [MrSnap]::IsIconic($h)
  # a minimised window only gives its pre-snap restore rectangle: show it without focus, read where it really sits, minimise again
  if ($min) { [void][MrSnap]::ShowWindow($h, 4); Start-Sleep -Milliseconds 400 }
  $r = New-Object MrSnap+RECT; [void][MrSnap]::GetWindowRect($h, [ref]$r)
  $kind = Get-SnapKind $h
  if ($min) { [void][MrSnap]::ShowWindow($h, 6) }
  $win[$t] = @{ snap=$kind; x=$r.L; y=$r.T; w=$r.R-$r.L; h=$r.B-$r.T; minimized=$min }
}

$list = @()
Get-ChildItem "$env:USERPROFILE\.claude\sessions" -Filter '*.json' | ForEach-Object {
  try { $j = Get-Content $_.FullName -Raw | ConvertFrom-Json } catch { return }
  $p = Get-Process -Id ([int]$_.BaseName) -ErrorAction SilentlyContinue
  if (-not ($p -and $p.ProcessName -eq 'claude')) { return }
  # the window carries the session title; a session whose messaging name differs from it is matched by repo folder
  $title = $j.name; $rect = $win[$title]
  if (-not $rect) {
    $leaf = Split-Path $j.cwd -Leaf
    $taken = $list | ForEach-Object { $_.name }
    $k = $win.Keys | Where-Object { ($_ -like "${leaf}_*" -or $_ -like "$($leaf.TrimStart('_') -replace '_', '-')_*") -and $taken -notcontains $_ } | Select-Object -First 1
    if ($k) { $rect = $win[$k]; $title = $k }
  }
  $list += @{ repo=$j.cwd; name=$title; sessionId=$j.sessionId; statusAtSave=$j.status; window=$rect }
}

$dir = "$env:USERPROFILE\.zemory\machine-reset"; New-Item -ItemType Directory -Force $dir | Out-Null
$doc = @{ savedAt = (Get-Date -Format s); sessions = $list }
[IO.File]::WriteAllText("$dir\state.json", ($doc | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding $false))
$list | ForEach-Object { "{0,-40} {1,-8} {2}" -f $_.name, $_.statusAtSave, ($(if ($_.window) { "$($_.window.snap) @ $($_.window.x),$($_.window.y) $($_.window.w)x$($_.window.h)" + $(if ($_.window.minimized) { ' (minimised)' } else { '' }) } else { 'no window of its own' })) }
"saved -> $dir\state.json"
