// plan/45 §6f - a letter that names work for a repo with no open session opens that repo's session by itself, and is then typed into it (mail-type.ts);
// before this it lay there until somebody opened the repo. The daemon looks every 30 s (ui.ts). How a session opens is settled in modules/chat/launch.ts, the one way in: never a
// second one of a repo, one not closed is gone back to, one opened session at work at a time, 1 GB of memory free. A letter opens a session once; an
// answer, news and a letter of the app itself open none.
import { readFileSync } from "node:fs";
import { freemem } from "node:os";
import { join } from "node:path";
import { OPENED, typedBy } from "../docs/person-word.js";
import { daemonLog } from "../logging/daemon-log.js";
import { currentMemoryDir } from "../memory/db.js";
import { inboxLetter, repoKey, unreadFor, type InboxRow, type MailEnvelope } from "../memory/mail.js";
import { folderName, listPeers, namesWork } from "../memory/send-guard.js";
import { transcriptOf } from "../memory/session-facts.js";
import { titleNamesRepo } from "../memory/title-repo.js";
import { ROOM, launch, machine, plan, repoOf, type World } from "../modules/chat/launch.js";
import { launchedName, launchedRepo } from "../platform/claude-probe.js";
import { toast } from "../platform/toast.js";
import { writeFileAtomic } from "../util/fs-atomic.js";
import { runInWorker } from "./fnworker.js";
import { QUIET_MS } from "./keeper-ask.js";
import { restRecords, type RestRecord } from "./rest.js";

/** Older than this, a letter is history: a session that opened for it would surprise the person. */
const STALE_MS = 7 * 24 * 60 * 60_000;
/** A letter that could not have its session is tried again after this long. */
const RETRY_MS = 3 * 60_000;
/** Waiting this long, the person is told once. */
const SLOW_MS = 10 * 60_000;

/** What came of an unread letter: when a session opened for it and which, whether the person was told that it waits. */
export type Opens = Record<string, { at?: number; name?: string; told?: boolean }>;
export interface Answer { id: string; name?: string; why?: string }

/** The letters that still want a session, oldest first, one for each repo. */
export function due(rows: InboxRow[], done: Opens, now: number): InboxRow[] {
  const taken = new Set(["user"]);
  return rows.filter(({ env, receivedAt }) => {
    const repo = repoKey(env.to.repo);
    if (taken.has(repo) || !env.from.session || done[env.id]?.at || now - Date.parse(receivedAt) > STALE_MS || !namesWork(env.body)) return false;
    return Boolean(taken.add(repo));
  });
}

/** The first message of the session. No person typed it, and its first words say so to whatever reads the transcript (OPENED). The letter is typed in as
 *  the next line (mail-type.ts). */
export function firstWords(l: MailEnvelope, folder: string): { say: string; sayToClose: string } {
  const head = `Need ${folder}: the work ${l.from.repo} asks for in its letter. No session was open here, so zemory opened this one for it. No person wrote this line. ` +
    `The letter comes in as the next line, and zemory msg read ${l.id} prints it too. `;
  return {
    say: `${head}Do the whole of what it asks, and answer it with zemory msg send --reply ${l.id}. A fact or a decision that is missing is asked of the sender by letter, ` +
      "not in this window. Once the work is done and answered, run harness-session-close, then zemory rest --ready, which closes this session.",
    sayToClose: `${head}This session is full, so it only hands the work on. Write what the letter asks into 04_TODO.md as the first open item, with the id of the letter and the repo to answer, ` +
      "run harness-session-close in full, then zemory next with that item.",
  };
}

/** Has the person typed into this session since its process started? */
function typedSince(session: string, start: string): boolean {
  const file = transcriptOf(session);
  return !!file && readFileSync(file, "utf8").split("\n").some((l) => {
    if (!/"type":"user"|"queued_command"/.test(l) || l.includes('"type":"tool_result"')) return false;
    try {
      const o = JSON.parse(l), typed = typedBy(o);
      return !!typed && !OPENED.test(typed) && Date.parse(o.timestamp) > Date.parse(start);
    } catch { return false; }
  });
}

/** The machine as a letter for `root` sees it. An opened session at rest, or one the person went on in, does not hold the next one back: the first may
 *  itself wait for the repo that is to open, the second stays open for as long as the person likes. */
export function aside(w: World, root: string, records: RestRecord[] = restRecords(), typed = typedSince, now = Date.now()): World {
  const yields = (pid: number, cmd: string, start: string): boolean => {
    const repo = launchedRepo(launchedName(cmd)), r = records.find((x) => x.pid === pid);
    return !!repo && !!r && !titleNamesRepo(repo, folderName(root)) && ((r.status === "idle" && now - r.statusAt >= QUIET_MS) || typed(r.sessionId, start));
  };
  return { ...w, probe: () => { const pr = w.probe(); return pr && { ...pr, procs: pr.procs.filter((p) => !yields(p.pid, p.cmd, p.start)) }; } };
}

