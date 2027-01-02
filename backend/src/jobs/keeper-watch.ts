// The keeper's agent gives way: a session that starts work in the repo while the agent is at it ends the agent's run, so the two never write the same
// files. Until 02/01 the keeper asked only before it opened the agent, and one ran on for two minutes beside a session that had just opened.
import { spawn, spawnSync } from "node:child_process";
import { atWork, isKeeperRun } from "./at-work.js";
import { restRecords, type RestRecord } from "./rest.js";

/** `gaveWay`: the name of the session the run was ended for. */
export type Ran = { stdout: string; status: number | null; gaveWay?: string };
/** How often a run looks for another session: a look reads a handful of small files. */
const LOOK_EVERY_MS = 5_000;

/** The session at work in the repo beside the keeper's own run. Nor is it another run of the keeper: one at a time is opened, so that is the record an ended run left. */
export const otherAtWork = (root: string, own: string, now = Date.now(), records: RestRecord[] = restRecords()): RestRecord | undefined =>
  atWork(root, now, records.filter((r) => r.sessionId !== own && !isKeeperRun(r)));

/** Ends a program this process started, with what it started itself: a shell the agent opened would go on writing without it. */
function endTree(pid: number): void {
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
  else try { process.kill(pid, "SIGTERM"); } catch { /* it ended by itself */ }
}

interface Start { cwd: string; input: string; env?: NodeJS.ProcessEnv; every?: number }
/** Runs a program to its end, or until `other` names a session at work. */
export function runUntil(program: string, args: string[], other: () => RestRecord | undefined, { cwd, input, env = process.env, every = LOOK_EVERY_MS }: Start): Promise<Ran> {
  return new Promise((done) => {
    const child = spawn(program, args, { cwd, env, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    const out: Buffer[] = [];
    let gaveWay: string | undefined;
    const look = setInterval(() => {
      let there: RestRecord | undefined;
      try { there = other(); } catch { return; } // a list that cannot be read now is read at the next look
      if (!there || gaveWay !== undefined || !child.pid) return;
      gaveWay = there.name;
      endTree(child.pid);
    }, every);
    const end = (status: number | null, error = ""): void => {
      clearInterval(look);
      done({ stdout: Buffer.concat(out).toString("utf8") + error, status, ...(gaveWay === undefined ? {} : { gaveWay }) });
    };
    child.stdout.on("data", (b: Buffer) => out.push(b));
    child.stdin.on("error", () => { /* the program ended before it read its words: its end says so */ });
    child.on("error", (e) => end(null, `\n${e.message}`));
    child.on("close", (status) => end(status));
    child.stdin.end(input);
  });
}
