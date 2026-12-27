// Changelog retention — FILE-BASED (the .md is the source, FILE WINS). When
// 06_CHANGES.md grows past the threshold, the OLDEST entries are moved verbatim
// into docs/archive/05_CHANGES.md (cold storage, OUTSIDE the per-session
// read), keeping the newest in place. The search index is then reseeded from the
// trimmed source. No DB→md render, no second source of truth.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { writeFileAtomic } from "../util/fs-atomic.js";
import { readTextFile } from "../util/read-text.js";
import { basename, dirname, join, relative } from "node:path";
import { harnessPaths, ledgerFile } from "../core/config.js";
import { currentMemoryDb } from "../memory/db.js";
import type { Context } from "../core/types.js";
import { importChangelog } from "./changelog.js";
import { importDoc } from "./plan.js";
import { relinkFrom } from "./relink.js";

/**
 * `dryRun` = COUNT and return, write NOT a single byte (does not touch the ledger file, does not touch archive,
 * no reindex). Added 2026-08-22: `zemory archive` previously **took no arguments at all**, so
 * `--help`/`--dry-run` were silently ignored and the command RAN FOR REAL — a trap sprung exactly twice in one session
 * (`--help` moved 5 entries + 6 items · `--dry-run` printed "moved 2…" and then really moved them). A command that MOVES CONTENT
 * between two files must have a PREVIEW path, and unknown flags must be REFUSED (see `cmdArchive`).
 */
export interface ArchiveOptions {
  dryRun?: boolean;
}

export interface ArchiveResult {
  moved: number;
  activeLines: number;
  archivePath: string | null;
  /** Why nothing moved. "short" = file still under the threshold (normal, nothing to do).
   *  "no-entries" = the file IS over the threshold but no dated headings were recognised,
   *  i.e. the headings do not match DATED_HEAD. Reporting both as "under threshold" sent a
   *  real investigation down the wrong path (DuAnA, 2026-08-05): the file was 947 lines
   *  against a 400 threshold and the caller was told it was under it. */
  skipped?: "short" | "no-entries";
  /** 05_TODO only — blocks that LOOK closed but were deliberately NOT moved, with the reason.
   *  `archive` must never answer "nothing to do" in silence while the ledger still holds them. */
  flagged?: TodoFlag[];
  /** 05_TODO only — hand-off headings ("BÀN GIAO" / "PHIÊN SAU ĐỌC TRƯỚC" / "hand-off") still in the
   *  ledger. More than one means older sessions' hand-offs were never closed (_DB_Warehouse
   *  2026-10-04: 10+ of them since 09-11). */
  handoffs?: number;
}

export interface TodoFlag {
  /** 1-based line in 05_TODO.md. */
  line: number;
  text: string;
  reason: "check-mark-only" | "has-open-items";
}

