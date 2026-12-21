// Part 12 of the guard.cjs source (guard-gen.ts joins the parts in order): what a payload can write when its target cannot be followed.
// Top-level functions only (no const: main() runs before a const here is set); they are hoisted, so the branches above call them.
export const GUARD_SRC_12 = `
// 08/12: a payload whose write target the text cannot follow (a loop variable, a parameter, argv) was judged on every token
// it holds: 134 real blocks 07/10-08/12, most of them data - a URL route (\`fetch("/api/x")\`), a path only read
// (\`json.load(open(p))\`, \`sys.path.insert\`), a program run (\`spawn("C:/Program Files/...")\`), the old and new text of an edit
// (\`sub(f, "a", "b")\`), a comment, a SQL \`~\`. What is left is what can still name a place written: the first argument of a
// call, the arguments of a path builder or a copy / move, a value assigned to a name.
function payloadPaths(s) {
  // an inline script (\`node -e "…"\`, \`python -c '…'\`) is read inside its shell quotes, or the whole of it is one string
  const wrap = /^([\\s\\S]*?\\s-(?:e|c|p|-eval|-print|Command)\\s+)(["'])([\\s\\S]*)\\2(\\s*)$/.exec(String(s));
  if (wrap && !wrap[1].includes("\\n")) return wrap[1] + " " + payloadPaths(wrap[2] === '"' ? wrap[3].replace(/\\\\(["\\\\$\`])/g, "$1") : wrap[3]) + " " + wrap[4];
  const text = dropTextOps(s), n = text.length, mask = text.split("");
  const blank = (a, b) => { for (let k = a; k < b; k++) if (mask[k] !== "\\n") mask[k] = " "; };
  // string literal spans: python triple quotes and prefixes (r"", f"", b""), '' "" and JS templates
  const lit = [];
  for (let i = 0; i < n; ) {
    const c = text[i];
    if (c === "#" && /(^|\\n)[ \\t]*$/.test(text.slice(Math.max(0, i - 200), i))) { const e = text.indexOf("\\n", i); blank(i, e < 0 ? n : e); i = e < 0 ? n : e; continue; }
    if (c === "/" && text[i + 1] === "/" && /(^|\\n)[ \\t]*$/.test(text.slice(Math.max(0, i - 200), i))) { const e = text.indexOf("\\n", i); blank(i, e < 0 ? n : e); i = e < 0 ? n : e; continue; }
    if (c === '"' || c === "'" || c === "\`") {
      const tri = c !== "\`" && text.startsWith(c.repeat(3), i), q = tri ? c.repeat(3) : c;
      let j = i + q.length;
      for (; j < n; j++) {
        if (text[j] === "\\\\") { j++; continue; }
        if (text.startsWith(q, j)) break;
        if (!tri && c !== "\`" && text[j] === "\\n") break;
      }
      lit.push([i, Math.min(n, j + q.length)]);
      i = Math.min(n, j + q.length);
      continue;
    }
    i++;
  }
  const inLit = (k) => lit.some(([a, b]) => k >= a && k < b);
  const litIn = (a, b) => lit.filter(([x, y]) => x >= a && y <= b);
  // calls: name ( args ), the args split at top-level commas, string literals skipped
  const READ = /^(open|io\\.open|codecs\\.open|readFileSync|readFile|existsSync|statSync|lstatSync|readdirSync|accessSync|createReadStream|readlinkSync|realpathSync|listdir|exists|isfile|isdir|getsize|glob|iglob|walk|scandir|rglob|load_workbook|read_csv|read_excel|read_text|read_bytes|load|loads|insert|AddReference|import|require|spawn|spawnSync|execFile|execFileSync|exec|execSync|run|Popen|check_output|check_call|call|system|urlopen|fetch|get|post|put|patch|head|request|putrequest|go|goto|wait|waitForSelector|evaluate|query|execute|executemany|cursor|connect|which|chdir)$/;
  const KEEP = /^(join|resolve|normalize|Path|PurePath|PureWindowsPath|PurePosixPath|normpath|abspath|realpath|expanduser|copy|copy2|copyfile|copytree|copyFileSync|copyFile|cpSync|cp|move|rename|renameSync|os\\.replace|symlink|symlinkSync|link|linkSync|mkdir|mkdirSync|makedirs|writeFileSync|writeFile|appendFileSync|appendFile|createWriteStream|write_text|write_bytes|touch|dump|save|to_csv|to_excel|savefig|screenshot|pdf)$/;
  const CALL = /([A-Za-z_$][\\w$]*(?:\\.[A-Za-z_$][\\w$]*)*)\\s*\\(/g, reads = [];
  for (let m; (m = CALL.exec(text)); ) {
    if (inLit(m.index)) continue;
    const open = m.index + m[0].length - 1;
    let d = 0, j = open, cuts = [open + 1];
    for (; j < n; j++) {
      if (inLit(j)) { const sp = lit.find(([a, b]) => j >= a && j < b); j = sp[1] - 1; continue; }
      if ("([{".includes(text[j])) d++;
      else if (")]}".includes(text[j])) { if (--d === 0) break; }
      else if (text[j] === "," && d === 1) cuts.push(j + 1);
    }
    const full = m[1], last = full.split(".").pop(), args = cuts.map((a, k) => [a, k + 1 < cuts.length ? cuts[k + 1] - 1 : j]);
    const writeMode = (last === "open") && args.length > 1 && /^\\s*(?:mode\\s*=\\s*)?[rbuU]?["'][rbt]*[wax+]/.test(text.slice(args[1][0], args[1][1]));
    if (KEEP.test(full) || KEEP.test(last) || writeMode) continue;
    if (READ.test(full) || READ.test(last)) { reads.push([open, j]); for (const [a, b] of litIn(open, j)) blank(a, b); continue; }
    for (const [a, b] of args.slice(1)) for (const [x, y] of litIn(a, b)) blank(x, y);
  }
  // a literal given to a name counts only where the name is used outside a read, a run or a request: \`PY = r"C:/…/python.exe"\`
  // then \`subprocess.run([PY, …])\`, \`SRC = "D:/…/"\` then \`Image.open(SRC + f)\` name no place written
  const inRead = (k) => reads.some(([a, b]) => k > a && k < b);
  for (const [a, b] of lit) {
    const lhs = /(?:^|[\\s;{(,])\\$?([A-Za-z_]\\w*)\\s*=\\s*(?:[rRbBuUfF]{0,2})$/.exec(text.slice(Math.max(0, a - 80), a));
    if (!lhs) continue;
    const re = new RegExp("(?<![\\\\w$.])" + lhs[1] + "(?![\\\\w$])", "g");
    let used = false;
    for (let u; (u = re.exec(text)); ) {
      if (u.index >= a - lhs[0].length && u.index < a) continue; // the assignment itself
      if (inLit(u.index) || inRead(u.index)) continue;
      if (/^\\s*=(?!=)/.test(text.slice(u.index + lhs[1].length))) continue; // assigned again, not used
      used = true; break;
    }
    if (!used) blank(a, b);
  }
  // a literal that is a key or an item of a data table (\`"path": "/x"\`, \`["/a", "/b"]\`) where no call takes it stays; a token
  // that cannot be a local place is dropped: on Windows a root path that is no drive mount (\`/admin/users\` is a route, not
  // C:\\admin), and \`~\` alone (a SQL or regex operator)
  let out = mask.join("");
  out = out.replace(/(^|[\\s'"\`(,=\\[])(\\/(?![A-Za-z]\\/|tmp\\/|mnt\\/)[A-Za-z_][^\\s'"\`(),]*|~)(?=$|[\\s'"\`),;\\]])/g, (all, pre, tok) =>
    process.platform === "win32" || tok === "~" ? pre + " ".repeat(tok.length) : all);
  return out;
}
// 21/12: a script that names a protected path only to READ it (or in a value it prints) was blocked as writing there. The
// places a JavaScript script writes are the targets of its fs write calls: each target is followed back through the names it
// is built from. Null (judge the whole script as before) when the script is not plain JavaScript, a write call cannot be
// read, or a target rests on a name declared nowhere in the script (a function parameter).
function scriptWriteTargets(body) {
  const src = String(body);
  if (/\\bopen\\s*\\([^)]*['"][wax]b?\\+?['"]|\\.write_(?:text|bytes)\\s*\\(|\\bshutil\\.|\\bos\\.(?:remove|rename|replace|makedirs|mkdir|unlink)\\s*\\(|Set-Content|Out-File/.test(src)) return null;
  const CALL = /\\b(writeFileSync|appendFileSync|writeFile|appendFile|mkdirSync|rmSync|unlinkSync|rmdirSync|renameSync|copyFileSync|cpSync|createWriteStream|symlinkSync|truncateSync|mkdir|rm|unlink|rename|copyFile|cp)\\s*\\(/g;
  const TWO = /^(renameSync|copyFileSync|cpSync|symlinkSync|rename|copyFile|cp)$/;
  const argsAt = (i) => {
    const out = []; let depth = 0, q = "", cur = "";
    for (; i < src.length; i++) {
      const ch = src[i];
      if (q) { cur += ch; if (ch === "\\\\") { cur += src[++i] || ""; continue; } if (ch === q) q = ""; continue; }
      if (ch === "'" || ch === '"' || ch === "\`") { q = ch; cur += ch; continue; }
      if (ch === "(" || ch === "[" || ch === "{") depth++;
      if (ch === ")" || ch === "]" || ch === "}") { if (depth === 0) { out.push(cur); return out; } depth--; }
      if (ch === "," && depth === 0) { out.push(cur); cur = ""; continue; }
      cur += ch;
    }
    return null;
  };
  const SKIP = new Set(["path", "join", "resolve", "dirname", "basename", "process", "argv", "env", "os", "tmpdir", "homedir", "__dirname", "__filename", "import", "meta", "url", "fileURLToPath", "String", "JSON", "Date", "Math", "Number", "require", "fs", "fsp", "new", "await", "true", "false", "null", "undefined", "of", "in", "typeof", "TMPPATH", "length", "slice", "replace"]);
  const valueAt = (i) => { // a declared value, up to the comma, semicolon or line end that closes it
    let depth = 0, q = "", out = "";
    for (; i < src.length; i++) {
      const ch = src[i];
      if (q) { out += ch; if (ch === "\\\\") { out += src[++i] || ""; continue; } if (ch === q) q = ""; continue; }
      if (ch === "'" || ch === '"' || ch === "\`") { q = ch; out += ch; continue; }
      if (ch === "(" || ch === "[" || ch === "{") depth++;
      if (ch === ")" || ch === "]" || ch === "}") { if (depth === 0) return out; depth--; }
      if (depth === 0 && (ch === "," || ch === ";" || ch === "\\n")) return out;
      out += ch;
    }
    return out;
  };
  const declOf = (id) => {
    const m = new RegExp("(?:\\\\b(?:const|let|var)\\\\s+(?:\\\\{[^}]*\\\\b" + id + "\\\\b[^}]*\\\\}|\\\\[[^\\\\]]*\\\\b" + id + "\\\\b[^\\\\]]*\\\\]|" + id + ")|\\\\b(?:const|let|var)\\\\s[^;\\\\n]*?,\\\\s*" + id + ")\\\\s*(?:=|\\\\bof\\\\b|\\\\bin\\\\b)\\\\s*").exec(src);
    if (m) return valueAt(m.index + m[0].length);
    if (new RegExp("\\\\bimport\\\\s*\\\\{[^}]*\\\\b" + id + "\\\\b[^}]*\\\\}\\\\s*from|\\\\bimport\\\\s+" + id + "\\\\b|\\\\bfunction\\\\s+" + id + "\\\\b").test(src)) return "";
    return null;
  };
  const targets = [];
  let m, calls = 0;
  while ((m = CALL.exec(src))) {
    if (/\\.\\s*$/.test(src.slice(0, m.index)) && !/\\b(?:fs|fsp|promises)\\s*\\.\\s*$/.test(src.slice(0, m.index))) continue; // obj.rm( of something else
    calls++;
    const a = argsAt(m.index + m[0].length);
    if (!a || !a[0]) return null;
    if (!TWO.test(m[1]) || /^rename/.test(m[1])) targets.push(a[0]); // a copy only reads its source; a move empties it
    if (TWO.test(m[1])) { if (!a[1]) return null; targets.push(a[1]); }
  }
  if (!calls) return null;
  let text = targets.join(" ; ");
  const seen = new Set();
  for (let round = 0; round < 4; round++) {
    let grew = false;
    for (const t of text.replace(/(["'\`])(?:\\\\.|(?!\\1)[^\\\\])*\\1/g, " ").matchAll(/(^|[^.\\w$])([A-Za-z_$][\\w$]*)(?=\\s*(\\(?))/g)) {
      const id = t[2];
      if (seen.has(id) || SKIP.has(id)) continue;
      seen.add(id);
      const d = declOf(id);
      if (d === null) { if (t[3] === "(") continue; return null; }
      if (d) { text += " ; " + d; grew = true; }
    }
    if (!grew) break;
  }
  return text;
}
`;
