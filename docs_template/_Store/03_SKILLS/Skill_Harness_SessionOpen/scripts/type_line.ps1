# type_line.ps1 - skill session-open, step 1: the session types one line into its OWN input box (Claude Code on Windows), so it
# renames itself with the host's own command and never asks the person to (user 02/12). It attaches to the console of this
# session's claude.exe and writes the keys into that console's input buffer: never the foreground window, never another
# process. ASCII only: Windows PowerShell 5.1 reads a file without a BOM in the ANSI code page.
#   powershell -NoProfile -ExecutionPolicy Bypass -File <this file> -ProcessId <pid> -SessionId <id> -Line '/rename <title>' -Delay 20
# <pid>: the ~/.claude/sessions/<pid>.json whose sessionId is this session's. Run it as a BACKGROUND task: the delay lets the reply
# end, so the line lands in an empty box at the idle prompt - keys typed while text sits in the box join that text (measured 02/12,
# SasinONE: the person had typed the command already and the name became "<title>/rename <title>").
# Exit 0: every key written; 1: the console refused them; 2: the pid is not this session's claude.exe (nothing typed).
param([Parameter(Mandatory)][int]$ProcessId, [Parameter(Mandatory)][string]$SessionId, [Parameter(Mandatory)][string]$Line, [int]$Delay = 20)
$ErrorActionPreference = 'Stop'
if ($Line -match "[`r`n]") { [Console]::Error.WriteLine('refused: one line only'); exit 2 }
$p = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId"
$f = Join-Path $env:USERPROFILE ".claude\sessions\$ProcessId.json"
$s = if (Test-Path $f) { Get-Content $f -Raw | ConvertFrom-Json } else { $null }
if (-not $p -or $p.Name -ne 'claude.exe' -or -not $s -or $s.sessionId -ne $SessionId) {
  [Console]::Error.WriteLine("refused: pid $ProcessId is not the claude.exe of session $SessionId - nothing typed"); exit 2
}
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class SessionInput {
  [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode)]
  public struct KEY_EVENT_RECORD {
    [FieldOffset(0)] public int bKeyDown;
    [FieldOffset(4)] public ushort wRepeatCount;
    [FieldOffset(6)] public ushort wVirtualKeyCode;
    [FieldOffset(8)] public ushort wVirtualScanCode;
    [FieldOffset(10)] public char UnicodeChar;
    [FieldOffset(12)] public uint dwControlKeyState;
  }
  [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode, Size = 20)]
  public struct INPUT_RECORD {
    [FieldOffset(0)] public ushort EventType;
    [FieldOffset(4)] public KEY_EVENT_RECORD KeyEvent;
  }
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool FreeConsole();
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern IntPtr CreateFileW(string name, uint access, uint share, IntPtr sa, uint disp, uint flags, IntPtr tmpl);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool WriteConsoleInputW(IntPtr h, INPUT_RECORD[] r, uint n, out uint w);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  static INPUT_RECORD Key(char c, ushort vk, bool down) {
    var r = new INPUT_RECORD(); r.EventType = 1;
    r.KeyEvent.bKeyDown = down ? 1 : 0; r.KeyEvent.wRepeatCount = 1; r.KeyEvent.wVirtualKeyCode = vk; r.KeyEvent.UnicodeChar = c;
    return r;
  }
  // Returns how many key events were written; a negative number is the Win32 error of the step that failed.
  public static long Type(uint pid, string text) {
    FreeConsole();
    if (!AttachConsole(pid)) return -Marshal.GetLastWin32Error();
    IntPtr h = CreateFileW("CONIN$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
    if (h == new IntPtr(-1)) { int e = Marshal.GetLastWin32Error(); FreeConsole(); return -e; }
    var recs = new List<INPUT_RECORD>();
    foreach (char c in text) { recs.Add(Key(c, 0, true)); recs.Add(Key(c, 0, false)); }
    recs.Add(Key('\r', 0x0D, true)); recs.Add(Key('\r', 0x0D, false));
    uint w; bool ok = WriteConsoleInputW(h, recs.ToArray(), (uint)recs.Count, out w);
    int err = Marshal.GetLastWin32Error();
    CloseHandle(h); FreeConsole();
    return ok && w == recs.Count ? (long)w : -(long)Math.Max(err, 1);
  }
}
'@
Start-Sleep -Seconds $Delay
$n = [SessionInput]::Type([uint32]$ProcessId, $Line)
# The console is gone by now: the result is the exit code (the host shows it on the task's end), then measure the name again.
if ($n -gt 0) { exit 0 } else { exit 1 }
