// Folder-tree view of a project annotated with the standard slot dictionary
// (docs/agent/03_STRUCTURE §3/§4). Powers the UI VSCode-like tree in the
// project Graph sub-tab: shows the REAL folders that exist, labels each with its
// standard role, and flags any that are not part of the standard — so the tree
// doubles as a folder-structure conformance check.
//
// Deterministic, 0 LLM (constitution article 6). It only READS the tree; it never moves files
// (reconcile is agent-driven — 03_STRUCTURE §8).

import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { archiveDirOf, harnessPathsAt, readMarker } from "../core/config.js";
import { isSourceLeaf, isSqlFile, SQL_ONLY_DIRS } from "../memory/graph/graph.js";
import { isFolderHarness, listParts, shelfDir } from "./store.js";
import { SHELF } from "./harness-names.js";
import { isDistVariant, listDir } from "../util/list-dir.js";

/**
 * The standard slot dictionary — one line per concern, mirroring 03_STRUCTURE
 * §3/§4. Keyed by the single canonical folder name (the standard is "1 name per
 * concern"). Used both under backend/src (or a domain folder) and, for a few,
 * at repo root. Kept in English: these are structural/technical labels and the
 * slot names themselves are English (roles surface as tree tooltips).
 */
export const SLOT_ROLES: Record<string, string> = {
  // ── backend/src slots (§3) ──
  api: "endpoints this app exposes (REST/route + health-check)",
  graphql: "GraphQL schema + resolvers",
  realtime: "WebSocket / SSE realtime push",
  events: "inbound event/webhook consumers & listeners",
  functions: "serverless handlers (Lambda / Cloud Function)",
  commands: "CLI verbs (one file per verb)",
  middleware: "request pipeline: guard / cors / log / rate-limit",
  integrations: "clients calling EXTERNAL services (Stripe/Slack/S3…)",
  store: "data-access: driver + schema (DB); at-rest encryption",
  cache: "app cache layer (Redis/memcached + TTL/invalidate)",
  storage: "object/blob & file-upload handling",
  notifications: "email/SMS/push orchestration",
  services: "core business logic",
  ai: "AI provider interface + adapter (local/OpenAI/Anthropic)",
  agents: "agent loop: planning/reasoning/state-machine",
  tools: "tool definitions for an LLM to call (schema + binding)",
  evals: "quality measurement on a labelled corpus + gate",
  // one name, two homes (HS Backend_174_Training · Data_175_Training): the code under src/, its data and run results under data/
  training: "training the repo's own models: pipeline code (src/) · labelled data + run results (data/)",
  search: "index & retrieval (FTS/vector/Elastic)",
  pipelines: "multi-step ETL / ingest / batch",
  jobs: "background jobs / cron / queue",
  validators: "input validation/parsing (zod/pydantic/schema)",
  core: "composition root: DI/registry/router/runtime/lifecycle",
  auth: "authentication + authorization (login/jwt/role/policy)",
  vault: "encryption + keys: derive/encrypt/decrypt, credential vault",
  config: "config code (env→settings) + feature flags",
  logging: "logger (level/format/sink) + observability",
  audit: "security audit trail (who did what, when)",
  errors: "error types + one central handler/boundary",
  i18n: "localization: load locale + lookup + auto-translate",
  update: "self-update: check releases + download + apply",
  migrations: "DB migrations — one file per schema step",
  platform: "OS integration: system-tray · autostart · native window (icons → resources/packaging)",
  shared: "code + types shared BE↔FE (zod/consts/pure logic)",
  contracts: "API spec files (OpenAPI/proto/GraphQL-SDL)",
  plugins: "third-party extension points",
  modules: "domain/feature packages (domain-first unit)",
  util: "pure helpers only (format/date/string)",
  // ── backend siblings ──
  src: "where the code lives (Node); slots sit under here",
  test: "automated tests — only for logic that fails silently",
  scripts: "dev/build/ops/deploy scripts",
  infra: "IaC: k8s/helm/terraform/ansible",
  resources: "packaged tracked resources: prompts/sql/seed/locales",
  // ── harness docs structure ──
  agent: "harness docs: 01_LAW → 05_CHANGES",
  plan: "numbered specs (NN_name.md; 00 = overview)",
  // ── domain folders (domain-first, §2) — zemory's own ──
  memory: "domain: global memory (store/ingest/search/digest/ai)",
  docs: "harness docs (agent/ + plan/) OR domain — by context",
  adapters: "per-host ingest adapters (Claude/Codex/…)",
  // Slot NESTED inside a domain (not a 5th capability — constitution article 13). Name declared officially
  // 2026-07-26 after `zemory conform` caught the same spontaneous name in 2 independent repos
  // (zemory `memory/graph/`, DuAnB `integrations/graph/`) ⇒ a real concern, not chance.
  graph: "the derived graph engine: import/symbol/docs/touches (nested in a domain)",
  // Same rank as `graph`/`adapters`: a slot NESTED inside a domain. Name declared 2026-09-13 while building
  // the machine-to-machine channel layer (plan/24) and `conform` caught `memory/channel` as a spontaneous name —
  // exactly how `graph/` was declared on 2026-07-26. SEPARATED on purpose: the package format module
  // (`share.ts`) owns the FORMAT + encryption, `channel/` owns only the ROUTE.
  channel: "the peer-to-peer channel: identity · handshake · discovery · carrying blocks (nested in a domain)",
  packaging: "packaging resources: exe/tray icons (.spec reads)",
  skills: "vendored skills: one folder per upstream repo, kept verbatim (03 §3)",
  prompts: "LLM prompt templates (tracked resource)",
  // ── frontend slots (§3) ──
  assets: "UI media: logo · icon · background · banner · font",
  components: "reusable UI components (incl. 3-size Dialog)",
  styles: "design tokens + shared CSS/theme",
  pages: "screens / routes",
  layouts: "page-frame layouts",
  state: "client state (Redux/Zustand)",
  hooks: "React hooks",
  // Renamed from `api` on 2026-08-15. The standard splits every slot along an INBOUND /
  // OUTBOUND axis — `api` is the INBOUND edge (endpoints this app exposes), `integrations`
  // is the OUTBOUND edge (calls to external services). A frontend folder that CALLS the
  // backend is outbound, so naming it `api` gave one word two opposite meanings — the exact
  // thing the standard's own "one name per concern" rule forbids. `client` says the role
  // without colliding: `services` was unavailable (backend business logic already owns it).
  client: "client calling OUR OWN backend (FE → BE)",
  locales: "UI translations (i18n)",
  public: "static files served as-is (favicon/robots/manifest)",
  types: "types (client-only, or shared under backend/src/shared)",
  mobile: "native phone shell (Android/iOS) showing the app's own pages", features: "one folder per feature of a large interface", phone: "entry of the bundled phone interface",
  // ── non-app deliverables (§7) ──
  sources: "source definitions: Power Query / connection spec / SQL",
  measures: "named DAX/metric library",
  queries: "named SQL/DAX/M — not inlined",
  notebooks: "exploratory analysis (.ipynb)",
  fixtures: "small sample data (tracked) to open a deliverable",
  reports: "BI report files (.pbix/.pbip/.twb)",
  models: "semantic/transform layer (dbt · tabular · DAX)",
  content: "docs-only: .md/.mdx that IS the product",
  design: "design source (.fig/.sketch/.psd)",
};

