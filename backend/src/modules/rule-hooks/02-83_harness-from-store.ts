// 02-82 — the agent never sends mail on its own: a command that can SEND MAIL is blocked unless the person allowed that one
// send in the session (flag .allow-mail). Brought up from the department repos' docs/hooks/mail-gate.cjs (same detection),
// where a move to the folder harness archived the file and left the host calling a path that was gone.
// 02-83 — a repo uses the harness, it does not own it (user 2026-10-18): every Write / Edit in the harness (01_LAW ·
// 02_STRUCTURE · 03_SKILLS · the skill builds in .claude/skills) is blocked, no flag. It is made in the zemory store and
// reaches the repo through zemory; the ledgers stay the repo's. The zemory repo (it holds the store) is where it is made.
// plan/29 §13b: HS holds the frames, the repo fills them — a Cons.md and a skill of the repo's own (Skill_Own_*) are
// written freely as long as their sections stay the frame's (no section added, dropped or renamed).
// 04/12: case-blind on Windows (Docs/Agent/01_LAW is the same folder there), and a shell command that writes into the
// harness (sed -i, a redirect, Set-Content, a copy) is judged like a Write.
import { hook } from "./shared.js";
import { SHELL_WRITES } from "./shell-writes.js";
import { KEEPER_RUN_SRC } from "../guard/keeper-run-src.js";

