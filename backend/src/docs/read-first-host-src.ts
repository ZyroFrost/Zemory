import { posix } from "node:path";

// The part of the read-before-write latch (02-59) that asks which repo a written file belongs to (23/12). The doors on a path ("whoever writes
// frontend/ reads the app's skill first") were asked only about Write / Edit of a file in the session's own repo. Measured since 08/12: seven
// sessions of departments wrote 280 times into the pages of an app without its skill, and 135 of 198 shell writes of a repo's own pages came
// before the skill was read. READ_FIRST_SOURCE joins this in after the ledger half: fs, path, norm and coverage of the joined source are in
// scope. String.raw: DO NOT use backticks or dollar-brace inside the source below.
/** The file this latch is written to, beside guard.cjs. */
export const READ_FIRST_FILE = "02-59_read-first.cjs";
/** Where a repo keeps the guard and its policy.json, seen from its agent folder, newest layout first (guard-gen.ts hooksDirOf). */
export const GUARD_AT = ["01_LAW/_Rule/Rule_Gate_55_ZemoryHookGuard", "01_LAW/_Rule/01_Harness/Rule_Gate_59_ReadFirst", "01_LAW/_Rule/Rule_Gate_59_ReadFirst", "../hooks"];
export const READ_FIRST_HOST = `const POLICY_AT = ${JSON.stringify(GUARD_AT.map((at) => posix.join("docs/agent", at)))};` + String.raw`
function policyOf(host) {
  for (const at of POLICY_AT) {
    try { return JSON.parse(fs.readFileSync(path.join(host, at, "policy.json"), "utf8")).read_first || null; } catch { /* not kept there */ }
  }
  return null;
}
// The other repo a file belongs to: the nearest folder above it that carries a harness. null = this repo, or no repo of the harness.
function hostOf(abs, root) {
  const me = norm(root);
  for (let dir = path.dirname(abs), i = 0; i < 40; i++, dir = path.dirname(dir)) {
    const d = norm(dir);
    if (d === me || me.startsWith(d + "/") || path.dirname(dir) === dir) return null;
    if (fs.existsSync(path.join(dir, "docs", ".harness.json"))) return dir;
  }
  return null;
}
const plainText = (p) => { try { return fs.readFileSync(p, "utf8").split("\r\n").join("\n"); } catch { return null; } };
// The same file in the session's own repo, when it says the same: a skill both repos took from HS is read once.
function twin(rel, host, own) {
  const a = own ? plainText(path.join(own, rel)) : null;
  return a !== null && a === plainText(path.join(host, rel)) ? path.join(own, rel) : null;
}
// The files a call writes, by the repo they belong to: { own: [relative], hosts: Map(host root -> [relative]) }.
function byRepo(files, root) {
  const own = [], hosts = new Map();
  for (const f of files) {
    const abs = path.resolve(root, String(f)), rel = path.relative(root, abs).replace(/\\/g, "/");
    if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) { own.push(rel); continue; }
    const host = hostOf(abs, root);
    if (!host) continue;
    if (!hosts.has(host)) hosts.set(host, []);
    hosts.get(host).push(path.relative(host, abs).replace(/\\/g, "/"));
  }
  return { own, hosts };
}
// The doors on a path, and the structure, of every OTHER repo this call writes into, asked as a session of that repo is asked. null = nothing due.
function hostVerdict(root, transcript, hosts, text, cmd, cwd, more) {
  for (const [host, rels] of hosts) {
    const rf = policyOf(host);
    const triggers = ((rf && rf.triggers) || []).filter((t) => t && (t.when === "path_prefix" || t.when === "new_dir"));
    if (!triggers.length) continue;
    const msg = readFirstVerdict(host, { required: [], case_files: [], triggers }, transcript, rels, cmd || "", text, root, cwd, { ...more, laws: [] });
    if (msg) return msg;
  }
  return null;
}`;
