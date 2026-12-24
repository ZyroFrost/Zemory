// ADAPT v2 · §4b — the enforcement ladder: GENERATE the tier ① blockers from the marker.
//
// Why it must be a MACHINE THAT BLOCKS rather than words in docs: three incidents measured in the reference
// repo (a secret pushed to GitHub 2026-08-04 even though the constitution ALREADY had words forbidding it · a patch lost because it lived in the
// working tree · a direct push to a shared branch) — the "agent reads the rule and obeys" tier collapses exactly where it is
// costliest, because it is observe-and-detect-afterwards, it cannot prevent the moment it happens.
//
// Architecture (follows the really-running template `harness/hooks/` of the reference repo):
//   · `policy.json`        — ONE source of tier ① rules; every blocker reads it, rules are edited in one place.
//   · `guard.cjs`          — PreToolUse: exit 2 = BLOCK before the action touches disk/network,
//                            stderr goes back for the agent to read. GENERIC — everything repo-specific
//                            lives in policy.json, so the guard need not be regenerated when rules change.
//   · `precommit-guard.cjs`— the commit boundary blocker (blocks secrets in staging), covering PEOPLE TOO.
// The template wrote the guard in Python because that repo is a Python project; here it is generated in Node —
// the ONLY runtime certain to be present on a repo with zemory installed, no guessing python/python3.
//
// Flag rule (one-shot): the guard sees a flag ⇒ lets it through ⇒ DELETES it at once — next time it must be asked for again.
// The secret group alone has NO flag. The agent may only create a flag AFTER the user says so plainly in the session.

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { harnessPathsAt, readMarker } from "../core/config.js";
import { LEGACY_READ_FIRST_FILE, READ_FIRST_FILE, READ_FIRST_SOURCE } from "./read-first-src.js";
import { SQL_GATE_FILE, SQL_GATE_SOURCE } from "./sql-gate-src.js";
import { ACT_DOOR_FILE, ACT_DOOR_SOURCE } from "./act-door-src.js"; import { REPLY_DOOR_FILE, replyDoorSource } from "./reply-door-src.js";
import { SESSION_LATCH_FILE, SESSION_LATCH_SOURCE } from "./session-latch-src.js";
import { LAYOUT_DOOR_FILE, LAYOUT_DOOR_SOURCE } from "./layout-door-src.js";
import { layoutDoorPolicy } from "./layout.js";
import { RULE_HOOKS, SECRET_VALUES } from "./rule-hooks-src.js";
import { folderCoreFiles, isFolderHarness, isRetired, listParts, shelfDir, skillReadTriggers } from "./store.js";
import { CONS_REPO_FILE, SHELF } from "./harness-names.js";
import { consColumn } from "./cons-read.js";
import { repoRole } from "./region-links.js";
import { listDir } from "../util/list-dir.js";
import { GUARD_SRC_1 } from "../modules/guard/guard-src-1.js";
import { GUARD_SRC_2 } from "../modules/guard/guard-src-2.js"; import { GUARD_SRC_13 } from "../modules/guard/guard-src-13.js";
import { GUARD_SRC_3 } from "../modules/guard/guard-src-3.js";
import { GUARD_SRC_4 } from "../modules/guard/guard-src-4.js";
import { GUARD_SRC_5 } from "../modules/guard/guard-src-5.js";
import { GUARD_SRC_6 } from "../modules/guard/guard-src-6.js";
import { GUARD_SRC_7 } from "../modules/guard/guard-src-7.js"; import { GUARD_SRC_8 } from "../modules/guard/guard-src-8.js"; import { GUARD_SRC_9 } from "../modules/guard/guard-src-9.js"; import { GUARD_SRC_10 } from "../modules/guard/guard-src-10.js"; import { GUARD_SRC_11 } from "../modules/guard/guard-src-11.js"; import { GUARD_SRC_12 } from "../modules/guard/guard-src-12.js"; import { GUARD_SRC_14, HS_AT_COMMIT } from "../modules/guard/guard-src-14.js";

/**
 * Where the guard lives. File harness: `<agent>/../hooks`. Folder harness (plan/28 §0d · §0q): the folder of the read-first
 * rule (Rule_59) — the latch is part of the guard. A repo assembled before keeps the folder of the retired hook-guard rule
 * (Rule_55) while it still has it, so the hook command wired into its settings keeps pointing at a real file.
 */
export function hooksDirOf(root: string): string {
  const agent = harnessPathsAt(root).agent;
  if (!isFolderHarness(agent)) return join(agent, "..", "hooks");
  const parts = listParts(agent, SHELF.rules);
  const p = parts.find((x) => x.key === LEGACY_GUARD_RULE_KEY) ?? parts.find((x) => x.key === GUARD_RULE_KEY);
  return p ? p.dir : join(shelfDir(agent, SHELF.rules), "Rule_Gate_59_ReadFirst");
}

/** The rule whose folder holds the guard (by key, so a renamed folder is still found). */
const GUARD_RULE_KEY = "Rule_59";
const LEGACY_GUARD_RULE_KEY = "Rule_55";

/** Where one-use flags and the once-per-session memory live. File harness: the hooks folder. Folder harness: a git-ignored
 *  `.harness-state/` beside the agent folder — runtime state is not part of any rule. */
export function stateDirOf(root: string): string {
  const agent = harnessPathsAt(root).agent;
  return isFolderHarness(agent) ? join(agent, "..", ".harness-state") : hooksDirOf(root);
}

/** The hook files of one rule folder (`hook.cjs`, and one more per rule it took in: `hook_names.cjs` …), sorted. */
export function ruleHookFiles(dir: string): string[] {
  const all = (() => { try { return readdirSync(dir).filter((f) => /^hook[\w-]*\.cjs$/.test(f)); } catch { return []; } })();
  let listed: unknown; // gate.json › hook names them; a file beside them is not one (08/12: Rule_Gate_102's flow test ran on every call)
  try { listed = JSON.parse(readFileSync(join(dir, "gate.json"), "utf8")).hook; } catch { listed = undefined; }
  return (listed ? all.filter((f) => ([listed].flat() as unknown[]).includes(f)) : all).sort();
}

/** Rule folders of a folder harness that carry hooks, repo-relative — guard.cjs calls every hook*.cjs in each. */
function ruleHookDirs(root: string): string[] {
  const agent = harnessPathsAt(root).agent;
  if (!isFolderHarness(agent)) return [];
  const out: string[] = [];
  for (const shelf of [SHELF.rules, SHELF.constitution] as const) {
    for (const p of listParts(agent, shelf)) {
      if (p.key === GUARD_RULE_KEY || p.key === LEGACY_GUARD_RULE_KEY || isRetired(p)) continue; // the dispatcher itself · a rule the repo declined
      if (ruleHookFiles(p.dir).length) out.push(relative(root, p.dir).replace(/\\/g, "/"));
    }
  }
  return out;
}

