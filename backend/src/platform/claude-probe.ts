// Live Claude Code sessions the host's own registry misses. Claude Code lists a session in `~/.claude/sessions/<pid>.json`
// (cwd · sessionId · name · status), and `zemory peers` and the host's ListAgents read that file. A session opened by
// another session in a new terminal (`claude --name <Repo>_Claude_<d-m-yyyy> "<task>"`) may run for hours with only a
// `<pid>.<hash>.key` there and no transcript on disk (measured 30/11: Reconcile pid 19260 and Infrastructure pid 11628),
// so a second session was opened into the same repo. What still shows such a session: its claude.exe with its command line,
// and the messaging pipe `\\.\pipe\LOCAL\cc-msg-<id>` it serves — the address SendMessage takes (`uds:` + the pipe).
//
// One probe for every reader (`zemory peers` and the guard's session-launch latch, which carries this same script through
// its generated file): a PowerShell script listing claude.exe processes, the caller's ancestors, and optionally the pipe
// each process serves (GetNamedPipeServerProcessId on a client handle opened and closed at once). Windows only; anything
// else, or any failure, answers null and the caller goes on without it (HP article 9).
import { execFileSync } from "node:child_process";

export interface ClaudeProc {
  pid: number;
  ppid: number;
  cmd: string;
  /** process start, ISO (UTC) */
  start: string;
  /** the processes above it, nearest first (its shell, the terminal) */
  chain?: Array<{ pid: number; name: string; start: string }>;
}

export interface ClaudeProbe {
  procs: ClaudeProc[];
  /** the caller's ancestor pids, nearest first */
  ancestors: number[];
  /** messaging pipes and the pid serving each (`\\.\pipe\LOCAL\cc-msg-…`) */
  pipes: Array<{ pipe: string; pid: number }>;
}

/** The PowerShell body; `$Self` (a pid) and `$WithPipes` (0/1) are set in front of it by the caller. */
export const CLAUDE_PROBE_PS = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$all = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CommandLine,CreationDate)
function StartOf($x) { if ($x.CreationDate) { $x.CreationDate.ToUniversalTime().ToString('o') } else { '' } }
$up = @{}; $row = @{}; foreach ($p in $all) { $up[[int]$p.ProcessId] = [int]$p.ParentProcessId; $row[[int]$p.ProcessId] = $p }
$procs = @($all | Where-Object { $_.Name -eq 'claude.exe' } | ForEach-Object {
  $chain = @(); $cur = [int]$_.ParentProcessId
  for ($i = 0; $i -lt 6 -and $cur -gt 0 -and $row.ContainsKey($cur); $i++) {
    $r = $row[$cur]; $chain += [pscustomobject]@{ pid = $cur; name = [string]$r.Name; start = (StartOf $r) }; $cur = [int]$r.ParentProcessId }
  [pscustomobject]@{ pid = [int]$_.ProcessId; ppid = [int]$_.ParentProcessId; cmd = [string]$_.CommandLine; start = (StartOf $_); chain = $chain } })
$shells = @($all | Where-Object { $_.Name -match '^(cmd|powershell|pwsh|bash|nu)\.exe$' } | ForEach-Object { [pscustomobject]@{ pid = [int]$_.ProcessId; start = (StartOf $_) } })
$anc = @(); $cur = [int]$Self
for ($i = 0; $i -lt 32 -and $cur -gt 0 -and $up.ContainsKey($cur); $i++) { $cur = $up[$cur]; if ($cur -gt 0) { $anc += $cur } }
$pipes = @()
if ($WithPipes -eq 1) {
  Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class ZemoryPipe { [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern IntPtr CreateFile(string n, uint a, uint s, IntPtr sa, uint c, uint f, IntPtr t); [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetNamedPipeServerProcessId(IntPtr h, out uint pid); [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h); public static long Server(string p) { IntPtr h = CreateFile(p, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero); if (h == new IntPtr(-1)) return -1; uint pid; bool ok = GetNamedPipeServerProcessId(h, out pid); CloseHandle(h); return ok ? (long)pid : -1; } }'
  foreach ($n in @([System.IO.Directory]::GetFiles('\\.\pipe\') | Where-Object { $_ -match 'cc-msg-' })) {
    $pipes += [pscustomobject]@{ pipe = $n; pid = [ZemoryPipe]::Server($n) } }
}
[pscustomobject]@{ procs = $procs; ancestors = $anc; pipes = $pipes; shells = $shells } | ConvertTo-Json -Depth 4 -Compress
`;

const arr = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : x == null ? [] : [x as T]);

/** The probe's JSON with control characters made spaces: a command line in the console's code page carried `§` as 0x15 and
 *  broke JSON.parse (30/11, a session's first message), so the probe saw no session at all. */
export const jsonOf = (out: string): string => {
  let s = "";
  // by character code, not a regex range: the lint forbids control characters in a pattern
  for (const ch of out.trim()) s += ch.charCodeAt(0) < 32 ? " " : ch;
  return s || "{}";
};

/** Run the probe. `self`: whose ancestors to list (default this process). null off Windows or on any failure. */
export function probeClaude(opts: { self?: number; pipes?: boolean; timeoutMs?: number } = {}): ClaudeProbe | null {
  if (process.platform !== "win32") return null;
  try {
    const script = `$Self = ${Math.trunc(opts.self ?? process.pid)}; $WithPipes = ${opts.pipes ? 1 : 0}\n${CLAUDE_PROBE_PS}`;
    const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], {
      encoding: "utf8", windowsHide: true, timeout: opts.timeoutMs ?? 20_000, maxBuffer: 16 * 1024 * 1024,
    });
    const j = JSON.parse(jsonOf(out)) as { procs?: unknown; ancestors?: unknown; pipes?: unknown };
    return {
      procs: arr<ClaudeProc>(j.procs).filter((p) => p && p.pid > 0),
      ancestors: arr<number>(j.ancestors).filter((n) => n > 0),
      pipes: arr<{ pipe: string; pid: number }>(j.pipes).filter((p) => p && p.pid > 0),
    };
  } catch {
    return null;
  }
}

/** The `--name` a session was launched with (`claude ... --name CRM_Claude_30-11-2026 "..."`), or null. */
export function launchedName(cmd: string): string | null {
  const m = /--name\s+(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(cmd);
  return m ? (m[1] ?? m[2] ?? m[3] ?? null) : null;
}

/** The repo a launched name stands for: the part before `_Claude_` (`CRM_Claude_30-11-2026` → `CRM`), or null. */
export function launchedRepo(name: string | null): string | null {
  const m = name ? /^(.+?)_(?:Claude|Codex)_\d/i.exec(name) : null;
  return m ? m[1] : null;
}

/** The SendMessage address of a pipe: `uds:` + its path. */
export const pipeAddress = (pipe: string): string => `uds:${pipe}`;
