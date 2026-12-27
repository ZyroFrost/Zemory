// Rule_Gate_76_DeployChecksFrame Do 9 - a browser check run by hand measures only what the change touched: the pages changed, at
// one screen, in one theme. The run at every required screen belongs to the deploy, after the install (Do 3).
// Judged at PreToolUse on Bash · PowerShell: `node … report_check.mjs` or `node … sneat_check.mjs` in the agent's own command. The
// deploy script starts its check itself, so its run is never seen here.
"use strict";
const fs = require("node:fs"), path = require("node:path");

// "node … <check>.mjs" on one line is a run wherever it stands: a command, code, a text. Four things are let go, each only when it surely runs
// nothing: text a command stores or sends (commandsOnly) · the check handed to another script (handedOver) · code handed to node that reads or
// writes files (runsCheck) · the name a process list is filtered by, Name='node.exe' or -eq 'node' (FILTER)
const CHECK = String.raw`\b(report|sneat)_check\.mjs\b`, WORD = String.raw`(?:"[^"\n]*"|'[^'\n]*'|[^\s"';|&])`, GAP = String.raw`[^\S\n]+`;
const FILTER = String.raw`(?!(?<=(?:=|-(?:eq|ne|like|match)\s)\s*\\?["']\*?)node(?:\.exe)?\*?\\?["'])`, NODE = FILTER + String.raw`\bnode(?:\.exe)?["']?`;
const RUN = new RegExp(NODE + String.raw`\s([^\n;|&]*?)` + CHECK + String.raw`([^\n;|&]*)`, "gi");

