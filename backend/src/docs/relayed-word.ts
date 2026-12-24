// Rule_Gate_79_HarnessEdit Do 1 with Rule_Gate_61_HookSafetyNet Do 6: the person's words typed in another session count here when a
// letter or a message quotes them verbatim with the name of that session, and that session's own transcript - the source Global
// Memory is built from - holds them as a line the person typed. A paraphrase, a quote no transcript holds, or the agent's own words
// count for nothing (24/12: the person approved table A-F of AppServer's letter 69152e56). guard.cjs and precommit-guard.cjs hold
// these functions after person-word.ts (relayedWordSource).
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { LOG_LINE, decidedPart, partOf, scriptOf, talkOf, wordsOf, type HsPart, type Row, type Talk } from "./person-word.js";

/** A session title as zemory gives it: <Repo>_<Brand>_<d-m-yyyy>, with the day's counter. */
export const SESSION_NAME = /(?<![\w-])[A-Za-z][\w-]*_(?:Claude|Codex)_\d{1,2}-\d{1,2}-\d{4}(?:_\d+)?(?![\w-])/g;
export const flatOf = (t: string): string => t.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** The texts of letters and messages from other sessions that reached this transcript (never the agent's own words). */
export function relaysOf(file: string): string[] {
  const out: string[] = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (LOG_LINE.test(line) || line.includes('"type":"assistant"') || !(line.includes("── mail ") || line.includes("cross-session-message"))) continue;
    let o: Row;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    const c = o.type === "attachment" ? o.attachment && (o.attachment.prompt || o.attachment.content) : o.message && o.message.content;
    const parts = Array.isArray(c) ? c.map((x) => (x && x.type === "tool_result" ? wordsOf(x.content) : x && x.type === "text" ? x.text || "" : "")) : [typeof c === "string" ? c : ""];
    for (const t of parts) if (/── mail |<cross-session-message/.test(t)) out.push(t.normalize("NFC"));
  }
  return out;
}

/** The quotes of a text: «…», “…”, "…", eight characters or more. */
export function quotesOf(text: string): string[] {
  return [...text.matchAll(/«([^»\n]{8,})»|“([^”\n]{8,})”|"([^"\n]{8,})"/g)].map((m) => (m[1] || m[2] || m[3]).trim());
}

/** Did the person type these words in the session of this title? Its transcript is found by the title it carries. */
export function typedIn(title: string, quote: string): boolean {
  const base = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "projects"), mark = '"customTitle":"' + title + '"', want = flatOf(quote);
  if (!fs.existsSync(base) || want.length < 8) return false;
  const since = Date.now() - 60 * 864e5;
  for (const d of fs.readdirSync(base)) {
    let names: string[] = [];
    try { names = fs.readdirSync(path.join(base, d)).filter((n) => n.endsWith(".jsonl")); } catch { continue; }
    for (const n of names) {
      const f = path.join(base, d, n);
      try {
        const st = fs.statSync(f);
        if (st.mtimeMs < since) continue;
        const fd = fs.openSync(f, "r"), len = Math.min(st.size, 1 << 19), head = Buffer.alloc(len), tail = Buffer.alloc(len);
        fs.readSync(fd, head, 0, len, 0); fs.readSync(fd, tail, 0, len, st.size - len); fs.closeSync(fd);
        if (!head.toString("utf8").includes(mark) && !tail.toString("utf8").includes(mark)) continue;
        if (talkOf(f).some((t) => flatOf(t.typed).includes(want))) return true;
      } catch { continue; }
    }
  }
  return false;
}

/** The person's words relayed into this transcript that their own session holds, each with the relay it came in. */
export function relayedTalk(file: string): Talk[] {
  const out: Talk[] = [];
  for (const r of relaysOf(file)) {
    const titles = [...new Set(r.match(SESSION_NAME) || [])];
    for (const q of quotesOf(r)) if (titles.some((t) => typedIn(t, q))) out.push({ said: [r], since: [r], typed: q });
  }
  return out;
}

/** The parts of HS among these paths that the person has not decided, here or in words of theirs relayed verbatim. */
export function undecided(paths: string[], transcript: string): string[] {
  const parts = new Map<string, HsPart>();
  for (const p of paths) { const at = partOf(p); if (at) parts.set(at.name, at); }
  if (!parts.size) return [];
  let left = [...parts.values()].filter((p) => !decidedPart(p, talkOf(transcript)));
  if (left.length) { const relayed = relayedTalk(transcript); if (relayed.length) left = left.filter((p) => !decidedPart(p, relayed)); }
  return left.map((p) => p.name);
}

/** All of the above as plain script, after the source of person-word.ts. */
export const relayedWordSource = (): string => scriptOf({ SESSION_NAME }, { flatOf }, [relaysOf, quotesOf, typedIn, relayedTalk, undecided]);
