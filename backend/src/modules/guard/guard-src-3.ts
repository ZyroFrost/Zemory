// Part 3 of the guard.cjs source (guard-gen.ts joins the parts in order; cut by line so the output is unchanged).
export const GUARD_SRC_3 = `// The name a word runs: its folder and its .exe / .cmd / .bat dropped.
const cmdName = (t) => (String(t).replace(/^["']|["']$/g, "").replace(/\\\\/g, "/").split("/").pop() || "").replace(/\\.(?:exe|cmd|bat)$/i, "").toLowerCase();
// The option of a wrapper that takes the next word as its value (nice -n 10, sudo -u x, timeout -k 5).
const WRAP_VALUE = { timeout: /^(-k|--kill-after|-s|--signal)$/, nice: /^(-n|--adjustment)$/, sudo: /^(-[ughpCDRT]|--user|--group|--host)$/, doas: /^-[uC]$/, env: /^(-u|--unset|-C|--chdir)$/, stdbuf: /^-[ioe]$/, time: /^-[fo]$/, exec: /^-a$/, ionice: /^-[cnp]$/ };
// The command name of a segment, read the way the shell reads it: assignments, wrappers and their options are passed over, a quoted
// name keeps its spaces ("C:/Program Files/Git/bin/bash.exe"), a bracket before it is no part of it.
// 23/12: the word was the first token as written, so a push, a delete or a reset behind "timeout 60", "nice -n 10", "$out =" or an assignment
// with a space in it, and every "python.exe -c" / "powershell.exe -Command", passed: nothing on those lines was judged.
function cmdWordOf(seg) { return cmdParts(seg).name; }
// name = the command, text = the segment from that command on (what is left when the wrappers are taken off).
function cmdParts(seg) {
  let s = String(seg).trim(), wrap = "", timed = false;
  for (let i = 0; i < 80 && s; i++) {
    const skip = /^[({]+\\s*/.exec(s) || /^\\$[\\w:]+\\s*[-+]?=(?!=)\\s*/.exec(s) || /^[A-Za-z_]\\w*\\+?=(?:"(?:[^"\\\\]|\\\\.)*"|'[^']*'|\\$\\([^)]*\\)|[^\\s"'])*(?:\\s+|$)/.exec(s);
    if (skip && skip[0]) { s = s.slice(skip[0].length); continue; }
    const q = /^(["'])((?:(?!\\1)[\\s\\S])+)\\1(?=[\\s;|&)}]|$)/.exec(s), word = q ? q[0] : /^\\S+/.exec(s)[0], raw = q ? q[2] : word.replace(/^["']|["']$/g, ""), text = s;
    s = s.slice(word.length).trim();
    if (wrap && raw.startsWith("-")) {
      if (wrap === "command" && /^-[vV]/.test(raw)) return { name: "command", text }; // it only asks where a command is
      if (WRAP_VALUE[wrap] && WRAP_VALUE[wrap].test(raw)) s = s.replace(/^(?:"[^"]*"|'[^']*'|\\S+)\\s*/, "");
      continue;
    }
    if (wrap === "timeout" && !timed) { timed = true; if (/^[\\d$.]/.test(raw)) continue; }
    const name = cmdName(raw);
    if (!name) continue;
    if (!q && SEG_WRAPPER.test(name)) { wrap = name; timed = false; continue; }
    return { name: /^\\$\\{?py(?:thon)?\\d?\\}?$/.test(name) ? "python" : /^\\$\\{?node\\}?$/.test(name) ? "node" : name, text }; // "$PY" -c "..."
  }
  return { name: "", text: "" };
}

// An interpreter segment CARRIES CODE when it takes code inline (\`-c\` · \`-e\` · \`--eval\` · \`-Command\` · \`/c\` · \`-\`) or names
// no script and so reads its code from stdin (\`echo … | bash\`). One that runs a script file or a module hands the rest
// of the line to that program as DATA: \`node tool.js '{"cmd":"rm build.log"}'\` deletes nothing (2026-10-19, a JSON
// payload was blocked as a delete). Flags inside quotes are data too; a quoted script name stays "carries code".
function interpCarriesCode(seg) {
  // a quoted program ("C:/x y/node.exe" tool.js '{...}') is read by its name, every other quoted word is data
  const toks = seg.replace(/^([\\s({]*)(["'])((?:(?!\\2)[\\s\\S])+)\\2/, (all, a, b, c) => (SEG_INTERP.test(cmdName(c)) ? a + cmdName(c) : all))
    .replace(/'[^']*'|"(?:[^"\\\\]|\\\\.)*"/g, " Q ").trim().split(/\\s+/);
  const at = toks.findIndex((t) => SEG_INTERP.test(cmdName(t)));
  if (at < 0) return true;
  const rest = toks.slice(at + 1);
  if (rest.some((t) => /^(-c|-e|--eval|-p|--print|-command|-encodedcommand|-ec|\\/c|\\/k|-)$/i.test(t) || /^--eval=/i.test(t))) return true;
  if (rest.some((t) => /\\.(c?js|mjs|ts|py|sh|ps1|pl|rb)$/i.test(t) || /^(-m|-file)$/i.test(t))) return false;
  return true;
}

// The region a rule MUST SCAN. An interpreter that carries code means the whole line. Otherwise only the segments with
// that name.
function zonesFor(cmd, nameRe) {
  const segs = innerSegs(cmd);
  if (segs.some((s) => SEG_INTERP.test(cmdWordOf(s)) && interpCarriesCode(s))) return [cmd];
  return segs.filter((s) => nameRe.test(cmdWordOf(s)));
}
const hitsIn = (cmd, nameRe, re) => zonesFor(cmd, nameRe).some((z) => re.test(z));

// Does any segment put that command name in COMMAND POSITION. Used by rules whose pattern SPANS a pipe
// (\`Get-ChildItem -Recurse | Remove-Item\`): cutting the segment at \`|\` leaves neither half matching —
// a regression measured on the day of the 2026-08-26 fix. So: command position decides WHETHER to
// scan, and once it scans, it scans THE WHOLE LINE.
const anyCmdIs = (cmd, nameRe) => innerSegs(cmd).some((s) => nameRe.test(cmdWordOf(s)));

// A command inside a block or a sub-expression is a command too (07/12: \`if (Test-Path data) { Remove-Item data -Recurse }\`
// passed, the word of its segment was \`if\`; so did \`echo $(rm -rf x)\`): a segment is also cut after each \`{\` and \`(\` that
// stands outside quotes.
function subSegs(s) {
  const blank = s.replace(/'[^']*'|"(?:[^"\\\\]|\\\\.)*"/g, (q) => " ".repeat(q.length)), out = [];
  for (let i = 0; i < blank.length; i++) if (blank[i] === "{" || blank[i] === "(") out.push(s.slice(i + 1));
  return out;
}
function innerSegs(cmd) {
  return splitSegments(cmd).flatMap((s) => [s, ...subSegs(s)]);
}

// The script files a name on an interpreter's line stands for, made the way the shell would (07/12: \`F=x.mjs; node --test
// $F\`, a \`for f in a b; do\` list and a glob \`node --test test/kit*.test.mjs\` were never read): a variable the line sets, a
// for list, an environment variable, a glob in the file part. A name that still holds \`$\` or a glob is returned as it is.
function scriptNamer(bare, expandLit) {
  const loops = {};
  for (const m of bare.matchAll(/\\bfor\\s+([A-Za-z_]\\w*)\\s+in\\s+([^;\\n]+?)\\s*[;\\n]\\s*do\\b/g)) loops[m[1].toLowerCase()] = m[2].trim().split(/\\s+/);
  return (dir, t) => {
    const lit = expandLit(t), v = /\\$\\{?([A-Za-z_]\\w*)\\}?/.exec(lit), list = v && loops[v[1].toLowerCase()];
    return (list ? list.map((w) => lit.replace(v[0], w.replace(/^["']|["']$/g, ""))) : [lit])
      .map((n) => n.replace(/\\$env:([A-Za-z_]\\w*)|\\$\\{?([A-Za-z_]\\w*)\\}?/gi, (all, a, b) => process.env[a || b] ?? all))
      .flatMap((n) => {
        const base = path.basename(n), up = path.dirname(n);
        if (!/[*?]/.test(base) || /[$\x60*?]/.test(up)) return [n];
        const re = new RegExp("^" + base.split(/([*?])/).map((p) => (p === "*" ? ".*" : p === "?" ? "." : p.replace(/\\W/g, "\\\\$&"))).join("") + "$", "i");
        try { return fs.readdirSync(path.resolve(dir, up)).filter((f) => re.test(f)).map((f) => path.join(up, f)); } catch { return [n]; }
      });
  };
}

// ── PUSH WITH A VERSION ALREADY ON UPSTREAM (added 2026-10-07, rule audit) ───────────────────
// 02_RULES §Git: every push that carries CODE carries a NEW version. Measured 2026-09-24: three commits all declared
// 3.5.0, so the other machine's \`selfupdate\` compared numbers, saw "same", and never pulled the fix. Docs-only pushes are
// exempt (the rule says so). No flag: the fix is to bump the number, not to ask permission. Fail-open on any git error.
// 16/12: not only package.json - the first version file found of a Python, Rust or Android repo (Skill_App_Release).
const VERSION_FILES = [["package.json", (t) => JSON.parse(t).version], ["pyproject.toml", (t) => (/^version\\s*=\\s*["']([^"']+)["']/m.exec(t) || [])[1]],
  ["Cargo.toml", (t) => (/^version\\s*=\\s*["']([^"']+)["']/m.exec(t) || [])[1]], ["app/build.gradle", (t) => (/versionName\\s*=?\\s*["']([^"']+)["']/.exec(t) || [])[1]],
  ["app/build.gradle.kts", (t) => (/versionName\\s*=?\\s*["']([^"']+)["']/.exec(t) || [])[1]]];
function versionClash(root = ROOT) {
  try {
    const vf = VERSION_FILES.find(([f]) => fs.existsSync(path.join(root, f)));
    if (!vf) return null;
    const mine = vf[1](fs.readFileSync(path.join(root, vf[0]), "utf8"));
    if (!mine) return null;
    const { execFileSync } = require("node:child_process");
    const git = (...a) => String(execFileSync("git", ["-C", root, ...a], { windowsHide: true, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 })).trim();
    const up = git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}");
    if (!up) return null;
    let theirs = null;
    try { theirs = vf[1](git("show", up + ":" + vf[0])); } catch { return null; }
    if (theirs !== mine) return null;
    const touched = git("diff", "--name-only", up + "..HEAD").split(/\\r?\\n/).filter(Boolean);
    const code = touched.filter((f) => !/^(docs\\/|docs_visual\\/|README|CHANGELOG|.*\\.md$)/i.test(f));
    return code.length ? { version: mine, upstream: up, files: code.length, file: vf[0] } : null;
  } catch {
    return null;
  }
}

// The repo a push aims at: \`git -C <dir> ... push\` or a leading \`cd <dir> && git ... push\`, made its git root; none, or any
// git error, is this repo. 15/12: a department session pushing HS in the zemory clone (a repo with a remote) was refused
// as "this repo's git is its LOCAL BACKUP" - the role of the session's own repo, not of the repo pushed.
function pushRoot(bare) {
  try {
    const unq = (s) => s.replace(/^["']|["']$/g, "");
    const c = /\\bgit\\s+-C\\s+("[^"]+"|'[^']+'|\\S+)[^\\n;&|]*?\\bpush\\b/.exec(bare);
    const d = /(?:^|[;&|]\\s*)cd\\s+(?:\\/d\\s+)?("[^"]+"|'[^']+'|[^\\s;&|]+)\\s*(?:&&|;)\\s*git\\b[^\\n;&|]*?\\bpush\\b/i.exec(bare);
    const dir = c ? unq(c[1]) : d ? unq(d[1]) : null;
    if (!dir) return ROOT;
    const { execFileSync } = require("node:child_process");
    const top = String(execFileSync("git", ["-C", path.resolve(ROOT, dir), "rev-parse", "--show-toplevel"],
      { windowsHide: true, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 })).trim();
    return top ? path.resolve(top) : ROOT;
  } catch {
    return ROOT;
  }
}
const sameRepo = (a, b) => path.resolve(a).replace(/\\\\/g, "/").toLowerCase() === path.resolve(b).replace(/\\\\/g, "/").toLowerCase();
function hasRemote(root) {
  try {
    const { execFileSync } = require("node:child_process");
    return String(execFileSync("git", ["-C", root, "remote"], { windowsHide: true, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 })).trim() !== "";
  } catch {
    return false;
  }
}

function checkBash(cmd) {
  holdHsCommands(cmd); // guard-src-14.ts
  const bare = stripMessages(cmd);
  const target = pushRoot(bare);
  // A push into ANOTHER repo that has a remote is judged by that repo: not this repo's local backup.
  const foreignPush = !sameRepo(target, ROOT) && hasRemote(target);

  // A repo whose git is its local backup (template role git: local — the department repos): it has no remote and is never
  // pushed; copies to other machines go through zemory's backup and Syncthing. No flag: the user settled it for the role.
  if (POLICY.git_local && !foreignPush && hitsIn(bare, GIT_WORD, /\\bgit\\s+(?:-[A-Za-z]\\s+\\S+\\s+)*(push\\b|remote\\s+(add|set-url)\\b)/)) {
    deny("BLOCKED (guard layer 1): this repo's git is its LOCAL BACKUP - no remote, never pushed (its template's role: git local). " +
      "Commit as often as you like; another machine gets the repo through zemory's backup and Syncthing, not git. There is no flag for this.");
  }

  // A repo that ships a Docker install (marker key dockerPrune; zemory constitution article 19): a build leaves its cache
  // inside a disk that never shrinks, so a bare build is refused; backend/scripts/docker-rebuild.sh prunes before and after
  // and reds over the ceiling. Measured 2026-10-26: five bare rebuilds in one day left 27.7 GB of build cache.
  // 07/12: docker is the command word and build its subcommand - \\b matched inside "preflight-docker.test.mjs" and
  // "build-lock-wait" (a hyphen is a word edge) and blocked a test run as a Docker build
  if (POLICY.docker_prune && /(?:^|[\\s;&|("'])docker(?:\\.exe)?(?:-compose|\\s+compose)?(?=\\s)[^\\n;&|]*?\\s(?:up(?=\\s)[^\\n;&|]*\\s--build\\b|build(?=\\s|$))/i.test(bare) &&
    !/docker-rebuild\\.sh|install-docker\\.(?:ps1|sh)/i.test(bare)) {
    deny("BLOCKED (guard layer 1): a Docker build outside backend/scripts/docker-rebuild.sh - its cache stays inside the WSL disk, " +
      "and that disk never shrinks (constitution article 19). Rebuild with: wsl -d <distro> -- sh backend/scripts/docker-rebuild.sh - " +
      "it prunes before and after the build and reds over the ceiling. There is no flag for this.");
  }

  if (hitsIn(bare, GIT_WORD, new RegExp(GIT_CMD + PUSH_ARG))) {
    const clash = versionClash(target);
    if (clash) {
      deny("BLOCKED (guard layer 1): \`git push\` carries code but " + clash.file + " still says " + clash.version +
        ", the same version as " + clash.upstream + " (" + clash.files + " code file(s) in the push) - bump the version first (Skill_App_Release: every push of code carries a NEW version; docs-only pushes are exempt). There is no flag for this.");
    }
    if (!consumeFlag("push", bare)) {
      deny("BLOCKED (guard layer 1): \`git push\` - push only when the user says so (Rule_Gate_50_Git)." +
        "\\nDid the user just say so? -> create the flag \`" + POLICY.flags_dir + "/" + POLICY.flags.push + "\` and run again (one use).");
    }
    pushBreaks(bare);
  }

  if (hitsIn(bare, GIT_WORD, new RegExp(GIT_CMD + "[^\\\\n;|&]*\\\\bcommit\\\\b[^\\\\n;|&]*(--no-verify|\\\\s-n\\\\b)"))) {
    deny("BLOCKED (guard layer 1): \`git commit --no-verify\` bypasses pre-commit - there is no way around.");
  }

  // inline code that runs no command (node -e "...", python -c "...") holds text, not a git command: a script that edits a law
  // whose new text names git add -A was blocked (19/12). Code that can run a command (exec · spawn · subprocess) is still read.
  const noInlineText = bare.replace(/\\b(node|python3?|py)(\\.exe)?\\s+(-e|-c|-p|--eval)\\s+(['"])([\\s\\S]*?)\\4/g, (m, a, b, c, q, code) => (/exec|spawn|system\\(|subprocess|child_process|popen/.test(code) ? m : " CODE "));
  const ADD_ALL = new RegExp(GIT_CMD + "[^\\\\n;|&]*\\\\badd\\\\b[^\\\\n;|&]*(\\\\s-A\\\\b|\\\\s--all\\\\b|\\\\s\\\\.\\\\s*($|;|&|\\\\|))");
  if (innerSegs(noInlineText).some((s) => (GIT_WORD.test(cmdWordOf(s)) ? addsAll(s) : SEG_INTERP.test(cmdWordOf(s)) && interpCarriesCode(s) && ADD_ALL.test(s)))) {
    if (!consumeFlag("git_add_all", bare)) {
      deny("BLOCKED (guard layer 1): \`git add -A/.\` - this very command put a secret on GitHub (2026-08-04)." +
        "\\nList the files explicitly; if you truly need the whole tree, ask the user to create the flag \`" +
        POLICY.flags_dir + "/" + POLICY.flags.git_add_all + "\` (one use).");
    }
  }

  // Secrets entering staging or a commit. Two deliberate boundaries (fixed 2026-08-20):
  //   · scan ONLY the tokens of the EXACT SEGMENT holding the git command (split on ;|&) — a secret name mentioned
  //     inside \`echo "example.env staged"\` on the same command line is no longer blocked wrongly (it used to scan
  //     the whole line; people then learn to stop writing self-checking commands, and that is the real damage).
  //   · \`git add "app/x.env"\` is STILL caught (quotes are only separators within that segment).
  //     ⚠ This claim was once WRONG because the pattern set lacked \`*.env\` — now re-measured with the new set.
  const GIT_STAGE = new RegExp(GIT_CMD + "[^\\\\n;|&]*\\\\b(add|commit|mv)\\\\b");
  if (GIT_STAGE.test(bare)) {
    for (const seg of bare.split(/[\\n;|&]+/)) {
      if (!GIT_STAGE.test(seg)) continue;
      for (const tok of seg.split(/[\\s'"]+/)) {
        const name = tok.replace(/\\\\/g, "/").split("/").pop();
        if (!name) continue;
        if (nameMatches(name, POLICY.secret_allow || [])) continue;
        if (nameMatches(name, POLICY.secret_names || [])) {
          deny("BLOCKED (guard layer 1): \`" + name + "\` matches a secret pattern inside a git command - " + POLICY.secret_reason);
        }
      }
    }
  }

  // DELETING - a branch kept NARROW ON PURPOSE (added 2026-08-10).
  //
  // Why it did not exist before: guard 1.2.0 generated 5 branches, none about deletion. A real test
  // on that version: \`rm -rf docs/agent\`, \`Remove-Item -Recurse -Force data\`, \`del /S /Q\`
  // all returned rc=0 and slipped clean through. Meanwhile 02_RULES Behaviour states plainly that deletion is
  // IRREVERSIBLE and the user must be asked first - the rule had words but no machine latch.
  //
  // Why NARROW rather than blocking every delete: an agent deletes temp files all day; blocking them all
  // means every command needs a flag, and "a noisy gate is an ignored gate" (02_RULES). So it blocks
  // only the two things that truly cannot be undone:
  //   (a) a RECURSIVE or mass delete - one command sweeping the whole tree
  //   (b) deleting exactly a declared \`protected\` path, or one matching a secret pattern - even without recursion
  const RECURSIVE_DEL =
    // PowerShell is case-blind and has aliases (04/12: \`remove-item\` · \`ri\` · \`erase\` · \`rd /s\` · \`unlink\` all passed);
    // \`-Force\` holds an r but is no recursion, so the rm switch is matched by case, not with the i flag
    /\\brm\\b[^\\n;|&]*\\s-(?:[a-z]*r[a-z]*|[a-zA-Z]*R[a-zA-Z]*)\\b|\\b(?:[Rr]emove-[Ii]tem|ri)\\b[^\\n;|&]*\\s-[Rr](?:ecurse)?\\b|\\b(?:rmdir|rd|del|erase)\\b[^\\n;|&]*\\/[sS]\\b/;
  const ANY_DEL = /\\b(?:rm|remove-item|ri|rmdir|rd|del|erase|unlink)\\b/i;
  // MASS DELETION THAT USES NONE OF THE KEYWORDS ABOVE (added 2026-08-11 after measuring a 28-case matrix).
  // The old branch only looked at \`rm -r\` and friends; in practice 8 whole-tree paths slipped clean through:
  // \`find -delete\` · \`find -exec rm\` · \`git clean -fdx\` · \`robocopy /MIR\` (mirror =
  // deletes what the source does not have) · \`fs.rmSync(recursive)\` inside \`node -e\` · \`shutil.rmtree\`
  // inside \`python -c\` · \`xargs rm\` · \`Get-ChildItem -Recurse | Remove-Item\` (a pipe, with
  // no path to match against). All are as irreversible as \`rm -rf\`.
  // 07/12: \`xargs … rm\` is one command - \`xargs -0 git add -- && rm -f x\` named rm after xargs on the line and was read as a sweep
  const MASS_DEL =
    /\\bfind\\b[^\\n]*\\s-delete\\b|\\bfind\\b[^\\n]*\\s-exec[^\\n]*\\brm\\b|\\bgit\\s+clean\\b[^\\n]*-[a-z]*[fdx]|\\brobocopy\\b[^\\n]*\\/(MIR|PURGE)\\b|\\brmSync\\s*\\([^)]*recursive|\\brmtree\\s*\\(|\\bxargs\\b[^\\n;&|]*\\brm\\b|\\bGet-ChildItem\\b[^\\n]*\\|[^\\n]*\\bRemove-Item\\b|\\brsync\\b[^\\n]*\\s--delete\\b/i;
  const MASS_CMDS = /^(find|git|robocopy|xargs|get-childitem|gci|ls|dir|remove-item|ri|rm|rsync)$/;
  // a sweep of the agent's own scratch (the session's folder, a _scratch_* path) is no user data: no flag (plan/27 §2h c)
  const MASS_TARGET_CMDS = /^(find|get-childitem|gci|ls|dir|remove-item|ri|rm|rmdir|rd|del|erase|xargs)$/;
  const LINE_MASS = new RegExp(MASS_DEL.source.split("|").filter((p) => !/rmSync|rmtree/.test(p)).join("|"), "i");
  if ((anyCmdIs(bare, MASS_CMDS) || anyCmdIs(bare, SEG_INTERP)) && LINE_MASS.test(dropInlineCode(bare)) &&
      !scratchOnly(deleteTargets(bare, MASS_TARGET_CMDS)) && !consumeFlag("delete", bare)) {
    deny("BLOCKED (guard layer 1): MASS deletion (a whole-tree sweep) - irreversible, and Rule_Gate_10_DestructiveOps requires asking the user first." +
      flagTip("delete"));
  }

  // DISCARDING UNCOMMITTED WORK - the rule already had WORDS in 02_RULES S Git ("no reset --hard/clean on
  // the user's uncommitted work without asking") but measured 2026-08-11 there was NO latch: both
  // \`git reset --hard\` and \`git checkout -- .\` sailed through. Losing uncommitted work is losing it
  // for good - git cannot rescue what never entered git.
  const DISCARD =
    // \`git restore --staged <path>\` only unstages (the index); it discards work when it also touches the working tree
    // (--worktree / -W, or no --staged at all) — 2026-10-19, an unstage was blocked as a discard
    /\\bgit\\s+reset\\b[^\\n]*--hard\\b|\\bgit\\s+checkout\\b[^\\n]*--\\s|\\bgit\\s+checkout\\s+\\.|\\bgit\\s+restore\\b(?=[^\\n;&|]*(?:--worktree|\\s-W\\b))|\\bgit\\s+restore\\b(?![^\\n;&|]*(?:--staged|\\s-S\\b))|\\bgit\\s+stash\\s+(drop|clear)\\b|\\bgit\\s+checkout\\b[^\\n;&|]*\\s(?:-f|--force)\\b|\\bgit\\s+switch\\b[^\\n;&|]*(?:--discard-changes|--force|\\s-f\\b)/;
  // 04/12: \`git -C . reset --hard\` · \`git.exe checkout -- .\` passed - the global options and \`.exe\` are dropped first
  const gitNorm = (s) => String(s).replace(new RegExp(GIT_CMD + GIT_OPTS, "g"), "git ");
  const DISCARD_IN = { test: (z) => DISCARD.test(gitNorm(z)) };
  if (hitsIn(bare, GIT_WORD, DISCARD_IN) && !consumeFlag("discard", bare)) {
    deny("BLOCKED (guard layer 1): a command DISCARDING uncommitted work - Rule_Gate_50_Git requires asking the user first." +
      flagTip("discard"));
  }

  // EMPTYING CONTENT without "deleting" the file. By the irreversibility test it equals a
  // deletion: the file is still there but its insides are gone. Only two commands are taken, ones with no
  // purpose other than emptying - so the gate does not become noise.
  //   Deliberately LEFT THROUGH (reported, not blocked): \`> file\` and \`echo '' > file\` (output redirection
  //   is an everyday operation, blocking it is daily noise) and \`mv\` (renaming and tidying a repo is
  //   ordinary work). Blocking those would require telling "overwrite an EXISTING repo file" apart from "create a
  //   new file", and that is its own job - do not stuff it in here for completeness.
  if (hitsIn(bare, /^(truncate|clear-content)$/, /\\btruncate\\b[^\\n]*-s\\s*0\\b|\\bClear-Content\\b/) && !consumeFlag("overwrite", bare)) {
    deny("WARNING (guard layer 1): a command EMPTYING a file - the old content is gone for good." +
      "\\nASK THE USER first." + flagTip("overwrite"));
  }

`;
