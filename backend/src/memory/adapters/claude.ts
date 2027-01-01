// Claude Code adapter. Transcripts: ~/.claude/projects/<proj>/<id>.jsonl
// (append-mode jsonl). Each line is one record; user/assistant carry messages.

import { basename, join } from "node:path";
import { typedBy, wordsOf } from "../../docs/person-word.js";
import { imageAttachment, imageLabel, isDir, safeReaddir, toTranscript } from "./_shared.js";
import type { Adapter, ParsedAttachment, ParsedLine, TranscriptFile } from "./types.js";

export const claudeAdapter: Adapter = {
  source: "claude-code",
  mode: "append",
  signature: join(".claude", "projects"),

  enumerate(storeRoot: string): TranscriptFile[] {
    const out: TranscriptFile[] = [];
    for (const proj of safeReaddir(storeRoot)) {
      const projPath = join(storeRoot, proj);
      if (!isDir(projPath)) continue;
      for (const f of safeReaddir(projPath)) {
        if (!f.endsWith(".jsonl")) continue;
        const t = toTranscript("claude-code", join(projPath, f));
        if (t) out.push(t);
      }
    }
    return out;
  },

  sessionId(filePath: string): string {
    return basename(filePath).replace(/\.[^.]+$/, "");
  },

  parseLine(line: string): ParsedLine {
    const trimmed = line.trim();
    if (!trimmed) return { kind: "skip" };
    let o: any;
    try {
      o = JSON.parse(trimmed);
    } catch {
      return { kind: "skip" };
    }

    // User-set session name (Claude Code `/title`) — WINS over the AI-generated
    // title. Stored as its own record: {type:"custom-title", customTitle:"..."}.
    if (o.type === "custom-title" && typeof o.customTitle === "string" && o.customTitle.trim()) {
      return { kind: "title", title: o.customTitle.trim(), custom: true };
    }
    if (o.type === "ai-title" && typeof o.aiTitle === "string") {
      return { kind: "title", title: o.aiTitle };
    }
    // FILES THE USER DRAGS INTO THE CHAT — a separate record at line level (NOT inside
    // `message.content`, so `flatten()` never sees it). The transcript carries the full
    // content in `attachment.content.file.content`.
    //
    // Only accepts `type:"file"` and the person's own line (below). Other `attachment` kinds are Claude Code's INTERNAL metadata
    // (`todo_reminder` 3.838 · `queued_command` of the host 520 · `deferred_tools_delta` · `skill_listing`…)
    // — ingesting them is junk. Also does NOT ingest `edited_text_file` (just a line-numbered snippet of a
    // file already in the repo) and does NOT touch `~/.claude/file-history/` (5,009 files · 211 MB of
    // snapshots of the repo's own code ⇒ building a second store, against constitution article 3, DB bloat +35.7%).
    // Measured 2026-07-26: this kind is only 62 files · 0.2 MB — cheap, and it is data that exists NOWHERE else.
    if (o.type === "attachment") {
      const a = o.attachment;
      // A LINE THE PERSON TYPED WHILE THE AGENT WORKED — the host keeps it as a `queued_command` record of its own and writes no
      // `user` record for it, so it reached the memory nowhere: the store held the agent's answer and not what it answered, and
      // the Chat page lost the line once the live talk was gone. Measured 2026-12-27 on one machine: 2,811 such lines in 271 of
      // 387 transcripts. The host queues its own notices the same way (a finished background task): only `origin.kind: human`
      // is the person. The text is a string or blocks (a pasted picture), read like any message.
      if (a?.type === "queued_command" && a?.origin?.kind === "human") {
        const { text, attachments } = flatten(a.prompt);
        if (!text) return { kind: "skip" };
        return {
          kind: "message",
          msg: { uuid: o.uuid ?? null, role: byProgram(o) ? "host" : "user", content: text, toolName: null, timestamp: o.timestamp ?? a.timestamp ?? null, ...(attachments.length ? { attachments } : {}) },
        };
      }
      const body = a?.type === "file" ? a?.content?.file?.content : undefined;
      if (typeof body !== "string" || !body.trim()) return { kind: "skip" };
      const name = typeof a.filename === "string" ? a.filename : (a?.content?.file?.filePath ?? "(file)");
      return {
        kind: "message",
        msg: {
          uuid: o.uuid ?? null,
          role: "user", // a file the USER dragged in — belongs to the user turn
          content: `[file:${name}]\n${body}`,
          toolName: "attachment",
          timestamp: o.timestamp ?? null,
        },
      };
    }
    if (o.type === "user" || o.type === "assistant") {
      const m = o.message ?? {};
      rememberToolPaths(m.content);
      const { text, attachments } = flatten(m.content);
      // IMAGES RETURNED BY THE `Read` TOOL — they sit in `toolUseResult.file.base64`, OUTSIDE
      // `message.content`, so `flatten()` never sees them (exactly the "two write paths" trap already
      // hit with the `attachment` record). Measured 2026-07-28: 166 images exist only on this path.
      // This is also the ONLY place with a real ORIGINAL NAME: join `tool_use_id` back to the `file_path`
      // of the tool call — measured 166/166 = 100% joined correctly.
      const viaTool = toolResultImage(o);
      if (viaTool) {
        attachments.push(viaTool);
        return {
          kind: "message",
          msg: {
            uuid: o.uuid ?? null,
            role: m.role ?? o.type,
            content: `${text ? text + "\n" : ""}${imageLabel(viaTool)}`,
            toolName: firstTool(m.content) ?? "read-image",
            timestamp: o.timestamp ?? null,
            attachments,
          },
        };
      }
      if (!text) return o.cwd ? { kind: "meta", cwd: o.cwd } : { kind: "skip" };
      // a wait or watch notice is plumbing, never memory (the person 05/12: such notices dilute Global Memory): the run watch's
      // wake, the mail waiter's take-over, a Monitor beat or expiry. The agent read it in its session; Global Memory skips it.
      if ((m.role ?? o.type) === "user" && WAIT_NOISE.test(text)) return o.cwd ? { kind: "meta", cwd: o.cwd } : { kind: "skip" };
      return {
        kind: "message",
        msg: {
          uuid: o.uuid ?? null,
          role: sideOf(o, text),
          content: text,
          toolName: firstTool(m.content),
          timestamp: o.timestamp ?? null,
          ...(attachments.length ? { attachments } : {}),
        },
      };
    }
    if (o.cwd) return { kind: "meta", cwd: o.cwd };
    return { kind: "skip" };
  },
};

