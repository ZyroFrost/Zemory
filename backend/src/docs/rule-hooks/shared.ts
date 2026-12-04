// Shared parts of the rule hooks (rule-hooks-src.ts gathers them): the prelude every hook starts with, the Vietnamese
// judgements, the secret patterns and hook(). Written with String.raw so backslashes are literal.

import { VI_NAME_JUDGE } from "../vi-name-judge.js";

export const PRELUDE = String.raw`"use strict";
const fs = require("node:fs");
const path = require("node:path");

const BT = String.fromCharCode(96);
const relOf = (root, abs) => path.relative(root, path.resolve(root, abs)).replace(/\\/g, "/");
const inside = (rel) => rel && !rel.startsWith("..") && !path.isAbsolute(rel);

// What the call ADDS and REMOVES for a file tool; newLines = added lines not already present (multiset, trimmed).
function edit(payload, root) {
  const tool = payload.tool_name || "";
  const ti = payload.tool_input || {};
  const abs = ti.file_path || ti.notebook_path || "";
  if (!abs || !["Write", "Edit", "MultiEdit", "NotebookEdit"].includes(tool)) return null;
  const rel = relOf(root, abs);
  if (!inside(rel)) return null;
  let added = "", removed = "", exists = false;
  try { exists = fs.existsSync(abs); } catch { exists = false; }
  if (tool === "Write") {
    added = String(ti.content || "");
    try { removed = exists ? fs.readFileSync(abs, "utf8") : ""; } catch { removed = ""; }
  } else if (tool === "Edit") {
    added = String(ti.new_string || ""); removed = String(ti.old_string || "");
  } else if (tool === "MultiEdit") {
    for (const e of ti.edits || []) { added += "\n" + (e.new_string || ""); removed += "\n" + (e.old_string || ""); }
  } else {
    added = String(ti.new_source || "");
  }
  const seen = new Map();
  for (const l of removed.split(/\r?\n/)) { const k = l.trim(); if (k) seen.set(k, (seen.get(k) || 0) + 1); }
  const newLines = [];
  for (const l of added.split(/\r?\n/)) {
    const k = l.trim();
    if (!k) continue;
    const n = seen.get(k) || 0;
    if (n > 0) seen.set(k, n - 1); else newLines.push(l);
  }
  return { tool, abs, rel, added, removed, exists, newLines };
}

// The rule's own text, capped. Folder harness (plan/28 §0d): the body of the rule's header file beside this hook. File harness: the line
// carrying its number in the rules file plus its continuation lines.
function ownRule(root) {
  try {
    // the header file is named after the rule folder (plan/28 §0p); an older copy still has RULE.md
    const own = path.join(__dirname, path.basename(__dirname) + ".md");
    const file = fs.existsSync(own) ? own : path.join(__dirname, "RULE.md");
    let lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    if (lines[0] === "---") lines = lines.slice(lines.indexOf("---", 1) + 1);
    // a bilingual law (plan/29 §11): English first, the Vietnamese half under "## Luật là gì" - the block quotes the English
    const vi = lines.findIndex((l) => /^##\s+Luật là gì\s*$/.test(l));
    if (vi > 0) lines = lines.slice(0, vi);
    const body = lines.filter((l, i) => i > 0 || l.trim()).slice(0, 30).map((l) => (l.length > 400 ? l.slice(0, 400) + "…" : l));
    return { rel: path.relative(root, file).replace(/\\/g, "/"), text: body.join("\n").trim() };
  } catch {
    return null;
  }
}
function ruleText(root, file, id) {
  try {
    const lines = fs.readFileSync(path.join(root, file), "utf8").split(/\r?\n/);
    const at = lines.findIndex((l) => l.includes(BT + id + BT) || l.startsWith(id + " "));
    if (at < 0) return "";
    const out = [lines[at]];
    for (let i = at + 1; i < lines.length && out.length < 12; i++) {
      const l = lines[i];
      if (!l.trim() || /^(- |#|\x60\x60\x60|\d{2}-\d+ |<!--)/.test(l)) break;
      out.push(l);
    }
    return out.map((l) => (l.length > 400 ? l.slice(0, 400) + "…" : l)).join("\n");
  } catch {
    return "";
  }
}
// The citation: a hook inside a renamed rule folder (plan/28 §0o) cites the folder's full name, which is always the rule's
// current name; a legacy folder or the file harness keeps "rule <id>".
function citation(id) {
  const folder = path.basename(__dirname);
  return /^(Rule|Cons)_(Gate|Keys|Core)_\d+_/.test(folder) ? folder : "rule " + id;
}
function blocked(root, policy, id, what) {
  const own = ownRule(root);
  if (own && own.text) return "BLOCKED (guard layer 1): " + citation(id) + " - " + what + "\n\nThe rule (" + own.rel + "):\n" + own.text;
  const text = ruleText(root, policy.rules_file || "", id);
  return "BLOCKED (guard layer 1): rule " + id + " - " + what + (text ? "\n\nThe rule (" + policy.rules_file + "):\n" + text : "");
}

// A DOOR reminder for a rule that cannot be forbidden, only recalled at the right moment: the FIRST matching call of a
// session is blocked with the rule; the same call retried passes. Remembered per session in <hooks>/.seen.json (git-ignored,
// last 50 sessions). No session id to remember by => never block (fail-open).
function remindOnce(payload, root, policy, key) {
  const sid = String(payload.session_id || payload.transcript_path || "");
  if (!sid) return false;
  const file = path.join(root, policy.flags_dir || "docs/hooks", ".seen.json");
  let all = {};
  try { all = JSON.parse(fs.readFileSync(file, "utf8")) || {}; } catch { all = {}; }
  const list = Array.isArray(all[sid]) ? all[sid] : [];
  if (list.includes(key)) return false;
  all[sid] = list.concat(key);
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - 50))) delete all[k];
  try { fs.writeFileSync(file, JSON.stringify(all)); } catch { return false; }
  return true;
}
const ONCE = "\nThis is a reminder, shown once per session: retry the same call to continue.";

// Paths the language rules do not reach: other people's code, frozen hand-overs, deliberate ASCII samples.
// The write-docx reference samples sit under .claude/skills/ in a repo and under _Store/04_SKILLS/ in the parts store.
// The skill's folder is its old name, its host name (doc-write-docx) or its store name (Skill_Doc_WriteDocx, with the
// assembled host build under Claude/<name>/), and the samples folder is references/ (Agent Skills) or the old reference/.
const LANG_EXEMPT = [/(^|\/)external\//, /(^|\/)attic\//, /(^|\/)(skills|03_SKILLS|04_SKILLS)\/[^/]*(write-docx|WriteDocx)[^/]*\/(Claude\/[^/]+\/)?references?\//];
const CODE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py)$/i;
`;

