// zemory rest - the automatic close of finished sessions (jobs/rest.ts): what the machine sees of each live session, and the two
// answers a session gives when it is asked to close.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { findProjectRoot } from "../core/config.js";
import { changeRest, logRest, readRest, REST_KEEP_MS, restFacts, restLog, restRecords, restVerdict, startRest } from "../jobs/rest.js";
import { transcriptOf } from "../memory/session-facts.js";
import { closeRun } from "./next-close.js";
import { closeGaps } from "./next.js";

const USAGE = [
  "zemory rest [--log] | --ready | --keep \"<why>\" | --off | --on",
  "  (no flag)  every live session: what the machine would do with it now, and why; changes nothing",
  "  --ready    run by a session AFTER harness-session-close: measures the close, then closes this session and its window",
  "  --keep     run by a session that still has work in hand: it is not asked again for 12 hours",
  "  --off/--on the automatic close of this machine   --log  the last 20 lines of what it did",
];

function list(): void {
  const s = readRest(), now = Date.now();
  console.log(`zemory rest: the automatic close is ${s.off ? "OFF" : "on"}`);
  for (const r of restRecords()) {
    const v = restVerdict(restFacts(r, s.notes[r.sessionId], now), now);
    console.log(`  ${v.act.padEnd(6)} ${r.name.padEnd(34)} ${v.why}`);
  }
}

function ready(): void {
  const fail = (msg: string): void => { console.log("zemory rest: " + msg); process.exitCode = 1; };
  const sid = process.env.CLAUDE_CODE_SESSION_ID || "";
  const me = restRecords().find((r) => r.sessionId === sid);
  const file = me ? transcriptOf(sid) : null;
  if (process.platform !== "win32" || !me || !file) return fail("not inside a listed Claude Code session on Windows: nothing done");
  const repo = findProjectRoot(me.cwd) ?? me.cwd;
  const f = restFacts(me, undefined, Date.now());
  if (!f.closable) return fail(`${me.name} is no terminal session of a repo with the close skill: nothing done`);
  const run = closeRun(repo, sid, true);
  const status = execFileSync("git", ["-C", repo, "status", "--short"], { encoding: "utf8", windowsHide: true });
  const gaps = [...closeGaps(readFileSync(file, "utf8"), status), ...run.gaps];
  if (f.unread) gaps.push(`${f.unread} unread letter(s) for this session: zemory msg read`);
  if (gaps.length) return fail(`${me.name} is not closed yet - fix each line, then run it again:\n    - ` + gaps.join("\n    - "));
  const now = Date.now();
  changeRest((s) => { s.notes[sid] = { name: me.name, repo: basename(repo), askedAt: now, state: "ready" }; });
  startRest({ pid: me.pid, sid, name: me.name });
  logRest(`ready ${me.name}`);
  console.log(`zemory rest: ✔ ${me.name} is closed in the books (session-close run, tree clean). END THE TURN NOW with one line to the person: this session and its window close about a minute after it ends.`);
}

export function cmdRest(args: string[]): void {
  const known = ["--ready", "--keep", "--off", "--on", "--log"];
  const at = args.indexOf("--keep"), why = at >= 0 ? String(args[at + 1] ?? "").trim() : "";
  const extra = args.filter((a, i) => !known.includes(a) && !(at >= 0 && i === at + 1));
  if (extra.length || args.filter((a) => known.includes(a)).length > 1 || (at >= 0 && (!why || why.startsWith("--")))) {
    for (const l of USAGE) console.log(l);
    process.exitCode = 1;
    return;
  }
  if (args.includes("--off") || args.includes("--on")) {
    const off = args.includes("--off");
    changeRest((s) => { s.off = off; });
    logRest(off ? "switched off" : "switched on");
    console.log(`zemory rest: the automatic close is ${off ? "OFF" : "on"}`);
  } else if (args.includes("--log")) {
    console.log(existsSync(restLog()) ? readFileSync(restLog(), "utf8").trimEnd().split("\n").slice(-20).join("\n") : "zemory rest: nothing done yet");
  } else if (at >= 0) {
    const sid = process.env.CLAUDE_CODE_SESSION_ID || "";
    const me = restRecords().find((r) => r.sessionId === sid);
    if (!me) { console.log("zemory rest: not inside a listed Claude Code session: nothing done"); process.exitCode = 1; return; }
    const now = Date.now();
    changeRest((s) => { s.notes[sid] = { name: me.name, repo: basename(findProjectRoot(me.cwd) ?? me.cwd), askedAt: now, state: "kept", until: now + REST_KEEP_MS, why: why.slice(0, 300) }; });
    logRest(`keep ${me.name}: ${why.slice(0, 300)}`);
    console.log(`zemory rest: ${me.name} stays open; it is not asked again for 12 hours`);
  } else if (args.includes("--ready")) ready();
  else list();
}
