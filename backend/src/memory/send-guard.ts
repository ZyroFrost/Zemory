// PreToolUse latch for cross-session messaging (`SendMessage`) — user rulings 2026-10-07:
//   "phải gọi vào session đang hoạt động, ko dc gọi mấy cái session Untitle mặc định nữa"
//   "khi t ko đặt tên mới theo chuẩn tức là session đó là session chưa dc xài, ko dc chat vào đó"
//   ⇒ message the session whose TITLE follows `<Repo>_<Brand>_<d-m-yyyy>` with the NEWEST date for that repo.
//
// 🔴 TWO NAMES PER SESSION (measured 2026-10-07, reported by the data-warehouse session):
//   · the MESSAGING name — what `SendMessage` addresses and `ListAgents` prints (`dept-gro-b2`). Auto-derived from the
//     folder unless the user runs `/rename` (then `nameSource: "user"`).
//   · the TITLE the user gives a session in the session list — a `{"type":"custom-title"}` line in that session's jsonl.
//     Setting it does NOT change the messaging name. 9 of 10 live sessions had a derived messaging name.
// The first build of this latch judged the SHAPE of the messaging name (`<folder>-<2 hex>`), so it blocked exactly the
// sessions the user HAD titled, and an agent could never learn which address carries the right title. Now the latch
// reads both sides and maps title → address.
//
// Sources (all local, read-only):
//   ~/.claude/sessions/<pid>.json        — live sessions: pid · sessionId · cwd · name · nameSource · status
//   ~/.claude/projects/<dir>/<sid>.jsonl — the LAST `custom-title` line is the title. No jsonl = never used ("Untitled").
// jsonl files reach hundreds of MB, so titles are cached per file (size+mtime) and read incrementally from the last offset.
//
// Choice per repo (cwd): only live sessions WITH a dated title count; the newest DATE IN THE TITLE wins (the user's
// words: "ngày mới nhất"), a tie goes to the most recent activity (jsonl mtime).

import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { currentMemoryDir } from "./db.js";
import { writeFileAtomic } from "../util/fs-atomic.js";
import { launchedName, launchedRepo, pipeAddress, probeClaude, type ClaudeProbe } from "../platform/claude-probe.js";

export interface PeerSession {
  pid: number;
  sessionId: string;
  cwd: string;
  repo: string;
  /** messaging name — the address SendMessage takes */
  name: string;
  nameSource: string;
  status: string;
  /** the user's session title, or null when the session never got one (unused / "Untitled") */
  title: string | null;
  /** date parsed from the title (ms), or null */
  titleDate: number | null;
  /** the title follows the session-title rule exactly (`standardTitle`) and its date matches the session's start */
  standard: boolean;
  /** why the title breaks the rule, or null */
  problem: string | null;
  /** local calendar day the session really started (first `timestamp` of its jsonl, as UTC midnight ms), or null; a
   *  session the host moved to a new id (`continued-in`) started on its origin's day */
  startDay: number | null;
  lastActive: number;
  /** the session a message for this repo should go to */
  chosen: boolean;
  /** the first id of the `continued-in` chain this session is on; its own id when never moved */
  origin?: string;
  /** the project folder its transcript was found in (Claude Code's encoded name), or undefined when none was */
  projectDir?: string;
}

const claudeHome = (): string => process.env.ZEMORY_CLAUDE_HOME || join(homedir(), ".claude");
// HP 14: nothing but `~/.zemory/location.json` lives in home — the cache sits in the store's own folder. The first build
// wrote `~/.zemory/cache/` and the rule audit's doctor check caught it the same day.
const cacheFile = (): string => process.env.ZEMORY_PEER_TITLE_CACHE || join(currentMemoryDir(), "cache", "peer-titles.json");

/** `Dept_GRO_Claude_6-10-2026` · `Dept_FIN-6-10-2026` · `AcmeFlow_Claude_FixApp_10-5-2026` → the LAST d-m-yyyy date. */
export function titleDate(title: string | null): number | null {
  if (!title) return null;
  const all = [...title.matchAll(/(\d{1,2})-(\d{1,2})-(\d{4})/g)];
  const m = all[all.length - 1];
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  return Date.UTC(Number(m[3]), mo - 1, d);
}

/**
 * The session-title rule (user ruling 2026-10-07, "tên session cũng nên có luật"):
 * `<Repo>_<Brand>_<d-m-yyyy>`, or `<Repo>_<Brand>_<Topic>_<d-m-yyyy>` — `<Repo>` is the repo folder name with its exact
 * case, `<Brand>` the model BRAND the session runs on (`Claude`, `Codex`, `Gemini` …) — never the model name (`Opus`, `Sonnet`):
 * agents read the old word "Model" as the model name (Opus) (user 13/11: "cái này là Brand luôn mới đúng"),
 * the date has no zero padding (`7-10-2026`). An off-pattern title that still carries a date is accepted by the send
 * guard (it can still pick the newest), but `zemory peers` flags it so the user can fix it.
 */
export function standardTitle(title: string | null, repo: string): boolean {
  if (!title || !repo) return false;
  const esc = repo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // `_<n>` after the date numbers the 2nd/3rd session of a day (user 2026-10-07: allowed — "Cho phép `_<số>` sau ngày").
  const m = new RegExp(`^${esc}_[A-Za-z][A-Za-z0-9.]*_(?:[A-Za-z0-9]+_)*([1-9]\\d?)-([1-9]\\d?)-(\\d{4})(?:_[1-9]\\d*)?$`).exec(title);
  return Boolean(m && Number(m[1]) <= 31 && Number(m[2]) <= 12);
}

/** How far a title date may sit from the session's first timestamp (user 2026-10-07: a session started late one day runs
 * into the next, or is titled one day back — "chênh lệch thường 1-2 ngày là cao nhất"). */
export const MAX_TITLE_DRIFT_MS = 2 * 86_400_000;

