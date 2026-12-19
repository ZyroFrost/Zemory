// Part 7 of the guard.cjs source (guard-gen.ts joins the parts in order; cut by line so the output is unchanged).
export const GUARD_SRC_7 = `  // RULE HOOKS (policy.rule_hooks, plan/27 §3): each returns null, a block message, or { msg, flag, subject } = blocked
  // unless the one-use flag is granted. A failing hook lets the action through (HP article 9).
  const verdict = (r, label) => {
    if (!r) return;
    if (typeof r === "object") {
      // a hook's outside block that names its target is covered by a scope line for that folder (19/12: zemory sync in a repo
      // the person gave as a job asked again every time - the scoped flag is never spent as a one-use one)
      if (r.flag === "outside" && r.target) { const sc = scopeOf(), t = normPath(r.target); if (sc && (t === sc.dir || t.startsWith(sc.dir + "/"))) return; }
      if (r.flag && consumeFlag(r.flag, r.subject || label)) return;
      deny(r.msg + (r.flag ? flagTip(r.flag) : ""));
    }
    deny(String(r));
  };
  for (const h of POLICY.rule_hooks || []) {
    let r = null;
    try { r = require(path.join(HERE, h.file)).check(payload, ROOT, POLICY); } catch { r = null; }
    verdict(r, h.file);
  }
  // FOLDER HARNESS (plan/28 §0d): every rule folder that carries hooks, same contract as above. A rule that took in another
  // rule (plan/28 §0q) carries one hook*.cjs per check (hook.cjs · hook_names.cjs …); each one its gate.json › hook names is
  // called (08/12: Rule_Gate_102's flow test hook_test.cjs, beside its hook, ran on every call and left files in the temp folder).
  for (const d of POLICY.rule_dirs || []) {
    let files = [], listed;
    try { files = fs.readdirSync(path.join(ROOT, d)).filter((f) => /^hook[\\w-]*\\.cjs$/.test(f)).sort(); } catch { files = []; }
    try { listed = [JSON.parse(fs.readFileSync(path.join(ROOT, d, "gate.json"), "utf8")).hook].flat().filter(Boolean); } catch { listed = null; }
    if (listed && listed.length) files = files.filter((f) => listed.includes(f));
    for (const f of files) {
      let r = null;
      try { r = require(path.join(ROOT, d, f)).check(payload, ROOT, POLICY); } catch { r = null; }
      verdict(r, d + "/" + f);
    }
  }
  // ACTION DOORS (act-doors.cjs, policy.act_doors): a judgment law's reminder on the agent's own call, once per session.
  // A failure of the file itself lets the action through.
  if ((POLICY.act_doors || []).length) {
    let actMsg = null;
    try { actMsg = require(path.join(HERE, "act-doors.cjs")).check(payload, ROOT, POLICY); } catch { actMsg = null; }
    if (actMsg) deny(actMsg);
  }
  // REPLY DOOR (reply-door.cjs, 06/12): the laws judged in what the agent says (27 · 95 · 100), judged on the text written
  // since the last tool result before this call runs, not only at the end of the turn. A failure lets the call through.
  let replyMsg = null;
  try { replyMsg = require(path.join(HERE, "reply-door.cjs")).check(payload, ROOT); } catch { replyMsg = null; }
  if (replyMsg) deny(replyMsg);
  // SESSION LAUNCH (session-latch.cjs, skill session-launch): one live session per repo, one opened session alive at a time
  // on the machine; the flag .allow-launch opens one more on the word of the person. A failure of the file lets the call through.
  if (isCommandTool) {
    let lr = null;
    try { lr = require(path.join(HERE, "session-latch.cjs")).check(payload, ROOT, POLICY); } catch { lr = null; }
    verdict(lr, "session-latch");
  }
  // SESSION CLOSE (session-latch.cjs checkClosed, 05/12): after a kill of a named claude.exe, every call waits until its
  // Windows Terminal window is closed (measured by its title); the close itself passes. A failure lets the call through.
  let cr = null;
  try { cr = require(path.join(HERE, "session-latch.cjs")).checkClosed(payload, ROOT, POLICY); } catch { cr = null; }
  verdict(cr, "session-close");
  // READ BEFORE WRITE (02-59_read-first.cjs, policy.read_first) - LAST, so the more specific blocks above keep their message.
  // A failure of the latch itself lets the action through: a broken guard must not block blindly.
  let rfMsg = null;
  try { rfMsg = require(path.join(HERE, "02-59_read-first.cjs")).readFirst(payload, ROOT, POLICY); } catch { rfMsg = null; }
  if (rfMsg) deny(rfMsg);
  process.exit(0);
}
main();
`;
