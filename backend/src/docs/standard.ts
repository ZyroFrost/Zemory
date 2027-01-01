// plan/26 — carry a standard REVISION into a repo that already has the file.
//
// The gap this fills: `zemory sync` gap-fills MISSING files and never overwrites an existing one
// (adopt.ts), and `/harness-updates` counts missing files rather than comparing content. So a repo
// that adopted the harness in July keeps July's text forever, and nothing ever says so. Measured
// 2026-09-18 across 18 linked repos: nine are SHORTER than the current template (one by 63 lines)
// and four are LONGER because someone added their own sections — which is exactly why a blind
// overwrite is not an option.
//
// This module only ever READS. Writing is a separate step with its own permission gate.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { templateDir } from "./adopt.js";
import { harnessPathsAt } from "../core/config.js";
import { projectProfile, selfRepoRoot } from "../projects.js";
import { gitTexts } from "../util/git-texts.js"; import { samePlace } from "../util/hostpath.js";

/**
 * Files the revision mechanism carries — only text that is genuinely SHARED across projects.
 *
 * Deliberately absent, and each for its own reason:
 *  · `01_CONSTITUTION.md` — per-app by definition. The file itself says "one copy per app, like
 *    one constitution per country", and only the user may change it. Measured 2026-09-18 across 16 repos:
 *    it differs from the template by 13 to 146 lines EVERYWHERE, which is the design working, not
 *    drift. Carrying it would overwrite somebody's constitution.
 *  · `04_SKILLS.md` — the registry of THAT repo's skills, so its content is per-repo too.
 *  · `05_TODO` / `06_CHANGES` — the repo's own backlog and history (plan/26 §8).
 *  · `CLAUDE.md` — a one-line `@AGENTS.md` import with nothing to revise.
 */
export const CARRIED = ["AGENTS.md", "02_RULES.md", "03_STRUCTURE.md"] as const;

const MARK = /<!--\s*zemory-standard:\s*(\d{4}-\d{2}-\d{2})\s*-->\s*$/;

/** The revision stamp a file carries, or null when it predates stamping. */
export function stampOf(text: string): string | null {
  const m = MARK.exec(text);
  return m ? m[1] : null;
}

export type FileVerdict = {
  file: string;
  /** current — repo already on the template's revision
   *  clean   — repo file matches the template AT ITS OWN STAMP, so replacing is lossless
   *  local   — repo edited the file; a merge is needed, not a replace
   *  unknown — no stamp, or the base cannot be recovered ⇒ propose only, never write
   *  absent  — the repo does not have this file at all (that is `sync`'s job, not this one) */
  verdict: "current" | "clean" | "local" | "unknown" | "absent";
  repoStamp: string | null;
  tplStamp: string | null;
  /** lines the repo changed away from its own base (only meaningful for `local`) */
  localLines?: number;
  /** lines the standard changed since the repo's base */
  standardLines?: number;
  reason?: string;
};


/**
 * `adopt.ts` replaces `<PROJECT>` with the repo name when copying, so a file in a repo is NEVER byte-identical
 * to the template. Every comparison — and every WRITE — must replace exactly the same way, otherwise:
 *   · comparison: 0/85 files matched any historical version (measured 2026-09-18) ⇒ everything falls into "not concluded";
 *   · write: writes the literal `<PROJECT>` into someone's repo.
 */
function withProject(text: string, root: string): string {
  return text.replace(/<PROJECT>/g, basename(root));
}

/** Where a carried file sits inside a harness. AGENTS.md is at the repo root; the rest under agent/. */
function repoPathOf(root: string, file: string): string {
  return file === "AGENTS.md" ? join(root, "AGENTS.md") : join(harnessPathsAt(root).agent, file);
}

function tplPathOf(profile: "app" | "non-app", file: string): string {
  const base = templateDir(profile);
  return file === "AGENTS.md" ? join(base, "AGENTS.md") : join(base, "agent", file);
}

function tplRel(profile: "app" | "non-app", file: string): string {
  // the old templates live in attic/legacy-templates since the sets replaced them (plan/28 §0p F); `git log --follow`
  // walks back through the move to their history under docs_template/
  const dir = `attic/legacy-templates/${profile === "non-app" ? "03_nonapp" : "05_app"}`;
  return (file === "AGENTS.md" ? `${dir}/AGENTS.md` : `${dir}/agent/${file}`);
}

type Rev = { sha: string; date: string; path: string };
const histCache = new Map<string, Rev[]>();
const textCache = new Map<string, string | null>();

