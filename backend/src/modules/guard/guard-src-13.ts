// Part 2b of the guard.cjs source: how a line is cut into segments and words, and what git's own words look like. It stands between parts 2 and 3
// (guard-gen.ts joins them in that order); cut from part 2 on 23/12, which had passed 300 lines.
export const GUARD_SRC_13 = `// Split a segment into words the way a shell would for quoting (quotes removed, spaces inside them kept),
// so \`"C:/Program Files/x"\` stays ONE path.
function shellWords(seg) {
  const out = [];
  let cur = "";
  let q = null;
  let had = false;
  for (const c of seg) {
    if (q) { if (c === q) q = null; else cur += c; continue; }
    if (c === '"' || c === "'") { q = c; had = true; continue; }
    if (/\\s/.test(c)) { if (cur || had) out.push(cur); cur = ""; had = false; continue; }
    cur += c;
  }
  if (cur || had) out.push(cur);
  return out;
}

// \`.\` / \`(local)\` / \`127.0.0.1\` / \`localhost\` are one machine; \`tcp:\` and \`,1433\` are transport, not identity.
function normServer(raw) {
  let s = String(raw || "").trim().replace(/^["']|["']$/g, "").replace(/\\\\+/g, "\\\\").toLowerCase();
  s = s.replace(/^(tcp|np|lpc):/, "").replace(/,\\s*\\d+$/, "");
  const cut = s.indexOf("\\\\");
  const host = cut < 0 ? s : s.slice(0, cut);
  const inst = cut < 0 ? "" : s.slice(cut);
  return (/^(\\.|\\(local\\)|localhost|127\\.0\\.0\\.1)$/.test(host) ? "localhost" : host) + inst;
}

// Target servers written out in the command: \`sqlcmd -S x\` / \`-Sx\` (case-sensitive: \`-s\` is sqlcmd's column
// separator), \`Invoke-Sqlcmd -ServerInstance x\`, and \`Server=x\` / \`Data Source=x\` in a connection string.
function sqlTargets(cmd, segs) {
  const out = [];
  const interp = segs.some((s) => SEG_INTERP.test(cmdWordOf(s)));
  const zones = interp && /\\b(sqlcmd|osql|bcp)\\b/i.test(cmd) ? [cmd] : segs.filter((s) => /^(sqlcmd|osql|bcp)$/.test(cmdWordOf(s)));
  let m;
  for (const z of zones) {
    const re = /(?:^|\\s)-S(?![A-Za-z]*Instance)\\s*("[^"]*"|'[^']*'|[^\\s"';|&]+)/g;
    while ((m = re.exec(z))) out.push(m[1]);
  }
  const re2 = /-ServerInstance\\s+("[^"]*"|'[^']*'|[^\\s"';|&]+)/gi;
  while ((m = re2.exec(cmd))) out.push(m[1]);
  const re3 = /\\b(?:Server|Data\\s+Source)\\s*=\\s*["']?([^;"'\\s]+)/gi;
  while ((m = re3.exec(cmd))) out.push(m[1]);
  return out.map(normServer).filter(Boolean);
}

// Drop ONLY the payload of -m/--message and heredocs (where false positives are born), keeping the rest intact.
// Dropping EVERY quoted string was a measured hole: a command wrapped in bash -c "..." was wiped clean =>
// the guard saw nothing => every layer-1 rule went silent.
function stripMessages(cmd) {
  let out = cmd.replace(/(?:-m|--message=?)\\s*(['"])[\\s\\S]*?\\1/g, " -m MSG ");
  out = out.replace(/<<-?\\s*(['"]?)(\\w+)\\1[\\s\\S]*?^\\2/gm, " HEREDOC ");
  // a quoted program is its name: "C:/Program Files/Git/cmd/git.exe" push is git push (23/12: it passed)
  return out.replace(/(^|[\\n;&|({]\\s*)(["'])(?:[^"'\\n]*[\\\\/])?([\\w.-]+?)(?:\\.exe)?\\2(?=\\s|$)/gi, "$1$3");
}

// Read \`git\` as A COMMAND, not as a fragment of a path (fixed 2026-08-20, prompted by
// the PBI repo report plus a reproduction: \`cat .git/hooks/pre-push\` was read as "git push" => BLOCKED WRONGLY
// right when someone follows the \`hook guard\` instructions):
//   (?<!\\.)  — \`git\` after a dot is a path or a name (\`.git/hooks\` · \`repo.git\`), not the command
//   (?![\\\\/]) — \`git\` glued to \`/\` or \`\\\` is a path carrying on (\`.git/hooks/...\`)
// Van bat du 8 ca do 2026-08-20: \`git push\` · \`cd x && git push\` · \`/usr/bin/git push\` ·
// \`sudo git push\` · \`env A=1 git push\`. Do NOT use "first token of the line" — the last three cases would slip.
// \`git.exe\` is git too (04/12: \`git.exe push\` passed).
const GIT_CMD = "(?<!\\\\.)\\\\bgit\\\\b(?:\\\\.exe\\\\b)?(?![\\\\\\\\/])";
const GIT_WORD = /^git(\\.exe)?$/;
// global options between \`git\` and its subcommand: \`git -C . reset --hard\` is a reset (04/12)
const GIT_OPTS = "(?:\\\\s+(?:-[Cc]\\\\s+\\\\S+|--?[\\\\w-]+(?:=\\\\S+)?))*\\\\s+";
// \`push\` must be ONE ARGUMENT, not a fragment of a longer name (and, measured 2026-08-22 by this very
// session): \`\\\\bpush\\\\b\` also matches a token INSIDE a file name because \`-\` and \`.\` are non-word characters, so
// \`git check-ignore -v docs/hooks/.allow-push\` was blocked as a real push command — that is, the very
// even the command that INSPECTS THE FLAG could not run. Requiring whitespace right before \`push\` catches only \`push\` in its real sense.
// \`push\` must also be git's SUBCOMMAND: only global options may stand between (\`git -C dir push\` · \`git --no-pager push\`).
// \`git stash push\` is a stash, not a push - it was blocked as one (2026-10-17).
// \`git subtree push\` pushes too (04/12).
const PUSH_ARG = "(?:\\\\s+(?:-[Cc]\\\\s+\\\\S+|--?[\\\\w-]+(?:=\\\\S+)?))*\\\\s+(?:subtree\\\\b[^\\\\n;|&]*?\\\\s)?push\\\\b";

// ── COMMAND POSITION: match a TOKEN where a command belongs, not a string anywhere ─────
//
// Hole measured 2026-08-26 (hit three times in ONE real working session): the guard only scanned STRINGS, so a
// command name sitting inside a piece of PROSE was blocked too:
//     echo "=== git remote (not pushed) ==="   -> blocked by the git push rule
//     echo "trying rm -rf"                     -> blocked by the recursive delete rule
// Blocking wrongly leads straight to "a noisy gate is an ignored gate" (rule 7, .claude/skills/harness-audit).
//
// The fix: split the line into SEGMENTS (outside quotes), read each segment's FIRST WORD as its
// command name, then scan only the segments where that name really IS the command. \`echo\` is never \`git\`.
//
// 🔴 MANDATORY EXCEPTION - INTERPRETERS: \`bash -c "…"\` · \`node -e "…"\` · \`python -c "…"\` carry
// the quoted content IS the real command. On meeting an interpreter (in ANY segment, including the last one in
// a pipe such as \`echo x | bash\`) we go back to scanning the WHOLE line as before - blocking wrongly beats a hole.
// A shell keyword before a command is a wrapper too (07/12: \`for d in x; do rm -rf "$d"; done\` passed, its word was \`do\`).
const SEG_WRAPPER = /^(sudo|doas|env|command|nohup|time|nice|exec|do|then|else|elif|if|while|until|!|timeout|stdbuf|setsid|ionice|winpty)$/i;
const SEG_INTERP = /^(bash|sh|zsh|dash|ksh|pwsh|powershell|cmd|node|nodejs|python|python3|py|perl|ruby|deno|bun)$/i;

// Split on ; | & and newlines, BUT ignore a separator that sits inside quotes.
function splitSegments(cmd) {
  const out = [];
  let cur = "";
  let q = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) {
      cur += c;
      if (c === q && cmd[i - 1] !== "\\\\") q = null;
      continue;
    }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === ";" || c === "\\n" || c === "&" || c === "|") { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  out.push(cur);
  return out.filter((s) => s.trim());
}


// The folder a command leaves the shell in: a cd / Set-Location / pushd moves it, anything else does not.
function cdTo(seg, base, expand) {
  const m = /^\\s*(?:cd|set-location|sl|pushd|push-location|chdir)\\s+(?:-path\\s+|-literalpath\\s+)?("[^"]+"|'[^']+'|\\S+)/i.exec(seg);
  if (!m) return base;
  let d = expand(m[1].replace(/^["']|["']$/g, ""));
  if (process.platform === "win32") { const w = /^\\/([A-Za-z])(\\/|$)/.exec(d); if (w) d = w[1] + ":/" + d.slice(3); }
  if (/^~([\\\\/]|$)/.test(d)) d = os.homedir() + d.slice(1);
  return d && d !== "-" ? path.resolve(base, d) : base;
}
// The folder the shell stands in where a heredoc starts. 23/12: a heredoc body was judged from the folder of the LAST command of the call,
// so a script writing into the harness passed when a \`cd frontend && ...\` stood after it.
function folderAt(cmd, at, expand) {
  let base = process.cwd();
  for (const seg of splitSegments(stripMessages(cmd.slice(0, at)))) base = cdTo(seg, base, expand);
  return base;
}
// The relative files a payload names whole, in quotes (of what writeTargets / payloadPaths left of it): they are written in the folder the
// code runs in. A piece joined to a path before it (join(dir, "x.json"), dir + "/x.json", Path(d) / "x.json") and an import name none.
// 23/12: \`cd <another repo> && python - <<EOF ... open("src/a.css", "w")\` passed with no flag, a redirect on the same line was asked.
function quotedFiles(text) {
  const s = String(text), out = [];
  const FILE = /^(?:\\.{1,2}[\\\\/]+)*[\\w@*-][\\w.@*()-]*(?:[\\\\/]+[\\w.@*()-]+)*\\.(?:[cm]?[jt]sx?|py|s?css|less|html?|jsonl?|md|txt|csv|tsv|sql|ps[md]?1|sh|bat|cmd|ya?ml|toml|ini|cfg|xml|svg|png|jpe?g|webp|gif|ico|xls[xmb]?|docx?|pptx?|pdf|pbi[xpt]|pbi[rs]m|tmdl|log|db|sqlite|rs|go|java|kts?|cs|rb|php|vue|svelte|zip|env)$/i;
  for (const m of s.matchAll(/(["'\`])((?:(?!\\1)[^\\\\\\n]|\\\\.)*)\\1/g)) {
    const before = s.slice(Math.max(0, m.index - 200), m.index).replace(/[rbfuRBFU]{1,2}$/, "");
    if (/[+/]\\s*$/.test(before) || /\\b(?:from|import)\\s*$/.test(before) || /\\b(?:join|resolve|joinpath|Path|PurePath)\\s*\\([^()]*(?:\\([^()]*\\)[^()]*)*,\\s*$/.test(before)) continue;
    const p = m[2].replace(/\\\\\\\\/g, "/");
    if (FILE.test(p)) out.push(p);
  }
  return out;
}

// Every path the guard saw this call write (flagWritePath, the body of a scratch script), handed to the read-before-write latch: a page written
// by a shell line asks for its skill like one written by Edit (23/12).
const WROTE = new Set();

// Rule_Gate_50_Git Do 4: a push that rewrites or removes what the remote holds (force, a branch or tag deleted, a mirror) is asked for by
// itself. 23/12: the one-use push flag let every one of them through, while the law's Check says the history-breaking ones take "discard".
function pushBreaks(bare) {
  const breaks = /\\bpush\\b[^\\n;|&]*?\\s["']?(?:--force\\b|--force-with-lease\\b|-[a-z]*f[a-z]*\\b|--delete\\b|-d\\b|--mirror\\b|--prune\\b|\\+[\\w/$]|:[\\w/$])/;
  if (hitsIn(bare, GIT_WORD, breaks) && !consumeFlag("discard", bare)) {
    deny("BLOCKED (guard layer 1): a push that rewrites or deletes what the remote holds (Rule_Gate_50_Git Do 4) - the word to push does not " +
      "cover it: ask the user for this act by name." + flagTip("discard"));
  }
}

// A script sent to another machine encoded - powershell -EncodedCommand $(iconv -t UTF-16LE "$S/x.ps1" | base64 -w0) - is read like one sent on
// stdin; one that cannot be read is stopped. 23/12: what such a line ran over there was never looked at. null = no such script here.
function encodedScript(text, named, readFile, OLD) {
  const at = /\\$\\((?=[^\\n]*\\b(?:iconv|base64)\\b)[^\\n]*?([^\\s"'|;()<>]+\\.(?:ps1|psm1|sh|py|sql|txt))\\b/i.exec(text);
  if (!at) return null;
  const file = named(at[1]), script = /[$\`(]/.test(file) ? "" : readFile(file), why = script ? remoteShellChange(script, 0, OLD) : "a script this guard cannot read";
  return { tier: "A", why: why && script ? "script: " + why : why };
}
`;
