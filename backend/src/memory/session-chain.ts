// The second link of a session chain: a transcript that opens with the summary of an earlier one (the host moved the work to a
// new id without writing `continued-in` in the old file). Measured 06/12: a resume refused for an account mismatch went on in a
// new file whose first line is the summary "... read the full transcript at: ...\2e0dc8cb-....jsonl"; the old file got no
// `continued-in`, so the new file was judged a new session, dated today and titled `Zemory_Claude_6-12-2026` on its own.
// The summary sits in the first lines of the new file, so only its head is read, once per file (the head never changes).
import { closeSync, openSync, readSync } from "node:fs";

const HEAD_BYTES = 512 * 1024;
const FROM = /read the full transcript at: [^"\n]*?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl/;

/** The id of the transcript this one continues, from its opening summary; null when it opens with none. */
export function continuesFrom(file: string): string | null {
  let head: string;
  try {
    const fd = openSync(file, "r");
    try {
      const buf = Buffer.alloc(HEAD_BYTES);
      head = buf.subarray(0, readSync(fd, buf, 0, HEAD_BYTES, 0)).toString("utf8");
    } finally {
      closeSync(fd);
    }
  } catch {
    return null;
  }
  for (const line of head.split("\n")) {
    if (!line.includes('"isCompactSummary":true')) continue;
    const m = FROM.exec(line);
    if (m) return m[1];
  }
  return null;
}

/** The same, kept in the title cache entry of the file (`prev`), so a file is read once. */
export function prevOf(file: string, cache: Record<string, object | undefined>): string | null {
  const hit = cache[file] as { prev?: string | null } | undefined;
  if (hit && hit.prev !== undefined) return hit.prev;
  const prev = continuesFrom(file);
  if (hit) hit.prev = prev;
  return prev;
}
