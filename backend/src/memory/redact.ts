// Scrub obvious secrets before they land in the memory. Transcripts can contain
// API keys / tokens pasted into prompts or printed by tools; we replace known
// credential shapes with [REDACTED] at ingest. Local-only DB, but defense in
// depth: the memory shouldn't become the one file that leaks every key.
// (Pattern set mirrors agentmemory's; conservative — known prefixes only.)

import { currentMemoryDb, openMemory } from "./db.js";

const PATTERNS: { name: string; re: RegExp }[] = [
  { name: "anthropic", re: /sk-ant-[A-Za-z0-9-]{20,}/g },
  { name: "openai", re: /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/g },
  { name: "aws-key-id", re: /AKIA[0-9A-Z]{16}/g },
  { name: "github", re: /gh[pousr]_[A-Za-z0-9]{20,}/g },
  { name: "google", re: /AIza[0-9A-Za-z\-_]{35}/g },
  { name: "slack", re: /xox[baprs]-[A-Za-z0-9-]{10,}/g },
  { name: "jwt", re: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  // Shape-based (not prefix): each regex matches ONLY the secret span so the
  // uniform [REDACTED] replacement keeps surrounding structure readable.
  { name: "pem", re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g },
  { name: "bearer", re: /(?<=\b[Bb]earer\s)[A-Za-z0-9._~+/=-]{20,}/g },
  { name: "url-userinfo", re: /(?<=:\/\/)[^\s:@/]+:[^\s:@/]+(?=@[^\s/]+)/g },
  {
    name: "quoted-assignment",
    re: /(?<=\b(?:password|passwd|pwd|api[_-]?key|secret|access[_-]?token|client[_-]?secret|private[_-]?key)["']?\s*[:=]\s*["'])[^"'\n]{6,}(?=["'])/gi,
  },
  // Unquoted `KEY=value`: a .env line, or `PWD=...;` inside an ODBC connection string. Measured 2026-10-26: four real
  // passwords and a client secret sat in both machines' stores because only the quoted form was caught. No word
  // boundary in front, so FABI_WEBHOOK_SECRET / CLIENT_SECRET match; one line only ([ \t], never \s), so an empty
  // `SECRET=` never swallows the next line. Skipped: `==`, `${VAR}` / `$VAR`, `%VAR%`, `@param`, a comment, an already
  // [REDACTED] value, and code: a call or index (`os.getenv(`, `environ[`), a dotted name (`args.password`), a format
  // field (`{pwd}`), a path (`PWD=/home/...`), true/false/none/null. Measured on the real store 2026-10-26: without
  // the code exclusions 1002 messages matched, mostly code; with them 382, nearly all real values or placeholders.
  // A hand-made placeholder `<...>` is replaced too, so a copy masked by hand and a copy masked here end up the same
  // text on every machine. The value stops at a quote or backslash, so JSON columns stay valid.
  {
    name: "unquoted-assignment",
    re: /(?<=(?:password|passwd|pwd|secret|secret[_-]?key|api[_-]?key|access[_-]?token|private[_-]?key)[ \t]*=[ \t]*)(?:<[^<>\s;'"\\]{1,40}>|(?![=$%@#[<{|`/(]|(?:true|false|none|null)\b)(?![A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+(?:[\s;'"\\,&)}\]]|$))[^\s;'"\\,&()[\]{}|`]{4,}(?=[\s;'"\\,&)}\]]|$))/gi,
  },
];

/** Replace credential-shaped substrings with [REDACTED]. */
export function redact(text: string): string {
  if (!text) return text;
  let out = text;
  for (const { re } of PATTERNS) out = out.replace(re, "[REDACTED]");
  return out;
}

/** The names of the patterns that would change `text` (for the dry run's per-pattern count). */
export function redactHits(text: string): string[] {
  if (!text) return [];
  const hits: string[] = [];
  let out = text;
  for (const { name, re } of PATTERNS) {
    const next = out.replace(re, "[REDACTED]");
    if (next !== out) hits.push(name);
    out = next;
  }
  return hits;
}

// ── INBOUND SCAN: HIDDEN characters used to conceal instructions ──────────────────────────────
//
// `redact` above protects the OUTBOUND direction (don't let secrets leak into memory). This is the
// OPPOSITE direction: malicious content slips INTO memory, then surfaces at a later recall and is
// read by the agent as context — a "memory poisoning" attack. This surface widened from
// 2026-07-27 when the cut layer was removed to restore the full layer: `tool_result` (including the content of
// files the agent reads) now goes into memory intact.
//
// DELIBERATELY CATCHES ONLY CHARACTERS, NOT PHRASES. Measured on 173,201 real messages (2026-07-27):
//   · "ignore previous instructions" · "new instructions:" · "you are now a"  → **0 hit**
//   · U+202E/U+202D (direction override) · U+2066–2069 (isolate)                       → **0 hits**
//   · U+FEFF (BOM)  → 32 hits, **100% legitimate** (BOM marks in source files)
//   · U+200B        → 11 hits, **100% legitimate** (copied from the web, math formulas)
//   · "system prompt" → 201 hits, all ordinary discussion
// That means every NON-zero signal is a false alarm, while the TRUE signal is zero. Catching phrases
// would fire on the very documents that discuss prompt injection (this session included). So keep only
// the character group that has NO legitimate use ⇒ zero noise by construction, and if one
// day it goes off, it is really worth a look.
//
// DOES NOT EDIT, DOES NOT BLOCK — only reports. Constitution article 3: the full layer is the source, it must not be touched.
const HIDDEN_CHARS: { code: number; name: string }[] = [
  { code: 0x202d, name: "U+202D LEFT-TO-RIGHT OVERRIDE" },
  { code: 0x202e, name: "U+202E RIGHT-TO-LEFT OVERRIDE" },
  { code: 0x2066, name: "U+2066 LEFT-TO-RIGHT ISOLATE" },
  { code: 0x2067, name: "U+2067 RIGHT-TO-LEFT ISOLATE" },
  { code: 0x2068, name: "U+2068 FIRST STRONG ISOLATE" },
  { code: 0x2069, name: "U+2069 POP DIRECTIONAL ISOLATE" },
];

export interface HiddenCharHit {
  id: number;
  sessionId: string;
  /** Names of the characters found (one message may hold several kinds). */
  chars: string[];
}

/**
 * Finds messages holding hidden direction characters. READ ONLY — does not edit, does not delete, does not block.
 * This is an inspection tool, not a filter: the one who decides is the user, not zemory.
 */
export function scanHiddenChars(dbPath: string = currentMemoryDb(), limit = 50): HiddenCharHit[] {
  const db = openMemory(dbPath);
  try {
    const where = HIDDEN_CHARS.map((c) => `content LIKE '%'||char(${c.code})||'%'`).join(" OR ");
    const rows = db
      .prepare(`SELECT id, session_id, content FROM messages WHERE ${where} LIMIT ?`)
      .all(limit) as { id: number; session_id: string; content: string }[];
    return rows.map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      chars: HIDDEN_CHARS.filter((c) => r.content.includes(String.fromCharCode(c.code))).map((c) => c.name),
    }));
  } finally {
    db.close();
  }
}
