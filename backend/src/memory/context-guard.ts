// Context-guard — measures how much room the running session has left, and closes the books BEFORE it gets compacted.
//
// The problem: when the context fills, the host COMPACTS it by itself — the details of work in progress turn into a
// summary, and the session afterwards easily keeps guessing instead of looking things up again. zemory already keeps the whole
// transcript on disk + a per-session digest, so what is MISSING is not the store, but:
//   ① knowing you are about to be compacted (nobody says so), and
//   ② closing the books right at that moment instead of waiting for the background beat.
//
// Baseline measurement (2026-08-02, the very session running): the last line of the transcript carries
// `usage.cache_read_input_tokens + cache_creation_input_tokens + input_tokens` ≈ 439k — i.e.
// the current context level ALREADY SITS on disk, read mechanically, 0 tokens (constitution article 10).
//
// Does NOT call a model, generates no text: only adds numbers + compares to thresholds.

import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { currentMemoryDir } from "./db.js";

/** The known window tiers, ascending — used by the self-correction in `windowFor`. */
const TIERS = [200_000, 1_000_000];

/**
 * The window ceiling ALREADY PROVEN for each model id, learned from the very sessions that ran on this machine.
 *
 * Why it must learn rather than guess: the transcript declares the window NOWHERE (measured 2026-08-20 —
 * `context_management` is null, no field carries the ceiling), and the model id of a 1M session and a
 * 200k session is THE SAME STRING `claude-opus-5`. Guessing by name is therefore always wrong for half the cases.
 *
 * The only trustworthy evidence is the MEASURED NUMBER: a session cannot use more than its own window,
 * so seeing 730k tokens means the window must be at least the tier that fits 730k. Measured on this machine the same day:
 * 5/6 of the latest sessions exceeded 200k with exactly that model id ⇒ the 200k guess is wrong for this machine's reality,
 * and the price is the hook shouting "~95%" at 190k while the session had used only 19% — the agent reads it and goes to close the books
 * earlier than needed.
 */
export interface WindowMemory {
  /** model id (lowercase) → the largest window PROVEN by measurement. */
  get(model: string): number | undefined;
  /** Record a ceiling just proven; the caller handles persistence. */
  learn(model: string, window: number): void;
}

/**
 * Context window, preferring EVIDENCE over guesses. Unknown ⇒ null (better silent than shouting nonsense).
 *
 * Order: ① explicit suffix `[1m]`/`-1m` → trust at once · ② the ceiling LEARNED for that model (measured in
 * a previous session) · ③ only then the guess by name. Finally it still self-corrects with this run's `observed`
 * — and when it must self-correct it RECORDS it, so the next session does not pay for the same false warning.
 */
export function windowFor(model: string | undefined, observed = 0, memory?: WindowMemory): number | null {
  if (!model) return null;
  const m = model.toLowerCase();
  let base: number | null = null;
  // The `[1m]`/`-1m` suffix (when present) is an explicit declaration — trust at once.
  if (m.includes("[1m]") || m.includes("-1m")) base = 1_000_000;
  else {
    // A ceiling proven in a previous session BEATS the guess by name: it is a measurement, the name is only a label.
    const learned = memory?.get(m);
    if (learned) base = learned;
    else if (m.includes("claude")) base = 200_000;
  }
  if (base === null) return null;
  // Self-correct: raise to the first tier that fits the measured number. Exceeds even the highest tier ⇒ this number is not
  // trustworthy (strange transcript / different counting) ⇒ return null so the hook stays SILENT, not shouting nonsense.
  if (observed > base) {
    const fit = TIERS.find((t) => t >= observed);
    if (fit) memory?.learn(m, fit); // remember it, so the 190k–200k band of the NEXT session is not wrongly shouted at
    return fit ?? null;
  }
  return base;
}

/**
 * Time of the latest compaction that REALLY happened in the transcript (ms), 0 if none yet.
 *
 * The evidence is the record `{"type":"system","subtype":"compact_boundary","compactMetadata":{…}}`
 * written by the host itself AFTER compaction finishes — measured on this machine: 30 such records, carrying both
 * `trigger` (auto/manual) and `preTokens`.
 *
 * Why exactly this is needed instead of "the PreCompact hook fired": the user CLICKS `/compact` BY MISTAKE and cancels
 * at once — the hook ran but compaction did NOT happen. Taking the event as the mark counts every mis-click
 * as a new cycle; taking the trace in the transcript counts only REAL compactions.
 */
