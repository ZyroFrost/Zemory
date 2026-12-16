// GitHub Copilot (github.com/copilot) web adapter — lane `copilot-web`, origin=web. **DECLARED, NOT PARSED YET.**
//
// Why an adapter that cannot read anything yet is still worth having: the Sources tree builds the platform list from
// `allAdapters()` (see `memory/scope.ts`, the "standard set" block), so an unregistered source is INVISIBLE
// in the UI — even after the user has finished signing in. That is exactly the vicious circle that block records:
// to have data you must scan, to scan you must first see that the platform exists.
//
// Measured 2026-09-10: the history API could not be probed yet because the probe profile has no GitHub session. The LOCAL source cannot
// be used yet either — VS Code's Copilot Chat has 46 \`.jsonl\` sessions on this machine but \`requests[]\` is EMPTY in all 46
// (58 KB of nothing but metadata). If a machine has real chats, that DISK path beats the web: see \`plan/07 §17.3\`.
//
// When the pull path opens (probe `listExpr`/`convExpr` on a signed-in session — `plan/07 §17.5`), just
// fill in `parseFileMulti` here by the MEASURED shape. Until then it returns `null`: with no
// format measured, guessing a shape is building a parser that lies.

import { basename, join } from "node:path";
import { readFileSync } from "node:fs";
import { safeReaddir, toTranscript } from "./_shared.js";
import type { Adapter, ParsedMessage, ParsedSessionMulti, TranscriptFile } from "./types.js";

/**
 * 🔄 **UPDATE 2026-09-12 — the pull path IS OPEN, but the shape of a conversation is STILL NOT MEASURED.**
 *
 * Measured (see `COPILOT_TOKEN` in `memory/scanweb.ts`): the token via
 * `POST /github-copilot/chat/token` (needs `GitHub-Verified-Fetch` + `Accept: json`), then
 * `GET api.individual.githubcopilot.com/github/chat/threads` with the **`GitHub-Bearer`** scheme.
 * Not measured yet: the CONTENT of a thread — the account returned `{threads: []}` in both measurements (09-11, 09-12).
 *
 * So `parseFileMulti` here **only accepts what it RECOGNIZES**, in exactly this order:
 *   ① `raw.messages[]` or `raw` is an array of messages · each message needs a **role** (`role`/`author`) and **text**
 *      (`content` string, or `content[].text`).
 *   ② No match ⇒ **return `null`** = "cannot read this file". `ingestFile` understands exactly that meaning: it
 *      skips, does NOT write `ingest_state`, so when the real parser is done the next scan loads everything again.
 * This is where *not knowing yet* differs from *guessing blindly*: guessing a shape and stuffing it into the store
 * damages the most expensive thing in the system (constitution article 15), while returning `null` only costs one scan.
 */
interface CopilotBlock {
  type?: string;
  text?: string;
}
interface CopilotMsg {
  id?: string;
  role?: string;
  author?: string | { role?: string; login?: string };
  content?: string | CopilotBlock[];
  text?: string;
  createdAt?: string;
  created_at?: string;
}

/** The role of a message, mapped to the standard set. Not recognized ⇒ `null` (the caller drops that message). */
function roleOf(m: CopilotMsg): string | null {
  const raw =
    typeof m.role === "string"
      ? m.role
      : typeof m.author === "string"
        ? m.author
        : typeof m.author === "object" && typeof m.author?.role === "string"
          ? m.author.role
          : null;
  if (!raw) return null;
  const r = raw.toLowerCase();
  if (r === "user" || r === "human") return "user";
  if (r === "assistant" || r === "model" || r === "bot" || r === "copilot") return "assistant";
  if (r === "system") return "system";
  return null;
}

/** The text of a message: `content` string → `content[].text` → `text`. Empty ⇒ "" (drop the message). */
function textOf(m: CopilotMsg): string {
  if (typeof m.content === "string" && m.content.trim()) return m.content.trim();
  if (Array.isArray(m.content)) {
    const parts = m.content.filter((b) => b && typeof b.text === "string" && b.text.trim()).map((b) => b.text as string);
    if (parts.length) return parts.join("\n").trim();
  }
  return typeof m.text === "string" ? m.text.trim() : "";
}

export const copilotAdapter: Adapter = {
  source: "copilot-web",
  origin: "web",
  mode: "whole",
  signature: join(".zemory", "imports", "copilot"),

  enumerate(storeRoot: string): TranscriptFile[] {
    const out: TranscriptFile[] = [];
    for (const f of safeReaddir(storeRoot)) {
      if (!f.endsWith(".json")) continue;
      if (f.startsWith("_")) continue; // sidecar (`_pulled.json`…), not a transcript
      const t = toTranscript("copilot-web", join(storeRoot, f));
      if (t) out.push(t);
    }
    return out;
  },

  /** Session key by FILE NAME — stable and no parsing needed (same way as `cowork`). */
  sessionId(filePath: string): string {
    return "copilot-file-" + basename(filePath).replace(/.[^.]+$/, "");
  },

  // Contract: `whole` + `parseFileMulti` (one file, many sessions — `plan/07 §9`), just like the other web
  // adapters. The session prefix is `copilotweb-` — declared in `PLATFORMS.copilot.sessionPrefix`, and
  // `scanweb-platforms.test` compares those two values so they cannot drift apart.
  parseFileMulti(filePath: string): ParsedSessionMulti[] | null {
    let data: unknown;
    try {
      data = JSON.parse(readFileSync(filePath, "utf8"));
    } catch {
      return null;
    }
    const items: { threadId?: string; from?: string; raw?: unknown; title?: string }[] = Array.isArray(data)
      ? (data as { threadId?: string; raw?: unknown }[])
      : [data as { threadId?: string; raw?: unknown }];

    const out: ParsedSessionMulti[] = [];
    for (const it of items) {
      if (!it || typeof it !== "object") continue;
      const raw = it.raw;
      // Only two shapes are ACCEPTED: a bare array of messages, or `{messages:[…]}`. Any other
      // shape ⇒ skip that conversation (no guessing) — see the comment block at the top of the file.
      const arr: CopilotMsg[] = Array.isArray(raw)
        ? (raw as CopilotMsg[])
        : Array.isArray((raw as { messages?: unknown })?.messages)
          ? ((raw as { messages: CopilotMsg[] }).messages)
          : [];
      const messages: ParsedMessage[] = [];
      for (let i = 0; i < arr.length; i++) {
        const m = arr[i];
        if (!m || typeof m !== "object") continue;
        const role = roleOf(m);
        const content = textOf(m);
        if (!role || !content) continue;
        messages.push({
          uuid: typeof m.id === "string" && m.id ? m.id : null,
          role,
          content,
          toolName: null,
          timestamp: m.createdAt ?? m.created_at ?? null,
        });
      }
      if (!messages.length) continue;
      const tid = typeof it.threadId === "string" && it.threadId ? it.threadId : String(out.length);
      out.push({ sessionId: `copilotweb-${tid}`, title: it.title?.trim() || undefined, messages });
    }
    return out.length ? out : null;
  },
};