const FENCE = /^[ \t]*(```|~~~)/;
const DATED_HEAD = /^## \[[^\]]+\]/;

const ARCHIVE_INTRO =
  "<!-- Changelog ARCHIVE — old entries cut out of 06_CHANGES.md. OUTSIDE what every session reads; looked up when needed. -->\n# Change Log — Archive\n\n";

/** WRITE AS YOU READ (`02_RULES §Rules when WRITING`): bring EVERY line break to the EOL of the SOURCE file.
 *
 *  Needed because the archive file is assembled from three pieces with different EOLs: the cut-out part (`join(eol)` — right),
 *  the INTRO constants above (hard-embedded LF, 3 places per constant), and the joiner `"\n" + prevBody`. On a
 *  CRLF repo, the result is a MIXED-EOL file — a few LF lines in the middle of a CRLF file.
 *  Measured 2026-09-04 on `KhoDuLieuTrungTam` (47 .md files: 15 CRLF / 32 LF): one write that
 *  flipped the EOL of a whole file was enough for `git diff` to report 255/251 lines while the real change was 3 — the real change
 *  drowned in noise and line-by-line blame was wiped out. This is a small version of that same bug.
 *  Follow the SOURCE file, not the archive file: a family of two files goes with one style, and the source
 *  is what people read every session.                                                                */
function toEol(text: string, eol: string): string {
  return eol === "\r\n" ? text.replace(/\r?\n/g, "\r\n") : text.replace(/\r\n/g, "\n");
}

/** Line indices where dated changelog entries begin (fence-aware; file order = newest first). */
function entryHeads(lines: string[]): number[] {
  const heads: number[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (FENCE.test(lines[i])) {
      inFence = !inFence;
      continue;
    }
    if (!inFence && DATED_HEAD.test(lines[i])) heads.push(i);
  }
  return heads;
}

/** Where the rollback copies live: `attic/harness-bak/` in the project, i.e. OUTSIDE
 *  `docs/` — the layer already declared for superseded material, and not part of the
 *  per-session read set. */
function bakDir(ctx: Context): string {
  return join(ctx.projectRoot, "attic", "harness-bak");
}

/** The rollback copy for a ledger about to be cut, or none when git already holds these exact bytes (tracked, no change
 *  against HEAD): `git restore` undoes the cut then, and a .bak is only an untracked file someone must clear (a department repo
 *  26/11). A ledger out of git (gitignored, no repo, no git on the machine) keeps its .bak - it has no other way back. */
function ledgerBackup(ctx: Context, file: string): string | undefined {
  try {
    const run = (args: string[]) =>
      spawnSync("git", ["-C", dirname(file), ...args], { encoding: "utf8", windowsHide: true, timeout: 10_000 });
    const tracked = run(["ls-files", "--error-unmatch", "--", basename(file)]);
    if (tracked.status !== 0) return bakDir(ctx);
    const same = run(["diff", "--quiet", "HEAD", "--", basename(file)]);
    return same.status === 0 ? undefined : bakDir(ctx);
  } catch {
    return bakDir(ctx);
  }
}


const TODO_INTRO =
  "<!-- TODO ARCHIVE — FINISHED items cut out of 05_TODO.md. OUTSIDE what every session reads; looked up when needed. -->\n# TODO — Archive\n\n";

/* Status mark of a backlog item. `✅` is accepted ON A PAR with `[x]` (2026-08-21): the repo's real writing
 * convention uses `- ✅ **…**` for closed items — measured at session close: **0 `[x]` items / 59
 * `✅` items**, so `archive` had never picked up anything and `05_TODO` bloated to 2,327 lines. Exactly the illness
 * "107 finished items taking 46% of the file" this mechanism was born to treat — it only treated the branch no one
 * used. The ledger said one thing and the code another, and here the code is what must follow the writing convention. */
/*
 * WHAT THE MACHINE MOVES — decided 2026-10-04 after a first attempt moved OPEN work.
 *
 * Moved (explicit, unambiguous):  `- [x]` · `* [x]` · `- ✅` (bullets, since 2026-08-21) ·
 *   `1. [x]` / `1) [x]` (numbered) · a heading `## [x] …` (the whole section, up to the next
 *   heading of the same or a higher level).
 * NOT moved, only REPORTED (`flagged`):
 *   · a numbered `1. ✅` or a heading `## ✅` — this repo uses ✅ as a status DECORATION on items
 *     that still carry open debts (measured on its own ledger: "0. ✅ … LAYER BUILT" whose body
 *     lists "🔴 … still owed"). The 2026-08-23 decision (commit 859fe20) kept `## ✅` out on purpose;
 *   · any closed block that still contains an open item (`[ ]` / `[~]`).
 * Block end: the next heading, a `>` block, or ANY list line (bullet or numbered, marked or not)
 *   at the same or a shallower indent. The first attempt stopped only at MARKED items, so a
 *   closed "2. ✅" swallowed the open "3. …" right after it.
 */
