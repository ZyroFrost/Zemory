/**
 * FOLDER MIRROR — the FILE layer of the machine-to-machine channel (plan/24 §9).
 *
 * The channel used to carry only **BLOCKS** of the memory store. This section carries the rest: the four folders that
 * `§9.1` settled, and they are things that **DO NOT go through git** (`.gitignore` anchors `/docs/` ·
 * `/docs_visual/` · `/attic/` · `/global-memory/`) so until now they had no path
 * to another machine. That is the gap named on 2026-09-23: the other side can view it but does not receive the folder mirror from this side.
 *
 * ── TWO KINDS, TWO PROBLEMS (§9.0 · §9.1) ──────────────────────────────────────────────
 *
 * | | `files/` | `docs/` · `docs_visual/` · `attic/` |
 * |---|---|---|
 * | identity | **THE NAME IS the sha256** ⇒ same name = same content | the path; content can change |
 * | both machines touch it | **impossible** | **really happens** |
 * | how it converges | carried straight, ADD only | rule `§9.4`, with a review queue |
 *
 * So `files/` is **not re-hashed** — `plan/25 §2` settled that files in it are IMMUTABLE and the name
 * already carries the signature, so re-hashing 832 MB every round is paying for a question that already has an
 * answer. The other three folders are only ~2 MB in total (measured below) so hashing them fully is cheap.
 *
 * ── 🔴 NEVER CARRY A DATABASE FILE — a hard rule, not a convenience filter ─────────
 *
 * Constitution article 11 forbids putting a live store in a synced area, and this repo has broken its store **twice**
 * (03/08 · 04/08) exactly because of that. `§9.7` item 8 demands the gate go RED if `global_memory.db`
 * slips into the carry list — the rule here is **the same invariant, extended to every
 * database file**, not a new rule:
 *
 * · a `.db` file with an open WAL gives a TORN copy — half the content sits
 *   in `-wal`, and carrying the pair does not save it because the two files are captured at two moments;
 * · it is big and it **cannot be merged** — when two machines both edit it there is no "section" to
 *   blend, only picking the whole file, i.e. losing all of one side's work.
 *
 * **Measured 2026-09-23, and this is why the rule had to exist from the first round:** `attic/` weighs
 * **1.181 MB**, of which **1.237 MB is ONE file** — `attic/zemory-lab/lab.db`, a copy of the
 * store from the `plan/19` experiment that was settled as NOT swapped in. Without this rule the first
 * mirror round would carry 1.2 GB of a dead store over the wire. Without it: `attic` is **~2 MB**.
 *
 * ── ONE-FILE CAP ────────────────────────────────────────────────────────────────────
 *
 * A block travels in ONE frame (`wire.ts`), and so does a file. The cap is set at 64 MB and not
 * `MAX_FRAME_BYTES` (512 MB): a 512 MB frame is a 512 MB Buffer sitting in RAM at
 * BOTH ends at once. The largest file in the real scope is 6.5 MB (an image), so 64 MB is already
 * very generous.
 *
 * And the same doctrine as `blocks.ts`: **what we cannot carry we DO NOT DECLARE**. Declaring it
 * and not sending it tells the other machine *"I have it"* for something it will never receive,
 * and it reads that declaration and stops asking ⇒ the two machines drift forever in silence.
 * Skipping something must be SAID OUT LOUD.
 */
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { selfRepoRoot } from "../../projects.js";
import {
  carriedRepos, declaredSecrets, isCarriedArea, isRepoArea, REPO_MARKER, repoPlace, repoStay, throughLink,
  type MirrorOpts, type RepoArea,
} from "./mirror-repos.js";

/** The areas of `§9.1`, and the carried repos of `§9.12`. Attachments are no longer one (HP 18): their bytes are in the db and travel in bundles. */
export type MirrorArea = "docs" | "docs_visual" | "attic" | RepoArea;

/** zemory's own three. A carried repo is an area too, one per repo: `isMirrorArea` knows both. */
export const MIRROR_AREAS: readonly MirrorArea[] = ["docs", "docs_visual", "attic"] as const;

/** Is this an area this build mirrors? The name comes from the other machine, so a company repo ends here, before any path is built. */
export const isMirrorArea = (area: string): area is MirrorArea => (MIRROR_AREAS as readonly string[]).includes(area) || isCarriedArea(area);