/**
 * Why a title breaks the rule, or null. The title date may sit up to TWO days off the start day (`MAX_TITLE_DRIFT_MS`
 * — measured: `_DB_Warehouse_Claude_5-10-2026` whose first line is 6/10); further off is a wrong date — measured:
 * `AcmeFlow_Claude_FixApp_10-5-2026` started 5/10 (day and month swapped), `Dept_FIN_Claude_2-9-2026` started 7/9.
 */
export function titleProblem(title: string | null, repo: string, startDay: number | null): string | null {
  if (!title) return null; // untitled = unused — a different case, reported as such
  if (!standardTitle(title, repo)) return `not ${repo}_<Brand>_<d-m-yyyy>`;
  const t = titleDate(title);
  if (t !== null && startDay !== null && Math.abs(t - startDay) > MAX_TITLE_DRIFT_MS) {
    const d = new Date(startDay);
    return `date ≠ start day (${d.getUTCDate()}-${d.getUTCMonth() + 1}-${d.getUTCFullYear()})`;
  }
  return null;
}

// `agent` = the last `agent-name` line (the messaging name the host restores when the session is resumed); `next` = the
// session id of a `continued-in` line (the host moved this session to a new id, Dashboard 2/12). Both are absent in an
// entry written before they were read (taken once from the file's tail, see `readMeta`).
type TitleCache = Record<
  string,
  {
    size: number;
    mtime: number;
    offset: number;
    title: string | null;
    started?: number | null;
    cwd?: string | null;
    agent?: string | null;
    next?: string | null;
  }
>;

/** Local calendar day of the first `timestamp` in a jsonl, and its `cwd` (read once from the head, cached). */
function startDayOf(file: string, cache: TitleCache): number | null {
  const hit = cache[file];
  if (hit && hit.started !== undefined && hit.cwd !== undefined) return hit.started;
  let day: number | null = null;
  let cwd: string | null = null;
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(256 * 1024);
    const n = readSync(fd, buf, 0, buf.length, 0);
    const text = buf.subarray(0, n).toString("utf8");
    const m = /"timestamp":"([^"]+)"/.exec(text);
    const ms = m ? Date.parse(m[1]) : NaN;
    if (!Number.isNaN(ms)) {
      const d = new Date(ms);
      day = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    }
    const c = /"cwd":("(?:[^"\\]|\\.)*")/.exec(text);
    if (c) {
      try {
        cwd = JSON.parse(c[1]) as string;
      } catch {
        cwd = null;
      }
    }
  } finally {
    closeSync(fd);
  }
  if (hit) {
    hit.started = day;
    hit.cwd = cwd;
  }
  return day;
}

/**
 * The title the rule asks for, built from what the user wrote — or null when it cannot be derived safely.
 * Keeps the user's topic words; fills the model (`Claude`: every session under ~/.claude is a Claude Code session);
 * fixes the repo's case; drops zero padding; swaps day/month ONLY when the swap lands on the session's start day.
 */
export function suggestTitle(title: string | null, repo: string, startDay: number | null): string | null {
  if (!title || !repo) return null;
  const dates = [...title.matchAll(/(\d{1,2})-(\d{1,2})-(\d{4})/g)];
  const last = dates[dates.length - 1];
  if (!last) return null;
  let d = Number(last[1]);
  let m = Number(last[2]);
  const y = Number(last[3]);
  if (startDay !== null) {
    const near = (dd: number, mm: number): boolean => Math.abs(Date.UTC(y, mm - 1, dd) - startDay) <= MAX_TITLE_DRIFT_MS;
    if (!near(d, m) && m >= 1 && m <= 31 && d <= 12 && near(m, d)) [d, m] = [m, d];
    if (!near(d, m)) return null; // a date we cannot reconcile with the start day — leave it to the user
  }
  if (d < 1 || d > 31 || m < 1 || m > 12) return null;
  // a `_<n>` day counter right after the date is kept as the counter, not read as a topic word
  const after = title.slice((last.index ?? 0) + last[0].length);
  const counter = /^_([1-9]\d*)$/.exec(after)?.[1];
  // the words around the date, minus the repo name and a model word
  const rest = (title.slice(0, last.index) + (counter ? "" : after)).split(/[_\-\s]+/).filter(Boolean);
  const repoWords = repo.split(/[_\-\s]+/).filter(Boolean).map((w) => w.toLowerCase());
  let i = 0;
  while (i < repoWords.length && rest[i] && rest[i].toLowerCase() === repoWords[i]) i++;
  const words = i === repoWords.length ? rest.slice(i) : rest;
  const MODELS = /^(claude|codex|gpt\d*|gemini|cursor|copilot)$/i;
  const model = words[0] && MODELS.test(words[0]) ? words.shift()! : "Claude";
  const topic = words.filter((w) => /^[A-Za-z0-9]+$/.test(w));
  if (topic.length !== words.length) return null; // words we would have to drop — not ours to decide
  const next = [repo, model[0].toUpperCase() + model.slice(1), ...topic, `${d}-${m}-${y}`, ...(counter ? [counter] : [])].join("_");
  return standardTitle(next, repo) ? next : null;
}

/**
 * The title a session gets when it opens (skill session-open, user 13/11: "tự đặt tên session luôn"): `<Repo>_<Brand>_<d-m-yyyy>`
 * from its start day, `_<n>` when `n - 1` sessions of the same repo opened that day already carry a standard title of that
 * day. Any title the session holds is ignored: after `/clear` Claude Code hands the new session the old session's title.
 * A session the host moved to a new id starts on the day of its origin (`startDay` of a stored session already is), and the
 * other ids of its chain are the same session: their title is not "taken" (Dashboard 2/12: `--fix` proposed the new id's day).
 */
