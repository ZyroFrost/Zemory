// The proof half of the read-before-write latch (02-59, Rule_Gate_59 Do 7): before a call changes anything - a file of a repo, a place outside every repo, a
// program installed, updated or removed - the structure over that place is read whole since the last context compaction AND shown as understood. Reading alone
// proved nothing: an agent told which slot to open opened it and went on by its own habit. So the block names the place and where the answer stands, never the
// answer; the agent prints it as one line, "Structure: <place> -> <slot>", and the machine compares. Once for a slot until the next compaction. Measured on 283
// stretches between two compactions of five days: 1.8 slots and 5,000 tokens a stretch, the index among them. READ_FIRST_SOURCE joins this in last: fs, path, norm
// and the other halves are in scope. String.raw: DO NOT use backticks or dollar-brace inside the source below (a backtick in a pattern is \x60).
export const READ_FIRST_PROOF = String.raw`// ── the structure, shown as understood ──
const FRAME = "Struc_Disk_Data", SHOWS_SLOT = /\bStructure:[ \t]*([^\n]+?)[ \t]*(?:->|=>|\u2192|\u21d2)[ \t]*[\x60"'*\[(]*(?:[A-Za-z]:)?[\\/]?(?:[\w.-]+[\\/])*([A-Za-z]+_\w+)/g;

// What the agent said since then: each such line in a command it ran (or in what it says the command is for) and in its own text. The block asks for a command: of a
// text over some 170 bytes between two calls the host keeps only a summary of its own. What a tool gave back is never the agent's word.
let SAID_MEMO = { text: null, since: 0, lines: [] };
const linesIn = (s) => [...String(s || "").matchAll(SHOWS_SLOT)].map((m) => ({ place: m[1], slot: m[2] }));
const wordsOf = (c) => (!c ? "" : c.type === "text" ? c.text : c.type === "thinking" ? c.thinking : typeof (c.input || {}).command === "string" ? c.input.command + "\n" + (c.input.description || "") : "");
function saidLines(transcript, since) {
  const text = String(sessionText(transcript) || "");
  if (SAID_MEMO.text === text && SAID_MEMO.since === since) return SAID_MEMO.lines;
  const lines = [];
  for (let i = text.indexOf("Structure:"); i >= 0; i = text.indexOf("Structure:", i)) {
    const b = text.indexOf("\n", i), raw = text.slice(text.lastIndexOf("\n", i) + 1, b < 0 ? text.length : b);
    i = b < 0 ? text.length : b;
    if (!raw.includes("\"assistant\"")) continue;
    let j; try { j = JSON.parse(raw); } catch { continue; }
    if (j.type === "assistant" && !(since && atOf(j) < since)) for (const c of (j.message && Array.isArray(j.message.content) ? j.message.content : [])) lines.push(...linesIn(wordsOf(c)));
  }
  SAID_MEMO = { text, since, lines };
  return lines;
}
// The places a line names: a path in full, spaces and all, and each word that looks like one or is a place asked for.
function placesSaid(said, asked) {
  const left = said.replace(/[\x60*"'<>]/g, "").trim(), whole = (/(?:[A-Za-z]:[\\/]|\\\\|~[\\/]|%\w+%|\$env:)[^,;|]*/.exec(left) || [""])[0].replace(/\s*\([^)]*\)\s*$/, "").trim();
  return [...new Set([whole, left, ...left.split(/[\s,;()]+/).map((w) => w.replace(/[.:]+$/, ""))])].filter((w) => w && (/[\\/.]/.test(w) || asked.has(norm(w))));
}
const slotName = (file) => file.split("/").pop().replace(/\.md$/, "");
const sameSlot = (said, slot) => { const a = said.toLowerCase(), b = slot.toLowerCase(); return a === b || a === (/^.+?_\d+(?=_)/.exec(b) || [""])[0]; }; // "Backend_007" is Backend_007_Src
// What the lines show: the slots named right for a place of theirs, and for a place the slot that was named wrongly. The last line on a place counts: naming one
// slot after the other for it until one fits shows nothing.
function shown(ask, asked, slotsAt) {
  const last = new Map(), right = new Set(), other = new Map();
  for (const l of saidLines(ask.transcript, ask.since).concat(linesIn(ask.said))) for (const p of placesSaid(l.place, asked)) last.set(norm(p), { slot: l.slot, at: slotsAt(p) });
  for (const [p, { slot, at }] of last) { const hit = at.find((s) => sameSlot(slot, s)); if (hit) right.add(hit); else if (at.length) other.set(p, slot); }
  return { right, other };
}
// Places with the slots that hold each (two of one path are as good) => the files of the slots named right, and what is still to show.
function asksFor(held, ask, slotsAt, fileOf, extra) {
  const see = shown(ask, new Set(held.map((h) => norm(h.place))), slotsAt), due = [], open = [], had = new Set();
  for (const { place, slots } of held) {
    if (had.has(slots[0])) continue;
    had.add(slots[0]);
    const named = slots.find((s) => see.right.has(s));
    if (!named) open.push({ place, other: see.other.get(norm(place)) || "" });
    else if (named !== FRAME) due.push({ copies: [fileOf(named)], skill: null, why: " - the slot you named for " + place });
  }
  return open.length ? due.concat({ ...extra, prove: open }) : due;
}
// The lines of the block for what is still to show, each ready to be printed but for the blanks. With one pattern for all of them a run of 01/01 found the slot and
// the folder of a program, and wrote the line wrong twice.
function proveText(x) {
  const how = x.machine ? "find in the disk standard (" + FRAME + ": its tree, its chain of questions) the slot that takes each place below and read that slot's file whole (in " + x.machine + ", a folder for each slot). A place outside the tree, on the system drive or another one, is held by " + FRAME + " itself"
    : "find in " + x.index + " the slot with the longest path over each place below and read that slot's file whole";
  const line = (p) => "\n      " + (p.say || "echo \"Structure: " + p.place + " -> <slot>\"" + (p.other ? "  (you named " + p.other + ": not the slot that holds it)" : "") + (p.note ? "  (" + p.note + ")" : ""));
  return "  - THE STRUCTURE IS NOT SHOWN AS UNDERSTOOD: " + how + ". Then print each line below as it stands, its blanks filled with what you found, in front of this command or in a call before it:" +
    x.prove.slice(0, 8).map(line).join("") + (x.prove.length > 8 ? "\n      (+" + (x.prove.length - 8) + " more)" : "");
}

// ── the machine: places outside every repo, and programs ──
// What installs, updates or removes a program: the tool, and the word of its call that does it.
const INSTALLERS = [
  [/^(?:winget|choco|cinst|scoop)$/, /^(?:install|upgrade|update|uninstall|remove|import)$/], [/^(?:pip[\d.]*|pipx|gem|cargo)$/, /^(?:install|uninstall|upgrade)$/], [/^rustup$/, /^(?:add|install|update|uninstall)$/],
  [/^claude$/, /^(?:install|update)$/], [/^(?:msiexec|wsl)$/, /^(?:\/{1,2}(?:i|x|package|uninstall)|--(?:install|import|unregister))$/i], [/^(?:npm|pnpm|yarn|bun)$/, /^(?:i|install|add|un\w*|rm|remove|up\w*)$/, /^(?:-g|--global|global)$/],
  [/^uv$/, /^(?:install|upgrade|uninstall)$/, /^(?:tool|python|--system)$/], [/^(?:install|uninstall|update)-(?:module|package|psresource|windowsfeature)$|^(?:enable|disable)-windowsoptionalfeature$|^add-(?:appxpackage|windowscapability)$/, null],
];
const SETUP_FILE = /(?:setup|install(?:er)?)[^\\/]*\.(?:exe|msi)$|\.msi$/i, FROM_WEB = /(?:^|[\s;(])(?:irm|iwr|curl|wget|invoke-restmethod|invoke-webrequest)\b[^|\n]*\|\s*(?:iex|invoke-expression|(?:sudo\s+)?(?:ba|z)?sh)\b/i;
const PLACE_SAID = /^(?:-l|-t|--location|--target|--prefix|--root|--install-dir)$/i, PLACE_SET = /^(?:[A-Z_]*(?:DIR|FOLDER|LOCATION|ROOT|PATH)|--location|--target|--prefix|--root|\/D|\/DIR)=(.+)$/i;
const HAS_VALUE = /^--?(?:source|scope|version|requiredversion|arch\w*|repository|registry|override|custom|locale|channel|python|index|(?:extra-)?index-url|features|installer-type|s|v|a)$/i; // what follows is no name
const DULL = new Set(["setup", "install", "installer", "update", "latest", "stable", "windows", "win32", "win64", "x86", "x64", "amd64", "arm64", "exe", "msi", "user", "the", "com", "org", "txt", "requirements"]);
const ownWords = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !/^\d+$/.test(w) && !DULL.has(w));
const akin = (a, b) => a === b || (a.length > 2 && b.length > 2 && (a.includes(b) || b.includes(a))); // "node" and "nodejs"; "jq" is only "jq"
// Every program a command installs, updates or removes: what it is called, where the command puts it, and whether it is new. What goes into the environment of
// a repo (.venv, node_modules) is a place of that repo (read-first-folder-src.ts), no program of the machine.
const IN_VENV = /(?:^|[\s"'\\/])\.?venv[\\/]/;
function installsIn(cmd) {
  const { bare, runs } = bodiesOf(cmd), out = [], web = FROM_WEB.exec(bare.replace(/"[^"]*"|'[^']*'/g, (q) => q.replace(/[|;]/g, " ")));
  if (web) out.push({ tool: "an install script from the web", name: (/[\w.-]+\/[\w.-]+(?=["'\s]*\|)/.exec(web[0]) || [""])[0], at: "" });
  const read = (text, depth) => {
    const vars = new Map();
    for (const line of depth > 3 ? [] : segments(opened(text))) {
      within(line).forEach((c) => read(c, depth + 1));
      const set = /^\$([A-Za-z_]\w*)\s*=\s*(\S.*)$/s.exec(line);
      let w = tokens((set ? set[2] : line).replace(/^[\s({]+/, "")).map((x) => filled(x, vars));
      if (set && w.length < 2) { vars.set(set[1], w[0] || ""); continue; }
      unwrap(w);
      if (!w.length) continue;
      if (/^(?:start-process|saps|start)$/i.test(w[0])) w = w.slice(1).filter((x) => !/^-(?!-)[a-z]{3,}$/i.test(x)).flatMap((x) => tokens(x.replace(/^@?\(|\)$/g, "").replace(/['"],\s*['"]|,(?=\S)/g, " ")));
      const name = nameOf(w[0]).replace(/\.(?:cmd|bat|ps1)$/, ""), rest = w.slice(1);
      if (!LOOK.has(name)) read(textRun(line), depth + 1);
      const pip = /^(?:python[\d.]*|py)$/.test(name) && rest[0] === "-m" && rest[1] === "pip", tool = pip ? "pip" : name, args = pip ? rest.slice(2) : rest;
      if (tool === "pip" && IN_VENV.test(text)) continue;
      const known = INSTALLERS.find(([who]) => who.test(tool)), verb = known && known[1] ? args.findIndex((x) => known[1].test(x)) : -1;
      if (SETUP_FILE.test(w[0] || "") ? args.some((x) => /^(?:--?|\/)(?:help|version|\?)$/i.test(x)) : !known || (known[1] && (verb < 0 || args.slice(0, verb).some((x) => !/^-/.test(x) && !/^(?:tool|python|toolchain|target|component|global|self)$/.test(x)))) || (known[2] && !args.some((x) => known[2].test(x))) || args.some((x) => /^(?:--dry-run|--help|-h|-WhatIf|--download-only)$/i.test(x))) continue;
      const put = args.map((x, i) => (PLACE_SAID.test(x) ? args[i + 1] : (PLACE_SET.exec(x) || [])[1])).find(Boolean) || "", given = args.slice(verb + 1).filter((x, i, all) => x !== put && !/^(?:--?|\/)\w|^[A-Z_]+=/.test(x) && !HAS_VALUE.test(all[i - 1] || ""));
      out.push({ tool, name: (SETUP_FILE.test(w[0]) ? [w[0]] : given).map((x) => x.split(/[\\/]/).pop()).filter((x) => ownWords(x).length).slice(0, 3).join(" ") || (name === "claude" ? name : ""), at: put.replace(/^["']|["']$/g, ""), fresh: verb >= 0 && /^(?:\/{1,2}(?:i|package)|i|install|add|import|--install|--import)$/i.test(args[verb]) });
    }
  };
  for (const text of [bare, ...runs.filter((r) => r.shell).map((r) => r.body)]) read(text, 0);
  return out;
}
// A path as the machine reads it: "~", "%APPDATA%" and "$env:X" filled in.
const onDisk = (p) => path.resolve(drive(filled(String(p).replace(/^["']|["']$/g, ""), new Map())));
// The places of the system drive the frame itself gives to programs: what it names in backticks under "The system drive", and the system.
function forcedPlaces(frame) {
  const part = String(plainText(frame) || "").split(/^## /m).find((s) => /^The system drive/.test(s)) || "", home = require("node:os").homedir();
  return [process.env.SystemRoot || "C:/Windows"].concat((part.match(/\x60[^\x60\n]+\x60/g) || []).map((x) => x.slice(1, -1)).filter((x) => /^(?:[A-Za-z]:\\\w|%\w+%\\|\.\w)/.test(x)).map((x) => (x[0] === "." ? home + "/" + x : x))).map((x) => norm(onDisk(x)));
}
// What is due for the places a call touches outside every repo and for the programs it installs. The standard lies on HS; where this machine keeps HS and where
// its tree begins stand in its own config.json (layout-door-src.ts). Without one of them this half asks nothing (HP article 9).
function machineDue(root, policy, payload, files, cmd, ask) {
  const door = payload.door || require(path.join(__dirname, "layout-door.cjs")), away = new Set();
  const named = payload.works ? [...files, ...(payload.away || [])].map((f) => path.resolve(root, drive(String(f).replace(/^["']|["']$/g, "")))).concat(cmd ? placesElsewhere(root, cmd, payload.cwd) : []) : [];
  for (const f of named) {
    const rel = path.relative(root, f);
    if ((rel.startsWith("..") || path.isAbsolute(rel)) && !/^[a-z]:[\\/]dev[\\/]/i.test(f) && !hostOf(f, root) && !(payload.beside && payload.beside(f))) away.add(f.replace(/\\/g, "/"));
  }
  const programs = cmd ? installsIn(cmd) : [], hs = (away.size || programs.length) && (payload.hs || door.hsDir());
  const frame = hs ? path.join(hs, "02_STRUCTURE", FRAME, FRAME + ".md").replace(/\\/g, "/") : "";
  if (!frame || !fs.existsSync(frame) || !door.slotsOver(hs, policy)) return [];
  const shelf = hs.replace(/\\/g, "/") + "/02_STRUCTURE/_Slot", fileOf = (s) => shelf + "/" + s + "/" + s + ".md";
  const slotsAt = (p) => { if (!/^(?:[A-Za-z]:|[\\/~%$])/.test(p)) return []; const s = door.slotsOver(onDisk(p), policy).filter((x) => fs.existsSync(fileOf(x))); return s.length ? s : [FRAME]; };
  const due = [{ copies: [frame], skill: null, why: " - the structure of this machine outside its repos: " + [...away, ...programs.map((x) => x.name || x.tool)].slice(0, 3).join(", ") }];
  due.push(...asksFor([...away].map((place) => ({ place, slots: slotsAt(place) })), ask, slotsAt, fileOf, { machine: shelf }));
  const forced = programs.length ? forcedPlaces(frame) : [], lines = programs.length ? saidLines(ask.transcript, ask.since).concat(linesIn(ask.said)) : [], open = [];
  // the home a line gives a program: a slot of Software over it, or the frame when the frame itself names that place of the system drive
  const homesAt = (p) => { const s = slotsAt(p), at = norm(onDisk(p)); return s[0] === FRAME ? (forced.some((f) => at === f || at.startsWith(f + "/")) ? s : []) : s.filter((x) => /^Software_/.test(x)); };
  for (const x of programs) {
    const mine = ownWords(x.name), tied = (l) => !mine.length || ownWords(l.place).some((w) => mine.some((m) => akin(w, m)));
    let home = "", named = "", other = "";
    for (const l of lines) if (tied(l)) { // the last line on a program counts too; one that names no folder means the one the command itself gives
      const said = placesSaid(l.place, new Set()), at = (said.some((p) => slotsAt(p).length) || !x.at ? said : [x.at]).filter((p) => slotsAt(p).length);
      const homes = at.flatMap((p) => homesAt(p).map((s) => [norm(onDisk(p)), s])), hit = homes.find((h) => sameSlot(l.slot, h[1]));
      if (hit || (at.length && mine.length)) { [home, named] = hit || ["", ""]; other = hit || !homes.length ? "" : l.slot; }
    }
    const name = x.name || x.tool, takes = !x.fresh ? "" : x.tool === "winget" ? "--location \"<that folder>\"" : x.tool === "msiexec" ? "INSTALLDIR=\"<that folder>\"" : "";
    if (!named) open.push({ place: name + " in <the folder it goes to>", other, note: "that folder lies in the tree's Software, never on the system drive but for what the standard names there" + (takes && !x.at ? "; the command itself puts it there: " + takes : "") });
    else if (takes && named !== FRAME && !(x.at && (norm(onDisk(x.at)) + "/").startsWith(home + "/")) && !(x.at && (home + "/").startsWith(norm(onDisk(x.at)) + "/"))) open.push({ say: name + ": the line stands, but the command itself does not put it there: give it " + takes });
    else if (named !== FRAME) due.push({ copies: [fileOf(named)], skill: null, why: " - the slot you named for " + name });
  }
  return open.length ? due.concat({ machine: shelf, prove: open }) : due;
}
// The latch of a session that has no guard of its own (docs/read-first-machine.ts): where a thing may not stand at all, the machine half, and the structure of
// every repo it writes into. home = the repo it was opened in, "" for none: then every place counts as outside.
function machineFirst(payload, home, policy) {
  const transcript = payload.transcript_path, ti = payload.tool_input || {}, file = ti.file_path || ti.notebook_path || "", cmd = typeof ti.command === "string" ? ti.command : "";
  if (!transcript || !fs.existsSync(transcript)) return null;
  const root = home || path.join(__dirname, "no-repo-here"), files = file ? [path.resolve(payload.cwd, file)] : [], places = cmd && payload.works ? placesElsewhere(root, cmd, payload.cwd) : payload.works ? files : [], to = byRepo(files, root);
  for (const p of places) {
    const host = hostOf(p, root), off = host || payload.beside(p) ? null : payload.door.check(p, policy);
    if (off) return off;
    if (!host || !cmd) continue;
    if (!to.hosts.has(host)) to.hosts.set(host, []);
    try { if (fs.statSync(p).isFile()) to.hosts.get(host).push(path.relative(host, p).replace(/\\/g, "/")); } catch { /* not there yet: read off the command */ }
  }
  const more = { works: Boolean(payload.works), transcript, since: lastCompactAt(transcript), said: cmd + "\n" + (ti.description || "") }, text = [ti.content, ti.new_string, ti.new_source, cmd].filter((x) => typeof x === "string" && x).join("\n");
  return lawsAlone(root, transcript, { ...more, laws: machineDue(root, policy, payload, files, cmd, more) }) || hostVerdict(root, transcript, to.hosts, text, cmd, payload.cwd, more);
}`;