/** Vietnamese written without diacritics — the lang-scan judgement, line by line. Shared by two hooks. */
export const VI_JUDGE = String.raw`
const A = new Set(["khong", "duoc", "nguoi", "viec", "tieng", "nhieu", "truong", "thuong", "phuong",
  "huong", "duong", "luong", "tuong", "chuong", "muon", "ket", "thiet", "dien", "diem",
  "kiem", "hien", "chuyen", "quyen", "tuyen", "nguon", "thuoc", "buoc", "cuoc", "nuoc", "truoc",
  "suot", "luot", "doan", "loai", "ngoai", "xuat"]);
const B = new Set(["va", "la", "cua", "cho", "voi", "tren", "trong", "cac", "cai", "nay", "se",
  "da", "dang", "phai", "neu", "thi", "ma", "roi", "moi", "cung", "chi", "tu", "ve", "theo",
  "truoc", "khi", "luc", "ra", "vao", "len", "xuong", "hoac", "nhu", "nen", "de", "bi", "co", "toi",
  "giai", "toan", "hoan", "khoan"]);
const EN = new Set(["do", "so", "can", "ten", "ban", "van", "no", "to", "in", "on", "at", "be",
  "me", "we", "he", "con", "as", "is", "it", "an", "a", "the", "not", "one", "man", "end", "set",
  "get", "run", "row", "cot", "sau", "hay", "den", "nam", "bang", "dong", "loi", "tinh", "tong",
  "thu", "muc", "danh", "sach", "tep", "gio", "ngay", "thang"]);
const DIACRITIC = /[À-ỹ]/;
const words = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z]+/).filter(Boolean).map((w) => w.toLowerCase());
// null = fine · string = the offending syllables. Data (code spans, quotes, e-mails, URLs, snake_case, [sql]) is
// stripped first; a mixed line counts tier A only; a capitalised word is a proper noun.
function viBare(text) {
  if (/[A-Za-z0-9+/]{60,}={0,2}/.test(text)) return null;
  const mixed = DIACRITIC.test(text);
  const prose = text.split(BT).filter((_, i) => i % 2 === 0).join(" ")
    .replace(/[\w.+-]+@[\w.-]+/g, " ")
    .replace(/\b\w+:\/\/\S+/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\b[A-Za-z]+(?:_[A-Za-z0-9]+)+\b/g, " ")
    .replace(/"[^"]*"/g, " ");
  const toks = words(mixed ? prose.split(/\s+/).filter((w) => !DIACRITIC.test(w)).join(" ") : prose);
  if (toks.length < 3 && !mixed) return null;
  const lower = words(prose.replace(/\b[A-Z][a-z]+/g, " "));
  const a = [...new Set(toks.filter((t) => A.has(t) && !EN.has(t) && lower.includes(t)))];
  const b = [...new Set(toks.filter((t) => B.has(t) && !EN.has(t) && lower.includes(t)))];
  return a.length >= 1 || (!mixed && b.length >= 4) ? [...a, ...b].join(",") : null;
}
`;