export default hook("02-83_harness-from-store.cjs", SHELL_WRITES + KEEPER_RUN_SRC + String.raw`
const CI = process.platform === "win32" ? "i" : "";
const HARNESS = new RegExp(/(^|\/)docs\/agent\/(01_LAW|02_STRUCTURE|03_SKILLS)\/|(^|\/)\.claude\/skills\//.source, CI);
const CONS = new RegExp(/(^|\/)docs\/agent\/01_LAW\/_Cons\/(?:[^\/]+\/)?[^\/]+\/Cons(?:\.[a-z]{2})?\.md$/.source, CI);
const OWN = new RegExp(/(^|\/)docs\/agent\/03_SKILLS\/(Skill_Own_[A-Za-z0-9]+)\/(.+)$/.source, CI);
// an article of the repo's own constitution: numbered from 101, inside the constitution shelf (any chapter)
const OWN_ART = new RegExp(/(^|\/)docs\/agent\/01_LAW\/_Cons\/(?:[^\/]+\/)?Cons_(?:Gate|Keys|Core)_(\d{3})_[A-Za-z0-9]+\/[^\/]+$/.source, CI);
const FROM = /^from:/m;
// the frame's sections: its "##" headings. An entry of a growing list is no section - a list kept as ### entries
// writes "### L-<n>", and its first template wrote "## L-<n>", which a repo must be able to replace
const ENTRY = /^## L-?\d+\b/;
const VN = /[\u00C0-\u1EF9]/;
// a heading in two languages is its English half; a repo that turns its Vietnamese sections into English keeps their number and order
function heads(t) { return (String(t).replace(/\r\n/g, "\n").match(/^## .*$/gm) || []).map((s) => s.trim().replace(/ · .*[\u00C0-\u1EF9].*$/, "")).filter((h) => !ENTRY.test(h)); }
// the file as it will be after this call
function afterText(payload, abs, exists) {
  const ti = payload.tool_input || {};
  if (payload.tool_name === "Write") return String(ti.content || "");
  let t = exists ? fs.readFileSync(abs, "utf8") : "";
  const edits = payload.tool_name === "MultiEdit" ? ti.edits || [] : [ti];
  for (const x of edits) t = x.replace_all ? t.split(String(x.old_string || "")).join(String(x.new_string || "")) : t.replace(String(x.old_string || ""), () => String(x.new_string || ""));
  return t;
}
// true when a gate.json only gains the parts of a keyword reminder it lacked: all it held stays as it was, new examples stand after the old ones
function addsReminder(before, after) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const parts = (text) => { const { prompt = {}, block = [], pass = [], ...rest } = JSON.parse(String(text).replace(/^\uFEFF/, "") || "{}"); return { prompt, block, pass, rest }; };
  const gains = (a, b, may) => Object.keys({ ...a, ...b }).every((k) => (k in a ? same(a[k], b[k]) : may.includes(k) && typeof b[k] === "string"));
  const longer = (a, b) => a.every((x, i) => same(x, b[i])) && b.slice(a.length).every((x) => typeof x.prompt === "string" && Object.keys(x).every((k) => k === "prompt" || k === "note"));
  const was = parts(before), now = parts(after);
  return gains(was.rest, now.rest, ["trigger"]) && gains(was.prompt, now.prompt, ["kind", "re", "text"]) && longer(was.block, now.block) && longer(was.pass, now.pass);
}
function shapeDiff(want, got) {
  if (want.length === got.length && want.every((h, i) => h === got[i] || (VN.test(h) && !VN.test(got[i])))) return "";
  const missing = want.filter((h) => !got.includes(h)), extra = got.filter((h) => !want.includes(h));
  return missing.length || extra.length || want.join("|") !== got.join("|")
    ? (missing.length ? " missing: " + missing.join(" · ") + "." : "") + (extra.length ? " not in the frame: " + extra.join(" · ") + "." : "") + (!missing.length && !extra.length ? " the order differs from the frame." : "")
    : "";
}
function check(payload, root, policy) {
  try {
    const e = edits(payload, root).find((x) => HARNESS.test(x.rel));
    if (!e) return null;
    if (fs.existsSync(path.join(root, "docs_template", "_Store"))) return null;
    // a shell write cannot be measured against the frame: the file tools can
    if (e.tool === "Shell") return blocked(root, policy, "02-83", e.rel + " is harness, and this command (" + e.how + ") writes it. " +
      "A repo uses the harness, it does not own it: a shared part changes on HS through zemory; a part the repo fills (a Cons.md, " +
      "a Skill_Own_* skill, an article from 101) is written with the Edit or Write tool, so its frame can be checked.");
    const abs = path.isAbsolute(e.abs) ? e.abs : path.join(root, e.abs);
    const how = " The frame's sections belong to HS: fill them; a section the repo needs and the frame lacks is added to the " +
      "frame on HS by this repo's session, once the user approves (Rule_Gate_83_HarnessFromStore step 3a).";
    if (CONS.test(e.rel) && e.exists) {
      const diff = shapeDiff(heads(fs.readFileSync(abs, "utf8")), heads(afterText(payload, abs, true)));
      if (diff) return blocked(root, policy, "02-83", e.rel + " fills a constitution frame, and this change alters its sections:" + diff + how);
      // the harness keeper's own run settles a measured mark in it (Rule_Gate_79 Do 1): the person gave it that work
      if (payload.tool_name === "Edit" && keeperRun(root, String(payload.session_id || ""))) return null;
      // the content of a frame is the user's to approve, every time: an agent once wrote a ban the user never gave into its own
      // constitution, then obeyed it as the user's word (a department repo, 2026-10-29 → 2026-11-01)
      return { flag: "docs_write", subject: e.rel, msg: blocked(root, policy, "02-83", e.rel + " is this repo's constitution: " +
        "every change to it - a new ban, a loosened one, a lesson in the ledger - is written out to the user and approved in " +
        "this session before it is made. Show the user the exact lines; quote the user's own sentence it comes from.") };
    }
    // the keeper's own run writes the keyword reminder a skill of the repo's own lacks (Rule_Gate_79 Do 1), and nothing else of its gate
    if (keeperReminder(root, e.rel, payload.tool_name, String(payload.session_id || ""))) {
      let adds = false;
      try { adds = addsReminder(e.exists ? fs.readFileSync(abs, "utf8") : "", afterText(payload, abs, e.exists)); } catch { /* no JSON before or after */ }
      return adds ? null : blocked(root, policy, "02-83", e.rel + " is the gate of a skill of this repo's own: the keeper only adds what its keyword " +
        "reminder lacks (trigger, prompt.kind, prompt.re, prompt.text, and examples { prompt, note } after the ones there), as valid JSON. This change alters or takes out something the file holds, adds another door, or is no JSON.");
    }
    if (CONS.test(e.rel) && !/\/Cons\.md$/i.test(e.rel)) return null;                // a translation of the repo's own Cons.md, new
    const own = OWN.exec(e.rel);
    if (own) {
      if (own[3] !== own[2] + ".md") return null;                                  // the skill's other files are the repo's
      const frame = path.join(root, "docs", "agent", "03_SKILLS", "Skill_Frame_Own", "Skill_Frame_Own.md");
      if (!fs.existsSync(frame)) return blocked(root, policy, "02-83", e.rel + " is a skill of the repo's own, but the frame Skill_Frame_Own is not assembled here - run zemory sync --standard first.");
      const diff = shapeDiff(heads(fs.readFileSync(frame, "utf8")), heads(afterText(payload, abs, e.exists)));
      return diff ? blocked(root, policy, "02-83", e.rel + " is a skill of the repo's own and must keep the sections of Skill_Frame_Own:" + diff + how) : null;
    }
    const art = OWN_ART.exec(e.rel);
    if (art && Number(art[2]) >= 101) {
      // a part stamped 'from:' came from HS: it is a copy whatever its number; the repo may not stamp one either
      const before = e.exists ? fs.readFileSync(abs, "utf8") : "";
      if (!FROM.test(before) && !FROM.test(afterText(payload, abs, e.exists))) {
        return { flag: "docs_write", subject: e.rel, msg: blocked(root, policy, "02-83", e.rel + " is an article of this repo's own " +
          "constitution: the repo writes it, after the user approves the article in this session.") };
      }
    }
    return blocked(root, policy, "02-83", e.rel + " is harness. A repo uses the harness, it does not own it: no change here " +
      "without zemory - not to a shared law, constitution frame, slot or skill. Change the part on HS (ask the user, run " +
      "zemory impact, sync every repo that carries it); an article of the repo's own goes in a Cons_<Kind>_1NN_<Name> folder.");
  } catch { return null; }
}`);
