// `zemory` / `zemory help` — top-level usage. `zemory <command> --help` — refused with that command's usage line.
export function cmdHelp(only?: string): void {
  const lines = usageLines();
  if (only) {
    const at = lines.findIndex((l) => l.startsWith(`  ${only} `));
    console.log(`zemory ${only}: unknown flag --help — nothing was run. Full list: \`zemory help\`.`);
    console.log(`  usage: ${at >= 0 ? lines[at].trim() : "zemory help"}`);
    return;
  }
  console.log(lines.join("\n"));
}

function usageLines(): string[] {
  return (
    [
      "zemory <command>",
      "",
      "  init      set up the harness here (non-destructive; --fresh keeps old docs aside; --kit <no> assembles a kit from the parts store)",
      "  sync      bring this repo up to its set from HS; a workspace manager goes on to every repo it manages (--self: this repo only · --dry-run: measure, write nothing · --all --apply: every repo of the region once)",
      "  migrate   analyze existing docs for brownfield adopt (no changes)",
      "  doctor    quick check (text): wired? docs? features?",
      "  ui        open a small status window (app-mode; --no-window = serve only)",
      "  archive   move old 06_CHANGES blocks to docs/archive/ when over threshold",
      "  validate  check docs (.md), links, changelog retention, and supersede",
      "  conform   score how closely this repo follows the declared folder standard (--gate)",
      "  sweep     close leftover browser processes zemory started (--dry-run · --all · --json)",
      "  tidy      what this session left behind, from its transcript - the 13 rows of session-close step 3b (--session <id> · --apply · --json)",
      "  paths     paths check: dead file paths in docs/config, judged only under declared roots (--gate = newly dead) · paths sweep · paths fix [--apply] (propose/repair unique-name targets)",
      "  selfupdate  pull + rebuild this zemory install; a local edit the update also changes is asked about (--keep-local · --take-new); --check only measures origin",
      "  reindex   rebuild the docs search index from .md (read-only; never writes .md)",
      "  todo      todo verify: re-measure every 05_TODO item against the code, print drift",
      "  docs      docs search-index: ls (.md is the SOURCE — edit files, then reindex)",
      "  plan      search project specs (.md is source; DB = index): ls · show · search",
      "  changelog changelog (.md is source; DB = index): ls · search",
      "  memory     scan/search the global memory (memory scan | search | show)",
      "  account   the agent accounts of this machine: usage and limits · use [<x>] · run <x> · add · enable|disable · reserve · map · move · auto (help for the list)",
      "  mcp       run the local MCP stdio server (memory_search/show, plan_search/show)",
      "  hook      runtime hooks: install for Claude/Codex · session-start · stop",
      "  project   project move <from> <to> [--apply]: move a repo folder with its memory, Claude Code sessions and settings (dry run by default)",
      "  peers     which local session to message per repo: title ↔ address, ★ = send here (--repo · --json · --check = title + messaging-name gate · --all · --fix [--session <id>] [--apply] = retitle; --session titles one session at open)",
      "  next      a spent session hands over: after harness-session-close it opens a new session of its repo and closes itself (--next \"<item>\" · --check · --dry)",
      "  rest      the automatic close of finished sessions: what the machine would do with each live one (--log) · --ready | --keep \"<why>\" = the answer of a session asked to close · --off | --on",
      "  keeper    the harness keeper: repairs the yellow marks of every repo by itself (dead paths · conform · validate · todo), what it did last (--log) · sweep = one look now · --off | --on",
      "  gates     does each repo RUN its gates: guard wired · pre-commit wired · a row per constitution article · ungated rules on top (--all · --json · --write-top = write the top block here) · gates learn <part> \"<missed request>\" [--act] [--keyword <pattern>] = a door that missed learns the case on HS · a law change on its own branch (plan/46): gates open <work> · submit --what \"<one line>\" · reviews · close <work> · undo <id> --words \"<their words>\"",
      "  agent     the management tree and its handoffs (plan/44, Rule_Gate_105): tree · ls · show <agent> · give --to <child|self> --goal --inputs --done --return --budget · approve|reject <id> · runs · run <id> · accept|return <id> · stop <id> · open --to <repo> --say \"<first message>\" = a session in another repo, in a terminal or on the Chat page (setting)",
      "  ask       ask \"<one question>\" [--timeout <s>]: an agent stuck on the person's decision messages them (project chat, paired phone) and waits for the answer",
      "  impact    impact <part>: every repo carrying a store part (law · slot · skill) and its copy state (current · behind · edited · absent) - run before editing or retiring it in the store",
      "  store     store assemble: rebuild every set folder from HS - run after changing a part, commit the part with the sets it changed",
      "  grill     interrogate the plan before building (workflow)",
      "  graph     code-graph queries: impact <file> · callers <symbol> · fitness [--gate]",
      "  structure print the standard harness structure (target to conform to)",
      "  setup     print the full setup & completion runbook",
      "  --version print version",
    ]
  );
}

