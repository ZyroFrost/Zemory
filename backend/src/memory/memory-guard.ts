// Rule_Gate_94_NoAgentMemory: no write into a coding agent's own memory folder (Claude Code: ~/.claude/projects/<p>/memory/).
// That memory is text an agent may or may not read, with no gate behind it; what has to hold lives in the harness - a law
// with its hook in HS, or the repo's own docs. One implementation, wired per machine as a PreToolUse hook on every session
// (`zemory hook memory-guard` natively, `host-hook.mjs memory-guard` on a Docker machine, which runs it on the host without
// the daemon). Node built-ins only. Reading and deleting pass: the move into HS reads them, deleting is Rule_Gate_10's.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** A path inside an agent memory folder, any spelling: C:\Users\x\.claude\projects\p\memory\a.md · ~/.claude/projects/p/memory */
export const MEMORY_PATH = /[\\/]\.claude[\\/]+projects[\\/]+[^\\/"'\s]+[\\/]+memory(?:[\\/]|["'\s]|$)/i;

/** A memory folder path inside a shell command (no anchors: it sits in the middle of a line). */
const M = String.raw`[^\s"'|;&]*[\\/]\.claude[\\/]+projects[\\/]+[^\\/"'\s]+[\\/]+memory\b[^\s"'|;&]*`;
/** A shell command whose write TARGETS a memory folder. Reading memory and writing elsewhere passes: the move into HS reads
 *  the files and writes its tables outside (measured 2026-11-05: a first version that blocked any write in a command naming
 *  a memory path blocked `… > /dev/null`). Judged per segment of the command (split at | ; && || and new lines). */
const SHELL_WRITE_TO_MEMORY: RegExp[] = [
  new RegExp(String.raw`>{1,2}\s*["']?${M}`, "i"),
  new RegExp(String.raw`\btee\b(\s+-\w+)*\s+["']?${M}`, "i"),
  new RegExp(String.raw`\b(touch|sed\s+-i\S*)\b.*${M}`, "i"),
  // copy / move: the memory folder is the LAST argument (the destination)
  new RegExp(String.raw`\b(cp|mv|install|rsync|copy|move|cpi|mi|Copy-Item|Move-Item)\b.*\s["']?${M}["']?\s*$`, "i"),
  new RegExp(String.raw`-Destination\s+["']?${M}`, "i"),
  new RegExp(String.raw`\b(Set-Content|Add-Content|Out-File|New-Item|Rename-Item|sc|ac|ni)\b.*${M}`, "i"),
  new RegExp(String.raw`(writeFile\w*|appendFile\w*|createWriteStream|WriteAllText|AppendAllText)\s*\(\s*["'\x60]${M}`, "i"),
  new RegExp(String.raw`open\(\s*["']${M}["']\s*,\s*["'][wax]`, "i"),
];

/** Any write in a segment, whatever its target: used once the shell stands in a memory folder. */
const ANY_WRITE = /(?:^|[^\d&>-])>{1,2}\s*(?![&]|\$null\b|\/dev\/null\b|nul\b)[^\s&|]|^\s*(tee|touch|sed\s+-i\S*|Set-Content|Add-Content|Out-File|New-Item|Rename-Item|sc|ac|ni|cp|mv|copy|move|Copy-Item|Move-Item|mkdir|md)(\s|$)/i;
/** An interpreter's code that writes a file (python -c · node -e · a PowerShell script block): with a memory path on the line. */
const CODE_WRITE = /\b(write_text|write_bytes|writeFile\w*|appendFile\w*|createWriteStream|WriteAll\w*|AppendAll\w*|copyfile|copy2?|move|rename|mkdir|makedirs)\s*\(|\bopen\s*\(.*,\s*["'][rbt]*[wax+]/i;
const INTERP = /\b(python3?|py|node|deno|bun|ruby|perl|pwsh|powershell)(\.exe)?\b/i;

/** The memory path a shell command writes to, or null. 04/12: a cd into the folder, a variable holding its path, and code that
 *  writes through a joined path all wrote there unseen - variables set to a literal are expanded, a cd is carried forward. */
function shellWriteTarget(cmd: string): string | null {
  const vars = new Map<string, string>();
  for (const m of cmd.matchAll(/(?:^|[\s;&|])\$?(?:env:)?([A-Za-z_]\w*)\s*=\s*(["']?)([^\s"';&|]+)\2/g)) vars.set(m[1].toLowerCase(), m[3]);
  // 20/12: a commit message quoting a memory path ("... move ~/.claude/projects/p/memory/") read as a write: git's -m text is words, not a target
  const expanded = cmd.replace(/\$\{?(?:env:)?([A-Za-z_]\w*)\}?/g, (all, n: string) => vars.get(n.toLowerCase()) ?? all)
    .replace(/(\bgit\b[^\n]*?\s(?:-m|--message)[=\s]*)(["'])[\s\S]*?\2/g, "$1$2$2");
  let inMemory = "", inClaude = "";
  for (const raw of expanded.split(/\|\||&&|[|;\n]/)) {
    const cd = /^\s*(?:cd|Set-Location|sl|pushd|Push-Location)\s+["']?([^"';&|]+?)["']?\s*$/i.exec(raw);
    if (cd) {
      const to = cd[1].trim();
      inMemory = MEMORY_PATH.test(to + "/") ? to : "";
      // 20/12: a cd into the project folder (or ~/.claude, ~/.claude/projects) then `> memory/x.md` wrote there unseen
      inClaude = /[\\/]\.claude(?:[\\/]|$)/i.test(to + "/") ? to.replace(/[\\/]+$/, "") : "";
      continue;
    }
    if (inMemory && ANY_WRITE.test(raw)) return inMemory;
    // a relative path under a .claude folder the shell stands in is joined to it, then judged like a written-out path
    const seg = inClaude ? raw.replace(/(^|[\s"'>=(])(?![\\/~$]|[A-Za-z]:)([\w.-]+(?:[\\/][\w.-]*)*)/g, (_a, pre: string, rel: string) => `${pre}${inClaude}/${rel}`) : raw;
    if (!MEMORY_PATH.test(seg)) continue;
    if (SHELL_WRITE_TO_MEMORY.some((re) => re.test(seg))) return MEMORY_PATH.exec(seg)?.[0].trim() ?? seg.trim();
  }
  // inline code splits nothing: judge the whole expanded line
  // ... and a path joined from quoted pieces: join(home, ".claude", "projects", p, "memory")
  const pieces = ["\\.claude", "projects", "memory"].every((s) => new RegExp(`["'\`]${s}["'\`/\\\\]`).test(expanded));
  if (INTERP.test(expanded) && (MEMORY_PATH.test(expanded) || pieces) && CODE_WRITE.test(expanded)) return MEMORY_PATH.exec(expanded)?.[0].trim() ?? "memory";
  return null;
}

const FILE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
const SHELL_TOOLS = new Set(["Bash", "PowerShell"]);
/** The PreToolUse matcher both installs wire the hook with (native capture-hook.ts, Docker host-hook.mjs). */
export const MEMORY_GUARD_MATCHER = [...FILE_TOOLS, ...SHELL_TOOLS].join("|");

/** The memory path a call writes to, or null when the call does not write into an agent memory folder. */
export function memoryWrite(payload: unknown): string | null {
  const p = (payload ?? {}) as { tool_name?: string; tool_input?: Record<string, unknown> };
  const tool = String(p.tool_name ?? "");
  const ti = p.tool_input ?? {};
  if (FILE_TOOLS.has(tool)) {
    const f = String(ti.file_path ?? ti.notebook_path ?? "");
    return MEMORY_PATH.test(f) ? f : null;
  }
  if (SHELL_TOOLS.has(tool)) {
    return shellWriteTarget(String(ti.command ?? ""));
  }
  return null;
}

/** The rule's English text from HS (the header file of the part), capped; empty when HS is not beside this build. */
function ruleText(): string {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const self = process.env.ZEMORY_SELF?.trim() || join(here, "..", "..");
    const name = "Rule_Gate_94_NoAgentMemory";
    const f = join(self, "docs_template", "_Store", "01_LAW", "_Rule", "01_Harness", name, `${name}.md`);
    if (!existsSync(f)) return "";
    let lines = readFileSync(f, "utf8").split(/\r?\n/);
    if (lines[0] === "---") lines = lines.slice(lines.indexOf("---", 1) + 1);
    return lines.filter((l, i) => i > 0 || l.trim()).slice(0, 24).join("\n").trim();
  } catch {
    return "";
  }
}

/** The block message (stderr, exit 2), or null to let the call through. Any error lets it through (fail-open). */
export function memoryGuard(payload: unknown): string | null {
  try {
    const where = memoryWrite(payload);
    if (!where) return null;
    const text = ruleText();
    return (
      `BLOCKED: Rule_Gate_94_NoAgentMemory - this writes into the agent's own memory (${where}). Nothing is written there: ` +
      "a lesson, a rule or a preference goes into the harness - a law in HS (docs_template/_Store/01_LAW) with its hook, or " +
      "the repo's own docs (01_CONSTITUTION · 05_TODO · 06_CHANGES · docs/plan). Tell the person where it was written." +
      (text ? `\n\nThe rule:\n${text}` : "")
    );
  } catch {
    return null;
  }
}
