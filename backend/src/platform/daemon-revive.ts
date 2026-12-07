// The daemon comes back by itself wherever Claude Code works, not only while the zemory window is open (07/12: the daemon
// crashed on 06/12 at 18:20 with its window closed and stayed down 26 h - mail between the machines and the run watch went
// with it; the window was its only watcher, platform/window.ts). The SessionStart and Stop hooks ask here: the heartbeat
// names a daemon that is gone and never wrote its ` exit` mark (a crash, or TerminateProcess from outside) => start it
// again with the launcher the Start Menu and the window use. A daemon that left on its own (tray, signal) is not started,
// and a start is tried at most once per REVIVE_REST_MS, so the sessions that stop at the same moment start one daemon.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { daemonLog, killedFromOutside, logsDir } from "../logging/daemon-log.js";

export const REVIVE_REST_MS = 3 * 60_000;

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

/** The launcher gets a clean environment: the daemon must not carry the variables of the session whose hook started it. */
const startLauncher = (launcher: string): void => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE/i.test(k)));
  spawn("wscript.exe", [launcher], { detached: true, stdio: "ignore", windowsHide: true, env }).unref();
};

export interface ReviveDeps {
  logs?: string;
  launcher?: string;
  platform?: string;
  now?: number;
  isAlive?: (pid: number) => boolean;
  start?: (launcher: string) => void;
  log?: (line: string) => void;
}

/** One look. Returns what it did ("" = nothing); every outside part is a parameter, for the tests. Never throws. */
export function reviveDaemon(d: ReviveDeps = {}): string {
  try {
    const launcher = d.launcher ?? join(process.env.APPDATA ?? "", "zemory", "launch.vbs");
    // the launcher is the native install's own: a Docker install has none, and its daemon's pid means nothing here
    if ((d.platform ?? process.platform) !== "win32" || !existsSync(launcher)) return "";
    const logs = d.logs ?? logsDir();
    const hb = readFileSync(join(logs, "daemon-heartbeat"), "utf8");
    const pid = Number(/pid=(\d+)/.exec(hb)?.[1] ?? 0);
    if (!pid || !killedFromOutside(hb, pid) || (d.isAlive ?? alive)(pid)) return "";
    const now = d.now ?? Date.now(), mark = join(logs, "daemon-revive");
    if (existsSync(mark) && now - statSync(mark).mtimeMs < REVIVE_REST_MS) return "";
    writeFileSync(mark, `${new Date(now).toISOString()} after pid=${pid}\n`);
    (d.start ?? startLauncher)(launcher);
    const said = `[revive] daemon pid ${pid} ended without its exit mark (last beat ${hb.trim().split(" ")[0]}): a crash or a kill from outside - started again with ${launcher}`;
    (d.log ?? daemonLog)(said);
    return said;
  } catch {
    return ""; // no heartbeat yet, an unreadable log folder: nothing to judge
  }
}