/**
 * The action doors of a folder harness: every law (not retired) whose gate.json › prompt carries `act`, a pattern over the
 * text of a tool call. guard.cjs stops the first matching call of a session once with the law's text (act-door-src.ts).
 */
function actDoorsOf(root: string): Array<{ dir: string; re: string }> {
  const agent = harnessPathsAt(root).agent;
  if (!isFolderHarness(agent)) return [];
  const out: Array<{ dir: string; re: string }> = [];
  // laws, skills and slots alike: a skill's door on the agent's own call (a .tmdl opens the PBI skill), a slot's (venv: Venv_108)
  for (const p of [...listParts(agent, SHELF.rules), ...listParts(agent, SHELF.skills), ...listParts(agent, SHELF.structure)]) {
    if (isRetired(p)) continue;
    try {
      const act = (JSON.parse(readFileSync(join(p.dir, "gate.json"), "utf8")) as { prompt?: { act?: unknown } }).prompt?.act;
      if (typeof act === "string" && act) out.push({ dir: relative(root, p.dir).replace(/\\/g, "/"), re: act });
    } catch { /* no gate.json, or a broken one: that law has no action door */ }
  }
  return out;
}

export interface GuardGenResult {
  /** Hooks folder (home of policy + guard + flags). */
  hooksDir: string;
  /** Files newly written. */
  added: string[];
  /** Files already present, kept as is (not zemory's, or the content already matches). */
  kept: string[];
  /** Write-forbidden paths in effect (from the marker's `protected`). */
  protectedWrite: string[];
}

/** DEFAULT secret patterns — exactly the template's set, minus that repo's own names.
 *  `*.env` added 2026-08-20: the old set only had `.env`/`.env.*` so `git add ipos_loader.env` /
 *  `prod.env` SLIPPED THROUGH COMPLETELY on every repo using the default (reproduced from the PBI repo report) —
 *  while the secret branch's comment claimed "app/x.env is still caught". A `<name>.env` file
 *  is the most common secret shape; sample names (example/sample) go through secret_allow. */
// EXPORTED so `template-parity`'s content gate compares the shipped cowork copy against exactly this pattern set —
// the shipped policy.json was once edited BY HAND (20/08) with no gate noticing (#12, user nodded 21/08).
export const SECRET_DEFAULTS = [".env", ".env.*", "*.env", "*.pem", "*.ppk", "id_rsa*", "id_ed25519*", "*.key"];
export const SECRET_ALLOW_DEFAULTS = [".env.example", "example.env", "sample.env"];

const STORE_FILE_RE = /^queries\.(ts|js|mjs|cjs)$/;
const STORE_SKIP = new Set(["node_modules", "dist", ".git", "attic", "external", "docs_template", "data", "global-memory", "generated"]);
/** Named-SQL files (`<…>/store/queries.*`) of the repo, repo-relative posix — what rule 02-25's hook compares against.
 *  Bounded walk (depth 7, build/vendor/runtime trees skipped): this runs at `zemory hook guard` time, not per tool call. */
export function findSqlStores(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, depth: number): void => {
    if (depth > 7) return;
    for (const { name: n, abs: p, isDir } of listDir(dir) ?? []) {
      if (STORE_SKIP.has(n) || n.startsWith(".")) continue;
      if (isDir) walk(p, depth + 1);
      else if (STORE_FILE_RE.test(n) && /[\\/]store$/.test(dir)) out.push(relative(root, p).replace(/\\/g, "/"));
    }
  };
  walk(root, 0);
  return out.sort();
}

