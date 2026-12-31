/**
 * plan/45 §4a - what changed in the repo of a session since it opened, and one file of it to read. Taken from git, not from the record alone:
 * a session that edits by shell commands leaves no patch there. The record adds the files git does not follow (a ledger that is ignored).
 */
import { execFile } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { transcriptOf } from "../../docs/person-word.js";
import { tailOf } from "../../docs/session-closed.js";
import { redact } from "../../memory/redact.js";
import type { Answer } from "./core.js";

const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904", MAX_TEXT = 300_000, MAX_RECORD = 64 * 1024 * 1024;
/** Files whose very content is a key: never shown, not even redacted. */
const HIDDEN = /(^|\/)(\.env[^/]*|\.credentials[^/]*|[^/]*\.(key|pem|pfx|p12|enc))$/i;

export interface Edit { path: string; add: number; del: number; patch?: string }
interface Hunk { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }

const git = (cwd: string, ...args: string[]): Promise<string | null> => new Promise((done) => {
  execFile("git", ["-c", "core.quotepath=off", ...args], { cwd, windowsHide: true, maxBuffer: 32 * 1024 * 1024, timeout: 15_000 }, (e, out) => done(e ? null : out));
});
const slash = (p: string): string => p.split(sep).join("/");
const no = (why: string): Answer => ({ ok: false, why });

/** `git diff --numstat -z` as a list; a binary file counts no lines. */
export function numstat(out: string): Edit[] {
  return out.split("\0").filter(Boolean).map((l) => { const [add, del, ...path] = l.split("\t"); return { path: path.join("\t"), add: Number(add) || 0, del: Number(del) || 0 }; });
}

/** The files the edit tools of a session changed under `root`, with every patch in order. */
export function patchesOf(record: string, root: string): Edit[] {
  const got = new Map<string, Edit>();
  for (const line of record.split("\n")) {
    if (!line.includes('"structuredPatch"')) continue;
    try {
      const r = (JSON.parse(line) as { toolUseResult?: { filePath?: string; type?: string; content?: string; structuredPatch?: Hunk[] } }).toolUseResult;
      if (!r?.filePath || !Array.isArray(r.structuredPatch)) continue;
      const path = slash(relative(root, r.filePath));
      if (!path || path.startsWith("..") || /^[a-z]:/i.test(path)) continue;
      const made = r.type === "create" && r.content ? r.content.replace(/\n$/, "").split("\n").map((l) => "+" + l) : null;
      const hunks = made ? [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: made.length, lines: made }] : r.structuredPatch, e = got.get(path) ?? { path, add: 0, del: 0, patch: "" };
      for (const h of hunks) {
        e.add += h.lines.filter((l) => l[0] === "+").length; e.del += h.lines.filter((l) => l[0] === "-").length;
        e.patch += `@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@\n${h.lines.join("\n")}\n`;
      }
      if (hunks.length) got.set(path, e);
    } catch { /* a line cut by the tail */ }
  }
  return [...got.values()];
}

interface Repo { root: string; base: string; record: () => string }
const known = new Map<string, { root: string; base: string }>();
/** The repo a session works in, and the commit that stood when it opened: found once, neither moves while the session lives. */
async function repoOf(session: string): Promise<Repo | null> {
  const file = transcriptOf(session);
  if (!file) return null;
  let text: string | undefined;
  const record = (): string => { const size = statSync(file).size; return (text ??= size > MAX_RECORD ? tailOf(file, size, MAX_RECORD) : readFileSync(file, "utf8")); };
  if (!known.has(session)) {
    const cwd = /"cwd":("(?:[^"\\]|\\.)*")/.exec(record())?.[1], since = /"timestamp":"([^"]+)"/.exec(record())?.[1];
    const root = cwd && (await git(JSON.parse(cwd) as string, "rev-parse", "--show-toplevel"))?.trim();
    if (!root || !since) return null;
    known.set(session, { root: resolve(root), base: (await git(root, "rev-list", "-1", `--before=${since}`, "HEAD"))?.trim() || EMPTY_TREE });
  }
  return { ...known.get(session)!, record };
}
export const rootOf = async (session: string): Promise<string> => (await repoOf(session))?.root ?? "";
const names = async (root: string, ...args: string[]): Promise<string[]> => ((await git(root, "ls-files", "-z", ...args)) ?? "").split("\0").filter(Boolean);

/** What the box of a session lists: what the session changed in its repo, never the copy zemory writes for a host (`.claude/`), which
 *  `zemory sync` rewrites by itself (Cons_Gate_09_Purpose). */
export const listed = <T extends { path: string }>(files: T[]): T[] => files.filter((e) => !/^\.claude\//.test(e.path));

export async function edits(session: string): Promise<Answer> {
  const r = await repoOf(session);
  if (!r) return no("none");
  const [stat, fresh] = await Promise.all([git(r.root, "diff", "--numstat", "-z", "--no-renames", r.base), names(r.root, "-o", "--exclude-standard")]);
  if (stat === null) return no("git");
  const own = patchesOf(r.record(), r.root), list = numstat(stat), has = new Set(list.map((e) => e.path));
  for (const e of [...own, ...fresh.map((path) => ({ path, add: 0, del: 0 }))]) if (!has.has(e.path)) { has.add(e.path); list.push({ path: e.path, add: e.add, del: e.del }); }
  return { ok: true, root: slash(r.root), files: listed(list).sort((a, b) => a.path.localeCompare(b.path)) };
}

/** One file to read: its text, or with `diff` what changed in it. Only a file git lists, or one the session itself edited. */
export async function fileOf(session: string, path: string, diff: boolean): Promise<Answer> {
  const r = await repoOf(session), at = `:(literal)${path}`;
  if (!r) return no("none");
  if (!path) return no("unknown");
  if (HIDDEN.test(path)) return no("hidden");
  const show = (s: string): Answer => ({ ok: true, text: redact(s.slice(0, MAX_TEXT)), cut: s.length > MAX_TEXT });
  const [held, fresh] = await Promise.all([names(r.root, "--", at), names(r.root, "-o", "--exclude-standard", "--", at)]);
  if (diff && !fresh.includes(path)) {
    const d = await git(r.root, "diff", "--no-renames", "--no-ext-diff", r.base, "--", at);
    if (d) return show(d.slice(Math.max(0, d.search(/^(@@|Binary)/m))));
    const own = patchesOf(r.record(), r.root).find((e) => e.path === path);
    return own ? show(own.patch!) : no("same");
  }
  if (!held.includes(path) && !fresh.includes(path)) return no("unknown");
  try {
    const full = realpathSync(join(r.root, path));
    if (!full.startsWith(realpathSync(r.root) + sep)) return no("unknown"); // a link that leads out of the repo
    if (statSync(full).size > 20 * 1024 * 1024) return no("size");
    const b = readFileSync(full);
    if (b.subarray(0, 8000).includes(0)) return no("binary");
    const s = b.toString("utf8");
    return show(diff ? s.replace(/\n$/, "").split("\n").map((l) => "+" + l).join("\n") : s);
  } catch { return no("unknown"); }
}
