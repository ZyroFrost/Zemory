// What the person typed on another machine of theirs (Rule_Gate_79_HarnessEdit Do 1, Rule_Gate_61_HookSafetyNet Do 6: any session of theirs, any machine). The host leaves the transcript of
// a session on the machine that ran it; Global Memory holds the sessions of them all. 01/01: two yeses and an order typed on one machine, quoted on the other with their session's name, were
// read as typed by nobody, and were asked for again. So a session with no transcript here is read from Global Memory, written out the way its transcript would stand, and judged by the one
// reader of transcripts (person-word.ts talkOf). The guards run alone, with no database of their own: a child of node reads what is asked and ends.
import cp from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FAR_ROWS, FAR_SESSIONS } from "../memory/store/far-words.js";
import { HOST_TEXT, NOT_TYPED } from "../memory/typed-lines.js";
import { OPENED, REFUSES, STOPS, clausesOf, scriptOf, type Row } from "./person-word.js";

/** A session Global Memory knows, and when it was last written to: `file` = its transcript on this machine, "" for one that ran on another, whose talk then stands in `text` as a transcript holds one. */
export interface KnownSession { id: string; title: string; at: string; file: string; text: string }

/** The file of Global Memory, found without opening it (memory/db.ts currentMemoryDb): the first place of the pointer that holds one, "" for none. */
export function memoryFile(): string {
  const set = (process.env.GLOBAL_MEMORY_DB || "").trim(), home = path.join(os.homedir(), ".zemory");
  let at: Row = {};
  try { at = JSON.parse(fs.readFileSync(path.join(home, "location.json"), "utf8")); } catch { /* no pointer: the home folder */ }
  const files = set ? [set] : [at.memoryRoot, at.dataDir, home].filter((d) => typeof d === "string" && d.trim()).map((d) => path.join(d.trim(), "global_memory.db"));
  return files.find((f) => fs.existsSync(f)) || "";
}

/** A text the host, a hook or a program put in the person's place. Since 5.20.12 its row is kept as the host's and never comes this far; one kept before stands on the person's side, and only
 *  its words tell. The row does not say whose it is, so the opening of a session counts as none of theirs wherever it stands. */
export const putIn = (text: string): boolean => [HOST_TEXT, NOT_TYPED, OPENED].some((re) => re.test(text.trim()));

/** The rows of a session in Global Memory as the lines of its transcript, for talkOf. What was picked in a question box stands in the text of its result, the questions in the call right before
 *  it; a preview the agent drew for an option follows the pick there and is no word of theirs. */
export function farText(rows: Row[]): string {
  let box: Row | null = null;
  return rows.map((r) => {
    const text = String(r.content), result = text.startsWith("[tool_result] ") ? text.slice(14) : "";
    const line = (type: string, content: unknown, more = {}): string => JSON.stringify({ type, message: { role: type, content }, timestamp: r.at || "", ...more });
    if (r.role === "assistant") return line("assistant", text.split("\n").map((l) => {
      const m = /^\[tool_use:([^\]]+)\] (\{.*\})$/.exec(l), call: Row = { type: "tool_use", id: "row" + r.id, name: m ? m[1] : "" };
      try { if (m) { call.input = JSON.parse(m[2]); if (call.name === "AskUserQuestion") box = call; return call; } } catch { /* a call cut short: a line like any other */ }
      return { type: "text", text: l };
    }));
    if (!result) return putIn(text) ? "" : line("user", text.replace(/\[image:[^\]]*\]/g, " "));
    const no = /^The user doesn't want to [\s\S]*?the user said:\s*([\s\S]*)/.exec(result);
    if (no) { const back = clausesOf(no[1]).filter((c) => REFUSES.test(c) || STOPS.test(c)).join("\n"); return back && line("user", back); } // it takes back, it gives nothing: a tool can print the same
    const asked = box, questions: Row[] = (asked && asked.input.questions) || [], at = questions.map((q) => ({ q: q.question, i: result.indexOf('"' + q.question + '"="') })).filter((x) => x.i >= 0);
    const answers = Object.fromEntries(at.map(({ q, i }) => {
      const next = Math.min(...at.map((x) => x.i).filter((n) => n > i)), rest = result.slice(i + q.length + 4, next), more = rest.search(/" (?:selected preview:\n|user notes: )/);
      return [q, rest.slice(0, more >= 0 ? more : next < Infinity ? -3 : Math.max(0, rest.lastIndexOf('". ')))];
    }));
    return asked && at.length ? line("user", [{ type: "tool_result", tool_use_id: asked.id }], { toolUseResult: { questions, answers } }) : "";
  }).filter(Boolean).join("\n");
}