/**
 * Literal secret VALUES in files git tracks (plan/28 §0q): one source for the write hook (02-21) and the pre-commit latch,
 * carried to both through policy.json › secret_values. The last capture group of a pattern is the value; a value that is a
 * placeholder, or a line that reads the environment, is not a secret. Measured on 8 real repos (2026-10-17): the only hits were
 * a dev config with a real password (tracked) and fake logins in test files.
 */
export const SECRET_VALUES = {
  patterns: [
    // letter boundaries, not \b: "_" is a word character, so \b missed DB_PASSWORD (the gate's own example caught it)
    { kind: "password", re: String.raw`(?<![A-Za-z])(?:pass(?:word)?|pwd|secret|token|api[_-]?key|client[_-]?secret)(?![A-Za-z])["']?\s*[:=]\s*["']([^"'\s$<>{}%]{6,})["']`, flags: "i" },
    // only where a connection string puts it (line start, after ";" or a quote): obj.password=x; in code is an assignment
    { kind: "connection string", re: String.raw`(?:^|[;"'])\s*(?:Password|Pwd)\s*=\s*([^;"'\s$<>{}%()]{4,})\s*(?:;|$)`, flags: "i" },
    { kind: "private key", re: String.raw`-----BEGIN [A-Z ]*PRIVATE KEY-----`, flags: "" },
    { kind: "cloud access key", re: String.raw`\bAKIA[0-9A-Z]{16}\b`, flags: "" },
  ],
  // a placeholder, matched without case
  placeholder: String.raw`^(?:changeme|change_me|password|secret|x{3,}|\*+|your[_-].*|example.*|dummy.*|fake.*|placeholder.*|<.*>)$`,
  // a NAME, not a secret, matched WITH case (under the i flag the upper-case class swallowed every value): an UPPER_CASE key or
  // vault-entry name, a CSS/data selector such as .data-api — both measured as false hits on real repos
  // ... and a dotted expression (config.pw · f._pass) is code, not a value
  name: String.raw`^(?:[A-Z][A-Z0-9_]{2,}|[.#][a-z]+(?:-[a-z0-9]+)+|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+)$`,
  env: String.raw`environ|getenv|process\.env|\$\{|%[A-Z_]+%|GetEnvironmentVariable|_env\b`,
  // other people's code shipped as-is (not lib/ in general: a repo's own backend/lib/ is still checked)
  skipPath: String.raw`(^|/)(vendors?|third[_-]?party|external|node_modules)/|(^|/)wwwroot/.*/lib/|\.min\.js$`,
};

/** `folderOnly`: a rule only some sets carry (a department rule) — a file harness, which gets every hook, does not get it. */
export function hook(file: string, body: string, folderOnly = false): { file: string; source: string; folderOnly: boolean } {
  return { file, folderOnly, source: `// ${file} - generated by zemory hook guard (plan/27). Settings: policy.json.\n${PRELUDE}${body}\nmodule.exports = { check };\n` };
}

export { VI_NAME_JUDGE };
