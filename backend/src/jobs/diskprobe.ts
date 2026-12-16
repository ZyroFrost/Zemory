// Probes the capacity of the machine's disk drives — runs in a CHILD PROCESS, for the same reason as `driveprobe.ts`.
//
// Why a child process: `statfs` on a hung cloud/network drive does NOT return and does
// NOT throw — it just sits there. A real case was measured on this very machine (Google Drive File Stream hung at
// the operating-system level, every syscall on `G:` stalled). Calling it directly in the daemon freezes the whole
// HTTP surface; calling it in a child means on timeout the child is killed, and the daemon is unharmed.
import { statfsSync } from "node:fs";

export interface DiskInfo {
  /** Drive root, e.g. `C:\` (Windows) or `/` (POSIX). */
  root: string;
  total: number;
  free: number;
}

/** Roots to try. Windows: A..Z. POSIX: only `/` — other mounts cannot be guessed by name. */
function candidateRoots(): string[] {
  if (process.platform !== "win32") return ["/"];
  const out: string[] = [];
  for (let c = 65; c <= 90; c++) out.push(String.fromCharCode(c) + ":\\");
  return out;
}

export function probeDisks(): DiskInfo[] {
  const out: DiskInfo[] = [];
  for (const root of candidateRoots()) {
    try {
      const s = statfsSync(root);
      const total = Number(s.blocks) * Number(s.bsize);
      const free = Number(s.bavail) * Number(s.bsize);
      // A drive that does not exist makes `statfs` throw; a drive that exists but reports 0 bytes (empty disk drive, memory card pulled out)
      // is NOT included — a 0/0 bar says nothing, it only makes the reader hesitate.
      if (total > 0) out.push({ root, total, free });
    } catch {
      /* this drive does not exist — skip it, that is the normal case */
    }
  }
  return out;
}

// Entry point of the child: `node dist/jobs/diskprobe.js` → one JSON line on stdout.
// Kept in ONE module with the logic so there is exactly one implementation, no second copy to drift.
if (process.argv[1]?.replace(/\\/g, "/").endsWith("jobs/diskprobe.js")) {
  process.stdout.write(JSON.stringify(probeDisks()));
}
