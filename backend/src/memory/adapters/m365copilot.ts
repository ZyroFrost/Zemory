// Microsoft 365 Copilot — lane `m365copilot-web`, origin=web. **PULL PATH OPENED 2026-09-11.**
//
// 🔴 This platform is ENTIRELY DIFFERENT from the other two Copilots, and differs where it COSTS most: a **COMPANY account** (Entra ID),
// not a personal account. Three systems share the name — see `plan/07 §17.3` and the `mscopilot` adapter.
//
// 🔄 **Two of the three pessimistic constraints of the DECLARED version were DISPROVED BY MEASUREMENT** (that version was written the same
// morning, before there was a real session). The old part said *"the history lives in Substrate, the official path is
// Microsoft Graph + admin consent"* and concluded *"the `loginOnly` tier may be the FINAL STOP"*. Measured on a
// signed-in company session: the web surface reads history with exactly two calls **on the same origin, authenticated
// by the page's own cookie** — no MSAL token, no admin rights. Path + figures:
// the `M365_LIST` block in `memory/scanweb.ts`.
//   ① **Tenant policy** STILL stands: the organisation may block automation / unknown browsers,
//      and a company session demands MFA again periodically. That is an outside condition, not a design
//      limit — a failure from it makes the surface report `need-login`, as it should.
//
// SHAPE of a conversation (measured on 4 REAL conversations — `plan/07 §1` forbids guessing):
//   { conversationId, chatName, createTimeUtc, updateTimeUtc, messages:[…] }
// and each message:
//   · `author`      'user' | 'bot'                     → role user | assistant
//   · `text`        the PERSON's words (measured 631 chars)  → used directly
//   · `adaptiveCards[0].body[].text`  the BOT's words  → **this is the real answer**
//        (measured 4 conversations: `text` of a bot message = 0 chars, card = 4310 · 1756 · 978 · 2325)
//   · `messageType:'Progress'`  internal progress line → KEPT but demoted, see below
//   · `imageName`   a message with an image: only the NAME, NO bytes (images on a separate CDN,
//     `asyncMediaDistributionObjectsBaseUrl`) ⇒ leaves a LABEL, does not invent an empty attachment.
//
// Why `Progress` messages are KEPT instead of dropped: the `messages` layer is the FULL layer (`plan/06 §6`), cutting here cuts
// the source. But they are machine noise, not conversation ⇒ stamped with `toolName` so the ranking demotes
// them below prose (`TOOL_DEMOTE`, `plan/17 §1.4`) and keeps them out of the embedding scope
// (`EMBED_TOOLS_DEFAULT`). The facts are kept without diluting recall.

import { basename, join } from "node:path";
import { readFileSync } from "node:fs";
import { safeReaddir, toTranscript } from "./_shared.js";
import type { Adapter, ParsedMessage, ParsedSessionMulti, TranscriptFile } from "./types.js";

interface M365Card {
  body?: { type?: string; text?: string }[];
}
interface M365Msg {
  messageId?: string;
  author?: string;
  text?: string;
  createdAt?: string;
  timestamp?: string;
  messageType?: string;
  imageName?: string;
  spokenText?: string;
  adaptiveCards?: M365Card[];
}
interface M365Conv {
  conversationId?: string;
  chatName?: string | null;
  createTimeUtc?: number | null;
  updateTimeUtc?: number | null;
  messages?: M365Msg[];
}

/** Text of one message. The order is deliberate: `text` (person) → card (bot) → `spokenText` (fallback when
 *  Microsoft changes the card format) → image label. Returns empty ⇒ the caller drops that message, does NOT write an empty row. */
function messageText(m: M365Msg): string {
  const direct = typeof m.text === "string" ? m.text.trim() : "";
  if (direct) return direct;
  const parts: string[] = [];
  for (const c of Array.isArray(m.adaptiveCards) ? m.adaptiveCards : []) {
    for (const b of Array.isArray(c?.body) ? c.body! : []) {
      if (b && typeof b.text === "string" && b.text.trim()) parts.push(b.text);
    }
  }
  const joined = parts.join("\n").trim();
  if (joined) return joined;
  const spoken = typeof m.spokenText === "string" ? m.spokenText.trim() : "";
  if (spoken) return spoken;
  // A message with ONLY an image: no bytes to store, but "there was an image here" is a fact worth keeping.
  const img = typeof m.imageName === "string" ? m.imageName.trim() : "";
  return img ? `[image:${img}]` : "";
}

export const m365CopilotAdapter: Adapter = {
  source: "m365copilot-web",
  origin: "web",
  mode: "whole",
  signature: join(".zemory", "imports", "m365copilot"),

  enumerate(storeRoot: string): TranscriptFile[] {
    const out: TranscriptFile[] = [];
    for (const f of safeReaddir(storeRoot)) {
      if (!f.endsWith(".json")) continue;
      if (f.startsWith("_")) continue; // sidecar (`_pulled.json`…), not a transcript
      const t = toTranscript("m365copilot-web", join(storeRoot, f));
      if (t) out.push(t);
    }
    return out;
  },

  /** Session key by FILE NAME — stable and needs no parsing (same way as the other web adapters). */
  sessionId(filePath: string): string {
    return "m365copilot-file-" + basename(filePath).replace(/.[^.]+$/, "");
  },

  parseFileMulti(filePath: string): ParsedSessionMulti[] | null {
    let data: unknown;
    try {
      data = JSON.parse(readFileSync(filePath, "utf8"));
    } catch {
      return null;
    }
    // `scan-web` writes an ARRAY of conversations per batch; also accepts `{conversations:[…]}` so a hand-made
    // dump loads too (same breadth as `claudeweb`).
    const convs: M365Conv[] = Array.isArray(data)
      ? (data as M365Conv[])
      : Array.isArray((data as { conversations?: unknown })?.conversations)
        ? (data as { conversations: M365Conv[] }).conversations
        : [];

    const out: ParsedSessionMulti[] = [];
    for (const conv of convs) {
      if (!conv || typeof conv !== "object") continue;
      const messages: ParsedMessage[] = [];
      for (const m of Array.isArray(conv.messages) ? conv.messages : []) {
        if (!m || typeof m !== "object") continue;
        const kind = typeof m.messageType === "string" && m.messageType.trim() ? m.messageType.trim() : null;
        const body = messageText(m);
        if (!body) continue;
        messages.push({
          uuid: typeof m.messageId === "string" && m.messageId ? m.messageId : null,
          // 'bot' is what M365 calls the assistant — mapped to 'assistant' to match every other adapter; without the mapping
          // the role filter misses a whole source (same lesson as `sender:'human'` of claude.ai).
          role: m.author === "bot" ? "assistant" : "user",
          content: kind ? `[${kind}]\n${body}` : body,
          toolName: kind,
          timestamp: m.createdAt ?? m.timestamp ?? null,
        });
      }
      if (!messages.length) continue;
      const cid = typeof conv.conversationId === "string" && conv.conversationId ? conv.conversationId : String(out.length);
      out.push({
        sessionId: `m365copilotweb-${cid}`,
        title: conv.chatName?.trim() || undefined,
        messages,
      });
    }
    return out.length ? out : null;
  },
};
