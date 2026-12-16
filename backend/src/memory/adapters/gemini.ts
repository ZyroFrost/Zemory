// Gemini (gemini.google.com) web adapter — lane `gemini-web`, origin=web. **PULL PATH OPENED 2026-09-11.**
//
// This platform has NO REST for history (measured 2026-09-10): everything goes through the internal RPC
// `POST /_/BardChatUi/data/batchexecute`. The 09-11 round probed both ends on a LOGGED-IN session —
// `MaZiqc` (list) and `hNvQHb` (detail); the routes, parameters and side measurements live in the
// `GEMINI_CALL` block in `memory/scanweb.ts` and `plan/07 §17.2`.
//
// `scanweb` already peels off the heaviest part (the batchexecute frame + arrays nested by POSITION), so this file
// only receives one flat, stable shape:
//   { conversationId, title?, turns:[ { rid, at, user, model } ] }
//
// TWO CONSTRAINTS not to forget — both are silent ways to break:
//  ① **Turns come back NEWEST FIRST** (epoch descending). Without reversing, recall reads the conversation backwards,
//     and the session's `started_at`/`ended_at` are upside down too.
//  ② **The dedup key is the platform's own `rid` (`r_<hex>`), NOT the ordinal index.** Numbering by
//     order means one new turn shifts every id by one ⇒ the next scan re-ingests the whole conversation as
//     DUPLICATE messages (dedup is `UNIQUE(session_id, uuid)`).

import { basename, join } from "node:path";
import { readFileSync } from "node:fs";
import { safeReaddir, toTranscript } from "./_shared.js";
import type { Adapter, ParsedMessage, ParsedSessionMulti, TranscriptFile } from "./types.js";

interface GeminiTurn {
  rid?: string | null;
  at?: number | null;
  user?: string | null;
  model?: string | null;
}
interface GeminiConv {
  conversationId?: string;
  title?: string | null;
  turns?: GeminiTurn[];
}

/** epoch SECONDS → ISO. Returns `null` when the platform gives no timestamp (measured: 1/30 list entries lack it). */
function tsOf(at: number | null | undefined): string | null {
  return typeof at === "number" && at > 0 ? new Date(at * 1000).toISOString() : null;
}

export const geminiAdapter: Adapter = {
  source: "gemini-web",
  origin: "web",
  mode: "whole",
  signature: join(".zemory", "imports", "gemini"),

  enumerate(storeRoot: string): TranscriptFile[] {
    const out: TranscriptFile[] = [];
    for (const f of safeReaddir(storeRoot)) {
      if (!f.endsWith(".json")) continue;
      if (f.startsWith("_")) continue; // sidecar (`_pulled.json`…), not a transcript
      const t = toTranscript("gemini-web", join(storeRoot, f));
      if (t) out.push(t);
    }
    return out;
  },

  /** Session key by FILE NAME — stable and needs no parsing (same way as `cowork`). */
  sessionId(filePath: string): string {
    return "gemini-file-" + basename(filePath).replace(/.[^.]+$/, "");
  },

  // Contract: `whole` + `parseFileMulti` (one file, several sessions — `plan/07 §9`), exactly like the other two web
  // adapters. Returning `null` = "cannot read this file", and `ingestFile` treats it exactly that way: skip, do not
  // write `ingest_state`, so the next scan ingests it fully again, nothing lost.
  // This platform's session prefix is `geminiweb-` — declared in `PLATFORMS.gemini.sessionPrefix`, and
  // `scanweb-platforms.test` compares the two values so they cannot drift.
  parseFileMulti(filePath: string): ParsedSessionMulti[] | null {
    let data: unknown;
    try {
      data = JSON.parse(readFileSync(filePath, "utf8"));
    } catch {
      return null;
    }
    const convs: GeminiConv[] = Array.isArray(data)
      ? (data as GeminiConv[])
      : Array.isArray((data as { conversations?: unknown })?.conversations)
        ? (data as { conversations: GeminiConv[] }).conversations
        : [];

    const out: ParsedSessionMulti[] = [];
    for (const conv of convs) {
      if (!conv || typeof conv !== "object") continue;
      const turns = Array.isArray(conv.turns) ? conv.turns : [];
      // REVERSE THE ORDER: the platform returns newest-first (constraint ① at the top of the file).
      const chrono = [...turns].reverse();
      const messages: ParsedMessage[] = [];
      for (let i = 0; i < chrono.length; i++) {
        const t = chrono[i];
        if (!t || typeof t !== "object") continue;
        // The platform's durable key; missing (the platform changed format) ⇒ fall back to the position in the REVERSED SEQUENCE — still stable
        // when the conversation only GROWS at the end, exactly how a conversation grows.
        const rid = typeof t.rid === "string" && t.rid ? t.rid : `t${i}`;
        const ts = tsOf(t.at);
        const user = typeof t.user === "string" ? t.user.trim() : "";
        const model = typeof t.model === "string" ? t.model.trim() : "";
        if (user) messages.push({ uuid: `${rid}#u`, role: "user", content: user, toolName: null, timestamp: ts });
        if (model) messages.push({ uuid: `${rid}#a`, role: "assistant", content: model, toolName: null, timestamp: ts });
      }
      if (!messages.length) continue;
      const cid = typeof conv.conversationId === "string" && conv.conversationId ? conv.conversationId : String(out.length);
      out.push({
        sessionId: `geminiweb-${cid}`,
        title: conv.title?.trim() || undefined,
        messages,
      });
    }
    return out.length ? out : null;
  },
};
