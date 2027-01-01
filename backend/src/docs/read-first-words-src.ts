// How the structure door of the read-before-write latch (02-59) takes a shell command apart: its words, the wraps before the command that runs,
// the commands it runs inside itself or as text, and what its variables say. Split out of read-first-folder-src.ts (25/12, that file was over
// 300 lines); READ_FIRST_SOURCE joins it in before it. String.raw: DO NOT use backticks or dollar-brace inside the source below (\x60 in a pattern).
export const READ_FIRST_WORDS = String.raw`// ── the words of a command ──
const KEYWORD = /^(?:do|then|else|elif|if|while|until|coproc|!|\{|\}|try|finally|&)$/i;
// What may stand before a command, each with its option that takes the next word: the command behind it is the one that runs.
const WRAPS = new Map(Object.entries({ sudo: /^-[ughpCDRT]$/, doas: /^-[uC]$/, env: /^(?:-[uC]|--unset|--chdir)$/, nice: /^(?:-n|--adjustment)$/, timeout: /^(?:-[ks]|--kill-after|--signal)$/, stdbuf: /^-[ioe]$/,
  ionice: /^-[cnp]$/, time: /^-[fo]$/, exec: /^-a$/, xargs: /^-[adEILnPs]$/, flock: /^-[wE]$/, command: null, builtin: null, nohup: null, setsid: null, winpty: null, busybox: null, npx: /^(?:-p|--package)$/ }));
// What runs a command it is given as text: bash -lc '…' · cmd //c … · eval "…" · trap '…' EXIT · flock x -c '…', whatever stands before it.
const RUNS_TEXT = /(?:^|[\s\\/])(?:(?:bash|sh|zsh|dash|su|script|flock|pwsh|powershell)(?:\.exe)?\s+(?:\S+\s+)*?-(?:\w*c|command)|cmd(?:\.exe)?\s+(?:\S+\s+)*?\/{1,2}[ck]|eval|iex|invoke-expression|trap)\s+/i;
const nameOf = (word) => String(word || "").replace(/\\/g, "/").split("/").pop().toLowerCase().replace(/\.exe$/, "");
// The words of one command: quotes and brackets keep theirs together.
function tokens(seg) {
  const out = [];
  let cur = "", q = "", depth = 0, had = false;
  for (const c of seg) {
    if (q) { if (c === q) q = ""; else cur += c; continue; }
    if (c === '"' || c === "'") { q = c; had = true; continue; }
    if (c === "(") depth++; else if (c === ")" && !depth--) { depth = 0; continue; } // it closes a group an earlier command opened
    if (/\s/.test(c) && !depth) { if (cur || had) out.push(cur); cur = ""; had = false; continue; }
    cur += c;
  }
  if (cur || had) out.push(cur);
  return out;
}
// A block holds commands of its own: "if (…) { mkdir x }", "foreach (…) { … }", "f() { …; }" are cut at their braces; the braces of a list
// {a,b}, of a variable, of a table @{…} and an empty pair stay.
function opened(cmd) {
  const open = [];
  let out = "", q = "";
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { if (c === q && cmd[i - 1] !== "\\") q = ""; out += c; }
    else if (c === '"' || c === "'") { q = c; out += c; }
    else if (c === "{") { open.push(!/[$@]/.test(cmd[i - 1] || "") && (/\s/.test(cmd[i + 1] || "") || /(?:\)|\b(?:try|catch|finally|else|do))\s*$/i.test(out.slice(-12)))); out += open[open.length - 1] ? " ; " : c; }
    else out += c === "}" && open.pop() ? " ; " : c;
  }
  return out;
}
// Takes the words before the command off, in place. True when a list the call does not say feeds it (xargs).
function unwrap(w) {
  let wrap = "", fed = false, own = false; // own: the first word belongs to the wrap, the time of timeout, the lock file of flock
  while (w.length) {
    const n = nameOf(w[0]);
    if (KEYWORD.test(w[0]) || /^[A-Za-z_]\w*=/.test(w[0])) w.shift();
    else if (WRAPS.has(n)) { wrap = n; fed = fed || n === "xargs"; own = /^(?:timeout|flock)$/.test(n); w.shift(); }
    else if (wrap && /^-/.test(w[0])) { const option = w.shift(), takes = WRAPS.get(wrap); if (takes && takes.test(option)) w.shift(); }
    else if (own) { own = false; w.shift(); }
    else break;
  }
  return fed;
}
// The commands a segment runs inside itself, $(…) and \x60…\x60: in double quotes too, in single quotes they are text.
function within(seg) {
  const out = [];
  let q = "";
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i], call = c === "$" && seg[i + 1] === "(" && seg[i + 2] !== "(";
    if (c === "\\" && q !== "'") i++;
    else if ((c === "'" && q !== '"') || (c === '"' && q !== "'")) q = q ? "" : c;
    else if (q !== "'" && (call || c === "\x60")) {
      const from = call ? i + 2 : i + 1;
      let k = from, deep = 1;
      for (; k < seg.length; k++) { if (call && seg[k] === "(") deep++; else if (seg[k] === (call ? ")" : c) && !--deep) break; }
      out.push(seg.slice(from, k)); i = k;
    }
  }
  return out;
}
// The text a segment gives to what runs it, "" when it gives none; the pattern is looked for outside quotes.
function textRun(seg) {
  const m = RUNS_TEXT.exec(seg.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, (x) => x[0] + "_".repeat(x.length - 2) + x[0])), rest = m ? seg.slice(m.index + m[0].length) : "";
  const held = /^(["'])((?:\\.|(?!\1)[\s\S])*)\1/.exec(rest);
  return !held ? rest : held[1] === '"' ? held[2].replace(/\\(["\\$\x60])/g, "$1") : held[2];
}
// What a command says of its own names: the variables it set, those of the environment, the temp folder, Join-Path, $(cygpath x).
function filled(s, vars) {
  const os = require("node:os");
  let t = String(s).replace(/\$\(\s*mktemp\b[^)]*\)/g, os.tmpdir() + "/x").replace(/\$\(\s*cygpath(?:\s+-\w+)*\s+([^)]*)\)/g, "$1")
    .replace(/^\$\(\s*(?:pwd|get-location)\s*\)|^\$\{?PWD\}?(?=[\\/]|$)/i, ".").replace(/^~(?=[\\/]|$)/, os.homedir())
    .replace(/\$?\(\s*(?:Resolve-Path|Convert-Path|Get-Item)\s+(?:-(?:Literal)?Path\s+)?([^()]+?)\s*\)(?:\.(?:Provider)?Path\b|\.FullName\b)?/gi, "$1"); // a path asked of the disk is that path
  for (let i = 0; i < 4 && /\bJoin-Path\b/i.test(t); i++) t = t.replace(/\(?\s*\bJoin-Path((?:\s+[^\s()]+)+)\s*\)?/i, (_, a) => a.trim().split(/\s+/).filter((x) => !/^-/.test(x)).join("/"));
  return t.replace(/\$\{?(?:(?:env|script|global|local):)?([A-Za-z_]\w*)\}?|%([A-Za-z_]\w*)%/g, (all, a, b) => {
    const n = a || b;
    if (n === "_") return all; // the item of a pipeline; Git Bash keeps the last program there
    return vars.has(n) ? vars.get(n) : process.env[n] !== undefined ? process.env[n] : /^(?:TEMP|TMP|TMPDIR)$/i.test(n) ? os.tmpdir() : /^HOME$/i.test(n) ? os.homedir() : all;
  });
}
// a/{b,c} names two places
function braces(s) {
  const m = /^([^{}]*)\{([^{}]*,[^{}]*)\}(.*)$/s.exec(s);
  return m ? m[2].split(",").flatMap((x) => braces(m[1] + x + m[3])) : [s];
}
// Bodies a command carries (a heredoc, a here-string) are text for a file or code for an interpreter, not commands of its own.
function bodiesOf(cmd) {
  const runs = [];
  const RUNS = /\b(?:node|python3?|py|deno|bun|pwsh|powershell|bash|sh)(?:\.exe)?\b/i;
  let bare = String(cmd).replace(/([^\n]*)<<-?[ \t]*(["']?)(\w+)\2([^\n]*)\n([\s\S]*?)\n[ \t]*\3(?=\s|$)/g, (_, before, q, tag, after, body) => {
    const head = before.split(/&&|\|\||[;|]/).pop();
    if (RUNS.test(head) && !/^\s*(?:cat|tee)\b/.test(head)) runs.push({ shell: /\b(?:bash|sh|pwsh|powershell)(?:\.exe)?\b/i.test(head), body });
    return before + " " + after;
  });
  bare = bare.replace(/@(["'])\r?\n([\s\S]*?)\r?\n\1@([^\n]*)/g, (_, q, body, after) => {
    if (/^\s*\|\s*/.test(after) && RUNS.test(after)) runs.push({ shell: false, body });
    return "''" + after;
  });
  return { bare, runs };
}`;
