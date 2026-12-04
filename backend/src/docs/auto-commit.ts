// Local auto-commit at the end of every turn (plan/27 §2e). "Commit locally freely" was a permission nothing enforced, so a
// session could sit on uncommitted work. A 300-line limit (2026-10-14) let small work wait for good: on 2026-11-11 eight
// files of an HS set (21 lines) stayed uncommitted after their part was committed, and every repo syncing that set read
// "set not rebuilt". The user (2026-11-12): work done is committed, only deleting asks. So at the end of a turn the files
// THIS session wrote (and only those) are committed locally whenever they differ from HEAD. A part of the HS store the
// session wrote brings its copies in the sets along (`setCopies`): `zemory store assemble` writes them through a shell, so
// the transcript never names them. The commit is reversible and local:
//   · never pushed — the hook runs `git commit`, nothing else;
//   · only the session's own files (from its transcript: Write / Edit / MultiEdit / NotebookEdit), and only inside the repo
//     the session runs in — another session's half-done edits in the same tree are not swept in;
//   · through the repo's own pre-commit hook (the secret latch): a blocked commit stays uncommitted and is reported.
// Cost: git is asked about the session's files only - never a whole-tree `git status`, which over the container's 9p mount
// re-hashes every file of a Windows-written index (measured 2026-11-09: 37-145 s on this repo, so the Stop hook missed its
// deadline every turn). The transcript is read from where the previous turn stopped (`sessionWrittenFilesAt`).
import { execFileSync, spawn } from "node:child_process";
import {
  appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, rmSync, statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { toHostPath, toLocalPath } from "../util/hostpath.js";

/** 0 = every turn that leaves the session's files differing from HEAD commits them (user 2026-11-12). */
export const AUTO_COMMIT_LINES = 0;

const STORE_REL = "docs_template/_Store/";
/** The guard's one-use approval flags and its own state, by name: never committed, whichever folder holds them. */
// case-insensitive: on Windows the guard honours a flag written as .Allow-Push too (review 23/11)
const HARNESS_STATE_FILE = /(^|\/)(\.allow-[^/]*|\.seen[\w-]*\.json)$/i;

/** The front-matter value of `key` in a part's main file (a one-line value, or a `[a, b]` list). */
function metaValues(text: string, key: string): string[] {
  const m = text.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
  if (!m) return [];
  const v = m[1].trim();
  const list = v.startsWith("[") ? v.slice(1, v.lastIndexOf("]")).split(",") : [v];
  return list.map((s) => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
}

/**
 * The places in the HS sets that hold a copy of a store part this session wrote, relative to the repo top: for each set
 * folder `docs_template/<set>/` (not `_`-prefixed) that carries the part: `docs/agent/<the part's path under _Store>`, the
 * host build `.claude/skills/<name>`, each file the part `installs`, and the set's `BOOTSTRAP.md` (its file list counts
 * lines). Only those that exist. Empty outside a repo with a store.
 */
export function setCopies(top: string, written: string[]): string[] {
  const store = join(top, STORE_REL);
  const parts = new Set<string>();
  for (const w of written) {
    if (!w.startsWith(STORE_REL)) continue;
    // the part folder is the nearest one up that holds `<folder>.md`
    let dir = dirname(join(top, w));
    while (dir.length > store.length && !existsSync(join(dir, `${basename(dir)}.md`))) dir = dirname(dir);
    if (dir.length > store.length) parts.add(dir);
  }
  if (!parts.size) return [];
  const root = join(top, "docs_template");
  let sets: string[];
  try {
    sets = readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith("_")).map((e) => e.name);
  } catch {
    return [];
  }
  const out = new Set<string>();
  for (const dir of parts) {
    const inStore = relative(store, dir).replace(/\\/g, "/");
    let main = "";
    try {
      main = readFileSync(join(dir, `${basename(dir)}.md`), "utf8");
    } catch {
      /* read below as empty */
    }
    const name = metaValues(main, "name")[0];
    const installs = metaValues(main, "installs");
    for (const set of sets) {
      const base = `docs_template/${set}/`;
      if (!existsSync(join(top, base, "docs/agent", inStore))) continue; // the set does not carry this part
      const places = [`docs/agent/${inStore}`, ...(name ? [`.claude/skills/${name}`] : []), ...installs];
      // a Basic set's BOOTSTRAP.md lists each file with its line count, so a part's edit changes it too
      places.push("BOOTSTRAP.md");
      for (const p of places) if (existsSync(join(top, base, p))) out.add(base + p);
    }
  }
  return [...out];
}

const EDIT_TOOLS = ["Write", "Edit", "MultiEdit", "NotebookEdit"];

/** Every file the session wrote, as the transcript records it (absolute paths as the tools received them). */
export function sessionWrittenFiles(transcriptText: string): string[] {
  const out = new Set<string>();
  for (const line of transcriptText.split("\n")) {
    if (!line.includes('"tool_use"')) continue;
    let j: { type?: string; message?: { content?: unknown } };
    try {
      j = JSON.parse(line);
    } catch {
      continue;
    }
    if (j.type !== "assistant" || !Array.isArray(j.message?.content)) continue;
    for (const c of j.message.content as Array<{ type?: string; name?: string; input?: Record<string, unknown> }>) {
      if (c?.type !== "tool_use" || !EDIT_TOOLS.includes(c.name ?? "")) continue;
      const f = String(c.input?.file_path ?? c.input?.notebook_path ?? "");
      if (f) out.add(f);
    }
  }
  return [...out];
}

/** What a transcript file has given so far: its size read, the unfinished last line, and the files written in it. */
interface Seen {
  size: number;
  carry: Buffer;
  files: Set<string>;
}
const seen = new Map<string, Seen>();
const SEEN_MAX = 64;

/**
 * `sessionWrittenFiles` over a transcript FILE, reading only what was appended since the last call (a transcript only grows;
 * a smaller file means a new one and it is read from the start). The cut is made at the last newline byte, so a line - and a
 * multi-byte letter - is never split. Kept per process; the first call of a session reads the whole file once.
 */
export function sessionWrittenFilesAt(path: string): string[] {
  const fd = openSync(path, "r");
  try {
    const size = fstatSync(fd).size;
    let s = seen.get(path);
    if (!s || size < s.size) s = { size: 0, carry: Buffer.alloc(0), files: new Set() };
    if (size > s.size) {
      const fresh = Buffer.allocUnsafe(size - s.size);
      let got = 0;
      while (got < fresh.length) {
        const n = readSync(fd, fresh, got, fresh.length - got, s.size + got);
        if (n <= 0) break;
        got += n;
      }
      const buf = s.carry.length ? Buffer.concat([s.carry, fresh.subarray(0, got)]) : fresh.subarray(0, got);
      const cut = buf.lastIndexOf(0x0a) + 1;
      for (const file of sessionWrittenFiles(toolLines(buf, cut))) s.files.add(file);
      s = { size: s.size + got, carry: Buffer.from(buf.subarray(cut)), files: s.files };
    }
    seen.delete(path);
    seen.set(path, s);
    if (seen.size > SEEN_MAX) seen.delete(seen.keys().next().value as string);
    // the unfinished tail counts too when it already parses (a transcript whose last line has no newline yet)
    const tail = s.carry.length ? sessionWrittenFiles(s.carry.toString("utf8")) : [];
    return [...new Set([...s.files, ...tail])];
  } finally {
    closeSync(fd);
  }
}

const TOOL_USE = Buffer.from('"tool_use"');

/** Only the lines of `buf[0, end)` that carry a tool call, decoded - the rest of a long transcript is never turned into a
 *  string (the whole 18 MB decoded cost about a second on a cold Stop hook). */
function toolLines(buf: Buffer, end: number): string {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = buf.indexOf(TOOL_USE, from);
    if (at < 0 || at >= end) break;
    const start = buf.lastIndexOf(0x0a, at) + 1;
    let stop = buf.indexOf(0x0a, at);
    if (stop < 0 || stop > end) stop = end;
    out.push(buf.toString("utf8", start, stop));
    from = stop + 1;
  }
  return out.join("\n");
}

