// Part 9 of the guard.cjs source (guard-gen.ts joins the parts in order): the judge of a command run on another machine (OUTSIDE THE PROJECT 4b).
// Top-level functions only (no const: main() runs before a const here is set); they are hoisted, so the branches above call them.
export const GUARD_SRC_9 = `
// OUTSIDE THE PROJECT 4b (08/12): what a command run on ANOTHER machine changes there. The whole-line test read every word of
// the local line, so a read was blocked for the words of its data - SQL compared with \`>\` (\`WHERE x > 0\`), a sed text
// \`<hidden>/\`, a file \`README.md\`, a unit \`dw-copy-x\`, a local \`touch .allow-outside\` before the ssh: 747 real blocks from
// 23/11 to 08/12, 473 of them reads. An ssh line is now judged on what reaches the other machine - the words after the host,
// read the way the remote shell reads them, and what its stdin brings. The quoted text of a reading command (grep · sed ·
// awk · echo · psql · Get-*) is data; SQL counts where it makes that machine write a file or run a program; code that is not
// shell (python · node) keeps the whole-text test. Tier B, the whole-line test as before: a payload the local shell builds
// (\`$x\`, \`$(...)\`), a script fed from a pipe or from a file this judge cannot read or the line writes first, a RemoteCommand
// option, plink/psexec/winrs, PowerShell remoting.
function REMOTE_REGS() {
  if (REMOTE_REGS.v) return REMOTE_REGS.v;
  const TS = "(?<=^|[\\\\s;&|(){}<>\`\\"'=,!])";
  return (REMOTE_REGS.v = {
    WRAP_ARG: { sudo: /^-[ugCDhprtTU]$/, doas: /^-[uC]$/, env: /^-[uC]$/, nice: /^-n$/, ionice: /^-[cnp]$/, timeout: /^-[sk]$/, xargs: /^-[nIPdLaEs]$/, runuser: /^-[ug]$/ },
    WRAPPERS: /^(sudo|doas|env|command|builtin|nohup|time|nice|ionice|timeout|stdbuf|exec|xargs|runuser|do|then|else|elif|if|while|until|!)$/i,
    // commands whose quoted arguments are data (patterns, text, file names, SQL), never code run on that machine
    DATA: /^(grep|egrep|fgrep|zgrep|rg|echo|printf|cut|tr|sort|uniq|head|tail|wc|cat|tac|less|more|ls|stat|file|du|df|find|test|\\[|date|journalctl|systemctl|jq|curl|findstr|type|basename|dirname|realpath|readlink|column|nl|diff|cmp|md5sum|sha1sum|sha256sum|getent|id|whoami|hostname|uname|uptime|free|ps|pgrep|pidof|ss|netstat|ip|lsof|which|nproc|getfacl|awk|gawk|mawk|sed|(get|select|test|format|measure|convertto|convertfrom|resolve|split|join)-\\w+|where-object|sort-object|group-object|out-string|out-host|out-null|write-output|write-host)$/i,
    CODE: /^(node|nodejs|python|python3|py|perl|ruby|deno|bun)$/i,
    SQL: /^(psql|sqlcmd|osql|mysql|mariadb|sqlite3|invoke-sqlcmd)$/i,
    // they run what comes on their stdin, whatever their arguments
    STDIN_SHELL: /^(su|runuser|chroot|nsenter|unshare|machinectl|script|at|batch|expect|ssh|docker|kubectl|psexec|winrs|wsl)$/i,
    // SQL that makes the machine write a file or run a program (server or client side)
    SQL_MACHINE: /\\\\!|\\\\o(?:ut)?[ \\t]+(?!\\/dev\\/null\\b)\\S|\\\\gx?[ \\t]+(?!\\/dev\\/null\\b)[^\\s;\\\\]|\\\\w[ \\t]+\\S|\\\\copy\\b[^\\n]*?\\bto\\b[ \\t]+(?!(?:stdout|pstdout)\\b)\\S|\\bcopy\\b[^;]*?\\bto\\s+(?:program\\b|E?')|\\bfrom\\s+program\\b|\\blo_export\\b|\\bpg_file_write\\b|\\bxp_cmdshell\\b|\\bsp_OACreate\\b|\\binto\\s+(?:out|dump)file\\b|^[ \\t]*(?:!!|:out\\b|:!!|system\\b|\\.(?:shell|system|output|once|save|backup)\\b)/im,
    PS_REMOTING: /\\b(Invoke-Command|icm)\\b[^\\n]*\\s-(ComputerName|cn|Session|HostName|VMName|ContainerId)\\b|\\bEnter-PSSession\\b|\\betsn\\b|\\bCopy-Item\\b[^\\n]*\\s-ToSession\\b/i,
    // the change patterns of the whole-line test, bounded to a whole token, for text whose data is blanked
    MUTATE: new RegExp([
      "(?<=^|[\\\\s;&|(){}<>\`\\"'=,!]|(?:^|[\\\\s;&|(){}<>\`\\"'=,!])--)(New|Set|Add|Remove|Register|Unregister|Install|Uninstall|Rename|Move|Copy|Clear|Enable|Disable|Start|Stop|Restart|Suspend|Resume|Grant|Revoke|Mount|Dismount|Initialize|Reset|Update|Publish|Expand|Compress)-(?!(Object|TimeSpan|Guid|Variable|PSSession|PSSessionOption|CimSession|CimSessionOption|Location|StrictMode|PSDebug|Sleep|Type|Member|Transcript|Host)\\\\b)[A-Za-z]\\\\w*",
      TS + "(Out-File|Tee-Object|Export-(Csv|Clixml|PfxCertificate|Certificate)|Format-Volume)\\\\b", "-OutFile\\\\b",
      TS + "(?:[^\\\\s;&|(){}<>\`\\"'=]*[\\\\/\\\\\\\\])?(mkdir|md|rmdir|rd|del|erase|rm|mv|cp|move|copy|xcopy|robocopy|touch|tee|chmod|chown|chgrp|ln|truncate|shutdown|reboot|useradd|userdel|usermod)(\\\\.exe)?(?=$|[\\\\s;&|(){}<>\`\\"',])",
      "(?:\\\\[[\\\\w.]*\\\\b(?:File|Directory|FileInfo|DirectoryInfo)\\\\]::|\\\\.)(?:Copy|Move|Delete|CopyTo|MoveTo|CreateDirectory|WriteAllText|WriteAllBytes|WriteAllLines|AppendAllText|AppendAllLines|DownloadFile)\\\\s*\\\\(",
      "\\\\bschtasks(\\\\.exe)?\\\\b[^\\\\n]*\\\\/(create|delete|change|run|end)\\\\b",
      "\\\\bsc(\\\\.exe)?\\\\s+(\\\\\\\\\\\\\\\\\\\\S+\\\\s+)?(create|delete|config|start|stop|pause|failure|sdset)\\\\b",
      "\\\\breg(\\\\.exe)?\\\\s+(add|delete|import|restore|load|unload|copy)\\\\b",
      "\\\\bnet(\\\\.exe)?\\\\s+(user|localgroup|group|share|use)\\\\b[^\\\\n]*\\\\/(add|delete)\\\\b",
      "\\\\bnet(\\\\.exe)?\\\\s+(start|stop)\\\\s+\\\\S",
      "\\\\bsystemctl\\\\s+(enable|disable|mask|unmask|start|stop|restart|reload|daemon-reload|kill)\\\\b",
      "\\\\bservice\\\\s+\\\\S+\\\\s+(start|stop|restart)\\\\b",
      "\\\\bcrontab\\\\s+(-[rei]\\\\b|[^-\\\\s|;&])",
      "\\\\b(apt|apt-get|yum|dnf|zypper|apk|pip|pip3|npm|choco|winget|brew)\\\\s+(install|remove|uninstall|purge|upgrade|add|i)\\\\b",
      "\\\\bsed\\\\s+(-\\\\w*i\\\\b|--in-place)",
      // a redirect into a file (not 2>&1, /dev/null, $null, nul; not >= or a bare number, which a remote shell line never writes to)
      "(?:^|[^\\\\d&<>=-])>{1,2}\\\\s*(?![&=]|\\\\$null\\\\b|\\\\/dev\\\\/null\\\\b|nul\\\\b|\\\\d+(?![\\\\w./\\\\\\\\]))[^\\\\s&|;>]",
    ].join("|"), "i"),
  });
}
function remoteBase(v) { return (String(v).replace(/\\\\/g, "/").split("/").pop() || "").replace(/\\.exe$/i, "").toLowerCase(); }
// A heredoc body is the stdin of the command that opens it, not text of the line: each one is cut out, a marker left.
function remoteCutHeredocs(text) {
  const docs = [];
  const out = String(text).replace(/(?<!<)<<-?[ \\t]*(['"]?)([A-Za-z_]\\w*)\\1([^\\n]*)\\n([\\s\\S]*?)(?:\\n[ \\t]*\\2[ \\t]*(?=\\n|$)|$(?![\\s\\S]))/g,
    (m, q, tag, rest, body) => { docs.push(body); return "<<__HD" + (docs.length - 1) + "__" + rest; });
  return { text: out, docs };
}
// The words of the local line as the local shell hands them to ssh: quotes removed; \`local\` when the local shell expands
// something in the word ($x, $(...), a backtick outside single quotes), so the payload is not literal.
function remoteOuterWords(seg) {
  const out = [];
  let cur = "", raw = "", had = false, local = false, q = null;
  const exp = (i) => seg[i] === "\`" || (seg[i] === "$" && /[A-Za-z_{(0-9?$!#@*-]/.test(seg[i + 1] || ""));
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (q === "'") { raw += c; if (c === "'") q = null; else cur += c; continue; }
    if (q === '"') {
      raw += c;
      if (c === "\\\\" && /[$\`"\\\\\\n]/.test(seg[i + 1] || "")) { cur += seg[++i]; raw += seg[i]; continue; }
      if (c === '"') { q = null; continue; }
      if (exp(i)) local = true;
      cur += c; continue;
    }
    if (c === "\\\\" && i + 1 < seg.length) { cur += seg[++i]; raw += c + seg[i]; had = true; continue; }
    if (c === "'" || c === '"') { q = c; raw += c; had = true; continue; }
    if (/\\s/.test(c)) { if (cur || had) out.push({ t: cur, raw, local }); cur = raw = ""; had = local = false; continue; }
    if (exp(i)) local = true;
    cur += c; raw += c;
  }
  if (q) return null;
  if (cur || had) out.push({ t: cur, raw, local });
  return out;
}
// A runner found inside $( ... ) or ( ... ): its words end at the bracket that closes the group.
function remoteCutAtClose(s) {
  let d = 0, q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q && s[i - 1] !== "\\\\") q = null; continue; }
    if (c === "'" || c === '"') q = c;
    else if (c === "(") d++;
    else if (c === ")" && --d < 0) return s.slice(0, i);
  }
  return s;
}
// ssh [options] host [options] [command ...] (OpenSSH reads options again after the host): the command words, joined as ssh
// joins them for the remote shell; local redirects dropped. null = not readable on its own.
function remoteSshPayload(seg) {
  if (/@['"]/.test(seg)) return null;
  const w = remoteOuterWords(remoteCutAtClose(seg));
  if (!w) return null;
  let i = w.findIndex((x) => /^(.*[\\/\\\\])?ssh(\\.exe)?$/i.test(x.t));
  if (i < 0) return null;
  i++;
  let bad = false;
  const opts = () => {
    while (i < w.length && /^-./.test(w[i].t)) {
      const t = w[i++].t;
      if (t === "--") return;
      for (let k = 1; k < t.length; k++) {
        if (!"BbcDEeFIiJLlmOopQRSWw".includes(t[k])) continue;
        const val = k < t.length - 1 ? t.slice(k + 1) : ((w[i++] || {}).t || "");
        if (t[k] === "o" && /^\\s*(RemoteCommand|LocalCommand|PermitLocalCommand|ProxyCommand)\\b/i.test(val)) bad = true;
        break;
      }
    }
  };
  opts();
  if (i >= w.length) return bad ? null : { words: [] };
  i++;
  opts();
  if (bad) return null;
  const words = [];
  for (; i < w.length; i++) {
    if (/^(\\d*|&|\\*)?[<>]/.test(w[i].raw)) { if (/^(\\d*|&|\\*)?(>>?|<|>\\|)$/.test(w[i].raw)) i++; continue; }
    words.push(w[i]);
  }
  return { words };
}
// The command word of a remote segment, past assignments, wrappers and the wrappers' own options.
function remoteWordOf(words) {
  const R = REMOTE_REGS();
  let wrap = null;
  for (let i = 0; i < words.length; i++) {
    const t = words[i];
    if (/^[A-Za-z_]\\w*=/.test(t)) continue;
    if (wrap && /^-/.test(t)) { if (t === "--") { wrap = null; continue; } if (R.WRAP_ARG[wrap] && R.WRAP_ARG[wrap].test(t)) i++; continue; }
    if (wrap === "timeout" && /^\\d/.test(t)) { wrap = null; continue; }
    const name = remoteBase(t);
    if (R.WRAPPERS.test(name)) { wrap = name; continue; }
    return name;
  }
  return "";
}
// Tokens of shell text: quoted strings, separators, words, with their places, so data can be blanked in place.
function remoteScan(text) {
  const toks = [];
  const amp = (j) => text[j] === "&" && text[j - 1] !== ">" && text[j + 1] !== ">";
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== c) { if (c === '"' && text[j] === "\\\\") j++; j++; }
      toks.push({ k: "q", s: i, e: Math.min(j + 1, text.length), v: text.slice(i + 1, j), dq: c === '"' });
      i = j + 1; continue;
    }
    if (/[;|\\n(){}\`]/.test(c) || amp(i)) { toks.push({ k: "sep", s: i, e: i + 1, v: c }); i++; continue; }
    if (/\\s/.test(c)) { i++; continue; }
    let j = i;
    while (j < text.length && !/[\\s;|\\n(){}\`'"]/.test(text[j]) && !amp(j)) { if (text[j] === "\\\\") j++; j++; }
    toks.push({ k: "w", s: i, e: j, v: text.slice(i, j) }); i = j;
  }
  const segs = [[]];
  for (const t of toks) { if (t.k === "sep") segs.push([]); else segs[segs.length - 1].push(t); }
  return segs.filter((s) => s.length);
}
// What a command does with its stdin: runs it as shell, runs it as code, runs it as SQL, or takes it as data.
function remoteStdinKind(text) {
  const R = REMOTE_REGS();
  const kinds = remoteScan(remoteCutHeredocs(text).text).map((seg) => {
    const words = seg.map((t) => t.v);
    // any word, not only the command word: a wrapper this judge does not know (systemd-run, flock) still hands stdin on
    if (words.some((v) => R.STDIN_SHELL.test(remoteBase(v)))) return 3;
    const at = words.findIndex((v) => SEG_INTERP.test(remoteBase(v)));
    if (at < 0) return words.some((v) => R.SQL.test(remoteBase(v))) ? 1 : remoteWordOf(words) ? 0 : 3;
    // an interpreter runs its stdin with \`-\` (\`-s\` for a shell), or with no script and no inline code
    const rest = words.slice(at + 1), shell = !R.CODE.test(remoteBase(words[at]));
    const fromStdin = rest.some((v) => v === "-" || (shell && v === "-s")) ||
      !rest.some((v) => /^(-c|-e|--eval|-p|--print|-command|-encodedcommand|-ec|-file|-m|\\/c|\\/k)$/i.test(v) || !/^-/.test(v));
    return fromStdin ? (shell ? 3 : 2) : 0;
  });
  return ["data", "sql", "code", "shell"][kinds.length ? Math.max(...kinds) : 3];
}
function remoteJudgeAs(kind, text, depth, OLD) {
  if (kind === "shell") return remoteShellChange(text, depth + 1, OLD);
  const m = kind === "code" ? OLD.exec(remoteCode(text)) : kind === "sql" ? REMOTE_REGS().SQL_MACHINE.exec(text) : null;
  return m ? m[0] || "(change)" : null;
}
// Shell text run on the other machine: the change it makes, or null when it only reads.
function remoteShellChange(text, depth, OLD) {
  if (depth > 4) return "(nested too deep)";
  const R = REMOTE_REGS();
  const { text: flat, docs } = remoteCutHeredocs(text);
  const blank = [];
  for (const seg of remoteScan(flat)) {
    const words = seg.map((t) => t.v), w = remoteWordOf(words), whole = flat.slice(seg[0].s, seg[seg.length - 1].e);
    for (const t of seg) {
      const hd = t.k === "w" && /<<__HD(\\d+)__/.exec(t.v);
      const r = hd && remoteJudgeAs(remoteStdinKind(whole), docs[+hd[1]], depth, OLD);
      if (r) return r;
    }
    if (words.some((v) => R.CODE.test(remoteBase(v)))) { const m = OLD.exec(remoteCode(whole)); if (m) return m[0] || "(change)"; continue; }
    const sql = R.SQL.test(w);
    if (!sql && !(R.DATA.test(w) && !(w === "find" && words.some((v) => /^-(exec|execdir|ok|okdir)$/.test(v))))) continue;
    for (const t of seg) {
      if (t.k !== "q" || /[<>]\\s*$/.test(flat.slice(0, t.s))) continue; // a redirect target stays
      if (t.dq && /\\$\\(|\`/.test(t.v)) continue; // a substitution in double quotes runs
      if (w === "sed" && /(?:^|[;{}\\n])\\s*[0-9,$]*\\s*[wWe](?:\\s|$)|\\/[gpIiMm0-9]*[wWe](?:\\s|$)/.test(t.v)) continue;
      if (/^(awk|gawk|mawk)$/.test(w) && /\\bsystem\\s*\\(|\\bprint[f]?\\b[^;}\\n]*?[>|]|\\|\\s*getline/.test(t.v)) continue;
      if (sql && R.SQL_MACHINE.test(t.v)) return "(SQL that writes a file or runs a program)";
      blank.push([t.s, t.e]);
    }
  }
  const chars = flat.split("");
  for (const [s, e] of blank) for (let k = s; k < e; k++) chars[k] = " ";
  const judged = chars.join("").replace(/\\$?\\(\\((?:[^()]|\\([^()]*\\))*\\)\\)|\\[\\[[^\\]]*\\]\\]/g, (m) => " ".repeat(m.length));
  const m = R.MUTATE.exec(judged);
  return m ? m[0] || "(change)" : null;
}
// The judge of a local line that runs something on another machine. \`seen\` (optional) collects the texts judged.
function remoteJudge(cmd, OLD, readFile, seen) {
  const R = REMOTE_REGS();
  if (R.PS_REMOTING.test(cmd)) return { tier: "B", why: "PowerShell remoting" };
  const { text: flat, docs } = remoteCutHeredocs(cmd);
  const named = literalExpander(stripMessages(cmd)); // the file a variable of the line names
  let segs = [], cur = "", q = null, op = "";
  for (let i = 0; i < flat.length; i++) {
    const c = flat[i];
    if (q) { cur += c; if (c === q && flat[i - 1] !== "\\\\") q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    const two = flat.slice(i, i + 2);
    if (two === "&&" || two === "||") { segs.push({ s: cur, op }); cur = ""; op = two; i++; continue; }
    if (c === ";" || c === "\\n" || c === "&" || c === "|") { segs.push({ s: cur, op }); cur = ""; op = c; continue; }
    cur += c;
  }
  segs.push({ s: cur, op });
  segs = segs.filter((x) => x.s.trim());
  let found = false;
  for (let k = 0; k < segs.length; k++) {
    const hit = [segs[k].s, ...subSegs(segs[k].s)].find((x) => /^(ssh|plink|psexec|psexec64|paexec|winrs)(\\.exe)?$/.test(cmdWordOf(x)));
    if (!hit) continue;
    found = true;
    if (cmdWordOf(hit) !== "ssh") return { tier: "B", why: "runner" };
    const p = remoteSshPayload(hit);
    // what the whole-line test is left with: the ssh itself and what the line gives its variables, not the line's own local work
    // (23/12: a local redirect, a mkdir or an awk comparison beside a read-only ssh was taken for a change over there)
    const about = [p ? p.words.map((x) => x.t).join(" ") : hit, ...segs.map((x) => x.s).filter((x) => /^\\s*(?:export\\s+)?[A-Za-z_]\\w*=/.test(x))];
    // a PowerShell line builds its payload in variables and here-strings: all of it is looked at
    const ps = /(?:^|[\\n;])\\s*\\$[\\w:]+\\s*[-+]?=/.test(cmd);
    if (!p || p.words.some((x) => x.local)) { const e = encodedScript(about.join("\\n"), named, readFile, OLD); if (e && !e.why) continue; return e || { tier: "B", why: p ? "local expansion" : "unreadable", text: ps ? "" : about.join("\\n") }; }
    const payload = p.words.map((x) => x.t).join(" ");
    if (seen) seen.push(payload);
    const r = remoteShellChange(payload, 0, OLD);
    if (r) return { tier: "A", why: r };
    // its stdin: a heredoc on the ssh segment, a file after <, or what a pipe brings
    const kind = payload.trim() ? remoteStdinKind(payload) : "shell", runs = kind === "shell" || kind === "code";
    const ins = [];
    const hd = /<<__HD(\\d+)__/.exec(hit);
    if (hd) ins.push(docs[+hd[1]]);
    // the redirect of the local line: a "<" inside the remote command's quotes is that machine's own, /dev/null gives nothing
    const lt = /(?<!<)<(?!<)\\s*(["']?)([^\\s"'|;&<>]+)\\1/.exec(hit.replace(/<<__HD\\d+__/g, "").replace(/(<\\s*)?("(?:[^"\\\\]|\\\\.)*"|'[^']*')/g, (m, at) => (at ? m : " ")));
    if (lt && !DEVICE_OK.test(lt[2])) {
      const wrote = docs.length ? flat.split(lt[2]).slice(1).map((x) => /^["']?\\s*<<__HD(\\d+)__/.exec(x)).find(Boolean) : null; // cat > f <<EOF ... ; ssh host python - < f
      const file = named(lt[2]), text = wrote ? docs[+wrote[1]] : /[$\`(]/.test(file) ? "" : readFile(file);
      // a script run from a file this judge cannot read, or one the same line writes first: the whole line decides
      const takes = /(?:^|[\\s;&|"'])(?:\\S*[\\/\\\\])?(?:bash|sh|zsh|dash|python3?|node|perl|ruby|powershell|pwsh)(?:\\.exe)?["']?(?:\\s+-\\S+)*?(?:\\s+-s?(?=["'\\s]|$)|\\s*$)/.test(payload); // bash -s, python -
      if (runs && !text) return takes ? { tier: "A", why: "a script this guard cannot read" } : { tier: "B", why: "script not readable", text: about.join("\\n") };
      if (runs && !wrote && flat.split(lt[2]).length > 2) return { tier: "B", why: "script not readable", text: [...about, ...segs.map((x) => x.s).filter((x) => x.includes(lt[2])), remoteCode(text)].join("\\n") };
      ins.push(text);
    }
    if (segs[k].op === "|") {
      const from = segs[k - 1].s, hdp = /^cat$/.test(cmdWordOf(from)) && /<<__HD(\\d+)__/.exec(from); // cat <<EOF | ssh host python -
      if (runs && !hdp) return { tier: "B", why: "script from a pipe" };
      if (hdp) ins.push(docs[+hdp[1]]);
      for (let b = k; b > 0 && segs[b].op === "|"; b--) {
        const prod = segs[b - 1].s;
        ins.push(prod);
        if (/^(get-content|gc|cat|type)$/.test(cmdWordOf(prod))) for (const f of shellWords(prod).slice(1).filter((t) => t && !t.startsWith("-"))) ins.push(readFile(f));
      }
    }
    for (const text of ins) {
      if (!text) continue;
      if (seen) seen.push(text);
      const r2 = remoteJudgeAs(kind, text, 0, OLD);
      if (r2) return { tier: "A", why: "stdin: " + r2 };
    }
  }
  // the ssh stands in a heredoc: a script this line writes for later. It is judged as a line of its own
  if (!found) for (const d of docs) {
    const r = /\\b(?:ssh|plink|psexec(?:64)?|paexec|winrs)\\b/.test(d) ? remoteJudge(d, OLD, readFile, seen) : null;
    if (r && r.why !== "no ssh segment") { found = true; if (r.tier === "B" || r.why) return r; }
  }
  return found ? { tier: "A", why: null } : { tier: "B", why: "no ssh segment" };
}

// Code (python, node) for the change patterns of the whole-line test: its > and >= compare numbers, they redirect nothing - unless it
// runs a shell (23/12: 10 of the 23 calls the new word reader stopped were read-only SQL with "SaleDate >= ..." in it).
function remoteCode(text) {
  return /\\bsubprocess\\b|\\bos\\.(?:system|popen)\\b|\\bchild_process\\b|\\bexec(?:Sync|File|FileSync)?\\s*\\(|\\bspawn(?:Sync)?\\s*\\(|\\bPopen\\b/.test(text) ? text : String(text).replace(/[=-]>|>{1,2}=?/g, " ");
}
`;
