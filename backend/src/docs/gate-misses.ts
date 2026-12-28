// `zemory gates misses` - the doors measured on the misses the person found by hand. Every message of the person in Global
// Memory that points out a miss (COMPLAINT, the same words that open the live "Late door" line) is paired with the agent text
// right before it, and the reply doors that run for real (reply-claims · turn-evidence) are replayed on that text: a door
// that fires had the miss in reach; a miss no door fires on is a case to learn. Read-only on the GM (opened readonly); it
// stores nothing, so a second machine measures its own GM (the GM itself travels by the channel).
// Why: reading the laws again finds what the agent thinks of; the person's own corrections are where the doors failed.
import Database from "better-sqlite3";
import { existsSync } from "node:fs";
import { currentMemoryDb } from "../memory/db.js";
import { COMPLAINT } from "../memory/capture-hook.js";
import { Q } from "../memory/store/queries.js";
import { promptMatches } from "./harness-names.js";
import { replyCommitAsk, replyHandback, replyTempAsk, replyWaits } from "./reply-claims.js";
import { replyDeferral, replyVocab } from "./turn-evidence.js";

export interface Miss {
  at: string;
  project: string;
  said: string;
  before: string;
  doors: string[];
}

/** The reply doors replayed on a text, by law number: each returns its block reason or null, as at the end of a turn. */
export const REPLY_DOORS: Array<[string, (text: string) => string | null]> = [
  ["Rule_4", (t) => replyTempAsk(t)],
  ["Rule_50", (t) => replyCommitAsk(t)],
  ["Rule_95", (t) => replyHandback(t) ?? replyWaits(t)],
  ["Rule_100", (t) => replyDeferral(t, "")],
  ["Rule_27", (t) => replyVocab(t)],
];

/** A message delivered in the user role that the person did not type (a tool result, a hook line, a relay). */
const notTyped = (t: string) =>
  /^(<|\[tool_result|\[SYSTEM NOTIFICATION|Stop hook|\[zemory|Caveat:|This session is being continued|Another Claude session|✉ )/.test(t) || /<cross-session-message\s+from=/.test(t);

/** A letter of another session, first line `Need <repo>:` / `Cần <repo>:` (the send guard's shape); a capital, `_`, `-` or a dot marks a repo name. */
const PEER_LETTER = /^(?:Need|Cần)\s+(?=\S*[A-Z_.-])[\w.-]+:/;

/** Only the words the person typed: pasted blocks go, and a line quoting the agent with an answer after `->` keeps the answer. */
export function typedWords(t: string): string {
  if (PEER_LETTER.test(t)) return "";
  return t
    .replace(/<pasted_content\b[^>]*>[\s\S]*?(?:<\/pasted_content[^>]*>|$)/g, " ")
    .split(/\r?\n/)
    .map((l) => /\s->\s*(\S.*)$/.exec(l)?.[1] ?? l)
    .join("\n");
}

/** The misses of the last `days` days, oldest first; each with the reply doors that fire on the agent text before it. */
export function gateMisses(days: number, dbPath = currentMemoryDb()): Miss[] {
  if (!existsSync(dbPath)) return [];
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    const since = new Date(Date.now() - days * 864e5).toISOString();
    const said = db.prepare(Q.personWordsSince).all(since) as Array<{ id: number; session_id: number; content: string; timestamp: string; project_root: string | null }>;
    const before = db.prepare(Q.agentTextBefore);
    const out: Miss[] = [];
    const seen = new Set<string>();
    for (const r of said) {
      const t = String(r.content || "").trim();
      if (!t || notTyped(t) || !promptMatches(COMPLAINT, typedWords(t))) continue;
      const key = t.slice(0, 120);
      if (seen.has(key)) continue; // the same words reach the GM from two hosts or a resumed session
      seen.add(key);
      const b = String((before.get(r.session_id, r.id) as { content?: string } | undefined)?.content || "");
      const doors = b ? REPLY_DOORS.filter(([, f]) => { try { return Boolean(f(b)); } catch { return false; } }).map(([k]) => k) : [];
      out.push({ at: r.timestamp, project: String(r.project_root || "").split(/[\\/]/).pop() || "", said: t, before: b, doors });
    }
    return out;
  } finally {
    db.close();
  }
}

/** The report: how many misses, how many a reply door had in reach (per door), and the misses no door fires on. */
export function missLines(rows: Miss[], days: number, show = 20): string[] {
  const per = new Map<string, number>();
  for (const r of rows) for (const d of r.doors) per.set(d, (per.get(d) ?? 0) + 1);
  const none = rows.filter((r) => !r.doors.length);
  const flat = (s: string, n: number) => s.replace(/\s+/g, " ").trim().slice(0, n);
  return [
    `zemory gates misses — last ${days} days: ${rows.length} message(s) of the person pointing out a miss`,
    `  a reply door fires on the agent text before it: ${rows.length - none.length}` +
      (per.size ? ` (${[...per].map(([k, n]) => `${k} ${n}`).join(" · ")})` : ""),
    `  no door fires: ${none.length}${none.length && show ? ` — the newest ${Math.min(show, none.length)}:` : ""}`,
    ...(show > 0 ? none.slice(-show).reverse() : []).map((r) => `  ${r.at.slice(5, 16)} ${r.project} | ${flat(r.said, 110)}\n      ← ${flat(r.before.slice(-220), 150)}`),
  ];
}
