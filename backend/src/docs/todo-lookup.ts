// What a line of the TODO ledger names, looked up in the repo: its files, its source text, and what git remembers of both.
// The rules that judge a line are in todo-verify.ts; this file only answers where a name is, and when a line or a file last changed.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, posix, relative, sep } from "node:path";
import { listDir } from "../util/list-dir.js";
import { gitDeletedEver } from "./paths.js";

const inRepo = (root: string, abs: string): string => relative(root, abs).split(sep).join(posix.sep);

/** Epoch seconds of the last commit touching `file`; 0 = could not look up (not committed / no git). */
export function lastCommitTime(root: string, file: string): number {
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%ct", "--", file], { windowsHide: true,
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return Number(out) || 0;
  } catch {
    return 0;
  }
}

/**
 * Epoch seconds of the last commit touching EACH LINE of a file (1-based).
 *
 * One `git blame` for the whole file instead of one command per line — with 57 items that is the difference
 * between "runs inside the gate" and "no one turns it on".
 */
export function blameLineTimes(root: string, file: string): Map<number, number> {
  const out = new Map<number, number>();
  let text: string;
  try {
    text = execFileSync("git", ["blame", "--line-porcelain", "--", file], { windowsHide: true,
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return out; // no git / file not committed ⇒ drop the time axis, do not make things up
  }
  let line = 0;
  let time = 0;
  for (const ln of text.split(/\r?\n/)) {
    const head = /^[0-9a-f]{7,40}\s+\d+\s+(\d+)/.exec(ln);
    if (head) {
      line = Number(head[1]);
      time = 0;
      continue;
    }
    const at = /^author-time (\d+)$/.exec(ln);
    if (at) time = Number(at[1]);
    if (ln.startsWith("\t") && line) out.set(line, time);
  }
  return out;
}

/** Every file of the repo by its base name (lower case), read once. The walk once made for each name stopped 6 folders down, so a
 *  `page.json` in the 7th was reported dead while it was there. */
export function filesByName(root: string): Map<string, string[]> {
  // `.claude/` and `docs_template/` ARE repo content (skills, templates) — skipping them makes
  // `SKILL.md`/`conventions.md` wrongly reported dead. `data/` is really skipped: it is runtime,
  // gitignored, and holds a model cache of thousands of files.
  const SKIP = new Set(["node_modules", ".git", "dist", "attic", "data"]);
  const out = new Map<string, string[]>();
  const walk = (dir: string, depth: number): void => {
    if (depth > 12) return;
    for (const { name, abs, isDir } of listDir(dir) ?? []) {
      if (SKIP.has(name)) continue;
      if (isDir) {
        walk(abs, depth + 1);
        continue;
      }
      const key = name.toLowerCase(), same = out.get(key);
      if (same) same.push(inRepo(root, abs));
      else out.set(key, [inRepo(root, abs)]);
    }
  };
  walk(root, 0);
  return out;
}

/** A file mentioned in short form (`commands/memory.ts`) ⇒ matched by the path SUFFIX. */
export function findFile(root: string, files: Map<string, string[]>, needle: string): string {
  const want = needle.replace(/\\/g, "/").toLowerCase();
  // A path written in full from the repo root is looked up as it stands, before the walk and its SKIP list: measured
  // 26/11 on the PC (music_video_flow), a file kept in the retired folder was reported dead although it is there - the walk
  // never enters that folder.
  const direct = join(root, needle);
  if (needle.includes("/") && existsSync(direct) && !statSync(direct).isDirectory()) return needle.replace(/\\/g, "/");
  return (files.get(posix.basename(want)) ?? []).find((f) => `/${f.toLowerCase()}`.endsWith(`/${want}`)) ?? "";
}

/** Was a file of this name once here? Git is the witness: it deleted or renamed one. Asked of git only when a name is missing. */
export function onceHere(root: string): (name: string) => boolean {
  let gone: string[] | undefined;
  return (name) => (gone ??= [...gitDeletedEver(root)]).some((d) => `/${d}`.endsWith(`/${name.replace(/\\/g, "/").toLowerCase()}`));
}

/**
 * The repo's source, read once - symbols/endpoints are then looked up with `includes`.
 *
 * BOUNDED, and it must be. Measured 2026-11-17: the ERP/Dashboard repo keeps 342 MB of JSON data in `exports/` (65 files,
 * up to 30 MB each) - the `.json` suffix let it in; V8 holds Vietnamese text at 2 bytes a char (~680 MB) and an unused
 * `join` doubled it (GC log: 681 -> 1366 MB). The repo sweep runs this in a daemon worker, and a worker out of heap
 * took the WHOLE daemon down: 154 crashes since 14/11, one every ~8 minutes. A file over `SOURCE_MAX_FILE` is not
 * hand-written code (data, bundle, lockfile) and is skipped; past `SOURCE_MAX_TOTAL` reading stops. A lookup that misses
 * reports nothing - it never invents a finding - which beats killing the daemon.
 */
const SOURCE_MAX_FILE = 512 * 1024;
const SOURCE_MAX_TOTAL = 48 * 1024 * 1024;
export function loadSourceBlob(root: string): { byFile: Map<string, string> } {
  const byFile = new Map<string, string>();
  const SKIP = new Set(["node_modules", ".git", "dist", "attic", "data", "docs", "docs_visual", ".venv", "venv", "__pycache__", "target"]);
  const EXT = new Set([".ts", ".tsx", ".mjs", ".js", ".jsx", ".py", ".rs", ".json"]);
  let total = 0;
  const walk = (dir: string, depth: number): void => {
    if (depth > 6 || total >= SOURCE_MAX_TOTAL) return;
    for (const { name, abs, isDir } of listDir(dir) ?? []) {
      if (SKIP.has(name)) continue;
      if (isDir) {
        walk(abs, depth + 1);
      } else if (EXT.has(extname(name))) {
        try {
          const size = statSync(abs).size;
          if (size > SOURCE_MAX_FILE || total + size > SOURCE_MAX_TOTAL) continue;
          byFile.set(inRepo(root, abs), readFileSync(abs, "utf8"));
          total += size;
        } catch {
          /* an unreadable file is skipped - it is no evidence either way */
        }
      }
    }
  };
  walk(root, 0);
  return { byFile };
}

export function findInSource(src: { byFile: Map<string, string> }, needle: string): string {
  for (const [file, text] of src.byFile) if (text.includes(needle)) return file;
  return "";
}

/** A route by its last part: a ledger writes `/figures` for the code's "/api/boards/{code}/figures", in any kind of quotes. */
export function findRoute(src: { byFile: Map<string, string> }, route: string): string {
  const quoted = new RegExp(`["'\`][^"'\`\\s]*${route}(?![A-Za-z0-9_-])`);
  for (const [file, text] of src.byFile) if (text.includes(route) && quoted.test(text)) return file;
  return "";
}
