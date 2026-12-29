// `zemory todo verify` — RE-MEASURES each item in `05_TODO.md` instead of reading and copying.
//
// Why this file exists (user settled 2026-08-06, after the bug RECURRED FOR A WHOLE MONTH): every
// TODO item is a **claim about state** ("not done", "not there yet", "still missing"), and a claim
// must trace back to a checkable source. The `.md` is the source of CONTENT, NOT the source
// of SYSTEM TRUTH. Reading the log and reporting it back verbatim = an unverified report — and a manual measurement
// on 2026-08-05 showed **11/58 items wrong (~19%)**.
//
// `Rule_Gate_11_VerifyClaims` forbade that ALREADY and it still broke ⇒ adding words is pointless,
// a MACHINE must watch. Exactly the `structure-sync` doctrine: *what stops drift is code, not a rule
// that is easy to forget.*
//
// DELIBERATE BOUNDARY (constitution article 13 — the machine builds, the agent checks): this tool does NOT rule "this item is
// done". It only answers DETERMINISTIC questions — *"does the name this item mentions exist in the
// repo?"* — then prints a DRIFT table. The semantic part ("does existing mean it is done?")
// belongs to the agent/reader. A machine guessing semantics would spawn a NEW layer of unverified
// claims, exactly what it was built to kill.

import { existsSync } from "node:fs";
import { basename, posix, relative, sep } from "node:path";
import { harnessPathsAt } from "../core/config.js";
import { readTextFile } from "../util/read-text.js";
import { blameLineTimes, filesByName, findFile, findInSource, findRoute, lastCommitTime, loadSourceBlob, onceHere } from "./todo-lookup.js";

export type TodoStatus = "open" | "doing" | "done";

export interface TodoRef {
  /** The literal string inside backticks. */
  raw: string;
  kind: "file" | "symbol" | "endpoint";
  /** Where it was found (repo-relative path), empty if not found. */
  foundAt: string;
  exists: boolean;
}

export interface TodoItem {
  /** Line where the item starts in `05_TODO.md` (1-based) — to jump straight to it. */
  line: number;
  /** Last line of the item (1-based, continuation lines included); the item's time is the NEWEST line in line..lastLine. */
  lastLine: number;
  status: TodoStatus;
  /** First line, shortened for the table. */
  title: string;
  /** Full text of the item (including continuation lines) — the source refs are pulled from. */
  body: string;
  refs: TodoRef[];
}

export interface TodoFinding {
  line: number;
  title: string;
  kind: "dead-ref" | "likely-done" | "code-newer";
  detail: string;
}

export interface TodoVerifyReport {
  file: string;
  items: TodoItem[];
  /** An item with at least one checkable ref. */
  checkable: number;
  findings: TodoFinding[];
  /** Named, not in the repo, and git never held it: a file still to be written, another repo's, a route of another app, a command of
   *  the chat. The machine cannot tell which, so it is printed and never counted (as docs/paths.ts does for a path it cannot prove). */
  unproven: TodoFinding[];
}

// ── Pulling out CHECKABLE references ────────────────────────────────────────────────
// Only accepts three shapes that can be looked up deterministically. Everything else in backticks (commands, measurements,
// people's names) is DELIBERATELY IGNORED: catching everything fills the drift table with noise, and a noisy table no one reads —
// exactly how the old warning died.
const RE_FILE = /`([A-Za-z0-9_@][A-Za-z0-9_./-]*\.(?:ts|tsx|mjs|cjs|js|py|md|json|toml))`/g;
const RE_SYMBOL = /`([A-Za-z_][A-Za-z0-9_]{3,})\(\)`|`([A-Z][A-Z0-9_]{4,})`/g;
const RE_ENDPOINT = /`(\/[a-z][a-z0-9-]{2,})`/g;

/** Splits `05_TODO.md` into checklist items, gathering indented continuation lines too. */
export function parseTodoItems(md: string): TodoItem[] {
  const lines = md.split(/\r?\n/);
  const items: TodoItem[] = [];
  let cur: TodoItem | null = null;
  const flush = (): void => {
    if (cur) items.push(cur);
    cur = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const m = /^-\s+(?:\[( |~|x)\]|(✅|⏸))\s*(.*)$/.exec(ln);
    if (m) {
      flush();
      const mark = m[1] ?? m[2];
      const status: TodoStatus = mark === "x" || mark === "✅" ? "done" : mark === "~" ? "doing" : "open";
      cur = { line: i + 1, lastLine: i + 1, status, title: m[3].slice(0, 110), body: m[3], refs: [] };
      continue;
    }
    // Continuation line: indented and NOT opening a new item.
    if (cur && /^\s+\S/.test(ln)) {
      cur.body += `\n${ln}`;
      cur.lastLine = i + 1;
    }
    else if (cur && ln.trim() === "") continue;
    else if (cur && /^\S/.test(ln)) flush();
  }
  flush();
  return items;
}