const LIST = /^(\s*)(?:[-*]|\d+[.)])\s/;
const ITEM = /^(\s*)(?:([-*])|\d+[.)])\s*(?:\[([x ~])\]|(✅))/;
const CLOSED_HEAD = /^(#{2,6})\s+\[x\]/;
const CHECK_HEAD = /^(#{2,6})\s+✅/;
const ANY_HEAD = /^(#{1,6})\s/;
// Hand-off headings as repos really write them (_DB_Warehouse 2026-10-04: `▶ PHIÊN SAU ĐỌC KHỐI NÀY TRƯỚC`,
// "🔴 PHIÊN SAU BẮT ĐẦU TỪ ĐÂY", "BÀN GIAO …" — the first pattern only knew "PHIÊN SAU ĐỌC TRƯỚC" and counted 2 of 10+).
// Levels 1–3 only: a "#### BÀN GIAO" nested inside another hand-off is part of it, not a second one.
const HANDOFF_HEAD = /^#{1,3}\s.*(BÀN GIAO|PHIÊN SAU|hand-?off)/i;

/** A list line the machine treats as CLOSED (moves it). */
function closedItem(line: string): boolean {
  const m = ITEM.exec(line);
  if (!m) return false;
  return m[3] === "x" || (m[4] === "✅" && m[2] !== undefined);
}
/** A list line that is still OPEN work. */
function openItem(line: string): boolean {
  const m = ITEM.exec(line);
  return !!m && (m[3] === " " || m[3] === "~");
}

/**
 * Is a line a CLOSED backlog item that the machine will move. Exported so `validate` SHARES this function
 * instead of keeping its own pattern — exactly that bug happened and stayed silent throughout: the 2026-08-21 fix taught `archive`
 * to understand `✅`, but left `validate.closedItems()` with the `[x]`-only pattern (measured 2026-08-23: 7 `✅` items,
 * `closedItems()` returned 0). One fact, one home (constitution article 3).
 */
export function isClosedItemLine(line: string): boolean {
  return CLOSED_HEAD.test(line) || closedItem(line);
}

export interface TodoPlan {
  /** Line ranges [start, end) to move. */
  moves: Array<{ start: number; end: number }>;
  flagged: TodoFlag[];
  handoffs: number;
}

/** Pure: decide what `archive` would move out of 05_TODO and what it must only report. */
export function planTodo(lines: string[]): TodoPlan {
  const moves: TodoPlan["moves"] = [];
  const flagged: TodoFlag[] = [];
  let handoffs = 0;
  // fence state per line, computed once
  const fenced: boolean[] = [];
  let inFence = false;
  for (const l of lines) {
    if (FENCE.test(l)) {
      fenced.push(true);
      inFence = !inFence;
      continue;
    }
    fenced.push(inFence);
  }
  const headingEnd = (i: number, level: number): number => {
    let j = i + 1;
    for (; j < lines.length; j++) {
      const hm = fenced[j] ? null : ANY_HEAD.exec(lines[j]);
      if (hm && hm[1].length <= level) break;
    }
    return j;
  };
  // An item ends at a heading, a quote, a list line at its own level or above, or a paragraph at its own level or above
  // after a blank line - prose of the file, not part of the item (a department repo 26/11: the two closing paragraphs of 04_TODO went
  // to the archive with the closed item above them). A line right under the item, with no blank between, is still its
  // lazy continuation.
  const itemEnd = (i: number, indent: number): number => {
    let j = i + 1;
    let blank = false;
    for (; j < lines.length; j++) {
      if (fenced[j]) continue;
      const n = lines[j];
      if (ANY_HEAD.test(n) || /^>/.test(n)) break;
      const lm = LIST.exec(n);
      if (lm && lm[1].length <= indent) break;
      if (!n.trim()) {
        blank = true;
        continue;
      }
      if (blank && /^\s*/.exec(n)![0].length <= indent) break;
      blank = false;
    }
    return j;
  };
  const hasOpen = (s: number, e: number): boolean => {
    for (let k = s + 1; k < e; k++) if (!fenced[k] && openItem(lines[k])) return true;
    return false;
  };
  const flag = (i: number, reason: TodoFlag["reason"]): void => {
    flagged.push({ line: i + 1, text: lines[i].trim().slice(0, 120), reason });
  };
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    if (fenced[i]) {
      i++;
      continue;
    }
    if (HANDOFF_HEAD.test(line)) handoffs++;
    const ch = CLOSED_HEAD.exec(line);
    if (ch) {
      const end = headingEnd(i, ch[1].length);
      if (hasOpen(i, end)) flag(i, "has-open-items");
      else moves.push({ start: i, end });
      // HANDOFF headings inside a moved section still count as handled; skip past it either way
      i = end;
      continue;
    }
    if (CHECK_HEAD.test(line)) {
      flag(i, "check-mark-only");
      i++;
      continue;
    }
    const m = ITEM.exec(line);
    if (m && (closedItem(line) || m[4] === "✅")) {
      const end = itemEnd(i, m[1].length);
      if (!closedItem(line)) flag(i, "check-mark-only");
      else if (hasOpen(i, end)) flag(i, "has-open-items");
      else {
        moves.push({ start: i, end });
        i = end;
        continue;
      }
    }
    i++;
  }
  return { moves, flagged, handoffs };
}

/** Move every CLOSED item (`[x]`) — with its continuation lines — out of 05_TODO.md
 *  into docs/archive/04_TODO.md, keeping open (`[ ]`) and in-progress (`[~]`)
 *  items plus all headings and narrative in place. Unconditional: no threshold.
 *
 *  Why unconditional: the backlog's own header has always read "done → write it into
 *  06_CHANGES.md and delete it from here", so a closed item is misplaced the moment it closes.
 *  Nothing enforced that, and by 2026-07-29 the count had reached 107 items = 46% of
 *  the file, re-read into context every session. A size threshold is the wrong gate for
 *  a correctness rule — the give-away was the byte threshold firing with nothing to move.
 *
 *  Why per ITEM and not per section (measured 2026-07-28): only 3 of 19 sections were
 *  fully closed = 18/442 lines (4%), because real sections mix done and open work.
 *
 *  Both tiers are reindexed here, so a moved item is searchable immediately rather than
 *  whenever someone next remembers to run `reindex`. */
export function archiveTodo(ctx: Context, dbPath: string, opts: ArchiveOptions = {}): ArchiveResult {
  // dbPath is REQUIRED, deliberately — it used to default to currentMemoryDb(), and on
  // 2026-07-29 a .mjs test that forgot the argument wrote 20 doc + 48 section rows for
  // temp-dir project roots straight into the live database. TypeScript cannot protect a
  // JS caller (a missing arg arrives as undefined), so the check is at runtime: loud
  // failure beats silently writing to production.
  if (!dbPath) throw new Error("archiveTodo: dbPath is required (pass currentMemoryDb() explicitly)");
  const mainPath = harnessPaths(ctx).todo;
  if (!existsSync(mainPath)) return { moved: 0, activeLines: 0, archivePath: null };

  const text = readTextFile(mainPath);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);

  // NO threshold. The backlog's own header has always said "done → write it into
  // 06_CHANGES.md and delete it from here", so a closed item is out of place the moment it is
  // closed — file size has nothing to do with it. Gating on a threshold is what let
  // 107 of them pile up to 46% of the file; and the byte threshold was firing anyway
  // with nothing to move, which is the tell that it was measuring the wrong thing.
  const plan = planTodo(lines);
  const closed = plan.moves;
  const report = { flagged: plan.flagged, handoffs: plan.handoffs };
  if (closed.length === 0) return { moved: 0, activeLines: lines.length, archivePath: null, ...report };

  const drop = new Set<number>();
  for (const b of closed) for (let i = b.start; i < b.end; i++) drop.add(i);
  const keptText = lines.filter((_, i) => !drop.has(i)).join(eol).replace(/\s+$/, "") + eol;
  const archivePath = archiveOf(harnessPaths(ctx).archive, mainPath, "todo");
  const movedText =
    relinkFrom(closed.map((b) => lines.slice(b.start, b.end).join(eol)).join(eol).replace(/\s+$/, ""), dirname(mainPath), dirname(archivePath)) + "\n";
  // PREVIEW: return the NUMBERS without writing anything. The lock sits here (after counting, before the first byte)
  // rather than in the CLI — so every caller of `archiveTodo` gets a preview path, not just the CLI.
  if (opts.dryRun) {
    const kept = lines.filter((_, i) => !drop.has(i)).join(eol).replace(/\s+$/, "") + eol;
    return { moved: closed.length, activeLines: kept.split(/\r?\n/).length, archivePath, ...report };
  }
  mkdirSync(dirname(archivePath), { recursive: true });
  const prev = existsSync(archivePath) ? readTextFile(archivePath) : "";
  const prevBody = prev.startsWith(TODO_INTRO) ? prev.slice(TODO_INTRO.length) : prev;
  writeFileAtomic(archivePath, toEol(TODO_INTRO + movedText + (prevBody.trim() ? "\n" + prevBody : ""), eol));
  // Truncating the SOURCE backlog is destructive — keep a .bak so it can be undone.
  // It goes to attic/, NOT next to the file: docs/agent/ is the folder the agent is told
  // to read in full, so a .bak parked there reads as stray rubbish (it was mistaken for
  // exactly that, twice).
  writeFileAtomic(mainPath, keptText, { backupDir: ledgerBackup(ctx, mainPath) });

  // Reindex BOTH tiers immediately, same as archiveChanges. Without this the moved
  // items are only searchable after someone remembers to run `reindex` — and "someone
  // remembers" is exactly the failure mode this whole thread has been unpicking.
  // The path written into the index must be the REAL path of this repo, not the constant `docs/agent`:
  // a repo that puts its harness in `harness/` while the index records `docs/agent/05_TODO.md` makes every later lookup
  // point at a file that does not exist (exactly the `LEGACY_RENAME` class of bug once paid for — moving a file
  // without moving its index row).
  // The OS separator, NOT normalised to posix — it must match the form `reindex` writes, otherwise
  // one file gets two index rows (see the note in `cmdReindex`).
  const rel = (p: string) => relative(ctx.projectRoot, p);
  importDoc(mainPath, rel(mainPath), ctx.hostRoot ?? ctx.projectRoot, "agent", dbPath);
  importDoc(archivePath, rel(archivePath), ctx.hostRoot ?? ctx.projectRoot, "agent-archive", dbPath);
  return { moved: closed.length, activeLines: keptText.split(/\r?\n/).length, archivePath, ...report };
}

/** Trim 06_CHANGES.md when it grows past the threshold: move the OLDEST entries
 *  to docs/archive/05_CHANGES.md (links relinked), keep the newest in place. */
export function archiveChanges(
  ctx: Context,
  dbPath: string = currentMemoryDb(),
  opts: ArchiveOptions = {},
): ArchiveResult {
  const mainPath = harnessPaths(ctx).changes;
  if (!existsSync(mainPath)) return { moved: 0, activeLines: 0, archivePath: null };
  const threshold = ctx.config.thresholds?.changes_lines ?? 400;
  const keep = ctx.config.thresholds?.changes_keep ?? Math.round(threshold * 0.6);

  const text = readTextFile(mainPath);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const heads = entryHeads(lines);
  // Two different reasons to do nothing — keep them apart so the caller can say WHICH.
  if (lines.length <= threshold) {
    return { moved: 0, activeLines: lines.length, archivePath: null, skipped: "short" };
  }
  if (heads.length <= 1) {
    return { moved: 0, activeLines: lines.length, archivePath: null, skipped: "no-entries" };
  }

  // Kept region for the k newest entries spans lines [0, heads[k]). Keep the most
  // entries whose region stays <= keep lines (always keep at least 1).
  let k = 1;
  for (let i = heads.length - 1; i >= 1; i--) {
    if (heads[i] <= keep) {
      k = i;
      break;
    }
  }
  const splitLine = heads[k];
  const keptText = lines.slice(0, splitLine).join(eol).replace(/\s+$/, "") + eol;
  const moved = heads.length - k;

  // Prepend the moved block (newest-of-moved on top) to the archive file.
  const archivePath = archiveOf(harnessPaths(ctx).archive, mainPath, "changes");
  // PREVIEW (see `ArchiveOptions`): stop once counted, write no byte.
  if (opts.dryRun) return { moved, activeLines: keptText.split(/\r?\n/).length, archivePath };
  mkdirSync(dirname(archivePath), { recursive: true });
  const prev = existsSync(archivePath) ? readTextFile(archivePath) : "";
  const prevBody = prev.startsWith(ARCHIVE_INTRO) ? prev.slice(ARCHIVE_INTRO.length) : prev;
  const movedText = notYetArchived(lines.slice(splitLine), prevBody, (t) => relinkFrom(t, dirname(mainPath), dirname(archivePath)));
  const body = movedText ? movedText + "\n" + (prevBody.trim() ? "\n" + prevBody : "") : prevBody;
  writeFileAtomic(archivePath, toEol(ARCHIVE_INTRO + body, eol));
  // backup: this is a DESTRUCTIVE operation (truncates the changelog SOURCE) — keep a .bak to roll back,
  // but put it in attic/ rather than next to the file (see bakDir).
  writeFileAtomic(mainPath, keptText, { backupDir: ledgerBackup(ctx, mainPath) });

  // Reseed BOTH tiers from their source files (FILE WINS): the trimmed active file,
  // and the archive that just grew. Without the second call the moved entries fall
  // out of the index entirely — they stop being searchable the moment they are
  // archived, which defeats the point of keeping them.
  importChangelog(mainPath, ctx.hostRoot ?? ctx.projectRoot, dbPath, { replace: true });
  importChangelog(archivePath, ctx.hostRoot ?? ctx.projectRoot, dbPath, { replace: true, archived: true });
  return { moved, activeLines: keptText.split(/\r?\n/).length, archivePath };
}

/**
 * The moved entries the archive does not hold yet, relinked and joined (newest first, as they stood). An entry whose
 * text already stands in the archive word for word is left out: measured 2026-11-21 on the PC, the laptop had archived
 * 13 entries, the archive reached the PC by git while the PC's active file still held them, and the PC's archive run
 * copied all 13 in again - validate then reported 13 duplicate keys. Same key with OTHER text is still copied (both
 * kept, validate names the clash): dropping a different text would lose it.
 */
export function notYetArchived(movedLines: string[], archiveBody: string, relink: (t: string) => string): string {
  const have = archiveBody.replace(/\r\n/g, "\n");
  const heads = entryHeads(movedLines);
  const starts = heads.length && heads[0] === 0 ? heads : [0, ...heads];
  const out: string[] = [];
  for (let i = 0; i < starts.length; i++) {
    const entry = relink(movedLines.slice(starts[i], starts[i + 1] ?? movedLines.length).join("\n").replace(/\s+$/, ""));
    if (entry && !have.includes(entry)) out.push(entry);
  }
  return out.join("\n\n");
}

/** The archive file of a ledger: the one the archive folder already has (under any name the ledger has had), else the
 *  ledger's own name — so a repo on 05_TODO.md archives into archive/05_TODO.md, a repo on 04_TODO.md into 04_TODO.md. */
function archiveOf(archiveDir: string, ledger: string, kind: "todo" | "changes"): string {
  const existing = ledgerFile(archiveDir, kind);
  return existsSync(existing) ? existing : join(archiveDir, basename(ledger));
}
