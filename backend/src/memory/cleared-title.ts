// A session opened by `/clear` starts with the title of the session it replaced: the host copies it to the top of the new transcript,
// before the `/clear` line (23/12: all 116 such transcripts of this machine). It is the other session's name, so until somebody
// gives this one a name it has none of its own, and it gets the one of its day like any untitled session. From 22/12 18:21 to
// 23/12 it kept the old one: two conversations under one name and an old date, and the person asked why it was not renamed.
import { closeSync, openSync, readSync, statSync } from "node:fs";

const HEAD = 128 * 1024;

/** Is `title`, the one the session holds now, still the one `/clear` handed it? */
export function titleFromClear(file: string, title: string): boolean {
  let head: string;
  try {
    const buf = Buffer.alloc(Math.min(statSync(file).size, HEAD)), fd = openSync(file, "r");
    try { readSync(fd, buf, 0, buf.length, 0); } finally { closeSync(fd); }
    head = buf.toString("utf8");
  } catch {
    return false;
  }
  let first: string | null = null;
  for (const line of head.split("\n")) {
    let o: { type?: string; customTitle?: unknown; isMeta?: boolean; message?: { content?: unknown } };
    try { o = JSON.parse(line); } catch { continue; }
    if (o.type === "custom-title" && first === null) first = String(o.customTitle ?? "");
    if (o.type === "assistant") return false; // the talk has begun: a `/clear` further down is not the one that opened it
    if (o.type !== "user" || o.isMeta || typeof o.message?.content !== "string") continue;
    return first === title && /^\s*<command-name>\/clear</.test(o.message.content);
  }
  return false;
}
