// Part 6 of the guard.cjs source (guard-gen.ts joins the parts in order; cut by line so the output is unchanged).
export const GUARD_SRC_6 = `  // ── OUTSIDE THE PROJECT 5: a WRITING \`zemory\` command aimed at ANOTHER repo (added 2026-10-07, rule audit) ──
  // 02_RULES §Phạm vi project, "vế ngược": \`zemory\` writes by its target (\`--root\`, or the cwd after \`cd\`) — run against a
  // repo you only came to READ, it writes into that repo and its DB. Read-only verbs (doctor · validate · conform · peers ·
  // paths check · plan/changelog/memory search · \`sync --check\`) pass. Same \`outside\` flag as the branches above.
  const ZEMORY_WRITE =
    /\\bzemory(\\.cmd|\\.ps1)?\\s+(init|reindex|archive|migrate|hook\\s+(guard|install|uninstall)|sync(?![^\\n;|&]*--check)|memory\\s+(scan|sync|import|embed|digest|relocate|forget|vectors-catchup|keygen))\\b/i;
  if (ZEMORY_WRITE.test(bare)) {
    const rootArg = /--root\\s+("[^"]+"|'[^']+'|[^\\s;|&]+)/.exec(bare);
    const cdArg = /(?:^|[;&|]\\s*)(?:cd|Set-Location|sl|pushd)\\s+(?:-Path\\s+)?("[^"]+"|'[^']+'|[^\\s;|&]+)/i.exec(bare);
    const target = (rootArg && rootArg[1]) || (cdArg && cdArg[1]);
    if (target && isOutside(target, false)) {
      // the target goes to denyOutside so a scope line for that repo covers it (19/12: a job the person gave on a new repo asked
      // again at every zemory sync, the scope never matched with no target)
      denyOutside("a zemory command that WRITES, aimed at another repo \`" + target.replace(/^["']|["']$/g, "") + "\` - it writes into that repo and its DB", bare, target);
    }
  }

  // ── OUTSIDE THE PROJECT 2 + 3: SQL that reaches past the repo ─────────────────────────
  // Judged ONLY when a SQL client or an interpreter is in command position - \`grep sp_configure\`,
  // \`git log\`, \`cat x.sql\` merely MENTION the words. Matched against the ORIGINAL command, not \`bare\`:
  // SQL is very often a heredoc fed to python/sqlcmd, and \`bare\` has dropped exactly that.
  const rawSegs = splitSegments(cmd);
  const sqlCtx = rawSegs.some((s) => /^(sqlcmd|osql|bcp|invoke-sqlcmd)$/.test(cmdWordOf(s)) || SEG_INTERP.test(cmdWordOf(s))) || remoteLine;
  if (sqlCtx) {
    const SQL_FILE_WRITE =
      /\\bBACKUP\\s+(DATABASE|LOG)\\b[\\s\\S]*?\\bTO\\s+DISK\\b|\\bRESTORE\\b[\\s\\S]*?\\bFROM\\s+DISK\\b|\\bWITH\\b[\\s\\S]*?\\bMOVE\\s+\\S+\\s+TO\\b|\\bCREATE\\s+DATABASE\\b[\\s\\S]*?\\bFILENAME\\b/i;
    const SQL_SERVER_CFG =
      /\\bsp_configure\\b|\\bRECONFIGURE\\b|\\bsp_addlinkedserver\\b|\\bsp_addlinkedsrvlogin\\b|\\bsp_dropserver\\b|\\b(CREATE|DROP|ALTER)\\s+DATABASE\\b/i;
    if (SQL_FILE_WRITE.test(cmd)) {
      denyOutside("SQL that makes the SERVER write files on its own disk (BACKUP/RESTORE ... DISK, WITH MOVE, CREATE DATABASE ... FILENAME)", bare);
    }
    if (SQL_SERVER_CFG.test(cmd)) {
      denyOutside("SQL that changes the SERVER configuration (sp_configure/RECONFIGURE, linked servers, CREATE/DROP/ALTER DATABASE)", bare);
    }
    const allowSrv = (POLICY.allowed_sql_servers || []).map(normServer).filter(Boolean);
    if (allowSrv.length) {
      for (const s of sqlTargets(cmd, rawSegs)) {
        if (!allowSrv.includes(s)) {
          denyOutside("SQL aimed at the server \`" + s + "\`, which is not in the marker's allowedSqlServers (" + allowSrv.join(", ") + ")", bare);
        }
      }
    }
  }

  // Reading the contents of a key file through the shell - the same rule as checkRead.
  //
  // Scan ONLY tokens that LOOK LIKE A FILE BEING READ, not every token in the command line.
  // The old build scanned everything: if the command line CONTAINED \`head\`/\`cat\`/... then every token was compared, so
  // \`grep -rln "id_rsa" src/ | head\` was blocked - the key name was in the SEARCH PATTERN, not
  // a file being read. That is exactly the wrong-block measured 2026-08-11 (it blocked the very
  // audit command sent to inspect git history), and rule 7 exists to catch this class: a gate that blocks wrongly makes
  // people find a way around, and then the whole gate means nothing.
  //
  // Three signs count as "a file being read" - all of them caught real cases:
  //   1. the token holds a path separator  ->  cat /etc/ssh/id_rsa
  //   2. a token standing RIGHT AFTER a reading command (skipping -x flags)  ->  cat id_rsa | grep x
  //   3. token cuoi cau  ->  head id_rsa
  const READER = /^(cat|less|more|head|tail|type|base64|xxd|od|strings|cp|scp)$/;
  if (/\\b(cat|less|more|head|tail|type|base64|xxd|od|strings|cp|scp)\\b/.test(bare)) {
    const toks = cmd.split(/[\\s'";|&]+/).filter(Boolean);
    let afterReader = false;
    // A WHOLE key file copied as a file passes (user, 2026-11-16: "copying the file has nothing to do with it - the point is
    // that the contents never show in the chat, and are never copied, edited or deleted into a file"). A plain copy (cp ·
    // scp · rsync · Copy-Item, or cat redirected with >) with no pipe and no command that shows contents moves bytes from
    // file to file; nothing reaches the transcript. Anything else touching a key file stays blocked, with no flag.
    const wholeCopy = isWholeFileCopy(cmd);
    toks.forEach((tok, i) => {
      const bareTok = tok.replace(/^["']|["']$/g, "");
      const looksLikePath = /[\\/\\\\]/.test(bareTok);
      const isLast = i === toks.length - 1;
      const suspect = looksLikePath || afterReader || isLast;
      if (READER.test(bareTok.replace(/\\\\/g, "/").split("/").pop() || "")) {
        afterReader = true;
      } else if (!bareTok.startsWith("-")) {
        afterReader = false;
      }
      if (!suspect) return;
      const name = bareTok.replace(/\\\\/g, "/").split("/").pop();
      if (name && nameMatches(name, POLICY.key_read_block || [])) {
        if (wholeCopy) return;
        deny("BLOCKED (guard layer 1): a shell command touching the contents of the key file \`" + name + "\` - " + POLICY.key_read_reason);
      }
    });
  }
}

// A whole key file copied file to file: its bytes never reach the transcript (see checkBash above). No pipe (a pipe hands
// the contents to another command; || is not one), no command that shows or searches contents, and either a copy verb or
// cat whose output goes to a file (>) - a bare cat prints into the chat.
function isWholeFileCopy(cmd) {
  if (/\\|/.test(cmd.replace(/\\|\\|/g, ""))) return false;
  if (/\\b(head|tail|less|more|base64|xxd|od|strings|type|echo|printf|Get-Content|gc|Select-String|sls|findstr|grep|sed|awk)\\b/i.test(cmd)) return false;
  const copyVerb = /\\b(cp|scp|rsync|Copy-Item|copy)\\b/i.test(cmd);
  // > makes a copy; >> appends the contents into another file, which is exactly what stays blocked
  if (/>>/.test(cmd)) return false;
  const catToFile = /\\bcat\\b[^;&>]*>\\s*\\S/.test(cmd);
  if (/\\bcat\\b/.test(cmd) && !catToFile) return false;
  return copyVerb || catToFile;
}

function main() {
  let payload;
  try {
    // Strip the BOM before parsing: a PowerShell 5.1 pipe inserts U+FEFF at the head of stdin (measured
    // 2026-08-07 — the same family as the BOM marker bug), and without stripping it every rule goes silent (fail-open).
    payload = JSON.parse(fs.readFileSync(0, "utf8").replace(/^\\uFEFF/, ""));
  } catch {
    process.exit(0); // input unreadable means no verdict - a broken guard must not block blindly
  }
  const tool = payload.tool_name || "";
  const ti = payload.tool_input || {};
  // LAW HOLD (act-doors.cjs lawLatch): a block pointed at its law; every other call waits until the agent has read it whole
  SID = String(payload.session_id || ""); TRANSCRIPT = String(payload.transcript_path || "");
  let held = null;
  try { held = require(path.join(HERE, "act-doors.cjs")).lawLatch(payload, ROOT); } catch { held = null; }
  if (held) deny(held); holdWord(tool, ti); // guard-src-14.ts
  // Recognise by the SHAPE of the call, not by a fixed list of NAMES.
  // Measured 2026-08-20: the guard only knew the name \`Bash\`, so EVERY command-guarding branch (an unrequested git push,
  // git add -A, secrets into git, recursive deletes) could be bypassed entirely by switching to the
  // \`PowerShell\` tool - the MAIN terminal tool on Windows, available in the SAME session. The recognising regex
  // still worked (the Bash branch catches PowerShell syntax too); only the NAME gate judged wrongly.
  // Hence: anything carrying \`command\` is inspected as a shell command whatever the tool is called - and it keeps working with
  // future tools without bumping zemory.
  const isCommandTool = typeof ti.command === "string" && ti.command !== "";
  const isWriteTool = tool === "Write" || tool === "Edit" || tool === "MultiEdit" || tool === "NotebookEdit";
  if (isWriteTool) {
    const p = ti.file_path || ti.notebook_path || "";
    if (p) checkWrite(relToRoot(p));
    // 02-10 (b) (plan/27 §2h, 2026-10-14): a rule never disappears from a rule set without the user's word. An edit of
    // 01_CONSTITUTION / 02_RULES (templates included) that drops a rule number is blocked; retiring a rule keeps its
    // number and marks it abolished, so it is not a loss.
    if (p && /(^|\\/)(01_CONSTITUTION|02_RULES)\\.md$/i.test(relToRoot(p).replace(/\\\\/g, "/"))) {
      const isHp = /01_CONSTITUTION\\.md$/i.test(p);
      const ids = (s) => {
        const out = new Set();
        const re = isHp ? /^(\\d{1,2})\\.\\s/gm : /(?:^|\\s)\`?(0[12]-\\d{1,3})\`?(?=\\s)/gm;
        for (const m of String(s || "").matchAll(re)) out.add(m[1]);
        return out;
      };
      let before = "", after = "";
      if (tool === "Write") {
        try { before = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : ""; } catch { before = ""; }
        after = ti.content || "";
      } else if (tool === "Edit" || tool === "MultiEdit") {
        // A rule MOVED within the file is not lost: apply the replacements to the whole file and compare the results. When a
        // replacement cannot land (file unreadable, old text absent) the snippets are compared instead.
        const edits = tool === "MultiEdit" ? ti.edits || [] : [ti];
        let whole = null;
        try { whole = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null; } catch { whole = null; }
        if (whole !== null && edits.length && edits.every((e) => e.old_string && whole.includes(e.old_string))) {
          before = whole; after = whole;
          for (const e of edits) after = e.replace_all ? after.split(e.old_string).join(e.new_string || "") : after.replace(e.old_string, () => e.new_string || "");
        } else {
          for (const e of edits) { before += "\\n" + (e.old_string || ""); after += "\\n" + (e.new_string || ""); }
        }
      }
      const kept = ids(after);
      const lost = [...ids(before)].filter((x) => !kept.has(x));
      if (lost.length && !consumeFlag("delete", relToRoot(p))) {
        deny("BLOCKED (guard layer 1): Rule_Gate_10_DestructiveOps - this edit removes rule " + lost.join(", ") + " from " + relToRoot(p) +
          " - a rule is never deleted without the user's word; to retire one, keep its number and mark it abolished." + flagTip("delete"));
      }
    }
    // The folder harness twin (2026-10-15): one rule = one folder, its number on the \`id:\` line of the part's main file.
    // Deleting the folder is a recursive delete (blocked above); rewriting or dropping the \`id:\` line is the other way
    // a number leaves, and the .md regex above never saw these files.
    // The header file is named after its folder (plan/28 §0p); an older copy still has RULE.md.
    // a law may sit one folder deeper, in its code of law / chapter (01_LAW/_Rule/01_Harness/<rule>/, plan/29)
    if (p && /(^|\\/)(01_LAW\\/_Rule|01_LAW\\/_Cons|01_RULES|02_CONSTITUTION|01_CONSTITUTION|02_RULES)\\/(?:\\d{2}_[A-Za-z]+\\/)?([^/]+)\\/(RULE|\\3)\\.md$/i.test(relToRoot(p).replace(/\\\\/g, "/"))) {
      const idOf = (s) => { const m = String(s || "").match(/^id:\\s*(\\S+)/m); return m ? m[1] : null; };
      let before = "", after = "";
      if (tool === "Write") {
        try { before = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : ""; } catch { before = ""; }
        after = ti.content || "";
      } else {
        // Edit / MultiEdit: apply the replacements to the file as it is, then read the id of the result.
        try { before = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : ""; } catch { before = ""; }
        after = before;
        const edits = tool === "MultiEdit" ? ti.edits || [] : [ti];
        for (const e of edits) after = e.replace_all ? after.split(e.old_string || "").join(e.new_string || "") : after.replace(e.old_string || "", () => e.new_string || "");
      }
      const was = idOf(before), now = idOf(after);
      const lost = was && was !== now ? [was] : [];
      if (lost.length && !consumeFlag("delete", relToRoot(p))) {
        deny("BLOCKED (guard layer 1): Rule_Gate_10_DestructiveOps - this edit removes rule " + lost.join(", ") + " from " + relToRoot(p) +
          " - a rule is never deleted without the user's word; to retire one, keep its number and mark it abolished." + flagTip("delete"));
      }
    }
    // An internal network address never enters a tracked file (plan/27 §0b) - the write-time twin of the
    // no-data-in-git ratchet: the same full-4-octet private ranges (10.x left out, it collides with version numbers)
    // plus every address bound to THIS machine's cards. Only NEW addresses count; git-ignored files and tests pass.
    if (p) {
      const relP = relToRoot(p).replace(/\\\\/g, "/");
      const inside = !relP.startsWith("..") && !path.isAbsolute(relP);
      const text = (s) => String(s || "");
      let before = "", after = "";
      if (tool === "Write") { try { before = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : ""; } catch { before = ""; } after = text(ti.content); }
      else if (tool === "Edit") { before = text(ti.old_string); after = text(ti.new_string); }
      else if (tool === "MultiEdit") { for (const e of ti.edits || []) { before += "\\n" + text(e.old_string); after += "\\n" + text(e.new_string); } }
      else after = text(ti.new_source);
      if (inside && !/^backend\\/test\\//.test(relP) && after) {
        const own = [];
        try {
          for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) {
            if (a.family === "IPv4" && !a.internal) own.push(a.address);
          }
        } catch { /* no interfaces readable - the range check still runs */ }
        const found = new Set();
        for (const m of after.matchAll(/\\b(?:192\\.168|172\\.(?:1[6-9]|2\\d|3[01]))\\.\\d{1,3}\\.\\d{1,3}\\b/g)) found.add(m[0]);
        for (const ip of own) if (new RegExp("\\\\b" + ip.replace(/\\./g, "\\\\.") + "\\\\b").test(after)) found.add(ip);
        const fresh = [...found].filter((ip) => !before.includes(ip));
        let ignored = false;
        if (fresh.length) {
          try { require("node:child_process").execFileSync("git", ["-C", ROOT, "check-ignore", "-q", "--", relP], { stdio: "ignore", windowsHide: true, timeout: 5000 }); ignored = true; }
          catch { ignored = false; }
        }
        if (fresh.length && !ignored && !consumeFlag("docs_write", relP)) {
          deny("BLOCKED (guard layer 1): an internal network address (" + fresh[0] + ") in the tracked file " + relP +
            " - it maps the private network; use a documentation range (192.0.2.x · 198.51.100.x) instead." + flagTip("docs_write"));
        }
      }
    }
    // OUTSIDE THE PROJECT 1 through the file tools - fingerprint = the path.
    if (p && isOutside(p, false)) { layoutDeny(p); denyOutside("writing \`" + p + "\` - that is OUTSIDE the project", p, p); }
    // OVERWRITING = losing the old content, as good as a delete. \`Write\` replaces the WHOLE file; \`Edit\`
    // does not (it edits a region), so ONLY \`Write\` is asked about.
    //
    // Why ASK rather than FORBID (user ruling 2026-08-11): overwriting is an ordinary everyday
    // operation, and forbidding it outright turns the gate into noise that gets ignored. But it is irreversible, so
    // there must be a warning FIRST - in the spirit of "an irreversible rule needs a machine latch".
    //
    // Applied ONLY inside the repo tree: files in a temp or scratchpad folder are overwritten constantly, and blocking there
    // creates noise while protecting nothing.
    // A one-use flag is not content: rewriting a used one is how a new approval is recorded, never a loss.
    if (tool === "Write" && p && !isFlagFile(relToRoot(p).replace(/\\\\/g, "/"))) {
      const rel = relToRoot(p);
      const inside = !rel.startsWith("..") && !path.isAbsolute(rel);
      let sizeNow = 0;
      try {
        sizeNow = fs.existsSync(p) ? fs.statSync(p).size : 0;
      } catch {
        sizeNow = 0; // cannot stat means no verdict (fail-open)
      }
      if (inside && sizeNow > 0 && !consumeFlag("overwrite", rel)) {
        deny("WARNING (guard layer 1): OVERWRITING \`" + rel + "\` (" + sizeNow + " bytes present) - " +
          "the old content is gone for good and cannot be undone.\\nASK THE USER first." + flagTip("overwrite") +
          "\\nTo change only a region use Edit - Edit is NOT asked about.");
      }
    }
  } else if (tool === "Read") {
    if (ti.file_path) checkRead(relToRoot(ti.file_path));
  } else if (isCommandTool) {
    checkBash(String(ti.command));
  }
  // 02-25 SQL ONE WAY (02-25_sql-one-way.cjs, policy.sql) - new inline SQL in code is blocked; the message carries the rule.
  // Present only when the repo has a named-SQL store file. A failure of the hook itself lets the action through.
  if (isWriteTool && POLICY.sql) {
    let sqlMsg = null;
    try { sqlMsg = require(path.join(HERE, "02-25_sql-one-way.cjs")).check(payload, ROOT, POLICY); } catch { sqlMsg = null; }
    if (sqlMsg) deny(sqlMsg);
  }
`;