/** A record of a run no person sat at, or of a subagent: a program or an agent wrote what stands on the person's side there. */
const byProgram = (o: any): boolean => o.isSidechain === true || /^sdk-/.test(String(o.entrypoint ?? ""));
/** On whose side a record stands. The host writes texts of its own in the person's place too: a skill, a hook's word, a summary, a letter typed in, the prompt a
 *  program starts a run with. Kept as `user` they could not be told from the person's lines on the machine the memory travels to, which has no transcript to ask.
 *  They are `host`, by the same test the guards read a transcript with. What a tool printed stays `user`, with its mark at the head; a picture sent without a word
 *  is the person's. */
function sideOf(o: any, text: string): string {
  const role = o.message?.role ?? o.type;
  if (role !== "user" || text.startsWith("[tool_result]")) return role;
  const typed = wordsOf(o.message?.content).trim() ? typedBy(o) !== "" : !o.isMeta;
  return typed && !byProgram(o) ? role : "host";
}

// The binary storage threshold + the image block reader are now SHARED in `_shared.ts` (`MAX_BLOB_BYTES`,
// `imageAttachment`, `imageLabel`): before, only this file knew how to read images, so the other 4 adapters
// silently dropped every non-text block. One definition — duplicating a parser is the sure way
// for two copies to drift apart (lesson F1 "duplicated source").
// Measured on the real corpus 2026-07-28: 1,245 images, p90 182 KB, max 1.28 MB, total 93 MB ⇒ a
// ceiling of 8 MB is generous, almost nobody reaches it.

/**
 * `tool_use_id` → file path of the tool call, so images returned by `Read` can recover their
 * ORIGINAL NAME. The `parseLine` contract has no per-file hook so this table is module level; Anthropic's
 * ids (`toolu_…`) are globally unique so there is no fear of collisions between files.
 * CAPPED: one scan goes through hundreds of transcripts, unchecked the table would grow without limit
 * in a long-running daemon. Past the cap, drop the old half — losing a name loses a convenience, not
 * data (the image still goes in, it just falls back to the fallback name).
 */
