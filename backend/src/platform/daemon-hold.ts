// Hold the daemon down while a command changes what it runs on (`zemory project move`), and bring it back after. A daemon
// stopped without its ` exit` mark reads as killed from outside: the window starts it again 15 s later and the hooks do after
// 2 minutes (platform/window.ts, platform/daemon-revive.ts) - on 02/01 that brought it back from the old path in the middle
// of a repo move. Both look at that mark, so writing it is the whole hold; the updater does the same.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { killedFromOutside, logsDir } from "../logging/daemon-log.js";
import { pidAlive } from "../memory/mail.js";
import { REVIVE_HUNG_MS } from "./daemon-revive.js";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The pid of the running daemon on this port (its /ping answer), or 0 when none answers. */
export async function daemonPid(port: number): Promise<number> {
  try {
    // 3 s: a daemon busy starting up answers late (measured 04/12 with 600 ms: no answer, so no relaunch was asked for)
    const r = await fetch(`http://127.0.0.1:${port}/ping`, { signal: AbortSignal.timeout(3000) });
    const b = (await r.json()) as { app?: string; pid?: number };
    return b?.app === "zemory" && b.pid ? b.pid : 0;
  } catch {
    return 0;
  }
}

export interface HoldDeps {
  logs?: string;
  waitMs?: number;
}

/**
 * Stop the daemon `pid` (0 = none answers) until somebody starts it. `down`: nothing runs and nothing will start one.
 * `was`: one ran, or was killed by hand just before without its mark, so the caller brings it back when it is done.
 */
export async function holdDaemon(pid: number, d: HoldDeps = {}): Promise<{ down: boolean; was: boolean }> {
  const beat = join(d.logs ?? logsDir(), "daemon-heartbeat");
  const mark = (of: number): void => writeFileSync(beat, `${new Date().toISOString()} pid=${of} exit\n`);
  if (!pid) {
    const text = existsSync(beat) ? readFileSync(beat, "utf8") : "";
    const beating = Number(/pid=(\d+)/.exec(text)?.[1] ?? 0);
    if (!killedFromOutside(text, beating)) return { down: true, was: false };
    // it lives and does not answer: busy. With a beat this old the pid is another program by now, or a daemon hung for good.
    if (pidAlive(beating) && Date.now() - statSync(beat).mtimeMs < REVIVE_HUNG_MS) return { down: false, was: true };
    mark(beating);
    return { down: true, was: true };
  }
  mark(pid);
  try { process.kill(pid); } catch { /* it left already */ }
  const until = Date.now() + (d.waitMs ?? 60_000);
  while (pidAlive(pid) && Date.now() < until) await sleep(200);
  if (pidAlive(pid)) return { down: false, was: true };
  mark(pid); // a beat written between the first mark and the kill took the mark away
  return { down: true, was: true };
}

/** Start the daemon of the install at `root`, the way its launcher does. false = nothing there to start. */
export function startDaemon(root: string): boolean {
  const cli = join(root, "dist", "cli.js");
  const exe = join(root, "dist", "zemory.exe");
  if (!existsSync(cli)) return false;
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ZEMORY_MOVE_)/i.test(k)));
  spawn(existsSync(exe) ? exe : process.execPath, [cli, "ui"], { cwd: root, detached: true, stdio: "ignore", windowsHide: true, env }).unref();
  return true;
}
