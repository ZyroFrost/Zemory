// Deep search runs in a CHILD PROCESS.
//
// Why (measured 2026-08-02 on the real store of 196,894 messages): FTS 360ms · hybrid **20.5s** ·
// hybrid+rerank **63.6s** — and all three were running right on the daemon's event loop. Node is single-
// threaded, ONNX inference cannot yield, so every time the user typed a Search the WHOLE
// interface froze: `/memory-status` (normally 4ms) measured jumping to 48s during it.
//
// The rule has existed since 2026-07-21 — *"heavy work must not go on the daemon's event loop"* — but was only applied
// to scan/embed/digest/sync. This is the spot left out. Same pattern as `scheduler.runStep`: spawn
// `zemory memory search --json`, read stdout, never lock the daemon's door.

import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SearchHit, SearchOptions } from "../memory/search.js";

/** dist/jobs/searchjob.js → dist/cli.js. */
function cliEntry(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "cli.js");
}

const TIMEOUT_MS = 120_000; // a cold rerank can take ~60s; beyond that it is broken, not slow

export type DeepSearchResult = { ok: true; hits: SearchHit[] } | { ok: false; error: string };

export function deepSearchChild(
  query: string,
  opts: SearchOptions = {},
  /** DIFFERENT phrasings of the same question — RRF multi-query (plan 17 §1.1). Measured: `@10` 39% →
   *  48%, `prose@40` 68% → 94%. Each extra phrasing is one more search in the SAME child
   *  process, so the ONNX model loads only once for the whole bundle. */
  also: string[] = [],
): Promise<DeepSearchResult> {
  const q = query.trim();
  if (!q) return Promise.resolve({ ok: true, hits: [] });
  const args = [cliEntry(), "memory", "search", q, "--json", "--hybrid"];
  for (const a of also) {
    const t = a.trim();
    if (t) args.push("--also", t);
  }
  if (opts.all) args.push("--all");
  if (opts.origin) args.push("--origin", opts.origin);
  if (opts.limit) args.push("--limit", String(opts.limit));

  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(process.execPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        // The child does NOT ask for the write-gate: this is READ-ONLY work. Asking for the gate here would make the user
        // queue behind a long embed run just to... search.
        env: { ...process.env, ZEMORY_DAEMON_CHILD: "1" },
      });
    } catch (e) {
      return resolve({ ok: false, error: e instanceof Error ? e.message : "cannot spawn search" });
    }
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* already dead */
      }
      resolve({ ok: false, error: `deep search timed out after ${TIMEOUT_MS / 1000}s` });
    }, TIMEOUT_MS);
    timer.unref?.();
    child.stdout?.on("data", (c) => (out += c));
    child.stderr?.on("data", (c) => (err += c));
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ ok: false, error: e.message });
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code !== 0) return resolve({ ok: false, error: err.trim().slice(0, 200) || `search exited ${code}` });
      try {
        resolve({ ok: true, hits: JSON.parse(out) as SearchHit[] });
      } catch {
        resolve({ ok: false, error: "search returned unparseable output" });
      }
    });
  });
}