const WAIT_NOISE = /\[zemory-watch\] run `|a newer waiter of this session took over|<summary>Monitor event: [^<]*<\/summary>\s*<event>HEARTBEAT |\[Monitor expired after /;
const TOOL_PATH_CAP = 5000;
const toolPaths = new Map<string, string>();

function rememberToolPaths(content: unknown): void {
  if (!Array.isArray(content)) return;
  for (const b of content) {
    if (!b || typeof b !== "object") continue;
    const blk = b as any;
    if (blk.type !== "tool_use" || typeof blk.id !== "string") continue;
    const inp = blk.input ?? {};
    const p = inp.file_path ?? inp.path ?? inp.notebook_path;
    if (typeof p !== "string" || !p) continue;
    if (toolPaths.size >= TOOL_PATH_CAP) {
      for (const k of [...toolPaths.keys()].slice(0, Math.floor(TOOL_PATH_CAP / 2))) toolPaths.delete(k);
    }
    toolPaths.set(blk.id, p);
  }
}

/** The image sits in `toolUseResult.file.base64` (the result of `Read` on an image file), with the original name. */
function toolResultImage(rec: any): ParsedAttachment | null {
  const file = rec?.toolUseResult?.file;
  if (!file || typeof file !== "object" || typeof file.base64 !== "string" || !file.base64) return null;
  const a = imageAttachment({ type: "image", source: { type: "base64", media_type: file.type, data: file.base64 } });
  if (!a) return null;
  const tid =
    (typeof rec.tool_use_id === "string" && rec.tool_use_id) ||
    (Array.isArray(rec?.message?.content) ? rec.message.content.find((b: any) => b?.tool_use_id)?.tool_use_id : null);
  const p = tid ? toolPaths.get(tid) : undefined;
  if (p) {
    a.srcPath = p;
    a.name = basename(p);
  }
  return a;
}

function flatten(content: unknown): { text: string; attachments: ParsedAttachment[] } {
  if (content == null) return { text: "", attachments: [] };
  if (typeof content === "string") return { text: content.trim(), attachments: [] };
  if (!Array.isArray(content)) return { text: "", attachments: [] };
  const parts: string[] = [];
  const attachments: ParsedAttachment[] = [];
  for (const b of content) {
    if (!b || typeof b !== "object") continue;
    const block = b as any;
    switch (block.type) {
      case "text":
        if (typeof block.text === "string") parts.push(block.text);
        break;
      case "tool_use":
        parts.push(`[tool_use:${block.name}] ${JSON.stringify(block.input ?? {})}`);
        break;
      case "tool_result":
        parts.push(`[tool_result] ${resultText(block.content)}`);
        break;
      // `document` goes in the SAME branch as `image`: the same `source.base64` shape (measured on a
      // real transcript 2026-09-15). Before, it fell into the default branch ⇒ documents sent
      // to the agent were silently lost right at ingest — the same family of bug that lost 93 MB of images back on 07-28.
      case "document":
      case "image": {
        // Measured 2026-07-28: 1,245 image blocks / 93 MB sit in transcripts, and this branch
        // DID NOT EXIST BEFORE ⇒ all of them were silently dropped at ingest. Now split out into
        // `attachments`, leaving only ONE LABEL LINE in the text: base64 going into `content`
        // inflates FTS5 without finding anything (lesson v16/v17).
        const a = imageAttachment(block);
        if (a) {
          attachments.push(a);
          parts.push(imageLabel(a));
        }
        break;
      }
      // 'thinking' intentionally skipped: large, internal, noisy.
    }
  }
  return { text: parts.join("\n").trim(), attachments };
}

function firstTool(content: unknown): string | null {
  if (!Array.isArray(content)) return null;
  for (const b of content) {
    if (b && typeof b === "object" && (b as any).type === "tool_use") return (b as any).name ?? null;
  }
  return null;
}

function resultText(c: unknown): string {
  if (typeof c === "string") return c;
  if (Array.isArray(c)) {
    return c
      .map((b) => (b && typeof b === "object" && (b as any).type === "text" ? (b as any).text : ""))
      .join("\n");
  }
  return c == null ? "" : JSON.stringify(c);
}
