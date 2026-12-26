/**
 * plan/46 §3 ⑥ — what the letter to the maker of a change says about a verdict: each no with its reason, the very line of the change it stands
 * on and the part that line is in, and what to do when the person's words for it may stand in another session. In English: an agent reads it.
 */
import { flatOf } from "../../docs/relayed-word.js";
import type { Change } from "./dossier.js";
import type { Verdict } from "./reviewer.js";

const ASKED = { asked: "What the person asked for", within: "Nothing beyond their words", safe: "Opens no hole, stops nothing that has to pass" } as const;

/** The part whose diff holds these words of the change, as the reviewer quoted them. */
export function partWith(quote: string, changes: Change[]): string {
  const bare = (t: string): string => flatOf(t.replace(/^[+-]/gm, " ")), q = bare(quote);
  return q.length < 8 ? "" : changes.find((c) => bare(c.diff).includes(q))?.part ?? "";
}

/** The three answers as the maker reads them. */
export function answers(v: Verdict | undefined, changes: Change[] = []): string {
  if (!v) return "";
  const line = (k: "asked" | "within" | "safe"): string => {
    const a = v[k], at = k === "asked" ? "" : partWith(a.quote, changes);
    if (a.answer === "yes") return `- ${ASKED[k]}: yes`;
    return `- ${ASKED[k]}: NO - ${a.why}${a.quote ? `\n  ${k === "asked" ? "their nearest words" : `the line${at ? ` in ${at}` : ""}`}: "${a.quote}"` : ""}`;
  };
  return (["asked", "within", "safe"] as const).map(line).join("\n");
}

/** The reviewer found no words of the person for a line, or for the whole change. */
export const beyond = (v: Verdict | undefined): boolean => !!v && (v.asked.answer === "no" || v.within.answer === "no");
/** What the maker does then: their words may stand in a session the dossier did not show. */
export const ELSEWHERE = "Did the person decide this in another session? Search their words there first (`zemory memory search \"<the subject>\" --all`). They did => hand the same work in again and quote each, with the name of its session: `--words \"<session title>: <their words>\"`. No such words => take out what they did not decide, or put it before them.";