export function titleForSession(s: StoredSession, all: StoredSession[], brand = "Claude"): string | null {
  if (s.startDay === null || !s.repo) return null;
  const d = new Date(s.startDay);
  const day = `${d.getUTCDate()}-${d.getUTCMonth() + 1}-${d.getUTCFullYear()}`;
  const base = `${s.repo}_${brand}_${day}`;
  const taken = new Set(
    all.filter((o) => !sameSession(o, s) && o.repo.toLowerCase() === s.repo.toLowerCase() && o.title).map((o) => o.title!),
  );
  for (let n = 1; n < 100; n++) {
    const t = n === 1 ? base : `${base}_${n}`;
    if (!taken.has(t)) return standardTitle(t, s.repo) ? t : null;
  }
  return null;
}

/**
 * The title a session gets on the day it first opened, keeping the topic words of the title it holds (accents dropped,
 * joined in CamelCase), `_<n>` when another session of the repo already holds it. `--fix` uses it when the date it holds
 * cannot be reconciled with the start day (it sits more than two days off): the rule dates a title by its start day, so
 * the title is derived, not left for the person (user 02/12: no rename is left to the person). null = no repo or no start day.
 */
export function titleOnStartDay(s: StoredSession, all: StoredSession[], brand = "Claude"): string | null {
  if (!s.repo || s.startDay === null) return null;
  const d = new Date(s.startDay);
  const day = `${d.getUTCDate()}-${d.getUTCMonth() + 1}-${d.getUTCFullYear()}`;
  const plain = (s.title ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
  const repoWords = new Set(s.repo.split(/[_\-\s]+/).filter(Boolean).map((w) => w.toLowerCase()));
  const topic = plain
    .replace(/\d{1,2}-\d{1,2}-\d{4}(?:_[1-9]\d*)?/g, " ")
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => w && !repoWords.has(w.toLowerCase()) && !/^(claude|codex|gpt\d*|gemini|cursor|copilot)$/i.test(w))
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join("")
    .slice(0, 48);
  const base = [s.repo, brand, ...(topic ? [topic] : []), day].join("_");
  const taken = new Set(
    all.filter((o) => !sameSession(o, s) && o.repo.toLowerCase() === s.repo.toLowerCase() && o.title).map((o) => o.title!),
  );
  for (let n = 1; n < 100; n++) {
    const t = n === 1 ? base : `${base}_${n}`;
    if (!taken.has(t)) return standardTitle(t, s.repo) ? t : null;
  }
  return null;
}

export interface StoredSession {
  sessionId: string;
  file: string;
  cwd: string | null;
  repo: string;
  title: string | null;
  problem: string | null;
  /** the day the session FIRST opened: a session the host moved to a new id (`continued-in`) keeps its origin's day */
  startDay: number | null;
  lastActive: number;
  /** the last messaging name the transcript holds (`agent-name`), or null — the host restores it on resume */
  name?: string | null;
  /** the first id of the chain the host moved this session along (`continued-in`); its own id when never moved */
  origin?: string;
}

/**
 * Why a live session's MESSAGING name breaks Host_IDE (v10), or null: the name is the title, and no other session of the
 * repo carries it, neither as its messaging name (live) nor as its title. Measured 2/12 in Dashboard: a session opened 1/12
 * carried the name `Dashboard_Claude_27-11-2026`, the title of the 27/11 session, and `peers --check` stayed green because
 * it read titles only. Untitled sessions (unused) and unregistered ones (their name is the pipe address) are not judged.
 * The prompt hook hands the host the right title (`hookTitle`), and the host sets title and name together; when the host
 * does not take it, the session types `/rename` into its own input itself (skill session-open, step 1).
 */
export function nameProblem(p: PeerSession, live: PeerSession[], stored: StoredSession[]): string | null {
  if (!p.title || !p.name || p.status === "unregistered") return null;
  const repo = p.repo.toLowerCase();
  // The prompt hook hands the host the right title at the session's next message (`hookTitle`). Not taken ⇒ the session
  // types `/rename` into its own input (skill session-open, step 1); the person is never asked (user 02/12).
  const fix = p.problem
    ? "the prompt hook retitles it at its next message (title and name), else the session types /rename <title> into its own input (skill session-open, step 1)"
    : `the prompt hook renames it at its next message, else the session types /rename ${p.title} into its own input (skill session-open, step 1)`;
  const twin = live.find((o) => !sameSession(o, p) && o.repo.toLowerCase() === repo && o.name === p.name);
  if (twin) return `messaging name "${p.name}" is also the name of live session ${twin.sessionId.slice(0, 8)} — ${fix}`;
  const titled = stored.find((o) => !sameSession(o, p) && o.repo.toLowerCase() === repo && o.title === p.name);
  if (titled) return `messaging name "${p.name}" is the title of session ${titled.sessionId.slice(0, 8)} — ${fix}`;
  if (p.name !== p.title) return `messaging name "${p.name}" ≠ title — ${fix}`;
  return null;
}

/** The host's registry entry of a session (`sessions/<pid>.json`): its pid and messaging name, or null when none names it. */
export function liveEntryOf(sessionId: string): { pid: number; name: string } | null {
  const sdir = join(claudeHome(), "sessions");
  let files: string[] = [];
  try {
    files = readdirSync(sdir).filter((x) => x.endsWith(".json"));
  } catch {
    return null;
  }
  for (const f of files) {
    try {
      const j = JSON.parse(readFileSync(join(sdir, f), "utf8")) as { pid?: unknown; sessionId?: unknown; name?: unknown };
      if (j.sessionId === sessionId && typeof j.name === "string" && j.name) {
        return { pid: Number(j.pid ?? basename(f, ".json")) || 0, name: j.name };
      }
    } catch {
      // an entry the host is rewriting right now is skipped
    }
  }
  return null;
}

/** The messaging name the host registered for a session, or null when no entry names it. */
export function liveNameOf(sessionId: string): string | null {
  return liveEntryOf(sessionId)?.name ?? null;
}

