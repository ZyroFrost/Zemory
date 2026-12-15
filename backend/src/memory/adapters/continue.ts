// Continue (VSCode/JetMemorys extension) adapter. Transcripts:
// ~/.continue/sessions/<id>.json — ONE JSON object per session (whole-mode):
// { sessionId, title, workspaceDirectory (file://), history: [{ message }] }.
// Continue rewrites the file as the chat grows, so we re-parse on change;
// message.id dedupes, and a wholesale delete+reinsert keeps edits consistent.

import { basename, join } from "node:path";
import { readFileSync } from "node:fs";
import { decodeFileUri, imageAttachment, imageLabel, safeReaddir, safeStat, toTranscript } from "./_shared.js";
import type { Adapter, ParsedAttachment, ParsedMessage, ParsedSession, TranscriptFile } from "./types.js";

export const continueAdapter: Adapter = {
  source: "continue",
  mode: "whole",
  signature: join(".continue", "sessions"),

  enumerate(storeRoot: string): TranscriptFile[] {
    const out: TranscriptFile[] = [];
    for (const f of safeReaddir(storeRoot)) {
      if (!f.endsWith(".json") || f === "sessions.json") continue; // sessions.json = index
      const t = toTranscript("continue", join(storeRoot, f));
      if (t) out.push(t);
    }
    return out;
  },

  sessionId(filePath: string): string {
    return "continue-" + basename(filePath).replace(/\.[^.]+$/, "");
  },

  parseFile(filePath: string): ParsedSession | null {
    let o: any;
    try {
      o = JSON.parse(readFileSync(filePath, "utf8"));
    } catch {
      return null;
    }
    // No per-message timestamps in Continue → fall back to file mtime for dates.
    const ts = new Date(safeStat(filePath)?.mtimeMs ?? Date.now()).toISOString();
    const messages: ParsedMessage[] = [];
    let idx = 0;
    for (const h of o.history ?? []) {
      const m = h?.message;
      if (!m) continue;
      const role = m.role;
      if (role !== "user" && role !== "assistant") continue;
      const atts: ParsedAttachment[] = [];
      const content = flatten(m.content, atts);
      if (!content) continue;
      messages.push({
        uuid: m.id ?? `${idx}`,
        role,
        content,
        toolName: null,
        timestamp: ts,
        ...(atts.length ? { attachments: atts } : {}),
      });
      idx++;
    }
    return { cwd: decodeFileUri(o.workspaceDirectory), title: o.title, messages };
  },
};

function flatten(content: unknown, atts?: ParsedAttachment[]): string {
  if (content == null) return "";
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const b of content) {
    if (!b || typeof b !== "object") continue;
    // The old version took ONLY `.text` ⇒ every other block vanished WITHOUT a trace (the same family of fault that lost
    // 93 MB of pictures in the Claude Code layer). Pictures now become attachments + leave a label; an unknown block is still skipped
    // as before — NO guessing at a shape never seen.
    const a = imageAttachment(b);
    if (a) {
      atts?.push(a);
      parts.push(imageLabel(a));
      continue;
    }
    if (typeof (b as any).text === "string") parts.push((b as any).text);
  }
  return parts.join("\n").trim();
}