/** Forget what was read (tests). */
export function forgetSessionFiles(): void {
  seen.clear();
}

// literal pathspecs: a file named `a[1].ts` is that file, not a pattern
const git = (root: string, args: string[], input?: string, timeout = 60_000): string =>
  String(
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
      windowsHide: true,
      timeout,
      // check-ignore refuses the literal magic; it reads its paths from stdin, which are taken as they are anyway
      env: args.includes("check-ignore") ? process.env : { ...process.env, GIT_LITERAL_PATHSPECS: "1" },
      ...(input === undefined ? {} : { input }),
    }),
  ).trimEnd();

/** One spelling per path: git prints the long form, a tool may hold an 8.3 short one (`HUY~1.NGU`) — compared raw, every
 *  file of the session would look outside the repo. A deleted file has no real path: its folder is resolved instead. */
function canon(p: string): string {
  try {
    return realpathSync.native(p);
  } catch {
    try {
      return join(realpathSync.native(dirname(p)), basename(p));
    } catch {
      return resolve(p);
    }
  }
}

/**
 * The line endings the host's git checked the clone out with. In the container git has no core.autocrlf, so on a Windows
 * drive every text file without an `eol` attribute (CRLF on disk, LF in git) reads as wholly changed - measured 2026-11-09:
 * LICENSE 199/199 - and a commit from there would store the CR bytes. A clone whose host path is a Windows drive is read
 * with core.autocrlf=true; natively, git's own setting stands.
 */
