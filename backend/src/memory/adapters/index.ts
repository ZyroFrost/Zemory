// The set of agents the memory knows how to ingest. Add an agent by writing an
// adapter and listing it here.
//   - origin='local' adapters read agent transcript files on disk.
//   - origin='web' adapters read web-chat exports/dumps (e.g. chatgpt-web reads
//     ~/.zemory/imports/chatgpt/*.json; fed by export or `memory scan-web`).
// DECLARED, NOT PARSED YET (2026-09-10): `gemini-web` and `copilot-web` have adapters so the platform SHOWS
// in the Sources tree and can be signed in to; their `parseFileMulti` returns null until the pull path is probed
// on a real session (`plan/07 §17`).
// STILL DEFERRED (binary/sqlite formats, not wired):
//   - Gemini CLI / Antigravity (~/.gemini) — protobuf .pb + sqlite .db; not installed on this machine
//   - Cursor (workspaceStorage state.vscdb) — sqlite
// Each needs its own decoder; noted for a later round.
// ✅ VS Code Copilot Chat — WIRED 2026-09-12 (`copilotchat.ts`): this machine had its first real
//    session so the patch-jsonl shape could be measured; figures in `plan/07 §17.6`.

import { chatgptAdapter } from "./chatgpt.js";
import { copilotAdapter } from "./copilot.js";
import { msCopilotAdapter } from "./mscopilot.js";
import { m365CopilotAdapter } from "./m365copilot.js";
import { geminiAdapter } from "./gemini.js";
import { claudeWebAdapter } from "./claudeweb.js";
import { coworkAdapter } from "./cowork.js";
import { claudeAdapter } from "./claude.js";
import { claudeMemoryAdapter } from "./claudemem.js";
import { codexAdapter } from "./codex.js";
import { copilotChatAdapter } from "./copilotchat.js";
import { declaredWebAdapter } from "./webdeclared.js";
import { continueAdapter } from "./continue.js";
import { lmstudioAdapter } from "./lmstudio.js";
import type { Adapter } from "./types.js";

/**
 * CONNECT-ONLY web platforms added 2026-09-12 (user: *"add the full set of sources of the AIs people
 * commonly use, both web and local… only create the connection path, don't connect them up front"*). They are there so a user WHO HAS an
 * account can click connect; this machine has no such accounts so the PULL path is not measured yet — see `webdeclared.ts`.
 * The declaration order here does not matter (matched by `signature`), but it must match `PLATFORMS` word for word:
 * the `web-platform-parity` gate compares the two sides and goes red if they differ.
 */
const DECLARED_WEB: Adapter[] = [
  declaredWebAdapter("grok", "grok-web"),
  declaredWebAdapter("deepseek", "deepseek-web"),
  declaredWebAdapter("perplexity", "perplexity-web"),
  declaredWebAdapter("mistral", "mistral-web"),
  declaredWebAdapter("qwen", "qwen-web"),
  declaredWebAdapter("kimi", "kimi-web"),
];

export function allAdapters(): Adapter[] {
  // claudeMemoryAdapter deliberately sits AFTER claudeAdapter: they share the
  // `.claude/projects` signature, and scanOneFile's per-file matcher takes the
  // first hit — transcripts (.jsonl, the only files hooks ever pass) must keep
  // routing to claude-code.
  return [claudeAdapter, claudeMemoryAdapter, codexAdapter, copilotChatAdapter, continueAdapter, lmstudioAdapter, chatgptAdapter, claudeWebAdapter, coworkAdapter, geminiAdapter, copilotAdapter, msCopilotAdapter, m365CopilotAdapter, ...DECLARED_WEB];
}

export type { Adapter, ParsedLine, ParsedMessage, ParsedSession, ParsedSessionMulti, TranscriptFile } from "./types.js";
