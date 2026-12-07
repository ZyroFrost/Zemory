// 02-99 — the code graph before grep and before a change (11/12: graph_impact everywhere, 0 calls in a week). Changing a source
// file is blocked until the session asked the graph about THAT file (MCP or CLI); a retry does not pass (plan/13 §10: ~80% of
// once-shown reminders were simply retried). A recursive grep over code is a once-per-session reminder; any graph call clears it.
import { hook } from "./shared.js";
import { SHELL_WRITES } from "./shell-writes.js";

export default hook("02-99_graph-first.cjs", SHELL_WRITES + String.raw`
const GRAPH_SRC = /\.(ts|tsx|js|jsx|mjs|cjs|py|sh|bash|java|go|rs|cs|sql)$/i;
// the harness folders only at the repo root: backend/src/docs/ is code. v6 (07/12): a hidden folder (.tmpdist/ - a build put
// aside to test without touching dist) and a _scratch_ folder hold output, not source: no graph knows them. v8 (07/12): a
// _scratch_ FILE as well - the agent's own scratch (Rule_Gate_04), which no graph holds; the hook asked about _scratch_hb.mjs
const GRAPH_SKIP = /(^|\/)(test|tests|__tests__|node_modules|external|attic|dist|build|out|\.[^/]+|_scratch_[^/]*)\/|(^|\/)_scratch_[^/]*$|^(docs|docs_template|\.claude)\//;
const GRAPH_TEST = /\.test\.|\.spec\.|_test\.|(^|\/)test_[^/]+\.py$/;
const GREP = /(^|[\s;&|(])(grep|egrep|rg|git\s+grep|findstr|select-string|sls)(\s|$)/i;
const RECURSIVE = /\s-[a-zA-Z]*[rR][a-zA-Z]*(\s|$)|(^|[\s;&|(])rg(\s|$)|git\s+grep|-Recurse\b|\s\/s(\s|$)/i;
const CODE_MARK = ["package.json", "pyproject.toml", "requirements.txt", "go.mod", "Cargo.toml", "backend", "src", "frontend"];
function seenKey(payload, root, policy, key) {
  const sid = String(payload.session_id || payload.transcript_path || "");
  try { const all = JSON.parse(fs.readFileSync(path.join(root, policy.flags_dir || "docs/hooks", ".seen.json"), "utf8")) || {}; return Array.isArray(all[sid]) && all[sid].includes(key); } catch { return false; }
}
// The session's transcripts: its own file and each of its subagents' (<session>/subagents/*.jsonl) - a subagent's tool calls
// are written there, while its hooks get the session's transcript_path. null = none to read: the caller lets the call through.
function transcripts(payload) {
  const main = String(payload.transcript_path || "");
  if (!main) return null;
  const out = [];
  try { out.push(fs.readFileSync(main, "utf8")); } catch { return null; }
  try {
    const dir = path.join(main.replace(/\.jsonl$/i, ""), "subagents");
    for (const n of fs.readdirSync(dir)) {
      if (/\.jsonl$/i.test(n)) { try { out.push(fs.readFileSync(path.join(dir, n), "utf8")); } catch { /* that one file */ } }
    }
  } catch { /* no subagent */ }
  return out;
}
// The CLI as installed (zemory, zemory.cmd) or run from a checkout (node dist/cli.js graph impact ...): the words up to the
// end of that command are its arguments.
const GRAPH_CLI = /(?:\bzemory(?:\.cmd)?|\bcli\.js)\s+graph\s+(?:impact|neighbors)\b([^;&|\n]*)/g;
// Asked = each MCP call's file, each CLI argument, and what zemory wrote down as it answered (docs/graph-asked.ts, last 2 h):
// v7 (07/12): the record was per repo, so one session's question let every session's edit of that file through for 2 hours
// (Zemory 03-07/12: 13 of 286 source edits passed with no question of their own). An entry "<session>\t<file>" counts for that
// session for 2 hours; an entry with no session (a host that does not hand its id on) only for 2 minutes - the lag it covers.
const asksOnDisk = (root, policy, sid) => { try { const all = JSON.parse(fs.readFileSync(path.join(root, policy.flags_dir || "docs/hooks", ".seen-graph.json"), "utf8")) || {}; const out = []; for (const k of Object.keys(all)) { const age = Date.now() - all[k], tab = k.indexOf("\t"); if (tab < 0) { if (age < 120000) out.push(k); } else if (k.slice(0, tab) === String(sid || "") && age < 7200000) out.push(k.slice(tab + 1)); } return out; } catch { return []; } };
function graphAsked(payload, root, policy) { // the record: 04/12, an Edit 3 s after graph_impact found no call in the transcript
  const texts = transcripts(payload);
  if (!texts) return null; // no transcript to read (another host): let through
  const out = asksOnDisk(root, policy, payload.session_id);
  let records = 0;
  for (const text of texts) {
    for (const line of text.split("\n")) {
      if (!line.includes("\"assistant\"")) continue;
      records++;
      if (!line.includes("graph")) continue;
      let j; try { j = JSON.parse(line); } catch { continue; }
      const c = j && j.type === "assistant" && j.message && Array.isArray(j.message.content) ? j.message.content : [];
      for (const b of c) {
        if (!b || b.type !== "tool_use") continue;
        const inp = b.input || {};
        if (/graph_(impact|neighbors)$/.test(String(b.name || ""))) { if (inp.file) out.push(String(inp.file)); continue; }
        if (typeof inp.command !== "string") continue;
        for (const m of inp.command.matchAll(GRAPH_CLI)) {
          for (const w of m[1].trim().split(/\s+/)) {
            const a = w.replace(/^["']+|["']+$/g, "");
            if (a && !a.startsWith("-")) out.push(a);
          }
        }
      }
    }
  }
  return records || out.length ? out : null;
}
// Did one of those name this file? As the graph matches a path (matchFileId): the repo-relative path or a suffix of it. An
// absolute path is taken relative to the repo (Git Bash spells a drive /d/...); Windows compares without case.
function askedAbout(root, rel, asked) {
  const low = (s) => (process.platform === "win32" ? s.toLowerCase() : s);
  const want = low(rel);
  for (const a of asked) {
    let p = String(a).replace(/\\/g, "/").replace(/^\/([a-zA-Z])\//, "$1:/").replace(/^\.\//, "");
    if (/^[a-zA-Z]:\//.test(p) || p.startsWith("/")) p = relOf(root, p);
    p = low(p);
    if (p && (want === p || want.endsWith("/" + p))) return true;
  }
  return false;
}
const HOW = "graph_impact {\"file\": \"<path>\"} (zemory MCP, answered at once from the saved graph) or " + BT +
  "zemory graph impact <path>" + BT + " (builds the graph again, slower)";
function searchReminder(payload, root, policy) {
  if (!CODE_MARK.some((m) => fs.existsSync(path.join(root, m)))) return null;
  if (seenKey(payload, root, policy, "02-99:search")) return null;
  const asked = graphAsked(payload, root, policy);
  if (asked && asked.length) { remindOnce(payload, root, policy, "02-99:search"); return null; }
  if (!remindOnce(payload, root, policy, "02-99:search")) return null;
  return blocked(root, policy, "02-99", "this searches the code with a recursive grep. Who uses a file, what it imports and how far a " +
    "change reaches is one call to the code graph: " + HOW + "; graph_neighbors walks one hop at a time. grep stays the tool " +
    "for text that is not a dependency (a message, a string, a setting)." + ONCE);
}
function check(payload, root, policy) {
  try {
    const tool = payload.tool_name || "";
    // 04/12: the Grep tool over a folder is the same recursive search (only shell greps were seen)
    if (tool === "Grep") {
      const p = String((payload.tool_input || {}).path || ".");
      let dir = false;
      try { dir = fs.statSync(path.resolve(payload.cwd || root, p)).isDirectory(); } catch { dir = false; }
      return dir ? searchReminder(payload, root, policy) : null;
    }
    if (tool === "Bash" || tool === "PowerShell") {
      const cmd = String((payload.tool_input || {}).command || "");
      // 04/12: a source file changed by the shell (sed -i, -replace | Set-Content, a redirect) is a change like an Edit
      for (const e of edits(payload, root)) { const r = changeCheck(e, payload, root, policy); if (r) return r; }
      if (!GREP.test(cmd) || !RECURSIVE.test(cmd) || /\bzemory\b/.test(cmd)) return null;
      return searchReminder(payload, root, policy);
    }
    return changeCheck(edit(payload, root), payload, root, policy);
  } catch { return null; }
}
function changeCheck(e, payload, root, policy) {
  {
    if (!e || !e.exists || e.mode === "fetch" || !GRAPH_SRC.test(e.rel) || GRAPH_SKIP.test(e.rel) || GRAPH_TEST.test(e.rel)) return null;
    // remembered once the graph was asked about this file: the transcripts are read once per file and session
    const key = "02-99:asked:" + e.rel;
    if (seenKey(payload, root, policy, key)) return null;
    const asked = graphAsked(payload, root, policy);
    if (!asked) return null;
    if (askedAbout(root, e.rel, asked)) { remindOnce(payload, root, policy, key); return null; }
    return blocked(root, policy, "02-99", e.rel + " is about to change and this session has not asked the code graph about it. " +
      "Run " + HOW.replace(/<path>/g, e.rel) + ", then handle every importer it lists (Rule_Keys_80_SharedChangeImpact). " +
      "Retrying does not pass: the change goes through once a graph call names this file.");
  }
}`);
