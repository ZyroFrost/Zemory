// 02-93 — a subagent takes only a small errand (Rule_Gate_93_SubagentSmallOnly): a call that starts a subagent or a
// workflow is blocked when its brief carries a large context — many files named, files to be read whole, or a long brief.
// Measured 30/10 on 211 real Agent calls: brief p50 2,776 chars and 4 files; the call that cost 442,066 tokens named 18
// files in 5,683 chars. The way through is the user's word in the session (one-use flag .allow-agent).
import { hook } from "./shared.js";

export default hook("02-93_subagent-small-only.cjs", String.raw`
const SPAWN = new Set(["Agent", "Task", "Workflow"]);
const FILE = /[\w./\\-]+\.(md|ts|tsx|js|mjs|cjs|py|ps1|sql|json|html|css|csv|xlsx|pbix|docx|pptx|yaml|yml|txt)\b/gi;
const READ_ALL = /\b(read|re-?read|study|go through)\b.{0,30}\b(whole|entire|all|full|every\w*|complete)\b|đọc.{0,20}(hết|toàn bộ|trọn|nguyên|tất cả)|doc.{0,20}(het|toan bo|tron|nguyen|tat ca)\b/i;
// 04/12: a brief can hand over a large context without naming files - a folder to read, a skill, a standard, a template, a
// plan or spec. Each counts as one more source to load.
const FOLDER = /(?:^|[\s("'\x60])((?:[\w.-]+\/)+)(?=[\s)"'\x60,.;:]|$)/g;
const SKILL = /\b(?:skill\s+[a-z][\w-]+|Skill_[A-Z]\w+|[a-z]+-[a-z]+(?:-[a-z]+)?\/SKILL\.md)\b/g;
const DOC_WORD = /\b(?:design standard|standard|template|spec(?:ification)?|plan|handbook|guideline)s?\b|chuẩn|mẫu|đặc tả|kế hoạch/gi;
const MAX_FILES = 5;
const MAX_CHARS = 4000;
function check(payload, root, policy) {
  try {
    if (!SPAWN.has(payload.tool_name || "")) return null;
    const ti = payload.tool_input || {};
    const brief = String(ti.prompt || ti.script || "") + "\n" + String(ti.description || "");
    const sources = new Set([...(brief.match(FILE) || []), ...[...brief.matchAll(FOLDER)].map((m) => m[1]), ...(brief.match(SKILL) || [])]);
    const docs = new Set((brief.match(DOC_WORD) || []).map((w) => w.toLowerCase())).size;
    const files = sources.size + (docs >= 2 ? docs : 0);
    const why = [];
    if (files >= MAX_FILES) why.push(files + " files, folders, skills or documents named");
    if (READ_ALL.test(brief)) why.push("files to be read whole");
    if (brief.length >= MAX_CHARS) why.push(brief.length + " characters of brief");
    if (!why.length) return null;
    return { flag: "agent", subject: String(ti.description || payload.tool_name), msg: blocked(root, policy, "02-93",
      "this hands a subagent a job with a large context (" + why.join(" · ") + "). The main session does it itself; a subagent " +
      "takes only a small errand that needs no large context, and never re-reads what this session has already loaded.") };
  } catch { return null; }
}`);
