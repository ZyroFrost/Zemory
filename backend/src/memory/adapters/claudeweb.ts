// Claude.ai web adapter (origin=web) — twin of `chatgpt.ts`, differing in the SHAPE
// of the data, not in the mechanism: `memory scan-web --platform claude` writes a JSON file
// into ~/.zemory/imports/claude/, `memory scan` picks it up. ONE file → MANY sessions, so
// it uses parseFileMulti like chatgpt.
//
// Differences from ChatGPT — this is why the adapter cannot be shared:
//   · ChatGPT returns `mapping` as a TREE of nodes (you must walk current_node → parent → root then reverse
//     to get the active branch, skipping abandoned edits/regens).
//   · Claude.ai returns `chat_messages` as a FLAT ARRAY already in order — no dead branches,
//     so it only needs reading in sequence. Much simpler.
//   · Role: `sender` is 'human' | 'assistant' (ChatGPT uses `message.author.role`).
//   · Content: `content[]` holds several blocks {type:'text'|'tool_use'|'tool_result'|…};
//     the top-level `text` is a ready-made flat version, used as a fallback.
//
// Keeps the FULL layer intact (article 3 + decision of 2026-07-26): NO cutting, NO summarising.

import { basename, dirname, join } from "node:path";
import { readFileSync } from "node:fs";
import { imageAttachment, imageLabel, readProjectMap, safeReaddir, toTranscript } from "./_shared.js";
import type { Adapter, ParsedAttachment, ParsedMessage, ParsedSessionMulti, TranscriptFile } from "./types.js";

interface ClaudeBlock {
  type?: string;
  text?: string;
  name?: string;
  input?: unknown;
  content?: unknown;
}
interface ClaudeMsg {
  uuid?: string;
  text?: string;
  sender?: string;
  created_at?: string;
  content?: ClaudeBlock[];
}
interface ClaudeConv {
  uuid?: string;
  name?: string;
  created_at?: string;
  updated_at?: string;
  chat_messages?: ClaudeMsg[];
  project_uuid?: string;
  project?: { name?: string; uuid?: string };
  /** Project name stamped in by `memory scan-web` (uuid→name map taken from `…/projects`). */
  __zemory_project?: string;
}

/** One message → full text. Tool blocks are KEPT, labelled like the Claude Code adapter
 *  so `roleMatches()`/`msgRole()` recognise them and rank them correctly at recall. */
function flattenMessage(m: ClaudeMsg, atts?: ParsedAttachment[]): string {
  const blocks = Array.isArray(m.content) ? m.content : [];
  if (!blocks.length) return String(m.text ?? "");
  const parts: string[] = [];
  for (const b of blocks) {
    if (!b || typeof b !== "object") continue;
    const kind = String(b.type ?? "");
    // Images: the same base64 shape as the Claude Code adapter (the same Anthropic API) —
    // split the blob out into `attachments`, leaving only a LABEL in the text. Base64 inside `content`
    // bloats FTS5 without finding anything (lesson of v16/v17).
    if (kind === "image" || kind === "image_url") {
      const a = imageAttachment(b);
      if (a) {
        atts?.push(a);
        parts.push(imageLabel(a));
        continue;
      }
    }
    if (kind === "text" && typeof b.text === "string") parts.push(b.text);
    else if (kind === "tool_use") parts.push(`[tool_use:${b.name ?? "?"}]\n${JSON.stringify(b.input ?? null)}`);
    else if (kind === "tool_result") parts.push(`[tool_result]\n${typeof b.content === "string" ? b.content : JSON.stringify(b.content ?? null)}`);
    else if (kind === "thinking" && typeof b.text === "string") parts.push(`[thinking]\n${b.text}`);
  }
  const joined = parts.join("\n").trim();
  // Fallback: an unknown block (a new type Anthropic adds later) still has the flat `text` —
  // better to store the flat version than lose the whole message.
  return joined || String(m.text ?? "");
}

export const claudeWebAdapter: Adapter = {
  source: "claude-web",
  origin: "web",
  mode: "whole",
  signature: join(".zemory", "imports", "claude"),

  enumerate(storeRoot: string): TranscriptFile[] {
    const out: TranscriptFile[] = [];
    for (const f of safeReaddir(storeRoot)) {
      if (!f.endsWith(".json")) continue;
      if (f.startsWith("_")) continue; // sidecar (e.g. _projects.json), not a transcript
      const t = toTranscript("claude-web", join(storeRoot, f));
      if (t) out.push(t);
    }
    return out;
  },

  sessionId(filePath: string): string {
    return "claudeweb-file-" + basename(filePath).replace(/\.[^.]+$/, "");
  },

  parseFileMulti(filePath: string): ParsedSessionMulti[] | null {
    let data: unknown;
    try {
      data = JSON.parse(readFileSync(filePath, "utf8"));
    } catch {
      return null;
    }
    // Accepts both a bare array and {conversations:[…]} — the two dump forms seen so far.
    const convs: ClaudeConv[] = Array.isArray(data)
      ? (data as ClaudeConv[])
      : Array.isArray((data as { conversations?: unknown }).conversations)
        ? ((data as { conversations: ClaudeConv[] }).conversations)
        : [];

    // uuid→Project name map, placed next to the transcript as `_projects.json` (written by
    // `scan-web`). Needed because claude.ai's DETAIL payload — the one written to file —
    // only has `project_uuid`, while `project` is NULL (measured 2026-07-30); the flat list
    // is the one with `project:{name}`. No map ⇒ the project_root label is the raw uuid.
    const projectNames = readProjectMap(dirname(filePath));

    const out: ParsedSessionMulti[] = [];
    for (const conv of convs) {
      if (!conv || typeof conv !== "object") continue;
      const raw = Array.isArray(conv.chat_messages) ? conv.chat_messages : [];
      const messages: ParsedMessage[] = [];
      for (const m of raw) {
        const atts: ParsedAttachment[] = [];
        const content = flattenMessage(m, atts);
        if (!content.trim()) continue;
        messages.push({
          uuid: m.uuid ?? null,
          // 'human' is what Claude.ai calls the user — mapped to 'user' to match every
          // other adapter, otherwise the role filter would miss a whole source.
          role: m.sender === "assistant" ? "assistant" : "user",
          content,
          toolName: null,
          timestamp: m.created_at ?? null,
          ...(atts.length ? { attachments: atts } : {}),
        });
      }
      if (!messages.length) continue;
      const cid = conv.uuid ?? String(out.length);
      // claude.ai's Project ("folder") → project_root so recall can filter. Order:
      // name stamped by scan-web → name looked up in `_projects.json` → `project.name` (only in
      // the flat list) → raw uuid (still groups correctly, just a hard-to-read label).
      const puuid = conv.project_uuid?.trim() || conv.project?.uuid?.trim() || undefined;
      const project =
        conv.__zemory_project?.trim() ||
        (puuid && projectNames[puuid]?.trim()) ||
        conv.project?.name?.trim() ||
        puuid ||
        undefined;
      out.push({
        sessionId: `claudeweb-${cid}`,
        title: conv.name?.trim() || undefined,
        project,
        messages,
      });
    }
    return out.length ? out : null;
  },
};