/** What the child runs. In a process of its own, for node:sqlite warns when it is first used and would keep the file open in a worker that lives on. The talk of a session whose transcript lies
 *  on this machine is not read here: the transcript is. */
export const FAR_READ = `
const { existsSync, readdirSync, readFileSync } = require("node:fs"), { join } = require("node:path"), { DatabaseSync } = require("node:sqlite");
const q = JSON.parse(readFileSync(0, "utf8")), db = new DatabaseSync(q.db, { readOnly: true }), dirs = existsSync(q.local) ? readdirSync(q.local) : [];
let far = 0;
const known = db.prepare(q.sessions).all(JSON.stringify(q.names), q.since).map((s) => ({ ...s, file: dirs.map((d) => join(q.local, d, s.id + ".jsonl")).find((f) => existsSync(f)) || "" }));
process.stdout.write(JSON.stringify(known.filter((s) => s.file || far++ < q.most).map((s) => (s.file ? s : { ...s, rows: db.prepare(q.rows).all(s.id) }))));
`;
/** What was read in the last minute, by the name asked for: one reply names a session on many lines, and a worker of the daemon judges call after call. A read that failed stands as none as long. */
export const KNOWN: Record<string, { at: number; found: KnownSession[] }> = {};

/** The sessions of these titles or ids that Global Memory knows of the last 60 days, the newest first, 24 of other machines at most. No memory, a node without node:sqlite (before 22.5), a
 *  read that fails: none, and their words are asked for as before. */
export function knownSessions(names: string[]): KnownSession[] {
  const now = Date.now(), db = memoryFile(), keyOf = (n: string): string => db + "\n" + n;
  for (const k of Object.keys(KNOWN)) if (now - KNOWN[k].at > 60e3) delete KNOWN[k];
  const all = [...new Set(names)], ask = db ? all.filter((n) => !KNOWN[keyOf(n)]) : [];
  if (ask.length) {
    const local = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "projects"), since = new Date(now - 60 * 864e5).toISOString();
    const input = JSON.stringify({ db, local, names: ask, since, sessions: FAR_SESSIONS, rows: FAR_ROWS, most: 24 });
    let read: Row[] = [];
    try { read = JSON.parse(cp.spawnSync(process.execPath, ["--experimental-sqlite", "--no-warnings", "-e", FAR_READ], { input, encoding: "utf8", windowsHide: true, timeout: 5000, maxBuffer: 1 << 28 }).stdout); } catch { /* none */ }
    const found = read.map((s) => ({ id: s.id, title: s.title, at: s.at, file: s.file, text: s.file ? "" : farText(s.rows) }));
    for (const n of ask) KNOWN[keyOf(n)] = { at: now, found: found.filter((s) => s.title === n || s.id === n) };
  }
  return [...new Set(all.flatMap((n) => (KNOWN[keyOf(n)] || { found: [] }).found))];
}
/** Those of them no transcript of this machine holds. */
export const farSessions = (names: string[]): KnownSession[] => knownSessions(names).filter((s) => !s.file);

/** All of the above as plain script, for the generated guards: they bring fs, path, os and cp. */
export const farWordSource = (): string => scriptOf({ HOST_TEXT, NOT_TYPED, FAR_SESSIONS, FAR_ROWS, FAR_READ, KNOWN }, { putIn, farSessions }, [memoryFile, farText, knownSessions]);
