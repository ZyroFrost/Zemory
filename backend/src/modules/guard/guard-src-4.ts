// Part 4 of the guard.cjs source (guard-gen.ts joins the parts in order; cut by line so the output is unchanged).
export const GUARD_SRC_4 = `  // Names of REAL delete commands (not \`echo\`/\`grep\` merely mentioning the letters "rm"). \`unlink\` has both forms.
  const DEL_CMDS = /^(rm|remove-item|ri|rmdir|rd|del|erase|unlink)$/;
  if (hitsIn(bare, DEL_CMDS, ANY_DEL)) {
    const recursive = hitsIn(bare, DEL_CMDS, RECURSIVE_DEL);
    // Ask for the ONE-USE flag for the whole command line, then remember it: \`consumeFlag\` has side effects (stamping
    // and revoking), so calling it per token wastes I/O and reads badly. One flag serves
    // BOTH the protected branch AND the recursive-delete branch - the user does not ask twice for one command.
    let delFlagMemo = null;
    const delFlagOk = () => (delFlagMemo === null ? (delFlagMemo = consumeFlag("delete", bare)) : delFlagMemo);
    // Scan ONLY the tokens of the EXACT SEGMENT holding the delete command (split on ;|&) — same shape and same reason
    // the same as the git branch above (fixed 2026-08-24, user approved 21/08): rm build.log && echo check-prod.env
    // was once BLOCKED WRONGLY because an .env name was mentioned in an echo. Scanning the whole line teaches people
    // to stop writing self-checking commands — that is the real damage. RECURSIVE_DEL still examines the WHOLE command.
    for (const seg of bare.split(/[\\n;|&]+/)) {
      if (!ANY_DEL.test(seg)) continue;
      for (const tok of seg.split(/[\\s'"]+/)) {
      if (!tok || tok.startsWith("-") || tok.startsWith("/")) continue;
      const rel = tok.replace(/\\\\/g, "/").replace(/^\\.\\//, "");
      const name = rel.split("/").pop();
      // a secret-named copy inside the agent's scratch (session scratch folder, any _scratch_* segment) is deleted
      // freely, as every scratch file (Rule_Gate_10 v8): removing it is what keeps the secret out of reach, and the
      // name rule exists to keep secrets out of commits, which a scratch folder never enters (2026-10-22: a 5.4 GB
      // store copy in _scratch_trial could not be cleaned up)
      if (name && !isScratchPath(tok) && !nameMatches(name, POLICY.secret_allow || []) && nameMatches(name, POLICY.secret_names || [])) {
        deny("BLOCKED (guard layer 1): a delete command touching the secret file \`" + name + "\` - " + POLICY.secret_reason);
      }
      for (const prefix of POLICY.protected_write || []) {
        // The SAME function as the write branch - see \`underProtected\`. This spot used to compare prefixes only.
        if (ownPrefix(rel, prefix) && underProtected(rel, prefix)) {
          // 🔴 BLOCK, THEN ASKING IS ALLOWED (user ruling 2026-09-04). This spot used to \`deny()\`
          // ABSOLUTELY, with no way around at all - not even \`.allow-delete\`. That was wrong on two counts:
          //   1 INCONSISTENT with the branch right below: \`mv <protected>/x /tmp\` has
          //      EXACTLY the same consequence as deleting (that branch's own comment says so) and it DOES have a way around.
          //      Two paths, one consequence, two different gates => people learn to take the \`mv\` road.
          //   2 AGAINST the doctrine (Rule_Keys_107_LawsGuideHooksCatch): the words DECIDE, the machine only
          //      catches a slip. A gate with no path for the user to approve is the machine acting as THE DECIDER.
          // Use the \`delete\` flag and NOT \`docs_write\`: a round where the user approved WRITING to a
          // protected path must not turn into approval to DELETE. The fingerprint follows the COMMAND, so one flag covers
          // that whole delete command (the same shape just patched for the rename branch).
          // ⚠ Do NOT \`return\` here: it would exit the WHOLE guard function, skipping the secret check
          // on the remaining tokens, the RECURSIVE delete check, and the \`mv\`/redirection branch
          // below - meaning one delete flag would open the door for everything else on the same command line.
          if (!delFlagOk()) {
            deny("BLOCKED (guard layer 1): deleting inside the protected path \`" + prefix + "\` - " +
              writeReason(prefix) + flagTip("delete"));
          }
        }
      }
      }
    }
    // a delete of piped items ($_) deletes its source's items: a sweep line is judged by the targets the MASS branch reads
    // (07/12: v15 cut \`Remove-Item $_.FullName -Recurse\` out of \`ForEach-Object { }\`, found no target, blocked a scratch sweep)
    const aliasSweep = /\\b(?:gci|ls|dir)\\b[^\\n]*\\|[^\\n]*\\bRemove-Item\\b/i.test(bare) && ownListing(bare); // the short names of Get-ChildItem list a source too
    const targets = deleteTargets(bare, MASS_DEL.test(bare) || aliasSweep ? MASS_TARGET_CMDS : DEL_CMDS);
    if (recursive && !scratchOnly(targets) && !delFlagOk()) {
      deny("BLOCKED (guard layer 1): a RECURSIVE delete - an irreversible operation, and Rule_Gate_10_DestructiveOps requires asking the user first." +
        flagTip("delete"));
    }
    // 02-10 (plan/27 §2h, 2026-10-14): EVERY delete of a file in the repo needs the user's word first. This withdraws the
    // 2026-08-11 exception ("one ordinary file is let through to keep the gate quiet"). Exempt: the OS temp folder, where
    // the session scratchpad lives. A target the guard cannot resolve (a variable) counts as IN the repo - closed, not
    // open, because a delete cannot be undone.
    if (!recursive) {
      const tempRoots = [os.tmpdir(), process.env.TEMP, process.env.TMP].filter(Boolean).map(canonPath);
      // The targets come from deleteTargets: a variable set to a literal in the same command, $TEMP / $env:TEMP, the folder
      // a \`cd\` moved to, a quote glued to a word - all resolved, so a target is judged by its real path (2026-10-19 · 10-21:
      // repos blocked from emptying their own scratch folder). A variable with no literal value stays unresolved => blocked.
      const inRepo = targets.filter((t) => {
        if (/^\\/tmp\\//i.test(t)) return false;
        if (isScratchPath(t)) return false;
        // a one-use flag in the flags folder: deleting it only takes a permission away (2026-10-19 — asking for a delete
        // flag to remove a dead flag left a new dead flag behind, round after round)
        if (isFlagFile(path.relative(ROOT, path.resolve(ROOT, t)).replace(/\\\\/g, "/"))) return false;
        // a file of the repo stays a file of the repo even when the repo itself sits in the temp folder: the temp exemption
        // is for things outside the repo (a resolved relative target used to land under tempRoots and pass - 2026-10-21)
        const inRoot = canonPath(path.resolve(ROOT, t));
        const rootC = canonPath(ROOT);
        if (inRoot === rootC || inRoot.startsWith(rootC + "/")) return true;
        if (!isAbsTok(t, false)) return true;
        const c = canonPath(t);
        return !tempRoots.some((r) => c === r || c.startsWith(r + "/"));
      });
      if (inRepo.length && !delFlagOk()) {
        deny("BLOCKED (guard layer 1): Rule_Gate_10_DestructiveOps - deleting \`" + inRepo[0] + "\` - a delete cannot be undone, ask the user first." +
          flagTip("delete"));
      }
    }
  }
  // 02-10 by other doors: \`git rm\` (except \`--cached\`, which only untracks) and a single-file delete inside an interpreter.
  if (hitsIn(bare, GIT_WORD, { test: (z) => /\\bgit\\s+rm\\b/.test(gitNorm(z)) }) && !/\\bgit\\s+rm\\b[^\\n;|&]*--cached\\b/.test(gitNorm(bare)) && !consumeFlag("delete", bare)) {
    deny("BLOCKED (guard layer 1): Rule_Gate_10_DestructiveOps - \`git rm\` deletes the file, ask the user first." + flagTip("delete"));
  }
  // code handed to an interpreter on the line itself, wherever it stands (23/12: only the line's FIRST command was read, a heredoc never)
  const inCode = lineCodeDeletes(cmd, bare, { MASS_DEL, RECURSIVE_DEL });
  if (inCode && !consumeFlag("delete", bare)) deny("BLOCKED (guard layer 1): Rule_Gate_10_DestructiveOps - a script deleting a file (" + inCode + "), ask the user first." + flagTip("delete"));
  // 04/12: a .NET delete (\`[IO.File]::Delete('x')\` · \`[IO.Directory]::Delete('d', $true)\` · \`(Get-Item x).Delete()\`) and an
  // ad hoc script FILE that deletes (\`bash cleanup.sh\` · \`python wipe.py\`) passed - the line names no delete command.
  const NET_DEL = /\\[(?:system\\.)?io\\.(?:file|directory)\\]::delete\\s*\\(([^)]*)\\)/gi;
  const NET_DEL_M = /\\)\\.Delete\\s*\\(/; // a .NET method: capital D, not a JS Map's .delete(
  const netTargets = [...bare.matchAll(NET_DEL)].flatMap((m) => (m[1] || "").match(/(["'])[^"']+\\1/g) || ["?"]).map((q) => q.replace(/^["']|["']$/g, ""));
  if (NET_DEL_M.test(bare)) netTargets.push("?");
  if (netTargets.length && !scratchOnly(netTargets) && !consumeFlag("delete", bare)) {
    deny("BLOCKED (guard layer 1): Rule_Gate_10_DestructiveOps - a .NET call deleting \`" + netTargets[0] + "\`, ask the user first." + flagTip("delete"));
  }
  // 07/12, three ways past this read: a script after the heartbeat wrapper's \`--\` was never read (the wrapper was the script);
  // \`node --test a b\` ran b unread; outside git the \`ls-files\` call threw and no script was read at all. A JS script is read as
  // code (jsScriptDeletes, parts 10-11, v17 08/12): a delete aimed at a temp folder it made itself is its own scratch
  // (Rule_Gate_10 Do 3), followed through helpers, members and any number of joins; its strings count only where the file can
  // run a string. The 71 test files that delete all pass with no flag (59 before; 2 rewritten to name their own temp).
  const expandLit = literalExpander(bare);
  const segFolder = segmentFolders(bare, expandLit);
  const scriptSegs = [];
  for (const seg of splitSegments(bare)) {
    for (const s of [seg, ...subSegs(seg)]) scriptSegs.push([s, seg]);
    const cut = seg.indexOf(" -- ");
    if (cut > 0 && /heartbeat\\.mjs\\b/.test(seg.slice(0, cut))) scriptSegs.push([seg.slice(cut + 4).trim(), seg]);
  }
  // 07/12: a script named at run time (a variable · a for list · a glob) or inside \`( … )\` was never read; each name is made
  // as the shell would (\`scriptNamer\`), and one still holding \`$\` or a glob cannot be read, so it asks like a script that deletes
  const runNames = scriptNamer(bare, expandLit), DYN = /[$\x60*?]/;
  for (const [seg, home] of scriptSegs) {
    const clean = seg.replace(/(^|\\s)[({]+/g, "$1").replace(/[)}]+(?=\\s|$)/g, "");
    if (!SEG_INTERP.test(cmdWordOf(clean))) continue;
    const all = clean.trim().split(/\\s+/).map((t) => t.replace(/^["']|["']$/g, ""));
    const iAt = all.findIndex((t) => SEG_INTERP.test(cmdName(t)) || /^\\$\\{?(?:py(?:thon)?\\d?|node)\\}?$/i.test(t)), words = all.slice(iAt + 1);
    const inline = /\\s(-c|-e|--eval|-p|--print|-command|-encodedcommand|-ec|\\/c|\\/k)(\\s|=|$)/i.test(clean);
    // \`node --test\` runs every file it names; otherwise the first word that is no option is the script, the rest its arguments
    const first = words.findIndex((t) => t && !t.startsWith("-"));
    const runsAll = words.slice(0, first < 0 ? words.length : first).includes("--test");
    if (words.slice(0, first < 0 ? words.length : first).includes("-")) continue; // python - "$f" <<EOF: the code is the heredoc, $f its argument (23/12)
    // a syntax check runs nothing (08/12: \`node --check x.mjs\` and \`bash -n x.sh\` were read and blocked as runs)
    const interp = cmdWordOf(clean);
    const lead = words.slice(0, first < 0 ? words.length : first);
    if ((/^(node|nodejs|deno|bun)$/.test(interp) && lead.some((t) => t === "--check" || t === "-c")) || (/^(bash|sh|zsh|dash|ksh)$/.test(interp) && lead.some((t) => /^-[a-z]*n[a-z]*$/.test(t)))) continue;
    // \`node --test <folder>\` names no script file and carries no code: it is read below, not taken for inline code
    if (interpCarriesCode(clean) && (inline || (!runsAll && !words.some((t) => DYN.test(t))))) continue;
    const dir = segFolder.get(home) || process.cwd();
    const isScript = (t) => /\\.(m?js|cjs|ts|py|ps1|sh|bat|cmd)$/i.test(t);
    // \`node --test\` naming no file (a word after --test-reporter, --test-concurrency … is that option's value) runs node's own
    // default test files under the folder it runs in (07/12: none of them was read)
    const VALUE_OPT = /^(--test-reporter|--test-reporter-destination|--test-name-pattern|--test-skip-pattern|--test-concurrency|--test-timeout|--test-shard|--import|--require|-r|--loader|--experimental-loader|--env-file)$/;
    const plain = words.filter((t) => t && !t.startsWith("-")), noFile = !words.some((t, k) => t && !t.startsWith("-") && !VALUE_OPT.test(words[k - 1] || ""));
    const NODE_TESTS = /(^|\\/)test\\/.+\\.[cm]?[jt]s$|(^|\\/)[^\\/]*[.\\-_]test\\.[cm]?[jt]s$|(^|\\/)test-[^\\/]*\\.[cm]?[jt]s$|(^|\\/)test\\.[cm]?[jt]s$/i;
    const named = runsAll ? [...plain, ...(noFile ? ["."] : [])] : first < 0 ? [] : [words[first]];
    const pick = (rel) => !(runsAll && noFile) || NODE_TESTS.test(rel.replace(/\\\\/g, "/"));
    // a folder \`node --test\` is given runs the test files under it (07/12: none of them was read): walked without
    // node_modules and hidden folders, up to 400 files; the files the repo tracks are dropped with one \`git ls-files\`
    const under = (t) => {
      const top = path.resolve(dir, t), out = [];
      const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (out.length >= 400) return;
        if (e.isDirectory()) { if (e.name !== "node_modules" && !e.name.startsWith(".")) walk(path.join(d, e.name), path.join(rel, e.name)); }
        else if (isScript(e.name) && pick(path.join(rel, e.name))) out.push(path.join(t, rel, e.name));
      } };
      try { if (!fs.statSync(top).isDirectory()) return [t]; walk(top, ""); } catch { return [t]; }
      try {
        const known = new Set(require("node:child_process").execFileSync("git", ["-C", ROOT, "ls-files", "--", relToRoot(top)],
          { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true, timeout: 5000 }).split(/\\r?\\n/).filter(Boolean).map((f) => canonPath(path.resolve(ROOT, f))));
        return out.filter((f) => !known.has(canonPath(path.resolve(dir, f))));
      } catch { return out; }
    };
    for (const scriptTok of named.flatMap((t) => runNames(dir, t)).flatMap((t) => (runsAll && !DYN.test(t) ? under(t) : [t])).filter((t) => isScript(t) || DYN.test(t))) {
      if (DYN.test(scriptTok)) {
        if (!consumeFlag("delete", bare)) deny("BLOCKED (guard layer 1): Rule_Gate_10_DestructiveOps - the script name \`" + scriptTok + "\` is made at run time, so it cannot be read before it runs: name the file, or ask the user first." + flagTip("delete"));
        continue;
      }
      const file = path.resolve(dir, scriptTok);
      let body = "";
      try {
        const rel = relToRoot(file);
        let tracked = false;
        try {
          tracked = !rel.startsWith("..") && !path.isAbsolute(rel) && require("node:child_process").execFileSync("git", ["-C", ROOT, "ls-files", "--", rel],
            { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true, timeout: 5000 }).trim() !== "";
        } catch { tracked = false; } // no git here: no script is a known tool of the repo, so it is read
        if (!tracked && fs.statSync(file).size < 262144) body = fs.readFileSync(file, "utf8");
      } catch { body = ""; }
      // a JS script is read as code (parts 10-11); another script as text, a whole-line comment left out (07/12: a test was
      // blocked for two comments that quote \`rmSync(dist)\`). The JS reader failing falls back to the text.
      const DELS = { MASS_DEL, RECURSIVE_DEL, NET_DEL: new RegExp(NET_DEL.source, "i"), NET_DEL_M };
      let found;
      if (body && /\\.(m?js|cjs|ts)$/i.test(scriptTok)) { try { found = jsScriptDeletes(body, DELS); } catch { found = undefined; } }
      if (body && found === undefined) {
        const text = /\\.(m?js|cjs|ts)$/i.test(scriptTok) ? body.replace(/^\\s*\\/\\*[\\s\\S]*?\\*\\//gm, "").replace(/^\\s*\\/\\/.*$/gm, "")
          : /\\.(py|sh|ps1)$/i.test(scriptTok) ? body.replace(/^\\s*#.*$/gm, "") : body;
        const m = MASS_DEL.exec(text) || RECURSIVE_DEL.exec(text) || DELS.NET_DEL.exec(text) || NET_DEL_M.exec(text) || /\\b(unlinkSync|rmSync|unlink)\\s*\\(|\\bos\\.(remove|unlink)\\s*\\(/.exec(text) ||
          // a shell line that starts with a delete (\`del\` in Python is a statement, so only shell scripts are read this way)
          (/\\.(sh|ps1|bat|cmd)$/i.test(scriptTok) ? /^\\s*(rm|del|Remove-Item|ri|erase|rmdir|rd|unlink)\\s/im.exec(text) : null);
        found = m ? m[0].trim() : null;
      }
      if (found && !consumeFlag("delete", bare)) {
        deny("BLOCKED (guard layer 1): Rule_Gate_10_DestructiveOps - the script \`" + scriptTok + "\` deletes files (read before it runs: \`" + found + "\`), ask the user first." + flagTip("delete"));
      }
    }
  }

  // ── PLAN INVARIANTS (plan/27 §0b, 2026-10-14) ─────────
  // HP 3: the source rows of the memory store (\`sessions\` / \`messages\`) are never removed or rewritten by a hand-typed
  // statement; optimising touches only the derived layers. Caught: sqlite3 or an interpreter, a \`global_memory*.db\` on the
  // line, and DELETE / UPDATE / DROP aimed at one of those two tables.
  const SRC_ROWS = /\\b(delete\\s+from|update|drop\\s+table(\\s+if\\s+exists)?)\\s+["\x60\\[]?(sessions|messages)\\b/i;
  if (/global_memory[\\w.-]*\\.db/i.test(bare) && SRC_ROWS.test(bare) &&
      (anyCmdIs(bare, /^sqlite3(\\.exe)?$/) || SEG_INTERP.test(cmdWordOf(bare))) && !consumeFlag("delete", bare)) {
    deny("BLOCKED (guard layer 1): HP 3 - a hand-typed DELETE / UPDATE / DROP on the source rows (sessions / messages) of the " +
      "memory store; source rows are never removed or rewritten, optimising touches only derived layers." + flagTip("delete"));
  }
  // HP 2 / 7: the memory store, the share key and runtime data never land in a cloud-synced folder - the DB travels only
  // through the app's own channel, never as a file.
  const CLOUD_DIR = /(onedrive|google\\s*drive|my\\s*drive|dropbox|icloud\\s*drive|iclouddrive)/i;
  const CLOUD_SRC = /(\\.db(-wal|-shm)?|\\.sqlite3?|share\\.key)$|(^|[\\\\/])(data|global-memory)([\\\\/]|$)/i;
  for (const seg of splitSegments(bare)) {
    const word = cmdWordOf(seg);
    if (!/^(mv|move|move-item|mi|cp|copy|copy-item|robocopy|rsync|xcopy)$/.test(word)) continue;
    // Quote-aware: a cloud folder name usually holds spaces (\x60OneDrive - Company\x60).
    const args = (seg.trim().match(/"[^"]*"|'[^']*'|\\S+/g) || []).slice(1).map((t) => t.replace(/^["']|["']$/g, ""))
      .filter((t) => t && !t.startsWith("-") && !/^\\/[A-Za-z]+$/.test(t));
    if (args.length < 2) continue;
    // robocopy puts the source first and the destination second; every other mover puts the destination last.
    const dest = word === "robocopy" ? args[1] : args[args.length - 1];
    const srcs = word === "robocopy" ? [args[0], ...args.slice(2)] : args.slice(0, -1);
    if (CLOUD_DIR.test(dest) && srcs.some((a) => CLOUD_SRC.test(a.replace(/[\\\\/]+$/, ""))) &&
        !consumeFlag("outside", bare)) {
      deny("BLOCKED (guard layer 1): HP 2, 7 - copying the memory store / the share key / runtime data into a cloud folder (\x60" +
        dest + "\x60); it travels only through the app's own channel, never as a file." + flagTip("outside"));
    }
  }
  // The machine's REAL Syncthing (REST on 8384) belongs to the user; tests use their own instance. Reads (GET) pass.
  if (/(127\\.0\\.0\\.1|localhost|\\[::1\\]):8384\\b/i.test(bare) &&
      /(-X\\s*|--request\\s+|-Method\\s+)["']?(POST|PUT|PATCH|DELETE)\\b|\\s(-d|--data[\\w-]*|-Body)\\s/i.test(bare) &&
      !consumeFlag("outside", bare)) {
    deny("BLOCKED (guard layer 1): a write to this machine's real Syncthing (REST on 8384) - it is the user's own " +
      "instance; tests start their own on another port." + flagTip("outside"));
  }

  // ── WRITING / MOVING through a COMMAND (not only through the Write/Edit tools) ─────────
  //
  // Hole measured 2026-08-26: \`checkWrite\` only runs for the Write/Edit/MultiEdit tools, so writing to a
  // protected path through the SHELL went uninspected. Measured for real: it wrote into \`01_CONSTITUTION\` and
  // OUTSIDE the repo, though both sit inside protected.
  //     echo x >> docs/agent/05_TODO.md        (redirection)
  //     python -c "open('data/x','w').write()" (script)
  // And hole 3 gapes just as wide: \`mv <protected>/x /tmp\` has EXACTLY the consequence of a delete yet slipped clean through — the file leaves
  // the protected path, only the name of the operation differs.
  //
  // 🔴 LIMIT — do NOT read this as "the guard covers everything":
  // This layer only sees paths WRITTEN OUT LITERALLY in the command. A path built at runtime (string
  // concatenation, read from a variable, a file or stdin) is NOT seen, and cannot be - a hook reading
  // a command string cannot know where the script will write. Real blocking belongs at the operating-system layer
  // (file permissions / ACL), not here. This branch only closes the EASIEST road.
  const REDIRECT = /(?:^|[\\s;&|])>{1,2}\\s*(["']?)((?<=["'])[^\\s"'|;&]+|[^\\s"'|;&)]+)\\1/g; // (cd x && y >/dev/null): the bracket is no part of the name
  // Redirections are scanned on the raw segment, quotes and all (a shell run on a string - bash -lc, powershell -NoProfile
  // -Command, cmd /s /c, a pipe into sh - redirects inside its quotes). ONE exception, where a quoted ">" is provably text
  // (2026-11-23: the regex "<w:p[ >]" of a read-only python payload was read as writing outside the project): the segment's
  // command is a code interpreter, its quotes balance, and its code starts no shell. Then only the unquoted ">" count. The
  // masked scan also reads a quoted target whole (echo x > "data/a b.txt"), so its targets are always added. A review of
  // 23/11 showed that recognising shells by name instead (bash -c only) let every other spelling of a shell through.
  // So is the pattern of a search tool (grep "step >= 2") and an awk program that prints into no file.
  const CODE_INTERP = /^(node|nodejs|python|python3|py|perl|ruby|deno|bun|grep|egrep|fgrep|rg|findstr|select-string|sls)$/i;
  const AWK_READS = (s, w) => /^[gmn]?awk$/i.test(w) && !/\\bprintf?\\b[^;}]*>/.test(s);
  const STARTS_SHELL = /child_process|\\bexec(?:Sync|File|FileSync)?\\s*\\(|\\bspawn(?:Sync)?\\s*\\(|\\bsystem\\s*\\(|popen|Popen|subprocess|\\beval\\b|\\$\\(|\`|\\|\\s*(?:ba|z|da|k)?sh\\b/;
  const maskQuoted = (s) => {
    let out = "";
    let q = "";
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        // an escape inside double quotes: backslash (bash) or backtick (PowerShell)
        if (q === '"' && (c === "\\\\" || c === "\`") && i + 1 < s.length) { out += "__"; i++; continue; }
        if (c === q) { q = ""; out += c; } else out += "_";
      } else { if (c === '"' || c === "'") q = c; out += c; }
    }
    return { out, open: q !== "" };
  };
  const redirectTargets = (seg) => {
    const s = String(seg);
    const scanOf = (text) => {
      const re = new RegExp(REDIRECT.source, "dg");
      const found = [];
      let m;
      while ((m = re.exec(text))) found.push(s.slice(m.indices[2][0], m.indices[2][1]));
      return found;
    };
    const masked = maskQuoted(s);
    const viaMask = masked.open ? [] : scanOf(masked.out);
    const quotedTextOnly = !masked.open && (CODE_INTERP.test(cmdWordOf(s)) || AWK_READS(s, cmdWordOf(s))) && !STARTS_SHELL.test(s);
    return quotedTextOnly ? viaMask : [...new Set([...scanOf(s), ...viaMask])];
  };
  const MOVERS = /^(mv|move|move-item|mi|rename|ren|cp|copy|copy-item|robocopy|rsync)$/;
  // \`open(\` writes only with a write mode (2026-10-19: \`ast.parse(open(p).read())\` was blocked as a write); write_text /
  // write_bytes were missed by \`\\bwrite\\b\` (the next character is a word character)
  // 07/12: the bare words write · dump · save count only as a call (\`f.write(\` · \`json.dump(\` · \`.Save(\`): an env var DUMP=1, a
  // string "Write" a reader script matches tool names with, or a comment saying "write" blocked read-only commands as writes
  const WRITE_VERB = /\\bopen\\s*\\((?:[^()\\n]|\\([^()\\n]*\\))*,\\s*(?:mode\\s*=\\s*)?[rbuU]?["'][rbt]*[wax+][rbt+]*["']|\\b(write|dump|save)\\s*\\(|\\b(write_text|write_bytes|writeFile|appendFile|writeFileSync|appendFileSync|copyFileSync|cpSync|renameSync|Set-Content|Add-Content|Out-File)\\b|\\bshutil\\.(?:copy|copy2|copyfile|copytree|move)\\s*\\(|\\bos\\.(?:rename|replace)\\s*\\(/i;
  // Every "write" counts, stream writes too: a child's stdin can feed a program that writes a file, and exempting stream
  // writes disarmed the scan whenever the real change used a verb WRITE_VERB lacks (review 23/11). The false block of a
  // read-only probe (p.stdin.write + p.stdout.on("data")) is cured where it came from: dropTextOps drops a stream event name.
  const writesFile = (s) => WRITE_VERB.test(String(s));

`;
