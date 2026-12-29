/**
 * plan/45 §4a - what the box of the Chat page hands to a session besides words: a picture or a file kept beside the memory, which the line names
 * as `@path`, and the names the box suggests - the files git knows in the session's repo, and its commands and skills.
 */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { homedir } from "node:os";
import { basename, extname, join } from "node:path";
import { currentMemoryDir } from "../../memory/db.js";
import type { Answer } from "./core.js";

export const MAX_FILE = 12 * 1024 * 1024;
const KEEP_MS = 7 * 24 * 60 * 60_000;
const MAX_NAMES = 20_000;

/** A name the terminal takes as one word after `@`: the letters it came with, without blanks and marks. */
export function safeName(name: string, tag: string): string {
  const ext = extname(basename(name)).replace(/[^.\w]/g, "").slice(0, 12), stem = basename(name, extname(name)).normalize("NFKD").replace(/\p{M}+/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${tag}-${stem || "file"}${ext}`;
}

/** Keeps what was sent and gives its path; files older than a week go. */
export async function attach(req: IncomingMessage, name: string): Promise<Answer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length;
    if (size > MAX_FILE) { req.resume(); return { ok: false, why: "size" }; }
    parts.push(c);
  }
  if (!size) return { ok: false, why: "empty" };
  const dir = join(currentMemoryDir(), "chat", "files");
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) try { if (Date.now() - statSync(join(dir, f)).mtimeMs > KEEP_MS) rmSync(join(dir, f)); } catch { /* another call took it */ }
  const file = join(dir, safeName(name, randomBytes(4).toString("hex")));
  writeFileSync(file, Buffer.concat(parts));
  return { ok: true, path: file };
}

const PICTURE: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
/** A picture that was sent, for the page to show; only a name `attach` gives is looked up. */
export function sentPicture(name: string): { bytes: Buffer; mime: string; name: string } | null {
  const ext = /^[0-9a-f]{8}-[\w-]+\.(png|jpe?g|gif|webp)$/i.exec(name)?.[1].toLowerCase();
  if (!ext) return null;
  try { return { bytes: readFileSync(join(currentMemoryDir(), "chat", "files", name)), mime: PICTURE[ext], name }; } catch { return null; }
}

/** The name and the first words of what a skill or a command says about itself. */
function about(file: string, name: string): { name: string; note: string } | null {
  try {
    const head = readFileSync(file, "utf8").slice(0, 4000), said = (k: string): string => new RegExp(`^${k}:\\s*(.+)$`, "m").exec(head)?.[1].replace(/^["']|["']$/g, "").trim() ?? "";
    return { name: said("name") || name, note: said("description").slice(0, 120) };
  } catch { return null; }
}
const list = (dir: string): string[] => { try { return readdirSync(dir); } catch { return []; } };
/** Claude Code's own, as the menu of its VS Code extension offers them; a table one of them opens is shown on the page with the keys to press. */
const HOST = ["clear", "compact", "context", "rewind", "usage", "status", "fast", "review", "resume", "export", "tasks", "agents", "skills", "memory", "permissions", "hooks", "mcp", "plugin", "config"];

/** What the box may suggest for a session that works in `cwd`. */
export async function words(cwd: string): Promise<Answer> {
  const files = await new Promise<string[]>((done) => {
    execFile("git", ["-c", "core.quotepath=off", "ls-files"], { cwd, windowsHide: true, maxBuffer: 32 * 1024 * 1024, timeout: 10_000 }, (e, out) => done(e ? [] : out.split("\n").filter(Boolean).slice(0, MAX_NAMES)));
  });
  const homes = [join(cwd, ".claude"), join(homedir(), ".claude")], got = new Map<string, string>();
  for (const h of homes) {
    for (const d of list(join(h, "skills"))) { const a = about(join(h, "skills", d, "SKILL.md"), d); if (a && !got.has(a.name)) got.set(a.name, a.note); }
    for (const f of list(join(h, "commands")).filter((x) => x.endsWith(".md"))) { const a = about(join(h, "commands", f), f.slice(0, -3)); if (a && !got.has(a.name)) got.set(a.name, a.note); }
  }
  for (const n of HOST) if (!got.has(n)) got.set(n, "");
  return { ok: true, root: cwd.replace(/\\/g, "/"), files, commands: [...got].map(([name, note]) => ({ name, note })).sort((a, b) => a.name.localeCompare(b.name)) };
}
