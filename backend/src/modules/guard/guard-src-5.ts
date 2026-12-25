// Part 5 of the guard.cjs source (guard-gen.ts joins the parts in order; cut by line so the output is unchanged).
export const GUARD_SRC_5 = `  // 🔴 FINGERPRINT PER COMMAND, NOT PER PATH (fixed 2026-09-04, reported from the Dept_LOG repo).
  // This spot used to call \`consumeFlag("docs_write", rel)\` — the fingerprint was computed over ONE path.
  // But \`mv A B\` touches TWO paths, and if both sit inside protected then every run:
  //   1 examines the SOURCE A -> the flag is unstamped -> stamp sha1(A) -> LET THROUGH
  //   2 examines the TARGET B -> finds the stamp sha1(A) != sha1(B) -> DELETES THE FLAG -> BLOCKS
  // The next round with a fresh flag has the SOURCE consume it first, leaving the target empty-handed => AN
  // INESCAPABLE LOOP, however many flags the user grants. The \`FLAG_RETRY_MS\` window cannot
  // save it: it allows a retry of the SAME consumed subject, whereas here the source consumes a
  // NEW flag every round, so it never reaches that state.
  // This is a BUG, not a policy: the message below invites the user to create a flag, meaning the design
  // DELIBERATELY lets an approving user through — yet with a rename that invitation can never be
  // fulfilled. And a gate that promises a way through but cannot deliver pushes people to drop the path from
  // \`protected\` altogether — costing more than it gains.
  // Now: one flag covers the WHOLE COMMAND (\`bare\`), the same shape every other branch in this file already
  // uses (\`push\`/\`delete\`/\`discard\`/\`git_add_all\` all fingerprint the command). It is still "one use
  // for one job": change the command => a different fingerprint => revoked.
  const EXPAND = literalExpander(bare);
  const FOLDERS = segmentFolders(bare, EXPAND);
  let CUR_BASE = process.cwd();
  const flagWritePath = (raw, how, fill) => {
    const tok0 = String(raw).replace(/^["']|["']$/g, "");
    if (!tok0 || tok0.startsWith("-")) return;
    const tok = inFolder(tok0, CUR_BASE, EXPAND);
    const rel = relToRoot(tok.replace(/\\\\/g, "/").replace(/^\\.\\//, "")); if (!how.includes("(through ") || /[\\w*]\\.\\w{1,8}$/.test(rel) || tok0.split("/").length > 2) WROTE.add(rel);
    if (isFlagFile(rel)) return; holdHs(rel);
    if (judgedLater(path.resolve(ROOT, rel))) return;
    for (const prefix of POLICY.protected_write || []) {
      if (!ownPrefix(rel, prefix) || !underProtected(rel, prefix)) continue;
      // 08/12: what the repo fills in the harness (its ledgers, each frame's Cons.md, its own skills) is the repo's to write
      // through a heredoc script as through Edit / Write (checkWrite): a DW session was blocked writing its 05_CHANGES.md
      if (fill && (POLICY.harness_write || []).includes(prefix) && (POLICY.fill_write || []).some((f) => underProtected(rel, f))) continue;
      if (consumeFlag("docs_write", bare)) return;
      deny("BLOCKED (guard layer 1): " + how + " \`" + rel + "\` which sits inside the protected path \`" + prefix +
        "\` - " + writeReason(prefix) +
        "\\nDid the user approve it this session? -> create the flag \`" + POLICY.flags_dir + "/" + POLICY.flags.docs_write +
        "\` and try again (the flag is good for ONE use).");
    }
  };

  for (const seg of splitSegments(bare)) {
    CUR_BASE = FOLDERS.get(seg) || process.cwd();
    const word = cmdWordOf(seg);
    // 1 redirection \`>\`/\`>>\` — the target is a file being overwritten or appended to, whatever command stands in front.
    for (const t of redirectTargets(seg)) flagWritePath(t, "writing (redirection) into");
    // 2 MOVE / COPY commands: a SOURCE inside protected means it leaves the protected area (hole 3);
    //    a TARGET inside protected means writing into that area.
    if (MOVERS.test(word)) {
      const args = seg.trim().split(/\\s+/).slice(1).filter((t) => t && !t.startsWith("-"));
      const removes = /^(mv|move|move-item|mi|rename|ren)$/.test(word);
      args.forEach((a, i) => {
        const last = i === args.length - 1;
        if (last) flagWritePath(a, "writing (target of " + word + ") into");
        else if (removes) flagWritePath(a, "MOVING OUT OF (source of " + word + ")");
      });
    }
    // 3 interpreters: judge only when the payload holds both a protected path AND a writing verb — to
    //    avoid wrongly blocking \`python -c "print(open('data/x').read())"\` (reading, not writing).
    // 2b commands that create or edit in place (Rule_Gate_79 counts every write): \`touch\` · \`mkdir\` · the PowerShell
    //    writers · \`sed -i\` / \`perl -i\` · \`git mv\` — every path argument is judged.
    const all0 = seg.trim().split(/\\s+/), tokens = all0.slice(Math.max(0, all0.findIndex((t) => cmdName(t) === word)));
    const inPlace = /^(sed|perl)$/.test(word) && tokens.some((t) => /^-[a-zA-Z]*i/.test(t));
    const gitMv = word === "git" && tokens[1] === "mv";
    if (/^(touch|mkdir|md|new-item|ni|set-content|sc|add-content|ac|out-file|tee|tee-object)$/.test(word) || inPlace || gitMv) {
      const words = inPlace ? inPlaceFiles(word, seg.trim().match(/"[^"]*"|'[^']*'|\\S+/g).slice(1)) : tokens.slice(gitMv ? 2 : 1);
      // 07/12: the value is judged, not the word - \`f=<a law>; sed -i ... "$f"\` passed, \`$f\` itself holds no / or .
      for (const a of words) if (a && !a.startsWith("-") && /[\\/.]/.test(EXPAND(a))) flagWritePath(a, "writing (" + word + ") into");
    }
    // 2c writers whose target the lines above missed (audit 04/12): a named destination (\`Copy-Item -Destination\`,
    //    \`Expand-Archive -DestinationPath\`, \`unzip -d\`, \`tar -C\`), a tool that rewrites its file arguments
    //    (\`prettier --write\`, \`eslint --fix\`), and a .NET file call (\`[IO.File]::WriteAllText('p', ...)\`) - every quoted
    //    argument of the call is judged.
    const DEST = { "copy-item": "destination", cpi: "destination", "move-item": "destination", mi: "destination",
      "expand-archive": "destinationpath", unzip: "d", curl: "o|-output", wget: "o|-output-document", "invoke-webrequest": "outfile", iwr: "outfile" };
    tokens.forEach((t, i) => {
      const named = DEST[word] && new RegExp("^-(?:" + DEST[word] + ")(?::(.+))?$", "i").exec(t);
      if (named) flagWritePath(named[1] || tokens[i + 1] || "", "writing (" + word + " " + t.split(":")[0] + ") into");
    });
    if (/^expand-archive$/.test(word)) { const pos = tokens.slice(1).filter((a) => a && !a.startsWith("-")); if (pos[1]) flagWritePath(pos[1], "writing (expand-archive) into"); }
    if ((word === "prettier" && tokens.some((t) => /^(--write|-w)$/.test(t))) || (word === "eslint" && tokens.includes("--fix"))) {
      for (const a of tokens.slice(1)) if (a && !a.startsWith("-")) flagWritePath(a, "rewriting (" + word + ") in");
    }
    const NET_WRITE = /\\[(?:system\\.)?io\\.(?:file|directory)\\]::(?:write\\w*|append\\w*|create\\w*|copy|move|replace|open|delete)\\s*\\(([^)]*)\\)/gi;
    for (let m; (m = NET_WRITE.exec(seg)); ) {
      for (const q of m[1].match(/(["'])[^"']+\\1/g) || []) flagWritePath(q.slice(1, -1), "writing (a .NET file call) into");
    }
    if (SEG_INTERP.test(word) && writesFile(seg)) {
      for (const tok of (writeTargets(seg) ?? payloadPaths(seg)).split(/[\\s'"(),]+/)) { // only the written targets when plain
        // Do NOT require the token to contain a \`/\`: a protected path is often a BARE NAME at the repo root
        // (\`.vault\` · \`attic\` · \`data\`) — measured 2026-08-26 across 7 of 9 PBI repos, and at first they slipped clean through
        // by the "must contain /" condition. \`underProtected\` is the real decider; a meaningless token
        // (\`w\` · \`1\`) matches no path, so it produces no false positive.
        if (!tok || tok.startsWith("-")) continue;
        flagWritePath(tok, "writing (through " + word + ") into");
      }
    }
    // 3b a script FILE run by an interpreter (\`node x.mjs\`): the command line names no path, the file does (measured
    //    2026-10-16: a scratch script wrote into the parts store with \`join(root, "docs_template", "_Store", ...)\` and
    //    the guard never saw it). Read the file (up to 256 KB) and judge it like a payload: it writes AND names a
    //    protected path, as one quoted literal or, for a nested path, every segment as its own quoted literal. A path that
    //    only arrives at run time (argv, a value read from disk) is still not seen. Only an ad hoc script is judged: one
    //    outside the repo (a scratch folder) or inside it but neither tracked nor ignored — committed code and build output
    //    (the repo's own CLI, its scripts, this guard) are reviewed code and name protected paths on purpose.
    const adHoc = (abs) => {
      const rel = relToRoot(abs);
      if (rel.startsWith("..") || path.isAbsolute(rel)) return true;
      try {
        const out = require("node:child_process").execFileSync("git", ["-C", ROOT, "ls-files", "--others", "--exclude-standard", "--", rel],
          { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true, timeout: 5000 });
        return out.trim() !== "";
      } catch { return false; }
    };
    if (SEG_INTERP.test(word)) {
      const at = tokens.findIndex((t, i) => i > 0 && t && !t.startsWith("-")), scriptTok = at < 0 || tokens.slice(1, at).includes("-") ? "" : tokens[at].replace(/^["']|["']$/g, "");
      const file = /\\.(m?js|cjs|ts|py|ps1|sh)$/i.test(scriptTok) ? path.resolve(ROOT, scriptTok) : "";
      let body = "";
      try { if (file && fs.statSync(file).size < 262144 && adHoc(file)) body = fs.readFileSync(file, "utf8"); } catch { body = ""; }
      // 19/12: join(<a temp folder this script made with mkdtempSync>, ...) is a path in that folder, not the repo's (never with "..")
      const tmpVars = [...body.matchAll(/(?:const|let|var)\\s+(\\w+)\\s*=\\s*(?:fs\\.)?mkdtempSync\\(/g)].map((m) => m[1]);
      if (tmpVars.length) body = body.replace(new RegExp("\\\\b(?:path\\\\.)?join\\\\(\\\\s*(?:" + tmpVars.join("|") + ")\\\\s*,[^()]*\\\\)", "g"), (m) => (m.includes("..") ? m : "TMPPATH"));
      if (body && writesFile(body)) { for (const t of (writeTargets(body) ?? scriptWriteTargets(body) ?? payloadPaths(body)).split(/[\\s'"\`(),;]+/)) if (/[\\w*]\\.\\w{1,8}$/.test(t)) WROTE.add(relToRoot(t));
        // 07/12: a path handed to the script as an argument is the path it writes as much as one written inside it
        for (const a of tokens.slice(2)) { const p = a.replace(/^["']|["']$/g, ""); if (p && !p.startsWith("-") && /[\\/.]/.test(EXPAND(p))) flagWritePath(p, "writing (through the script " + scriptTok + ") into"); } body = scriptWriteTargets(body) ?? body; // 21/12: only where it writes (guard-src-12)
        const Q = "[" + String.fromCharCode(34, 39, 96) + "]";
        const SEP = "[/" + String.fromCharCode(92, 92) + "]";
        // 07/12: an absolute path ("D:/repo/docs_template/_Store/...") names the protected prefix after a separator, not a quote
        const LEAD = "(?:" + Q + "|" + SEP + ")";
        const esc = (s) => String(s).split(".").join("[.]");
        for (const prefix of POLICY.protected_write || []) {
          const parts = String(prefix).split("/").filter(Boolean);
          const tail = parts.length > 1 || prefix.includes(".") ? "(?:" + Q + "|" + SEP + ")" : SEP;
          // a one-word prefix (data · attic) after a separator is any folder of that name: it still needs its quote
          const literal = new RegExp((parts.length > 1 || prefix.includes(".") ? LEAD : Q) + esc(prefix) + tail).test(body);
          const pieces = parts.length > 1 && parts.every((s) => new RegExp(Q + esc(s) + Q).test(body));
          if (!literal && !pieces) continue;
          if (consumeFlag("docs_write", bare)) break;
          deny("BLOCKED (guard layer 1): the script \`" + scriptTok + "\` writes and names the protected path \`" + prefix +
            "\` - " + writeReason(prefix) +
            "\\nDid the user approve it this session? -> create the flag \`" + POLICY.flags_dir + "/" + POLICY.flags.docs_write +
            "\` and try again (the flag is good for ONE use).");
        }
      }
    }
  }

  // ── OUTSIDE THE PROJECT 1: absolute write targets (see WORKING OUTSIDE THE PROJECT above) ──
  // One flag for the whole command line (\`bare\`), the same shape as every branch above.
  const WRITERS = /^(mkdir|md|new-item|ni|set-content|sc|add-content|ac|out-file|tee|tee-object|touch)$/;
  // PowerShell cmdlets: the path is \`-Path\`/\`-FilePath\`/\`-LiteralPath\` or the FIRST positional argument -
  // NOT \`-Value\` (\`Set-Content a.txt -Value /usr/bin\` writes a.txt, it does not write /usr/bin).
  const PS_WRITERS = /^(new-item|ni|set-content|sc|add-content|ac|out-file|tee-object)$/;
  const PS_PATH_PARAM = /^-(path|filepath|literalpath|pspath)$/i;
  const PS_SWITCH = /^-(force|nonewline|append|noclobber|passthru|whatif|confirm|asbytestream|verbose)$/i;
  // a plain path argument is judged where the segment runs (after a \`cd\`) and with literal variables expanded; a payload
  // token (strict) is judged as written
  const outsideHit = (tok, how, strict) => {
    const t = strict ? tok : inFolder(tok, CUR_BASE, EXPAND);
    if (isOutside(t, strict)) { layoutDeny(t); denyOutside(how + " \`" + String(tok) + "\` - that is OUTSIDE the project", bare, t); }
  };
  // what a payload writes (07/12: not its data): a relative file where the code runs, every other word as each() judges it
  const codeHits = (text, how, each) => {
    const said = writeTargets(text) ?? payloadPaths(text);
    for (const f of quotedFiles(said)) outsideHit(f, how, false);
    for (const tok of said.split(/[\\s'"(),]+/)) if (tok && !tok.startsWith("-")) each(tok);
  };
  for (const seg of splitSegments(bare)) {
    CUR_BASE = FOLDERS.get(seg) || process.cwd();
    const word = cmdWordOf(seg);
    for (const t of redirectTargets(seg)) outsideHit(t, "writing (redirection) into", false);
    const toks = shellWords(seg);
    const at = toks.findIndex((t) => cmdName(t) === word), args = at < 0 ? [] : toks.slice(at + 1);
    if (MOVERS.test(word)) {
      // cmd-native commands take \`/Y\` \`/E\` \`/MIR\` switches - not paths.
      const native = /^(robocopy|copy|move|ren|rename)$/.test(word);
      const plain = args.filter((t) => t && !t.startsWith("-") && !(native && /^\\/[A-Za-z0-9]+(:\\S*)?$/.test(t)));
      const removes = /^(mv|move|move-item|mi|rename|ren)$/.test(word);
      plain.forEach((a, i) => {
        const target = word === "robocopy" ? i === 1 : i === plain.length - 1;
        if (target) outsideHit(a, "writing (target of " + word + ") into", false);
        else if (removes) outsideHit(a, "MOVING AWAY (source of " + word + ")", false);
      });
    }
    if (WRITERS.test(word)) {
      if (PS_WRITERS.test(word)) {
        let positional = false;
        for (let i = 0; i < args.length; i++) {
          const a = args[i];
          const named = /^(-[A-Za-z]+):(.+)$/.exec(a);
          if (named) {
            if (PS_PATH_PARAM.test(named[1])) outsideHit(named[2], "writing (" + word + ") into", false);
            continue;
          }
          if (a.startsWith("-")) {
            if (PS_SWITCH.test(a)) continue;
            if (PS_PATH_PARAM.test(a)) outsideHit(args[i + 1] || "", "writing (" + word + ") into", false);
            i++;
            continue;
          }
          if (!positional) { positional = true; outsideHit(a, "writing (" + word + ") into", false); }
        }
      } else {
        for (const a of args) if (!a.startsWith("-")) outsideHit(a, "writing (" + word + ") into", false);
      }
    }
    // Interpreter payloads that write. The first plain argument is the SCRIPT being run (read, not written) - skip it.
    if (SEG_INTERP.test(word) && writesFile(seg)) {
      const script = args.find((t) => !t.startsWith("-")), how = "writing (through " + word + ") into";
      codeHits(seg, how, (tok) => { if (tok !== script) outsideHit(tok, how, true); });
    }
  }
  outsideByTool(bare, FOLDERS, EXPAND); // git -C · npm --prefix · sed -i after a cd (guard-src-8)
  // \`bare\` drops heredocs (false positives in commit messages are born there), but \`python - <<EOF\` IS the
  // script: when an interpreter is on the line, judge the heredoc bodies that write.
  if (anyCmdIs(cmd, SEG_INTERP)) {
    const HEREDOC = /<<-?\\s*(['"]?)(\\w+)\\1[^\\n]*\\n([\\s\\S]*?)^\\2\\b/gm;
    let h;
    while ((h = HEREDOC.exec(cmd))) {
      if (!writesFile(h[3])) continue;
      CUR_BASE = folderAt(cmd, h.index, EXPAND);
      // 07/12: a heredoc script wrote into a protected path with no flag - only an inline -e script and a script file were judged
      const how = "writing (through a heredoc script) into";
      codeHits(h[3], how, (tok) => { outsideHit(tok, how, true); flagWritePath(tok, how, true); });
    }
  }

  // ── OUTSIDE THE PROJECT 4: work on ANOTHER MACHINE (added 2026-10-07) ─────────────────
  //
  // Incident (session db-warehouse-fa, 2026-10-07): \`ssh <vm> "New-Item -ItemType Directory E:\\_retired\\...;
  // Export-ScheduledTask ... | Out-File ...; Unregister-ScheduledTask ..."\`, and before that two \`Register-ScheduledTask\`
  // - a new folder and Scheduler tasks created/deleted on a VM, unblocked: \`ssh\` was an ordinary command
  // whose quoted payload nobody judged. Now a remote runner works like an interpreter: once one is in command
  // position the WHOLE line is the payload (a PowerShell script block \`{ a; b }\` is split by \`;\` like any
  // line, so a single segment would miss half of it), and anything that CHANGES the other machine needs the
  // \`outside\` flag - the same flag as the branches above, because it is the same question: work outside the project.
  // Reading (Get-*, ls, cat, Test-Path, sqlcmd SELECT) passes.
  //
  // 🔴 LIMIT: a script FILE that lives on the other machine (\`ssh host "powershell -File C:\\job.ps1"\`) is invisible
  // (a LOCAL script piped in through stdin IS read - see \`fed\` below). 08/12: the whole line was judged as remote, so a read
  // was blocked for its data (747 real blocks 23/11-08/12, 473 of them reads); an ssh line is now judged on what reaches the
  // other machine (remoteJudge, part 9), and the whole-line test stays for what that judge cannot read (its tier B).
  const REMOTE_RUNNERS = /^(ssh|plink|psexec|psexec64|paexec|winrs)(\\.exe)?$/;
  const REMOTE_PS = /\\b(Invoke-Command|icm)\\b[^\\n]*\\s-(ComputerName|cn|Session|HostName|VMName|ContainerId)\\b|\\bEnter-PSSession\\b|\\betsn\\b|\\bCopy-Item\\b[^\\n]*\\s-ToSession\\b/i;
  const remoteLine = anyCmdIs(cmd, REMOTE_RUNNERS) || REMOTE_PS.test(bare);
  if (remoteLine) {
    const REMOTE_MUTATE = new RegExp([
      // PowerShell verbs that change state; the excluded nouns only build objects or steer the local session.
      "\\\\b(New|Set|Add|Remove|Register|Unregister|Install|Uninstall|Rename|Move|Copy|Clear|Enable|Disable|Start|Stop|Restart|Suspend|Resume|Grant|Revoke|Mount|Dismount|Initialize|Reset|Update|Publish|Expand|Compress)-(?!(Object|TimeSpan|Guid|Variable|PSSession|PSSessionOption|CimSession|CimSessionOption|Location|StrictMode|PSDebug|Sleep|Type|Member|Transcript|Host)\\\\b)[A-Za-z]\\\\w*",
      "\\\\bOut-File\\\\b", "\\\\bTee-Object\\\\b", "\\\\bExport-(Csv|Clixml|PfxCertificate|Certificate)\\\\b", "\\\\bFormat-Volume\\\\b", "-OutFile\\\\b",
      // native commands
      "\\\\b(mkdir|md|rmdir|rd|del|erase|rm|mv|cp|move|copy|xcopy|robocopy|touch|tee|chmod|chown|chgrp|ln|truncate|shutdown|reboot|useradd|userdel|usermod)\\\\b",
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
      // redirection into a file (not 2>&1, not > $null / /dev/null / nul, not -> or =>)
      "(?:^|[^\\\\d&<>=-])>{1,2}\\\\s*(?![&]|\\\\$null\\\\b|\\\\/dev\\\\/null\\\\b|nul\\\\b)[^\\\\s&|;>]",
    ].join("|"), "i");
    // A LOCAL script fed to the remote shell through stdin (reported 2026-10-07:
    // \`Get-Content x.ps1 | ssh host "powershell -Command -"\` · \`ssh host bash < x.sh\`): the line shows only \`ssh\`,
    // the payload is the FILE - and that file is local, so read it and judge its text too.
    let fed = "";
    for (const s of splitSegments(cmd)) {
      const files = [];
      if (/^(get-content|gc|cat|type)$/.test(cmdWordOf(s))) files.push(...shellWords(s).slice(1).filter((t) => t && !t.startsWith("-")));
      const lt = /(?<!<)<(?!<)\\s*(["']?)([^\\s"'|;&<>]+)\\1/.exec(s);
      if (lt) files.push(lt[2]);
      for (const f of files) {
        try {
          const p = path.resolve(process.cwd(), f);
          if (fs.statSync(p).size <= 2 * 1024 * 1024) fed += "\\n" + fs.readFileSync(p, "utf8");
        } catch {}
      }
    }
    let verdict;
    try {
      verdict = remoteJudge(cmd, REMOTE_MUTATE, (f) => {
        try { const p = path.resolve(process.cwd(), f); return fs.statSync(p).size <= 2 * 1024 * 1024 ? fs.readFileSync(p, "utf8") : ""; } catch { return ""; }
      });
    } catch { verdict = { tier: "B" }; } // the judge failing falls back to the whole-line test
    if (verdict.tier === "A" ? verdict.why : REMOTE_MUTATE.test(verdict.text || cmd) || (!verdict.text && fed && REMOTE_MUTATE.test(fed))) {
      denyOutside("a command that CHANGES ANOTHER MACHINE (ssh / Invoke-Command / psexec / winrs payload that creates, deletes or reconfigures - files, folders, scheduled tasks, services, registry, packages)" +
        (verdict.tier === "A" ? ": \`" + String(verdict.why).trim().slice(0, 80) + "\`" : ""), bare);
    }
  }
  // Copying ONTO another machine: \`scp a.txt host:/x\` · \`rsync -a dir user@host:dir\` (a drive letter \`C:\` is not a host).
  for (const s of splitSegments(bare)) {
    if (!/^(scp|pscp|rsync)(\\.exe)?$/.test(cmdWordOf(s))) continue;
    const args = shellWords(s).slice(1).filter((t) => t && !t.startsWith("-"));
    const dest = args[args.length - 1] || "";
    if (/^([^@\\s:\\/\\\\]+@)?[A-Za-z0-9][\\w.-]+:/.test(dest)) {
      denyOutside("copying ONTO another machine (\`" + dest + "\`)", bare);
    }
  }

`;