/**
 * Every version of a template file in zemory's git history, NEWEST first, **following renames too**.
 *
 * 🔴 `--follow` is mandatory: the template set changed paths when the bundles were split, and the first version of the base-lookup function used
 * `git rev-list -- <current path>` so every base BEFORE the rename looked up empty — exactly the repos
 * that took the harness earliest, i.e. the repos that drifted the most.
 */
export function templateHistory(profile: "app" | "non-app", file: string): Rev[] {
  // Both the current place and the place before the move into attic/ (plan/28 §0p F): `--follow` only walks back through
  // a move once it is committed, so the old path is asked too and the two lists are merged by commit, newest first.
  return historyAcrossMove(tplRel(profile, file));
}

/** The history of a legacy-template file under its current path and its path before the move into attic/. */
function historyAcrossMove(rel: string): Rev[] {
  const old = rel.replace(/^attic\/legacy-templates\//, "docs_template/");
  const seen = new Set<string>();
  const both = [...historyOfRel(rel), ...(old === rel ? [] : historyOfRel(old))].filter((r) => (seen.has(r.sha) ? false : (seen.add(r.sha), true)));
  return both.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
}

/** Every version of ONE path (relative to the zemory root) in git history, newest first, following renames too. */
export function historyOfRel(rel: string): Rev[] {
  const hit = histCache.get(rel);
  if (hit) return hit;
  const self = selfRepoRoot();
  const out: Rev[] = [];
  if (self) {
    try {
      const raw = execFileSync("git", ["log", "--follow", "--name-only", "--format=@@%H %ad", "--date=short", "--", rel], { windowsHide: true,
        cwd: self,
        encoding: "utf8",
        maxBuffer: 64 << 20,
      });
      for (const blk of raw.split("@@")) {
        const ls = blk.trim().split(/\r?\n/).filter(Boolean);
        if (!ls.length) continue;
        const [sha, date] = ls[0].split(" ");
        out.push({ sha, date, path: ls.length > 1 ? ls[ls.length - 1] : rel });
      }
    } catch {
      /* no git ⇒ empty history ⇒ everything is "not concluded", no guessing */
    }
  }
  histCache.set(rel, out);
  return out;
}

/** The text of one version, null when it is not there. The first one asked of a history reads that whole history, by one git process. */
export function revText(rev: Rev): string | null {
  const name = (r: Rev): string => `${r.sha}:${r.path}`;
  if (!textCache.has(name(rev))) {
    const all = [...histCache.values()].find((h) => h.includes(rev)) ?? [rev], self = selfRepoRoot();
    let got: (string | null)[] = [];
    try { if (self) got = gitTexts(self, all.map(name)); } catch { /* no git ⇒ nothing is known, no guessing */ }
    all.forEach((r, i) => textCache.set(name(r), got[i] ?? null));
  }
  return textCache.get(name(rev)) ?? null;
}

/** Length of the longest common subsequence — the two-row version, only for MEASURING distance, not for splitting hunks. */
function lcsLen(a: string[], b: string[]): number {
  let prev = new Int32Array(b.length + 1);
  let cur = new Int32Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    [prev, cur] = [cur, prev];
    cur.fill(0);
  }
  return prev[b.length];
}

export type BaseCandidate = { date: string; lines: string[] };
export type PickedBase = { date: string; own: number; miss: number; common: number };

/**
 * Pick the BASE for a repo file from the template's versions (newest first) — pure, does not touch git, so
 * it can be tested without depending on the real history.
 *
 * The rules, and why each part:
 *  · distance = lines ONLY the repo has + lines ONLY that version has (via LCS). Smallest wins.
 *  · tie ⇒ the NEWER version wins: assuming the repo has absorbed more of the standard lowers the risk of carrying back a line
 *    the repo deliberately deleted.
 *  · the same CONTENT appearing in several commits (e.g. a stamping commit that changes no words) ⇒ take the OLDEST date of
 *    that content — the date it was born. `templateAt` looking up any date in that range gets exactly those words.
 *  · EXCEPTION: content equal to the CURRENT version ⇒ the stamp is the template's stamp (`current`). The template stamps
 *    by the last time git TOUCHED the file, including whitespace edits the comparison ignores; measured 2026-09-18: AGENTS.md
 *    of the non-app version had identical words since 23/08 while the stamp was 31/08. Without this part a repo that IS on the newest version
 *    is read as old and gets an empty "merge".
 *  · the repo shares under HALF the lines of the nearest version ⇒ null: that file did not grow from any template,
 *    and calling some version the "base" just to be able to merge is guessing — exactly what plan/26 §8 forbids.
 */
