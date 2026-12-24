// Part 8 of the guard.cjs source (guard-gen.ts joins the parts in order). Top-level functions only (no const: main() runs before a const here is set): they are hoisted, so the
// branches above call them although they come after main().
export const GUARD_SRC_8 = `
// OUTSIDE THE PROJECT 1b (04/12): a tool told to work in another folder by a flag, or run after a \`cd\` there - the line names
// no written path, the tool writes into its folder: \`git -C D:/x commit\` · \`npm --prefix D:/x install\` · \`cd D:/x && sed -i …\`.
// Reading passes (git status / log / diff …, npm ls). Called from checkBash with its folder map and its path judge.
function GIT_READS_RE() { return /^(status|log|show|diff|rev-parse|ls-files|ls-tree|ls-remote|blame|describe|grep|shortlog|cat-file|reflog|whatchanged|help|version|for-each-ref|name-rev|merge-base|count-objects|check-ignore|var)$/; }
function PKG_WRITES_RE() { return /^(install|i|ci|add|remove|rm|uninstall|un|update|up|upgrade|run|run-script|exec|x|dlx|publish|link|unlink|prune|dedupe|rebuild|init|create|set|audit)$/; }
function PKG_DIR_RE() { return /^(--prefix|--cwd|--dir|--directory|-C|--project|--manifest-path|--target|-t)$/; }
function gitReads(sub, rest) {
  if (GIT_READS_RE().test(sub)) return true;
  if (sub === "branch") return !rest.some((t) => /^-(d|D|m|M|c|C|f)$|^--(delete|move|copy|force)$/.test(t));
  if (sub === "remote") return !rest.some((t) => /^(add|remove|rm|rename|set-url|set-head|prune)$/.test(t));
  if (sub === "config") return rest.some((t) => /^--(get|get-all|list|get-regexp)$|^-l$/.test(t));
  if (sub === "stash") return /^(list|show)$/.test(rest[0] || "");
  return false;
}
function outsideByTool(bare, folders, expand) {
  for (const seg of splitSegments(bare)) {
    const base = folders.get(seg) || process.cwd();
    const word = cmdWordOf(seg);
    const toks = shellWords(seg);
    const at = toks.findIndex((t) => cmdName(t) === word), args = at < 0 ? [] : toks.slice(at + 1);
    const here = isOutside(inFolder(".", base, expand), false) ? base : "";
    if (GIT_WORD.test(word)) {
      let dir = "", i = 0;
      for (; i < args.length; i++) {
        const a = args[i];
        const eq = /^--(git-dir|work-tree)=(.+)$/.exec(a);
        if (eq) { dir = eq[2]; continue; }
        if (/^(-C|--git-dir|--work-tree)$/.test(a)) { dir = args[++i] || ""; continue; }
        if (a === "-c") { i++; continue; }
        if (a.startsWith("-")) continue;
        break;
      }
      const sub = (args[i] || "").toLowerCase();
      const target = dir ? inFolder(dir, base, expand) : here;
      if (sub && !gitReads(sub, args.slice(i + 1)) && target && isOutside(target, false)) {
        denyOutside("\`git " + sub + "\` run in \`" + (dir || base) + "\` - that repo is OUTSIDE the project", bare, target);
      }
    }
    if (/^(npm|pnpm|yarn|pip|pip3|uv|poetry|bun|composer|dotnet|cargo)$/.test(word)) {
      let dir = "";
      args.forEach((a, k) => {
        const eq = /^--(prefix|cwd|dir|directory|project|manifest-path|target)=(.+)$/.exec(a);
        if (eq) dir = eq[2];
        else if (PKG_DIR_RE().test(a)) dir = args[k + 1] || "";
      });
      const verb = (args.find((a, k) => !a.startsWith("-") && !PKG_DIR_RE().test(args[k - 1] || "")) || "").toLowerCase();
      const target = dir ? inFolder(dir, base, expand) : here;
      if (PKG_WRITES_RE().test(verb) && target && isOutside(target, false)) {
        denyOutside("\`" + word + " " + verb + "\` run in \`" + (dir || base) + "\` - it writes into a folder OUTSIDE the project", bare);
      }
    }
    // in-place editors: their file arguments are judged where the segment runs (after a cd)
    const inPlace = /^(sed|perl)$/.test(word) && args.some((t) => /^-[a-zA-Z]*i/.test(t) || t === "--in-place");
    const rewrites = /^(prettier|eslint)$/.test(word) && args.some((t) => /^(--write|-w|--fix)$/.test(t));
    if (inPlace || rewrites) {
      for (const f of (inPlace ? inPlaceFiles(word, args) : args.filter((t) => t && !t.startsWith("-")))) {
        const t = inFolder(f, base, expand);
        if (isOutside(t, false)) { layoutDeny(t); denyOutside("editing in place (" + word + ") \`" + f + "\` - that is OUTSIDE the project", bare); }
      }
    }
  }
}

// 05/12: the files of an in-place sed / perl - not its script (the word after -e, or sed's first bare word with no -e):
// \`sed -i -e '/^x\\/y/d' f\` named a folder and was blocked twice. t = the words after the command, quoted or not.
function inPlaceFiles(word, t) {
  const out = [];
  let script = word === "sed" && !t.some((a) => /^(-e|--expression)/.test(a));
  for (let i = 0; i < t.length; i++) {
    if (/^(-e|-E|--expression|-f|--file)$/.test(t[i])) { i++; continue; }
    if (!t[i] || t[i].startsWith("-")) continue;
    if (script) { script = false; continue; }
    out.push(t[i].replace(/^["']|["']$/g, ""));
  }
  return out;
}

// 05/12: what an inline script writes INTO, when it says so plainly - the first argument of a node fs write (every argument of
// a copy or a rename), the file of a python open(..., "w"), and one level of the names those arguments use. A read-only look
// at a protected path beside a write into a temp file was blocked. null = a write whose target is not plain (write_text,
// Set-Content, a bare write) - the caller then judges every token, as before.
function writeTargets(s) {
  const text = String(s), out = [];
  const argsAt = (i) => { let d = 0, j = i; for (; j < text.length; j++) { if (text[j] === "(") d++; else if (text[j] === ")" && --d === 0) break; } return text.slice(i + 1, j); };
  const first = (a) => { let d = 0; for (let k = 0; k < a.length; k++) { if ("([{".includes(a[k])) d++; else if (")]}".includes(a[k])) d--; else if (a[k] === "," && d === 0) return a.slice(0, k); } return a; };
  const opened = /\\bopen\\s*\\(/.test(text) || /createWriteStream\\s*\\(/.test(text);
  const VERB = /(\\.)?\\b(writeFileSync|appendFileSync|writeFile|appendFile|createWriteStream|copyFileSync|cpSync|renameSync|write_text|write_bytes|Set-Content|Add-Content|Out-File|save|dump|write)\\b\\s*(\\()?/g;
  for (let m; (m = VERB.exec(text)); ) {
    if (/^(write|dump|save)$/.test(m[2]) && m[1] && opened) continue; // a handle's method: its open() is judged below
    // a node fs name inside an import or destructure list (import { writeFileSync } from "node:fs") is a mention, not a write
    if (!m[1] && !m[3] && /^(writeFileSync|appendFileSync|writeFile|appendFile|createWriteStream|copyFileSync|cpSync|renameSync)$/.test(m[2]) && /^\\s*[,}]/.test(text.slice(m.index + m[0].length))) continue;
    if (!m[3] || /^(write_text|write_bytes|Set-Content|Add-Content|Out-File|save|dump|write)$/.test(m[2])) return null;
    const args = argsAt(m.index + m[0].length - 1);
    out.push(/^(copyFileSync|cpSync|renameSync)$/.test(m[2]) ? args : first(args));
  }
  for (let m, re = /\\bopen\\s*\\(/g; (m = re.exec(text)); ) {
    const args = argsAt(m.index + m[0].length - 1);
    if (/,\\s*(?:mode\\s*=\\s*)?["'][rbt]*[wax+]/.test(args)) out.push(first(args));
  }
  // 08/12: a python copy or move writes where its arguments say (shutil.copy(f, "D:/x/" + f) was never judged)
  for (let m, re = /\\b(?:shutil\\.(?:copy|copy2|copyfile|copytree|move)|os\\.(?:rename|replace))\\s*\\(/g; (m = re.exec(text)); ) out.push(argsAt(m.index + m[0].length - 1));
  if (!out.length) return null;
  const seen = new Set(), assigned = new Set();
  for (let hop = 0; hop < 3; hop++) {
    for (const n of new Set(out.join(" ").match(/[A-Za-z_]\\w*/g) || [])) {
      if (seen.has(n)) continue;
      seen.add(n);
      for (let m, re = new RegExp("\\\\b" + n + "\\\\s*\\\\+?=(?![=>])([^;\\\\n]*)", "g"); (m = re.exec(text)); ) { out.push(m[1]); assigned.add(n); }
    }
  }
  // 07/12: a target the text cannot follow is "cannot tell" (null), and the caller judges every path the text names: a value
  // from the command line or the environment, a name never given a value with "=" (a loop variable, a parameter, a function
  // declared without "=": function f() {...}, def f():), a value spread over lines (const cfg = {)
  const all = out.join(" ");
  if (/\\b(argv|environ|getenv|env|stdin|input|parse_args)\\b/.test(all)) return null;
  const KNOWN = /^(join|resolve|dirname|basename|normalize|relative|require|open|String|Path|URL|fileURLToPath|pathToFileURL|tmpdir|homedir|mkdtempSync|expanduser|abspath|realpath|path|os|fs|sys|tempfile|process|JSON|__dirname|__filename|__file__|import|new|await|if|else|and|or|not|in|is|true|false|null|undefined|None|True|False)$/;
  const code = all.replace(/(?<![\\w$])[rbfuRBFU]{0,2}(?:\`[^\`]*\`|"[^"\\n]*"|'[^'\\n]*')/g, (s) => " " + (s.match(/\\{[^{}]*\\}/g) || []).join(" ") + " ");
  for (const m of code.matchAll(/(?<![.\\w$])[A-Za-z_$][\\w$]*/g)) if (!assigned.has(m[0]) && !KNOWN.test(m[0])) return null;
  const depth = (v) => (v.match(/[([{]/g) || []).length - (v.match(/[)\\]}]/g) || []).length;
  return out.some((v) => depth(v) > 0) ? null : all;
}

// The line as the list of commands it runs, each at the start of a line of its own: what is wrapped round a command is taken off (an
// assignment, timeout / nice / sudo / env, O=$( ... ), $o = in PowerShell), and if / do / then, ( ) and { } are parted from what they hold.
// Heredoc bodies and a segment that only gives a variable its value stay as they are.
function unwrapped(cmd, ps) {
  const docs = [];
  let s = cmd.replace(/<<-?\\s*(['"]?)([A-Za-z_]\\w*)\\1[^\\n]*\\n[\\s\\S]*?\\n[ \\t]*\\2(?=\\s*(?:\\n|$))/g, (m) => "\\u0001" + (docs.push(m) - 1) + "\\u0001");
  s = s.replace(/(^|[\\n;&|]\\s*)(?:export\\s+)?[A-Za-z_]\\w*=\\$\\(((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*)\\)/g, "$1$2");
  let out = "", cur = "", q = null, open = 0;
  // in PowerShell ( ) holds a value - (Get-Content a -Raw) -replace ... | Set-Content a - and is never parted from what uses it
  const LEAD = ps ? /^\\s*(?:(?:else|do|try|finally)\\s+|\\{\\s*)*/i : /^\\s*(?:(?:if|then|else|elif|do|while|until|!)\\s+|[({]+\\s*)*/;
  const put = (sep) => {
    const lead = LEAD.exec(cur)[0], rest = cur.slice(lead.length), p = cmdParts(rest);
    const value = /^\\$[\\w:]+\\s*[-+]?=\\s*(?![\\sA-Za-z.\\\\])/.test(rest); // $node = (Get-Command node).Source: a value, no command
    out += lead + (lead.trim() && rest.trim() ? "\\n" : "") + (p.name && p.text && !value ? p.text + /\\s*$/.exec(rest)[0] : rest) + sep;
    cur = "";
    open = 0;
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === q && s[i - 1] !== "\\\\") q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === ";" || c === "\\n" || c === "&" || c === "|") { put(c); continue; }
    if (c === "{" && /(?:^|[\\s)(]|\\b(?:try|finally|else|do|process|begin|end))$/i.test(cur) && (ps || /\\s/.test(s[i + 1] || ""))) { put("{\\n"); continue; }
    if (c === "}" && ps && !/[$@]\\{[^}]*$/.test(cur)) { put("\\n}\\n"); continue; }
    if (c === "(" && LEAD.exec(cur)[0] !== cur) open++; // a bracket at the head of a command groups; one inside it belongs to its words
    if (c === ")" && !ps && (LEAD.exec(cur)[0] === cur || --open < 0)) { put("\\n)\\n"); continue; }
    cur += c;
  }
  put("");
  return out.replace(/\\u0001(\\d+)\\u0001/g, (m, n) => docs[+n]);
}
`;