/** Items that declare themselves "deferred" are not inspected — the user settled to shelve them, they are not debt. */
const isDeferred = (it: TodoItem): boolean => it.title.startsWith("⏸") || it.body.includes("HOÃN VÔ THỜI HẠN");

/** Less than 1 day apart counts as the same round of edits — not drift. */
const STALE_MARGIN_S = 86_400;
const ymd = (t: number): string => new Date(t * 1000).toISOString().slice(0, 10);

const NEG = /(chưa|CHƯA|không có|KHÔNG có|còn thiếu|0 match|chưa wire|chưa làm|chưa sửa|chưa code)/;

/**
 * Does the sentence deny that `raw` EXISTS (or was made) - not merely hold a "not yet" word somewhere? Rule ③ accuses the
 * ledger of being stale, so its negation must govern the name itself: a denial of existence or of making right before
 * the name, or a "not yet / not" + existence-or-making verb right after it (DENY_BEFORE / DENY_AFTER).
 * A "not yet" about something else in the same sentence is not about the name (measured 2026-11-19: a sentence that said
 * a file sits on the other machine and is "not yet pushed", and one that asked whether another repo had loaded a table
 * "yet" - a question - both flagged a name that was never said missing; 3 of 3 rule-③ findings over 19 repos were of
 * this kind). Rule ① keeps the wide NEG: there a negation only SPARES a reference, narrowing it would accuse the other way.
 */
const DENY_BEFORE = /(?:chưa có|chưa ai|không có|còn thiếu|thiếu|chưa (?:wire|làm|sửa|code|viết|tạo|dựng))\s*[:(]?\s*$/iu;
const DENY_AFTER = /^\s*[),.:;]?\s*(?:chưa|không)\s+(?:có|ai|wire|làm|sửa|code|viết|tạo|dựng|tồn tại)(?![\p{L}])/iu;
export function deniesExistence(sentence: string, raw: string): boolean {
  const tick = `\`${raw}\``;
  for (let i = sentence.indexOf(tick); i >= 0; i = sentence.indexOf(tick, i + 1)) {
    const before = sentence.slice(0, i).trimEnd().split(/\s+/).slice(-4).join(" ");
    if (DENY_BEFORE.test(before) || DENY_AFTER.test(sentence.slice(i + tick.length))) return true;
  }
  return false;
}

/**
 * Splits sentences in markdown text.
 *
 * Emphasis marks (`**`, `*`, `_`) must be REMOVED BEFORE splitting: docs here write `**Edge id chưa ai TIÊU
 * THỤ.** Mới có phía phát…` — the period has `**` wedged in, so the "period then whitespace" split
 * does not see it, two sentences stick together and the negation of the first leaks into the next.
 * That is exactly how the first version wrongly flagged `/code-graph`.
 */