/** NON-APP §7: top-level dirs whose CHILDREN are free-form BY THE STANDARD ITSELF —
 *  `tasks/<case>/` · `pipelines/<domain>/` · `data/<case>/` (all three declared in
 *  docs_template/03_nonapp/agent/03_STRUCTURE.md: numbered `NN_` AND plain legacy names
 *  coexist). `conform` must NOT flag their children as off-standard on a non-app repo —
 *  measured 2026-08-20 (report from a PBI repo, reproduced on a fixture): the checker
 *  only exempted the `NN_` prefix, so `pipelines/excel_loader/` was a blocking false
 *  positive. Scoped to non-app on purpose: the APP standard says the opposite ("inside
 *  a domain use ONLY dictionary slots"), so a blanket subdir exemption would open a hole
 *  there. */
export const NONAPP_FREEFORM_PARENTS = ["tasks", "pipelines", "data"];

/** Slots whose standard layout is one sub-folder per item, on every kind of repo: `training/<model>/` (Backend_174_Training,
 *  "one model = one sub-folder"). A file in `backend/src/training/prompt-gates/` belongs to `training`; read by name alone it
 *  was off-standard (conform on Zemory, 2026-11-23). */
export const ITEM_FOLDER_SLOTS = ["training"];

/** Top-level roles that differ from the src-slot meaning of the same name. */
const ROOT_ROLES: Record<string, string> = {
  backend: "server-side: your code + entry (100% yours)",
  frontend: "UI (pages/components/styles/assets)",
  docs: "zemory harness: agent/ (01→06) + plan/ + .harness.json",
  docs_visual: "human-only visual diagrams (agent does NOT read)",
  docs_public: "media published with the README (tracked; scrub before adding)",
  docs_template: "the blank standard shipped to other projects",
  external: "external repos cloned for reference (their code)",
  attic: "backup: removed code / pre-deploy snapshots",
  share: "encrypted cross-machine sync bundle (git-LFS)",
  config: "operator-editable config (YAML/TOML profiles)",
  contracts: "root API spec (multi-client/SDK)",
  bin: "CLI entry (npm: bin/<name> → dist/cli.js)",
};

