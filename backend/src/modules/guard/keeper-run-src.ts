// Is this call made in the harness keeper's own run? One source for the two doors that let it edit without a flag: the guard (guard-src-1.ts, a
// plan) and the hook of Rule_Gate_83 (02-83_harness-from-store.ts, a Cons.md). The variable alone proves nothing - any agent can start a child
// session with it - so the app writes the run down in its own data (jobs/keeper.ts): the session id it gave, the repo and its own process.
// The home folder is the account's, never the one a variable names. Whatever cannot be read is no keeper's run.
export const KEEPER_RUN_SRC = String.raw`
function keeperRun(root, session) {
  if (process.env.ZEMORY_KEEPER !== "1" || !session) return false;
  try {
    const home = path.join(require("node:os").userInfo().homedir, ".zemory");
    let data = home;
    try { data = JSON.parse(fs.readFileSync(path.join(home, "location.json"), "utf8").replace(/^\uFEFF/, "")).dataDir || home; } catch { /* the app's data was never moved */ }
    const run = JSON.parse(fs.readFileSync(path.join(data, "keeper", "run.json"), "utf8"));
    const same = (p) => path.resolve(String(p)).replace(/\\/g, "/").toLowerCase();
    if (run.session !== session || same(run.root) !== same(root)) return false;
    process.kill(run.pid, 0); // the app's run still lives
    return true;
  } catch { return false; }
}
// The gate.json of a skill the repo made itself: its SKILL.md is there and carries no from: line, the stamp of a copy from HS.
// What may change in the file is held by the hook of Rule_Gate_83, for both doors.
function keeperReminder(root, rel, tool, session) {
  const m = /^\.claude\/skills\/([^\/]+)\/gate\.json$/i.exec(rel);
  if (!m || tool !== "Edit") return false;
  try { if (/^from:/m.test(fs.readFileSync(path.join(root, ".claude", "skills", m[1], "SKILL.md"), "utf8"))) return false; } catch { return false; }
  return keeperRun(root, session);
}
`;
