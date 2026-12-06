// Rule_Gate_83 step 7 (v18, the requester 06/12): who makes an HS change another session asks the zemory session for, in order:
// 1. a law that serves the asking repo's own kind of work - that repo makes it itself;
// 2. a shared, high-level law - the zemory session;
// 3. zemory busy - a session with no work running;
// 4. none free - the asking session schedules it and makes it itself.
// Every hand-over still needs the requester's words giving the work to the receiving session by name (Rule_Gate_61 Do 6).
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { STORE_DIR } from "../docs/store.js";

const PART = /\b(?:(?:Rule|Cons)_(?:Gate|Keys|Core)_\d+_[A-Za-z]+|Skill_[A-Z][A-Za-z]+(?:_[A-Z][A-Za-z]+)*)/g;

/** "own" for a part that serves one kind of repo (a 05_Domain law, a skill that is not Skill_Harness_*), else "shared". */
export function partHome(part: string, store = STORE_DIR): "own" | "shared" {
  if (/^Skill_/.test(part)) return /^Skill_Harness_/.test(part) ? "shared" : "own";
  if (/^Rule_/.test(part)) return existsSync(join(store, "01_LAW", "_Rule", "05_Domain", part)) ? "own" : "shared";
  return "shared";
}

/** The parts a message names, each with its home. */
export function partsNamed(text: string, store = STORE_DIR): { part: string; home: "own" | "shared" }[] {
  const seen = new Set<string>();
  for (const m of text.matchAll(PART)) seen.add(m[0]);
  return [...seen].map((part) => ({ part, home: partHome(part, store) }));
}

/** The note the zemory session reads when a peer asks it for HS work (capture-hook, UserPromptSubmit). */
export function hsWorkNote(text: string, kind: "change" | "sync", store = STORE_DIR): string {
  const own = partsNamed(text, store).filter((p) => p.home === "own").map((p) => p.part);
  const head = `[zemory] Rule_Gate_83_HarnessFromStore step 7: this peer message asks the zemory session to ${kind === "change" ? "change a part of HS" : "run a sync"} for its repo. `;
  if (kind === "sync") return head + "Each repo syncs itself (step 9): hand it back.";
  if (own.length)
    return head + `${own.join(", ")} serve${own.length === 1 ? "s" : ""} its own kind of repo, not every repo: HAND IT BACK - the asking session makes it ` +
      "itself on HS (step 3a). The zemory session takes it only when the requester's words give it to zemory by name (Rule_Gate_61 Do 6).";
  return head + "A shared, high-level part is the zemory session's work, taken only on the requester's words giving it to zemory by name " +
    "(Rule_Gate_61 Do 6); without them, hand it back. Zemory busy => hand it back: a session with no work running takes it, on the " +
    "same word; none free => the asking session schedules it and makes it itself.";
}

/** Readable list of the 05_Domain laws, for the rule text and tests. */
export function domainLaws(store = STORE_DIR): string[] {
  try { return readdirSync(join(store, "01_LAW", "_Rule", "05_Domain")).filter((n) => n.startsWith("Rule_")); } catch { return []; }
}
