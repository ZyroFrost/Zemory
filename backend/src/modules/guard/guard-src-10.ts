// Part 10 of the guard.cjs source (guard-gen.ts joins the parts in order): the reader of a JS script file before it runs (Rule_Gate_10 v17), first half.
// Top-level functions only (no const: main() runs before a const here is set); they are hoisted, so the branches above call them.
export const GUARD_SRC_10 = `
// RULE 10 v17 (08/12): a JS script file is read as code, not as text. v12-v16 matched the delete words on the whole file, so
// a test was blocked for its data - the command strings a guard test expects the guard to block, a code string another
// program runs - and for a delete under its own temp folder reached through a helper (\`const { root } = repo(t)\`,
// \`st.root\`, \`s.write(...)\`): 12 of the 71 test files that delete, every one a false block. Now the text of strings,
// templates, regexes and comments is blanked first; each delete call (\`rmSync\` · \`unlinkSync\` · \`unlink\` · \`fs.rm\` · an
// alias like \`{ rmSync: rm }\`) must aim at a path under a temp folder the script made, followed through declarations,
// destructuring, members of an object and what a local function returns, the declaration nearest before the use winning;
// a \`..\` in the target never counts. The string text counts again where the file can run a string: \`exec\` / \`execSync\`,
// zx, \`eval\`, a spawn of a shell, \`shell: true\`, an inline \`-c\` / \`-e\` given to an interpreter; a delete program spawned
// with its arguments (\`spawnSync("git", ["clean", "-fdx"])\`) is judged as the command line it makes.
function JS_REGS() {
  if (JS_REGS.v) return JS_REGS.v;
  return (JS_REGS.v = {
    FS_MOD: /^["'\`](?:node:)?fs(?:\\/promises)?["'\`]$/,
    CP_MOD: /^["'\`](?:node:)?child_process["'\`]$/,
    DEL_ANY: /^(rmSync|unlinkSync|unlink)$/,
    DEL_FS: /^(rmSync|unlinkSync|unlink|rm|rmdir|rmdirSync)$/,
    FS_RECV: /^(fs|fsp|fsPromises|promises|require:fs)$/,
    CP_RECV: /^(cp|child_process|childProcess|require:child_process)$/,
    SPAWN: /^(spawn|spawnSync|execFile|execFileSync|fork)$/,
    KEYWORD: /^(if|for|while|switch|catch|function|return|typeof|await|new|super|import|require|with|do|else|in|of|void|delete|throw|yield|case)$/,
    SHELL_CMD: /^(["'\`])(?:[^"'\`]*[\\/\\\\])?(?:bash|sh|zsh|dash|ksh|cmd|powershell|pwsh|wsl)(?:\\.exe)?\\1$/i,
    DEL_CMD: /^(["'\`])(?:[^"'\`]*[\\/\\\\])?(rm|rmdir|del|erase|rd|robocopy|git|find|xargs|rsync)(?:\\.exe)?\\1$/i,
    KNOWN_CMD: /^(["'\`])[^"'\`]+\\1$/,
    INLINE: /(["'\`])(?:-c|-e|--eval|-p|--print|\\/c|\\/k|-command|-encodedcommand|-ec|-enc)\\1/i,
  });
}
// the same text with the inside of every string, template, regex and comment turned to spaces (lines and \`\${ }\` kept)
function jsBlank(src) {
  const s = String(src), out = s.split("");
  const blank = (a, b) => { for (let k = a; k < b && k < s.length; k++) if (out[k] !== "\\n" && out[k] !== "\\r") out[k] = " "; };
  if (s.startsWith("#!")) blank(0, s.indexOf("\\n") < 0 ? s.length : s.indexOf("\\n"));
  const stack = [];
  let i = 0, depth = 0, prev = "";
  const regexHere = () => prev === "" || /[(,=:[!&|?{};+\\-*%<>~^]$/.test(prev) ||
    /^(return|typeof|case|of|in|instanceof|new|delete|void|throw|yield|await|else|do)$/.test(prev);
  const tpl = (j) => {
    const a = j;
    for (; j < s.length; j++) {
      if (s[j] === "\\\\") { j++; continue; }
      if (s[j] === "\`") { blank(a, j); return [j + 1, false]; }
      if (s[j] === "$" && s[j + 1] === "{") { blank(a, j); return [j + 2, true]; }
    }
    blank(a, s.length);
    return [s.length, false];
  };
  const resume = (r) => { i = r[0]; if (r[1]) { stack.push(depth); depth++; prev = "{"; } else prev = "a"; };
  while (i < s.length) {
    const c = s[i];
    if (c === "/" && s[i + 1] === "/") { const e = s.indexOf("\\n", i), end = e < 0 ? s.length : e; blank(i, end); i = end; continue; }
    if (c === "/" && s[i + 1] === "*") { const e = s.indexOf("*/", i + 2), end = e < 0 ? s.length : e + 2; blank(i, end); i = end; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== c && s[j] !== "\\n") { if (s[j] === "\\\\") j++; j++; }
      blank(i + 1, j); i = j + 1; prev = "a"; continue;
    }
    if (c === "\`") { resume(tpl(i + 1)); continue; }
    if (c === "/" && regexHere()) {
      let j = i + 1, cls = false;
      while (j < s.length && s[j] !== "\\n") {
        if (s[j] === "\\\\") { j += 2; continue; }
        if (s[j] === "[") cls = true; else if (s[j] === "]") cls = false; else if (s[j] === "/" && !cls) break;
        j++;
      }
      if (s[j] === "/") { blank(i + 1, j); j++; while (/[a-z]/i.test(s[j] || "")) j++; i = j; prev = "a"; continue; }
    }
    if (c === "{") depth++;
    else if (c === "}") {
      if (stack.length && depth - 1 === stack[stack.length - 1]) { stack.pop(); depth--; resume(tpl(i + 1)); continue; }
      depth--;
    }
    if (/\\s/.test(c)) { i++; continue; }
    if (/[A-Za-z_$]/.test(c)) { let j = i; while (j < s.length && /[\\w$]/.test(s[j])) j++; prev = s.slice(i, j); i = j; continue; }
    prev = c; i++;
  }
  return out.join("");
}
// the argument ranges [start, end] of the call whose "(" is at \`open\`, read on the blanked code
function jsArgs(code, open) {
  const args = [];
  let d = 0, a = open + 1;
  for (let k = open; k < code.length; k++) {
    const c = code[k];
    if (c === "(" || c === "[" || c === "{") d++;
    else if (c === ")" || c === "]" || c === "}") {
      if (--d === 0) { if (code.slice(a, k).trim() || args.length) args.push([a, k]); return { args, end: k + 1 }; }
    } else if (c === "," && d === 1) { args.push([a, k]); a = k + 1; }
  }
  return { args, end: code.length };
}
// the end of an expression from \`from\`: a "," or ";" at its own depth, a bracket it did not open, or a line end that closes it
function jsExprEnd(code, from) {
  let d = 0;
  for (let k = from; k < code.length; k++) {
    const c = code[k];
    if (c === "(" || c === "[" || c === "{") d++;
    else if (c === ")" || c === "]" || c === "}") { if (d === 0) return k; d--; }
    else if (d === 0 && (c === "," || c === ";")) return k;
    else if (d === 0 && c === "\\n") {
      const before = code.slice(from, k).trimEnd(), after = code.slice(k + 1).trimStart();
      if (before && !/[=+\\-*/%&|^!?:,.(\\[{<>]$/.test(before) && !/^(?:[.?:+\\-*/%&|^=<>]|\\?\\?)/.test(after)) return k;
    }
  }
  return code.length;
}
function jsTrim(code, s, e) {
  while (s < e && /\\s/.test(code[s])) s++;
  while (e > s && /\\s/.test(code[e - 1])) e--;
  return [s, e];
}
// the bracket that closes the one at \`open\` (code is blanked, so brackets in text do not count)
function jsClose(code, open) {
  let d = 0;
  for (let k = open; k < code.length; k++) {
    if ("([{".includes(code[k])) d++;
    else if (")]}".includes(code[k]) && --d === 0) return k;
  }
  return -1;
}
// the top-level items [start, end] of the bracketed list from s (its opening bracket) to e (just past its closing one)
function jsItems(code, s, e) {
  const items = [];
  let d = 0, a = s + 1;
  for (let k = s + 1; k < e; k++) {
    const c = k < e - 1 ? code[k] : ",";
    if ("([{".includes(c)) d++;
    else if (")]}".includes(c)) d--;
    else if (c === "," && d === 0) { const r = jsTrim(code, a, k); if (r[0] < r[1]) items.push(r); a = k + 1; }
  }
  return items;
}
// the parameters of a function whose "(" is at \`open\`: each name with its place (a destructured one has no name)
function jsParams(code, open) {
  const close = jsClose(code, open);
  if (close < 0) return [];
  return jsItems(code, open, close + 1).map(([s, e]) => {
    const m = /^(?:\\.\\.\\.\\s*)?([A-Za-z_$][\\w$]*)/.exec(code.slice(s, e));
    return m ? { name: m[1], pos: s + m[0].length - m[1].length } : { name: null, pos: s };
  });
}
// is the "{" at q the body of a function: after "=>", or after the parameters of a function or a method
function jsIsFnBody(code, q) {
  const before = code.slice(Math.max(0, q - 600), q).trimEnd();
  if (before.endsWith("=>")) return true;
  if (!before.endsWith(")")) return false;
  let d = 0, k = before.length - 1;
  for (; k >= 0; k--) { if (before[k] === ")") d++; else if (before[k] === "(" && --d === 0) break; }
  if (k < 0) return false;
  const head = before.slice(0, k).trimEnd(), w = /([A-Za-z_$][\\w$]*)$/.exec(head);
  return w ? !/^(if|for|while|switch|catch|with)$/.test(w[1]) : false;
}
// is the place p inside a function nested in the body that opens at b0
function jsNested(code, b0, p) {
  let d = 0;
  for (let k = p - 1; k > b0; k--) {
    const c = code[k];
    if (c === "}") d++;
    else if (c === "{") { if (d) d--; else if (jsIsFnBody(code, k)) return true; }
  }
  return false;
}
// the bindings of a value made inside a call, put back while its parts are read
function jsWith(ctx, binds, f) {
  if (!binds || !binds.size) return f();
  const saved = ctx.binds;
  ctx.binds = new Map([...saved, ...binds]);
  try { return f(); } finally { ctx.binds = saved; }
}
// declarations (const · let · var, destructuring, a later plain assignment to a let/var), functions, and the names bound to fs
// and child_process
function jsContext(raw, code) {
  const R = JS_REGS(), decls = [], lets = new Set();
  const add = (d) => decls.push(d);
  const pattern = (s, e, src, pos) => { // the names a destructuring pattern binds, each with the property or index it takes
    const arr = code[s] === "[";
    jsItems(code, s, e).forEach(([is, ie], idx) => {
      const it = code.slice(is, ie);
      let m;
      if ((m = /^\\.\\.\\.\\s*([A-Za-z_$][\\w$]*)$/.exec(it))) add({ name: m[1], pos, kind: "part", src, prop: null });
      else if (arr && (m = /^([A-Za-z_$][\\w$]*)(?:\\s*=[\\s\\S]*)?$/.exec(it))) add({ name: m[1], pos, kind: "part", src, prop: idx });
      else if ((m = /^([A-Za-z_$][\\w$]*)\\s*:\\s*([A-Za-z_$][\\w$]*)(?:\\s*=[\\s\\S]*)?$/.exec(it))) add({ name: m[2], pos, kind: "part", src, prop: m[1] });
      else if ((m = /^([A-Za-z_$][\\w$]*)(?:\\s*=[\\s\\S]*)?$/.exec(it))) add({ name: m[1], pos, kind: "part", src, prop: m[1] });
    });
  };
  for (const m of code.matchAll(/(?<![\\w$.])(const|let|var)\\s+/g)) {
    let k = m.index + m[0].length;
    for (let guard = 0; guard < 50; guard++) {
      while (/\\s/.test(code[k] || "")) k++;
      const c = code[k];
      if (c === "{" || c === "[") {
        const close = jsClose(code, k);
        if (close < 0) break;
        let q = close + 1;
        while (/\\s/.test(code[q] || "")) q++;
        if (code[q] !== "=") break;
        const vs = q + 1, ve = jsExprEnd(code, vs);
        pattern(k, close + 1, jsTrim(code, vs, ve), k);
        k = ve;
      } else {
        const id = /^[A-Za-z_$][\\w$]*/.exec(code.slice(k));
        if (!id) break;
        const name = id[0], pos = k;
        if (m[1] !== "const") lets.add(name);
        k += name.length;
        while (/\\s/.test(code[k] || "")) k++;
        if (code[k] === ":") { k++; while (k < code.length && !/[=,;\\n]/.test(code[k])) k++; } // a TypeScript type
        if (code[k] === "=" && code[k + 1] !== "=") {
          const vs = k + 1, ve = jsExprEnd(code, vs);
          add({ name, pos, kind: "value", range: jsTrim(code, vs, ve) });
          k = ve;
        } else add({ name, pos, kind: "none" });
      }
      if (code[k] !== ",") break;
      k++;
    }
  }
  for (const m of code.matchAll(/(?<![\\w$.])([A-Za-z_$][\\w$]*)\\s*=(?![=>])/g)) {
    if (!lets.has(m[1]) || /(?:const|let|var)\\s+$/.test(code.slice(Math.max(0, m.index - 8), m.index))) continue;
    const vs = m.index + m[0].length, ve = jsExprEnd(code, vs);
    add({ name: m[1], pos: m.index, kind: "value", range: jsTrim(code, vs, ve) });
  }
  // function declarations, and the parameters of every function: a parameter hides an outer name inside its function
  for (const m of code.matchAll(/(?<![\\w$.])(?:async\\s+)?function\\s*\\*?\\s*([A-Za-z_$][\\w$]*)?\\s*\\(/g)) {
    const open = m.index + m[0].length - 1, close = jsClose(code, open);
    if (close < 0) continue;
    const params = jsParams(code, open);
    for (const p of params) if (p.name) add({ name: p.name, pos: p.pos, kind: "param" });
    let b = close + 1;
    while (/\\s/.test(code[b] || "")) b++;
    if (m[1] && code[b] === "{") add({ name: m[1], pos: m.index, kind: "fn", fnv: { fn: [b, jsClose(code, b)], expr: false, params } });
  }
  for (const m of code.matchAll(/(?<![\\w$.])(\\((?:[^()]|\\([^()]*\\))*\\)|[A-Za-z_$][\\w$]*)\\s*=>/g)) {
    const at = m.index + m[0].lastIndexOf(m[1]);
    for (const p of m[1][0] === "(" ? jsParams(code, at) : [{ name: m[1], pos: at }]) if (p.name) add({ name: p.name, pos: p.pos, kind: "param" });
  }
  decls.sort((x, y) => x.pos - y.pos);
  const byName = new Map();
  for (const d of decls) { if (!byName.has(d.name)) byName.set(d.name, []); byName.get(d.name).push(d); }
  // the names bound to fs and child_process: import { a, b as c } · import * as ns · import ns · const { a, b: c } = require(…)
  const fsNames = new Map(), cpNames = new Map(), fsNs = new Set(), cpNs = new Set();
  const bind = (modText, clause, destr) => {
    const isFs = R.FS_MOD.test(modText.trim()), isCp = R.CP_MOD.test(modText.trim());
    if (!isFs && !isCp) return;
    const names = isFs ? fsNames : cpNames, ns = isFs ? fsNs : cpNs;
    const braces = /\\{([^}]*)\\}/.exec(clause);
    if (braces) for (const it of braces[1].split(",")) {
      const p = destr ? /^\\s*([A-Za-z_$][\\w$]*)\\s*(?::\\s*([A-Za-z_$][\\w$]*))?\\s*$/.exec(it) : /^\\s*([A-Za-z_$][\\w$]*)\\s*(?:as\\s+([A-Za-z_$][\\w$]*))?\\s*$/.exec(it);
      if (p) names.set(p[2] || p[1], p[1]);
    }
    const star = /\\*\\s*as\\s+([A-Za-z_$][\\w$]*)/.exec(clause);
    if (star) ns.add(star[1]);
    const plain = /^\\s*([A-Za-z_$][\\w$]*)\\s*(?:,|$)/.exec(clause);
    if (plain) ns.add(plain[1]);
  };
  for (const m of raw.matchAll(/(?<![\\w$.])import\\s+([\\w$\\s{},*]+?)\\s+from\\s*(["'][^"'\\n]+["'])/g)) if (code.startsWith("import", m.index)) bind(m[2], m[1], false);
  for (const m of raw.matchAll(/(?<![\\w$.])(?:const|let|var)\\s+(\\{[^}]*\\}|[A-Za-z_$][\\w$]*)\\s*=\\s*(?:await\\s+)?(?:require|import)\\s*\\(\\s*(["'][^"'\\n]+["'])\\s*\\)/g)) {
    if (code.startsWith(m[0].slice(0, 3), m.index)) bind(m[2], m[1], true);
  }
  return { raw, code, byName, fsNames, cpNames, fsNs, cpNs, memo: new Map(), active: new Set(), binds: new Map() };
}
// every call in the code: its name, its receiver (a name, or require:fs / require:child_process), its range and arguments
function jsCalls(ctx) {
  const { raw, code } = ctx, R = JS_REGS(), out = [];
  for (const m of code.matchAll(/(?<![\\w$])([A-Za-z_$][\\w$]*)\\s*\\(/g)) {
    const name = m[1];
    if (R.KEYWORD.test(name)) continue;
    const before = code.slice(Math.max(0, m.index - 200), m.index);
    if (/function\\s*\\*?\\s*$/.test(before)) continue; // a function being declared
    const open = m.index + m[0].length - 1, { args, end } = jsArgs(code, open);
    if (/^\\s*\\{/.test(code.slice(end, end + 40)) && !/[=(,:?&|!]\\s*$/.test(before)) continue; // a method being defined
    let recv = null, s = m.index;
    const r = /([A-Za-z_$][\\w$]*|\\))\\s*\\??\\.\\s*$/.exec(before);
    if (r) {
      s = m.index - (before.length - r.index);
      if (r[1] !== ")") recv = r[1];
      else {
        const q = /(?:require|import)\\s*\\(\\s*(["'][^"'\\n]+["'])\\s*\\)\\s*\\)?\\s*\\??\\.\\s*$/.exec(raw.slice(Math.max(0, m.index - 200), m.index));
        recv = q ? (R.FS_MOD.test(q[1]) ? "require:fs" : R.CP_MOD.test(q[1]) ? "require:child_process" : "?") : "?";
      }
    }
    out.push({ name, recv, newed: /\\bnew\\s+$/.test(before), s, open, end, args });
  }
  return out;
}
`;