export function lastCompactAt(transcriptPath: string): number {
  let fd: number;
  try {
    fd = openSync(transcriptPath, "r");
  } catch {
    return 0;
  }
  try {
    const size = fstatSync(fd).size;
    // Compaction leaves the record and then the conversation keeps going, so the mark may already be quite far back from the end of the
    // file — read wider than the usage measuring window, but still not the whole file (transcripts are tens of MB).
    const span = Math.min(size, 4 * 1024 * 1024);
    const buf = Buffer.alloc(span);
    readSync(fd, buf, 0, span, size - span);
    let newest = 0;
    for (const line of buf.toString("utf8").split("\n")) {
      if (!line.includes("compact_boundary")) continue;
      try {
        const rec = JSON.parse(line);
        // Accept only REAL records: the string "compact_boundary" also appears in chat content
        // (fell into exactly this trap while measuring — a session discussing compact got counted as a compaction).
        if (rec?.type !== "system" || rec?.subtype !== "compact_boundary" || !rec?.compactMetadata) continue;
        const t = Date.parse(rec.timestamp ?? "");
        if (Number.isFinite(t) && t > newest) newest = t;
      } catch {
        /* truncated line at the start of the slice */
      }
    }
    return newest;
  } catch {
    return 0;
  } finally {
    closeSync(fd);
  }
}

/**
 * THE REAL WINDOW CEILING — read from the host's own `/context` command, NOT guessed (user settled 2026-08-30:
 * *"it has /context to show the number, can't you take the exact number from the command they already provide?"*).
 *
 * Why `windowFor()` (guessing by model name) is SYSTEMATICALLY WRONG: the transcript records `message.model` as a
 * BARE STRING (`"claude-opus-5"`), carrying no `[1m]` mark at all whether the session runs in 1M or
 * 200k mode — measured directly on the session running this patch: model field = `"claude-sonnet-5"`, not
 * one character says what the window is. `windowFor()` must GUESS through a memory learned by MODEL NAME
 * (`observed-window.json`) — and since the two modes SHARE THE SAME NAME, learning 1M once (from a
 * `[1m]` session) INFECTS FOREVER every later session with that name, including a session really running 200k
 * (`realtime-capture.test.mjs` line *"windowFor LEARNS..."* locks exactly this behaviour in as CORRECT) —
 * matching the symptom the user reported: *"mostly it doesn't warn"* (a real 200k mistaken for 1M, never
 * reaching the threshold) AND *"warns early, wrong numbers"* (a brand-new model falling back to the 200k default while really 1M).
 *
 * When the person has typed `/context` in THIS very session, the host itself prints into the transcript a
 * `local_command` block carrying exactly the sentence `**Tokens:** 645k / 1m (64%)` — this is a FACT computed by the host,
 * not an inference. This function only takes the WINDOW number (the denominator) from the latest block; the numerator (current
 * tokens) still comes from the LATEST `usage` record as before — because the window is stable for the whole session while
 * tokens change every turn. No `/context` in the session ⇒ null, `readContextUsage` falls
 * back to `windowFor()` as before — this is an ADDED layer, not a replacement, exactly the fail-open rule (constitution article 9).
 */
export function parseContextWindowTokens(text: string): number | null {
  // "645k / 1m" · "190k / 200k" · "12,345 / 200,000" (fallback if the host changes format and drops abbreviations).
  const m = /\*\*Tokens:\*\*\s*[\d.,]+[km]?\s*\/\s*([\d.,]+)\s*([km]?)/i.exec(text);
  if (!m) return null;
  const num = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(num) || num <= 0) return null;
  const mult = m[2].toLowerCase() === "m" ? 1_000_000 : m[2].toLowerCase() === "k" ? 1_000 : 1;
  return Math.round(num * mult);
}

/**
 * The latest REAL window that this very session printed itself via `/context` — reads the transcript tail, looking for
 * the `local_command` block containing `**Tokens:**` CLOSEST TO THE END (walking backwards, stopping at the first match).
 * Same bounded-tail reading as `readContextUsage`/`lastCompactAt` (a transcript can be tens
 * of MB) — 2 MB is enough to cover a long session where `/context` was typed hundreds of turns ago.
 */