/** One-file cap. See the comment block at the top of the file: this is a RAM cap, not a protocol cap. */
export const MAX_MIRROR_FILE_BYTES = 64 * 1024 * 1024;

/**
 * Threshold for keeping the CONTENT of the `base` version for section-level merging (`§9.3`).
 * Above the threshold, or binary ⇒ falls back to pick-the-whole-file (`§9.5`).
 */
export const MAX_TEXT_MERGE_BYTES = 1024 * 1024;

export interface MirrorRoot {
  area: MirrorArea;
  /** Absolute path ON THIS MACHINE. The other machine has its own path — paths never go over the wire. */
  path: string;
}

export interface MirrorEntry {
  area: MirrorArea;
  /** Relative path within the section, always using `/` — this is the ONLY thing that goes on the wire. */
  rel: string;
  size: number;
  mtimeMs: number;
  /** sha256 hex. Absent for content-addressed sections (the name is already the signature). */
  hash?: string;
}

export interface ScanResult {
  entries: MirrorEntry[];
  /** Files skipped with the reason — so the surface says it instead of drifting in silence. */
  skipped: Array<{ rel: string; reason: string; size: number }>;
}

/**
 * File names that are NEVER carried. Checked by SUFFIX, lowercased.
 *
 * `-wal`/`-shm` are in the list even though they are meaningless without the `.db`: missing them would
 * leave behind exactly two files that make a reader think the store went across.
 */
const DB_SUFFIXES = [".db", ".db-wal", ".db-shm", ".sqlite", ".sqlite3", ".sqlite-wal", ".sqlite-shm"];

/** Folders never entered: git/npm machinery, and scratch folders per `Rule_Gate_04_ScratchFiles`. */
const SKIP_DIRS = new Set([".git", "node_modules", ".venv", "__pycache__", "scratchpad", "dist"]);

function isDatabaseFile(name: string): boolean {
  const low = name.toLowerCase();
  return DB_SUFFIXES.some((s) => low.endsWith(s));
}

/** Scratch files per the repo's own rule — things that *must* die, carrying them is carrying junk. */
function isScratchFile(name: string): boolean {
  return name.startsWith("_scratch_") || name.startsWith(".tmp_") || name.endsWith(".md.bak");
}

/**
 * The guard's CONSENT FLAGS (`docs/hooks/.allow-*`) — never leave the machine that created them.
 *
 * 🔴 Caught red-handed 2026-09-24: `docs/hooks/.allow-push` sat in this machine's review queue, carried
 * over from the other machine. That file is NOT a document — it is a **one-time authorisation code** for exactly one action
 * the user just allowed on ONE machine (`guard.cjs §consumeFlag`). Flown to a second machine, the guard
 * there opens the door for a command the machine's owner never agreed to, and worse: it passes **silently**, exactly
 * the kind of failure the whole guard layer exists to block.
 *
 * Same class as `data/` in `§9.8` (share key · secrets · sign-in sessions): **authority is
 * a property of the MACHINE, not of the repo**. Blocked by CLASS (`.allow-*` under `hooks/`) rather than
 * by one name, because adding a new flag — `.allow-delete`, `.allow-docs-write` — would reopen the hole.
 */
function isConsentFlag(rel: string, name: string): boolean {
  // File harness keeps flags in `docs/hooks/`; folder harness in `docs/.harness-state/` (policy `flags_dir`).
  const segs = rel.split("/");
  return name.startsWith(".allow-") && (segs.includes("hooks") || segs.includes(".harness-state"));
}

/** One machine's own harness state: run beats, the sync lock, the one-time reminders a session has seen (13/12: a PC on an
 *  old build sent its beats, its sync.lock and its .seen.json, and they queued as edits). `repo-gates/<machine>.json` does
 *  travel: the other machine's cockpit shows it. */
function isMachineState(rel: string, name: string): boolean {
  const segs = rel.split("/");
  if (!segs.includes(".harness-state") && !segs.includes("hooks")) return false;
  return segs.includes("heartbeat") || name.endsWith(".lock") || name.startsWith(".seen");
}

/**
 * The reason a path is excluded, or `null` if it is carried.
 *
 * Split into a PURE function so the gate can check it directly — an end-to-end gate cannot prove
 * *"why"* a file is absent (lesson of `plan/24 §6f`: end-to-end measurement cannot guard a phase rule).
 */