// ── the check handed to another script ──
const TAKES = /^(?:-r|--(?:require|import|loader|experimental-loader|test-reporter|test-global-setup|watch-path))$/;   // node's options with a script as value
const RUNNER = /(?:^|[\\/._-])(?:nodemon|node-dev|ts-node|tsx|c8|nyc|pm2|forever|supervisor|zx|mocha|jest|vitest|ava|tap|[Rr]un(?:s|ner)?|live|watch|exec|launch|start|heartbeat)(?=[\\/._-]|[A-Z])/;
const ASKS = /\s--(?:only|page|screens?|themes?|url|cdp-port|no-clicks|rules|checks|changed-since)\b/;   // the check's own options
/** The code of a script of the repo, looked for where the command stands: in `at`, after its own cd. "" = not there, or a package's: a known tool. */
function codeOf(script, earlier, at) {
  if (/(?:^|[\\/])node_modules[\\/]/.test(script)) return "";
  const own = (p) => p.replace(/["']/g, "").replace(/^\/([a-z])(?=\/)/i, "$1:");   // /d/x of Git Bash
  const cd = [...earlier.matchAll(/(?:^|[\s;&|(])(?:cd|pushd|set-location|sl)\s+("[^"]+"|'[^']+'|[^\s;&|)]+)/gi)].pop();
  for (const d of at) {
    try { return fs.readFileSync(path.resolve(d, cd ? own(cd[1]) : ".", own(script)), "utf8").slice(0, 262144); } catch { /* not there */ }
  }
  return "";
}
/** node runs another script, or code, and the check is only an argument of it: a file to read (eslint, a script that lists its rules). A script
 *  this very command made is judged by its code, and one that stands in the repo by whether it can start what it is given. */
function handedOver(text, { index, 1: before, 3: after }, at) {
  const words = before.match(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g) || [];
  let i = 0;
  for (; /^-/.test(words[i] || ""); i += TAKES.test(words[i]) ? 2 : 1) {
    if (words[i] === "--test") return false;   // node runs every file it is given
    if (/^(?:-|-e|-p|-pe|--eval|--print)(?:=|$)/.test(words[i])) { const code = codesIn(text).find((c) => c.index === index); return Boolean(code) && !runsCheck(code[0]); }
  }
  const script = (words[i] || "").replace(/["']/g, ""), earlier = text.slice(0, index);
  return /\.[cm]?js$/i.test(script) && !RUNNER.test(script) && !words.slice(i).includes("--") && !ASKS.test(after) &&
    !(earlier.includes(script.split(/[\\/]/).pop()) && runsCheck(earlier)) && !starts(codeOf(script, earlier, at));
}

// ── code handed to node: -e, -p, a heredoc or a pipe on its input ──
// It runs the check it names, however it starts it, unless all it does is read or write files or hand them to a program that is not node
const NAMED = /["'\x60][^"'\x60\n]*?\b(report|sneat)_check\.mjs\b/i, GIVEN = new RegExp(String.raw`^[^\n]*?` + CHECK, "i");
const FILES = /\b(?:(?:read|write|append|copy)File|exists|l?stat|access|rename|readdir|create(?:Read|Write)Stream)(?:Sync)?\s*\(/;
const LOADS = /\b(?:(?:import|require)\s*\(\s*(?:[\w.]+\(\s*)*|import\s+(?:[^"'\x60;()]*\bfrom\s*)?|from\s*)\\?["'\x60]+[^"'\x60\n]*?\b(?:report|sneat)_check\.mjs\b/i;
// a path worked out (a variable, new URL(…), pathToFileURL(…), two strings joined, a template) or a worker
const WORKED = /\b(?:import|require)\s*\(\s*(?:(?!\\?["'\x60])[^\s)]|\\?["'\x60][^"'\x60\n]*(?:["'\x60]\s*\+|\$\{))|\bWorker\s*\)?\s*\(/;
// RULE.exec(line), /x/.exec(line): a pattern looks, it starts nothing
const PROCESS = /(?<!(?:\/[a-z]*|\b(?:re|rx|regexp?|[A-Z][A-Z0-9_]*))\.)\b(fork|spawn|exec|execFile)(?:Sync)?\s*\(\s*(?:\\?(["'\x60])((?:(?!\2)[^\n])*))?/g;
const STARTER = /\b(?:node|npx|npm|pnpm|yarn|bun|deno|sh|bash|zsh|cmd|pwsh|powershell)\b/i, GIVES = /["'\x60](?:node|npx|npm|pnpm|yarn|bun|deno)(?:\.exe)?\\?["'\x60]/i;
const runsCheck = (code) => starts(code) || (!/child_process/.test(code) && !FILES.test(code));
/** Code that can start a file: it loads one by a path it works out, or starts a program that is node or may be. */
function starts(code) {
  if (LOADS.test(code) || WORKED.test(code)) return true;
  if (!/child_process/.test(code)) return false;
  // a program that is not said in quotes may be node, and one that is may be given node (env, timeout)
  const programs = [...code.matchAll(PROCESS)].map(([, how, , program]) => (how === "fork" ? "node" : program || "node"));
  return !programs.length || programs.some((p) => STARTER.test(p)) || GIVES.test(code);
}
const EVAL = new RegExp(String.raw`${NODE}${GAP}(?:${WORD}+${GAP})*?(?:-(?:e|p|pe)|--eval|--print)(?:=|${GAP})(?:"(?:[^"\\\x60]|[\\\x60][\s\S])*"|'(?:[^']|'')*')[^\n;|&]*`, "gi");
const INPUT = /\bnode(?:\.exe)?\b[^\n;|&]*<<-?[ \t]*(["']?)(\w+)\1[^\n]*\n[\s\S]*?\n[ \t]*\2(?=\s|$)/gi;
const PIPED = /\|\s*node(?:\.exe)?(?:[ \t]+-(?!(?:e|p|pe|-eval|-print)\b)\S*)*[ \t]*(?=$|[\r\n;&|)])/i;
const codesIn = (text) => [...text.matchAll(EVAL), ...text.matchAll(INPUT)];
/** The runs hidden in code handed to node: the kind of check, and the text its options stand in. */
function loaded(text) {
  const codes = codesIn(text).map(([code]) => [NAMED.exec(code) || GIVEN.exec(code), code]);
  if (PIPED.test(text)) codes.push([NAMED.exec(text), text]);
  return codes.filter(([m, code]) => m && runsCheck(code)).map(([m, code]) => [m[1].toLowerCase(), code]);
}

// ── text a command stores or sends ──
// the commands that do nothing with a text but print, store, send or search it, and the files they may write it to: a document, never a script
const STORES = /^\s*(?:cat|tee|echo|printf|write-output|write-host|git|zemory|grep|rg|select-string|head|tail|wc|sort|out-null|out-file|set-content|add-content)(?:\.exe)?(?=\s|$)/i;
const DOCUMENT = /(?:\.(?:md|txt|csv|html?|log)|^\/dev\/(?:null|stdout|stderr)|^\$null)$/i;
// what may run a text it can reach
const SHELL = /\b(?:bash|sh|zsh|cmd|pwsh|powershell|iex|invoke-expression|scriptblock|source|eval|ssh|xargs|python[\d.]*|py|perl|ruby|php)\b/i;
// some of the first run a command they are handed, or keep it for later: git rebase --exec / -x, submodule foreach, bisect run, difftool --extcmd,
// filter-branch, an alias or a setting (config, -c) · rg --pre · printf -v
const HANDED = /\s(?:--exec|-x|--extcmd|--pre)(?=[\s="']|$)|\s(?:foreach|filter-branch|config)\b|\sbisect\s+run\b|^\s*printf\s+-v\b/i;
const SETTING = /\s-c\s+(?:"[^"]*_check\.mjs|'[^']*_check\.mjs|[^\s"']*(?:"[^"]*|'[^']*)?_check\.mjs)/i;

// A command is read in one pass, the way its shell reads it: what begins first wins, so a quote mark in a comment or a heredoc pairs with none, and
// "<<EOF" in quotes begins no heredoc. held: a heredoc that is an argument, "$(cat <<'EOF' … )" · quoted words ($'…' and here-strings too) · an
// escaped sign; lead: what stands before a comment; open, rest, body: a heredoc. \ escapes in Bash, the backquote in PowerShell
const HERE = (n) => String.raw`<<-?[ \t]*(?<quote${n}>["']?)(?<tag${n}>\w+)\k<quote${n}>`;
const READ = Object.fromEntries([["Bash", "\\\\", String.raw`\$'(?:[^'\\]|\\[\s\S])*'`], ["PowerShell", "\\x60", String.raw`@'\r?\n[\s\S]*?\n'@|@"\r?\n[\s\S]*?\n"@`]].map(([tool, esc, own]) => [tool, {
  PARTS: new RegExp(String.raw`(?<held>"\$\([ \t]*cat[ \t]*${HERE(1)}[ \t]*\r?\n[\s\S]*?\n[ \t]*\k<tag1>\s*\)"|${own}|"(?:[^"${esc}]|${esc}[\s\S])*"|'[^']*'|${esc}[\s\S])` +
    String.raw`|(?<lead>^|[\s;&|(])#[^\n]*|(?<open>${HERE(2)})(?<rest>[^\n]*)(?<body>\n[\s\S]*?\n[ \t]*\k<tag2>(?=\s|$))`, "g"),
  JOINED: new RegExp(esc + String.raw`\r?\n`, "g"), ESCAPED: new RegExp(esc + String.raw`[\s\S]`, "g"),
  LIVE: tool === "Bash" ? /\$\(|\x60/ : /\$\(/,   // what runs the words that stand in it, also inside "…"
}]));
// in the text that is judged, \u0001 n \u0002 stands for the n-th held part or the opening of a heredoc, \u0003 n \u0002 for the lines of one
const HOLD = /[\u0001\u0003](\d+)\u0002/g, INTO = />{1,2}\s*((?:\u0001\d+\u0002|[^\s;|&<>()\u0001\u0003])+)/g, WRITER = /^\s*(?:tee|out-file|set-content|add-content)\b/i;
const LINES = /([\n;]+|&&|\|\||(?<![<>])&(?!>))/, CLOSES = /^\s*(?:[)}]|(?:done|fi|esac)\b)/;   // where one pipeline ends and the next begins; the end of a group

/** The command without the text it only stores or sends. All of it stays, and is judged as a command, when anything in it could run that text. */
function commandsOnly(cmd, tool) {
  const { PARTS, JOINED, ESCAPED, LIVE } = READ[tool], parts = [], gone = new Set();
  const hold = (text, body) => `${body === null ? "\u0003" : "\u0001"}${parts.push({ text, body }) - 1}\u0002`;
  const mark = (s) => s.replace(PARTS, (...m) => {
    const { held, lead, open, rest, body } = m.at(-1);
    if (held !== undefined) return hold(held);
    if (open === undefined) return lead;   // a comment
    const lines = hold(body, null);
    return hold(open, parts.length - 1) + mark(rest) + lines;
  });
  const back = (s) => s.replace(HOLD, (_, i) => (gone.has(Number(i)) ? "" : parts[i].text)), partsOf = (c) => [...c.matchAll(HOLD)].map((m) => parts[m[1]]);
  // whether the shell runs something inside a part: never in '…', after an escape, or in a heredoc whose mark is quoted
  const live = ({ text, body }) => (body ? !/["']/.test(text) && LIVE.test(parts[body].text) : /^@?"/.test(text) && !/^"\$\(\s*cat\s*<<-?\s*["']/.test(text) && LIVE.test(text.replace(ESCAPED, "")));
  const option = (_, i) => (/^["']-/.test(parts[i].text) ? parts[i].text.slice(1).split(/[=\s"']/)[0] : "");
  const runsIt = (c) => LIVE.test(c) || partsOf(c).some(live) || (/^\s*(?:git|rg|printf)\b/i.test(c) && (HANDED.test(c.replace(HOLD, option)) || SETTING.test(back(c))));
  const stores = (c) => STORES.test(c) || (tool === "PowerShell" && /^\s*\u0001\d+\u0002\s*$/.test(c));   // a string alone is printed
  // the files a command writes: after > and >>, every one of tee, the first of the three of PowerShell
  const writes = (c) => {
    const own = c.replace(HOLD, (all, i) => (parts[i].body === undefined ? all : "")), names = WRITER.test(own) ? own.replace(INTO, " ").split(/\s+/).filter((w) => w && !/^-/.test(w)).slice(1) : [];
    return [...[...own.matchAll(INTO)].map((m) => m[1]), ...names.slice(0, /^\s*tee/i.test(own) ? names.length : 1)].map((f) => back(f).replace(/["']/g, ""));
  };

  const marked = mark(cmd), others = [], files = [];
  let runs = /[<>]\(/.test(marked);
  const text = marked.split(LINES).map((pipeline, n) => {
    if (n % 2) return pipeline;   // what stands between two pipelines
    const commands = pipeline.split("|"), group = CLOSES.test(pipeline);
    if (group && !commands.slice(1).every(stores)) runs = true;   // what the group printed goes on
    if (!commands.every(stores)) others.push(pipeline.replace(INTO, " "));
    return commands.map((c, k) => {
      if (stores(c) || group || /^\s*exec\s/.test(c)) files.push(...writes(c));
      if (!commands.slice(k).every(stores) || runsIt(c)) return c;
      partsOf(c).forEach(({ body }) => gone.add(body));
      return "";
    }).join("|");
  }).join("");
  const rest = others.join("\n").replace(HOLD, (_, i) => parts[i].text);
  // a file that is no document, or a document that is named again by a command doing more than storing
  runs ||= SHELL.test(rest) || files.some((f) => !DOCUMENT.test(f) || (/\./.test(f) && rest.includes(f.split(/[\\/]/).pop())));
  if (runs) gone.clear();
  return back(runs ? marked : text).replace(JOINED, " ");
}

// the run the requester asked for in full carries their words, for the person to read: # asked: "<their words>"
const ASKED = /#\s*asked:\s*["“][^"”\n]{6,}["”]/i;
const value = (args, name) => { const m = new RegExp("(?:^|\\s)--" + name + "(?:\\s+|=)([^\\s\"']+)", "i").exec(args); return m && !m[1].startsWith("--") ? m[1] : ""; };
const one = (v) => Boolean(v) && !v.includes(",");

/** What the run measures beyond the change, or "" when it is narrow enough. */
function tooWide(kind, args) {
  if (/\s--help\b/.test(args) || value(args, "changed-since")) return "";
  const lack = [];
  if (!value(args, "only") && !value(args, "page")) lack.push("names no page");
  if (!one(value(args, "screens")) && !one(value(args, "screen"))) lack.push("names no single screen");
  if (kind === "report" && !one(value(args, "themes"))) lack.push("names no single theme");
  return lack.join(", ");
}

/** Every run of a check the text holds: its kind, and the text its options stand in. `at` = the folders the command may stand in. */
function runsIn(text, at) {
  const runs = [];
  RUN.lastIndex = 0;
  for (let m; (m = RUN.exec(text)); ) {
    if (/(?:^|\s)--check\s+\S*$/.test(m[1])) continue;   // node --check reads the syntax only
    if (handedOver(text, m, at)) RUN.lastIndex = m.index + 4;   // the next node on the line may be the run
    else runs.push([m[2].toLowerCase(), " " + m[3]]);
  }
  return [...runs, ...loaded(text)];
}

function check(payload, root) {
  try {
    if (!["Bash", "PowerShell"].includes(payload.tool_name)) return null;
    const cmd = String((payload.tool_input || {}).command || "");
    if (!/_check\.mjs/i.test(cmd) || ASKED.test(cmd)) return null;
    for (const [kind, args] of runsIn(commandsOnly(cmd, payload.tool_name), [payload.cwd, root].filter(Boolean))) {
      const wide = tooWide(kind, args);
      if (!wide) continue;
      const right = kind === "report" ? "--only <page changed> --screens D1 --themes dark" : "--page <page changed> --screen D1";
      return "BLOCKED (guard layer 1): Rule_Gate_76_DeployChecksFrame - this run of " + kind + "_check.mjs " + wide + ". A check by hand " +
        "measures only the pages the change touched, at one screen and in one theme: `" + right + "`. The other screens are measured by the " +
        "deploy, after the install, on the pages the build touched. The requester asked for a wider run => end the command with " +
        "`# asked: \"<their words>\"`.";
    }
    return null;
  } catch { return null; }
}
module.exports = { check };
