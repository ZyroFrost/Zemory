// The files a Bash / PowerShell command writes, for the law hooks that judge what is written (04/12 audit: they judged the
// file tools only, so a redirect, a heredoc, sed -i or Set-Content wrote what a Write would have been blocked for).
// Prepended to a hook that needs it, like VI_JUDGE. edits() gives the file tools' edit() result, else one entry per file
// the command writes: { tool: "Shell", how, mode, abs, rel, added, removed, before, exists, newLines, ps, raw, noNewline,
// fromValue, cr }.
// mode: "append" · "replace" (the whole file) · "inplace" (an edit of the file; added = the replacement text) · "copy"
// (added = the source file) · "fetch" (the text is not known). A path holding an unknown variable is skipped.
export const SHELL_WRITES = String.raw`
function shNorm(p) {
  let s = String(p || "");
  if (process.platform === "win32") s = s.replace(/^\/([a-zA-Z])(\/|$)/, "$1:/");
  if (/^~(\/|\\|$)/.test(s)) s = (process.env.USERPROFILE || process.env.HOME || "~") + s.slice(1);
  return s;
}
function shUnquote(t) {
  if (/^@'[\s\S]*'@$/.test(t)) return t.slice(2, -2).replace(/^\r?\n/, "").replace(/\r?\n$/, "");
  if (/^@"[\s\S]*"@$/.test(t)) return t.slice(2, -2).replace(/^\r?\n/, "").replace(/\r?\n$/, "");
  let out = "", q = "";
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q === "'") { if (c === "'") { if (t[i + 1] === "'") { out += "'"; i++; } else q = ""; } else out += c; continue; }
    if (q === '"') { if (c === "\\" && /["\\$]/.test(t[i + 1] || "")) { out += t[++i]; continue; } if (c === '"') q = ""; else out += c; continue; }
    if (c === "'" || c === '"') { q = c; continue; }
    out += c;
  }
  return out;
}
// Splits outside quotes: statements on newline ; && || (and a lone &), each statement into pipeline stages on |, each
// stage into raw tokens (quotes kept, so a token can still be told literal from bare).
function shParse(cmd) {
  const stmts = [];
  let stages = [], toks = [], cur = "", q = "";
  const endTok = () => { if (cur) toks.push(cur); cur = ""; };
  const endStage = () => { endTok(); if (toks.length) stages.push(toks); toks = []; };
  const endStmt = () => { endStage(); if (stages.length) stmts.push(stages); stages = []; };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) {
      cur += c;
      if (q === "@'" && c === "@" && cmd[i - 1] === "'") q = "";
      else if (q === '@"' && c === "@" && cmd[i - 1] === '"') q = "";
      else if ((q === "'" || q === '"') && c === q && !(q === '"' && cmd[i - 1] === "\\" && cmd[i - 2] !== "\\")) q = "";
      continue;
    }
    if (c === "@" && (cmd[i + 1] === "'" || cmd[i + 1] === '"') && !cur) { q = "@" + cmd[i + 1]; cur += c + cmd[i + 1]; i++; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === "\n" || c === ";") { endStmt(); continue; }
    if ((c === "&" && cmd[i + 1] === "&") || (c === "|" && cmd[i + 1] === "|")) { endStmt(); i++; continue; }
    if (c === "&" && cmd[i - 1] !== ">" && cmd[i + 1] !== ">" && !/\d/.test(cmd[i + 1] || "")) { endStmt(); continue; }
    if (c === "|") { endStage(); continue; }
    if (c === "(" && !cur) { continue; }
    if (c === ")" && cur && !cur.includes("(")) { endTok(); continue; }
    if (/\s/.test(c)) { endTok(); continue; }
    cur += c;
  }
  endStmt();
  return stmts;
}
function shellWrites(cmd, cwd, tool) {
  const out = [];
  // heredocs first: the body is the stdin of its line, and never parsed as commands
  const docs = [];
  const lines = String(cmd).split(/\r?\n/);
  const kept = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const m = /<<-?\s*(['"]?)([A-Za-z_][\w-]*)\1/.exec(line);
    if (m) {
      const body = [];
      let j = i + 1;
      for (; j < lines.length && lines[j].trim() !== m[2]; j++) body.push(lines[j]);
      docs.push(body.join("\n") + "\n");
      line = line.slice(0, m.index) + " \u0001H" + (docs.length - 1) + " " + line.slice(m.index + m[0].length);
      i = j;
    }
    kept.push(line);
  }
  const vars = {};
  for (const m of String(cmd).matchAll(/(?:^|[\s;&|(])\$?([A-Za-z_]\w*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s;&|'"()]+))/g)) vars[m[1]] = m[2] ?? m[3] ?? m[4] ?? "";
  const sub = (s) => s.replace(/\$\{?(?:env:)?([A-Za-z_]\w*)\}?/g, (all, n) => (n in vars ? vars[n] : all));
  const val = (t) => sub(shUnquote(t));
  const isOpt = (t) => /^--?[A-Za-z]/.test(t);
  let base = cwd;
  const at = (p) => path.resolve(base, shNorm(p));
  const readText = (p) => { try { const a = at(p); const st = fs.statSync(a); return st.isFile() && st.size < 512 * 1024 ? fs.readFileSync(a, "utf8") : ""; } catch { return ""; } };
  const push = (p, text, mode, how, extra) => {
    const v = val(p);
    if (!v || v.includes("$") || /^(\/dev\/null|nul|\$null|&\d)$/i.test(v) || v.startsWith("\u0001")) return;
    out.push(Object.assign({ abs: at(v), text: String(text || ""), mode, how }, extra || {}));
  };
  const optVal = (toks, names) => { for (let i = 1; i < toks.length - 1; i++) if (names.test(toks[i])) return toks[i + 1]; return null; };
  const VALUE_OPTS = /^-(value|encoding|path|literalpath|filepath|width|delimiter|stream|itemtype|name|destination|outfile|o|output|uri|method|headers?|body|credential)$/i;
  const positional = (toks) => {
    const pos = [];
    for (let i = 1; i < toks.length; i++) {
      const t = toks[i];
      if (/^\d?>>?/.test(t) || t.startsWith("\u0001")) { if (/^\d?>>?$/.test(t)) i++; continue; }
      if (isOpt(t)) { if (VALUE_OPTS.test(t) && !/[:=]/.test(t)) i++; continue; }
      pos.push(t);
    }
    return pos;
  };
  for (const stages of shParse(kept.join("\n"))) {
    let stdin = "", readsFrom = null, raw = false;
    const whole = stages.map((s) => s.join(" ")).join(" | ");
    const replaced = [...whole.matchAll(/-replace\s+(?:"[^"]*"|'[^']*'|\S+)\s*,\s*("[^"]*"|'[^']*'|[^\s|)]+)/gi)].map((m) => val(m[1])).join("\n");
    // the PowerShell tool runs every line in PowerShell (07/12: its "z" > f, with no cmdlet, was taken for a Bash redirect);
    // elsewhere a cmdlet names PowerShell as a word of the command, not inside quotes (07/12: printf '... Set-Content ...' > f
    // in Bash was judged as PowerShell's redirect, which writes CRLF)
    const ps = tool === "PowerShell" || /\b(Set-Content|Add-Content|Out-File|Get-Content|Write-Output|ForEach-Object|-replace)\b/i.test(
      stages.map((s) => s.filter((t) => !/^["'@]/.test(t)).join(" ")).join(" | "));
    for (const toks of stages) {
      const w0 = val(toks[0] || "").toLowerCase().replace(/\.exe$/, "");
      const doc = toks.find((t) => t.startsWith("\u0001H"));
      // what this stage prints, as far as it can be known
      let text = "";
      if (doc) text = docs[Number(doc.slice(2))] || "";
      else if (/^(echo|write-output|write-host|printf)$/.test(w0)) {
        const args = positional(toks).map(val);
        text = (w0 === "printf" ? (args[0] || "").replace(/\\n/g, "\n") : args.filter((a) => a !== "-e" && a !== "-n").join(" ")) + "\n";
      } else if (/^(get-content|gc|cat|type)$/.test(w0)) {
        const f = optVal(toks, /^-(path|literalpath)$/i) || positional(toks)[0];
        if (f) { readsFrom = at(val(f)); text = readText(f); }
        if (toks.some((t) => /^-raw$/i.test(t))) raw = true;
      } else if (/^["'@]/.test(toks[0] || "") && toks.length === 1) text = val(toks[0]) + "\n";
      else if (/^(cd|set-location|sl|pushd|chdir)$/.test(w0) && toks[1]) { base = at(val(toks[1])); stdin = ""; continue; }
      // redirects
      for (let i = 0; i < toks.length; i++) {
        const m = /^(\d|&)?(>>?)(.*)$/.exec(toks[i]);
        if (!m || m[1] === "2") continue;
        const target = m[3] || toks[i + 1];
        if (!target || /^&\d$/.test(target)) continue;
        push(target, text, m[2] === ">>" ? "append" : readsFrom && readsFrom === at(val(target)) ? "inplace" : "replace", "redirect", { ps });
      }
      if (/^(set-content|add-content|ac|out-file|tee-object|tee)$/.test(w0)) {
        const pos = positional(toks);
        const target = optVal(toks, /^-(path|literalpath|filepath)$/i) || pos[0];
        const v = optVal(toks, /^-value$/i) || (/^(set-content|add-content|ac)$/.test(w0) && !optVal(toks, /^-(path|literalpath)$/i) ? pos[1] : null);
        const append = /^(add-content|ac)$/.test(w0) || toks.some((t) => /^(-a|-append|--append)$/i.test(t));
        if (target) {
          const self = readsFrom && readsFrom === at(val(target));
          // fromValue: the text is the command's own -Value; cr: that command spells a CR (backtick-r · [char]13 · NewLine)
          push(target, self ? replaced : v ? val(v) + "\n" : stdin, append ? "append" : self ? "inplace" : "replace", w0,
            { ps: tool === "PowerShell" || w0 !== "tee", raw, noNewline: toks.some((t) => /^-nonewline$/i.test(t)), fromValue: !!v,
              cr: /\x60r|\[char\]\s*(?:13|0x0*d)\b|\bNewLine\b/i.test(toks.join(" ")) }); // \b: not the -NoNewline switch itself
        }
      } else if (/^(sed|gsed|perl)$/.test(w0) && toks.some((t) => /^-[a-zA-Z]*i/.test(t) || /^--in-place/.test(t))) {
        const pos = positional(toks);
        const hasE = toks.some((t) => t === "-e");
        const script = hasE ? val(optVal(toks, /^-e$/) || "") : val(pos[0] || "");
        const files = hasE ? pos.filter((t) => val(t) !== script) : pos.slice(1);
        const rep = [...script.matchAll(/s(.)(?:\\.|(?!\1).)*\1((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]).join("\n");
        for (const f of files) push(f, rep, "inplace", w0);
      } else if (/^(unix2dos|dos2unix)$/.test(w0)) {
        for (const f of positional(toks)) push(f, "", "inplace", w0);
      } else if (/^(cp|copy|copy-item|cpi|mv|move|move-item|mi|install|xcopy|robocopy)$/.test(w0)) {
        const pos = positional(toks);
        const dest = optVal(toks, /^-destination$/i) || (pos.length > 1 ? pos[pos.length - 1] : null);
        const src = optVal(toks, /^-(path|literalpath)$/i) || pos[0];
        if (dest && src) {
          let d = val(dest);
          try { if (fs.statSync(at(d)).isDirectory()) d = path.join(d, path.basename(val(src))); } catch {}
          push(JSON.stringify(d), readText(src), "copy", w0);
        }
      } else if (/^(curl|wget|invoke-webrequest|iwr|invoke-restmethod|irm|start-bitstransfer)$/.test(w0)) {
        const t = optVal(toks, /^(-o|--output|-O|--output-document|-outfile|-destination)$/i);
        if (t && t !== "-") push(t, "", "fetch", w0);
      } else if (/^(touch|new-item|ni)$/.test(w0) && !toks.some((t) => /^directory$/i.test(val(t)))) {
        let p = optVal(toks, /^-path$/i) || positional(toks)[0];
        const name = optVal(toks, /^-name$/i);
        if (p && name) p = JSON.stringify(path.join(val(p), val(name)));
        if (p) push(p, val(optVal(toks, /^-value$/i) || ""), "replace", w0);
      }
      for (const m of toks.join(" ").matchAll(/\[(?:System\.)?IO\.File\]::(Write|Append)All(?:Text|Lines|Bytes)\(\s*("[^"]*"|'[^']*'|\$\w+)\s*,\s*("[^"]*"|'[^']*')?/gi)) {
        push(m[2], m[3] ? val(m[3]) : "", m[1].toLowerCase() === "append" ? "append" : "replace", "IO.File", { ps: true });
      }
      stdin = text || (readsFrom ? readText(readsFrom) : "");
    }
  }
  return out;
}
// The file tools' edit(), else the files a shell command writes (inside the repo), each shaped like edit().
function edits(payload, root) {
  const e = edit(payload, root);
  if (e) return [e];
  const ti = payload.tool_input || {};
  if (typeof ti.command !== "string" || !ti.command) return [];
  const out = [];
  let list = [];
  try { list = shellWrites(ti.command, payload.cwd || root, payload.tool_name); } catch { list = []; }
  for (const w of list) {
    const rel = relOf(root, w.abs);
    if (!inside(rel)) continue;
    let exists = false, before = "";
    try { exists = fs.statSync(w.abs).isFile(); } catch { exists = false; }
    if (exists) { try { before = fs.readFileSync(w.abs, "utf8"); } catch { before = ""; } }
    const added = w.text, removed = w.mode === "replace" || w.mode === "copy" ? before : "";
    // the lines added that were not there before (a multiset of trimmed lines, as edit() counts them)
    const had = new Map();
    removed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((k) => had.set(k, (had.get(k) || 0) + 1));
    const newLines = added.split(/\r?\n/).filter((l) => {
      const k = l.trim(), n = had.get(k) || 0;
      if (!k) return false;
      if (n > 0) { had.set(k, n - 1); return false; }
      return true;
    });
    out.push({ tool: "Shell", how: w.how, mode: w.mode, abs: w.abs, rel, added, removed, before, exists, newLines,
      ps: !!w.ps, raw: !!w.raw, noNewline: !!w.noNewline, fromValue: !!w.fromValue, cr: !!w.cr });
  }
  return out;
}
`;