export function pickBase(revs: BaseCandidate[], mine: string[], current?: BaseCandidate): PickedBase | null {
  const groups = new Map<string, { firstIdx: number; oldest: string; lines: string[] }>();
  revs.forEach((r, i) => {
    const key = r.lines.join("\n");
    const g = groups.get(key);
    if (!g) groups.set(key, { firstIdx: i, oldest: r.date, lines: r.lines });
    else if (r.date < g.oldest) g.oldest = r.date;
  });
  let best: (PickedBase & { idx: number; baseLen: number; key: string }) | null = null;
  for (const [key, g] of groups) {
    const common = lcsLen(mine, g.lines);
    const own = mine.length - common;
    const miss = g.lines.length - common;
    const d = own + miss;
    if (!best || d < best.own + best.miss || (d === best.own + best.miss && g.firstIdx < best.idx))
      best = { date: g.oldest, own, miss, common, idx: g.firstIdx, baseLen: g.lines.length, key };
  }
  if (!best || best.common * 2 < best.baseLen) return null;
  const date = current && current.lines.join("\n") === best.key ? current.date : best.date;
  return { date, own: best.own, miss: best.miss, common: best.common };
}

/** Measure the base of a repo file against the template's real history. */
export function measureBase(root: string, file: string, mineText: string): PickedBase | null {
  const profile = projectProfile(root);
  const revs: BaseCandidate[] = [];
  for (const r of templateHistory(profile, file)) {
    const t = revText(r);
    if (t !== null) revs.push({ date: r.date, lines: contentLines(withProject(t, root)) });
  }
  const tp = tplPathOf(profile, file);
  const tplText = existsSync(tp) ? readFileSync(tp, "utf8") : null;
  const tplStamp = tplText ? stampOf(tplText) : null;
  const current = tplText && tplStamp ? { date: tplStamp, lines: contentLines(withProject(tplText, root)) } : undefined;
  return pickBase(revs, contentLines(mineText), current);
}

/**
 * The template file as it stood on `date`, read out of zemory's OWN git history.
 *
 * This is the BASE of the three-way comparison, and it is the whole reason the stamp exists: without
 * it there is no way to tell "the repo edited this" from "the standard moved on". Returns null when
 * git cannot answer — no guessing (plan/26 §8).
 *
 * The stamp only carries a DATE, and one date may have several commits editing the file. With `ctx`, pick the version of that
 * day that best matches the repo; without it, take the last version of the day. Follows renames too (`templateHistory`).
 */
export function templateAt(
  profile: "app" | "non-app",
  file: string,
  date: string,
  ctx?: { root: string; mine: string[] },
): string | null {
  const upTo = templateHistory(profile, file).filter((r) => r.date <= date);
  if (!upTo.length) return null;
  const day = upTo.reduce((m, r) => (r.date > m ? r.date : m), upTo[0].date);
  const sameDay = upTo.filter((r) => r.date === day);
  if (sameDay.length === 1 || !ctx) return revText(sameDay[0]);
  let best: { text: string; d: number } | null = null;
  for (const r of sameDay) {
    const t = revText(r);
    if (t === null) continue;
    const lines = contentLines(withProject(t, ctx.root));
    const c = lcsLen(ctx.mine, lines);
    const d = ctx.mine.length - c + (lines.length - c);
    if (!best || d < best.d) best = { text: t, d };
  }
  return best ? best.text : null;
}

/**
 * Compare ignoring the stamp, the line endings, and trailing blank lines — none of the three is a
 * content difference.
 *
 * 🔴 The trailing-blank rule is not tidiness, it is the difference between the safe class being
 * reachable and not. The stamper appends `\n\n<!-- … -->\n`, and stripping that marker greedily eats
 * the file's own final newline too: measured on a file that was otherwise byte-identical to its base,
 * 321 lines against 322, one phantom line, so EVERY stamped file would have been read as "the repo
 * edited this" and `clean` — the one class safe to replace wholesale — could never occur.
 */