/** The mark an interim title carries right before its date (`interimTitle`). */
const INTERIM_MARK = /_Retitle_(?=\d{1,2}-\d{1,2}-\d{4}(?:_[1-9]\d*)?$)/;

/** `<Repo>_<Brand>[_<Topic>]_Retitle_<d-m-yyyy>[_<n>]`: a title held for one turn, so the host takes the right one after it. */
export function interimTitle(right: string, repo: string): string | null {
  const dates = [...right.matchAll(/(\d{1,2})-(\d{1,2})-(\d{4})/g)];
  const last = dates[dates.length - 1];
  if (!last || last.index === undefined) return null;
  const t = `${right.slice(0, last.index)}Retitle_${right.slice(last.index)}`;
  return standardTitle(t, repo) ? t : null;
}

/**
 * What the prompt hook hands the host as `sessionTitle` (UserPromptSubmit), and the title the session should end on.
 * The host sets the title AND the messaging name from it together, as `/rename` does: the one way short of the person
 * typing `/rename` (read in Claude Code 2.1.334, 2/12). A `custom-title` line appended to a live transcript does not hold:
 * the host writes the title it keeps in memory over it (Dashboard 8faa91b1 line 57 → 71, Zemory 7d184df7 line 67 → 116),
 * and the messaging name never follows it. The host also takes no hook title equal to the title it holds, even when the
 * messaging name differs: then an interim title (`interimTitle`) goes first and the right one on the next prompt; the same
 * when the title sent last time was not taken (`lastSent`). `send` null = nothing to change.
 * `right` keeps the title the session holds when it follows the rule, fits the day and no other session of the repo has it
 * (a topic the person chose stays); else the title the session-open rule builds (`titleForSession`). The repo is the
 * project the host names, not the folder the session stands in.
 */
export function hookTitle(
  sessionId: string,
  transcript: string,
  projectDir: string,
  lastSent: string | null = null,
  now = new Date(),
): { found: boolean; send: string | null; right: string | null } {
  const repo = repoNameOf(projectDir);
  const dir = basename(dirname(transcript));
  // The transcript sits in the folder the host made for this project; else the repo is not known for sure, and no title
  // beats a wrong one (a session standing in its scratch folder was once judged as the repo `scratchpad`, 2026-10-17).
  if (!repo || dir.toLowerCase() !== projectDirName(projectDir)) return { found: false, send: null, right: null };
  const all = listStoredSessions([projectDir], [dir]).map((o) => ({ ...o, repo }));
  const found = all.find((x) => x.sessionId === sessionId);
  if (!found) return { found: false, send: null, right: null };
  // a transcript with no timed line yet is a session opening now
  const startDay = found.startDay ?? Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const s = { ...found, startDay, problem: titleProblem(found.title, repo, startDay) };
  const taken = (t: string): boolean => all.some((o) => !sameSession(o, s) && o.title === t);
  // the held title with the interim mark taken out: an interim title is a step, never the title to end on
  const held = s.title ? s.title.replace(INTERIM_MARK, "_") : null;
  const keep = held !== null && standardTitle(held, repo) && !titleProblem(held, repo, startDay) && !taken(held);
  const right = keep ? held : titleForSession(s, all);
  if (!right) return { found: true, send: null, right: null };
  const name = liveNameOf(sessionId);
  const titleOff = s.title !== right;
  const nameOff = name !== null && name !== right;
  if (!titleOff && !nameOff) return { found: true, send: null, right };
  if (!titleOff || lastSent === right) return { found: true, send: interimTitle(right, repo), right };
  return { found: true, send: right, right };
}

/** Two entries of one session: the same id, or ids of one `continued-in` chain. */
export function sameSession(a: { sessionId: string; origin?: string }, b: { sessionId: string; origin?: string }): boolean {
  return a.sessionId === b.sessionId || (a.origin ?? a.sessionId) === (b.origin ?? b.sessionId);
}

/** Claude Code's project-folder name for a path: every `:` `\` `/` `_` `.` and space becomes `-`. */
export const projectDirName = (p: string): string => p.replace(/[\\/]+$/, "").replace(/[:\\/_. ]/g, "-").toLowerCase();

/**
 * EVERY session on disk (closed ones too — the session list shows them all), with its title and the rule verdict.
 *
 * The repo is the folder the session list groups it under — its PROJECT FOLDER, which Claude Code moves along when a
 * repo is renamed — NOT the `cwd` written in the old jsonl. Measured 2026-10-07: 38 sessions of `_DB_Warehouse`
 * still carry `cwd` `_Warehouse_Old` (the old name); judged by `cwd`, every correct `_DB_Warehouse_…`
 * title read as wrong. `roots` = the known repo folders; a project folder no root matches falls back to `cwd`.
 */
/** The last folder of a path written by any machine. `basename` splits on the running system's separator only: in the
 *  container a Windows cwd came back whole, and `peers --check` asked for `D:\…\<Repo>_<Brand>_<d-m-yyyy>` (28/10). */
export function folderName(p: string): string {
  return p.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
}

/** The repo a session folder names, or "" for a drive root: a session opened at `D:\` was planned the title
 *  `d:_Claude_Refactor_Folder_Claude_14-10-2026` (2/12) — a drive is no repo. */
export function repoNameOf(p: string): string {
  const name = folderName(p);
  return /^[A-Za-z]:$/.test(name) ? "" : name;
}

