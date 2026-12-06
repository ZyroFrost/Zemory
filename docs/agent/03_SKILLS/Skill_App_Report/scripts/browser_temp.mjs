// browser_temp.mjs - skill app-report: the temporary browser profiles of a browser check. Each check makes its profile through
// makeProfile, named with its process id; at its start every profile of the same kind whose process has ended is removed - one
// of a run that was killed (a deploy's lane stopped, a session ended) is never removed by that run. Source: Dashboard 06/12, a
// check that kept one profile a page filled the system disk (821 profiles, 60 GB; the deploy's gate died with ENOSPC). The
// requester 06/12: "phải lưu vào skill, tự động xóa khi đầy mấy cái tạm".
import {mkdtempSync, readdirSync, rmSync, statSync, statfsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

/** A profile with no process id in its name (made before this module) is removed once older than this. */
const OLD_MS = 12 * 3600 * 1000;

const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Free space of the temp folder's disk, in GB (Infinity where it cannot be read). */
export function freeGb(dir = tmpdir()) {
  try { const s = statfsSync(dir); return s.bavail * s.bsize / 2 ** 30; } catch { return Infinity; }
}

/** Removes the profiles named `<prefix><pid>-…` whose process has ended, and those of `prefix` with no pid older than 12 h.
 *  Returns how many it removed. */
export function sweepProfiles(prefix, dir = tmpdir()) {
  let n = 0;
  let names = [];
  try { names = readdirSync(dir); } catch { return 0; }
  for (const name of names) {
    if (!name.startsWith(prefix)) continue;
    const full = path.join(dir, name), m = /^(\d+)-/.exec(name.slice(prefix.length));
    if (m) { if (Number(m[1]) === process.pid || alive(Number(m[1]))) continue; }
    else { try { if (Date.now() - statSync(full).mtimeMs < OLD_MS) continue; } catch { continue; } }
    try { rmSync(full, {recursive: true, force: true}); n++; } catch { /* still held: the next run takes it */ }
  }
  return n;
}

/** A new profile folder `<tmp>/<prefix><pid>-xxxxxx`, after removing the stale ones of `prefix`. Removed again when this
 *  process exits. Throws when the disk still has under `minGb` free: a check that would fill it says so instead. */
export function makeProfile(prefix, {minGb = 3} = {}) {
  const swept = sweepProfiles(prefix);
  const free = freeGb();
  if (free < minGb) throw new Error(`only ${free.toFixed(1)} GB free on the temp disk (${tmpdir()}), under ${minGb} GB, after removing ${swept} stale profile(s) of ${prefix}: free the disk, then run again`);
  const dir = mkdtempSync(path.join(tmpdir(), `${prefix}${process.pid}-`));
  const drop = () => { try { rmSync(dir, {recursive: true, force: true}); } catch { /* the next run's sweep takes it */ } };
  process.once('exit', drop);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.once(sig, () => process.exit(130));
  return dir;
}
