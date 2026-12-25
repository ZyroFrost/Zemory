// What the person writes on the Chat page of this app or on their paired phone reaches a session as a letter, and it is their own word there, the same as
// typed in it (25/12: "phải fix lại chứ" - their words from that page were read as another agent's, so approvals given there were asked for again).
// The mailbox leaves a receipt for each such letter (memory/mail.ts), and only the page and a paired phone get through to it (auth/person-door.ts).
// The readers of the person's word (person-word.ts, held-word.ts, the generated guards) go by the receipt, never by the printed letter: anybody can print one.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** A letter of the person: when they wrote it, the session (or only the repo) it is for, and their words. */
export interface PersonLetter { id: string; at: string; to: { repo: string; session?: string }; body: string }

/** Receipts live beside the mailbox in this machine's own folder (memory/db.ts currentMemoryDir, read here without the database: the guards run alone). */
export function lettersDir(): string {
  const db = (process.env.GLOBAL_MEMORY_DB || "").trim(), home = path.join(os.homedir(), ".zemory");
  let dir = db ? path.dirname(db) : home;
  try {
    const at = db ? "" : JSON.parse(fs.readFileSync(path.join(home, "location.json"), "utf8")).dataDir;
    if (typeof at === "string" && at.trim()) dir = at.trim();
  } catch { /* no pointer: the home folder */ }
  return path.join(dir, "mail", "person");
}

/** The receipt of a letter, or null: an agent's letter has none. */
export function letterBy(id: string): PersonLetter | null {
  try {
    const l = JSON.parse(fs.readFileSync(path.join(lettersDir(), id + ".json"), "utf8"));
    return l && l.id === id && typeof l.body === "string" && typeof l.at === "string" && l.to ? { ...l, body: l.body.normalize("NFC") } : null;
  } catch { return null; }
}

/** The letters of the person a transcript shows, whatever session each was written to. */
export function shownLetters(text: string): PersonLetter[] {
  if (!text.includes("── mail ")) return [];
  const ids = new Set([...text.matchAll(/── mail ([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/g)].map((m) => m[1]));
  return [...ids].map(letterBy).filter((l): l is PersonLetter => l !== null);
}

/** The letters of the person that count as typed in the session of this transcript, oldest first: shown there and written to that very session, or to its repo
 *  when they named no session. One written to another session is that one's: an "ok" said there answers nothing here (relayed-word.ts judges it where it was
 *  written). `left` = also what they wrote to this session and it never showed: it had closed, and the next one of the repo took the letter. */
export function lettersOf(text: string, file: string, left = false): PersonLetter[] {
  const sid = path.basename(file, ".jsonl"), folder = path.basename(path.dirname(file)).toLowerCase(), out = new Map<string, PersonLetter>();
  for (const l of shownLetters(text)) {
    const repo = String(l.to.repo).toLowerCase().replace(/[^a-z0-9]/g, "-");
    if (l.to.session ? l.to.session === sid : folder === repo || folder.endsWith("-" + repo)) out.set(l.id, l);
  }
  if (left) for (const n of fs.existsSync(lettersDir()) ? fs.readdirSync(lettersDir()) : []) {
    const l = n.endsWith(".json") ? letterBy(n.slice(0, -5)) : null;
    if (l && l.to.session === sid) out.set(l.id, l);
  }
  return [...out.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

const KEPT_MS = 90 * 864e5;
/** Leave the receipt of a letter the person wrote. `sentAt` counts as the time of writing, never later than now: a line typed on a phone with no network, before
 *  a question was asked, does not answer that question when it arrives after it. */
export function keepLetter(l: { id: string; sentAt: string; to: { repo: string; session?: string }; body: string }, now = Date.now()): void {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(l.id)) return;
  const dir = lettersDir(), file = path.join(dir, l.id + ".json"), at = new Date(Math.min(Date.parse(l.sentAt) || now, now)).toISOString();
  fs.mkdirSync(dir, { recursive: true });
  const kept: PersonLetter = { id: l.id, at, to: { repo: l.to.repo, ...(l.to.session ? { session: l.to.session } : {}) }, body: l.body };
  fs.writeFileSync(file + ".tmp", JSON.stringify(kept));
  fs.renameSync(file + ".tmp", file);
  for (const n of fs.readdirSync(dir)) {
    try { if (now - fs.statSync(path.join(dir, n)).mtimeMs > KEPT_MS) fs.rmSync(path.join(dir, n)); } catch { /* another process took it */ }
  }
}