export function crlfArgs(top: string, platform: string = process.platform): string[] {
  if (platform === "win32") return [];
  return /^[A-Za-z]:/.test(toHostPath(top)) ? ["-c", "core.autocrlf=true"] : [];
}

const sameFile =(a: string, b: string): boolean => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);

export interface AutoCommitResult {
  committed: boolean;
  /** the commit was handed to a detached process (`background`); its result lands in logs/auto-commit.log */
  started?: boolean;
  lines: number;
  files: string[];
  /** why nothing was committed, or the commit's subject */
  note: string;
}

/**
 * Measure, and commit when over the limit. `root` is the repo the session runs in; null when there is nothing to do (no
 * git, nothing of this session uncommitted). Never throws.
 */
export function autoCommit(
  root: string,
  transcript: string | string[],
  limit = AUTO_COMMIT_LINES,
  opts: { background?: boolean } = {},
): AutoCommitResult | null {
  try {
    // the session may run in a subfolder; outside any git tree rev-parse throws ⇒ null below
    const top = canon(git(root, ["rev-parse", "--show-toplevel"]));
    const dirs = new Map<string, string>();
    const eol = crlfArgs(top);
    const rel = (hostFile: string): string | null => {
      // the transcript names host paths; in the container they sit under the mounts (identity on a native install)
      const f = toLocalPath(hostFile);
      const abs = isAbsolute(f) ? f : resolve(root, f);
      const dir = dirname(abs);
      let real = dirs.get(dir);
      if (real === undefined) dirs.set(dir, (real = canon(dir)));
      const r = relative(top, join(real, basename(abs))).replace(/\\/g, "/");
      return r && !r.startsWith("..") && !isAbsolute(r) ? r : null;
    };
    const listed = typeof transcript === "string" ? sessionWrittenFiles(transcript) : transcript;
    // a one-use approval flag (.allow-*) or the guard's own state (.seen.json) is never work to commit, wherever it sits: a
    // flag that reached git would travel to the other machine by pull and let an action through there that nobody approved
    // (23/11: the second machine's auto-commit staged docs/hooks/.allow-outside once 4.19.23 had removed that folder's .gitignore)
    const written = [...new Set(listed.map(rel).filter((x): x is string => Boolean(x) && !HARNESS_STATE_FILE.test(x as string)))];
    if (!written.length) return null;
    // the index alone says which are tracked (no stat, no hashing); the rest that exist are untracked unless ignored
    const inIndex = git(top, [...eol, "ls-files", "-z", "--", ...written]).split("\0").filter(Boolean);
    const isTracked = (w: string) => inIndex.some((t) => sameFile(t, w));
    const isFile = (w: string) => {
      const p = join(top, w);
      return existsSync(p) && statSync(p).isFile();
    };
    const fresh = written.filter((w) => !isTracked(w) && isFile(w));
    let ignored: string[] = [];
    if (fresh.length) {
      try {
        ignored = git(top, [...eol, "check-ignore", "-z", "--stdin"], fresh.join("\0") + "\0").split("\0").filter(Boolean);
      } catch (e) {
        if ((e as { status?: number }).status !== 1) throw e; // 1 = none of them is ignored
      }
    }
    const untracked = fresh.filter((w) => !ignored.some((i) => sameFile(i, w)));
    // the set copies of a store part this session wrote: what differs below, and their new files here
    const copies = setCopies(top, written);
    if (copies.length) {
      const fresh2 = git(top, [...eol, "ls-files", "--others", "--exclude-standard", "-z", "--", ...copies]).split("\0").filter(Boolean);
      for (const f of fresh2) if (!untracked.some((u) => sameFile(u, f))) untracked.push(f);
    }
    // tracked, or gone from the disk (a deletion): what differs from HEAD, per file. -z keeps odd names unquoted.
    // Plumbing diff-index, not `git diff`: the porcelain refreshes and rewrites the index under index.lock (even with
    // GIT_OPTIONAL_LOCKS=0), and a daemon stopped mid-call left that lock behind, blocking every git command on the host.
    // Only add/commit below take the lock.
    const others = [...written.filter((w) => !fresh.includes(w)), ...copies];
    const changed: string[] = [];
    let lines = 0;
    if (others.length) {
      const out = git(top, [...eol, "diff-index", "--numstat", "--no-renames", "-z", "HEAD", "--", ...others]);
      for (const rec of out.split("\0").filter(Boolean)) {
        const [a, d, path] = rec.split("\t");
        if (!path || changed.includes(path)) continue;
        changed.push(path);
        lines += (Number(a) || 0) + (Number(d) || 0); // a binary file reads "-": counted as 0
      }
    }
    for (const w of untracked) lines += readFileSync(join(top, w), "utf8").split("\n").length;
    const files = [...changed, ...untracked];
    if (!files.length) return null;
    if (limit > 0 && lines <= limit) return { committed: false, lines, files, note: `under the limit (${lines} ≤ ${limit})` };
    const subject = `Auto-commit: this session's work at the end of a turn (${lines} lines, ${files.length} file(s))`;
    const body = files.slice(0, 30).map((f) => `- ${f}`).join("\n") + (files.length > 30 ? `\n- … ${files.length - 30} more` : "");
    if (opts.background) {
      // The commit runs the repo's own hooks, and they may take long: the DW's pre-commit syncs its registers against the
      // warehouse (measured 26/11 18:29Z: the Stop hook cut at its 50 s ceiling in step "auto-commit: git", no commit made).
      // Measuring stays here (~0.5 s); add + commit go to a detached process with no hook ceiling.
      if (existsSync(join(top, ".git", "index.lock"))) return { committed: false, lines, files, note: "a commit is already running" };
      const job = join(tmpdir(), `zemory-autocommit-${process.pid}-${Date.now().toString(36)}.json`);
      writeFileSync(job, JSON.stringify({ top, eol, files, subject, body }));
      spawn(process.execPath, [fileURLToPath(import.meta.url), BG_FLAG, job], { detached: true, stdio: "ignore", windowsHide: true }).unref();
      return { committed: false, started: true, lines, files, note: subject };
    }
    const r = commitNow(top, eol, files, subject, body);
    return { ...r, lines, files };
  } catch {
    return null; // fail-open — a convenience must never break the end of a turn
  }
}