/** policy.json generated from the marker — the marker is the source, this file is a DERIVATIVE that can be regenerated. */
function buildPolicy(root: string, hooksRel: string): Record<string, unknown> {
  let protectedWrite: string[] = [];
  let secretExtra: string[] = [];
  let secretAllowExtra: string[] = [];
  let allowedRoots: string[] = [];
  let allowedSqlServers: string[] = [];
  let repoGates: string[] = [];
  let dockerPrune = false;
  // readMarker: ONE reader of the marker (BOM already stripped). The first version parsed it here itself and swallowed errors
  // silently — a Windows fixture (Set-Content writes a BOM) proved the generated policy LOST
  // `protected` with nobody noticing. Broken marker ⇒ the policy keeps only the default set (secrets still guarded).
  const marker = readMarker(root);
  if (marker) {
    const j = marker.data as {
      protected?: unknown;
      secretNames?: unknown;
      secretAllow?: unknown;
      allowedRoots?: unknown;
      allowedSqlServers?: unknown;
      repoGates?: unknown;
      dockerPrune?: unknown;
    };
    const strs = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && Boolean(x.trim())).map((x) => x.trim()) : [];
    // A marker written for the file harness names `docs/agent/01_CONSTITUTION.md`; after the move to the folder harness
    // that file is gone and the prefix guarded nothing — measured 2026-10-15 on all 9 moved repos: every file under
    // `01_CONSTITUTION/` was writable. A protected `X.md` that no longer exists while `X/` does ⇒ protect the folder.
    protectedWrite = strs(j.protected).map((p) => {
      const folder = p.replace(/\.md$/i, "");
      if (folder === p || existsSync(join(root, p))) return p;
      try {
        return statSync(join(root, folder)).isDirectory() ? folder : p;
      } catch {
        return p;
      }
    });
    secretExtra = strs(j.secretNames);
    secretAllowExtra = strs(j.secretAllow);
    // Outside the project (2026-10-06): write places outside the repo the user has already allowed + the SQL servers targeted.
    allowedRoots = strs(j.allowedRoots);
    allowedSqlServers = strs(j.allowedSqlServers);
    // The repo's own gates for its constitution (Dept_FIN 2026-10-07: they hand-edited .git/hooks/pre-commit to add one).
    repoGates = strs(j.repoGates);
    // A repo that ships a Docker install: a bare build is refused, the rebuild script prunes (zemory constitution article 19).
    dockerPrune = j.dockerPrune === true;
  }
  // plan/29 §15: the constitution the repo wrote is the source — frame 10's `Server` column (servers SQL may reach) and
  // frame 14's `File` column (secret file names). The marker keys still count while repos move their values over.
  {
    const agent = harnessPathsAt(root).agent;
    allowedSqlServers = [...new Set([...allowedSqlServers, ...consColumn(agent, "Cons_Gate_10_ReadOnlySources", "Server")])];
    secretExtra = [...new Set([...secretExtra, ...consColumn(agent, "Cons_Gate_14_Access", "File")])];
  }
  // READ BEFORE WRITE (user 2026-10-08) — the set every session must have read in full before it acts, plus the files the
  // action itself needs (a case's spec · the AGENTS.md triggers a machine can recognise). Paths are repo-relative, posix.
  // docs/plan/* is NOT in the set any more (user 2026-10-14, plan/27 §5): plan invariants get gates, the rest is looked up
  // with `zemory plan search`. A repo that still wants its plan forced lists it under the marker key `readFirst`.
  const hp = harnessPathsAt(root);
  const relp = (p: string): string => relative(root, p).replace(/\\/g, "/");
  const agentRel = relp(hp.agent);
  const skillsRel = relp(hp.skills);
  const readFirstExtra = marker ? (Array.isArray((marker.data as { readFirst?: unknown }).readFirst) ? ((marker.data as { readFirst: unknown[] }).readFirst.filter((x): x is string => typeof x === "string" && Boolean(x.trim())).map((x) => x.trim().replace(/\\/g, "/"))) : []) : [];
  const isApp = ((marker?.data as { profile?: unknown } | undefined)?.profile ?? "app") === "app";
  // Only the sections that hold rules with no machine gate are forced (plan/27 §3): the 02 core, and in 01 the
  // read-carefully block, the articles it lists and the "## Purpose" heading (written in Vietnamese). A file without those markers is due in full.
  // 06_CHANGES left the set the same day — looked up with `zemory changelog search`.
  // Folder harness (plan/28 §0e): the core is not read by the agent — it is injected at session start — so only 05_TODO is
  // forced; the structure trigger points at the repo's INDEX.md.
  const folder = isFolderHarness(hp.agent);
  // The hooks are not listed: in the folder harness each hook lives in its rule folder, inside the harness folder
  // (plan/28 §0d), so protecting the harness folder protects them.
  const harnessWrite = [
    agentRel,
    relp(hp.plan),
    ...hp.entries.map(relp),
    ...(existsSync(join(root, "docs_template", "_Store")) ? ["docs_template/_Store"] : []),
  ].filter((p) => p && !p.startsWith(".."));
  const readFirst = {
    // + the laws no hook holds (folderCoreFiles, user 2026-10-18): judgment rules, the written constitution, own articles
    // without a full gate. A law with a hook is not forced: its block message carries the law.
    required: [relp(hp.todo), ...(folder ? folderCoreFiles(hp.agent).map(relp) : []), ...readFirstExtra],
    sections: folder
      ? []
      : [
          { file: `${agentRel}/02_RULES.md`, parts: ["core"] },
          { file: `${agentRel}/01_CONSTITUTION.md`, parts: ["no-gate", "no-gate-articles", "heading:Mục đích"] },
        ],
    case_root: "tasks",
    case_files: ["spec.md", "mail_form.md"],
    triggers: [
      { when: "new_dir", read: folder ? relp(join(shelfDir(hp.agent, SHELF.structure), "INDEX.md")) : `${agentRel}/03_STRUCTURE.md` },
      // Folder harness (plan/28 §0n): the doors are declared by the skills the repo really carries (gate.json › read) — a
      // repo without app-design has no frontend door. File harness: the built-in doors, until the repo moves.
      ...(folder
        ? skillReadTriggers(hp.skills, hp.agent).map(({ skill, source, ...t }) => ({
            ...t,
            // Any copy of the same skill counts (plan/28 §0o): the host build the agent is pointed at, the source in the
            // harness, the build kept inside the source — and the host loading the skill by name (`skill`).
            read: `${skillsRel}/${skill}/${t.file ?? "SKILL.md"}`,
            alt: source && t.file
              ? [relp(join(source, t.file)), relp(join(source, "Claude", skill, t.file))]
              : source
              ? [relp(join(source, `${basename(source)}.md`)), relp(join(source, "SKILL.md")), relp(join(source, "Claude", skill, "SKILL.md"))]
              : [],
            ...(t.file ? {} : { skill }), // the host loading a skill shows its SKILL.md only
          }))
        : [
            ...(isApp ? [{ when: "path_prefix", prefix: "frontend", read: `${skillsRel}/app-design/SKILL.md` }] : []),
            { when: "cmd_re", re: "(mail|smtp|email)[\\w.-]*\\.(py|ps1|js|mjs|cjs|cmd|bat)\\b", read: `${skillsRel}/write-style/SKILL.md` },
            // A sender named anything ("03_send.py"): read the script — and one hop into what a launcher calls (Dept_FIN 2026-10-08).
            { when: "script_re", re: "smtplib|send-mailmessage|smtpclient|sendmail\\(|send_message\\(|graph_mail|smtp_mail|/sendMail\\b", read: `${skillsRel}/write-style/SKILL.md` },
          ]),
    ],
  };
  return {
    generator: "zemory",
    comment:
      "ONE source for the layer-1 rules (irreversible actions the machine can check). guard.cjs (PreToolUse) and precommit-guard.cjs both read this file. " +
      "Generated from the marker (.harness.json keys `protected`/`secretNames`/`secretAllow`/`allowedRoots`/`allowedSqlServers`/`repoGates`/`dockerPrune`) — edit the marker, then run `zemory hook guard` to regenerate.",
    // Rule_Gate_79: the harness docs themselves are protected in every repo, declared or not — rules, constitution,
    // structure, skills, the rest of the harness folder, plan, hooks, the entry files, and the parts store of the repo that
    // carries it. The one-use flags in flags_dir are exempt (writing a flag is how the user's approval is recorded).
    protected_write: [...new Set([...protectedWrite, ...harnessWrite])],
    harness_write: harnessWrite,
    // the template's role says git is this repo's local backup (Struc_Repo_Dept: no remote, never pushed)
    git_local: repoRole(root)?.git === "local",
    // the repo's own fills inside the harness folder (plan/29 §13b): written freely; hook 02-83 keeps their shape
    fill_write: folder
      ? [relp(hp.todo), relp(hp.changes), `${agentRel}/${SHELF.constitution}/*/${CONS_REPO_FILE}`, `${agentRel}/${SHELF.skills}/Skill_Own_*`]
      : [relp(hp.todo), relp(hp.changes)],
    protected_write_reason: "a path declared `protected` in .harness.json — it belongs to the repo, the harness agent may not write into it",
    harness_write_reason:
      "the harness docs (Rule_Gate_79_HarnessEdit) — creating, editing, deleting or moving anything in them needs the user's approval in this session; the agent never creates a rule, article, slot, skill or layer on its own",
    secret_names: [...new Set([...SECRET_DEFAULTS, ...secretExtra])],
    secret_allow: [...new Set([...SECRET_ALLOW_DEFAULTS, ...secretAllowExtra])],
    secret_reason: "a secret must never enter a commit — there is NO flag to get past this (price already paid: a secret reached GitHub 2026-08-04)",
    // literal secret VALUES (not only secret file names) — one source for the 02-21 write hook and the pre-commit latch
    secret_values: SECRET_VALUES,
    // `*.key` IS PRESENT here even though the original template does not have it: consistent with secret_names — what is forbidden to
    // COMMIT is also forbidden to READ into the transcript (agent sessions get ingested into the DB and then travel far in
    // bundles; a key leaking into a transcript is the scenario plan/16 §4 forbids). Measured for real on zemory:
    // Read data/share.key once went through smoothly because exactly this pattern was missing.
    key_read_block: ["*.pem", "*.ppk", "id_rsa*", "id_ed25519*", "*.key"],
    key_read_reason: "the contents of a key file must never be read, returned or logged; the key PATH is only a path",
    // Outside the project (2026-10-06, incident `db-warehouse-15`: the agent created a DB + linked server, changed
    // `max server memory` on the local SQL, wrote files to a drive outside the repo). Relative paths resolve against the repo root.
    allowed_roots: allowedRoots,
    allowed_sql_servers: allowedSqlServers,
    // Commands precommit-guard.cjs runs after the secret check; non-zero exit blocks the commit.
    repo_gates: repoGates,
    docker_prune: dockerPrune,
    // 02-59_read-first.cjs: what must be read IN FULL (per the session transcript) before writing / running in the repo. No flag.
    read_first: readFirst,
    // plan/27 §3: hooks for common rules a machine can see at the tool call (rule-hooks-src.ts) — each file named after its
    // rule, called by guard.cjs in this order. The block message quotes the rule from rules_file.
    rules_file: folder ? relative(root, shelfDir(hp.agent, SHELF.rules)).replace(/\\/g, "/") : `${agentRel}/02_RULES.md`,
    todo_file: relp(hp.todo),
    // File harness: the embedded rule hooks, written next to guard.cjs. Folder harness: none here — each rule folder carries
    // its own hook.cjs, listed in rule_dirs (plan/28 §0d).
    rule_hooks: folder ? [] : RULE_HOOKS.filter((h) => !h.folderOnly).map((h) => ({ file: h.file, rule: h.file.slice(0, h.file.indexOf("_")) })),
    rule_dirs: ruleHookDirs(root),
    // the keyword reminders of judgment laws matched against the agent's own tool calls (act-doors.cjs)
    act_doors: actDoorsOf(root),
    // the disk standard's slots, judged at write time by layout-door.cjs; the tree root is read on the machine, not here
    layout: layoutDoorPolicy(),
    // 02-25 (plan/27 §2g): the hook that blocks NEW inline SQL. Written only when the repo has a named-SQL store file —
    // a repo that has not adopted the rule is never blocked by surprise. No flag: the way through is adding the named query.
    ...(() => {
      const stores = findSqlStores(root);
      return stores.length
        ? { sql: { rule: "02-25", rules_file: `${agentRel}/02_RULES.md`, stores, code_ext: [".ts", ".tsx", ".js", ".mjs", ".cjs"],
            exclude: ["backend/test/", "backend/scripts/", "test/", "tests/", "scripts/", "attic/", "external/", "docs_template/"] } }
        : {};
    })(),
    outside_reason:
      "work stays INSIDE the project folder (Rule_Gate_44_RepoScope) — writing outside it, or making a SQL server write files or change its configuration, needs the user's word first",
    // hooks_dir = where guard.cjs sits (it walks back from there to the repo root); flags_dir = where .allow-* and .seen.json
    // live — the same folder in a file harness, `.harness-state/` in a folder harness.
    hooks_dir: hooksRel,
    flags_dir: folder ? relp(stateDirOf(root)) : hooksRel,
    flags: {
      push: ".allow-push",
      docs_write: ".allow-docs-write",
      git_add_all: ".allow-git-add-all",
      delete: ".allow-delete",
      // Discarding UNCOMMITTED work (`git reset --hard` · `git checkout -- .`): `02_RULES` Git section has
      // forbidden it in words for a long time with no blocker — measured 2026-08-11, both commands SLIPPED through completely.
      discard: ".allow-discard",
      // OVERWRITING a file that has content. User settled 2026-08-11: *"for number 3, when doing it just ask the user
      // for confirmation before doing it… still hook it to make sure it warns first"* — so this
      // is an ASK gate, not a forbid gate.
      overwrite: ".allow-overwrite",
      // Working OUTSIDE the project: writing to an absolute path outside the repo · SQL making the server write files ·
      // SQL changing server config / targeting a server outside `allowedSqlServers`. One flag for all three branches.
      outside: ".allow-outside",
      // plan/33: opening a translation of a harness part (`<part>.<code>.md`) to edit it - agents read the English header only
      translation: ".allow-translation",
      // 02-38: a NEW open item in 05_TODO after the user said yes in the session.
      todo: ".allow-todo", one_home: ".allow-one-home", log_delete: ".allow-log-delete", // 05/12: inline SQL (Rule_Gate_35) · a wrong or duplicate log line (Rule_Gate_71), on the person's word
      // 02-82: ONE mail send the person allowed in the session.
      mail: ".allow-mail",
      // 02-93: ONE subagent or workflow with a large brief, after the person asked for it in the session.
      agent: ".allow-agent", handoff: ".allow-handoff", // Rule_Gate_105: approving a handoff down the tree, on the person's word
      // skill session-launch: ONE more Claude session opened while another opened one is alive, or a second in one repo,
      // on the person's own word (session-latch.cjs)
      launch: ".allow-launch", keep_window: ".allow-keep-window", kill_busy: ".allow-kill-busy", // the window of a killed session stays (session-latch.cjs checkClosed)
    },
    flags_comment:
      "A flag = the user approving ONE job. The guard lets it through, then STAMPS `ZEMORY-USED <command fingerprint> <timestamp>` " +
      "into the flag file itself — it is NOT deleted at once. Within 90 seconds THAT SAME command may be retried (a PreToolUse hook " +
      "cannot know whether the command really ran; another host layer blocking it would cost the flag for nothing). " +
      "Asking for a DIFFERENT job, or going past 90 seconds, REVOKES the flag and it must be requested again. An agent may only create a flag after " +
      "the user has said so explicitly in the session.",
  };
}

