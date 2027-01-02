// Ending a program together with everything it started. `taskkill /T` reads the tree once and then ends it one by one: on a busy machine that takes up
// to 1.6 s, and what the program starts meanwhile lives on with nobody above it (measured 02/01: up to 15 children a time, every one of them born after
// the kill began). So what was born since is looked for, and ended too, until a look finds nothing.
import { spawnSync } from "node:child_process";

interface Row { pid: number; ppid: number; start: number }
const PASSES = 6;
const LIST = "Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate | Where-Object { $_.CreationDate } | " +
  "ForEach-Object { '{0} {1} {2}' -f $_.ProcessId, $_.ParentProcessId, ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() }";

/** Every process with its parent and its start; none when the list cannot be read (then the first kill is all there is). */
function rows(): Row[] {
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", LIST], { encoding: "utf8", windowsHide: true, timeout: 20_000, maxBuffer: 16 * 1024 * 1024 });
  return String(r.stdout ?? "").split(/\r?\n/).map((l) => l.trim().split(" ").map(Number)).filter((n) => n.length === 3 && n.every(Number.isFinite)).map(([pid, ppid, start]) => ({ pid, ppid, start }));
}

/** Ends these trees; gives back every pid taskkill names (its words are in the language of Windows, the numbers are not). */
function kill(pids: number[]): number[] {
  const r = spawnSync("taskkill", [...pids.flatMap((p) => ["/PID", String(p)]), "/T", "/F"], { encoding: "utf8", windowsHide: true, timeout: 30_000 });
  return [...pids, ...(`${r.stdout ?? ""} ${r.stderr ?? ""}`.match(/\d+/g) ?? []).map(Number)];
}

/** Of these processes, the ones a program of `ended` started after `since`. A pid that was ended and is somebody else's by now (`late` = ended ones that
 *  were themselves born since) has children of its own: not ours. */
export function bornSince(all: Row[], ended: Set<number>, late: Set<number>, since: number): number[] {
  const taken = new Set(all.filter((r) => r.start >= since && ended.has(r.pid) && !late.has(r.pid)).map((r) => r.pid));
  return all.filter((r) => r.start >= since && ended.has(r.ppid) && !ended.has(r.pid) && !taken.has(r.ppid)).map((r) => r.pid);
}

/** Ends the program `pid` and all it started, also what it starts while it is being ended. */
export function endTree(pid: number): void {
  if (process.platform !== "win32") {
    try { process.kill(pid, "SIGTERM"); } catch { /* it ended by itself */ }
    return;
  }
  const since = Date.now(), ended = new Set(kill([pid])), late = new Set<number>();
  for (let i = 0; i < PASSES; i++) {
    const more = bornSince(rows(), ended, late, since);
    if (!more.length) return;
    for (const p of kill(more)) { ended.add(p); late.add(p); }
  }
}
