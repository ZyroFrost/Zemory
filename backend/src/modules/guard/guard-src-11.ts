// Part 11 of the guard.cjs source (guard-gen.ts joins the parts in order): the reader of a JS script file before it runs (Rule_Gate_10 v17), second half.
// Top-level functions only (no const: main() runs before a const here is set); they are hoisted, so the branches above call them.
export const GUARD_SRC_11 = `
// what a value is: "temp" (a path under a temp folder the script made), "tmproot" (the OS temp folder itself), an
// object literal { obj }, an array literal { arr }, a function { fn } - or null when it cannot be told
function jsValue(ctx, s, e, depth) {
  if (depth > 40) return null;
  const { raw, code } = ctx;
  [s, e] = jsTrim(code, s, e);
  if (s >= e) return null;
  const t = code.slice(s, e), rawT = raw.slice(s, e);
  let m;
  if ((m = /^await\\s+/.exec(t))) return jsValue(ctx, s + m[0].length, e, depth + 1);
  if (t[0] === "(" && jsClose(code, s) === e - 1) return jsValue(ctx, s + 1, e - 1, depth + 1);
  if ((m = /\\s+as\\s+[\\w$.<>\\[\\]\\s|]+$|!$/.exec(t)) && m.index > 0) return jsValue(ctx, s, s + m.index, depth + 1);
  if ((m = /^(?:async\\s+)?(\\((?:[^()]|\\([^()]*\\))*\\)|[A-Za-z_$][\\w$]*)\\s*=>/.exec(t))) {
    const at = s + m[0].lastIndexOf(m[1]);
    const params = m[1][0] === "(" ? jsParams(code, at) : [{ name: m[1], pos: at }];
    const [b] = jsTrim(code, s + m[0].length, e);
    return code[b] === "{" ? { fn: [b, jsClose(code, b)], expr: false, params } : { fn: [b, e], expr: true, params };
  }
  if ((m = /^(?:async\\s+)?function\\b\\s*\\*?\\s*[\\w$]*\\s*\\(/.exec(t))) {
    const open = s + m[0].length - 1, close = jsClose(code, open);
    const [b] = jsTrim(code, close + 1, e);
    return close > 0 && code[b] === "{" ? { fn: [b, jsClose(code, b)], expr: false, params: jsParams(code, open) } : null;
  }
  const binds = ctx.binds.size ? new Map(ctx.binds) : null;
  if (t[0] === "{") return jsClose(code, s) === e - 1 ? { obj: [s, e], binds } : null;
  if (t[0] === "[") return jsClose(code, s) === e - 1 ? { arr: [s, e], binds } : null;
  if (/\\.\\./.test(rawT.replace(/\\.\\.\\.(?=\\s*[\\w$\\[({])/g, ""))) return null; // a step up never counts
  if (/_scratch_/.test(rawT)) return "temp";
  if (/^(?:[\\w$]+\\s*\\.\\s*)*mkdtemp(?:Sync)?\\s*\\(|^(?:[\\w$]+\\s*\\.\\s*)*realpathSync(?:\\s*\\.\\s*native)?\\s*\\(\\s*(?:[\\w$]+\\s*\\.\\s*)*mkdtemp(?:Sync)?\\s*\\(|^tempDir\\s*\\(/.test(t)) {
    return jsArgs(code, s + t.indexOf("(")).end === e ? "temp" : null;
  }
  if (/^(?:os\\s*\\.\\s*)?tmpdir\\s*\\(\\s*\\)$/.test(t)) return "tmproot";
  if ((m = /^(?:path\\s*\\.\\s*)?(join|resolve|normalize)\\s*\\(/.exec(t))) {
    const { args, end } = jsArgs(code, s + m[0].length - 1);
    if (end !== e || !args.length || (m[1] !== "join" && args.length !== 1)) return null;
    const v = jsValue(ctx, args[0][0], args[0][1], depth + 1);
    return v === "temp" || (v === "tmproot" && args.length > 1) ? "temp" : null;
  }
  if (t.startsWith("\`\${")) {
    const close = jsClose(code, s + 2);
    const v = close > 0 ? jsValue(ctx, s + 3, close, depth + 1) : null;
    return v === "temp" || (v === "tmproot" && /^[\\\\/][^\`]/.test(raw.slice(close + 1, e))) ? "temp" : null;
  }
  if ((m = /^[A-Za-z_$][\\w$]*(?:\\s*\\??\\.\\s*[A-Za-z_$][\\w$]*)*/.exec(t))) {
    const chain = m[0].split(/\\s*\\??\\.\\s*/), restAt = s + m[0].length, tail = code.slice(restAt, e).trim();
    if (!tail) return jsChain(ctx, chain, s, depth);
    if (tail[0] === "(") {
      const call = jsArgs(code, code.indexOf("(", restAt));
      if (call.end !== e) return null;
      const callee = jsChain(ctx, chain, s, depth);
      return callee && callee.fn ? jsReturns(ctx, callee, depth + 1, call.args) : null;
    }
  }
  return null;
}
// a name and its members: the nearest declaration of the name before \`pos\` (else the first one), then each property
function jsChain(ctx, chain, pos, depth) {
  let v = jsName(ctx, chain[0], pos, depth + 1);
  for (const prop of chain.slice(1)) {
    if (v === "temp") return "temp";
    if (!v || !v.obj) return null;
    v = jsProp(ctx, v, prop, depth + 1);
  }
  return v;
}
function jsName(ctx, name, pos, depth) {
  const all = ctx.byName.get(name);
  if (!all) return null;
  let d = all[0];
  for (const x of all) if (x.pos < pos) d = x;
  if (d.kind === "param") { const b = ctx.binds.get(d.pos); return b ? jsValue(ctx, b[0], b[1], depth + 1) : null; }
  if (d.kind === "fn") return d.fnv;
  const key = name + "@" + d.pos, memoOk = !ctx.binds.size;
  if (memoOk && ctx.memo.has(key)) return ctx.memo.get(key);
  if (ctx.active.has(key)) return null; // a cycle reads as unknown
  ctx.active.add(key);
  let v = null;
  try {
    if (d.kind === "value") v = jsValue(ctx, d.range[0], d.range[1], depth + 1);
    else if (d.kind === "part") {
      const src = jsValue(ctx, d.src[0], d.src[1], depth + 1);
      if (src === "temp") v = "temp";
      else if (src && src.obj && typeof d.prop === "string") v = jsProp(ctx, src, d.prop, depth + 1);
      else if (src && src.arr && typeof d.prop === "number") v = jsElem(ctx, src, d.prop, depth + 1);
    }
  } finally { ctx.active.delete(key); }
  if (memoOk) ctx.memo.set(key, v);
  return v;
}
// a property of an object literal: \`name\` · \`name: value\` · a method · \`...spread\`
function jsProp(ctx, objv, prop, depth) {
  return jsWith(ctx, objv.binds, () => {
    const { raw, code } = ctx, spreads = [];
    for (const [ts, te] of jsItems(code, objv.obj[0], objv.obj[1])) {
      const t = code.slice(ts, te);
      let m;
      if ((m = /^\\.\\.\\.\\s*/.exec(t))) { spreads.push([ts + m[0].length, te]); continue; }
      if ((m = /^([A-Za-z_$][\\w$]*)$/.exec(t))) { if (m[1] === prop) return jsName(ctx, prop, ts, depth + 1); continue; }
      if ((m = /^(["']?)([A-Za-z_$][\\w$]*)\\1\\s*:/.exec(raw.slice(ts, te)))) { if (m[2] === prop) return jsValue(ctx, ts + m[0].length, te, depth + 1); continue; }
      if ((m = /^(?:async\\s+)?([A-Za-z_$][\\w$]*)\\s*\\(/.exec(t)) && m[1] === prop) {
        const open = ts + m[0].length - 1, close = jsClose(code, open), b = close > 0 ? code.indexOf("{", close) : -1;
        return b > 0 ? { fn: [b, jsClose(code, b)], expr: false, params: jsParams(code, open) } : null;
      }
    }
    for (const [ss, se] of spreads.reverse()) {
      const v = jsValue(ctx, ss, se, depth + 1);
      if (v === "temp") return "temp";
      if (v && v.obj) { const p = jsProp(ctx, v, prop, depth + 1); if (p) return p; }
    }
    return null;
  });
}
// an element of an array literal, by its index (none past a spread)
function jsElem(ctx, arrv, idx, depth) {
  return jsWith(ctx, arrv.binds, () => {
    const items = jsItems(ctx.code, arrv.arr[0], arrv.arr[1]);
    if (idx >= items.length || items.slice(0, idx + 1).some(([a]) => ctx.code.startsWith("...", a))) return null;
    return jsValue(ctx, items[idx][0], items[idx][1], depth + 1);
  });
}
// what a local function gives back, its parameters bound to the call's arguments: "temp" when every return is, or the one
// object, array or function it returns (a return inside a function nested in it is that function's)
function jsReturns(ctx, fnv, depth, args) {
  const { code } = ctx, key = "fn@" + fnv.fn[0];
  if (ctx.active.has(key)) return null;
  const bound = (fnv.params || []).map((p, i) => [p.pos, args && args[i]]).filter(([, a]) => a);
  const memoOk = !bound.length && !ctx.binds.size;
  if (memoOk && ctx.memo.has(key)) return ctx.memo.get(key);
  ctx.active.add(key);
  const saved = ctx.binds;
  if (bound.length) ctx.binds = new Map([...saved, ...bound]);
  let v = null;
  try {
    if (fnv.expr) v = jsValue(ctx, fnv.fn[0], fnv.fn[1], depth + 1);
    else {
      const vals = [];
      for (const m of code.slice(fnv.fn[0], fnv.fn[1]).matchAll(/(?<![\\w$.])return\\b/g)) {
        const rs = fnv.fn[0] + m.index;
        if (!jsNested(code, fnv.fn[0], rs)) vals.push(jsValue(ctx, rs + 6, jsExprEnd(code, rs + 6), depth + 1));
      }
      if (vals.length && vals.every((x) => x === "temp")) v = "temp";
      else if (vals.length === 1 && vals[0] && (vals[0].obj || vals[0].arr || vals[0].fn)) v = vals[0];
    }
  } finally { ctx.binds = saved; ctx.active.delete(key); }
  if (memoOk) ctx.memo.set(key, v);
  return v;
}
// can the file run one of its strings as a command or as code; the command lines of delete programs it spawns
function jsRuns(ctx, calls) {
  const { raw, code } = ctx, R = JS_REGS();
  let any = /(?<![\\w$])\\$\\s*\`|\\bBun\\s*\\.\\s*\\$/.test(code);
  const lines = [];
  for (const c of calls) {
    const orig = c.recv ? c.name : ctx.cpNames.get(c.name) || c.name;
    const cpCall = c.recv ? R.CP_RECV.test(c.recv) || ctx.cpNs.has(c.recv) : true;
    if (orig === "execSync" || /^execa(?:Sync|Command|CommandSync|Node)?$/.test(orig) && !c.recv) any = true;
    else if (orig === "exec" && (c.recv ? cpCall : ctx.cpNames.get(c.name) === "exec")) any = true;
    else if ((orig === "eval" && !c.recv) || (orig === "Function" && c.newed) || /^(runInNewContext|runInThisContext|runInContext|compileFunction)$/.test(orig)) any = true;
    else if (orig === "Worker" && c.newed && /\\beval\\s*:\\s*true\\b/.test(raw.slice(c.open, c.end))) any = true;
    else if (R.SPAWN.test(orig) && cpCall) {
      const first = c.args[0] ? raw.slice(...jsTrim(code, c.args[0][0], c.args[0][1])) : "";
      const rest = c.args.slice(1).map((a) => raw.slice(a[0], a[1])).join(",");
      const known = R.KNOWN_CMD.test(first), shell = R.SHELL_CMD.test(first);
      if (shell || /\\bshell\\s*:\\s*(?!false\\b|undefined\\b|null\\b|0\\b)/.test(rest)) any = true;
      else if ((!known || /^(["'\`])(?:[^"'\`]*[\\/\\\\])?(node|nodejs|python|python3|py|perl|ruby|deno|bun)(?:\\.exe)?\\1$/i.test(first)) && R.INLINE.test(rest)) any = true;
      else if (!known && /\\binput\\s*:/.test(rest) && (c.args.length < 2 || /^\\s*\\[\\s*(?:(["'\`])-\\1)?\\s*\\]\\s*$/.test(raw.slice(c.args[1][0], c.args[1][1])))) any = true;
      else if (R.DEL_CMD.test(first)) {
        const words = (c.args[1] ? raw.slice(c.args[1][0], c.args[1][1]) : "").match(/(["'\`])(?:(?!\\1)[^\\\\]|\\\\.)*\\1/g) || [];
        lines.push([first, ...words].map((w) => w.slice(1, -1)).join(" "));
      }
    }
  }
  return { any, lines };
}
// null when every delete of the script aims at its own temp; else the text of what deletes
function jsScriptDeletes(raw, regs) {
  const code = jsBlank(raw), ctx = jsContext(raw, code), R = JS_REGS(), calls = jsCalls(ctx), cuts = [];
  for (const c of calls) {
    const orig = c.recv ? c.name : ctx.fsNames.get(c.name) || c.name;
    const del = R.DEL_ANY.test(c.name) || (R.DEL_FS.test(orig) && (c.recv ? R.FS_RECV.test(c.recv) || ctx.fsNs.has(c.recv) : ctx.fsNames.has(c.name)));
    if (!del || c.newed) continue;
    const a = c.args[0];
    if (!a || jsValue(ctx, a[0], a[1], 0) !== "temp") return raw.slice(c.s, c.end).replace(/\\s+/g, " ").slice(0, 160);
    cuts.push([c.s, c.end]);
  }
  const runs = jsRuns(ctx, calls);
  const chars = (runs.any ? raw : code).split("");
  for (const [a, b] of cuts) for (let k = a; k < b; k++) if (chars[k] !== "\\n") chars[k] = " ";
  const text = chars.join("");
  const DEL_TEXT = /\\b(?:unlinkSync|rmSync|unlink)\\s*\\(|\\bos\\.(?:remove|unlink)\\s*\\(/;
  for (const t of [text, ...runs.lines]) {
    const m = regs.MASS_DEL.exec(t) || regs.RECURSIVE_DEL.exec(t) || regs.NET_DEL.exec(t) || regs.NET_DEL_M.exec(t) || DEL_TEXT.exec(t) ||
      (t !== text ? /\\bgit\\s+rm\\b(?![^\\n]*--cached)/.exec(t) : null);
    if (m) return (t === text ? "" : t + " : ") + m[0];
  }
  return null;
}
`;