// ── guard.cjs — embedded source (as db.ts embeds SQL). ONLY stdlib, runs anywhere node exists. ──
// The guard.cjs source is cut into modules/guard/guard-src-<n>.ts (04/12) so a fix never grows one long file; joined in order here.
const GUARD_SOURCE = GUARD_SRC_1 + GUARD_SRC_14 + GUARD_SRC_2 + GUARD_SRC_13 + GUARD_SRC_3 + GUARD_SRC_4 + GUARD_SRC_5 + GUARD_SRC_6 + GUARD_SRC_7 + GUARD_SRC_8 + GUARD_SRC_9 + GUARD_SRC_10 + GUARD_SRC_11 + GUARD_SRC_12;

const PRECOMMIT_SOURCE = `#!/usr/bin/env node
// The pre-commit latch - it blocks secrets entering staging, covering BOTH people and agents.
// Generated by \`zemory hook guard\`; the rules live in policy.json next to this file.
// How to wire it: .pre-commit-config.yaml (the repo declares it) -> entry \`node <this path>\`,
// hoac .git/hooks/pre-commit goi truc tiep.
"use strict";
const cp = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const POLICY = JSON.parse(fs.readFileSync(path.join(__dirname, "policy.json"), "utf8"));
function globToRe(pat) {
  return new RegExp("^" + pat.replace(/[.+^$(){}|[\\]\\\\]/g, "\\\\$&").replace(/\\*/g, ".*").replace(/\\?/g, ".") + "$", "i");
}
// maxBuffer: the 1 MB default died with ENOBUFS once ~7,000 paths were staged (Dept_LOG 2026-10-19, a 9,323-file rename)
const staged = cp.execSync("git diff --cached --name-only", { encoding: "utf8", windowsHide: true, maxBuffer: 256 * 1024 * 1024 }).split(/\\r?\\n/).filter(Boolean);
const bad = [];
for (const f of staged) {
  const name = f.replace(/\\\\/g, "/").split("/").pop() || "";
  if ((POLICY.secret_allow || []).some((p) => globToRe(p).test(name))) continue;
  if ((POLICY.secret_names || []).some((p) => globToRe(p).test(name))) bad.push(f);
}
if (bad.length) {
  process.stderr.write("BLOCKED (pre-commit): a file matching a secret pattern is in staging - " + POLICY.secret_reason + "\\n");
  for (const f of bad) process.stderr.write("  - " + f + "\\n");
  process.exit(1);
}
// 02-21 (plan/28 §0q): a secret VALUE in a staged change - a literal password, a connection string with its password, a
// private key, a cloud key - blocks the commit, whoever makes it. Test files are not scanned here: fake logins live there
// (the write hook reminds once). The patterns come from policy.json › secret_values, the same ones the write hook uses.
const SV = POLICY.secret_values;
if (SV && Array.isArray(SV.patterns)) {
  const env = new RegExp(SV.env, "i"), ph = new RegExp(SV.placeholder, "i"), nm = new RegExp(SV.name || "(?!)");
  const TEST = /(^|\\/)(test|tests|__tests__)\\/|\\.test\\.[cm]?[jt]sx?$|_test\\.(py|go)$|(^|\\/)test_[^\\/]+\\.py$/i;
  const CODE = new RegExp(SV.code || "\\\\.(py|js|jsx|ts|tsx|mjs|cjs|json|ya?ml|toml|ini|cfg|conf|ps1|sh|bat|cmd|sql|xml|config|cs|java|go|php|rb)$", "i"), NOT_TRACKED = new RegExp(SV.notTracked || "(^|/)\\\\.env(\\\\.[^/]*)?$|(^|/)gate\\\\.json$", "i");
  const diff = cp.execSync("git diff --cached -U0 --diff-filter=ACMR", { encoding: "utf8", windowsHide: true, maxBuffer: 256 * 1024 * 1024 });
  const hits = [];
  let file = "";
  for (const l of diff.split(/\\r?\\n/)) {
    const m = /^\\+\\+\\+ b\\/(.+)$/.exec(l);
    if (m) { file = m[1]; continue; }
    if (!l.startsWith("+") || l.startsWith("+++") || !file || !CODE.test(file) || TEST.test(file)) continue;
    if (NOT_TRACKED.test(file) || env.test(l)) continue;
    if (SV.skipPath && new RegExp(SV.skipPath, "i").test(file)) continue;
    for (const p of SV.patterns) {
      const v = new RegExp(p.re, p.flags).exec(l);
      if (!v) continue;
      const val = v.length > 1 ? v[v.length - 1] || "" : "";
      if (val && (ph.test(val) || nm.test(val))) continue;
      hits.push(file + " (" + p.kind + ")");
      break;
    }
  }
  if (hits.length) {
    process.stderr.write("BLOCKED (pre-commit): rule 02-21 - a secret value in staging; put a text secret of this repo in .env (a secret file in _ConfigVault/certs/<repo>/) and name the environment variable in the file:\\n  " +
      [...new Set(hits)].join("\\n  ") + "\\n");
    process.exit(1);
  }
}
// HP 2 / 7 (plan/27 §0b, 2026-10-14): runtime data, the memory store and model weights never enter git, even under a
// name that is not a secret. Only files ADDED or CHANGED count - removing such a file from git must stay possible.
const DATA_RE = /^(data\\/|global-memory\\/)|\\.(db|db-wal|db-shm|sqlite|sqlite3|onnx|safetensors|gguf|ckpt)$/i;
const addedOrChanged = cp.execSync("git diff --cached --name-only --diff-filter=ACMR", { encoding: "utf8", windowsHide: true, maxBuffer: 256 * 1024 * 1024 }).split(/\\r?\\n/).filter(Boolean);
const dataBad = addedOrChanged.filter((f) => DATA_RE.test(f.replace(/\\\\/g, "/")));
if (dataBad.length) {
  process.stderr.write("BLOCKED (pre-commit): runtime data / the memory store / model weights in staging - they never enter git (HP 2, 7):\\n  " +
    dataBad.join("\\n  ") + "\\n");
  process.exit(1);
}
// 02-5 (plan/27 §3): a scratch file the agent had to put in the repo dies in the same turn - it never reaches a commit.
const scratchBad = addedOrChanged.filter((f) => /(^|\\/)(_scratch_[^\\/]*|\\.tmp_[^\\/]*)$/.test(f.replace(/\\\\/g, "/")));
if (scratchBad.length) {
  process.stderr.write("BLOCKED (pre-commit): rule 02-5 - scratch file(s) in staging; a scratch file in the repo is deleted in the same turn:\\n  " +
    scratchBad.join("\\n  ") + "\\n");
  process.exit(1);
}
${HS_AT_COMMIT}// The repo's OWN gates (marker key \`repoGates\`), run from the repo root after the secret check - the standard hook
// point for a repo that builds gates for its own constitution. Any non-zero exit blocks the commit.
const top = cp.execSync("git rev-parse --show-toplevel", { encoding: "utf8", windowsHide: true }).trim();
for (const cmd of POLICY.repo_gates || []) {
  const r = cp.spawnSync(cmd, { cwd: top, shell: true, stdio: "inherit", windowsHide: true });
  if (r.status !== 0) {
    process.stderr.write("BLOCKED (pre-commit): repo gate failed - " + cmd + " (exit " + (r.status === null ? "signal" : r.status) + ")\\n");
    process.exit(r.status || 1);
  }
}
process.exit(0);
`;