/**
 * Every NAME the standard declares, for "is this string a slot name or a pointer?" (paths check,
 * plan/21 §4.3 `slot-name`). Union of: the shared slot dictionary, the root roles, and every
 * `name/` token on a §3 TREE line of this repo's own 03_STRUCTURE (including multi-slot lines like
 * `state/ cache/ settings/`, which `declaredSlots` deliberately takes only the first of — that one
 * feeds conform, where the tight parse is the point). Description text after the `[opt]`/★ column
 * is NOT read: "state/cache/user-setting" is prose, not names. Fail-open to the static sets.
 */
/** The file holding a repo's own structure text: `03_STRUCTURE.md` (file harness) or `03_STRUCTURE/INDEX.md` (folder
 *  harness, plan/28 §0c — the old file becomes the repo's INDEX when it moves). */
function structureFile(root: string): string {
  const agent = harnessPathsAt(root).agent;
  return isFolderHarness(agent) ? join(shelfDir(agent, SHELF.structure), "INDEX.md") : join(agent, "03_STRUCTURE.md");
}

/** Slot names a folder harness carries as parts (guides excluded); empty for a file harness. */
function partSlotNames(root: string): string[] {
  const agent = harnessPathsAt(root).agent;
  if (!isFolderHarness(agent)) return [];
  return listParts(agent, SHELF.structure).filter((p) => p.meta.kind !== "guide").map((p) => p.name);
}

