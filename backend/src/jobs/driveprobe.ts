// Drive folder probe — runs in a CHILD process so a hung cloud drive can never freeze the daemon.
//
// Why this exists (measured 2026-08-30, twice in one hour): Google Drive File Stream hung at the
// OS level — syscalls on G: neither returned nor threw, `ls` sat through a 20s timeout wrapper.
// The daemon used to call this logic synchronously on its event loop for every /memory-status
// poll, so the moment G: hung the whole HTTP surface froze: heartbeat stopped, /ping went dark,
// and the dashboard turned into a stale screenshot with no red anywhere — the exact "empty shell"
// failure 02_RULES bans. A stuck syscall cannot be interrupted in-process, but a stuck CHILD can
// be killed (execFile timeout → TerminateProcess, verified working on the real hang today).
import { readdirSync, readFileSync, rmSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { join, parse } from "node:path";

export interface DriveProbe {
  path: string;
  linked: boolean;
  exists: boolean;
  writable: boolean;
  bundles: number;
  error: string | null;
  /** Capacity of the DISK DRIVE holding this folder — NOT the cloud quota.
   *
   *  Google Drive Desktop mounts a virtual drive and reports the figures of the LOCAL DISK: measured 2026-09-17 on this
   *  machine, `G:` and `C:` have a Size IDENTICAL down to the byte (300.596.076.544). Knowing the Google
   *  quota means asking their API with a signed-in account, and zemory never holds a password/
   *  2FA — so that figure is out of reach, and THE SURFACE MUST NAME CORRECTLY what it measures
   *  (§F4: no making things up, no letting the reader mistake it for the Drive space left). */
  volume: { total: number; free: number; root: string } | null;
  /** Total bytes of the `.enc` chunks — the share of zemory's shared store inside that folder. */
  storeBytes: number;
}

/** The file system type of the mount holding `path` (the longest mount point that prefixes it), from a mounts table in
 *  /proc/mounts form; null when there is no table (not Linux). */
export function mountTypeOf(path: string, table?: string): string | null {
  let text = table;
  if (text === undefined) {
    try { text = readFileSync("/proc/mounts", "utf8"); } catch { return null; }
  }
  let best: { at: string; type: string } | null = null;
  for (const line of text.split("\n")) {
    const [, at, type] = line.split(" ");
    if (!at || !type) continue;
    const mp = at.replace(/\\040/g, " ");
    if ((path === mp || path.startsWith(mp.endsWith("/") ? mp : mp + "/")) && (!best || mp.length > best.at.length)) best = { at: mp, type };
  }
  return best?.type ?? null;
}

export function probeDriveFs(dir: string): DriveProbe {
  const path = dir.trim();
  if (!path) return { path: "", linked: false, exists: false, writable: false, bundles: 0, error: null, volume: null, storeBytes: 0 };
  if (/^https?:\/\//i.test(path)) {
    return { path, linked: true, exists: false, writable: false, bundles: 0, volume: null, storeBytes: 0, error: "web URL — use the LOCAL synced folder (Google Drive Desktop), e.g. G:\\My Drive\\zemory" };
  }
  try {
    if (!statSync(path).isDirectory()) return { path, linked: true, exists: true, writable: false, bundles: 0, error: "not a folder", volume: null, storeBytes: 0 };
  } catch {
    return { path, linked: true, exists: false, writable: false, bundles: 0, error: "folder not found", volume: null, storeBytes: 0 };
  }
  // Docker on Windows (plan/30 §3i): the Drive folder reaches the container through Ubuntu's drvfs mount of the drive
  // letter. When Google Drive comes up after WSL, that mount misses and Docker binds an EMPTY folder of its own in its
  // place - writable, holding no bundle, and silently not Drive. A folder that should come from Windows but is not a 9p
  // mount is that case.
  const fromWindows = process.env.ZEMORY_DRIVE_FROM_WINDOWS?.trim();
  const fsType = fromWindows && /^[A-Za-z]:/.test(fromWindows) ? mountTypeOf(path) : null;
  if (fromWindows && fsType !== null && fsType !== "9p") {
    return { path, linked: true, exists: true, writable: false, bundles: 0, volume: null, storeBytes: 0,
      error: `the Drive folder ${fromWindows} is not mounted in the container (Ubuntu did not mount ${fromWindows.slice(0, 2)} - is Google Drive running?): start Drive, then restart the container` };
  }
  let writable = false;
  const probe = join(path, ".zemory-write-probe");
  try {
    writeFileSync(probe, "ok");
    rmSync(probe, { force: true });
    writable = true;
  } catch {
    /* not writable */
  }
  let bundles = 0;
  let storeBytes = 0;
  try {
    // COUNTS EVERY `.enc`, NOT only the old-generation suffix `.zemory.enc`.
    //
    // Bug measured 2026-08-09: Drive held 3 real bundles (634 MB) while this cell showed **0**. The suffix
    // `.zemory.enc` is exactly what `share.ts:714` itself calls `legacyName`; the current series
    // writer/reader produces `global_memory.<host>.<seq>.enc` and matches on `.enc` (`share.ts:721`,
    // `:894`). So any machine that moved to the series format had the counter **permanently at 0** — a silent
    // error, no gate red, and it made the user believe they had never synced (exactly the case
    // the user reported that day). Only the DISPLAY was wrong: merge and series writing matched correctly all along.
    const encs = readdirSync(path).filter((f) => f.endsWith(".enc"));
    bundles = encs.length;
    for (const f of encs) {
      // One chunk broken/vanished midway must NOT drop the whole measurement: a sum short by one chunk is still
      // better than losing the whole figure cell (fail-open, constitution article 9).
      try { storeBytes += statSync(join(path, f)).size; } catch { /* a broken block - skipped */ }
    }
  } catch {
    /* ignore */
  }
  // statfs on a cloud drive can hang too — but this whole function already runs in a CHILD PROCESS with a time
  // limit, so a hang gets killed along with it, never touching the daemon.
  let volume: DriveProbe["volume"] = null;
  try {
    const s = statfsSync(path);
    const total = Number(s.blocks) * Number(s.bsize);
    const free = Number(s.bavail) * Number(s.bsize);
    if (total > 0) volume = { total, free, root: parse(path).root || path };
  } catch {
    /* the drive did not answer with figures — leave null, the surface knows it is NOT MEASURABLE */
  }
  return { path, linked: true, exists: true, writable, bundles, error: writable ? null : "not writable", volume, storeBytes };
}

// Child entry: `node dist/jobs/driveprobe.js <dir>` → one JSON line on stdout.
// Kept in the SAME module as the logic so there is exactly one implementation to drift.
if (process.argv[1]?.replace(/\\/g, "/").endsWith("jobs/driveprobe.js")) {
  process.stdout.write(JSON.stringify(probeDriveFs(process.argv[2] ?? "")));
}