/**
 * Generate the blockers into `<harness home>/hooks/` (next to agent-dir — same home as the tool's things).
 * Does NOT overwrite files without the zemory mark (N1); our own files get refreshed when they drift
 * (same pattern as refreshing ROOT_ENTRIES). Does NOT wire the runtime pointer itself — hooking into
 * `.claude/settings.json` / `.pre-commit-config.yaml` is printed out for the user to decide (4.2).
 */
/**
 * Matcher PreToolUse phai khai DU cac tool guard can soi.
 *
 * The guard is only invoked by the host for tools named in the matcher — a missing name is an open door, and that
 * door is silent: no error, no warning, the command simply goes straight through. Measured 2026-08-20 on a repo
 * measured: the matcher was missing `PowerShell` (the main terminal tool on Windows), so `git push` and
 * recursive deletes through that tool never reached the guard at all.
 *
 * Kept HERE, next to the generator, so this list and the dispatch branch in guard.cjs cannot drift apart.
 */
// Agent · Task · Workflow start a subagent (02-93); Grep · Glob · SendMessage · Monitor · web · MCP (02-59 v16: read before the
// first ACTION) - a tool the matcher leaves out never reaches the guard, its rule hooks pass their examples and never run.
export const GUARD_MATCHER = "Write|Edit|MultiEdit|NotebookEdit|Read|Bash|PowerShell|Agent|Task|Workflow|Grep|Glob|SendMessage|Monitor|WebFetch|WebSearch|mcp__.*";

