// The laws half of the read-before-write latch (02-59, Rule_Gate_59 Do 6): which laws a call that changes something needs read whole first. A law or an article
// links 5 laws, 6,200 tokens (half of them under that). READ_FIRST_SOURCE joins this in last: fs, path, norm, plainText and lastCompactAt of the joined source are
// in scope. String.raw: DO NOT use backticks or dollar-brace inside the source below (a backtick in a pattern is \x60).
import { VITAL } from "./read-first-named.js";

export const READ_FIRST_LAWS = `const VITAL = ${JSON.stringify(VITAL)};\n` + String.raw`// ── the laws of a change ──
// A law is due for what the call does, never for a word in it: its own action door takes the call (act-doors.cjs), the part of the harness the call changes is
// tied to it, that part is a law itself and the law says how laws are written, or a message of the person brought it up (read-first-named.ts). All count since the
// last context compaction, as a skill does, and stand in one list with the skill and the structure. Which call changes something the guard tells (payload.works,
// worksOf); a look, a search, a test, a measure and the scratch ask for no law, but for a door of a law's own that takes the command.
const ON_LAWS = ["Rule_Gate_103_LawSpecFirst", "Rule_Gate_86_LawLayersAgree", "Rule_Gate_73_GateEveryRule"], ON_HOOKS = "Rule_Keys_107_LawsGuideHooksCatch";
const LAW_ID = /\b(?:Rule|Cons)_(?:Gate|Keys|Core)_\d+_\w+/g;
const namesLaw = (s) => /\b(?:Rule|Cons)_(?:Gate|Keys|Core)_\d+_/.test(s);
// A file of a harness, in a repo or on HS: the folder of that harness, the shelf, the way down to the file.
const HARNESS_FILE = /^(.*?\/(?:docs_template\/_Store|[\w.-]+\/agent))\/(01_LAW|02_STRUCTURE|03_SKILLS)\/(.+)$/i;
// What ties a part to a law: the checked: line of its header, and the lines of its Links and Implements, bullets that open with the name.
const TIE = /^checked:.*$|^[-*]\s+(?:[A-Z][a-z]+(?: [a-z]+)?:\s+)?\x60(?:Rule|Cons)_.*$/gm;
const tiesIn = (text) => (String(text || "").match(TIE) || []).flatMap((l) => l.split(" \u2014 ")[0].match(LAW_ID) || []);

// The part a file of a harness belongs to: the nearest folder above it with a header of its own name, or one named as a part that has no header yet.
function partOf(abs) {
  const m = HARNESS_FILE.exec(String(abs).replace(/\\/g, "/")), at = m ? m[3].split("/") : [];
  for (let i = at.length - 2; i >= 0; i--) {
    const head = plainText([m[1], m[2], ...at.slice(0, i + 1), at[i] + ".md"].join("/"));
    if (head !== null || /^(?:Rule|Cons|Skill)_/.test(at[i])) return { name: at[i], law: m[2].startsWith("01"), head: head || "" };
  }
  return null;
}
// Where this repo keeps a law, relative to it; "" when it carries none of that name.
function lawAt(root, home, name) {
  const base = home + "/01_LAW/" + (name.startsWith("Cons") ? "_Cons" : "_Rule");
  let groups = [];
  try { groups = fs.readdirSync(path.join(root, base)).filter((d) => !/^(?:Rule|Cons)_/.test(d)); } catch { return ""; }
  return ["", ...groups.map((g) => "/" + g)].map((g) => base + g + "/" + name + "/" + name + ".md").find((rel) => fs.existsSync(path.join(root, rel))) || "";
}
// The laws the person's messages brought up since then, on the session's own list (read-first-named.ts); an example of a gate hands its list in itself.
function namedLaws(payload, since) {
  const sid = String(payload.session_id || ""), out = [...(payload.named || [])];
  const list = /^[\w-]+$/.test(sid) ? plainText(path.join(require("node:os").tmpdir(), "zemory-law-read", sid + ".named")) : "";
  for (const l of String(list || "").split("\n")) { const m = /^(\d+) (.+)$/.exec(l); if (m && Number(m[1]) > since) out.push(m[2]); }
  return out;
}
function lawsDue(root, policy, payload, files, text, cmd) {
  const home = String((policy && policy.hooks_dir) || "docs/agent/").split("/01_LAW/")[0].replace(/\/+$/, ""), due = new Map();
  const asked = new Set(((policy && policy.read_first && policy.read_first.required) || []).map(norm)); // the list of every session holds those itself
  const add = (at, why) => {
    const rel = at ? path.relative(root, path.resolve(root, at)).replace(/\\/g, "/") : "";
    if (rel && !due.has(norm(rel)) && !asked.has(norm(rel)) && fs.existsSync(path.join(root, rel))) due.set(norm(rel), { copies: [rel], skill: null, why: " - " + why });
  };
  // a law's own door says itself what it takes: there every call counts that does more than look (30/11: an ALTER ROLE sent over ssh, no work the guard counts)
  if (payload.works || (cmd && shellActs(cmd))) try { for (const f of require(path.join(__dirname, "act-doors.cjs")).lawsOpened(payload, policy)) add(f, "this call does what it speaks of"); } catch { /* no such doors here */ }
  for (const f of payload.works ? namedLaws(payload, lastCompactAt(payload.transcript_path)) : []) add(f, "a message of the person brought it up");
  for (const f of payload.works ? files : []) {
    const part = partOf(path.resolve(root, String(f)));
    if (!part) continue;
    for (const n of tiesIn(part.head).concat(tiesIn(text))) if (n !== part.name) add(lawAt(root, home, n), part.name + ", which this call changes, is tied to it");
    if (part.law) for (const n of ON_LAWS.concat(/\/(?:hook[\w-]*\.cjs|gate\.json)$/.test(String(f).replace(/\\/g, "/")) ? ON_HOOKS : [])) if (n !== part.name) add(lawAt(root, home, n), "it says how a law is written, and this call changes " + part.name);
  }
  return [...due.values()];
}
// What a call needs beyond the files of its own place: the laws of the change, and the disk standard for a place outside every repo and for a program
// (read-first-proof-src.ts); with it what the structure is asked by: does the call work, since when reading counts, what the call itself says.
function dueFor(root, policy, payload, files, text, cmd) {
  const transcript = payload.transcript_path, more = { works: Boolean(payload.works), transcript, since: lastCompactAt(transcript), said: cmd + "\n" + ((payload.tool_input || {}).description || "") };
  let machine = [];
  try { machine = machineDue(root, policy, payload, files, cmd, more); } catch { /* this half alone lets the call through */ }
  return { ...more, laws: lawsDue(root, policy, payload, files, text, cmd).concat(machine) };
}
// A file outside the repo has no list of its own here: those alone.
const lawsAlone = (root, transcript, more) => { const out = more.laws.length ? readFirstVerdict(root, { required: [], case_files: [], triggers: [] }, transcript, [], "", "", null, "", more) : null; return out && out.replace("this repo requires reading", "what this call touches requires reading"); };
`;
