/**
 * plan/44 §5a ① ⑤ — the agent room: the RAM this machine has free, every open agent session (the person's own too) with the
 * RAM its process holds, and the queue of handoff runs. RAM per process comes from one `tasklist` (Windows, measured 21/12:
 * 0.19 s for every process; a working Claude Code session held 190-235 MB) or `ps` elsewhere, run as a child process so the
 * daemon's event loop never waits on it. The sessions are Claude Code's own register (`liveSessions`).
 */
import { execFile } from "node:child_process";
import { basename } from "node:path";
import { freemem, totalmem } from "node:os";
import { repoRootOf } from "../../core/config.js";
import { liveSessions } from "../../jobs/session-watch.js";
import { askOf } from "./asking.js";
import { listRuns } from "./runs.js";

const AGENT_IMAGES = /^(claude|codex)(\.exe)?$/i;

/** pid → MB of every agent process, from the text `tasklist /FO CSV /NH` printed. Pure, for the tests. */
export function parseTasklist(text: string): Map<number, number> {
  const out = new Map<number, number>();
  for (const line of text.split(/\r?\n/)) {
    const cells = [...line.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
    if (cells.length < 5 || !AGENT_IMAGES.test(cells[0])) continue;
    const kb = Number(cells[4].replace(/[^\d]/g, ""));
    if (Number(cells[1]) > 0 && kb > 0) out.set(Number(cells[1]), Math.round(kb / 1024));
  }
  return out;
}

/** pid → MB of every agent process, from `ps -eo pid=,rss=,comm=`. Pure, for the tests. */
export function parsePs(text: string): Map<number, number> {
  const out = new Map<number, number>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line);
    if (m && AGENT_IMAGES.test(basename(m[3].trim()))) out.set(Number(m[1]), Math.round(Number(m[2]) / 1024));
  }
  return out;
}

/** RAM held by each agent process of this machine; an empty map when the probe fails. */
export function agentProcessMemory(): Promise<Map<number, number>> {
  const win = process.platform === "win32";
  const [cmd, args] = win ? ["tasklist", ["/FO", "CSV", "/NH"]] : ["ps", ["-eo", "pid=,rss=,comm="]];
  return new Promise((done) => {
    execFile(cmd, args, { windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      done(err ? new Map() : win ? parseTasklist(String(stdout)) : parsePs(String(stdout)));
    });
  });
}

/** `ask` = the question a session at rest waits on, in the agent's own words. `state` "background" = at rest while a command it started still runs. */
export interface RoomSession { pid?: number; name: string; repo: string; root: string; state: string; mb: number | null; ask?: string }

/** The agent room as the Projects page shows it. The Chat page reads it every 4 s and shows no RAM: it asks without the probe, which
 *  took 1.3-2.5 s on a busy machine (24/12). */
export async function agentRoom(withMemory = true): Promise<{ freeMb: number; totalMb: number; sessions: RoomSession[]; running: number; waiting: number; stalled: number }> {
  const mem = withMemory ? await agentProcessMemory() : new Map<number, number>();
  const sessions = liveSessions().map((s) => {
    const ask = s.state === "idle" ? askOf(s.session) : "", root = repoRootOf(s.cwd);
    return {
      pid: s.pid, name: s.name, repo: basename(root), root, state: ask ? "waiting" : s.status === "shell" ? "background" : s.state, mb: s.pid && mem.has(s.pid) ? mem.get(s.pid)! : null, ...(ask ? { ask } : {}),
    };
  });
  const runs = listRuns();
  const count = (st: string): number => runs.filter((r) => r.status === st).length;
  return {
    freeMb: Math.floor(freemem() / 1048576), totalMb: Math.floor(totalmem() / 1048576),
    sessions: sessions.sort((a, b) => (b.mb ?? 0) - (a.mb ?? 0)), running: count("running"), waiting: count("waiting"), stalled: count("stalled"),
  };
}
