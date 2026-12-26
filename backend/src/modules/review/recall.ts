/**
 * plan/46 §5 — the person's words about a part that changes, from every session Global Memory holds. The machine looks them up by itself, so a
 * decision they took in another session reaches the reviewer also when the hand-in did not quote it (27/12: a change went back as "nothing the
 * person said here decides it" while they had decided it a month before, in another session). Global Memory only says which sessions spoke
 * of the part; the words are read from the transcript of each, by the same reader as the rest of the dossier, so nothing but what the person
 * typed gets in.
 */
import { statSync } from "node:fs";
import { OFFERS, transcriptOf, type HsPart, type Talk } from "../../docs/person-word.js";
import { wholeTalk } from "../../docs/relayed-word.js";
import { search } from "../../memory/search.js";
import { namesOf } from "./dossier.js";

/** The parts asked about, the sessions read for each, the transcripts read in all, and how old one may be: as old as a quoted session may be. */
const PARTS = 12, SESSIONS = 6, FILES = 16, AGE_MS = 60 * 864e5;
/** The lines one review takes from memory at most; the dossier shows the newest that speak of the part. */
const LINES = 24;

/** How a person names a part when they type: "luật 82", a skill by the name its host gives it; and its full name, as an agent writes it. */
export function spokenNames(part: string): string[] {
  const n = /^(Rule|Cons)_[A-Za-z]+_0*(\d+)_/.exec(part), skill = /^Skill_(\w+)$/.exec(part);
  if (n) return [...(n[1] === "Rule" ? [`luật ${n[2]}`, `rule ${n[2]}`] : [`điều ${n[2]}`]), part];
  return skill ? [skill[1].replace(/([a-z0-9])([A-Z])|_/g, (_x, a, b) => (a ? `${a}-${b}` : "-")).toLowerCase(), part] : [part];
}

/** The sessions Global Memory holds that speak of this, the best match first. No memory, or one that does not answer: none. */
export function sessionsInMemory(query: string): string[] {
  try { return [...new Set(search(query, { all: true, limit: 40 }).map((h) => h.sessionId).filter(Boolean))]; } catch { return []; }
}

/** What the person typed, in sessions other than `skip`, that speaks of one of these parts or answers a text that put it before them; oldest
 *  session first, as it was typed. `find` is swapped by tests. */
export function wordsInMemory(parts: HsPart[], skip: string[], find = sessionsInMemory): Talk[] {
  const about = namesOf(parts), since = Date.now() - AGE_MS, files = new Map<string, number>();
  for (const p of parts.filter((x) => x.name !== "HS").slice(0, PARTS)) {
    let n = 0;
    for (const id of new Set(spokenNames(p.name).flatMap(find))) {
      if (n >= SESSIONS || files.size >= FILES) break;
      const f = skip.includes(id) ? "" : transcriptOf(id);
      if (!f) continue;
      n++;
      try { const at = statSync(f).mtimeMs; if (at >= since) files.set(f, at); } catch { /* gone since */ }
    }
  }
  const spoke = (t: Talk): boolean => about(t.typed) || (t.typed.length < 300 && (t.since ?? t.said).some((s) => about(s) && OFFERS.test(s)));
  return [...files].sort((a, b) => a[1] - b[1]).flatMap(([f]) => { try { return wholeTalk(f).filter(spoke); } catch { return []; } }).slice(-LINES);
}
