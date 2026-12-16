// Line helpers of the mirror's three-way merge (mirrorstate.ts): cut a file into lines, and write a merge back in this machine's
// line endings. Pure functions, no state.

/**
 * Cut a file into lines for a merge. A trailing `\r` is taken off each line - else a CRLF file and an LF file share no line, and
 * merge3 reads the whole file as changed. The empty piece after a final newline is kept: it is how the file ends.
 */
export function splitLines(b: Buffer): string[] {
  return b.toString("utf8").split("\n").map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));
}

/** The line ending of THIS machine's copy: the merge is written over it, so it follows it. */
export function eolOf(b: Buffer): string {
  return b.toString("utf8").includes("\r\n") ? "\r\n" : "\n";
}

/**
 * The bytes of a merge, in this machine's line endings. `splitLines` keeps the empty piece after a final newline, so the join
 * alone already ends the file the way the three versions did. 16/12: the join was followed by one more newline, so every merge
 * grew the file by a blank line at its end - harness copies came back from the other machine with two extra blank lines and read
 * as edited here (the app-report translation, lang_scan, the check scripts).
 */
export function mergedText(lines: string[], mine: Buffer): Buffer {
  return Buffer.from(lines.join(eolOf(mine)), "utf8");
}
