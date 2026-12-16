// DECLARE-ONLY adapter for CONNECT-ONLY tier web platforms — one shared mold, not six hand-copied versions.
//
// Why an adapter that cannot read anything yet must still exist: the Sources tree and the **＋ Add source** box build the
// platform list from `allAdapters()`, so an unregistered source is INVISIBLE — the user has nowhere
// to click connect, even when they have an account. That is exactly the vicious circle the user pointed out 2026-09-10:
// *"just connect to the endpoint so it connects, no need to have data"*.
//
// Why it does NOT parse: `plan/07 §1` forbids writing a parser before there is a real sample. The machine that builds these platforms
// has no account on any of them (user 2026-09-12: *"just create the connection, don't connect it in advance, I don't have an account, just create it
// so a user who has one can connect"*), so `listExpr`/`convExpr` cannot be measured yet and `parseFileMulti` returns `null`
// = "cannot read this file". `ingestFile` understands exactly that meaning: skips it and does NOT write `ingest_state`,
// so the day the real parser is done, the next scan loads everything again, nothing lost.
//
// In other words: this mold buys the CONNECTION (open the window · check the session · show on the surface) without buying
// any promise about pulling. Those two are independent, and mixing them is how a surface starts to lie.

import { basename, join } from "node:path";
import { safeReaddir, toTranscript } from "./_shared.js";
import type { Adapter, ParsedSessionMulti, TranscriptFile } from "./types.js";

/**
 * Builds a new web adapter that is present on the surface but cannot read content yet.
 *
 * @param key    the platform key, MUST match `PLATFORMS[key].key` — `discovery` takes the last segment of
 *               `signature` as the folder name in `imports/`, so one letter off and the store sits where
 *               nobody looks (exactly the bug paid for 2026-07-28 when `relocate` skewed the import path).
 * @param source the value written to `sessions.source`, MUST match `PLATFORMS[key].source`.
 */
export function declaredWebAdapter(key: string, source: string): Adapter {
  return {
    source,
    origin: "web",
    mode: "whole",
    signature: join(".zemory", "imports", key),

    enumerate(storeRoot: string): TranscriptFile[] {
      const out: TranscriptFile[] = [];
      for (const f of safeReaddir(storeRoot)) {
        if (!f.endsWith(".json")) continue;
        if (f.startsWith("_")) continue; // sidecar (`_pulled.json`…), not a transcript
        const t = toTranscript(source, join(storeRoot, f));
        if (t) out.push(t);
      }
      return out;
    },

    /** Session key by FILE NAME — stable, no parsing needed (same way as `gemini`/`cowork`). */
    sessionId(filePath: string): string {
      return `${key}-file-` + basename(filePath).replace(/\.[^.]+$/u, "");
    },

    /** No shape measured yet ⇒ say CANNOT READ, do not guess. */
    parseFileMulti(): ParsedSessionMulti[] | null {
      return null;
    },
  };
}
