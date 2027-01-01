// The structure half of the read-before-write latch (02-59, Rule_Gate_59 Do 2 and 4): what a call does to the files and folders of a repo, and
// which slot of the structure holds each place. The door used to ask for the index once a session, and only on the word mkdir: a session read
// the index, was compacted twice, then wrote a wrong place into code by a shell line, and nothing asked. READ_FIRST_SOURCE joins this in after
// the host half: fs, path, norm, segments, inlineCode, scriptsRun, scriptsOf, plainText and TESTISH of the joined source are in scope.
// String.raw: DO NOT use backticks or dollar-brace inside the source below (a backtick in a pattern is \x60).
export const READ_FIRST_FOLDER = String.raw`// ── the structure door ──
// A place is a path of the repo, a file or a folder, that a call makes, moves, renames, copies to or deletes, or that new code names: relative
// to the repo, "" when the call does not say it ("$d", a path built in a loop) - the index alone is due then.
const CODE_FILE = /\.(?:[cm]?[jt]sx?|py|ps1|psm1|sh|cmd|bat|rs|go|java|kts?|cs|rb|php|swift|sql|s?css|less|html?|vue|svelte)$/i;
const isCode = (f) => CODE_FILE.test(f) && !TESTISH.test(f); // the text of a test names places of the repos it builds
const MAKES = /\bmkdirSync\s*\(|\bmkdir\s*\(|\bmakedirs\s*\(|\bcpSync\s*\(|\bcopytree\s*\(|\bworktree["'\s,]+add\b|-ItemType\s+["']?Directory\b|\bcreate_dir(?:_all)?\s*\(|\bCreateDirectory\s*\(|\bMkdirAll\s*\(/i;
const DROPS = /\b(?:rm|rmdir|unlink)(?:Sync)?\s*\(|\b(?:rmtree|removedirs)\s*\(|\bos\.remove\s*\(|\bRemove-Item\b/i;
const RENAMES = /\b(?:renameSync|rename|move|renames)\s*\(\s*(["'])([^"'\n]+)\1\s*,\s*(["'])([^"'\n]+)\3/g;
const ACTS_ON = /^(?:mkdir|md|touch|tee|install|ln|rm|rmdir|rd|del|unlink|shred|mv|cp|rsync|new-item|ni|remove-item|ri|move-item|mi|copy-item|cpi|rename-item|rni)$/;
const MADE_BY_TOOLS = new Set(["node_modules", "dist", ".git", "coverage", "generated", "__pycache__"]);
const CHECKOUT = "\u0001checkout"; // a "git worktree add", wherever it goes
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const drive = (p) => p.replace(/^\/([a-z])(?=\/|$)/i, "$1:/");

// A path of a command as the repo sees it: null = outside the repo (or no path of a disk: a URL, a registry hive), "" = it cannot be read off,
// "." = the root. Only its readable head counts: "data/runs/$id" lies in data/runs. A checkout of its own inside the repo (a git worktree) is
// judged by the path inside it.
function placeOf(root, base, raw, away) {
  if (/^[a-z][\w+.-]+:/i.test(raw)) return null;
  const parts = String(raw).replace(/\\/g, "/").split("/"), open = parts.findIndex((x) => /[$\x60*?%<>|]/.test(x)), head = (open < 0 ? parts : parts.slice(0, open)).join("/");
  const s = drive(head).replace(/^\/tmp(?=\/|$)/, require("node:os").tmpdir());
  if (open === 0 || (base === null && !path.isAbsolute(s))) return "";
  const abs = path.resolve(base || root, s || "/"), rel = path.relative(root, abs).replace(/\\/g, "/");
  if (rel.startsWith("..") || path.isAbsolute(rel)) { if (away) away.push(abs); return null; }
  if (!rel) return open < 0 ? { in: "", rel: ".", open: false } : "";
  const at = rel.split("/");
  for (let i = at.length - 1; i > 0; i--) if (fs.existsSync(path.join(root, at.slice(0, i).join("/"), "docs", ".harness.json"))) return { in: at.slice(0, i).join("/"), rel: at.slice(i).join("/"), open: open >= 0 };
  return { in: "", rel, open: open >= 0 };
}
// The places a command makes, moves, renames, copies to or deletes. "away" takes the ones outside the repo.
function placesOfCommand(root, cmd, cwd, away, vars = new Map()) {
  const out = new Set(), also = (c) => { for (const p of placesOfCommand(root, c, base, away, vars)) out.add(p); };
  let base = cwd === null ? null : cwd || root; // null: a folder the call does not say
  const abs = (r) => (r && !r.open ? path.join(root, r.in, r.rel) : null), there = (r) => Boolean(abs(r)) && fs.existsSync(abs(r));
  const read = (p) => braces(filled(p, vars)).flatMap((x) => x.split(",")).filter(Boolean).map((x) => placeOf(root, base, x, away));
  const put = (r) => { if (r !== null) out.add(r === "" ? "" : r.rel); };
  // a path to make: one that stands already is not made. "quiet": a redirect to a name the command does not say is a log, mostly outside
  const add = (p, quiet) => { if (p) for (const r of read(p)) if (!there(r) && !(quiet && r === "")) put(r); };
  // a path to delete: one that is not there takes nothing away
  const drop = (p) => { for (const r of read(p)) if (!abs(r) || there(r)) put(r); };
  // laid into a folder that stands: under the name it comes with, any name when what comes is "." or "*"
  const lay = (from, to) => {
    const as = String(from).replace(/[\\/]+$/, "").split(/[\\/]/).pop();
    for (const r of read(to)) if (!/[\\/]$/.test(to) && !(abs(r) && isDir(abs(r)))) add(to); else if (/[*?.]$/.test(as)) put(r); else add(to.replace(/[\\/]+$/, "") + "/" + as);
  };
  for (const line of segments(opened(cmd))) {
    const raw = line.replace(/^(?:case\s[\s\S]*?\sin\s+)?\(?[^\s()]+\)\s+/, ""); // the label of a case: "a) mkdir x"
    within(raw).forEach(also);
    const set = /^(?:export\s+|local\s+|declare\s+|readonly\s+)?(?:([A-Za-z_]\w*)=(.*)|\$(?:(?:env|script|global|local):)?([A-Za-z_]\w*)\s*=\s*(\S.*))$/s.exec(raw), joins = Boolean(set) && /^\s*\(?\s*Join-Path\b/i.test(set[4] || "");
    if (set && (joins || tokens(set[2] || set[4] || "").length < 2)) { vars.set(set[1] || set[3], filled(tokens(set[2] || set[4] || "").join(joins ? " " : ""), vars)); continue; }
    const w = tokens((set && set[4] ? set[4] : raw).replace(/^[\s({]+/, ""));
    const fed = unwrap(w);
    if (!w.length) continue;
    const name = nameOf(w[0]), rest = w.slice(1);
    if (fed && ACTS_ON.test(name)) out.add("");
    if (!LOOK.has(name)) also(textRun(raw));
    const after = (re) => { const i = rest.findIndex((x) => re.test(x)); return i < 0 ? undefined : rest[i + 1]; };
    const plain = rest.filter((x, i) => !/^-/.test(x) && !/^\d?>|^<$/.test(x) && !/^(?:\d?>{1,2}|-m|--mode)$/.test(rest[i - 1] || "")).map((x) => x.replace(/,$/, ""));
    rest.forEach((x, i) => { const m = /^[\d*]?>{1,2}(.*)$/.exec(x), to = m && (m[1] || rest[i + 1]); if (to && !/^&|^(?:nul|\$null)$/i.test(to)) add(to, true); });
    if (/^(?:cd|pushd|set-location|sl|chdir)$/.test(name)) { const r = drive(filled(plain[0] || "", vars)); base = /[$\x60*?%]/.test(r) || (base === null && !path.isAbsolute(r)) ? null : path.resolve(base || root, r); }
    else if (/^(?:mkdir|md|mkdirp|touch|tee)$/.test(name) || (name === "install" && rest.some((x) => /^-\w*d/.test(x)))) plain.forEach((p) => add(p));
    else if (/^(?:new-item|ni)$/.test(name)) {
      const called = after(/^-name$/i), at = after(/^-(?:path|literalpath)$/i) || plain.find((x) => x !== called && !/^(?:directory|file|junction|symboliclink|hardlink)$/i.test(x));
      add(called ? (at || ".") + "/" + called : at);
    } else if (/^(?:set-content|add-content|out-file|tee-object)$/.test(name)) add(after(/^-(?:path|literalpath|filepath)$/i) || plain[0], true);
    else if (/^(?:curl|wget|invoke-webrequest|iwr|invoke-restmethod|irm)$/.test(name)) add(after(/^(?:-o|--output|--output-document|-outfile)$/i), true);
    else if (/^(?:rm|rmdir|rd|del|erase|unlink|shred|rimraf|remove-item|ri)$/.test(name)) { if (plain.length) plain.forEach(drop); else out.add(""); }
    else if (name === "find") { const does = nameOf(after(/^-(?:exec|ok)(?:dir)?$/)); if (rest.includes("-delete") || /^rm$|^unlink$/.test(does)) drop(plain[0] || "."); else if (ACTS_ON.test(does)) out.add(""); }
    else if (name === "mktemp" && plain.length) add((after(/^-p$/) ? after(/^-p$/) + "/" : "") + plain[plain.length - 1]);
    else if (name === "dd") add((rest.find((x) => /^of=/.test(x)) || "").slice(3), true);
    else if (/^(?:sed|gsed|perl)$/.test(name) && rest.some((x) => /^-\w*i|^--in-place/.test(x))) plain.slice(1).forEach((p) => add(p, true)); // in place: counts outside the repo, where nobody hands the files in
    else if (name === "mklink" || (name === "ln" && plain.length > 1)) add(name === "ln" ? plain[1] : plain.find((x) => !/^\/[djh]$/i.test(x)));
    else if (name === "git") ofGit(w);
    else if (/^(?:mv|move|move-item|mi|ren|rename|rename-item|rni)$/.test(name)) moved(plain, after(/^-(?:destination|newname)$/i), /^ren|^rni/.test(name));
    else if (/^(?:cp|copy|copy-item|cpi|robocopy|xcopy|rsync|install)$/.test(name)) {
      const to = after(/^-destination$/i) || (name === "robocopy" ? plain[1] : plain[plain.length - 1]), whole = /^(?:robocopy|xcopy)$/.test(name);
      if (plain.length > 1) for (const x of plain) if (x !== to) lay(whole || (name === "rsync" && /[\\/]$/.test(x)) ? "*" : x, to);
    } else if (/^(?:tar|bsdtar)$/.test(name)) {
      const how = rest.filter((x, i) => /^--?[a-zA-Z]+$/.test(x) || (!i && /^[a-zA-Z]+$/.test(x))).join(" ");
      if (/--extract|--get|(?:^|\s)-?[a-wyzA-Z]*x/.test(how)) lay("*", after(/^(?:-C|--directory)$/) || "."); else if (/--create|(?:^|\s)-?[a-zA-Z]*c/.test(how)) add(after(/^-?[a-zA-Z]*f$|^--file$/));
    } else if (name === "unzip" && !rest.some((x) => /^-[a-z]*[ltpv]/.test(x))) lay("*", after(/^-d$/) || ".");
    else if (name === "expand-archive") lay("*", after(/^-destinationpath$/i) || plain[1] || ".");
    else if (name === "zip" || name === "compress-archive") add(after(/^-destinationpath$/i) || plain[name === "zip" ? 0 : 1]);
    else if (name === "cargo" && /^(?:new|init)$/.test(plain[0] || "")) add(plain[1]);
    else if (/^(?:python3?|py|uv)$/.test(name) && (after(/^-m$/) === "venv" || (name === "uv" && plain[0] === "venv"))) add(plain[plain.length - 1] === "venv" ? ".venv" : plain[plain.length - 1]);
    // what a repo's own environment takes in: its packages lie in a folder of the repo
    else if (/^(?:npm|pnpm|yarn|bun)$/.test(name) && /^(?:i|install|ci|add|rm|remove|uninstall|up|update|upgrade)$/.test(plain[0] || "") && !rest.some((x) => /^(?:-g|--global|--prefix)$/.test(x))) put(placeOf(root, base, "node_modules", away));
    else if ((name === "uv" && (/^(?:add|sync|remove)$/.test(plain[0] || "") || (plain[0] === "pip" && !rest.includes("--system")))) || (/^(?:pip[\d.]*|python[\d.]*|py)$/.test(name) && IN_VENV.test(cmd) && rest.some((x) => /^(?:install|uninstall)$/.test(x)))) put(placeOf(root, base, ".venv", away));
    else if (/^\[[\w.]+\]::/.test(w[0])) for (const c of filled(raw, vars).matchAll(/\]::(\w+)\s*\(\s*["']?([^"',)]+)/g)) if (/^delete/i.test(c[1])) drop(c[2]); else if (/^(?:createdirectory|write|append)/i.test(c[1])) add(c[2]);
  }
  return [...out];

  function ofGit(w) {
    const was = base;
    let k = 1;
    for (; /^-/.test(w[k] || ""); k++) if (/^-[cC]$/.test(w[k])) { k++; if (w[k - 1] === "-C" && base !== null) base = path.resolve(base, drive(filled(w[k] || "", vars))); }
    const sub = w[k], two = sub === "worktree" || sub === "submodule" ? w[k + 1] : "", args = w.slice(k + (two ? 2 : 1)).filter((x, i, all) => !/^-/.test(x) && !/^(?:-[bBo]|--branch|--depth|--origin)$/.test(all[i - 1] || ""));
    const named = args[1] || String(args[0] || "").split("/").pop().replace(/\.git$/, "");
    if (two === "add" && sub === "worktree") { if (args.length) { add(args[0]); out.add(CHECKOUT); } }
    else if (sub === "clone" || two === "add") add(named);
    else if (sub === "init") add(args[0]);
    else if (sub === "mv") moved(args);
    else if (sub === "rm" || two === "remove") args.forEach(drop);
    else if (sub === "clean" && w.some((x) => /^-\w*f/.test(x))) { if (args.length) args.forEach(drop); else out.add(""); }
    base = was;
  }
  // Moved or renamed: where it goes; when that is outside the repo or takes the place of a file, what leaves.
  function moved(list, given, renames) {
    const to = given || list[list.length - 1], from = list.filter((x) => x !== to), n = out.size;
    if (!to || !from.length) return;
    if (renames) add(from[0].replace(/[^\\/]+[\\/]*$/, "") + to); else for (const x of from) lay(x, to);
    if (out.size === n) from.forEach(drop);
  }
}
// The places of the repo that code names, a file by its folder: join(root, ".claude", "worktrees") · "data/x/y.json".
function placesInCode(text, tops) {
  const s = String(text || ""), out = new Set();
  const keep = (parts) => {
    const clean = [];
    for (const p of parts.join("/").split(/[\\/]+/)) { if (!p || p === ".") continue; if (/[$\x60*?%{}<>|:\s]/.test(p) || p === "..") break; clean.push(p); }
    if (clean.length && /[^.]\.[A-Za-z0-9]{1,6}$/.test(clean[clean.length - 1])) clean.pop();
    if (clean.length > 1 && !MADE_BY_TOOLS.has(clean[0]) && tops.has(clean[0].toLowerCase())) out.add(clean.join("/"));
  };
  for (const j of s.matchAll(/\b(?:join|resolve|joinpath)\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)) {
    let run = [];
    for (const a of j[1].split(",").map((x) => x.trim())) { const q = /^(["'\x60])([^"'\x60]*)\1$/.exec(a); if (q) run.push(q[2]); else { if (run.length) keep(run); run = []; } }
    if (run.length) keep(run);
  }
  for (const q of s.matchAll(/(["'\x60])((?:\$\{[^}]*\}\/)?\.?[A-Za-z0-9_][^"'\x60\n]*\/[^"'\x60\n]*)\1/g)) keep([q[2].replace(/^\$\{[^}]*\}\//, "")]);
  return [...out];
}
// Code that RUNS now: the places its calls name, not every path it reads. A call that makes a folder by a variable makes the places of the code
// the disk does not have.
function actsInCode(root, code, tops) {
  const s = String(code), out = [], there = (p) => fs.existsSync(path.join(root, p));
  const calls = (re, py) => [...s.matchAll(new RegExp("(?:" + re.source + ")[^;\\n]{0,200}", "gi"))].map((m) => m[0]).concat([...s.matchAll(/\bPath\(([^()]*)\)[^;\n]{0,80}\.(mkdir|unlink|rmdir)\s*\(/g)].filter((m) => py.test(m[2])).map((m) => m[1]));
  for (const c of calls(MAKES, /mkdir/)) { const named = placesInCode(c, tops); out.push(...(named.length ? named : placesInCode(s, tops)).filter((p) => !there(p))); }
  for (const c of calls(DROPS, /unlink|rmdir/)) out.push(...placesInCode(c, tops).filter(there));
  for (const m of s.matchAll(RENAMES)) { const r = fs.existsSync(path.resolve(root, m[2])) ? placeOf(root, root, m[4]) : null; if (r && r.rel) out.push(r.rel); }
  return out;
}

// The slots of the index: [{ file, parts }], one for each path a row names.
function slotsOf(root, indexRel) {
  const out = [];
  let text = "";
  try { text = fs.readFileSync(path.join(root, indexRel), "utf8"); } catch { return out; }
  for (const l of text.split("\n")) {
    const r = /^\|\s*\[\x60(\w+)\x60\]\(([^)]+)\)\s*\|\s*([^|]*)\|/.exec(l);
    if (r) for (const p of r[3].matchAll(/\x60([^\x60]+)\x60/g)) out.push({ file: path.posix.join(path.posix.dirname(indexRel), r[2]), parts: p[1].replace(/[\\\/\s]+$/, "").split("/").filter(Boolean) });
  }
  return out;
}
// The slots that hold a place: those with the longest path over it, both when two share one; "<case>" stands for any one name, "*" for any part of a name;
// none => the slot of the root (".").
function slotsFor(slots, place) {
  const f = place.toLowerCase().split("/"), word = (p) => new RegExp("^" + p.toLowerCase().split("*").map((x) => x.replace(/[.+?^()|[\]\\{}]/g, "\\$&")).join(".*") + "$");
  const over = slots.filter((s) => s.parts.length <= f.length && s.parts.every((p, i) => /^<.*>$/.test(p) || p.toLowerCase() === f[i] || (p.includes("*") && word(p).test(f[i]))));
  const top = Math.max(0, ...over.map((s) => s.parts.length));
  return top ? over.filter((s) => s.parts.length === top) : slots.filter((s) => s.parts.join("/") === ".");
}
// The first folder of every path a repo has or its index names: what a path in code must begin with to be a place of the repo.
function topsOf(root, slots) {
  const t = new Set(slots.map((s) => s.parts[0].toLowerCase()));
  try { for (const e of fs.readdirSync(root, { withFileTypes: true })) if (e.isDirectory()) t.add(e.name.toLowerCase()); } catch { /* gone */ }
  return t;
}

// Every place this call touches, null when there is none. targets = the files it writes, text = what it writes into them, works = it changes something: a file
// that stands counts then too, but for a document that only gets new words (the ledger, a plan, a report's text), unless that document is a part of the harness.
const DOCUMENT = /\.(?:md|mdx|txt|rst)$/i, PART_OF_HARNESS = /(?:^|\/)(?:01_LAW|02_STRUCTURE|03_SKILLS)\/|(?:^|\/)(?:AGENTS|CLAUDE)\.md$/i;
function placesIn(root, targets, cmd, text, cwd, slots, away, works) {
  const out = [], tops = topsOf(root, slots || []), there = (p) => fs.existsSync(path.join(root, p)), changed = (t) => works && there(t) && (!DOCUMENT.test(t) || PART_OF_HARNESS.test(t));
  // a file that is not there yet is made; the files of a command were read off its code too, where any text with a slash looks like a path
  for (const t of targets.map((x) => x.replace(/\/+$/, ""))) if (t && (changed(t) || (!there(t) && (!cmd || (t.includes("/") && tops.has(t.split("/")[0].toLowerCase())))))) out.push(t);
  if (cmd) {
    const { bare, runs } = bodiesOf(cmd), inner = [];
    for (const c of inlineCode(bare)) { const m = /^(?:\S*[\\/])?(bash|sh|pwsh|powershell)(?:\.exe)?\b[\s\S]*?\s(?:-c|-Command)\s+(["']?)([\s\S]*)\2$/i.exec(c.trim()); if (m) inner.push(m[3]); }
    for (const c of [bare, ...inner, ...runs.filter((r) => r.shell).map((r) => r.body)]) out.push(...placesOfCommand(root, c, cwd, away));
    // a script outside the repo is read as it runs; one of the repo was asked for when it was written
    const scratch = scriptsRun(bare).map(drive).filter((s) => !norm(path.resolve(cwd || root, s)).startsWith(norm(root) + "/"));
    for (const code of [...inlineCode(bare), ...runs.map((r) => r.body), ...scratch.flatMap((s) => scriptsOf(cwd || root, s, 0))]) out.push(...actsInCode(root, code, tops));
  }
  const code = targets.filter(isCode);
  if (code.length) {
    const had = new Set(code.flatMap((t) => placesInCode(plainText(path.join(root, t)), tops))), acts = MAKES.test(text) || DROPS.test(text);
    // new code is asked for a place the repo does not have; code that makes or deletes, for every one that is no slot of its own
    const own = (p) => { const [s] = slotsFor(slots || [], p); return Boolean(s) && s.parts.length === p.split("/").length; };
    out.push(...placesInCode(text, tops).filter((p) => !had.has(p) && (!there(p) || (acts && !own(p)))));
  }
  // the path of a checkout that stands inside the repo counts from the checkout; the flags of the guard are no part of the structure
  const inside = (p) => { const r = p && p !== CHECKOUT ? placeOf(root, root, p) : null; return r && r.rel ? r.rel : p; };
  const places = [...new Set(out.map(inside))].filter((p) => !/(?:^|\/)\.harness-state(?:\/|$)/.test(p));
  return places.length ? places : null;
}
// Does a command that only looks make, move or delete something all the same, inside it: echo $(mkdir x)?
function makesInside(root, cmd, cwd) {
  try { return Boolean(placesIn(root, [], cmd, "", cwd, [])); } catch { return false; }
}
// The places a command touches outside this repo.
function placesElsewhere(root, cmd, cwd) {
  const away = [];
  try { placesIn(root, [], cmd, "", cwd, [], away); } catch { /* nothing read off it */ }
  return away;
}
// What the structure door asks for: the index, and the slot of every place it can read, which the agent finds and names itself (read-first-proof-src.ts). A
// repo whose index has a slot for checkouts is asked for that one at every "git worktree add", wherever the command puts it.
function structureDue(index, root, targets, cmd, text, cwd, ask) {
  const slots = slotsOf(root, index).filter((s) => fs.existsSync(path.join(root, s.file))), files = new Map(slots.map((s) => [slotName(s.file), s.file]));
  const home = slots.filter((x) => x.parts[x.parts.length - 1] === "worktrees"), names = (list) => [...new Set(list.map((s) => slotName(s.file)))];
  const places = (placesIn(root, targets, cmd, text, cwd, slots, null, ask.works) || []).filter((p) => p !== CHECKOUT || home.length);
  if (!places.length) return [];
  const said = places.filter((p) => p && p !== CHECKOUT);
  const held = said.map((place) => ({ place, slots: names(slotsFor(slots, place)) })).concat(places.includes(CHECKOUT) ? [{ place: "<the folder of this checkout>", slots: names(home) }] : []);
  const slotsAt = (p) => { const r = placeOf(root, root, p); return r ? names(slotsFor(slots, r.rel)) : []; };
  return [{ copies: [index], skill: null, why: " - this call makes, moves, changes, deletes or names: " + (said.slice(0, 3).join(", ") || "a path it does not say") }]
    .concat(asksFor(held.filter((h) => h.slots.length), ask, slotsAt, (s) => files.get(s), { index }));
}`;
