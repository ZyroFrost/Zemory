// Every name a call gives to something new, for the law hook that judges names (02-30_ascii-names). 24/12: a workflow named in
// Vietnamese left a script file of that name; measured then, 11 of 14 ways to name a file passed, because the hook read
// Write / Edit, mkdir, touch and New-Item only. Gathered here: the files a shell command writes (SHELL_WRITES, which must stand
// before this text), cp · mv · git mv · Rename-Item, a new git branch, and the literal paths a script inside the command writes.
// A name kept while a file moves is no new name, a part of a path that exists already is not made by the call, and a place that
// is neither the repo nor the temp folder is someone else's. A path holding an unknown variable is skipped.
export const COMMAND_NAMES = String.raw`
const os = require("node:os");
const slash = (p) => String(p).replace(/\\/g, "/").replace(/(.)\/+$/, "$1");
const baseName = (p) => slash(p).split("/").pop() || "";
// the long spelling of a path whose end may not exist yet: an 8.3 name and the full user name are one folder
function longOf(p) {
  let head = path.resolve(p);
  const tail = [];
  for (;;) {
    try { return slash(path.join(fs.realpathSync.native(head), ...tail)); } catch {}
    const up = path.dirname(head);
    if (up === head) return slash(p);
    tail.unshift(path.basename(head));
    head = up;
  }
}
// the parts of a path the call would make, in the repo or in the temp folder
function newParts(root, abs) {
  const full = longOf(abs);
  const home = [root, os.tmpdir(), process.env.TEMP].filter(Boolean).map(longOf)
    .find((h) => full.toLowerCase().startsWith(h.toLowerCase() + "/"));
  if (!home) return [];
  const out = [];
  let at = home;
  for (const p of full.slice(home.length + 1).split("/")) { at += "/" + p; if (!fs.existsSync(at)) out.push(p); }
  return out;
}
// a script's own writes: an optional backslash stands before a quote inside node -e "..."
const MAKES = [
  /\b(?:(?:write|append)File(?:Sync)?|mkdir(?:Sync)?|createWriteStream|makedirs)\(\s*\\?(['"\x60])((?:(?!\\?\1)[^\n])+)\\?\1/g,
  /\bopen\(\s*\\?(['"])((?:(?!\\?\1)[^\n])+)\\?\1\s*,\s*(?:mode\s*=\s*)?\\?['"][wax]/g,
  /\bPath\(\s*\\?(['"])((?:(?!\\?\1)[^\n])+)\\?\1\s*\)\.(?:write_text|write_bytes|mkdir|touch)\(/g,
];
const MOVES = /\b(?:renameSync|copyFileSync|cpSync|(?:fsp?|os)\.rename|fsp?\.copyFile|shutil\.(?:copy2?|copyfile|copytree|move))\(\s*\\?(['"\x60])((?:(?!\\?\1)[^\n])+)\\?\1\s*,\s*\\?(['"\x60])((?:(?!\\?\3)[^\n])+)\\?\3/g;
const LIST_BRANCH = /^(-[dDarluv]+|--(delete|all|remotes|list|contains|no-contains|merged|no-merged|points-at|set-upstream-to|unset-upstream|show-current|edit-description).*)$/;
// { abs, from } a path, from = the names it had before · { branch } a new git branch
function commandNames(command, cwd, tool) {
  const tmp = slash(os.tmpdir());
  // in PowerShell a backslash before a quote ends a folder ("$t\out\"), it escapes nothing
  const cmd = (tool === "PowerShell" ? command.replace(/\\"/g, '/"') : command)
    .replace(/\$\{?(?:env:)?(?:TEMP|TMP|TMPDIR)\b\}?/g, () => tmp).replace(/(^|[\s"'=(>])\/tmp(?=\/)/g, (m, a) => a + tmp);
  // read below with their old name (a copy) or their options (touch -d "3 days ago"); a downloaded file has its sender's name,
  // and an edit in place makes no file (its second -e script would be taken for one)
  const out = shellWrites(cmd, cwd, tool).filter((w) => !/^(copy|fetch|inplace)$/.test(w.mode) && !/^(touch|new-item|ni)$/.test(w.how)).map((w) => ({ abs: w.abs }));
  const vars = {};
  for (const m of cmd.matchAll(/(?:^|[\s;&|(])\$?([A-Za-z_]\w*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s;&|'"()]+))/g)) vars[m[1]] = m[2] ?? m[3] ?? m[4] ?? "";
  const val = (t) => shUnquote(t).replace(/\$\{?([A-Za-z_]\w*)\}?/g, (all, n) => (n in vars ? vars[n] : all));
  let base = cwd;
  const at = (dir, p) => path.resolve(dir, shNorm(p));
  const add = (dir, p, from) => { if (p && !p.includes("$")) out.push({ abs: at(dir, p), from }); };
  const after = (re, l) => { const k = l.findIndex((x) => re.test(x)); return k >= 0 ? l[k + 1] : undefined; };
  const noBodies = cmd.replace(/<<-?\s*(['"]?)([A-Za-z_][\w-]*)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\s|$)/g, "$3");
  for (const stages of shParse(noBodies)) for (const raw of stages) {
    const t = raw.map(val);
    while (t.length > 1 && /^(do|then|else|elif|if|while|!|\{|time|nohup|sudo|command|exec)$/.test(t[0])) t.shift();
    const w = baseName(t[0] || "").toLowerCase().replace(/\.exe$/, "");
    const valued = w === "touch" ? /^(\d?>>?|-d|-t|-r)$/ : /^(\d?>>?|-value|-encoding|-itemtype|-filter)$/i;
    const pos = t.slice(1).filter((x, k) => x && !/^--?[A-Za-z]/.test(x) && !/^\d?>/.test(x) && !valued.test(t[k]));
    if (/^(cd|pushd|chdir|set-location|sl)$/.test(w)) { if (pos[0]) base = at(base, pos[0]); }
    else if (/^(mkdir|md|touch)$/.test(w)) for (const p of pos) add(base, p);
    else if (/^(new-item|ni)$/.test(w)) {
      const dir = after(/^-path$/i, t), name = after(/^-name$/i, t);
      add(base, name ? path.join(dir || ".", name) : dir || pos[0]);
    } else if (/^(cp|copy|copy-item|cpi|mv|move|move-item|mi)$/.test(w) && pos.length > 1) {
      const to = after(/^-destination$/i, t) || pos[pos.length - 1];
      add(base, to, pos.filter((x) => x !== to).map(baseName));
    } else if (/^(rename-item|rni|ren|rename)$/.test(w) && pos[0] && !pos[0].includes("$")) {
      add(path.dirname(at(base, pos[0])), baseName(after(/^-newname$/i, t) || pos[1] || ""), [baseName(pos[0])]);
    } else if (w === "git") {
      let k = 1, dir = base;
      for (; /^-/.test(t[k] || ""); k += /^-[Cc]$/.test(t[k]) ? 2 : 1) if (t[k] === "-C") dir = at(base, t[k + 1] || "");
      const rest = t.slice(k + 1), made = after(/^(-b|-B|-c|-C|--create|--orphan)$/, rest);
      const plain = rest.filter((x) => !x.startsWith("-") && x !== made && !/^\d?>/.test(x));
      if (t[k] === "mv" && plain.length > 1) add(dir, plain[plain.length - 1], plain.slice(0, -1).map(baseName));
      else if (t[k] === "worktree" && plain[0] === "add") { add(dir, plain[1]); if (made) out.push({ branch: made }); }
      else if (/^(checkout|switch)$/.test(t[k])) { if (made) out.push({ branch: made }); }
      else if (t[k] === "branch" && !rest.some((x) => LIST_BRANCH.test(x))) {
        const moved = rest.some((x) => /^(-[mMcC]|--move|--copy)$/.test(x));
        out.push({ branch: (moved ? rest[rest.length - 1] : plain[0]) || "" });
      }
    }
  }
  if (/\b(?:node|deno|bun|tsx|python[\d.]*|py)\b/.test(command)) {
    for (const re of MAKES) for (const m of command.matchAll(re)) add(base, m[2]);
    for (const m of command.matchAll(MOVES)) add(base, m[4], [baseName(m[2])]);
  }
  return out;
}
`;