/**
 * Tools of `GUARD_MATCHER` that the repo's `.claude/settings.json` does NOT route through `guard.cjs` — or `null` when the
 * guard is not wired at all. Pure: settings text in. Measured 2026-10-07 on zemory itself: the wiring said
 * `Write|Edit|NotebookEdit|Read|Bash` — no `PowerShell`, no `MultiEdit` — so `git push` or a recursive delete through the
 * PowerShell tool never reached the guard (the same hole recorded above on 2026-08-20). `guardDrift` compares only the
 * generated FILES; the wiring lives in the host's settings, which `hook guard` deliberately does not write.
 */
export function guardMatcherGaps(settingsText: string | null): string[] | null {
  if (!settingsText) return null;
  let j: { hooks?: { PreToolUse?: { matcher?: string; hooks?: { command?: string; args?: unknown[] }[] }[] } };
  try {
    j = JSON.parse(settingsText.replace(new RegExp("^" + String.fromCharCode(0xfeff)), "")) as typeof j;
  } catch {
    return null;
  }
  // `command` alone, or `command` + `args` (Dept_LOG writes `"command": "node", "args": ["docs/hooks/guard.cjs"]`).
  const runsGuard = (h: { command?: string; args?: unknown[] }): boolean =>
    /(^|[\\/\s"'])guard\.cjs/.test([h.command ?? "", ...(Array.isArray(h.args) ? h.args : [])].map(String).join(" "));
  const groups = (j.hooks?.PreToolUse ?? []).filter((g) => (g.hooks ?? []).some(runsGuard));
  if (!groups.length) return null;
  const covered = new Set(groups.flatMap((g) => String(g.matcher ?? "").split("|").map((t) => t.trim())));
  if (covered.has("*") || groups.some((g) => !g.matcher)) return []; // no matcher = every tool
  return GUARD_MATCHER.split("|").filter((t) => !covered.has(t));
}

/** Doctor: blocker files ALREADY GENERATED but DRIFTED from the version `hook guard` would generate today.
 *
 *  Why a machine reminder is needed (proposal from 05_TODO, made urgent after the DAY WITH TWO guard patch rounds
 *  2026-08-20 — PowerShell in the morning · `.git/`-path + `*.env` in the afternoon): the guard does NOT refresh itself,
 *  `generateGuards` only runs when `zemory hook guard` is typed, so every time zemory patches the guard every
 *  wired repo keeps the LEAKY version until someone REMEMBERS to regenerate — and "remembering" is exactly what the
 *  guardrail rule says is not trustworthy. ONLY inspects files carrying zemory's mark (a copy the user edited: leave it,
 *  reminding is noise); a file missing entirely is handled by the existing doctor branch. Fail-open: read error ⇒ skip. */
export function guardDrift(projectRoot: string): string[] {
  const folder = isFolderHarness(harnessPathsAt(projectRoot).agent);
  const hooksDir = hooksDirOf(projectRoot);
  const hooksRel = relative(projectRoot, hooksDir).replace(/\\/g, "/");
  const stale: string[] = [];
  const check = (name: string, expected: string, isOurs: (cur: string) => boolean): void => {
    const p = join(hooksDir, name);
    if (!existsSync(p)) return;
    try {
      const cur = readFileSync(p, "utf8");
      if (isOurs(cur) && cur !== expected) stale.push(name);
    } catch {
      /* fail-open */
    }
  };
  const oursJs = (c: string): boolean => c.includes("zemory hook guard");
  check("policy.json", JSON.stringify(buildPolicy(projectRoot, hooksRel), null, 2) + "\n", (c) => {
    try {
      return (JSON.parse(c) as { generator?: unknown }).generator === "zemory";
    } catch {
      return false;
    }
  });
  check("guard.cjs", GUARD_SOURCE, oursJs);
  check(READ_FIRST_FILE, READ_FIRST_SOURCE, oursJs);
  check(ACT_DOOR_FILE, ACT_DOOR_SOURCE, oursJs); check(REPLY_DOOR_FILE, replyDoorSource(), oursJs);
  check(SESSION_LATCH_FILE, SESSION_LATCH_SOURCE, oursJs);
  check(LAYOUT_DOOR_FILE, LAYOUT_DOOR_SOURCE, oursJs);
  if (!folder) {
    check(SQL_GATE_FILE, SQL_GATE_SOURCE, oursJs);
    for (const h of RULE_HOOKS.filter((x) => !x.folderOnly)) {
      check(h.file, h.source, oursJs);
      if (existsSync(join(hooksDir, "guard.cjs")) && !existsSync(join(hooksDir, h.file))) stale.push(`${h.file} (missing)`);
    }
    if (findSqlStores(projectRoot).length && !existsSync(join(hooksDir, SQL_GATE_FILE))) stale.push(`${SQL_GATE_FILE} (missing)`);
  }
  // Generated by an OLD build: the latch file is missing altogether, so read-before-write never runs there.
  if (existsSync(join(hooksDir, "guard.cjs")) && !existsSync(join(hooksDir, READ_FIRST_FILE))) stale.push(`${READ_FIRST_FILE} (missing)`);
  // Renamed 2026-10-14 (a rule hook is named after its rule, plan/27 §2d): an old-name copy left behind is stale too.
  if (existsSync(join(hooksDir, LEGACY_READ_FIRST_FILE))) stale.push(`${LEGACY_READ_FIRST_FILE} (old name — regenerate)`);
  check("precommit-guard.cjs", PRECOMMIT_SOURCE, oursJs);
  return stale;
}

/** The version this dist/ was compiled at (dist/build.json, written by backend/scripts/build-stamp.mjs); "" = unknown. */
export function builtVersion(): string {
  try {
    const p = join(dirname(fileURLToPath(import.meta.url)), "..", "build.json");
    return String((JSON.parse(readFileSync(p, "utf8")) as { version?: unknown }).version ?? "");
  } catch {
    return "";
  }
}

/**
 * Why the guard must NOT be written into `projectRoot`, or null. Only a zemory SOURCE tree is concerned: its hooks are
 * git-tracked output of its own code, so code of another version writing them puts the tree ahead of (or behind) HEAD
 * and blocks `git pull` - measured on the second machine 21/11: a build newer than the tree regenerated
 * docs/hooks/02-47_other-repo.cjs equal to origin, and the pull refused until the file was stashed (twice). The pull
 * brings the matching hooks; the tree's own build regenerates them after that.
 */
export function foreignBuildReason(projectRoot: string, built = builtVersion()): string | null {
  if (!built) return null;
  let pkg: { name?: unknown; version?: unknown };
  try {
    pkg = JSON.parse(readFileSync(join(projectRoot, "package.json"), "utf8")) as { name?: unknown; version?: unknown };
  } catch {
    return null;
  }
  if (pkg.name !== "zemory" || typeof pkg.version !== "string" || pkg.version === built) return null;
  return `nothing written: this zemory tree is ${pkg.version} but the running build is ${built} - its hooks are git-tracked, writing them would block \`git pull\`; pull (or rebuild this tree) first`;
}

export function generateGuards(projectRoot: string, opts: { built?: string } = {}): GuardGenResult {
  const foreign = foreignBuildReason(projectRoot, opts.built ?? builtVersion());
  if (foreign) return { hooksDir: hooksDirOf(projectRoot), added: [], kept: [foreign], protectedWrite: [] };
  // File harness: hooks/ beside the agent folder (`docs/agent` → `docs/hooks`). Folder harness: the folder of rule 02-55
  // (plan/28 §0d). relative() lets the policy find its way back to the repo root.
  const folder = isFolderHarness(harnessPathsAt(projectRoot).agent);
  const hooksDir = hooksDirOf(projectRoot);
  const hooksRel = relative(projectRoot, hooksDir).replace(/\\/g, "/");
  mkdirSync(hooksDir, { recursive: true });

  const policy = buildPolicy(projectRoot, hooksRel);
  const added: string[] = [];
  const kept: string[] = [];

  const put = (name: string, content: string, isOurs: (cur: string) => boolean): void => {
    const p = join(hooksDir, name);
    if (!existsSync(p)) {
      writeFileSync(p, content);
      added.push(name);
      return;
    }
    const cur = readFileSync(p, "utf8");
    if (isOurs(cur) && cur !== content) {
      writeFileSync(p, content);
      added.push(`${name} (refreshed)`);
    } else {
      kept.push(name);
    }
  };

  put("policy.json", JSON.stringify(policy, null, 2) + "\n", (c) => {
    try {
      return (JSON.parse(c) as { generator?: unknown }).generator === "zemory";
    } catch {
      return false;
    }
  });
  const oursJs = (c: string): boolean => c.includes("zemory hook guard");
  put("guard.cjs", GUARD_SOURCE, oursJs);
  put(READ_FIRST_FILE, READ_FIRST_SOURCE, oursJs);
  put(ACT_DOOR_FILE, ACT_DOOR_SOURCE, oursJs); put(REPLY_DOOR_FILE, replyDoorSource(), oursJs);
  put(SESSION_LATCH_FILE, SESSION_LATCH_SOURCE, oursJs);
  put(LAYOUT_DOOR_FILE, LAYOUT_DOOR_SOURCE, oursJs);
  // The old name (before rule numbering, 2026-10-14): remove OUR copy so a stale latch never runs beside the new one.
  // A file without our mark is the repo's own — left alone.
  const legacy = join(hooksDir, LEGACY_READ_FIRST_FILE);
  if (existsSync(legacy)) {
    try {
      if (oursJs(readFileSync(legacy, "utf8"))) {
        unlinkSync(legacy);
        added.push(`${LEGACY_READ_FIRST_FILE} → ${READ_FIRST_FILE} (renamed)`);
      }
    } catch {
      /* fail-open: the new file is in place either way */
    }
  }
  // 02-25 hook only where the repo has a named-SQL store (policy.sql) — no dead file in a repo that has not adopted the rule.
  // A folder harness carries rule hooks in their own folders (assembled from the store), never next to the guard.
  if (!folder) {
    if (policy.sql) put(SQL_GATE_FILE, SQL_GATE_SOURCE, oursJs);
    for (const h of RULE_HOOKS.filter((x) => !x.folderOnly)) put(h.file, h.source, oursJs);
  }
  put("precommit-guard.cjs", PRECOMMIT_SOURCE, oursJs);
  // Flags must never follow a commit — a local .gitignore inside the hooks folder itself.
  // + the once-per-session reminder memory of the door hooks (rule-hooks-src.ts `remindOnce`) — runtime state, never committed.
  if (folder) {
    const state = stateDirOf(projectRoot);
    mkdirSync(state, { recursive: true });
    const gi = join(state, ".gitignore");
    if (!existsSync(gi)) {
      writeFileSync(gi, "*\n");
      added.push(`${relative(projectRoot, gi).replace(/\\/g, "/")}`);
    }
  } else {
    put(".gitignore", ".allow-*\n.seen*.json\n", () => true);
  }

  const wired = wireGuard(projectRoot, `${hooksRel}/guard.cjs`);
  if (wired) added.push(wired);
  const pc = wirePrecommit(projectRoot, `${hooksRel}/precommit-guard.cjs`);
  if (pc === "wired") added.push("pre-commit (precommit-guard wired)");
  else if (pc === "other") kept.push("pre-commit (the repo's own hook — add `node <hooks>/precommit-guard.cjs` to it by hand)");
  else if (pc === "dead") kept.push(`pre-commit (the repo's own hook calls a precommit-guard.cjs that is gone — every commit fails; point it at ${hooksRel}/precommit-guard.cjs by hand)`);
  return { hooksDir, added, kept, protectedWrite: policy.protected_write as string[] };
}

/** The repo's git hooks folder (`core.hooksPath` honoured, a `.git` FILE of a worktree followed), or null outside git.
 *  Read from disk — no `git` child process: the daemon calls this for every registered repo. */
export function gitHooksDir(projectRoot: string): string | null {
  let gitDir = join(projectRoot, ".git");
  if (!existsSync(gitDir)) return null;
  try {
    const st = readFileSync(gitDir, "utf8");
    const m = /^gitdir:\s*(.+)$/m.exec(st);
    if (m) gitDir = resolve(projectRoot, m[1].trim());
  } catch {
    /* a directory — the normal case */
  }
  try {
    const cfg = readFileSync(join(gitDir, "config"), "utf8");
    const hp = /^\s*hooksPath\s*=\s*(.+?)\s*$/im.exec(cfg);
    if (hp) return resolve(projectRoot, hp[1].replace(/^"|"$/g, ""));
  } catch {
    /* no config — default hooks dir */
  }
  return join(gitDir, "hooks");
}

/** The repo-relative precommit-guard.cjs a pre-commit script runs (`node docs/hooks/precommit-guard.cjs` ·
 *  `exec node "$(git rev-parse --show-toplevel)/docs/…/precommit-guard.cjs"`), or "" when it names none. */
export function precommitTarget(script: string): string {
  const m = /(?:show-toplevel\)\/)?((?:\.\/)?[\w./\\-]*precommit-guard\.cjs)/.exec(script);
  return m ? m[1].replace(/\\/g, "/").replace(/^\.\//, "") : "";
}

/** Is the commit-boundary guard actually run by git? "guard" = a pre-commit that calls precommit-guard.cjs · "dead" = it
 *  calls one that is not there (the latch moved): node fails and EVERY commit is refused (nine repos, 2026-10-18) · "other"
 *  = a pre-commit of the repo's own that does not call it · "none" = no pre-commit · "no-git" = not a git repo. */
export function precommitState(projectRoot: string): "guard" | "dead" | "other" | "none" | "no-git" {
  const dir = gitHooksDir(projectRoot);
  if (!dir) return "no-git";
  const p = join(dir, "pre-commit");
  if (!existsSync(p)) return "none";
  try {
    const t = readFileSync(p, "utf8");
    if (!t.includes("precommit-guard")) return "other";
    const target = precommitTarget(t);
    return target && !existsSync(resolve(projectRoot, target)) ? "dead" : "guard";
  } catch {
    return "other";
  }
}

/** A pre-commit the tool wrote, in any of its past forms: every command line only runs a precommit-guard.cjs (with or
 *  without `exec`, quotes, the rev-parse anchor, `|| exit 1`); comments and the shebang aside. */
function toolPrecommit(script: string): boolean {
  const cmds = script.replace(/\r\n/g, "\n").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  return cmds.length > 0 && cmds.every((l) =>
    /^(?:exec\s+)?node\s+"?(?:\$\(git rev-parse --show-toplevel\)\/)?[\w./\\-]*precommit-guard\.cjs"?(?:\s*\|\|\s*exit\s+1)?$/.test(l));
}

/**
 * WIRE the commit blocker into git: create a `pre-commit` calling `precommit-guard.cjs` when the repo has NO pre-commit yet.
 * Measured 2026-10-07: 6/18 repos generated `precommit-guard.cjs` that git never calls — secrets in staging slip past exactly the blocker
 * "covering people too". Same reasoning as `wireGuard`: a blocker generated but not wired is a rule in words. The REPO'S OWN pre-commit (not calling
 * the guard) is left alone — splicing into someone else's script is guessing; return "other" so the command says so.
 */
export function wirePrecommit(projectRoot: string, guardRel: string): "wired" | "guard" | "dead" | "other" | "none" | "no-git" {
  const state = precommitState(projectRoot);
  const dir = gitHooksDir(projectRoot);
  const ours = `#!/bin/sh\nexec node "$(git rev-parse --show-toplevel)/${guardRel}"\n`;
  if ((state === "guard" || state === "dead") && dir) {
    // OUR pre-commit - any form the tool ever wrote (`node docs/hooks/precommit-guard.cjs` before the anchored one) -
    // pointing at an old guard path is rewritten: left alone it ran a file the move had taken away and refused every
    // commit (2026-10-18). A repo's own script that calls the guard among other things is left alone.
    const p = join(dir, "pre-commit");
    const cur = readFileSync(p, "utf8");
    if (toolPrecommit(cur) && cur.replace(/\r\n/g, "\n") !== ours) {
      writeFileSync(p, ours, { mode: 0o755 });
      return "wired";
    }
  }
  if (state !== "none") return state;
  if (!dir) return "no-git";
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "pre-commit"), ours, { mode: 0o755 });
  return "wired";
}

