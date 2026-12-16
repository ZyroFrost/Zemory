// The runtime a child process runs on when the parent is dist/zemory.exe.
//
// A child started with process.execPath runs dist/zemory.exe itself and holds a lock on it while it lives. Windows lets a
// running exe be read but never deleted or overwritten, so `npm run build` fails with EBUSY. Most children end in seconds;
// a probe stuck in a cloud-drive syscall cannot be killed at all (16/12: driveprobe pid 25220 hung on G: for hours and held
// the exe), and an updater must not lock the folder it is about to rebuild. Such a child runs on a copy outside dist/:
// Windows allows copying a running exe.
import { copyFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** dist/ of this install: this module is built to dist/platform/runtime-copy.js. */
function distDir(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "..");
}

/** True when `exe` lies under `dist` (the build would replace it). */
export function underDist(exe: string, dist: string): boolean {
  const rel = relative(dist, exe);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

/** Is a process id alive? (signal 0 tests without touching it) */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Copies left by processes that are gone. A copy a hung child still runs is locked: rmSync fails and it stays. */
export function sweepStaleCopies(dir: string, label: string, isAlive: (pid: number) => boolean = alive): string[] {
  const re = new RegExp(`^zemory-${label}-(\\d+)\\.exe$`, "i");
  const removed: string[] = [];
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { return removed; }
  for (const n of names) {
    const m = re.exec(n);
    if (!m || Number(m[1]) === process.pid || isAlive(Number(m[1]))) continue;
    try { rmSync(join(dir, n), { force: true }); removed.push(n); } catch { /* still locked - next sweep */ }
  }
  return removed;
}

const copies = new Map<string, string>();

/**
 * The exe a child should run on: process.execPath when it does not lie under dist/ (plain node, an installed copy), else a
 * copy `<tmp>/zemory-<label>-<pid>.exe`, made once per process and label. `fresh` makes a new copy every call (the updater
 * deletes its own copy when it ends). A copy that cannot be made falls back to process.execPath (HP article 9: fail-open).
 */
export function runtimeOutsideDist(label: string, opts: { fresh?: boolean; dist?: string; dir?: string } = {}): string {
  const exe = process.execPath;
  if (!underDist(exe, opts.dist ?? distDir())) return exe;
  const dir = opts.dir ?? tmpdir();
  const copy = join(dir, `zemory-${label}-${process.pid}.exe`);
  if (!opts.fresh && copies.get(label) === copy && existsSync(copy)) return copy;
  try {
    if (!copies.has(label)) sweepStaleCopies(dir, label);
    copyFileSync(exe, copy);
    copies.set(label, copy);
    return copy;
  } catch {
    // the copy of this pid exists and is held by a hung child of ours: it is still a usable runtime
    return existsSync(copy) ? copy : exe;
  }
}