export function excludeReason(rel: string, name: string, size: number): string | null {
  if (rel.split("/").some((seg) => SKIP_DIRS.has(seg))) return "thư mục kỹ thuật";
  if (isDatabaseFile(name)) return "file database — không bao giờ đi dạng file (HP điều 11)";
  if (isConsentFlag(rel, name)) return "cờ đồng ý của guard — thẩm quyền thuộc về MÁY (HP điều 14)";
  if (isMachineState(rel, name)) return "trạng thái riêng của máy";
  if (isScratchFile(name)) return "file nháp";
  if (size > MAX_MIRROR_FILE_BYTES) return `vượt trần ${Math.round(MAX_MIRROR_FILE_BYTES / 1024 / 1024)} MB`;
  return null;
}

/** `excludeReason`, and for a carried repo what of it never leaves its machine (§9.12). The scan asks it, and so does the receiving door. */
export function stayReason(root: MirrorRoot, rel: string, size: number): string | null {
  return excludeReason(rel, basename(rel), size) ?? (isRepoArea(root.area) ? repoStay(rel, declaredSecrets(root.path)) : null);
}

/**
 * The four roots ON THIS MACHINE. A root that does not exist is absent — fail-open (constitution article 9): a machine
 * without `docs_visual/` yet can still sync the other three sections.
 *
 * `docs`/`docs_visual`/`attic` hang off zemory's OWN repo (`selfRepoRoot`), not
 * the store: they are the install's records, living in the repo tree. `files` hangs off the STORE root
 * (`filesRoot`) because it goes with the store (plan/25 §1).
 */
export function mirrorRoots(opts: MirrorOpts = {}): MirrorRoot[] {
  const own = MIRROR_AREAS.map((area) => mirrorRootFor(area, opts)).filter((r): r is MirrorRoot => Boolean(r) && existsSync((r as MirrorRoot).path));
  return [...own, ...carriedRepos(opts)];
}

/**
 * Where a section WILL live on this machine — **returned whether it exists yet or not**.
 *
 * 🔴 This is the other half of `mirrorRoots()`, and lacking it was a bug that WAS REALLY PAID FOR
 * (measured on two machines 2026-09-24). The RECEIVE side used to call `mirrorRoots()` itself, i.e. it could only receive
 * sections for which this machine **already had a folder**. But that folder only comes into being when the first file
 * is written into it — and the write was blocked because the folder did not exist. A closed vicious circle:
 * **a new machine never receives anything**, and no error fires at the sending end.
 *
 * Measured symptom: the sender logged `đã gửi "xong" (5560 file)` **repeating that exact number**
 * over eight rounds in a row — had even one file been kept, the next round's count would have dropped. Exactly the "new machine takes
 * the handover" case that constitution article 16 sets as the purpose of the whole system.
 *
 * Two functions, two questions, do not merge them: *"what to scan"* only asks about what REALLY EXISTS · *"where to write"*
 * must be answerable even when nothing exists yet. `writeFileAtomic` creates the parent folder itself, so the first
 * write is where the folder is born.
 */
export function mirrorRootFor(area: MirrorArea, opts: MirrorOpts = {}): MirrorRoot | null {
  if (isRepoArea(area)) {
    const place = repoPlace(area, opts);
    return "path" in place ? { area, path: place.path } : null;
  }
  const repo = opts.repoRoot ?? selfRepoRoot();
  // If we do not know where the repo is, REFUSE — guessing a place to write into is worse than not writing.
  return repo ? { area, path: join(repo, area) } : null;
}

/**
 * Scan one root. A file's hash is computed again only when its (size, mtime) changed - the scan runs on the event loop,
 * twice per channel round.
 */
const hashCache = new Map<string, { size: number; mtimeMs: number; hash: string }>();