export function contentLines(text: string): string[] {
  const lines = text.replace(/(?:\r?\n)*<!--\s*zemory-standard:[^>]*-->\s*$/, "").split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** How many lines differ, counted as a plain set difference. Enough to size a change for a REPORT;
 *  the apply step needs real hunks, and that is built there rather than guessed here. */
function changedLines(a: string[], b: string[]): number {
  const bag = new Map<string, number>();
  for (const l of a) bag.set(l, (bag.get(l) ?? 0) + 1);
  let diff = 0;
  for (const l of b) {
    const n = bag.get(l) ?? 0;
    if (n > 0) bag.set(l, n - 1);
    else diff++;
  }
  for (const n of bag.values()) diff += n;
  return diff;
}

/**
 * The SOURCE repo of the template set — zemory itself. The standard goes OUT FROM here, so nothing is carried back into it.
 *
 * Measured 2026-09-18: zemory's `02_RULES` carries its own decision history and numbers (*"616 lines / 28 files"*,
 * *"user settled 2026-09-12"*), while the template set is a SHORTENED version derived from it. Carrying the template set in here would erase the original words
 * to replace them with its own shortened copy. The reverse direction (repo → template set) §8 already forbade from the start.
 */
export function isStandardSource(root: string): boolean {
  const self = selfRepoRoot();
  if (!self) return false;
  if (process.env.ZEMORY_PATH_MAP) return samePlace(self, root); // the container: compared as the host names them
  const n = (p: string): string => {
    const r = resolve(p).replace(/[\\/]+$/, "");
    return process.platform === "win32" ? r.toLowerCase() : r;
  };
  return n(self) === n(root);
}

/** Read-only verdict for every carried file of one repo. */
export function standardDiff(root: string): { profile: "app" | "non-app"; files: FileVerdict[] } {
  const profile = projectProfile(root);
  const files: FileVerdict[] = [];
  if (isStandardSource(root)) return { profile, files };

  for (const file of CARRIED) {
    const rp = repoPathOf(root, file);
    const tp = tplPathOf(profile, file);
    if (!existsSync(rp)) {
      files.push({ file, verdict: "absent", repoStamp: null, tplStamp: null, reason: "zemory sync will add this file" });
      continue;
    }
    const mine = readFileSync(rp, "utf8");
    const theirs = existsSync(tp) ? withProject(readFileSync(tp, "utf8"), root) : null;
    const repoStamp = stampOf(mine);
    const tplStamp = theirs ? stampOf(theirs) : null;

    if (!theirs) {
      files.push({ file, verdict: "unknown", repoStamp, tplStamp: null, reason: "the set does not have this file" });
      continue;
    }
    if (repoStamp && tplStamp && repoStamp === tplStamp) {
      // The stamp only carries a DATE. When the template changed once more on the same day (measured 2026-10-04: 9 repos applied the morning version,
      // the template was edited again that afternoon) then "same stamp = newest" is WRONG — a repo built from the EARLIER version
      // of the day would never get the fix. Only count it as newest when the repo's base (the version of the day
      // best matching the repo) IS the current template; otherwise go on down the normal three-way comparison path.
      const sameDayBase = templateAt(profile, file, repoStamp, { root, mine: contentLines(mine) });
      const builtFromCurrent =
        sameDayBase === null || contentLines(withProject(sameDayBase, root)).join("\n") === contentLines(theirs).join("\n");
      if (builtFromCurrent) {
        files.push({ file, verdict: "current", repoStamp, tplStamp });
        continue;
      }
    }
    if (!repoStamp) {
      files.push({ file, verdict: "unknown", repoStamp: null, tplStamp, reason: "no stamp of a standard version" });
      continue;
    }
    const baseRaw0 = templateAt(profile, file, repoStamp, { root, mine: contentLines(mine) });
    const base = baseRaw0 === null ? null : withProject(baseRaw0, root);
    if (base === null) {
      files.push({ file, verdict: "unknown", repoStamp, tplStamp, reason: `could not get the base ${repoStamp} from git` });
      continue;
    }
    const mineL = contentLines(mine);
    const baseL = contentLines(base);
    const theirsL = contentLines(theirs);
    const local = changedLines(baseL, mineL);
    const moved = changedLines(baseL, theirsL);
    // Nothing to bring: the standard moved no line, or every line it moved is already in this repo
    // (merging yields the file as it stands). Such a file is current. Without this it reported
    // "merge +0 −0" forever (_DB_Warehouse 03_STRUCTURE, 2026-10-04): the apply rewrote the stamp,
    // the next run picked the earlier same-day revision as base again, and the empty merge came back.
    const noop = moved === 0 || (local > 0 && (() => {
      const r = merge3(baseL, mineL, theirsL, knownLines(root, file));
      return r.ok && r.lines.join("\n") === mineL.join("\n");
    })());
    if (noop) {
      files.push({ file, verdict: "current", repoStamp, tplStamp });
      continue;
    }
    files.push({
      file,
      verdict: local === 0 ? "clean" : "local",
      repoStamp,
      tplStamp,
      localLines: local,
      standardLines: moved,
    });
  }
  return { profile, files };
}

// ── THREE-WAY MERGE (plan/26 §4, step ③) ────────────────────────────────────────────────────────
//
// Why write it ourselves instead of pulling in a diff library: constitution article 2 (a new dependency must have its license reviewed) and article 1
// (do not add when what exists is enough). Standard files are ~330 lines long so an O(n·m) LCS is ~100k cells — far cheaper
// than the cost of taking one more dependency into the core.

/** LCS table: used to split out CHANGED hunks, not to print a diff for a reader. */
function lcs(a: string[], b: string[]): number[][] {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  return dp;
}

export type Hunk = {
  /** the REPLACED region on BASE, half-open [start, end) */
  start: number;
  end: number;
  /** replacement lines */
  lines: string[];
};

/** The hunks that turn `base` into `other`. Adjacent hunks are merged into one so the overlap check
 *  does not crumble into dozens of one-line hunks. */
export function hunks(base: string[], other: string[]): Hunk[] {
  const dp = lcs(base, other);
  const out: Hunk[] = [];
  let i = 0;
  let j = 0;
  let cur: Hunk | null = null;
  const flush = () => {
    if (cur) out.push(cur);
    cur = null;
  };
  while (i < base.length && j < other.length) {
    if (base[i] === other[j]) {
      flush();
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      // a BASE line dropped
      cur ??= { start: i, end: i, lines: [] };
      cur.end = i + 1;
      i++;
    } else {
      // an OTHER line added
      cur ??= { start: i, end: i, lines: [] };
      cur.lines.push(other[j]);
      j++;
    }
  }
  if (i < base.length || j < other.length) {
    cur ??= { start: i, end: i, lines: [] };
    cur.end = base.length;
    for (; j < other.length; j++) cur.lines.push(other[j]);
  }
  flush();
  return out;
}

export type MergeResult =
  /** `superseded` = number of places where the repo carried an OLD VERSION of the standard's own words, replaced with the new standard version. */
  | { ok: true; lines: string[]; mine: number; theirs: number; superseded: number }
  | { ok: false; reason: string; at?: { mine: Hunk; theirs: Hunk } };

/**
 * Three-way merge. ONLY merge when the two sides edited two NON-overlapping regions; overlapping ⇒ REFUSE and
 * say where they overlap — `plan/24 §9.4` already settled this rule for the file layer and it is reused here verbatim:
 * *overlapping hunks ⇒ BLOCK and ask, do not merge automatically*. Guessing here is how someone else's work gets lost, and 4 repos
 * carry self-written parts (one repo +160 lines).
 */
export function merge3(base: string[], mine: string[], theirs: string[], known?: ReadonlySet<string>): MergeResult {
  const hmAll = hunks(base, mine);
  // Both sides edited EXACTLY the same — same region, same words — meaning the repo copied the standard's edit itself. That is
  // NOT a conflict (git does not count it as one either): apply ONCE. Measured 2026-09-18: 28 files were
  // refused, and the first case opened was exactly that — the repo and the standard inserted an identical `config` line in
  // the same place. Only an EXACT match counts; one character off is still two different edits ⇒ still refused.
  const same = (a: Hunk, b: Hunk): boolean =>
    a.start === b.start && a.end === b.end && a.lines.length === b.lines.length && a.lines.every((l, i) => l === b.lines[i]);
  const ht = hunks(base, theirs).filter((b) => !hmAll.some((a) => same(a, b)));
  // Touching counts as overlapping: two adjacent hunks editing the same spot semantically happens more often
  // than by chance, and this is the SAFE side of the error.
  const overlaps = (a: Hunk, b: Hunk): boolean => a.start <= b.end && b.start <= a.end;
  // The repo carries an OLD VERSION of the standard's own words. Repos get updated PIECE BY PIECE over many rounds (an agent copied a
  // rule from the template at some point, the template later rewrote that rule), so no single base explains
  // the whole file and the "overlap" is really old version ↔ new version of the SAME standard rule. Measured 2026-09-18: after
  // accepting the exact-match case 27/34 files were still refused, and the cases opened all fit this mould.
  //
  // Recognisable without guessing: every line the repo ADDED there once existed in some template version
  // (`known`) ⇒ it is old standard wording, not words the repo wrote itself ⇒ taking the new standard version loses
  // no word of the repo. A single self-written repo line is enough to still refuse. A repo hunk that only DELETES (adds nothing)
  // is refused too: the machine cannot know whether the delete was deliberate, and carrying it back resurrects what someone dropped.
  let superseded = 0;
  const hm: Hunk[] = [];
  for (const a of hmAll) {
    const clash = ht.find((b) => overlaps(a, b));
    if (!clash) {
      hm.push(a);
      continue;
    }
    if (known && a.lines.length > 0 && a.lines.every((l) => known.has(l))) {
      superseded++;
      continue;
    }
    return { ok: false, reason: "the edits OVERLAP", at: { mine: a, theirs: clash } };
  }
  const all = [...hm.map((h) => ({ ...h, src: "mine" as const })), ...ht.map((h) => ({ ...h, src: "theirs" as const }))].sort(
    (x, y) => x.start - y.start,
  );
  const out: string[] = [];
  let at = 0;
  for (const h of all) {
    for (let k = at; k < h.start; k++) out.push(base[k]);
    out.push(...h.lines);
    at = Math.max(at, h.end);
  }
  for (let k = at; k < base.length; k++) out.push(base[k]);
  return { ok: true, lines: out, mine: hm.length, theirs: ht.length, superseded };
}

/** Every line that ever existed in ANY version of a template file (with `<PROJECT>` replaced). */
export function knownLines(root: string, file: string): Set<string> {
  const profile = projectProfile(root);
  const known = new Set<string>();
  for (const r of templateHistory(profile, file)) {
    const t = revText(r);
    if (t !== null) for (const l of contentLines(withProject(t, root))) known.add(l);
  }
  const tp = tplPathOf(profile, file);
  if (existsSync(tp)) for (const l of contentLines(withProject(readFileSync(tp, "utf8"), root))) known.add(l);
  return known;
}

/** Lines of `before` NO longer in `after` — counted with multiplicity (two identical lines with one lost counts as one). */
export function lostLines(before: string[], after: string[]): string[] {
  const left = new Map<string, number>();
  for (const l of after) left.set(l, (left.get(l) ?? 0) + 1);
  const lost: string[] = [];
  for (const l of before) {
    const n = left.get(l) ?? 0;
    if (n > 0) left.set(l, n - 1);
    else lost.push(l);
  }
  return lost;
}

export type ApplyOne = {
  file: string;
  action: "would-write" | "written" | "skipped";
  verdict: FileVerdict["verdict"];
  reason?: string;
  added?: number;
  removed?: number;
  /** number of places where the repo carried the OLD standard version, replaced with the new standard version */
  superseded?: number;
};

/**
 * Apply the new standard version to ONE repo. **By default it does NOT write** — `apply` must be turned on explicitly.
 *
 * Only writes two classes: `clean` (matches its own base ⇒ replace the whole file, nothing lost) and `local` where
 * the two sides' edits do NOT overlap (⇒ merge). Every other case is REFUSED with the reason: `unknown` has no
 * base to compare, overlapping hunks need a person to choose (`plan/26 §4` class C).
 *
 * Keeps the line-ending style of the TARGET FILE and re-stamps with the new standard version — rewriting the whole file with
 * LF spawns a whole-file diff that hides the real change (`02_RULES §EOL`).
 */
export function applyStandard(root: string, opts: { apply: boolean; only?: string[] }): ApplyOne[] {
  const { profile, files } = standardDiff(root);
  const out: ApplyOne[] = [];

  for (const v of files) {
    if (opts.only?.length && !opts.only.includes(v.file)) continue;
    if (v.verdict === "current" || v.verdict === "absent") continue;
    if (v.verdict === "unknown") {
      out.push({ file: v.file, action: "skipped", verdict: v.verdict, reason: v.reason ?? "no conclusion possible" });
      continue;
    }
    const rp = repoPathOf(root, v.file);
    const tp = tplPathOf(profile, v.file);
    const mineRaw = readFileSync(rp, "utf8");
    const theirsRaw = withProject(readFileSync(tp, "utf8"), root);
    const baseRaw0 = v.repoStamp ? templateAt(profile, v.file, v.repoStamp, { root, mine: contentLines(mineRaw) }) : null;
    const baseRaw = baseRaw0 === null ? null : withProject(baseRaw0, root);
    if (baseRaw === null) {
      out.push({ file: v.file, action: "skipped", verdict: v.verdict, reason: "could not get the base from git" });
      continue;
    }

    const eol = mineRaw.includes("\r\n") ? "\r\n" : "\n";
    const base = contentLines(baseRaw);
    const mine = contentLines(mineRaw);
    const theirs = contentLines(theirsRaw);

    const known = knownLines(root, v.file);
    let merged: string[];
    let superseded = 0;
    if (v.verdict === "clean") {
      merged = theirs; // matches the base ⇒ replace directly, nothing of the repo to keep
    } else {
      const r = merge3(base, mine, theirs, known);
      if (!r.ok) {
        out.push({ file: v.file, action: "skipped", verdict: v.verdict, reason: r.reason + " — fix it by hand in that repo" });
        continue;
      }
      merged = r.lines;
      superseded = r.superseded;
    }

    // 🔴 THE LAST NET, independent of all the merge logic above: a line about to VANISH from the file must be
    // wording that once existed in the template. A single self-written repo line about to be lost REFUSES the whole file — a bug in
    // `hunks`/`merge3` some day still cannot delete someone else's work without anyone noticing.
    const lost = lostLines(mine, merged);
    const authored = lost.filter((l) => l.trim() !== "" && !known.has(l));
    if (authored.length) {
      out.push({
        file: v.file,
        action: "skipped",
        verdict: v.verdict,
        reason: `would lose ${authored.length} line(s) the repo wrote itself — fix it by hand in that repo`,
      });
      continue;
    }

    const stamp = stampOf(theirsRaw);
    const body = merged.join(eol) + eol + (stamp ? eol + `<!-- zemory-standard: ${stamp} -->` + eol : "");
    const added = lostLines(merged, mine).length;
    const removed = lost.length;

    if (opts.apply) writeFileSync(rp, body);
    out.push({ file: v.file, action: opts.apply ? "written" : "would-write", verdict: v.verdict, added, removed, superseded });
  }
  return out;
}

/**
 * SEED STAMP for a repo that already has the harness but no stamp yet (plan/26 §3).
 *
 * The stamp carries the DATE OF THE TEMPLATE VERSION THE FILE FOLLOWS MOST CLOSELY — measured on git history (`measureBase`), not
 * today's template date.
 *
 * 🔄 The first version (2026-09-18) took the CURRENT template date. After stamping 51 files, all 51 declared themselves "on
 * the newest version" — while re-measuring showed most stood at the July–August version, AcmeHub/02_RULES missing 168 lines.
 * A wrong stamp makes the old drift INVISIBLE: `sync --check` shows green, `--standard` says "nothing to apply". A
 * measured stamp lets the three-way merge carry exactly the standard part the repo still lacks, and keep the repo's self-written part.
 *
 * Only ADDS one comment line at the end of the file; does not touch a single word of content. A file that already has a stamp is NOT
 * re-measured: after a real merge round, the stamp is a fact that happened, while the measurement is only inference — letting the measurement
 * overwrite the fact would carry back a line the repo deliberately deleted.
 */
export function stampRepo(
  root: string,
  opts: { apply: boolean },
): Array<{ file: string; action: string; date?: string; own?: number; miss?: number }> {
  const out: Array<{ file: string; action: string; date?: string; own?: number; miss?: number }> = [];
  if (isStandardSource(root)) return out; // source repo — takes no reverse carrying, so needs no stamp either
  for (const file of CARRIED) {
    const rp = repoPathOf(root, file);
    if (!existsSync(rp)) {
      out.push({ file, action: "no file" });
      continue;
    }
    const mine = readFileSync(rp, "utf8");
    if (stampOf(mine)) {
      out.push({ file, action: "already stamped", date: stampOf(mine) ?? undefined });
      continue;
    }
    const picked = measureBase(root, file, mine);
    if (!picked) {
      out.push({ file, action: "follows no standard version — handle by hand" });
      continue;
    }
    const eol = mine.includes("\r\n") ? "\r\n" : "\n";
    const body = mine.replace(/\s*$/, "") + eol + eol + `<!-- zemory-standard: ${picked.date} -->` + eol;
    if (opts.apply) writeFileSync(rp, body);
    out.push({ file, action: opts.apply ? "stamped" : "would stamp", date: picked.date, own: picked.own, miss: picked.miss });
  }
  return out;
}

// ── SKILL CHUNG (2026-10-04) ────────────────────────────────────────────────────────────────────────
//
// `init` copies the template set's skills once and then NEVER updates them (`copyTree` does not overwrite; `CARRIED`
// has only three files) ⇒ measured 2026-10-04: 6 departments kept `session-close` from 24/08, missing even the junk-sweep step —
// every skill fix since then never reached any repo that had run init. The user's rule: skills are SHARED and OWN.
//   · SHARED = a skill that EXISTS in the template set of the repo's profile (`docs_template/<profile>/.claude/skills/<name>`).
//   · OWN = every other skill — NOT read, NOT compared, NOT written.
// For each file of a shared skill:
//   · repo does not have it ⇒ `absent` (apply: add it);
//   · matches the current template ⇒ `current`;
//   · matches ONE old version in the template set's git history ⇒ `clean` — the repo has not edited it (apply: replace with the new version);
//   · differs from every version ⇒ `local` — the repo edited it by hand (REPORT ONLY, no overwrite: overwriting loses the repo's own words).
// Compared with `contentLines` (ignoring line-ending style, trailing blank lines) — a CRLF clone and an LF template are not an "edit".

export type SkillVerdictKind = "current" | "clean" | "local" | "absent";
export interface SkillVerdict {
  skill: string;
  /** Path inside the skill folder, posix form (`SKILL.md`, `scripts/x.mjs`). */
  file: string;
  verdict: SkillVerdictKind;
}

function filesUnder(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p, base));
    else out.push(relative(base, p).split(sep).join("/"));
  }
  return out;
}