/** git add + commit of exactly these files, through the repo's own hooks (never --no-verify). */
function commitNow(top: string, eol: string[], files: string[], subject: string, body: string, timeout = 60_000): { committed: boolean; note: string } {
  try {
    git(top, [...eol, "add", "--", ...files], undefined, timeout);
    // `--only` with pathspecs: exactly these files, whatever else sits in the index
    git(top, [...eol, "commit", "--only", "-m", subject, "-m", body, "--", ...files], undefined, timeout);
  } catch (e) {
    const err = e as { stderr?: unknown; stdout?: unknown; message?: string };
    const why = (String(err.stderr ?? "") + String(err.stdout ?? "")).trim().split(/\r?\n/).slice(-3).join(" | ") || err.message || "git failed";
    return { committed: false, note: `commit refused: ${why.slice(0, 300)}` };
  }
  return { committed: true, note: subject };
}

const BG_FLAG = "--zemory-auto-commit";
const BG_RESULT = "zemory-auto-commit.json";
const gitDir = (top: string): string => resolve(top, git(top, ["rev-parse", "--git-dir"]));

/** The outcome of the last background commit in this repo, said once and then forgotten: "" when there is none. A refusal
 *  (the secret latch) must reach the person even though the commit ran after the turn had ended. Never throws. */