/** `dirs`: only these project folders (Claude Code's encoded names, any case); omitted = every folder. */
export function listStoredSessions(roots: string[] = [], dirs?: string[]): StoredSession[] {
  const home = claudeHome();
  const pdir = join(home, "projects");
  if (!existsSync(pdir)) return [];
  const byDir = new Map(roots.map((r) => [projectDirName(r), folderName(r)] as const));
  const only = dirs ? new Set(dirs.map((x) => x.toLowerCase())) : null;
  const cache = readCache();
  const found: { d: string; file: string }[] = [];
  for (const d of readdirSync(pdir)) {
    if (only && !only.has(d.toLowerCase())) continue;
    try {
      for (const f of readdirSync(join(pdir, d))) if (f.endsWith(".jsonl")) found.push({ d, file: join(pdir, d, f) });
    } catch {
      continue;
    }
  }
  const origins = originsOf(found.map((x) => x.file), cache);
  const out: StoredSession[] = [];
  for (const { d, file } of found) {
    const sessionId = basename(file, ".jsonl");
    const meta = readMeta(file, cache);
    const own = startDayOf(file, cache);
    const origin = origins.get(sessionId) ?? { id: sessionId, file };
    const startDay = origin.id === sessionId ? own : (startDayOf(origin.file, cache) ?? own);
    const cwd = cache[file]?.cwd ?? null;
    // No root and no cwd ⇒ the repo is UNKNOWN (""). Never fall back to the encoded folder name: a retitle built on it
    // wrote `D--w-Dept_FIN_Claude_Dept_FIN_1-9-2026` in the first test run — suggestTitle refuses an empty repo.
    const repo = byDir.get(d.toLowerCase()) ?? (cwd ? repoNameOf(cwd) : "");
    out.push({
      sessionId,
      file,
      cwd,
      repo,
      title: meta.title,
      // no repo known (a session opened at a drive root, a folder no linked repo maps to): the rule `<Repo>_…` cannot be
      // applied, so it is not judged (2/12: two such sessions stayed red in `--all --check` with nothing to fix)
      problem: repo ? titleProblem(meta.title, repo, startDay) : null,
      startDay,
      lastActive: statSync(file).mtimeMs,
      name: meta.agent,
      origin: origin.id,
    });
  }
  try {
    mkdirSync(dirname(cacheFile()), { recursive: true });
    writeFileAtomic(cacheFile(), JSON.stringify(cache));
  } catch {
    // a cache that cannot be written only costs speed
  }
  return out.sort((a, b) => a.repo.localeCompare(b.repo) || b.lastActive - a.lastActive);
}

function readCache(): TitleCache {
  try {
    return JSON.parse(readFileSync(cacheFile(), "utf8")) as TitleCache;
  } catch {
    return {};
  }
}

/** What the host writes about a session in its transcript: title, messaging name, the id it moved the session to. */
interface TranscriptMeta {
  title: string | null;
  agent: string | null;
  next: string | null;
}

/** One transcript line into the meta it carries (the host's own lines; a quoted copy inside a message is escaped, never matched). */
function takeMeta(line: string, m: TranscriptMeta): void {
  if (!line.includes('"custom-title"') && !line.includes('"agent-name"') && !line.includes('"continued-in"')) return;
  try {
    const j = JSON.parse(line) as { type?: string; customTitle?: unknown; agentName?: unknown; continuedInSessionId?: unknown };
    if (j.type === "custom-title" && typeof j.customTitle === "string") m.title = j.customTitle;
    else if (j.type === "agent-name" && typeof j.agentName === "string") m.agent = j.agentName;
    else if (j.type === "continued-in" && typeof j.continuedInSessionId === "string") m.next = j.continuedInSessionId;
  } catch {
    // a torn line is skipped; the host writes the title and the name again further on
  }
}

/** The bytes a cache entry written before `agent`/`next` were read is completed from: both sit near the end of a
 *  transcript (the host writes the name again every few turns; `continued-in` is followed only by a few closing lines —
 *  measured 2/12 on five moved sessions: 176 to 1238 bytes after it). */
const TAIL_BYTES = 1024 * 1024;

function tailMeta(file: string, end: number, m: TranscriptMeta): void {
  const from = Math.max(0, end - TAIL_BYTES);
  if (end <= from) return;
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(end - from);
    const n = readSync(fd, buf, 0, buf.length, from);
    const lines = buf.subarray(0, n).toString("utf8").split("\n");
    if (from > 0) lines.shift(); // the first line is cut
    for (const line of lines) takeMeta(line, m);
  } finally {
    closeSync(fd);
  }
}

/** Last `custom-title`, last `agent-name` and the `continued-in` target of a jsonl, reading only the bytes added since the
 *  cached offset. */
function readMeta(file: string, cache: TitleCache): TranscriptMeta {
  const st = statSync(file);
  const hit = cache[file];
  if (hit && (hit.agent === undefined || hit.next === undefined)) {
    const m: TranscriptMeta = { title: hit.title, agent: null, next: null };
    tailMeta(file, Math.min(hit.offset, st.size), m);
    hit.agent = m.agent;
    hit.next = m.next;
  }
  if (hit && hit.size === st.size && hit.mtime === st.mtimeMs) return { title: hit.title, agent: hit.agent ?? null, next: hit.next ?? null };
  const resume = Boolean(hit && st.size >= hit.offset);
  const m: TranscriptMeta = resume ? { title: hit!.title, agent: hit!.agent ?? null, next: hit!.next ?? null } : { title: null, agent: null, next: null };
  let from = resume ? hit!.offset : 0;
  const fd = openSync(file, "r");
  let carry = "";
  try {
    const CHUNK = 4 * 1024 * 1024;
    while (from < st.size) {
      const buf = Buffer.alloc(Math.min(CHUNK, st.size - from));
      const n = readSync(fd, buf, 0, buf.length, from);
      if (n <= 0) break;
      from += n;
      const lines = (carry + buf.subarray(0, n).toString("utf8")).split("\n");
      carry = lines.pop() ?? "";
      for (const line of lines) takeMeta(line, m);
    }
  } finally {
    closeSync(fd);
  }
  // the unfinished last line is re-read whole next time
  cache[file] = {
    size: st.size,
    mtime: st.mtimeMs,
    offset: from - Buffer.byteLength(carry, "utf8"),
    title: m.title,
    started: hit?.started,
    cwd: hit?.cwd,
    agent: m.agent,
    next: m.next,
  };
  return m;
}