/** Compare the repo's SHARED skills with the template set. Source repo (zemory itself) ⇒ empty: the standard goes OUT FROM here. */
export function skillDiff(root: string): SkillVerdict[] {
  if (isStandardSource(root)) return [];
  const self = selfRepoRoot();
  const tplSkills = join(templateDir(projectProfile(root)), ".claude", "skills");
  if (!self || !existsSync(tplSkills)) return [];
  const out: SkillVerdict[] = [];
  for (const skill of readdirSync(tplSkills)) {
    const tplDir = join(tplSkills, skill);
    if (!statSync(tplDir).isDirectory()) continue;
    for (const file of filesUnder(tplDir)) {
      const repoFile = join(root, ".claude", "skills", skill, ...file.split("/"));
      if (!existsSync(repoFile)) {
        out.push({ skill, file, verdict: "absent" });
        continue;
      }
      const mine = contentLines(withProject(readFileSync(repoFile, "utf8"), root)).join("\n");
      const theirs = contentLines(withProject(readFileSync(join(tplDir, ...file.split("/")), "utf8"), root)).join("\n");
      if (mine === theirs) {
        out.push({ skill, file, verdict: "current" });
        continue;
      }
      const rel = relative(self, join(tplDir, ...file.split("/"))).split(sep).join("/");
      const fromHistory = historyAcrossMove(rel).some((r) => {
        const txt = revText(r);
        return txt !== null && contentLines(withProject(txt, root)).join("\n") === mine;
      });
      out.push({ skill, file, verdict: fromHistory ? "clean" : "local" });
    }
  }
  return out;
}

