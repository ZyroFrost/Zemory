// 02-30 — identifiers and file names are ASCII English: a NEW file, folder, git branch or workflow whose name is not ASCII or
// is Vietnamese without its marks (whichever tool or command names it: command-names.ts), or a new declaration whose name has
// diacritics or an unmistakable Vietnamese syllable.
import { hook, VI_NAME_JUDGE } from "./shared.js";
import { COMMAND_NAMES } from "./command-names.js";
import { SHELL_WRITES } from "./shell-writes.js";

export default hook("02-30_ascii-names.cjs", VI_NAME_JUDGE + SHELL_WRITES + COMMAND_NAMES + String.raw`
const DECL = /(?:const|let|var|function|class|interface|type|enum|def)\s+([A-Za-z_$À-￿][\w$À-￿]*)/g;
const ID_A = new Set(["khong", "duoc", "nguoi", "viec", "tieng", "nhieu", "truong", "thuong", "phuong", "huong", "duong",
  "luong", "tuong", "chuong", "muon", "ket", "thiet", "dien", "diem", "kiem", "hien", "chuyen", "quyen", "tuyen", "nguon",
  "thuoc", "buoc", "cuoc", "nuoc", "truoc", "suot", "luot", "doan", "loai", "ngoai", "xuat"]);
const parts = (s) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z]+/).filter(Boolean).map((w) => w.toLowerCase());
function strip(src, py) {
  if (py) src = src.replace(/#[^\n]*/g, " ");
  return src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/[^\n]*/g, "$1 ")
    .replace(new RegExp(BT + "(?:\\\\[\\s\\S]|[^" + BT + "\\\\])*" + BT, "g"), " ")
    .replace(/'(?:\\[\s\S]|[^'\\\n])*'/g, " ").replace(/"(?:\\[\s\S]|[^"\\\n])*"/g, " ");
}
const notEnglish = (n) => (/[^\x20-\x7E]/.test(n) ? "is not ASCII English" : viName(n) ? "reads as Vietnamese without marks (" + viName(n) + ")" : "");
const RIGHT = "; the names of files, folders, branches and workflows are English. Right: say in English what it holds (missing-dim-row.csv, not thieu-dong-dim.csv).";
// what is wrong with one name of commandNames(), "" = nothing
function badName(root, n) {
  for (const p of n.branch !== undefined ? n.branch.split("/") : newParts(root, n.abs)) {
    if ((n.from || []).includes(p) || !notEnglish(p)) continue;
    return (n.branch !== undefined ? "the git branch " + n.branch : "creating " + slash(n.abs)) + " - the name '" + p + "' " + notEnglish(p) + RIGHT;
  }
  return "";
}
// the names a code file newly declares that are not ASCII English, "" = none; e is one entry of edit() or edits()
function badIds(e) {
  if (!CODE_EXT.test(e.rel) || LANG_EXEMPT.some((re) => re.test(e.rel))) return "";
  const hits = [];
  for (const m of strip(e.newLines.join("\n"), /\.py$/i.test(e.rel)).matchAll(DECL)) {
    const name = m[1], v = parts(name).filter((w) => ID_A.has(w)), vn = viName(name);
    if (/[^\x00-\x7F]/.test(name)) hits.push(name + " (non-ASCII)");
    else if (v.length || vn) hits.push(name + " (" + (v.join(",") || vn) + ")");
  }
  return hits.length ? "new identifier(s) in " + e.rel + " that are not ASCII English: " + hits.slice(0, 5).join(" · ") +
    ". Everything in code is English, comments included." : "";
}
function check(payload, root, policy) {
  try {
    const ti = payload.tool_input || {}, cwd = payload.cwd || root;
    if (typeof ti.command === "string" && ti.command) {
      // 24/12: "const ketQua" was held in a Write and passed in a heredoc; a copied file brings no new declaration
      const bad = commandNames(ti.command, cwd, payload.tool_name).map((n) => badName(root, n)).find(Boolean) ||
        edits(payload, root).filter((w) => w.mode !== "copy").map(badIds).find(Boolean);
      return bad ? blocked(root, policy, "02-30", bad) : null;
    }
    // the script of a workflow is saved as a file under its meta.name
    const flow = payload.tool_name === "Workflow" && /\bmeta\s*=\s*\{[\s\S]{0,600}?\bname\s*:\s*(['"\x60])([^'"\x60\n]+)\1/.exec(String(ti.script || ""));
    if (flow && notEnglish(flow[2])) return blocked(root, policy, "02-30", "the workflow name '" + flow[2] + "' " + notEnglish(flow[2]) + ", and its script file is saved under it" + RIGHT);
    const e = edit(payload, root);
    if (!e) {
      const bad = /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(payload.tool_name || "") && badName(root, { abs: path.resolve(cwd, ti.file_path || ti.notebook_path || "") });
      return bad ? blocked(root, policy, "02-30", bad) : null;
    }
    // Names first: the exemption below is for the CONTENT of harness files (written in Vietnamese), never for the name of
    // a new file or folder — a rule folder named in Vietnamese without marks slipped through it.
    if (!e.exists) {
      const bad = e.rel.split("/").find((p) => /[^\x20-\x7E]/.test(p));
      if (bad) return blocked(root, policy, "02-30", "creating " + e.rel + " - the name part '" + bad + "' is not ASCII English.");
      const vi = e.rel.split("/").map((p) => [p, viName(p)]).find(([, v]) => v);
      if (vi) return blocked(root, policy, "02-30", "creating " + e.rel + " - the name part '" + vi[0] + "' reads as Vietnamese without marks (" + vi[1] + "); names are English.");
    }
    const ids = badIds(e);
    return ids ? blocked(root, policy, "02-30", ids) : null;
  } catch { return null; }
}`);
