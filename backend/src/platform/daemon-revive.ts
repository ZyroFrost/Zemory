// The daemon comes back by itself wherever Claude Code works, not only while the zemory window is open (07/12: the daemon
// crashed on 06/12 at 18:20 with its window closed and stayed down 26 h - mail between the machines and the run watch went
// with it; the window was its only watcher, platform/window.ts). The SessionStart and Stop hooks ask here: the heartbeat
// names a daemon that is gone and never wrote its ` exit` mark (a crash, or TerminateProcess from outside) => start it
// again with the launcher the Start Menu and the window use. A daemon that left on its own (tray, signal) is not started,
// and a start is tried at most once per REVIVE_REST_MS, so the sessions that stop at the same moment start one daemon. A
// daemon stopped for a build or an update is not started under it: not inside REVIVE_GRACE_MS of its last beat, not while
// the exe the launcher starts is missing (a build cleans dist/), and `zemory selfupdate` marks its stop as an exit.
// A daemon alive but hung (12/12 on the PC: stuck in I/O on a stopped WSL share, no beat for hours) is killed and started
// again - only when its beat stood still across two looks REVIVE_HUNG_MS apart (a laptop waking from sleep beats within
// 30 s, so one stale look is not enough) and the pid still runs the launcher's exe (a reused pid is never killed).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { daemonLog, killedFromOutside, logsDir } from "../logging/daemon-log.js";

export const REVIVE_REST_MS = 3 * 60_000;
/** A build stops the daemon by hand and starts it after (20-60 s measured, 07/12); a crash waits this long for its revive. */
export const REVIVE_GRACE_MS = 2 * 60_000;
/** The daemon beats every 30 s (ui.ts); no beat for this long is a hung daemon, confirmed by a second look as long after. */
export const REVIVE_HUNG_MS = 5 * 60_000;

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
  imageOf?: (pid: number) => string;
  kill?: (pid: number) => void;
}

/** The image name of a running pid ("" when unknown), lower-case. */
const imageOf = (pid: number): string => {
  const r = spawnSync("tasklist.exe", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", timeout: 5000, windowsHide: true });
  return (/^"([^"]+)"/.exec(r.stdout ?? "")?.[1] ?? "").toLowerCase();
};
const killHard = (pid: number): void => void spawnSync("taskkill.exe", ["/F", "/T", "/PID", String(pid)], { timeout: 10_000, windowsHide: true });

/** Alive with a still beat: the first look notes the beat, a look REVIVE_HUNG_MS later on the same beat kills. "" = not hung.
 *  A daemon stuck in kernel I/O outlives taskkill /F (PC 12/12, pid 19952): a new one is started all the same - it came up
 *  beside the stuck one there and took the mail over the relay; a port the stuck one still holds makes the new one exit. */
function killHung(d: ReviveDeps, logs: string, launcher: string, pid: number, beatAt: number, now: number): string {
  if (now - beatAt < REVIVE_HUNG_MS) return "";
  const note = join(logs, "daemon-hung"), seen = existsSync(note) ? readFileSync(note, "utf8").trim().split(" ") : [];
  if (seen[0] !== String(pid) || seen[1] !== String(beatAt)) {
    writeFileSync(note, `${pid} ${beatAt} ${now}\n`);
    return "";
  }
  if (now - Number(seen[2]) < REVIVE_HUNG_MS) return "";
  const exe = /([A-Za-z]:\\[^"]+?\.exe)/.exec(readFileSync(launcher, "utf8"))?.[1]?.split("\\").pop()?.toLowerCase() ?? "zemory.exe";
  if ((d.imageOf ?? imageOf)(pid) !== exe) return ""; // the pid is another program now: never kill it
  (d.kill ?? killHard)(pid);
  return (d.isAlive ?? alive)(pid) ? "hung (no beat) and outlived its kill" : "hung (no beat) and was killed";
}

/** One look. Returns what it did ("" = nothing); every outside part is a parameter, for the tests. Never throws. */
export function reviveDaemon(d: ReviveDeps = {}): string {
  try {
    const launcher = d.launcher ?? join(process.env.APPDATA ?? "", "zemory", "launch.vbs");
    // the launcher is the native install's own: a Docker install has none, and its daemon's pid means nothing here
    if ((d.platform ?? process.platform) !== "win32" || !existsSync(launcher)) return "";
    const logs = d.logs ?? logsDir(), beatFile = join(logs, "daemon-heartbeat");
    const hb = readFileSync(beatFile, "utf8");
    const pid = Number(/pid=(\d+)/.exec(hb)?.[1] ?? 0);
    const now = d.now ?? Date.now(), mark = join(logs, "daemon-revive");
    if (!pid || !killedFromOutside(hb, pid)) return "";
    let hung = "";
    if ((d.isAlive ?? alive)(pid) && !(hung = killHung(d, logs, launcher, pid, statSync(beatFile).mtimeMs, now))) return "";
    if (!hung && now - statSync(beatFile).mtimeMs < REVIVE_GRACE_MS) return ""; // stopped just now: a build or a restart starts it
    const exe = /([A-Za-z]:\\[^"]+?\.exe)/.exec(readFileSync(launcher, "utf8"))?.[1];
    if (exe && !existsSync(exe)) return ""; // mid-build: wscript would show an error box and start nothing
    if (existsSync(mark) && now - statSync(mark).mtimeMs < REVIVE_REST_MS) return "";
    writeFileSync(mark, `${new Date(now).toISOString()} after pid=${pid}\n`);
    (d.start ?? startLauncher)(launcher);
    const said = `[revive] daemon pid ${pid} ${hung || "ended without its exit mark"} (last beat ${hb.trim().split(" ")[0]}): a crash or a kill from outside - started again with ${launcher}`;
    (d.log ?? daemonLog)(said);
    return said;
  } catch {
    return ""; // no heartbeat yet, an unreadable log folder: nothing to judge
  }
}