export interface SkillApply {
  skill: string;
  file: string;
  action: "added" | "replaced" | "would-add" | "would-replace" | "kept-local";
}

/**
 * Apply SHARED skills. **By default it does NOT write** — `apply` must be turned on explicitly (same rule as `applyStandard`).
 * Only writes `absent` (add) and `clean` (replace — the repo has not edited it so nothing is lost). `local` is REPORT ONLY.
 * Keeps the TARGET FILE's line-ending style when replacing (`02_RULES §EOL`).
 */
export function applySkills(root: string, opts: { apply: boolean }): SkillApply[] {
  const out: SkillApply[] = [];
  const tplSkills = join(templateDir(projectProfile(root)), ".claude", "skills");
  for (const v of skillDiff(root)) {
    if (v.verdict === "current") continue;
    if (v.verdict === "local") {
      out.push({ skill: v.skill, file: v.file, action: "kept-local" });
      continue;
    }
    const repoFile = join(root, ".claude", "skills", v.skill, ...v.file.split("/"));
    let body = withProject(readFileSync(join(tplSkills, v.skill, ...v.file.split("/")), "utf8"), root);
    if (v.verdict === "clean") {
      const eol = readFileSync(repoFile, "utf8").includes("\r\n") ? "\r\n" : "\n";
      body = body.replace(/\r?\n/g, eol);
    }
    if (opts.apply) {
      mkdirSync(dirname(repoFile), { recursive: true });
      writeFileSync(repoFile, body);
    }
    const added = v.verdict === "absent";
    out.push({ skill: v.skill, file: v.file, action: opts.apply ? (added ? "added" : "replaced") : added ? "would-add" : "would-replace" });
  }
  return out;
}