export function standardNames(root: string): Set<string> {
  const out = new Set<string>([...Object.keys(SLOT_ROLES), ...Object.keys(ROOT_ROLES), ...partSlotNames(root)]);
  try {
    const md = readFileSync(structureFile(root), "utf8");
    let inSec = false;
    for (const line of md.split(/\r?\n/)) {
      if (/^##\s*3\./.test(line)) { inSec = true; continue; }
      if (inSec && /^##\s/.test(line)) break;
      if (!inSec || !/[├└│]/.test(line)) continue;
      const head = line.replace(/^[\s│├└─]+/, "").split(/\s{2,}|\[|★/)[0] ?? "";
      for (const m of head.matchAll(/(?:^|\s)([A-Za-z][A-Za-z0-9_.-]*)\//g)) out.add(m[1]);
    }
  } catch {
    /* fail-open — static dictionary only */
  }
  return out;
}

/**
 * Slots a PROJECT declares in ITS OWN `03_STRUCTURE.md §3` — the per-repo standard
 * (constitution article 3: file wins; article 13: a concern is made real by declaring it in 03, then
 * the machine honours it). `SLOT_ROLES` is the shared BASELINE dictionary; this reads
 * the extra, project-specific slots a repo has written into its tree (e.g. a Python
 * repo's `app/`, a FastAPI `schemas/`, a project's own `workspaces/`).
 *
 * Parse is deliberately tight: only folder names that appear as an actual TREE ENTRY
 * (right after a `├──`/`└──` branch, ending in `/`) count — prose mentions and
 * `<placeholder>/` tokens do NOT. Fail-open to an empty set (article 9): a repo with no
 * §3 (or a foreign layout) simply gets no extra slots, i.e. behaves as before.
 */
export function declaredSlots(root: string): Set<string> {
  const out = new Set<string>(partSlotNames(root));
  try {
    const md = readFileSync(structureFile(root), "utf8");
    let inSec = false;
    for (const line of md.split(/\r?\n/)) {
      // MATCH THE SECTION NAME, NOT THE NUMBER. The two standards number the same section differently: the folder tree
      // is §3 in the APP standard but §2 in the NON-APP standard (it has no "two ways to arrange code" section).
      // Pinning `^## 3.` means that for every non-app repo we would misread the ROUTING section ⇒ see no tree
      // line ⇒ return an EMPTY SET, silently. Measured 2026-09-16 on `Dept_TEC`: `declaredSlots` = 0, so
      // `tasks/` — a slot its own §2 declares — was called "off-standard" by both the tree and the graph.
      if (/^##\s*\d+\.\s*Cây thư mục/u.test(line)) { inSec = true; continue; }
      if (inSec && /^##\s/.test(line)) break; // end of the tree section
      if (!inSec) continue;
      const m = line.match(/(?:├──|└──)\s+([A-Za-z][A-Za-z0-9_.-]*)\//);
      if (m) out.add(m[1]);
    }
  } catch {
    /* fail-open — no §3 ⇒ no extra slots */
  }
  return out;
}

/**
 * A directory that is NOT a baseline `SLOT_ROLES` slot but is STILL on-standard because
 * the repo declared it (§3) or it matches a standard convention the checker must know.
 * Five ways in, none of which loosen the gate for an UNdeclared, meaningless code dir:
 *   ① declared LEAF slot — last segment ∈ §3 (same last-segment model as `SLOT_ROLES`);
 *   ① declared FREEFORM parent — a top-level dir declared in §3 that is NOT a standard
 *      slot/root (e.g. `workspaces/`) owns its whole subtree (children are the repo's
 *      concern, exactly like the non-app `tasks/<case>/` convention);
 *   ② Python package ROOT — `backend/<pkg>/` with `__init__.py` is the src-equivalent
 *      the standard already allows ("Python: backend/<pkg>/"); scoped to depth-2 so a
 *      badly-named package NESTED inside still falls through to the gate;
 *   ③ API versioning — `api/vN` (a version dir directly under an `api` slot).
 */
export function extraDirOk(relDir: string, root: string, declared: Set<string>): boolean {
  const nd = relDir.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
  if (!nd) return false;
  const segs = nd.split("/");
  const last = segs[segs.length - 1];
  if (declared.has(last)) return true; // ① declared leaf slot
  const first = segs[0];
  if (declared.has(first) && !SLOT_ROLES[first] && !ROOT_ROLES[first]) return true; // ① declared freeform parent
  // ② python pkg root: a package right under a `backend` folder, at any depth - a monorepo app (`apps/<app>/backend/<pkg>`)
  // keeps the same convention as `backend/<pkg>` (20/10, AcmeHub `apps/hub/backend/hub`)
  if (segs.length >= 2 && segs[segs.length - 2] === "backend" && existsSync(join(root, ...segs, "__init__.py"))) return true;
  // ④ a domain unit: a child of the slot `modules` (Backend_044_Modules: "packages by domain/feature, the same slot
  // dictionary nested inside") - its files are the domain's own; its subfolders still take dictionary names
  if (segs.length >= 2 && segs[segs.length - 2] === "modules") return true;
  if (/^v\d+$/.test(last) && segs.length >= 2 && segs[segs.length - 2] === "api") return true; // ③ api/vN
  return false;
}

/**
 * Why `conform` does not judge a folder by the slot dictionary, or null when it does. One source for `conform` (a file in
 * an exempt folder is not off-standard) and the folder tree (an exempt folder is not labelled off-standard): until
 * 2026-12-03 the tree had none of these, so a folder harness read as off-standard folder by folder (a warehouse: 270 of its
 * 353 "off-standard" folders were its own rule and frame folders, and 62 more its archive, while conform passed them).
 */
export function exemptDirReason(root: string): (dir: string) => string | null {
  const norm = (d: string): string => d.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
  const md = (readMarker(root)?.data ?? {}) as { profile?: unknown; ignore?: unknown };
  const profile = md.profile === "non-app" ? "non-app" : "app";
  const markerIgnore = (Array.isArray(md.ignore) ? md.ignore : [])
    .filter((x): x is string => typeof x === "string" && Boolean(x.trim()))
    .map((x) => norm(x.trim()));
  // Folder harness (plan/28 §0c): a rule carries its hook.cjs in its own folder by design — code under the harness folder
  // is a gate, not off-standard source.
  const harnessAgent = harnessPathsAt(root).agent;
  const harnessRel = isFolderHarness(harnessAgent) ? norm(relative(root, harnessAgent)) : null;
  const archiveRel = norm(relative(root, archiveDirOf(harnessAgent)));
  const under = (d: string, base: string): boolean => d === base || d.startsWith(base + "/");
  return (dir: string): string | null => {
    if (!dir) return "repo root";
    const nd = norm(dir);
    if (under(nd, "docs_template")) return "template shipped to other repos";
    if (harnessRel && under(nd, harnessRel)) return "harness (rules · frames · skills)";
    // the archive keeps retired parts as they were (a rule folder with its hook.cjs): history, not a code folder of the repo
    if (harnessRel && under(nd, archiveRel)) return "harness archive";
    const seg = nd.split("/");
    const last = seg[seg.length - 1];
    if (seg.length === 1 && ["backend", "frontend", "docs"].includes(last)) return "root role";
    if (/^\d{2}_/.test(last)) return "numbered folder (NN_)";
    if (profile === "non-app" && NONAPP_FREEFORM_PARENTS.includes(seg[0])) return `free names inside ${seg[0]}/ (non-app)`;
    return markerIgnore.some((i) => under(nd, i)) ? "ignore in docs/.harness.json" : null;
  };
}

/** Directories that are output/noise — never part of the standard tree view. `models/` is not one of them since 2026-12-02:
 *  it is read for its SQL only, as the code graph reads it (`SQL_ONLY_DIRS`), and shown only when it holds SQL. */
const IGNORE = new Set([
  "node_modules", ".git", "dist", "build", "coverage", ".venv", "__pycache__",
  "data", "generated", ".turbo", ".next", ".cache", "logs",
]);
const hasLeaf = (nodes: TreeNode[]): boolean => nodes.some((n) => n.isFile || hasLeaf(n.children));

/**
 * Folders shown but not descended into: backups / vendored / template mirrors.
 * Their internals are not part of the LIVE standard structure, so recursing just
 * adds noise (attic is a graveyard; docs_template mirrors the standard anyway).
 */
const NO_RECURSE = new Set(["attic", "external", "docs_template"]);

export interface TreeNode {
  name: string;
  /** repo-relative path with forward slashes */
  path: string;
  /** the standard slot this folder maps to, if recognized */
  slot?: string;
  /** one-line role from the dictionary, if recognized */
  role?: string;
  /** true when the folder name is a known standard slot (always true for files —
   *  "known/unknown" is a FOLDER-naming conformance concept, not a file one) */
  known: boolean;
  /** true = a source FILE leaf (same extension set as the code graph), not a folder */
  isFile?: boolean;
  children: TreeNode[];
}

// Deep enough for real repos (backend/src/<domain>/<slot>/<sub> is depth 4 and
// was getting CLIPPED at the old limit of 4 — the tree read as "merged short").
const MAX_DEPTH = 6;

function roleFor(name: string, depth: number): { slot?: string; role?: string; known: boolean } {
  // Root level prefers the root-specific meaning; deeper levels use the slot dict.
  if (depth === 0 && ROOT_ROLES[name]) return { slot: name, role: ROOT_ROLES[name], known: true };
  if (SLOT_ROLES[name]) return { slot: name, role: SLOT_ROLES[name], known: true };
  if (ROOT_ROLES[name]) return { slot: name, role: ROOT_ROLES[name], known: true };
  return { known: false };
}

type Exempt = (dir: string) => string | null;

function walk(absDir: string, relDir: string, depth: number, root: string, declared: Set<string>, exempt: Exempt, sqlOnly = false): TreeNode[] {
  if (depth > MAX_DEPTH) return [];
  const entries = listDir(absDir);
  if (!entries) return [];
  const dirs: TreeNode[] = [];
  const files: TreeNode[] = [];
  for (const { name, abs, isDir } of entries) {
    if (name.startsWith(".") || IGNORE.has(name) || (isDir && isDistVariant(name))) continue;
    const rel = relDir ? relDir + "/" + name : name;
    if (isDir) {
      let meta = roleFor(name, depth);
      // Not a baseline slot, but declared in §3 (or a standard python/api convention):
      // honour it so the tree agrees with `conform` (same extraDirOk source of truth).
      if (!meta.known && extraDirOk(rel, root, declared)) {
        meta = { slot: name, role: "declared in 03_STRUCTURE §3 (or a Python package / an api version)", known: true };
      }
      // a folder conform does not judge is not off-standard here either (exemptDirReason): known, with the reason, no slot
      const why = meta.known ? null : exempt(rel);
      if (why) meta = { role: why, known: true };
      const inSql = sqlOnly || SQL_ONLY_DIRS.has(name);
      const children = NO_RECURSE.has(name) ? [] : walk(abs, rel, depth + 1, root, declared, exempt, inSql);
      // a folder read for its SQL only shows when it holds some: a folder of model weights stays out, as before
      if (inSql && !hasLeaf(children)) continue;
      dirs.push({ name, path: rel, ...meta, children });
    } else if (sqlOnly ? isSqlFile(name) : isSourceLeaf(name)) {
      // Source-file leaf — same extension set as the code graph (`isSourceLeaf`:
      // SRC_EXT + EXTRA_LANG_EXT + .sql), so every graph node has a matching row here
      // (structure ↔ graph parity). Do not inline a second set of extensions here again.
      files.push({ name, path: rel, known: true, isFile: true, children: [] });
    }
  }
  // Known slots first, then alphabetical — mirrors how the standard reads.
  dirs.sort((a, b) => (a.known === b.known ? a.name.localeCompare(b.name) : a.known ? -1 : 1));
  files.sort((a, b) => a.name.localeCompare(b.name));
  return [...dirs, ...files];
}

export interface FolderTree {
  root: string;
  /** slots present (recognized) vs unknown folder names, deduped by slot name */
  usedSlots: string[];
  unknownDirs: string[];
  tree: TreeNode[];
}

/** Build the annotated folder tree for a project root. */
export function buildFolderTree(root: string): FolderTree {
  const declared = declaredSlots(root);
  const tree = existsSync(root) ? walk(root, "", 0, root, declared, exemptDirReason(root)) : [];
  const used = new Set<string>();
  const unknown: string[] = [];
  const visit = (n: TreeNode) => {
    if (!n.isFile) {
      if (!n.known) unknown.push(n.path);
      else if (n.slot) used.add(n.slot);
    }
    n.children.forEach(visit);
  };
  tree.forEach(visit);
  return {
    root,
    usedSlots: [...used].sort(),
    unknownDirs: unknown,
    tree,
  };
}
