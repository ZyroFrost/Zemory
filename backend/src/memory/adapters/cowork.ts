// Cowork (claude.ai) web adapter — lane `claude-cowork`, origin=web.
//
// Cowork is an AGENT session running on claude.ai, NOT a regular chat: it is not in
// `chat_conversations` but in `/v1/code/sessions`, so this whole lane used to fall outside the
// memory and the log said *"every decision discussed in Cowork cannot be looked up again"*.
//
// Shape (measured 2026-07-31 on a real session, 218 events):
//   · `user`      → `payload.message.content` is a **STRING**
//   · `assistant` → `payload.message.content` is an **ARRAY of blocks** `{type:'text',text}`
//   · the rest (`system` · `control_request/response` · `env_manager_log` · `result` ·
//     `active_goal` · `prompt_suggestion` · `rate_limit_event`) is control/log — DROPPED.
//     This filters by ROLE, it does not cut content: only the two kinds above are conversation.

import { basename, join } from "node:path";
import { readFileSync } from "node:fs";
import { safeReaddir, toTranscript } from "./_shared.js";
import type { Adapter, ParsedMessage, ParsedSessionMulti, TranscriptFile } from "./types.js";

interface CoworkEvent {
  event_id?: string;
  event_type?: string;
  created_at?: string;
  sequence_num?: number;
  payload?: { message?: { content?: unknown; role?: string }; uuid?: string };
}
interface CoworkSession {
  id?: string;
  title?: string;
  created_at?: string;
  last_event_at?: string;
  events?: CoworkEvent[];
}

/** The content of one event → text. The two roles have two different shapes (see the top of the file). */
function eventText(e: CoworkEvent): string {
  const c = e.payload?.message?.content;
  if (typeof c === "string") return c;
  if (!Array.isArray(c)) return "";
  const parts: string[] = [];
  for (const b of c as { type?: string; text?: string; name?: string; input?: unknown; content?: unknown }[]) {
    if (!b || typeof b !== "object") continue;
    const kind = String(b.type ?? "");
    if (kind === "text" && typeof b.text === "string") parts.push(b.text);
    // Keep tool blocks, labelled by the same convention as the other Claude adapters — FULL layer (constitution article 3).
    else if (kind === "tool_use") parts.push(`[tool_use:${b.name ?? "?"}]\n${JSON.stringify(b.input ?? null)}`);
    else if (kind === "tool_result") parts.push(`[tool_result]\n${typeof b.content === "string" ? b.content : JSON.stringify(b.content ?? null)}`);
    else if (kind === "thinking" && typeof b.text === "string") parts.push(`[thinking]\n${b.text}`);
  }
  return parts.join("\n").trim();
}

export const coworkAdapter: Adapter = {
  source: "claude-cowork",
  origin: "web",
  mode: "whole",
  signature: join(".zemory", "imports", "cowork"),

  enumerate(storeRoot: string): TranscriptFile[] {
    const out: TranscriptFile[] = [];
    for (const f of safeReaddir(storeRoot)) {
      if (!f.endsWith(".json") || f.startsWith("_")) continue;
      const t = toTranscript("claude-cowork", join(storeRoot, f));
      if (t) out.push(t);
    }
    return out;
  },

  sessionId(filePath: string): string {
    return "cowork-file-" + basename(filePath).replace(/\.[^.]+$/, "");
  },

  parseFileMulti(filePath: string): ParsedSessionMulti[] | null {
    let data: unknown;
    try {
      data = JSON.parse(readFileSync(filePath, "utf8"));
    } catch {
      return null;
    }
    const sessions: CoworkSession[] = Array.isArray(data) ? (data as CoworkSession[]) : [];
    const out: ParsedSessionMulti[] = [];
    for (const s of sessions) {
      if (!s || typeof s !== "object") continue;
      const events = Array.isArray(s.events) ? s.events : [];
      const messages: ParsedMessage[] = [];
      for (const e of events) {
        const role = e?.event_type === "assistant" ? "assistant" : e?.event_type === "user" ? "user" : null;
        if (!role) continue; // control/log — not conversation
        const content = eventText(e);
        if (!content.trim()) continue;
        messages.push({
          uuid: e.event_id ?? e.payload?.uuid ?? null,
          role,
          content,
          toolName: null,
          timestamp: e.created_at ?? null,
        });
      }
      if (!messages.length) continue;
      out.push({
        sessionId: `coworkweb-${s.id ?? out.length}`,
        title: s.title?.trim() || undefined,
        messages,
      });
    }
    return out.length ? out : null;
  },
};