/** Opens a session for the first of these letters whose repo has none open; null = each of those repos has one, which is woken by its letter. Runs in a
 *  process of its own: the running processes are listed by PowerShell, and transcripts of up to 200 MB are read whole. */
export async function openFirst(ids: string[]): Promise<Answer | null> {
  const open = new Set(listPeers().map((p) => repoKey(p.repo)));
  const l = ids.map((id) => inboxLetter(id)).find((r) => r && !r.readAt && !open.has(repoKey(r.env.to.repo)))?.env;
  if (!l) return null;
  try {
    const m = machine(), root = repoOf(l.to.repo, m.roots()), w = aside(m, root), p = plan({ to: root, ...firstWords(l, folderName(root)) }, w);
    await launch(p, w);
    return { id: l.id, name: p.name };
  } catch (e) {
    return { id: l.id, why: e instanceof Error ? e.message : String(e) };
  }
}

const stateFile = (): string => join(currentMemoryDir(), "mail", "open.json");
function readOpens(): Opens {
  try { return JSON.parse(readFileSync(stateFile(), "utf8")) as Opens; } catch { return {}; }
}
/** Why a letter waits, in the person's words. */
function reason(why: string): string {
  const other = /still alive: (\S+)/.exec(why);
  if (other) return `phiên ${other[1]} được mở trước đang làm việc, xong mới tới lượt`;
  return /of memory free/.test(why) ? `máy còn ${Math.round(freemem() / 1048576)} MB bộ nhớ trống, một phiên cần 1024` : why;
}

const tried = new Map<string, number>();
let busy = false, logged = "";

/** The look of the daemon: at most one session opens in it. */
export async function mailOpenTick(now = Date.now()): Promise<void> {
  if (busy || process.platform !== "win32") return;
  const rows = unreadFor(""), done = readOpens(), last = (r: InboxRow): number => tried.get(r.env.id) ?? 0;
  const keep = (): void => writeFileAtomic(stateFile(), JSON.stringify(Object.fromEntries(rows.flatMap((r) => (done[r.env.id] ? [[r.env.id, done[r.env.id]]] : [])))));
  for (const { env } of rows) {
    const d = done[env.id];
    if (!d?.at || d.told || now - d.at < SLOW_MS) continue;
    d.told = true;
    keep();
    toast(`Zemory: phiên ${d.name} chưa đọc thư`, `Phiên đã tự mở để làm việc ${env.from.repo} giao, nhưng 10 phút rồi chưa đọc thư. Có thể nó đang dừng ở câu hỏi lúc nạp phiên cũ.`);
  }
  const wait = due(rows, done, now).filter((r) => now - last(r) >= RETRY_MS).sort((a, b) => last(a) - last(b));
  if (!wait.length) return;
  busy = true;
  try {
    const short = freemem() < ROOM ? { id: wait[0].env.id, why: `${Math.round(freemem() / 1048576)} MB of memory free, a session needs 1024` } : null;
    const r = short ? { ok: true as const, value: short } : await runInWorker<Answer | null>("jobs/mail-open.js", "openFirst", [wait.map((x) => x.env.id)], 180_000, { isolate: "process", heapMb: 2048 });
    const a: Answer | null = r.ok ? r.value : { id: wait[0].env.id, why: r.error };
    for (const x of a ? wait.filter((y) => y.env.id === a.id) : wait) tried.set(x.env.id, now);
    const row = wait.find((x) => x.env.id === a?.id);
    if (!a || !row) return;
    const { env, receivedAt } = row, line = `[mail-open] letter ${env.id} of ${env.from.repo} for ${env.to.repo}: ${a.name ? `opened ${a.name}` : `waits - ${a.why?.replace(/\s+/g, " ").slice(0, 300)}`}`;
    if (line !== logged) daemonLog((logged = line));
    if (a.name) for (const x of rows) { if (repoKey(x.env.to.repo) === repoKey(env.to.repo)) done[x.env.id] = { at: now, name: a.name, told: x !== row }; }
    else if (now - Date.parse(receivedAt) > SLOW_MS && !done[env.id]?.told) {
      done[env.id] = { told: true };
      toast(`Zemory: thư giao việc cho ${env.to.repo} đang chờ`, `${env.from.repo} giao việc mà chưa mở được phiên: ${reason(a.why ?? "")}. Mở được là nó tự làm.`);
    }
    keep();
  } finally {
    busy = false;
  }
}
