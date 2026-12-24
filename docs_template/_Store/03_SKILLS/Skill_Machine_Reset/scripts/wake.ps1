# Type one line into resumed sessions so they read the letter waiting for them: a letter wakes no session nobody has typed in yet.
# Run:  powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\machine-reset\scripts\wake.ps1" -Names <title>,<title> -Line "<one line>"
#       -Names: the sessions to wake (their titles in state.json)     -Look: print each input box, type nothing
# A session is typed into only when it is one of state.json, runs, is idle, and its input box is empty.
param([Parameter(Mandatory)][string[]]$Names, [string]$Line = '', [switch]$Look)
if (-not $Look -and -not $Line.Trim()) { 'nothing typed: -Line is empty'; exit 1 }
$Names = @($Names | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$Line = $Line -replace '[\r\n]+', ' '
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class WakeCon {
  [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode)] public struct KEY { [FieldOffset(0)] public int down; [FieldOffset(4)] public ushort rep; [FieldOffset(6)] public ushort vk; [FieldOffset(8)] public ushort scan; [FieldOffset(10)] public char ch; [FieldOffset(12)] public uint ctrl; }
  [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode, Size = 20)] public struct REC { [FieldOffset(0)] public ushort type; [FieldOffset(4)] public KEY key; }
  [StructLayout(LayoutKind.Sequential)] public struct INFO { public short sx, sy, cx, cy; public ushort attr; public short l, t, r, b, mx, my; }
  [DllImport("kernel32.dll")] static extern bool FreeConsole();
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr CreateFileW(string n, uint a, uint s, IntPtr sa, uint d, uint f, IntPtr t);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool WriteConsoleInputW(IntPtr h, REC[] r, uint n, out uint w);
  [DllImport("kernel32.dll")] static extern bool GetConsoleScreenBufferInfo(IntPtr h, out INFO i);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool ReadConsoleOutputCharacterW(IntPtr h, StringBuilder s, uint n, uint at, out uint got);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  static REC K(char c, ushort vk, bool d) { var r = new REC(); r.type = 1; r.key.down = d ? 1 : 0; r.key.rep = 1; r.key.vk = vk; r.key.ch = c; return r; }
  public static string Screen(uint pid) {
    FreeConsole(); if (!AttachConsole(pid)) return "";
    IntPtr h = CreateFileW("CONOUT$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); INFO i; var all = new StringBuilder();
    if (GetConsoleScreenBufferInfo(h, out i)) for (int y = i.t; y <= i.b; y++) { var s = new StringBuilder(i.sx + 1); uint got; ReadConsoleOutputCharacterW(h, s, (uint)i.sx, (uint)((y << 16) & 0xffff0000), out got); all.AppendLine(s.ToString().TrimEnd()); }
    CloseHandle(h); FreeConsole(); return all.ToString();
  }
  public static bool Type(uint pid, string text, bool enter) {
    FreeConsole(); if (!AttachConsole(pid)) return false;
    IntPtr h = CreateFileW("CONIN$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
    var l = new List<REC>(); foreach (char c in text) { l.Add(K(c, 0, true)); l.Add(K(c, 0, false)); }
    if (enter) { l.Add(K('\r', 0x0D, true)); l.Add(K('\r', 0x0D, false)); }
    uint w; bool ok = WriteConsoleInputW(h, l.ToArray(), (uint)l.Count, out w); CloseHandle(h); FreeConsole(); return ok && w == l.Count;
  }
}
'@
$saved = (Get-Content "$env:USERPROFILE\.claude\machine-reset\state.json" -Raw -Encoding UTF8 | ConvertFrom-Json).sessions
$live = @{}
Get-ChildItem "$env:USERPROFILE\.claude\sessions" -Filter '*.json' | ForEach-Object {
  try { $j = Get-Content $_.FullName -Raw -Encoding UTF8 | ConvertFrom-Json } catch { return }
  $p = Get-Process -Id ([int]$_.BaseName) -ErrorAction SilentlyContinue
  if ($p -and $p.ProcessName -eq 'claude') { $live[$j.sessionId] = @{ id = [uint32]$_.BaseName; status = $j.status } }
}
# attaching to another console drops this script's own output: the stream is taken first and written to at the end
$out = [Console]::OpenStandardOutput()
$log = @()
foreach ($name in $Names) {
  $s = $saved | Where-Object { $_.name -eq $name } | Select-Object -First 1
  if (-not $s) { $log += "$name - not typed: not in state.json"; continue }
  $r = $live[$s.sessionId]
  if (-not $r) { $log += "$name - not typed: not running"; continue }
  $box = [WakeCon]::Screen($r.id) -split "\r?\n" | Where-Object { $_ -match "^\s*(\u276F|>)" } | Select-Object -Last 1
  if ($Look) { $log += "$name - $($r.status) box=[$("$box".Trim())]"; continue }
  if ($r.status -ne 'idle') { $log += "$name - not typed: $($r.status)"; continue }
  # one or two stray cells at the far right are the border of the box
  if ($null -eq $box -or $box -notmatch "^\s*(\u276F|>)(\s*$|\s{20,}\S{1,2}\s*$)") { $log += "$name - not typed: the input box is not empty"; continue }
  $ok = [WakeCon]::Type($r.id, $Line, $false); Start-Sleep -Milliseconds 1500
  $ok = $ok -and [WakeCon]::Type($r.id, '', $true)
  $log += "$name - $(if ($ok) { 'typed' } else { 'not typed: its console took no keys' })"
}
$bytes = [Text.Encoding]::UTF8.GetBytes(($log -join "`n") + "`n"); $out.Write($bytes, 0, $bytes.Length); $out.Flush()
