/**
 * A repo registered on a WSL share (`\\wsl.localhost\<distro>\…` or `\\wsl$\<distro>\…`) whose distro is stopped: every
 * existsSync there blocks 70-90 s before it answers false. Measured on the PC 12/12: the daemon's /status checked one such
 * repo's three marker paths on its main thread and /ping hung 221-306 s. Such a root is offline, answered at once from
 * `wsl -l --running`, asked at most once a minute.
 */
import { spawnSync } from "node:child_process";

const WSL_UNC = /^[\\/]{2}wsl(?:\.localhost|\$)[\\/]([^\\/]+)/i;
const TTL_MS = 60_000;
let cache: { at: number; running: Set<string> } | null = null;

/** The distro a WSL share path lives on, lower case; null for any other path. */
export function wslDistroOf(path: string): string | null {
  const m = WSL_UNC.exec(path);
  return m ? m[1].toLowerCase() : null;
}

/** `wsl -l --running -q` prints one distro per line in UTF-16 LE (UTF-8 on some builds). */
export function parseRunning(out: Buffer): Set<string> {
  const text = out.includes(0) ? out.toString("utf16le") : out.toString("utf8");
  return new Set(text.replace(/\0/g, "").split(/\r?\n/).map((s) => s.trim().toLowerCase()).filter(Boolean));
}

function runningDistros(now: number): Set<string> {
  if (cache && now - cache.at < TTL_MS) return cache.running;
  const r = spawnSync("wsl.exe", ["-l", "--running", "-q"], { timeout: 5000, windowsHide: true });
  // no answer (WSL absent, timed out) = nothing running: the share cannot answer either
  const running = r.status === 0 && r.stdout ? parseRunning(r.stdout) : new Set<string>();
  cache = { at: now, running };
  return running;
}

/** True when `path` is on a WSL share whose distro is not running (Windows only). */
export function wslOffline(path: string, now = Date.now(), running: (now: number) => Set<string> = runningDistros): boolean {
  if (process.platform !== "win32") return false;
  const d = wslDistroOf(path);
  return d !== null && !running(now).has(d);
}
