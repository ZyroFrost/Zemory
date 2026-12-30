// plan/45 §6g - what one agent writes to another is typed into the other's session as soon as it lands, the way a line of the Chat page is: a session at
// rest starts on it, one at work is handed it at its next step. No letter lies in a box for somebody to fetch; what its reader cannot do at once goes into
// that repo's 04_TODO.md. A letter waits only where nobody could type either (a question on the screen, words half written in the terminal's box), and for
// a session that has just opened, whose first line is the person's or the one zemory opened it with. What cannot be typed at all (a chat of VS Code, the
// Chat page switched off) is brought by the hidden waiter (mail-wake.ts late).
import { closeSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { daemonLog } from "../logging/daemon-log.js";
import { typedLetter } from "../memory/mail-text.js";
import { typesLetters } from "../memory/mail-wake.js";
import { inboxLetter, liveWaiters, mailDbPath, markRead, repoKey, unreadFor, type InboxRow, type MailEnvelope } from "../memory/mail.js";
import { listPeers, type PeerSession } from "../memory/send-guard.js";
import { transcriptOf } from "../memory/session-facts.js";
import { askChat } from "../modules/chat/core.js";

/** Older than this, a letter is history. */
const STALE_MS = 7 * 24 * 60 * 60_000;
/** The next try after a refusal: a little later each time, five times this at most. */
const AGAIN_MS = 3_000;
/** The next try when the program that types is not there, and when the repo has no open session (one that opens is seen at once, stamp). */
const NOBODY_MS = 30_000, NO_SESSION_MS = 5 * 60_000;
/** A session nobody has spoken to is left to its first line for this long. */
const OPENING_MS = 120_000;

/** Where Claude Code keeps one file for each open session. */
const sessionFiles = (): string => join(process.env.ZEMORY_CLAUDE_HOME || join(homedir(), ".claude"), "sessions");

/** The open session a letter goes to: the one it names while that is open, else the one its repo goes by; never the one that wrote it. */
export function takerOf(env: MailEnvelope, open: PeerSession[]): PeerSession | undefined {
  const here = open.filter((p) => repoKey(p.repo) === repoKey(env.to.repo) && p.sessionId !== env.from.session);
  return here.find((p) => p.sessionId === env.to.session) ?? here.find((p) => !!env.to.title && p.title === env.to.title) ?? here.find((p) => p.chosen) ?? here[0];
}

/** Has this session had its first line? After a /clear it comes some seconds later, typed by `zemory next`; in one the person opened it is theirs. */
function begun(p: PeerSession, now: number): boolean {
  const file = transcriptOf(p.sessionId), head = Buffer.alloc(256 * 1024);
  if (file) {
    if (statSync(file).size > head.length) return true;
    const fd = openSync(file, "r");
    try {
      const lines = head.toString("utf8", 0, readSync(fd, head, 0, head.length, 0)).split("\n");
      if (lines.some((l) => l.includes('"type":"user"') && !/"isMeta":true|"content":"<(?:command-|local-command)/.test(l))) return true;
    } finally { closeSync(fd); }
  }
  try {
    const own = JSON.parse(readFileSync(join(sessionFiles(), `${p.pid}.json`), "utf8"));
    return now - Number(own.sessionSince ?? own.startedAt) > OPENING_MS;
  } catch { return false; }
}

/** The person's answer to a question a running `zemory ask` waits for: that command hands it over. */
const asked = (env: MailEnvelope): boolean =>
  (repoKey(env.from.repo) === "user" || /^phone-/i.test(env.from.host)) && liveWaiters().some((w) => w.kind === "ask" && w.repo === repoKey(env.to.repo));

/** What the typing needs of the machine; a test gives one of its own. */
export interface Hand {
  rows: () => InboxRow[];
  open: () => PeerSession[];
  begun: (p: PeerSession, now: number) => boolean;
  asked: (env: MailEnvelope) => boolean;
  type: (line: { client: string; session: string; text: string }) => Promise<Record<string, unknown> | null>;
  took: (id: string) => void;
  log: (line: string) => void;
}
const HAND: Hand = {
  rows: () => unreadFor(""), open: () => listPeers(), begun, asked, took: (id) => void markRead([id]), log: daemonLog,
  type: (l) => askChat("/send", { ...l, draft: "", place: "" }, 40_000),
};

const waits = new Map<string, { at: number; tries: number; why: string }>(), going = new Set<string>(); // letter -> when it is tried next · the letters and sessions typed at now

/** One look: every letter that is due is typed into its session, one at a time in each. The letter's own number is the mark of the line, so whatever is
 *  asked twice (after a refusal, an answer that never came, a daemon started again) is typed once. */
export async function typeLetters(h: Hand = HAND, now = Date.now()): Promise<void> {
  const rows = h.rows().filter((r) => repoKey(r.env.to.repo) !== "user" && now - Date.parse(r.receivedAt) < STALE_MS);
  for (const id of waits.keys()) if (!rows.some((r) => r.env.id === id)) waits.delete(id);
  const due = rows.filter((r) => !going.has(r.env.id) && now >= (waits.get(r.env.id)?.at ?? 0));
  const hold = (r: InboxRow, why: string, ms = 0): void => {
    const last = waits.get(r.env.id), tries = (last?.tries ?? 0) + 1;
    waits.set(r.env.id, { at: now + (ms || AGAIN_MS * Math.min(tries, 5)), tries, why });
    if (last?.why !== why) h.log(`[mail-type] ${r.env.id.slice(0, 8)} of ${r.env.from.repo} for ${r.env.to.repo}: not yet, ${why}`);
  };
  const open = due.length ? h.open() : [];
  await Promise.all(due.map(async (r) => {
    const { id } = r.env, p = takerOf(r.env, open), name = p?.title || p?.sessionId || "";
    if (!p) return hold(r, "no session is open", NO_SESSION_MS);
    if (going.has(p.sessionId)) return; // it follows the one that is being typed there
    if (h.asked(r.env)) return hold(r, "a zemory ask waits for it");
    if (!h.begun(p, now)) return hold(r, `${name} has not had its first line`);
    going.add(id).add(p.sessionId);
    try {
      const a = await h.type({ client: id, session: p.sessionId, text: typedLetter(r, p.sessionId) });
      if (a?.ok !== true) return hold(r, `${name} takes no line (${String(a?.why ?? "nobody to type")})`, a ? 0 : NOBODY_MS);
      h.took(id);
      h.log(`[mail-type] ${id.slice(0, 8)} of ${r.env.from.repo}: typed into ${name}, ${((Date.now() - Date.parse(r.receivedAt)) / 1000).toFixed(1)} s after it landed`);
    } finally {
      going.delete(id);
      going.delete(p.sessionId);
    }
  }));
}

/** Did a session take this letter within `ms`? For the one who sent it. */
export async function taken(id: string, ms = 8_000): Promise<boolean> {
  for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 250))) {
    if (inboxLetter(id)?.readAt) return true;
    if (Date.now() >= end) return false;
  }
}

/** What a look depends on, seen from outside in a third of a millisecond: it changes with every letter that lands or is read, and with every session that opens. */
function stamp(): string {
  const of = (f: string): string => { try { const s = statSync(f); return `${s.mtimeMs}/${s.size}`; } catch { return ""; } };
  let open: string[] = [];
  try { open = readdirSync(sessionFiles()).filter((n) => /^\d+\.json$/.test(n)); } catch { /* no session has run here */ }
  return [of(mailDbPath()), of(`${mailDbPath()}-wal`), ...open].join();
}

/** The look of the daemon, every second; the store is opened only when something changed or a try is due. */
export function bootLetters(): void {
  let seen = "";
  setInterval(() => {
    const at = stamp(), now = Date.now();
    if (at === seen && ![...waits.values()].some((w) => now >= w.at)) return;
    seen = at;
    if (typesLetters()) void typeLetters().catch((e) => daemonLog(`[mail-type] ${e instanceof Error ? e.message : String(e)}`));
  }, 1000).unref();
}