export function takeBackgroundResult(root: string): string {
  try {
    const top = canon(git(root, ["rev-parse", "--show-toplevel"]));
    const f = join(gitDir(top), BG_RESULT);
    if (!existsSync(f)) return "";
    const r = JSON.parse(readFileSync(f, "utf8")) as { committed: boolean; note: string; lines: string; files: number };
    rmSync(f, { force: true });
    return r.committed
      ? `[zemory] The background auto-commit landed locally, not pushed: ${r.lines} line(s) in ${r.files} file(s). Undo with \`git reset --soft HEAD~1\` while it is the last commit.`
      : `[zemory] The background auto-commit of ${r.files} file(s) was refused — ${r.note.replace(/^commit refused: /, "")}`;
  } catch {
    return "";
  }
}
/** How long a background commit may run: the repo's hooks (a register sync, an LFS upload) set the pace, not the turn. */
const BG_TIMEOUT_MS = 15 * 60_000;

/** The detached half: run the job file, delete it, append one line to `logs/auto-commit.log` of the memory folder. */
async function runBackgroundJob(job: string): Promise<void> {
  let line: Record<string, unknown> = { at: new Date().toISOString(), job };
  try {
    const j = JSON.parse(readFileSync(job, "utf8")) as { top: string; eol: string[]; files: string[]; subject: string; body: string };
    rmSync(job, { force: true });
    const t0 = Date.now();
    const r = commitNow(j.top, j.eol, j.files, j.subject, j.body, BG_TIMEOUT_MS);
    line = { at: new Date().toISOString(), repo: j.top, files: j.files.length, ms: Date.now() - t0, committed: r.committed, note: r.note };
    // the next Stop hook of any session in this repo says it to the person (takeBackgroundResult)
    try {
      writeFileSync(join(gitDir(j.top), BG_RESULT), JSON.stringify({ ...r, lines: j.subject.match(/\((\d+) lines/)?.[1] ?? "?", files: j.files.length }));
    } catch {
      /* no result file: the log still has it */
    }
  } catch (e) {
    line.error = e instanceof Error ? e.message : String(e);
  }
  try {
    const { currentMemoryDir } = await import("../memory/db.js");
    const dir = join(currentMemoryDir(), "logs");
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, "auto-commit.log"), JSON.stringify(line) + "\n");
  } catch {
    /* the log is evidence, never a reason to fail */
  }
}

if (process.argv[2] === BG_FLAG && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void runBackgroundJob(process.argv[3] ?? "");
}
