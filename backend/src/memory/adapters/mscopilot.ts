// Microsoft Copilot (copilot.microsoft.com) web adapter — lane `mscopilot-web`, origin=web.
// **NAME DECLARED, NOT YET PARSED.**
//
// 🔴 THIS IS NOT GitHub Copilot. Three products with the same name, three different stores (`plan/07 §17.3`):
//   · `copilot`      — GitHub Copilot, GitHub account, API `api.individual.githubcopilot.com`
//   · `mscopilot`    — this one: personal Copilot, Microsoft account (MSA), Sydney-family infrastructure
//   · `m365copilot`  — Microsoft 365 Copilot, a COMPANY account (Entra ID), history in Substrate
// Merging them under one word "copilot" mixes three accounts of three systems into one lane — the user pointed out exactly this
// on 2026-09-11: *"so this has to be split into 3 separate ones"*.
//
// Why an adapter that cannot read anything yet is still worth having: the Sources tree builds the platform list from
// `allAdapters()` (`memory/scope.ts`, the "STANDARD SET" block, Vietnamese heading), so an unregistered source is INVISIBLE in the UI
// — even after the user has logged in. Declaring the name is the condition for having something to click.
//
// The PULL path is not open yet: there has been no real session to probe, and `plan/07 §1` forbids writing a parser on guesses.
// Once there is a session, probe `listExpr`/`convExpr` per `plan/07 §17.5` and only then fill in `parseFileMulti`.

import { basename, join } from "node:path";
import { safeReaddir, toTranscript } from "./_shared.js";
import type { Adapter, ParsedSessionMulti, TranscriptFile } from "./types.js";

export const msCopilotAdapter: Adapter = {
  source: "mscopilot-web",
  origin: "web",
  mode: "whole",
  signature: join(".zemory", "imports", "mscopilot"),

  enumerate(storeRoot: string): TranscriptFile[] {
    return safeReaddir(storeRoot)
      .filter((n) => n.endsWith(".json"))
      .map((n) => toTranscript("mscopilot-web", join(storeRoot, n)))
      .filter((t): t is TranscriptFile => !!t);
  },

  /** Session key by FILE NAME — stable and needs no parsing (same way as `copilot`/`cowork`). */
  sessionId(filePath: string): string {
    return "mscopilot-file-" + basename(filePath).replace(/.[^.]+$/, "");
  },

  // Returning `null` = "cannot read this file"; `ingestFile` does NOT write `ingest_state` for that case, so
  // once the real parser is done the next scan ingests it fully. The session prefix is declared in
  // `PLATFORMS.mscopilot.sessionPrefix`; `scanweb-platforms.test` compares the two values so they cannot drift.
  parseFileMulti(): ParsedSessionMulti[] | null {
    return null;
  },
};