/** Last `custom-title` of a jsonl (cached, read incrementally). */
function lastTitle(file: string, cache: TitleCache): string | null {
  return readMeta(file, cache).title;
}

/**
 * The first session of a chain the host moved to new ids (`continued-in`): the origin's id and file for every session of
 * the given transcripts. A session never moved is its own origin. The chain is the same session (Host_IDE): it keeps the
 * day it first opened, and its other ids never count as "another session of the repo".
 */
function originsOf(files: string[], cache: TitleCache): Map<string, { id: string; file: string }> {
  const parent = new Map<string, { id: string; file: string }>();
  const ids = files.map((file) => {
    const id = basename(file, ".jsonl");
    const next = readMeta(file, cache).next;
    if (next && next !== id) parent.set(next, { id, file });
    return { id, file };
  });
  const out = new Map<string, { id: string; file: string }>();
  for (const self of ids) {
    let at = self;
    const seen = new Set([at.id]);
    for (let up = parent.get(at.id); up && !seen.has(up.id); up = parent.get(at.id)) {
      seen.add(up.id);
      at = up;
    }
    out.set(self.id, at);
  }
  return out;
}

/** The current title of ONE session transcript (the hook asks for its own session) — cached, read incrementally. */
export function titleOfTranscript(file: string): string | null {
  if (!existsSync(file)) return null;
  const cache = readCache();
  const t = lastTitle(file, cache);
  try {
    mkdirSync(dirname(cacheFile()), { recursive: true });
    writeFileAtomic(cacheFile(), JSON.stringify(cache));
  } catch {
    // speed only
  }
  return t;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Live local sessions with their titles, and the chosen one per repo. */
// `isAlive`: inside the Docker container the host pids cannot be probed, so the host client sends the live ones
// (memory/hook-relay.ts); everywhere else the pid is probed here.
export function listPeers(isAlive: (pid: number) => boolean = alive): PeerSession[] {
  const home = claudeHome();
  const sdir = join(home, "sessions");
  if (!existsSync(sdir)) return [];
  const projects = existsSync(join(home, "projects")) ? readdirSync(join(home, "projects")) : [];
  const cache = readCache();
  const out: PeerSession[] = [];
  // the `continued-in` chains of one project folder, read once per call (each transcript is cached: a stat when unchanged)
  const chains = new Map<string, Map<string, { id: string; file: string }>>();
  const chainOf = (d: string): Map<string, { id: string; file: string }> => {
    let m = chains.get(d);
    if (!m) {
      let files: string[] = [];
      try {
        files = readdirSync(join(home, "projects", d)).filter((x) => x.endsWith(".jsonl")).map((x) => join(home, "projects", d, x));
      } catch {
        // an unreadable folder has no chain
      }
      m = originsOf(files, cache);
      chains.set(d, m);
    }
    return m;
  };
  for (const f of readdirSync(sdir).filter((x) => x.endsWith(".json"))) {
    let j: Record<string, unknown>;
    try {
      j = JSON.parse(readFileSync(join(sdir, f), "utf8")) as Record<string, unknown>;
    } catch {
      continue;
    }
    const pid = Number(j.pid ?? basename(f, ".json"));
    if (!pid || !isAlive(pid)) continue;
    const sessionId = String(j.sessionId ?? "");
    const name = String(j.name ?? "");
    const nameSource = String(j.nameSource ?? "");
    let title: string | null = null;
    let startDay: number | null = null;
    let lastActive = Date.parse(String(j.updatedAt ?? "")) || 0;
    let origin = sessionId;
    let projectDir: string | undefined;
    for (const d of projects) {
      const jl = join(home, "projects", d, sessionId + ".jsonl");
      if (!sessionId || !existsSync(jl)) continue;
      projectDir = d;
      title = lastTitle(jl, cache);
      startDay = startDayOf(jl, cache);
      const first = chainOf(d).get(sessionId);
      if (first && first.id !== sessionId) {
        origin = first.id;
        startDay = startDayOf(first.file, cache) ?? startDay;
      }
      lastActive = Math.max(lastActive, statSync(jl).mtimeMs);
      break;
    }
    // `/rename` sets the messaging name itself — that IS the user's title.
    if (!title && nameSource === "user" && name) title = name;
    const cwd = String(j.cwd ?? "");
    const repo = folderName(cwd);
    out.push({
      pid,
      sessionId,
      cwd,
      repo,
      name,
      nameSource,
      status: String(j.status ?? ""),
      title,
      titleDate: titleDate(title),
      standard: Boolean(title) && titleProblem(title, repo, startDay) === null,
      problem: titleProblem(title, repo, startDay),
      startDay,
      lastActive,
      chosen: false,
      origin,
      projectDir,
    });
  }
  try {
    mkdirSync(dirname(cacheFile()), { recursive: true });
    writeFileAtomic(cacheFile(), JSON.stringify(cache));
  } catch {
    // a cache that cannot be written only costs speed
  }
  const byRepo = new Map<string, PeerSession[]>();
  for (const p of out) {
    const k = p.cwd.toLowerCase().replace(/[\\/]+$/, "");
    byRepo.set(k, [...(byRepo.get(k) ?? []), p]);
  }
  for (const group of byRepo.values()) {
    const dated = group.filter((p) => p.titleDate !== null);
    dated.sort((a, b) => b.titleDate! - a.titleDate! || b.lastActive - a.lastActive);
    if (dated[0]) dated[0].chosen = true;
  }
  return out.sort((a, b) => a.repo.localeCompare(b.repo) || Number(b.chosen) - Number(a.chosen));
}

/**
 * Live sessions Claude Code has not listed in `sessions/<pid>.json`: a `<pid>.<hash>.key` of a running claude.exe with no
 * `.json` beside it — a session another session opened with `--name` (platform/claude-probe.ts, measured 30/11). Its repo
 * comes from the launch name (`CRM_Claude_30-11-2026` → the known repo folder `CRM`), its session id from the folder Claude
 * Code made for it under `projects/<repo dir>/` when it started, its address from the messaging pipe it serves. `status` is
 * `unregistered`; `name` is the `uds:` address when the pipe was found, else the launch name. The probe runs only when such
 * a key exists, so the common case costs one directory read.
 */
export function unregisteredPeers(
  roots: string[],
  isAlive: (pid: number) => boolean = alive,
  probe: () => ClaudeProbe | null = () => probeClaude({ pipes: true }),
): PeerSession[] {
  const home = claudeHome();
  const sdir = join(home, "sessions");
  let files: string[];
  try { files = readdirSync(sdir); } catch { return []; }
  const pids = [...new Set(files.map((f) => /^(\d+)\.[0-9a-f]+\.key$/i.exec(f)?.[1]).filter((x): x is string => Boolean(x)).map(Number))]
    .filter((pid) => !files.includes(`${pid}.json`) && isAlive(pid));
  if (!pids.length) return [];
  const pr = probe();
  if (!pr) return [];
  const pdir = join(home, "projects");
  let dirs: string[] = [];
  try { dirs = readdirSync(pdir); } catch { /* no projects folder */ }
  const out: PeerSession[] = [];
  for (const pid of pids) {
    // a key whose pid now belongs to another program (Windows reuses pids) is not a session
    const proc = pr.procs.find((p) => p.pid === pid);
    if (!proc) continue;
    const launched = launchedName(proc.cmd);
    const repoName = launchedRepo(launched);
    const root = repoName ? roots.find((r) => folderName(r).toLowerCase() === repoName.toLowerCase()) : undefined;
    const startMs = Date.parse(proc.start) || 0;
    let sessionId = "";
    if (root) {
      const want = projectDirName(root);
      for (const d of dirs.filter((x) => x.toLowerCase() === want)) {
        let best = Infinity;
        for (const e of readdirSync(join(pdir, d), { withFileTypes: true })) {
          if (!e.isDirectory() || !/^[0-9a-f-]{36}$/i.test(e.name)) continue;
          const st = statSync(join(pdir, d, e.name));
          const born = st.birthtimeMs || st.mtimeMs;
          const gap = Math.abs(born - startMs);
          if (gap < best && gap < 10 * 60_000) { best = gap; sessionId = e.name; }
        }
      }
    }
    const pipe = pr.pipes.find((x) => x.pid === pid)?.pipe;
    const title = launched;
    out.push({
      pid,
      sessionId,
      cwd: root ?? "",
      repo: root ? folderName(root) : (repoName ?? "?"),
      name: pipe ? pipeAddress(pipe) : (launched ?? `pid ${pid}`),
      nameSource: "launch",
      status: "unregistered",
      title,
      titleDate: titleDate(title),
      standard: Boolean(title) && titleProblem(title, root ? folderName(root) : (repoName ?? ""), null) === null,
      problem: title ? titleProblem(title, root ? folderName(root) : (repoName ?? ""), null) : null,
      startDay: null,
      lastActive: startMs,
      chosen: false,
    });
  }
  return out;
}

/** Does the file contain any of the needles? Read in 4 MB chunks with an overlap, so a transcript of hundreds of MB is
 *  never held whole. Unreadable ⇒ false. */
export function fileHasAny(path: string, needles: string[]): boolean {
  if (!path || !needles.length) return false;
  const bufs = needles.map((n) => Buffer.from(n, "utf8"));
  const keep = Math.max(...bufs.map((b) => b.length));
  let fd: number;
  try {
    fd = openSync(path, "r");
  } catch {
    return false;
  }
  try {
    const chunk = Buffer.alloc(4 * 1024 * 1024);
    let tail = Buffer.alloc(0);
    for (;;) {
      const n = readSync(fd, chunk, 0, chunk.length, null);
      if (n <= 0) return false;
      const hay = Buffer.concat([tail, chunk.subarray(0, n)]);
      if (bufs.some((b) => hay.includes(b))) return true;
      tail = hay.subarray(Math.max(0, hay.length - keep));
    }
  } finally {
    closeSync(fd);
  }
}

// Rule_Gate_89_MessageOnlyWithWork: a message to another session's agent carries work for it, or answers it.
const WORK_LINE = /^(?:Cần|Need)\s+(?!(?:biết|lưu ý|nắm|to know|know|fyi|info|note)(?=[\s:]))[^:\n]{1,80}:\s*\S/i; // "Cần biết:" is news

/**
 * null = let through; otherwise the reason to block. Judged only for a local peer session (a subagent, `main`, a
 * teammate is not this latch's business). Passes: a reply by `uds:` address · a session that has messaged this one (its
 * name or address appears as the sender of a cross-session message in this session's transcript) · a first line naming
 * the recipient's work (`Cần <repo>: <việc>`) · an idle subscription with no text.
 */
export function judgeSendPurpose(
  input: { to?: unknown; message?: unknown },
  transcriptPath: string,
  peers: PeerSession[] = listPeers(),
  hasSpoken: (path: string, needles: string[]) => boolean = fileHasAny,
): string | null {
  const to = typeof input.to === "string" ? input.to.trim() : "";
  const text = typeof input.message === "string" ? input.message : "";
  if (!to || /^uds:/i.test(to) || !text.trim()) return null;
  const name = to.replace(/\s*\[[0-9a-f]+\]$/i, "");
  const target = peers.find((p) => p.name === name || p.title === name);
  if (!target) return null;
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  if (WORK_LINE.test(first.trim())) return null;
  const names = [...new Set([name, target.name, target.title].filter((x): x is string => Boolean(x)))];
  const needles = names.flatMap((n) => [`from-name="${n}"`, `from-name=\\"${n}\\"`]);
  if (hasSpoken(transcriptPath, needles)) return null;
  return (
    `BLOCKED (send guard, Rule_Gate_89_MessageOnlyWithWork): \`${name}\` has not messaged this session and the message ` +
    `names no work for it. A session in another repo is busy with its own task: message it only when it must do ` +
    `something, or to answer what it asked.\n` +
    `Has work for it? Put it on the FIRST line: \`Cần <repo>: <việc>\` (or \`Need <repo>: <task>\`). Only a status ` +
    `update with nothing for it to do? Do not send it.`
  );
}

// Rule_Gate_83 step 7: work goes down, not up. zemory is the top manager (it holds HS and the sync); a repo changes a part
// of HS, its constitution, and runs its syncs itself — it never hands that to the zemory session. Keyword-exact, so a report
// of a fault in zemory's code still reaches it.
const HS_HOLDER = /^zemory$/i;
// A part named by its path counts too (03/12: `sửa cổng rows-painted … _Store/03_SKILLS/.../scripts/sneat_glass_check.mjs`
// passed - the script of a skill is HS, not zemory's code, and the zemory session took the work)
const PART_NAME =
  /\b(?:Rule|Cons)_(?:Gate|Keys|Core)_\d+|\bSkill_[A-Z][A-Za-z]+|\bStruc_[A-Z][A-Za-z]+|\b[A-Z][A-Za-z]+_\d{3}_[A-Z][A-Za-z0-9]+|\bHS\b|(?:^|[\s`'"(/\\])(?:docs_template|_Store)[\\/]|\b0[123]_(?:LAW|STRUCTURE|SKILLS)\b|\.claude[\\/]skills\b/;
const CHANGE_WORD = /(?:^|[^\p{L}])(?:sửa|đổi|thêm|bỏ|gộp|cập nhật|edit|change|add|remove|merge|update)(?=$|[^\p{L}])/iu;
const SYNC_ASKED = /(?:sync|ráp|assemble)\s+(?:giùm|hộ|giúp)|(?:nhờ|xin)\s+(?:zemory\s+)?(?:sync|ráp|assemble)/iu;

/** Does this text ask for a change of a part of HS, or for a sync done on someone's behalf? (both sides of step 7 use it) */
export function asksUpwardWork(text: string): "change" | "sync" | null {
  if (PART_NAME.test(text) && CHANGE_WORD.test(text)) return "change";
  return SYNC_ASKED.test(text) ? "sync" : null;
}

/** Is `repo` (a repo key or folder name) the repo that holds HS? */
export const isHsHolder = (repo: string): boolean => HS_HOLDER.test(repo);

/** null = let through; otherwise the reason to block. Only a message to the session of the repo holding HS is judged. */
export function judgeSendUpward(input: { to?: unknown; message?: unknown }, peers: PeerSession[] = listPeers()): string | null {
  const to = typeof input.to === "string" ? input.to.trim() : "";
  const text = typeof input.message === "string" ? input.message : "";
  if (!to || /^uds:/i.test(to) || !text.trim()) return null;
  const name = to.replace(/\s*\[[0-9a-f]+\]$/i, "");
  const target = peers.find((p) => p.name === name || p.title === name);
  if (!target || !HS_HOLDER.test(target.repo)) return null;
  const asks = asksUpwardWork(text);
  if (!asks) return null;
  const asksChange = asks === "change";
  return (
    `BLOCKED (send guard, Rule_Gate_83_HarnessFromStore step 7): this message asks the zemory session to ` +
    `${asksChange ? "change a part of HS" : "run a sync"} for this repo. Work goes down, not up: zemory is the top manager, ` +
    `and a repo changes HS, its constitution and runs its syncs itself.\n` +
    `Do step 3a here: ask the requester with the change written out; approved ⇒ edit the part on HS (version +1), ` +
    `\`zemory impact <part>\`, \`zemory sync\` here and in every repo the impact lists, commit the part with the rebuilt sets. ` +
    `A fault in zemory's own code (backend/src: a check that judges wrong, a command that breaks) may still be sent — name the ` +
    `file, not a part. A script inside a skill, a law's gate or a slot lives in HS: this repo fixes it.`
  );
}

/** null = let through; otherwise the reason to block. */
export function judgeSendTarget(to: unknown, peers: PeerSession[] = listPeers()): string | null {
  const raw = typeof to === "string" ? to.trim() : "";
  // A `uds:` address is the `from` of a message just received — it spoke, so it is alive.
  if (!raw || /^uds:/i.test(raw)) return null;
  const name = raw.replace(/\s*\[[0-9a-f]+\]$/i, "");
  const target = peers.find((p) => p.name === name);
  // Not a local session (a subagent id, `main`, a teammate, a remote session): not this latch's business.
  if (!target || target.chosen) return null;
  const right = peers.find((p) => p.chosen && p.cwd.toLowerCase() === target.cwd.toLowerCase());
  const why = !target.title
    ? `\`${name}\` has NO session title — an unused session ("Untitled": opened by Claude Code, never worked in)`
    : target.titleDate === null
      ? `\`${name}\` is titled "${target.title}", not a standard title (\`<Repo>_<Brand>_<d-m-yyyy>\`)`
      : `\`${name}\` ("${target.title}") is not the newest titled session of ${target.repo}`;
  return (
    `BLOCKED (send guard): ${why} (02_RULES §Phạm vi project, user ruling 2026-10-07).\n` +
    (right
      ? `Send to \`${right.name}\` instead — that is "${right.title}", the newest titled session of ${right.repo}.`
      : `${target.repo} has NO session with a standard title ⇒ do NOT send yet: a session titles itself at its next message (the prompt hook), so send once \`zemory peers\` marks one (\`<Repo>_<Brand>_<d-m-yyyy>\`).`) +
    "\nEvery repo's sessions: `zemory peers`. Replying to a message you received? Use its `from` address (`uds:…`) — that always passes."
  );
}