export function scanArea(root: MirrorRoot): ScanResult {
  const entries: MirrorEntry[] = [];
  const skipped: ScanResult["skipped"] = [];
  const carried = isRepoArea(root.area);

  const walk = (dir: string): void => {
    const here = { entries: [] as MirrorEntry[], skipped: [] as ScanResult["skipped"] };
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return; // unreadable folder ⇒ skip it, do not kill the whole round (constitution article 9)
    }
    for (const name of names) {
      const abs = join(dir, name);
      let st;
      try {
        // a link inside a carried repo is not followed: what it leads to may be another repo's
        st = carried ? lstatSync(abs) : statSync(abs);
      } catch {
        continue;
      }
      const rel = relative(root.path, abs).split(sep).join("/");
      if (st.isDirectory()) {
        if (SKIP_DIRS.has(name)) continue;
        const stays = carried ? repoStay(rel) : null;
        // a folder that stays is one line, not one per file: `external` alone holds hundreds
        if (stays && !stays.startsWith("harness copy")) here.skipped.push({ rel: `${rel}/`, reason: stays, size: 0 });
        else walk(abs);
        continue;
      }
      if (st.isSymbolicLink()) here.skipped.push({ rel, reason: "a link, its target may lie outside the repo", size: 0 });
      if (!st.isFile()) continue;
      const reason = stayReason(root, rel, st.size);
      if (reason) {
        here.skipped.push({ rel, reason, size: st.size });
        continue;
      }
      const e: MirrorEntry = { area: root.area, rel, size: st.size, mtimeMs: Math.round(st.mtimeMs) };
      const hc = hashCache.get(abs);
      const h = hc && hc.size === st.size && hc.mtimeMs === st.mtimeMs ? hc.hash : hashFile(abs);
      if (!h) {
        here.skipped.push({ rel, reason: "unreadable", size: st.size });
        continue;
      }
      hashCache.set(abs, { size: st.size, mtimeMs: st.mtimeMs, hash: h });
      e.hash = h;
      here.entries.push(e);
    }
    entries.push(...here.entries);
    skipped.push(...here.skipped);
  };
  walk(root.path);
  // The marker of a carried repo goes last, files are sent in this order: once it lands, the other machine has the whole repo and may let
  // `zemory sync` build the harness around it. Landing earlier, a sync midway would seed blank constitution files under the real ones.
  const last = (e: MirrorEntry): number => (carried && e.rel === REPO_MARKER ? 1 : 0);
  entries.sort((a, b) => last(a) - last(b) || (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  return { entries, skipped };
}

/** Scans every area: zemory's own three and the carried repos. */
export function scanMirror(opts: MirrorOpts = {}): ScanResult {
  const entries: MirrorEntry[] = [];
  const skipped: ScanResult["skipped"] = [];
  for (const root of mirrorRoots(opts)) {
    const r = scanArea(root);
    entries.push(...r.entries);
    for (const s of r.skipped) skipped.push({ ...s, rel: `${root.area}/${s.rel}` });
  }
  return { entries, skipped };
}

export function hashFile(abs: string): string | null {
  try {
    return createHash("sha256").update(readFileSync(abs)).digest("hex");
  } catch {
    return null;
  }
}

export function hashBytes(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Absolute path of a section on this machine — and the ONLY DOOR that translates `rel` into a path.
 *
 * 🔴 Returns `null` for any path escaping the root. `rel` comes FROM THE OTHER MACHINE, so it is
 * untrusted data: a `../` or an absolute path in it is a command to write outside the mirror
 * area — i.e. a paired machine could write anywhere on our disk. Checked by
 * building the path and comparing the prefix, NOT by scanning the string for `..` (string scanning misses
 * `%2e%2e`, `...`, and every odd spelling).
 */
export function resolveMirrorPath(root: MirrorRoot, rel: string): string | null {
  if (!rel || rel.startsWith("/") || rel.startsWith("\\") || /^[A-Za-z]:/.test(rel)) return null;
  const abs = join(root.path, rel);
  const base = root.path.endsWith(sep) ? root.path : root.path + sep;
  if (!abs.startsWith(base)) return null;
  if (isDatabaseFile(basename(abs))) return null; // the hard rule applies on the RECEIVE side too
  // Consent flags also apply at BOTH ENDS: blocking on the sending side only patches updated machines, while the danger comes from
  // the OTHER machine. An old-generation machine still carries `.allow-push` over, so the receiver must refuse on its own — the same reason
  // `resolveMirrorPath` checks `../` itself instead of trusting the peer's header.
  if (isConsentFlag(rel.replace(/\\/g, "/"), basename(abs))) return null;
  if (isRepoArea(root.area) && (repoStay(rel) || throughLink(root.path, rel))) return null;
  return abs;
}
