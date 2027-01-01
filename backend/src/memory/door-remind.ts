// DOOR REMINDERS: which laws a message of the person brings up, said at every message that opens their doors. Measured 19/12 on 350 sessions, 132 real
// misses: a law shown once a session caught 8% of them, one shown every time its door opens caught what a door can catch - a miss comes turns after the
// law was shown, so the moment matters.
//
// A reminder names a law exactly, or it is not made (the person, 01/01). A second layer matched the same keywords against what the agent wrote before a
// call and against the call. Measured on four days: the person's messages brought 0.6 reminder lines a stretch between two compactions, that layer 32 to
// 59, two thirds of them on calls that only looked; the word "block" in a sentence named the law on writing hooks. On the misses of 19/12 it told a miss
// from a quiet turn for two laws out of all. It is gone: what a call DOES is judged by the guard, which asks for the law of that very work - the part of
// the harness it changes, the law's own action door (`prompt.act`), the gate that blocks it (read-first-laws-src.ts, act-door-src.ts).
//
// A law not read whole since the context was last compacted gets one line and goes on the session's list (read-first-named.ts): the read-first latch
// holds the next call that changes something until it is read (Rule_Gate_59 Do 6). The note alone was passed over: 01/01 a session saw it more than ten
// times in forty minutes and wrote a constitution article all the same. A law read already is named, no more. Fail-open everywhere (HP article 9).
import { readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import { harnessPathsAt } from "../core/config.js";
import { toLocalPath } from "../util/hostpath.js";
import { nameLaws, VITAL, VITAL_MARK } from "../docs/read-first-named.js";
import type { PromptGate } from "../docs/store.js";

/** The header file of the law behind a door, "" for a skill. */
const lawFile = (g: PromptGate): string => (g.part && g.dir ? join(g.dir, `${g.part}.md`) : "");
/** A law by its name and file: from the repo's root, in full when the two do not meet (a repo reached through a junction). */
const lawName = (g: PromptGate, root = ""): string => {
  const file = lawFile(g), rel = root ? relative(root, file) : "";
  return `${g.part} (${(!rel || rel.startsWith("..") || isAbsolute(rel) ? file : rel).replace(/\\/g, "/")})`;
};

/** May a message name this law? By the verdict of a trained model always; by a bare keyword only a law no gate holds: a gate names its law itself, at the
 *  very call it is for (01/01: the word "token" in a message had named the law on what enters git). */
export const namesExactly = (part: string, judged: Map<string, boolean>): boolean => judged.has(part) || !/^(?:Rule|Cons)_Gate_/.test(part);

/** What is said of the laws a message opens: a line for each one not read, which the guard then waits for, and the bare names of those read already. */
export function lawLines(laws: PromptGate[], sid: string, root = ""): string {
  const held = laws.filter((g) => lawFile(g) && readHere(sid, lawFile(g))), due = laws.filter((g) => lawFile(g) && !held.includes(g));
  nameLaws(sid, due.map(lawFile));
  return [
    ...(due.length ? [`[zemory] ${VITAL}`, ...due.map((g) => `- ${lawName(g, root)}: this message speaks of it; a call that changes something waits until it is read.`)] : []),
    ...(held.length ? [`[zemory] Read already, hold to: ${held.map((g) => g.part).join(" · ")}`] : []),
  ].join("\n");
}

/** Has this session read the file whole since its context was last compacted? The guard keeps the list (docs/act-door-src.ts › lawStateFile). */
function readHere(sid: string, file: string): boolean {
  if (!/^[\w-]+$/.test(sid)) return false;
  try {
    const read: string[] = JSON.parse(readFileSync(join(tmpdir(), "zemory-law-read", `${sid}.json`), "utf8")).read ?? [];
    return read.some((r) => resolve(r).toLowerCase() === resolve(file).toLowerCase());
  } catch {
    return false; // nothing read yet, or no guard in this repo
  }
}

/** The laws only a keyword reminder holds, one line each by its title: a word nobody says opens no door, so a session hears as it starts
 *  that they are there. "" where there is none. */
export function keysLines(cwd: string): string {
  const out: string[] = [];
  try {
    const base = join(harnessPathsAt(toLocalPath(cwd)).agent, "01_LAW", "_Rule");
    for (const group of readdirSync(base)) for (const name of /^Rule_/.test(group) ? [] : readdirSync(join(base, group))) {
      if (!name.startsWith("Rule_Keys_")) continue;
      const head = readFileSync(join(base, group, name, `${name}.md`), "utf8").slice(0, 2000), title = /^# (.+)$/m.exec(head);
      if (title && !/^retired: true\s*$/m.test(head)) out.push(`- ${title[1].trim()}`);
    }
  } catch { /* no folder harness here */ }
  return out.length ? `[zemory] Laws only a keyword reminder holds (under 01_LAW/_Rule), each ${VITAL_MARK}. Read one before the work it speaks of:\n${out.sort().join("\n")}` : "";
}

/** What a session hears as it starts, those lines last, while the whole stays inside what the host hands on from one hook (10,000
 *  characters; past it only the first 2,000 arrive). */
export function withKeys(said: string, cwd: string): string {
  const keys = cwd ? keysLines(cwd) : "";
  return keys && said.length + keys.length < 9_800 ? [said, keys].filter(Boolean).join("\n") : said;
}

/** The agent's own words only: code blocks, `code`, "quotes", “quotes” and > lines are what it cites, not what it says
 *  (20/12: layer C fired on a reply quoting its own test sentence). */
export const unquoted = (s: string): string =>
  s.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ").replace(/"[^"\n]*"/g, " ").replace(/“[^”\n]*”/g, " ")
    .split("\n").filter((l) => !/^\s*>/.test(l)).join("\n");

/**
 * Layer C, the end of the turn: the law doors on the final reply, for the laws whose door there tells a miss from a quiet turn
 * (measured 20/12 on the same 132 misses: 100 fires on 6% of quiet replies and 37% of its misses, 07 on 2.5% and 20%; every
 * door on every reply fired on 95% of quiet turns, 11 alone on 63% with no lift). A+B+C caught 64% against 58%, one extra step
 * on 7% of quiet turns. The Stop hook blocks once with this text; the second stop of the turn passes (`stop_hook_active`).
 * OFF since 21/12: 07 fired on replies that only listed what waits on the person, one step a turn for nothing. */
export const END_DOORS = new Set<string>(); // was ["Rule_100", "Rule_07"]; a caller passes its own set to turn it on
export function endDoorReminder(
  reply: string, gates: PromptGate[], verdict: (text: string, gates: PromptGate[]) => Map<string, boolean>,
  matches: (re: string, s: string) => boolean, root = "", ends: Set<string> = END_DOORS,
): string | null {
  const mine = gates.filter((g) => g.part && ends.has(g.part.replace(/^Rule_(?:Gate|Keys|Core)_(\d+)_.*$/, "Rule_$1")));
  reply = unquoted(reply);
  if (!reply.trim() || !mine.length) return null;
  const said = verdict(reply, mine);
  const hit = mine.filter((g) => (said.has(g.part!) ? said.get(g.part!)! : matches(g.re, reply)));
  if (!hit.length) return null;
  return "REMINDER (end of turn): this reply may break " + hit.map((g) => lawName(g, root)).join(" · ") +
    ". Reread the law; if the reply breaks it, fix it now (do the work, or write the reply again); if it does not, end the turn as it is - this reminder shows once per turn.";
}