export function markdownSentences(body: string): string[] {
  const flat = body.replace(/\*\*/g, "").replace(/(?<!\w)[*_](?!\w)/g, "");
  return flat
    .split(/(?<=[.;:!?])\s+|\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function verifyTodo(root: string, todoPath?: string): TodoVerifyReport {
  // The log's home comes from the MARKER (ADAPT v2 · N2): a repo that puts its harness in `harness/agent` while the gate goes
  // looking for `docs/agent/05_TODO.md` reports "0 items" — a gate that CAN NEVER GO RED, i.e. worse
  // than no gate (it issues a guarantee without having looked at all).
  const file = todoPath ?? harnessPathsAt(root).todo;
  if (!existsSync(file)) throw new Error(`Not found: ${file}`);
  const items = parseTodoItems(readTextFile(file));
  const src = loadSourceBlob(root), files = filesByName(root), wasHere = onceHere(root);

  const lineTimes = blameLineTimes(root, relative(root, file).split(sep).join(posix.sep));
  const fileTimeCache = new Map<string, number>();
  const fileCache = new Map<string, string>();
  const symCache = new Map<string, string>();

  for (const it of items) {
    const seen = new Set<string>();
    const push = (raw: string, kind: TodoRef["kind"], foundAt: string): void => {
      if (seen.has(raw)) return;
      seen.add(raw);
      it.refs.push({ raw, kind, foundAt, exists: Boolean(foundAt) });
    };
    for (const m of it.body.matchAll(RE_FILE)) {
      const raw = m[1];
      if (!fileCache.has(raw)) fileCache.set(raw, findFile(root, files, raw));
      const at = fileCache.get(raw) ?? "";
      if (at && !fileTimeCache.has(at)) fileTimeCache.set(at, lastCommitTime(root, at));
      push(raw, "file", at);
    }
    for (const m of it.body.matchAll(RE_SYMBOL)) {
      const raw = m[1] ?? m[2];
      if (!raw) continue;
      if (!symCache.has(raw)) symCache.set(raw, findInSource(src, raw));
      push(raw, "symbol", symCache.get(raw) ?? "");
    }
    for (const m of it.body.matchAll(RE_ENDPOINT)) {
      const raw = m[1];
      if (!symCache.has(raw)) symCache.set(raw, findRoute(src, raw));
      push(raw, "endpoint", symCache.get(raw) ?? "");
    }
  }

  const findings: TodoFinding[] = [], unproven: TodoFinding[] = [];
  for (const it of items) {
    if (isDeferred(it) || !it.refs.length) continue;

    // The rule here is ASYMMETRIC, and it must be. A TODO item speaks about an artefact in two
    // opposite voices, so the same event ("it exists") carries opposite meanings:
    //   · NEGATIVE voice ("`X` not wired yet", "no `X` yet") ⇒ existing = SUSPICIOUS (stale log).
    //   · AFFIRMATIVE voice ("fix `X`", "see `X`")         ⇒ MISSING  = SUSPICIOUS (points at nothing).
    // The first version ignored the voice and labelled *"log claims it exists, repo does not have it"* on
    // `/session-raw` — while the log said clearly it was NOT done yet. Reported the exact opposite of what the writer meant.
    const sentences = markdownSentences(it.body);
    const negated = (raw: string): boolean => sentences.some((s) => s.includes(`\`${raw}\``) && NEG.test(s));

    // ① DEAD REF — a ref mentioned in the AFFIRMATIVE voice that the repo no longer has. "No longer" needs a witness: git removed or
    //    renamed a file of that name. A route has no witness that is cheap to read, so a missing one is only listed.
    //    Only counts refs with a `/` (the doc is claiming a LOCATION) or endpoints; bare names
    //    (`MEMORY.md`, `graph.json`) are skipped because they often point outside the repo / are files generated at runtime.
    const missing = it.refs.filter(
      (r) => !r.exists && !negated(r.raw) && (r.kind === "endpoint" || r.raw.includes("/")),
    );
    const dead = missing.filter((r) => r.kind === "file" && wasHere(r.raw)), never = missing.filter((r) => !dead.includes(r));
    if (never.length) unproven.push({ line: it.line, title: it.title, kind: "dead-ref", detail: never.map((r) => r.raw).join(" · ") });
    if (dead.length) {
      findings.push({
        line: it.line,
        title: it.title,
        kind: "dead-ref",
        detail: `the ledger names it as something that exists, git shows it was removed or renamed: ${dead.map((d) => d.raw).join(" · ")}`,
      });
    }

    if (it.status !== "open" && it.status !== "doing") continue;

    // ② "0 match" — the log itself states a MEASUREMENT (`mcp.ts` 0 match `graph`). Re-run exactly that measurement
    //    instead of only asking whether the file exists: this sentence claims CONTENT, not
    //    existence. It is the fastest-rotting kind of claim — the moment code grows it is wrong.
    const measured = new Set<string>();
    for (const m of it.body.matchAll(/`([A-Za-z0-9_./-]+\.(?:ts|mjs|js|py))`\s*0 match\s*`([A-Za-z0-9_]+)`/g)) {
      const [, fileRaw, term] = m;
      measured.add(fileRaw);
      const at = fileCache.get(fileRaw) ?? findFile(root, files, fileRaw);
      const text = at ? src.byFile.get(at) : undefined;
      if (text && text.includes(term)) {
        findings.push({
          line: it.line,
          title: it.title,
          kind: "likely-done",
          detail: `the ledger says \`${fileRaw}\` has 0 match for \`${term}\` — MEASURE AGAIN: ${at} DOES hold "${term}"`,
        });
      }
    }

    // ④ CODE NEWER THAN THE LOG — the TIME axis, and this is the axis that catches the case that cost the
    //    most. The real write-gate case could NOT be caught by any wording heuristic: the log said "not fixed"
    //    and named the OLD function (`acquireCliWrite`), while the patch landed under an ENTIRELY
    //    NEW name (`acquireCliWriteLock`) the log never mentioned. No word in the log contradicts
    //    any word in the code — but git knows: that file was changed AFTER this log line
    //    was written. "Touched afterwards" does not prove "done", so this is a SUSPICION for
    //    the reader to re-measure, exactly the machine-states-the-event role.
    // The item's time is its NEWEST line, not just the first: a re-measure note is usually written in the body
    // while the first line stays untouched, so the first line alone kept flagging items just re-measured (Dashboard 21/11).
    let itemTime = 0;
    for (let l = it.line; l <= it.lastLine; l++) itemTime = Math.max(itemTime, lineTimes.get(l) ?? 0);
    if (itemTime) {
      const newer = it.refs
        // Only watches CODE files. Measured 2026-08-07: including `.md` made `AGENTS.md`/`CLAUDE.md` — hub
        // docs that change weekly for all sorts of unrelated reasons — falsely flag 2/4 items; the real case
        // (write-gate) was a .ts file. A noisy gate is a dead gate (the cloudguard lesson).
        .filter((r) => r.exists && r.kind === "file" && r.foundAt && !r.foundAt.endsWith(".md"))
        .map((r) => ({ r, t: fileTimeCache.get(r.foundAt) ?? 0 }))
        .filter((x) => x.t > itemTime + STALE_MARGIN_S);
      if (newer.length) {
        findings.push({
          line: it.line,
          title: it.title,
          kind: "code-newer",
          detail: `the ledger line was written ${ymd(itemTime)}, but the code changed after it: ${newer
            .map((x) => `${x.r.foundAt} (${ymd(x.t)})`)
            .join(" · ")}`,
        });
      }
    }

    // ③ SUSPECTED DONE — the log says "X not there yet" in the very sentence naming X, while X really exists.
    //    Exactly the shape of two cases that cost us: write-gate said "not fixed" while
    //    `acquireCliWriteLock` came with a test; plan 14 said "tray not settled" while
    //    `platform/tray.ts` weighed 24 KB.
    const suspects = it.refs.filter(
      (r) => r.exists && !measured.has(r.raw) && sentences.some((s) => deniesExistence(s, r.raw)),
    );
    if (suspects.length) {
      findings.push({
        line: it.line,
        title: it.title,
        kind: "likely-done",
        detail: `the ledger says "not yet" in the sentence that names it, but it EXISTS: ${suspects
          .map((r) => `${r.raw} → ${r.foundAt}`)
          .join(" · ")}`,
      });
    }
  }

  return { file, items, checkable: items.filter((i) => i.refs.length > 0).length, findings, unproven };
}

export function formatTodoVerify(r: TodoVerifyReport): string {
  const out: string[] = [];
  const base = basename(r.file);
  out.push(`zemory todo verify — ${r.file}`);
  out.push(`  ${r.items.length} item(s) · ${r.checkable} with a name a machine can check for certain`);
  if (!r.findings.length) {
    out.push("  ✓ no difference found between the ledger and the code.");
  } else {
    const dead = r.findings.filter((f) => f.kind === "dead-ref");
    const maybe = r.findings.filter((f) => f.kind === "likely-done");
    const newer = r.findings.filter((f) => f.kind === "code-newer");
    if (maybe.length) {
      out.push(`\n  ⚠ LIKELY DONE (${maybe.length}) — the ledger says "not yet", the code says "there":`);
      for (const f of maybe) out.push(`    ${base}:${f.line}  ${f.title}\n        ${f.detail}`);
    }
    if (dead.length) {
      out.push(`\n  ✗ DEAD REFERENCE (${dead.length}) — the ledger points at something that is gone:`);
      for (const f of dead) out.push(`    ${base}:${f.line}  ${f.title}\n        ${f.detail}`);
    }
    // This kind was once SWALLOWED: findings existed (exit 1) but the table printed 0 rows — a red gate that does not say why
    // is a gate turned off. Every kind must be present in the table; a new kind must be added HERE.
    if (newer.length) {
      out.push(`\n  ⏱ CODE NEWER THAN THE LEDGER (${newer.length}) — the file an item names was changed AFTER its line was written (measure again, then update the ledger):`);
      for (const f of newer) out.push(`    ${base}:${f.line}  ${f.title}\n        ${f.detail}`);
    }
  }
  if (r.unproven.length) {
    out.push(`\n  ? CANNOT TELL (${r.unproven.length}) — not in the repo, and git never held it (still to be written · another repo's · another app's route); not counted:`);
    for (const f of r.unproven) out.push(`    ${base}:${f.line}  ${f.detail}`);
  }
  // the ledger by its own name (`base`): a fixed "05_TODO.md" stayed here after the folder harness renumbered it 04_TODO.md
  out.push(
    `\n  (The machine only states FACTS it can look up. "It exists" does NOT by itself mean "it is done" —` +
      ` that is for the agent to judge; then fix the SOURCE, which is \`${base}\`.)`,
  );
  return out.join("\n");
}
