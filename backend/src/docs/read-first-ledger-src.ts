// The ledger half of the read-before-write latch (02-59): what the session has SEEN, from its transcript and the guard's own
// cache. Split out of read-first-src.ts (12/12, the file was over 300 lines); READ_FIRST_SOURCE joins it back in, after the
// shell half, so fs, path and norm of the joined source are in scope. String.raw: DO NOT use backticks or dollar-brace inside
// the source below.
//
// A context compaction voids the reads of a SKILL, not of other files (the person, 12/12, reversing their 08/10 choice): after a
// compaction the agent keeps a summary, not the skill's rules, and a session that read app-report and app-sneat-glass whole on
// 11/12 rebuilt, after two compactions, a frame defect the skill tells how to avoid. A rule set or a spec stays read; the core
// the hook cannot put back whole is read again (coreTooLong: 387 such hook outputs in 14 days reached the agent as 2 KB, 27/12).
export const READ_FIRST_LEDGER = String.raw`// One session = the parent transcript and its subagents' transcripts.
// A subagent's hook receives the PARENT transcript, while its own reads and edits land in
// "<session>/subagents/agent-*.jsonl" (measured 2026-10-08: four trimming subagents were blocked for good — their first edit
// looked like "someone else changed the file", and their re-reads were never seen).
function sessionFiles(transcript) {
  const out = [transcript];
  try {
    const dir = path.join(path.dirname(transcript), path.basename(transcript).replace(/\.jsonl$/i, ""), "subagents");
    for (const f of fs.readdirSync(dir)) if (/^agent-.*\.jsonl$/i.test(f)) out.push(path.join(dir, f));
  } catch {}
  return out;
}
// The text of the whole session, read once while its files stay the same (the ledger, the skills loaded and the compaction all
// need it in one check; a hook worker that lives on sees the files grow, so the key is every file's size and time).
let TEXT_MEMO = { key: "", text: null };
function sessionText(transcript) {
  const files = sessionFiles(transcript);
  const key = files.map((f) => { try { const st = fs.statSync(f); return f + ":" + st.size + ":" + st.mtimeMs; } catch { return f + ":-"; } }).join("|");
  if (TEXT_MEMO.key === key) return TEXT_MEMO.text;
  let text = null;
  try { text = fs.readFileSync(transcript, "utf8"); } catch {}
  if (text !== null) for (const f of files.slice(1)) { try { text += "\n" + fs.readFileSync(f, "utf8"); } catch {} }
  TEXT_MEMO = { key, text };
  return text;
}
const atOf = (j) => { const t = Date.parse(j && j.timestamp); return Number.isFinite(t) ? t : 0; };

// When the context was last compacted (ms), 0 if never: the host writes a system record "compact_boundary". Found by the
// mark, not line by line: every call asks this once the core is long, and splitting a session of 37 MB took 98 ms each time.
function lastCompactAt(transcript) {
  const text = String(sessionText(transcript) || "");
  let at = 0;
  for (let i = text.indexOf("\"compact_boundary\""); i >= 0; i = text.indexOf("\"compact_boundary\"", i)) {
    const a = text.lastIndexOf("\n", i) + 1, b = text.indexOf("\n", i);
    i = b < 0 ? text.length : b;
    let j; try { j = JSON.parse(text.slice(a, i)); } catch { continue; }
    if (j.subtype === "compact_boundary") at = Math.max(at, atOf(j));
  }
  return at;
}

// The core (policy read_first.core: the laws no hook holds and the constitution) goes back through the SessionStart hook after
// a compaction only while its files together are at most read_first.core_fit bytes: the host hands on no more of one hook's
// output and saves the rest to a file. A longer core is read again with Read, counted since that compaction (02-59 Do 4).
function coreTooLong(root, rf) {
  if (!rf || !Array.isArray(rf.core) || !rf.core.length || !(rf.core_fit > 0)) return false;
  let size = 0;
  for (const rel of rf.core) { try { size += fs.statSync(path.join(root, rel)).size; } catch {} }
  return size > rf.core_fit;
}

// Skills the host LOADED (the agent invoked the Skill tool with that name) at or after "since": its text is in the session as
// surely as a Read of the file, so the door counts it read.
function skillsLoaded(transcript, since) {
  const out = new Set();
  for (const line of String(sessionText(transcript) || "").split("\n")) {
    if (!line.includes("\"name\":\"Skill\"")) continue;
    let j; try { j = JSON.parse(line); } catch { continue; }
    if (since && atOf(j) < since) continue;
    const c = j.message && Array.isArray(j.message.content) ? j.message.content : [];
    for (const x of c) if (x && x.type === "tool_use" && x.name === "Skill" && x.input && x.input.skill) out.add(String(x.input.skill).replace(/^[^:]+:/, ""));
  }
  return out;
}

// The lines this session has SEEN, per file, at or after "since" (0 = the whole session): the text of every Read, the full
// lines of every Edit hunk (context + added), the content of every Write. Only the files in "keys" are kept (the transcript
// runs to tens of MB).
const splitLines = (t) => String(t).split("\n").map((l) => l.replace(/\r$/, ""));
// What the transcript shows of the wanted files, as [time, file, lines], read once while the text and the files stay the same:
// one verdict asks twice (the whole session, and since the last compaction), and a second pass over 37 MB took 240 ms.
let SEEN_MEMO = { text: null, keys: "", seen: [] };
function seenIn(text, keys) {
  const kk = keys ? [...keys].sort().join("|") : "";
  if (SEEN_MEMO.text === text && SEEN_MEMO.keys === kk) return SEEN_MEMO.seen;
  const seen = [];
  // Cheap filter before JSON.parse: a record about a needed file names that file (the path is JSON-escaped, the name is not).
  const names = keys ? [...keys].map((k) => k.split("/").pop()) : null;
  for (const line of text.split("\n")) {
    if (!line.includes("\"toolUseResult\"")) continue;
    if (names) { const low = line.toLowerCase(); if (!names.some((n) => low.includes(n))) continue; }
    let j; try { j = JSON.parse(line); } catch { continue; }
    const r = j.toolUseResult, at = atOf(j);
    if (!r || typeof r !== "object") continue;
    if (r.type === "text" && r.file && r.file.filePath) {
      seen.push([at, norm(r.file.filePath), typeof r.file.content === "string" ? splitLines(r.file.content) : []]);
    } else if (r.filePath) {
      const k = norm(r.filePath);
      if (typeof r.content === "string" && (r.type === "create" || r.type === "update")) seen.push([at, k, splitLines(r.content)]);
      if (Array.isArray(r.structuredPatch) && r.structuredPatch.length) {
        for (const h of r.structuredPatch) seen.push([at, k, (h.lines || []).filter((l) => l[0] === " " || l[0] === "+").map((l) => l.slice(1).replace(/\r$/, ""))]);
      } else if (typeof r.newString === "string") {
        seen.push([at, k, splitLines(r.newString)]); // no patch recorded: the replacement text itself
      }
    }
  }
  SEEN_MEMO = { text, keys: kk, seen };
  return seen;
}
function ledger(transcript, keys, since) {
  const known = new Map();
  const add = (k, lines) => {
    if (keys && !keys.has(k)) return;
    if (!known.has(k)) known.set(k, new Set());
    const set = known.get(k);
    for (const l of lines) set.add(l);
  };
  const text = sessionText(transcript);
  if (text === null) return null;
  for (const [at, k, lines] of seenIn(text, keys)) if (!since || at >= since) add(k, lines);
  // what this session's own reads and writes put in, recorded when the guard let them through (writeCache): a second Edit of a
  // file in the same turn runs its hook before the first one's result reaches the transcript
  const cache = readCache(transcript);
  for (const k of Object.keys(cache)) add(k, cacheLines(cache[k], since));
  return { known };
}

// The session's own reads and writes, by file, each line with the time it was seen (2026-10-19: the guard asked to read again
// the very line the agent had just edited, twice in one turn). Kept in the OS temp folder, one small file per transcript. An
// entry of the old shape (a plain list) has no time: it counts for the whole session, never after a compaction.
function cacheFile(transcript) {
  const h = require("crypto").createHash("sha1").update(norm(transcript)).digest("hex").slice(0, 16);
  return path.join(require("os").tmpdir(), "zemory-read-cache", h + ".json");
}
function readCache(transcript) {
  try { return JSON.parse(fs.readFileSync(cacheFile(transcript), "utf8")) || {}; } catch { return {}; }
}
function cacheLines(entry, since) {
  if (Array.isArray(entry)) return since ? [] : entry;
  return Object.keys(entry || {}).filter((l) => !since || entry[l] >= since);
}
function writeCache(transcript, abs, texts) {
  try {
    const all = readCache(transcript);
    const k = norm(abs);
    const now = Date.now();
    const seen = Array.isArray(all[k]) ? Object.fromEntries(all[k].map((l) => [l, 0])) : (all[k] || {});
    for (const t of texts) for (const l of splitLines(t)) if (l.trim() !== "") seen[l] = now;
    const keep = Object.keys(seen).sort((a, b) => seen[b] - seen[a]).slice(0, 5000);
    all[k] = Object.fromEntries(keep.map((l) => [l, seen[l]]));
    const f = cacheFile(transcript);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(all));
  } catch {} // fail-open: without the cache the transcript still carries every finished edit
}

// The lines (1-based) a SECTION demand covers (plan/27 §3), or null when the file has none of the named parts — then the
// whole file is due: a repo whose rule set predates the markers is never let through on a missing marker.
//   "core"             02_RULES: zemory:core:start … zemory:core:end
//   "no-gate"          01_CONSTITUTION: the generated read-carefully block
//   "no-gate-articles" the full text of every article that block lists ("N. " up to the next article or heading)
//   "heading:<title>"  a "## <title>" section up to the next "## "
function sectionLines(lines, parts) {
  const want = new Set();
  const span = (a, b) => { for (let i = a; i <= b; i++) want.add(i + 1); };
  const find = (pfx) => lines.findIndex((l) => l.startsWith(pfx));
  for (const p of parts) {
    if (p === "core") {
      const a = find("<!-- zemory:core:start"), b = find("<!-- zemory:core:end -->");
      if (a >= 0 && b > a) span(a, b);
    } else if (p === "no-gate" || p === "no-gate-articles") {
      const a = find("<!-- zemory:no-gate:start"), b = find("<!-- zemory:no-gate:end -->");
      if (a < 0 || b <= a) continue;
      if (p === "no-gate") { span(a, b); continue; }
      const listed = new Set();
      for (let i = a; i <= b; i++) for (const m of lines[i].matchAll(/\*\*Điều (\d{1,2})\*\*/g)) listed.add(m[1]);
      for (let i = 0; i < lines.length; i++) {
        const m = /^(\d{1,2})\. /.exec(lines[i]);
        if (!m || !listed.has(m[1])) continue;
        let k = i + 1;
        while (k < lines.length && !/^\d{1,2}\. /.test(lines[k]) && !/^#/.test(lines[k])) k++;
        span(i, k - 1);
      }
    } else if (typeof p === "string" && p.startsWith("heading:")) {
      const h = lines.findIndex((l) => l.startsWith("## " + p.slice(8)));
      if (h < 0) continue;
      let k = h + 1;
      while (k < lines.length && !/^## /.test(lines[k])) k++;
      span(h, k - 1);
    }
  }
  return want.size ? want : null;
}`;