/**
 * The command that runs the guard, anchored at the project root rather than the session's working folder. Measured
 * 2026-10-16: with `node docs/hooks/guard.cjs`, a session whose working folder had moved into a subfolder ran node on a
 * path that did not exist there — exit 1, which the host treats as a non-blocking error, so the write went through
 * unguarded. Node reads CLAUDE_PROJECT_DIR itself, so the command is the same in Git Bash, PowerShell and cmd; without
 * the variable (another host) it falls back to the working folder as before.
 */
export function guardCommand(guardRel: string): string {
  return `node -e "require((process.env.CLAUDE_PROJECT_DIR||'.')+'/${guardRel}')"`;
}

/**
 * Wires the guard into the repo's runtime: `.claude/settings.json` › PreToolUse, matcher `GUARD_MATCHER` → `guardCommand`.
 *
 * 🔄 Supersede the old line "the tool does not wire it for you — the user reviews and adds it" (user 2026-10-07: *"it has to
 * follow the whole standard, this is a rule that… does zemory's checker keep it in sync or not"*). Measured that day: 6 of 17 repos had a
 * generated guard that NOTHING called (no settings file), and zemory itself ran it without `PowerShell`/`MultiEdit`.
 * A guard that is generated but not wired is a rule in words only. Merge, never overwrite: other hooks of the repo stay;
 * an existing guard group is WIDENED to the full matcher, never narrowed. Returns what changed, or null.
 */
