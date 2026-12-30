// Rule_Gate_50_Git Do 6 - a build goes out under a number no older code has. The guard asked for a number at a push only, and the
// app repos send their builds straight to a server (29/12). Judged at every run of a deploy script, in this repo or another one:
// the code that ships changed after the number was last set => blocked. HEAD is what is judged, since a deploy sends the commit.
// A look, a dry run and a step back to an older build ship nothing new and pass; so does a repo that holds no number.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const SCRIPT = /(?:^|[\\/])(?!(?:test|check|pre|verify)[_-])(?:[\w.-]+[_-])?deploy[\w-]*\.(?:ps1|sh|mjs|cjs|js|py|cmd|bat)$/i;
const RUNNER = /(?:^|[\\/])(?:powershell|pwsh|bash|sh|node|python3?|py)(?:\.exe)?$/i;
const NOTHING_NEW = /^-{1,2}(?:check|dry(?:-?run)?|whatif|help|status|list|gate-?only|setup|rollback|revert)\b/i;

/** The commands a line runs, each as its words: split at && || ; | & and line ends outside quotes; a comment and a heredoc body are no command. */
function commands(cmd, shell) {
  const text = String(cmd || "").replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "").replace(/@(['"])\r?\n[\s\S]*?\r?\n\1@/g, "''");
  const out = [[]], esc = shell === "PowerShell" ? "`" : "\\";
  let word = null, q = "";
  const end = () => { if (word !== null) out[out.length - 1].push(word); word = null; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q === '"' && c === esc && text[i + 1] === '"') word += text[++i];
    else if (q) { if (c === q) q = ""; else word += c; }
    else if (c === '"' || c === "'") { q = c; word = word || ""; }
    else if (c === "#" && word === null) { i = text.indexOf("\n", i) - 1; if (i < 0) break; }
    else if (/[;&|\n]/.test(c)) { end(); out.push([]); }
    else if (/\s/.test(c)) end();
    else word = (word || "") + c;
  }
  end();
  return out.filter((w) => w.length);
}

/** The first deploy a command runs: its script, what it is given, and the folder it runs in (`dir`: where the command starts). */
function deployOf(cmd, shell, dir = ".", vars = {}) {
  const val = (w) => w.replace(/\$(?:env:)?\{?(\w+)\}?/gi, (all, n) => vars[n] ?? process.env[n] ?? all).replace(/^\$\(cygpath\s+-\w+\s+(.*)\)$/, "$1");
  for (let w of commands(cmd, shell)) {
    if (/^\$\w+$/.test(w[0]) && w[1] === "=") { vars[w[0].slice(1)] = val(w.slice(2).join(" ")); continue; }
    // what stands before a run (a variable set for it, a timeout, exec) and a wrapper around it (the heartbeat: node <wrapper>
    // --every … -- <the run>, the run at times as one quoted word) change nothing: it is still that run
    let line = "";
    for (let i; w.length && !line; ) {
      if (/^\w+=/.test(w[0])) { i = w[0].indexOf("="); vars[w[0].slice(0, i)] = val(w[0].slice(i + 1)); w = w.slice(1); }
      else if (/^(?:export|exec|env|nohup|time|sudo|\.)$/.test(w[0])) w = w.slice(1);
      else if (w[0] === "timeout") { w = w.slice(1); while (/^[-\d]/.test(w[0] || "")) w = w.slice(1); }
      else if ((i = w.indexOf("--")) > 0 && RUNNER.test(w[0]) && !/^-/.test(w[i + 1] || "-")) { w = w.slice(i + 1); if (/\s/.test(w[0])) line = w.join(" "); }
      else break;
    }
    if (line) { const d = deployOf(line, shell, dir, vars); if (d) return d; }
    if (line || !w.length) continue;
    if (/^(?:cd|pushd|sl|set-location|push-location)$/i.test(w[0])) { dir = path.resolve(dir, win(val(w.slice(1).filter((x) => !/^[-/]\w*$/.test(x)).pop() || "."))); continue; }
    const quoted = RUNNER.test(w[0]) ? w.findIndex((x) => /^-{1,2}(?:l?c|cmd|command|run|exec)$/i.test(x)) : -1; // the option that hands over a command line
    if (quoted > 0) { const d = deployOf(w.slice(quoted + 1).join(" "), shell, dir, vars); if (d) return { ...d, args: [...d.args, ...w.map(val)] }; continue; }
    const npm = /^(?:npm|pnpm|yarn)(?:\.cmd)?$/i.test(w[0]) && /^deploy/i.test(w[/^run/.test(w[1] || "") ? 2 : 1] || "");
    const at = RUNNER.test(w[0]) ? w.findIndex((x, i) => i > 0 && !/^-/.test(x) && /[\\/.]/.test(x)) : 0;
    if (at < 0 || w.some((x) => NOTHING_NEW.test(x))) continue;
    const script = npm ? "" : path.resolve(dir, win(val(w[at]))), args = w.slice(at + 1).map(val), seg = w.join(" ").slice(0, 110);
    if (npm || SCRIPT.test(script)) return { script, args, dir, seg };
    // a scratch script around the deploy (wait for free RAM, then deploy): what it runs is run here
    if (/\.(?:ps1|sh|cmd|bat)$/i.test(script) && !vars.inside && fs.existsSync(script) && !top(path.dirname(script))) {
      const d = deployOf(readOr(script), /\.sh$/i.test(script) ? "Bash" : "PowerShell", dir, { inside: "1" });
      if (d) return { ...d, args: [...d.args, ...args], seg };
    }
  }
  return null;
}

// The host waits 60 s for a hook, and a judgement asks git about eight times: they share 45 s from the start. With 8 s each, one slow answer of a busy
// machine let a deploy go by unjudged. A process that lives on (deploy.mjs) keeps the 8 s.
const END = Date.now() + 45000;
const git = (dir, ...a) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"], timeout: Math.max(8000, END - Date.now()), maxBuffer: 3e7 }).trim();
const win = (p) => p.replace(/^\/([a-z])(?=\/|$)/i, "$1:"); // Git Bash writes D:/x as /d/x
const top = (dir) => { try { return git(dir, "rev-parse", "--show-toplevel"); } catch { return ""; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const readOr = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };

/** The repo a deploy sends out: the folder it is given (a tool that deploys other repos), else the repo its script lies in, else
 *  the repo a script outside every repo names (a scratch file). */
function repoOf(d) {
  for (const a of d.args) if (/[\\/]/.test(a) && isDir(path.resolve(d.dir, win(a)))) { const r = top(path.resolve(d.dir, win(a))); if (r) return r; }
  const own = d.script && fs.existsSync(d.script) ? top(path.dirname(d.script)) : "";
  if (own) return own;
  for (const m of [...readOr(d.script).matchAll(/(?:[A-Za-z]:|\/[a-z])[\\/][\w.\\/ -]*\w/g)].slice(0, 20)) {
    const p = win(m[0]), r = fs.existsSync(p) ? top(isDir(p) ? p : path.dirname(p)) : "";
    if (r) return r;
  }
  return top(d.dir);
}

const first = (re) => (t) => (re.exec(t) || [])[1] || "";
// a kind of file: the number in its text, and what finds the commit that set it - in JSON the number as it is written, for the whole file may stand on one line
const json = [(t) => { try { return String(JSON.parse(t).version || ""); } catch { return ""; } },
  (t, n) => "-S" + ([...t.matchAll(/"version"\s*:\s*"([^"]*)"/g)].find((m) => m[1] === n) || [n])[0]];
const toml = [first(/^version\s*=\s*["']([^"']+)["']/m), () => "-G^version *= *"], gradle = [first(/versionName\s*=?\s*["']([^"']+)["']/), () => "-GversionName"];
const python = [first(/^__version__\s*=\s*["']([^"']+)["']/m), () => "-G^__version__ *= *"];
const readerOf = (f) => (/\.json$/.test(f) ? json : /\.toml$/.test(f) ? toml : /\.py$/.test(f) ? python : gradle);
const numberAt = (root, ref, f) => { try { return readerOf(f)[0](git(root, "show", ref + ":" + f)); } catch { return ""; } }; // "" = the file is not there, or holds none
const HOMES = ["package.json", "pyproject.toml", "Cargo.toml", "app/build.gradle", "app/build.gradle.kts", "frontend/package.json", "backend/pyproject.toml", "backend/Cargo.toml", "backend/app/Cargo.toml", "rust/app/Cargo.toml"];
// words, tests, build scripts, real data and the agent's own folders are no part of what ships
const NOT_SHIPPED = /^(?:docs|docs_visual|docs_public|attic|exports|data|\.claude|\.github|(?:backend\/)?scripts)\/|(?:^|\/)(?:tests?|evals)\/|\.md$|^\.[^/]+$/i;

/** The files of `head` a number may stand in: HOMES, the Python packages and the one the repo names (`versionFile` in the committed docs/.harness.json).
 *  The named one counts beside the others and never takes their place: a name that leads nowhere would switch the check off. */
function homesOf(root, head) {
  const list = (...a) => { try { return git(root, ...a).split("\n"); } catch { return []; } }; // nothing found, or a path git refuses
  const inTree = (...paths) => list("ls-tree", "-r", "--name-only", head, "--", ...paths);
  let named = "";
  try { named = String(JSON.parse(git(root, "show", head + ":docs/.harness.json")).versionFile || ""); } catch { named = ""; } // the repo names none
  const py = list("grep", "-lE", "^__version__ *= *[\"'][0-9]", head, "--", "*__init__.py").map((l) => l.slice(head.length + 1));
  return [...new Set([...inTree(...HOMES), ...py].filter((f) => f && !NOT_SHIPPED.test(f)).concat(named ? inTree(named).filter((f) => f === named) : []))];
}

/** The number `head` goes by: its file, the commit that set it and what the working tree says; null = none. Of several, one that was raised goes before one
 *  that came with its file (a new package raises nothing), then the one set last. */
function lastNumber(root, head = "HEAD") {
  let last = null;
  for (const file of homesOf(root, head)) {
    const [number, setBy] = readerOf(file), text = git(root, "show", head + ":" + file), now = number(text);
    const [at, commit] = now ? git(root, "log", "-1", "--format=%ct %h", setBy(text, now), head, "--", file).split(" ") : [];
    const raised = Boolean(commit && numberAt(root, commit + "^", file));
    if (commit && (!last || raised > last.raised || (raised === last.raised && Number(at) > last.at))) last = { file, number: now, at: Number(at), commit, raised, tree: number(readOr(path.join(root, file))) };
  }
  return last;
}

/** null = the number of `head` names this code and no other · else that number and the files that ship changed since it was set. */
function staleNumber(root, head = "HEAD") {
  const last = lastNumber(root, head);
  const files = last ? git(root, "diff", "--name-only", last.commit, head, "--").split("\n").filter((f) => f && !NOT_SHIPPED.test(f)) : [];
  return files.length ? { ...last, files } : null;
}

/** A push (guard.cjs asks before it spends the one-use flag): null = it carries words only, or a number moved · else the number both
 *  sides hold: another machine compares numbers and never sees the new build. */
function pushedNumber(root) {
  try {
    const up = git(root, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}");
    // a file that is new to the upstream raises nothing: only a number both sides hold can have moved
    const both = homesOf(root, "HEAD").map((f) => [f, numberAt(root, "HEAD", f), numberAt(root, up, f)]).filter((x) => x[1] && x[2]);
    if (!both.length || both.some(([, mine, theirs]) => mine !== theirs)) return null;
    const files = git(root, "diff", "--name-only", up + "..HEAD").split("\n").filter((f) => f && !/^(?:docs\/|docs_visual\/|README|CHANGELOG|.*\.md$)/i.test(f));
    return files.length ? { version: both[0][1], file: both[0][0], upstream: up, files: files.length } : null;
  } catch {
    return null; // no upstream, or git does not answer
  }
}

/** What to do: a raise that lies uncommitted is committed, else the next number is picked. */
function right(old) {
  if (old.tree && old.tree !== old.number) return `the raise to ${old.tree} is not committed yet, and a deploy sends the commit: commit it with the code`;
  const [a, b, c] = old.number.split(".").map((n) => parseInt(n, 10) || 0);
  return `raise it - ${a}.${b + 1}.0 for a new or wider feature, ${a}.${b}.${(c || 0) + 1} for a fix or a change of the look - in the last commit of the batch`;
}

function check(payload, root) {
  try {
    const cmd = String((payload.tool_input || {}).command || "");
    if (!["Bash", "PowerShell"].includes(payload.tool_name) || !/deploy|\.(?:ps1|sh|cmd|bat)\b/i.test(cmd)) return null;
    const d = deployOf(cmd, payload.tool_name, payload.cwd || root), repo = d && repoOf(d), old = repo && staleNumber(repo);
    if (!old) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_50_Git - `" + d.seg + "` sends out new code under " + old.number + ", a number older code already has: " + old.files.length +
      " file(s) that ship changed since " + old.commit + " set it, such as " + old.files[0] + ". Right: in " + path.join(repo, old.file).replace(/\\/g, "/") + ", " + right(old) +
      "; then deploy, and name the number in the reply (skill app-release, Choosing the number). There is no flag for this block.\n\nThe rule: Rule_Gate_50_Git (Do 6).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, deployOf, repoOf, lastNumber, staleNumber, pushedNumber };