export function lastContextCommandWindow(transcriptPath: string): number | null {
  let fd: number;
  try {
    fd = openSync(transcriptPath, "r");
  } catch {
    return null;
  }
  try {
    const size = fstatSync(fd).size;
    const span = Math.min(size, 2 * 1024 * 1024);
    const buf = Buffer.alloc(span);
    readSync(fd, buf, 0, span, size - span);
    const lines = buf.toString("utf8").split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line.startsWith("{") || !line.includes("local_command") || !line.includes("Tokens:")) continue;
      let rec: { type?: string; subtype?: string; content?: string } | undefined;
      try {
        rec = JSON.parse(line);
      } catch {
        continue; // truncated line at the start of the slice — skip, do not guess
      }
      if (rec?.type !== "system" || rec?.subtype !== "local_command" || typeof rec.content !== "string") continue;
      const w = parseContextWindowTokens(rec.content);
      if (w) return w;
    }
    return null;
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

export interface ContextUsage {
  /** Tokens occupying the window = cache_read + cache_creation + input (output not counted). */
  tokens: number;
  model?: string;
  window: number | null;
  /** null when the model's window is unknown. */
  percent: number | null;
}

/**
 * The window ceiling memory, persistent across sessions — a small JSON file next to the store.
 *
 * Placed next to the store (not the system drive) per constitution article 14, and deliberately kept OUT of `global_memory.db`:
 * this is an observation about the RUNTIME ENVIRONMENT, not memory data — putting it in the store dirties what
 * must sync across machines with a number that is true only for this machine.
 *
 * Absolutely FAIL-OPEN (constitution article 9): a broken read/write counts as having learned nothing, the hook still runs as before.
 * Never let a broken mark file kill the capture path.
 */
export function windowMemoryAt(dir?: string): WindowMemory {
  const file = (): string | null => {
    try {
      return join(dir ?? currentMemoryDir(), "context-guard", "observed-window.json");
    } catch {
      return null; // no store yet (blank machine) — learn nothing, break nothing
    }
  };
  const read = (): Record<string, number> => {
    const f = file();
    if (!f || !existsSync(f)) return {};
    try {
      const j: unknown = JSON.parse(readFileSync(f, "utf8"));
      return j && typeof j === "object" ? (j as Record<string, number>) : {};
    } catch {
      return {};
    }
  };
  return {
    get(model) {
      const v = read()[model];
      return typeof v === "number" && v > 0 ? v : undefined;
    },
    learn(model, window) {
      const f = file();
      if (!f) return;
      try {
        const all = read();
        // ONLY goes up: a session that proved 1M is not erased by a later session seeing 200k.
        if ((all[model] ?? 0) >= window) return;
        all[model] = window;
        mkdirSync(dirname(f), { recursive: true });
        writeFileSync(f, JSON.stringify(all, null, 2));
      } catch {
        // cannot write, then fine — the mark is a convenience, not a condition for the hook to run
      }
    },
  };
}
/**
 * Read the context level from the transcript's TAIL. Read the last 256 KB backwards rather than the whole file: a long session's
 * transcript reaches tens of MB, while the number needed always sits in the latest assistant record.
 */