export function wireGuard(projectRoot: string, guardRel: string): string | null {
  const p = join(projectRoot, ".claude", "settings.json");
  let raw = "";
  let doc: { hooks?: { PreToolUse?: { matcher?: string; hooks?: { type?: string; command?: string; args?: unknown[] }[] }[] } } & Record<string, unknown> = {};
  if (existsSync(p)) {
    raw = readFileSync(p, "utf8");
    try {
      doc = JSON.parse(raw.replace(new RegExp("^" + String.fromCharCode(0xfeff)), "")) as typeof doc;
    } catch {
      return null; // a settings file we cannot read is left alone — doctor reports it
    }
  }
  const runsGuard = (h: { command?: string; args?: unknown[] }): boolean =>
    /(^|[\\/\s"'])guard\.cjs/.test([h.command ?? "", ...(Array.isArray(h.args) ? h.args : [])].map(String).join(" "));
  const want = guardCommand(guardRel);
  // Any other guard command is repointed to `want`, like a narrow matcher widened: one pointing at another path (the guard
  // moved: file harness → folder harness, plan/28 §0d) calls a file that is no longer there, and a bare relative path
  // (`node docs/hooks/guard.cjs`, with or without `args`) dies the moment the session's working folder moves below the
  // repo root — in both cases the host lets every call through.
  const stale = (h: { command?: string; args?: unknown[] }): boolean =>
    runsGuard(h) && !(h.command === want && !(Array.isArray(h.args) && h.args.length));
  const repoint = (h: { command?: string; args?: unknown[] }): void => {
    h.command = want;
    delete h.args;
  };
  const gaps = guardMatcherGaps(raw || null);
  const anyStale = (doc.hooks?.PreToolUse ?? []).some((g) => (g.hooks ?? []).some(stale));
  if (gaps !== null && gaps.length === 0 && !anyStale) return null; // already wired in full, at the right path
  doc.hooks ??= {};
  const pre = (doc.hooks.PreToolUse ??= []);
  const group = pre.find((g) => (g.hooks ?? []).some(runsGuard));
  if (group) {
    group.matcher = GUARD_MATCHER;
    for (const h of group.hooks ?? []) if (stale(h)) repoint(h);
  } else pre.unshift({ matcher: GUARD_MATCHER, hooks: [{ type: "command", command: want }] });
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  mkdirSync(join(projectRoot, ".claude"), { recursive: true });
  writeFileSync(p, JSON.stringify(doc, null, 2).split("\n").join(eol) + eol);
  if (!group) return ".claude/settings.json (guard wired)";
  return anyStale ? ".claude/settings.json (guard path updated)" : ".claude/settings.json (guard matcher widened)";
}