export function readContextUsage(transcriptPath: string, memory: WindowMemory = windowMemoryAt()): ContextUsage | null {
  let fd: number;
  try {
    fd = openSync(transcriptPath, "r");
  } catch {
    return null;
  }
  try {
    const size = fstatSync(fd).size;
    const span = Math.min(size, 256 * 1024);
    const buf = Buffer.alloc(span);
    readSync(fd, buf, 0, span, size - span);
    const lines = buf.toString("utf8").split("\n");
    // Walk BACKWARDS: the last assistant record with `usage` is the latest snapshot of the window.
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (!line.startsWith("{") || !line.includes('"usage"')) continue;
      let rec: any;
      try {
        rec = JSON.parse(line);
      } catch {
        continue; // the first line of the slice may be truncated — skip, do not guess
      }
      const u = rec?.message?.usage ?? rec?.usage;
      if (!u) continue;
      const tokens =
        (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
      if (!tokens) continue;
      const model: string | undefined = rec?.message?.model ?? rec?.model;
      // PREFER the REAL window (this session's own `/context`) before falling back to guessing by name —
      // see the note on `lastContextCommandWindow`. Reads the transcript tail one more time (≤2 MB,
      // same cost class as `lastCompactAt`), not a model call, no recounting of tokens.
      const window = lastContextCommandWindow(transcriptPath) ?? windowFor(model, tokens, memory);
      return { tokens, model, window, percent: window ? (100 * tokens) / window : null };
    }
    return null;
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

/**
 * Number of times the session HAS BEEN COMPACTED + total tokens spent before each compaction — SCANNED INCREMENTALLY from `fromByte`.
 *
 * 🔴 Why it is needed (user settled 2026-09-02): *"you have to add it up if it ever ran compact, because
 * compact squeezes it once and then it won't be accurate any more"*. Right: `readContextUsage` returns the CURRENT level,
 * and after compaction the context drops to ~30% — so a session compacted 3 times still shows "45%" and that number **lies
 * about the real size of the session**. Measured on this machine's real transcripts: `preTokens` = 1,001,459 ·
 * 1,003,431 · 1,004,700 · 999,318 — each compaction came when the session was nearly the WHOLE 1M window full. A session compacted
 * 3 times has spent ~3M+, not 45% of 1M.
 *
 * 🔴 Why INCREMENTAL rather than rescanning from the start: `compact_boundary` records are SCATTERED throughout the file so
 * the tail cannot be read as in `readContextUsage`. Measured on the 40 newest transcripts: **220 MB, 2,630 ms** to
 * read them all (66 ms/file) — too costly to pay every turn, and **only 2/40 sessions ever compacted** so paying that
 * for every session is pointless. The caller keeps `scannedTo` and the next turn only reads the NEW part.
 *
 * `fromByte` larger than the file size (transcript replaced/truncated) ⇒ rescan from 0, because the old `scannedTo`
 * no longer says anything about the current content.
 */
export interface CompactionScan {
  /** Number of compactions COUNTED in the scanned range. */
  count: number;
  /** Total `preTokens` of those compactions — tokens spent and then compacted away. */
  preTokensSum: number;
  /** Which byte the scan reached; pass it back next turn to read only the new part. */
  scannedTo: number;
}

export function scanCompactions(transcriptPath: string, fromByte = 0): CompactionScan | null {
  let fd: number;
  try {
    fd = openSync(transcriptPath, "r");
  } catch {
    return null;
  }
  try {
    const size = fstatSync(fd).size;
    // File got smaller / was replaced ⇒ the old mark is meaningless, rescan from the start.
    let start = fromByte > size ? 0 : Math.max(0, fromByte);
    if (start >= size) return { count: 0, preTokensSum: 0, scannedTo: size };
    // Step back a little so as not to cut across a record exactly at the `fromByte` edge — a cut line would not
    // parse and a compaction would be SWALLOWED. The caller always puts `scannedTo` on a line boundary so
    // this step back is only a safety net; no duplicates happen because we drop the incomplete first line.
    const OVERLAP = 64 * 1024;
    const rewound = start > 0;
    if (rewound) start = Math.max(0, start - OVERLAP);
    const span = size - start;
    const buf = Buffer.alloc(span);
    readSync(fd, buf, 0, span, start);
    const lines = buf.toString("utf8").split("\n");
    // Stepping back almost certainly cuts the FIRST line — drop it.
    if (rewound) lines.shift();
    let count = 0;
    let preTokensSum = 0;
    for (const line of lines) {
      if (!line.includes("compact_boundary")) continue;
      try {
        const rec = JSON.parse(line.trim()) as { type?: string; subtype?: string; compactMetadata?: { preTokens?: unknown } };
        if (rec?.subtype !== "compact_boundary") continue;
        count++;
        const pre = rec?.compactMetadata?.preTokens;
        if (typeof pre === "number" && Number.isFinite(pre) && pre > 0) preTokensSum += pre;
      } catch {
        /* half-written line (being written) ⇒ drop; next turn `scannedTo` has not passed it so nothing is lost */
      }
    }
    // `scannedTo` is set at the last complete LINE boundary, not EOF: the last line may
    // still be half written, and accepting it as scanned would skip a real record next time.
    const lastNl = buf.lastIndexOf(0x0a);
    const scannedTo = lastNl >= 0 ? start + lastNl + 1 : start;
    return { count, preTokensSum, scannedTo };
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}
