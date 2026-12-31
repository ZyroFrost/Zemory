// Taxonomy graph taken FROM the harness's OWN STANDARD — 0 LLM, 0 front-matter.
//
// Background (user settled 2026-07-26): the sample "Knowledge Graph Viewer" has rich nodes
// (user_story · requirement · …) because each doc carries a front-matter block. zemory does NOT
// need that route: the standard already declares the roles itself —
//   · `SLOT_ROLES` (68 slots)               → the role of each folder
//   · `01_CONSTITUTION ## Điều khoản`      → articles 1..N, already numbered
//   · `04_SKILLS`                          → declares itself "each `## <name>` is ONE skill"
//   · `docs/plan/NN_name.md`                → numbered specs
//   · `03_STRUCTURE §4` routing table       → concern → slot
// All parsed DETERMINISTICALLY ⇒ every edge here is of the DECLARED tier (constitution article 13), rebuildable,
// thrown away and rebuilt it always comes out identical (constitution article 3).
//
// Boundary: what the standard does NOT say is the BUSINESS STATE of the content (status:draft,
// priority:P0, persona…). The standard says "this file belongs to the pages slot", not "this story is
// a draft". Only that layer would need front-matter — deliberately NOT done yet, and if done it must be OPT-IN
// (forcing it on every project = fixing the CONTENT of docs = against constitution article 3).

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { harnessPathsAt, readMarker } from "../../core/config.js";
import { constitutionArticles } from "../../docs/validate.js";
import { isFolderHarness, isRetired, leafOf, listParts, listStructures, mainOf, mainPath, structureSlots, withStoreReadCache, type Part } from "../../docs/store.js";
import { implementsOf, linksOf } from "../../docs/law-links.js";
import { hooksOf } from "../../docs/rule-core.js"; import { storeStateReader } from "../../docs/law-sync.js"; import { harnessHome } from "../../core/harness-home.js";
import { LEDGER, SHELF } from "../../docs/harness-names.js";
import { findRegionRepo as findRegionRepoOnDisk, regionBase, regionRepos, repoRole } from "../../docs/region-links.js";
import { slotDictFor } from "./graph.js";

/** The §3 slot dictionary — the single yardstick to tell a SLOT from a LAYER.
 *  Computed PER REPO (`slotDictFor`), not a hard-coded table: a non-app repo declares its own slots in its own §3,
 *  and constitution article 13 demands the graph says the same thing as the folder tree (see `plan/13 §4b`). */

// `slot` = a standard slot WITH real files in the repo · `slot_unused` = declared by the standard but not yet used by this
// project. Two kinds because the standard says plainly "INDEX = A DICTIONARY OF NAMES, NOT a checklist to
// create — a typical app has only 4–10 slots present": lumping them together would look like the repo is missing 48 folders.
// Folder harness (plan/28 · plan/29): `rule` · `cons` · `structure` are parts, `set` is the kit the marker names, `gate` is an
// enforcement mechanism shared by many parts (guard · read-first · prompt · conform · test:…), `hook` is one hook file.
export type StdNodeType =
  | "harness_doc" | "plan_spec" | "hp_dieu" | "skill" | "slot" | "slot_unused" | "layer" | "concern"
  | "rule" | "cons" | "structure" | "set" | "gate" | "hook";

export interface StdNode {
  id: string;
  label: string;
  type: StdNodeType;
  dir: string; // a virtual folder, so the "by folder" layout can group nodes
  src?: string; // where the node is declared, for a person to trace it back to its source
  /** a part assembled from HS: its copy against the store, read by law-sync's own measure (plan/13 §0c) */
  state?: "current" | "behind" | "edited";
}

export interface StdEdge {
  from: string;
  to: string;
  /** contains · routing = concern → slot (03 §4 table) · references = a doc names an article.
   *  Folder harness: assembled = set → part with a `from:` line · gate = part → hook/gate, hook → guard · implements =
   *  skill → law · declares / related = a law's `## Links` · checked = a part's `checked:` header. */
  kind: "contains" | "routing" | "references" | "assembled" | "gate" | "implements" | "declares" | "related" | "checked";
}

export interface StandardGraph {
  nodes: StdNode[];
  edges: StdEdge[];
  stats: {
    hpDieu: number; skills: number; plans: number; slots: number; slotsUnused: number; concerns: number;
    rules: number; cons: number; gates: number; hooks: number;
  };
}

const AGENT_DOCS = [
  "01_CONSTITUTION.md",
  "02_RULES.md",
  "03_STRUCTURE.md",
  "04_SKILLS.md",
  "05_TODO.md",
  "06_CHANGES.md",
];

function read(root: string, rel: string): string | null {
  try {
    return readFileSync(join(root, rel), "utf8");
  } catch {
    return null; // fail-open (constitution article 9): a missing file drops that part, the graph still builds
  }
}

function listPlans(planDir: string): string[] {
  try {
    return readdirSync(planDir)
      .filter((f) => /^\d{2}_.+\.md$/.test(f))
      .sort();
  } catch {
    return [];
  }
}

/** Cuts long titles for node labels (the graph cannot show a 200-character label). */
function short(s: string, n = 52): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}

/**
 * Takes the body of ONE `## …` section (from the heading to the next `##` heading).
 * A trap we fell into: `txt.slice(at).split(/^##\s+/m)[0]` returns an EMPTY STRING, because the string starts
 * right with the separator itself ⇒ element [0] is always empty (hp_dieu + concern came out 0).
 */
function sectionBody(txt: string, headingRe: RegExp): string | null {
  const at = txt.search(headingRe);
  if (at < 0) return null;
  const rest = txt.slice(at);
  const next = rest.slice(1).search(/^##\s+/m);
  return next >= 0 ? rest.slice(0, next + 1) : rest;
}

/** A stable, readable id from a Vietnamese title. */
function slug(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
}

/**
 * Builds the "standard" node/edge layer for a project.
 * @param files the code-graph's file nodes (to link slot → file with a `contains` edge)
 */
export function buildStandardGraph(root: string, files: { id: string; slot?: string }[]): StandardGraph {
  const nodes: StdNode[] = [];
  const edges: StdEdge[] = [];
  const has = new Set<string>();
  const slotDict = slotDictFor(root); // standard table ∪ slots the repo declares itself in §3 (plan/13 §4b)
  const present = new Set(files.map((f) => f.slot).filter((s): s is string => !!s));
  const slotType = (s: string): StdNodeType => (present.has(s) ? "slot" : "slot_unused");
  const add = (n: StdNode): void => {
    if (has.has(n.id)) return;
    has.add(n.id);
    nodes.push(n);
  };

  // ADAPT v2 · N2 — the harness's home taken from the MARKER, resolved ONCE here.
  //
  // Before that, `docs/agent` · `docs/plan` were literals in 19 places in this very file, so for a
  // repo that put its harness elsewhere the whole standard layer vanished WITHOUT a sound: measured on the reference
  // repo (harness in `harness/agent`, a constitution with real content) — `conform` printed
  // "điều 0" (article 0), dragging along the `references` edges and the check "which article nobody cites" into being
  // meaningless. The gate stayed GREEN, so nobody knew what they were losing; that is the expensive kind of failure.
  const hp = harnessPathsAt(root);
  const rel = (abs: string): string => relative(root, abs).replace(/\\/g, "/");
  const AGENT = rel(hp.agent);
  const PLAN = rel(hp.plan);
  const SKILLS = rel(hp.skills);

  // A folder harness has none of the single files below: its parts are read by addFolderParts.
  const folder = isFolderHarness(hp.agent);
  if (folder) addFolderParts(root, hp.agent, rel, add, edges, slotType);

  // harness docs (01..06 + AGENTS.md): the entry to everything below
  for (const f of folder ? [] : AGENT_DOCS) {
    if (read(root, join(AGENT,f)) === null) continue;
    add({ id: `doc:agent/${f}`, label: f.replace(/\.md$/, ""), type: "harness_doc", dir: AGENT, src: `${AGENT}/${f}` });
  }
  if (read(root, "AGENTS.md") !== null) add({ id: "doc:AGENTS.md", label: "AGENTS.md", type: "harness_doc", dir: ".", src: "AGENTS.md" });

  // ── hp_dieu: ONLY the numbered list sitting AFTER "## Điều khoản".
  //    Trap: `## Mục đích` above also has a list "1. … 2. …" — scanning the whole file would spawn fake articles.
  const consti = folder ? null : read(root, join(AGENT,"01_CONSTITUTION.md"));
  if (consti) {
    const body = sectionBody(consti, /^##\s*Điều khoản/m);
    if (body) {
      // Same parser as validate / the no-gate block (its own `N. **…**` regex missed emoji-marked and wrapped articles).
      for (const a of constitutionArticles(body)) {
        const id = `hp:${a.n}`;
        add({ id, label: `Điều ${a.n} — ${short(a.title, 44)}`, type: "hp_dieu", dir: AGENT, src: `${AGENT}/01_CONSTITUTION.md` });
        edges.push({ from: "doc:agent/01_CONSTITUTION.md", to: id, kind: "contains" });
      }
    }
  }

  // ── skill: TWO shapes, because Phase 3 (2026-07-31) moved the playbooks into separate files.
  //    · NEW  — a file harness keeps each skill as `.claude/skills/<name>/SKILL.md` (a folder harness counts its sources in `03_SKILLS`). Count the REAL FOLDERS, do not
  //      count the headings of `04_SKILLS`: that file is now a registry, its headings are
  //      "Luật dùng skill"/"Danh mục"/"Thêm một skill" — counting headings gives 4 "skills" that do not
  //      exist, i.e. the number in `conform` says something wrong about the very thing it is scoring.
  //    · OLD   — inline playbook: uses the self-declaring line ("Skill inline hiện có: `a` · `b`")
  //      so there is no guessing which heading is a skill and which is a rule.
  const skillsDir = hp.skills;
  const skillDirs = !folder && existsSync(skillsDir)
    ? readdirSync(skillsDir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && existsSync(join(skillsDir, e.name, "SKILL.md")))
        .map((e) => e.name)
        .sort()
    : [];
  const skills = folder ? null : read(root, join(AGENT,"04_SKILLS.md"));
  if (skillDirs.length) {
    for (const name of skillDirs) {
      const id = `skill:${slug(name)}`;
      add({ id, label: name, type: "skill", dir: SKILLS, src: `${SKILLS}/${name}/SKILL.md` });
      if (skills) edges.push({ from: "doc:agent/04_SKILLS.md", to: id, kind: "contains" });
    }
  } else if (skills) {
    const roster = skills.match(/\*\*Skill inline hiện có:\*\*(.+)/);
    const declared = roster ? [...roster[1].matchAll(/`([^`]+)`/g)].map((x) => x[1].trim()) : [];
    for (const m of skills.matchAll(/^##\s+(.+?)\s*$/gm)) {
      const title = m[1].trim();
      // Matches the roster if there is one; with no roster, drops the "LUẬT chung" entry (not a skill).
      const isSkill = declared.length ? declared.some((d) => title.toLowerCase().startsWith(d.toLowerCase())) : !/LUẬT chung/i.test(title);
      if (!isSkill) continue;
      const id = `skill:${slug(title.split("(")[0])}`;
      add({ id, label: short(title, 40), type: "skill", dir: AGENT, src: `${AGENT}/04_SKILLS.md` });
      edges.push({ from: "doc:agent/04_SKILLS.md", to: id, kind: "contains" });
    }
  }

  // ── plan_spec: docs/plan/NN_name.md (label taken from the H1 if present)
  for (const f of listPlans(hp.plan)) {
    const txt = read(root, join(PLAN, f)) ?? "";
    const h1 = txt.match(/^#\s+(.+)$/m);
    add({ id: `plan:${f}`, label: short(h1 ? h1[1] : f.replace(/\.md$/, ""), 46), type: "plan_spec", dir: PLAN, src: `${PLAN}/${f}` });
  }

  // ── references: a doc/plan mentioning "điều N" → edge to hp_dieu (declared, pure parse)
  const refSources: { id: string; rel: string }[] = [
    ...AGENT_DOCS.map((f) => ({ id: `doc:agent/${f}`, rel: join(AGENT, f) })),
    ...listPlans(hp.plan).map((f) => ({ id: `plan:${f}`, rel: join(PLAN, f) })),
  ];
  for (const s of refSources) {
    if (!has.has(s.id)) continue;
    const txt = read(root, s.rel);
    if (!txt) continue;
    const seen = new Set<string>();
    for (const m of txt.matchAll(/điều\s+(\d{1,2})\b/gi)) {
      const to = `hp:${m[1]}`;
      if (!has.has(to) || seen.has(to)) continue;
      seen.add(to);
      if (s.id !== "doc:agent/01_CONSTITUTION.md") edges.push({ from: s.id, to, kind: "references" });
    }
  }

  // ── slot + routing: the "## 4. Routing" table in 03_STRUCTURE.
  //    Each row `| concern | …`backend/src/api/`… |` ⇒ a concern node + a routing edge → slot.
  const struct = read(root, join(AGENT,"03_STRUCTURE.md"));
  // §4 routes to TWO things of different rank, kept apart:
  //   · SLOT (§3) - a role INSIDE a layer: `backend/src/api/` → `api`. In the dictionary.
  //   · LAYER / declared folder (§2, §3 bands ①②③) - `attic/` `data/` `external/` `frontend/`,
  //     or a child folder of a layer such as `data/logs/` `data/state/`. NOT in the dictionary.
  // The earlier build took the last path segment blindly and called EVERYTHING a "slot" ⇒ 13
  // `slot:*` nodes of the wrong rank (`attic` `data` `dist` `external` `frontend` `logs` `secrets`…).
  // It showed when a conform check "routing to a slot outside the dictionary" was tried: it
  // flagged exactly those 13, so the fault was this classification, not the repo. Mixing layers
  // with slots breaks the taxonomy and inflates `slot_unused` with things that never were slots.
  const routeTarget = (path: string): { id: string; label: string; slot: string | null } | null => {
    const parts = path.split("/").filter(Boolean);
    // A target may name ONE FILE (`config/servers.yaml`, `backend/src/store/queries.*`).
    // Its real place is the folder HOLDING it - drop the last segment when it is a file name,
    // or a node "config/servers.yaml/" appears (a file with a / becomes a ghost folder).
    if (parts.length > 1 && /\.[a-z0-9*]+$/i.test(parts[parts.length - 1])) parts.pop();
    const last = parts[parts.length - 1];
    if (!last) return null;
    // DIGITS ALLOWED: `i18n` is a real slot of the dictionary and `[a-z_]+` left it out ⇒ a real
    // slot was filed as a layer (caught on the first measure after the fix).
    if (/^[a-z0-9_]+$/.test(last) && slotDict.has(last)) return { id: `slot:${last}`, label: last + "/", slot: last };
    // Not a slot ⇒ a layer / declared folder. The WHOLE path stays the id so nothing is lost
    // (`data/logs/` differs from `data/state/`); placeholder parts `<...>` are dropped.
    const clean = parts.filter((p) => !p.includes("<")).join("/");
    if (!clean || !/^[a-z0-9_/.-]+$/i.test(clean)) return null;
    return { id: `layer:${clean}`, label: clean + "/", slot: null };
  };
  if (struct) {
    // Follow the NAME, not the NUMBER: Routing is §4 in the APP standard but §3 in the NON-APP standard. Pinning the number makes the whole
    // concern/routing layer vanish for every non-app repo without a single error — measured 2026-09-16 on
    // `Dept_TEC`: concerns = 0 (Zemory: 67). Same class of bug as `declaredSlots` (structure-tree.ts).
    const body = sectionBody(struct, /^##\s*\d+\.\s*Routing/mu);
    if (body) {
      let i = 0;
      for (const line of body.split("\n")) {
        const m = line.match(/^\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$/);
        if (!m) continue;
        const concern = m[1].replace(/\*\*/g, "").trim();
        if (!concern || /^-+$/.test(concern) || /Có gì|cần làm/i.test(concern)) continue; // header/separator
        const targets = [...m[2].matchAll(/`([^`]+)`/g)].map((x) => x[1]).filter((x) => x.includes("/"));
        const seenT = new Set<string>();
        const dests = targets
          .map(routeTarget)
          .filter((x): x is { id: string; label: string; slot: string | null } => !!x)
          .filter((x) => (seenT.has(x.id) ? false : (seenT.add(x.id), true)));
        if (!dests.length) continue;
        const cid = `concern:${i++}`;
        add({ id: cid, label: short(concern, 46), type: "concern", dir: AGENT, src: `${AGENT}/03_STRUCTURE.md §4` });
        for (const d of dests) {
          add({
            id: d.id,
            label: d.label,
            type: d.slot ? slotType(d.slot) : "layer",
            dir: d.slot ? "slot" : "layer",
            src: `${AGENT}/03_STRUCTURE.md §4`,
          });
          edges.push({ from: cid, to: d.id, kind: "routing" });
        }
      }
    }
  }

  // ── contains: slot → the real files currently sitting in that slot (links the standard layer into the code-graph)
  for (const f of files) {
    if (!f.slot) continue;
    const sid = `slot:${f.slot}`;
    if (!has.has(sid)) add({ id: sid, label: f.slot + "/", type: "slot", dir: "slot", src: `${AGENT}/03_STRUCTURE.md §3` });
    edges.push({ from: sid, to: f.id, kind: "contains" });
  }

  const count = (t: StdNodeType): number => nodes.filter((n) => n.type === t).length;
  return {
    nodes,
    edges,
    stats: {
      hpDieu: count("hp_dieu"),
      skills: count("skill"),
      plans: count("plan_spec"),
      slots: count("slot"),
      slotsUnused: count("slot_unused"),
      concerns: count("concern"),
      rules: count("rule"),
      cons: count("cons"),
      gates: count("gate"),
      hooks: count("hook"),
    },
  };
}

export interface WorkspaceGraph {
  /** The folder the workspace is read from (regionBase); empty when the repo belongs to no workspace. */
  base: string;
  nodes: Array<{ id: string; label: string; type: string; dir: string; root: string }>;
  edges: Array<{ from: string; to: string; kind: "owner" | "uses"; label?: string }>;
}

/**
 * Level 1 of the four-level graph (plan/13 §0c): the repos of the workspace `root` sits in, each typed by the role of its
 * template, tied by what the markers declare — `owner` (the manager → the repo it manages) and `uses.<kind>` (the repo → the
 * provider). Read with the same functions conform's region check uses; a name that resolves to no repo draws no edge.
 */
export function buildWorkspaceGraph(root: string): WorkspaceGraph {
  // one read of HS for the whole graph (sets, structures): each repo's role used to read it again
  return withStoreReadCache(() => buildWorkspaceGraphOnce(root));
}

function buildWorkspaceGraphOnce(root: string): WorkspaceGraph {
  const repos = regionRepos(root);
  if (repos.length < 2) return { base: "", nodes: [], edges: [] };
  const base = regionBase(root);
  const id = (abs: string): string => `repo:${basename(abs)}`;
  const nodes = repos.map((abs) => ({
    id: id(abs),
    label: basename(abs),
    type: repoRole(abs)?.name ?? "no-set",
    dir: relative(base, dirname(abs)).replace(/\\/g, "/") || ".",
    root: abs,
  }));
  // sibling folders with no set are not a workspace (a personal folder of loose repos)
  if (!nodes.some((n) => n.type !== "no-set")) return { base: "", nodes: [], edges: [] };
  const edges: WorkspaceGraph["edges"] = [];
  // a named repo is looked up among the region's repos already found; only a name not among them walks the tree again
  // (a walk per owner/uses link through a Docker drive mount made one graph take 588 s, measured 2026-10-23)
  const byName = new Map(repos.map((abs) => [basename(abs), abs]));
  const findRegionRepo = (name: string, from: string): string | null => byName.get(name) ?? findRegionRepoOnDisk(name, from);
  for (const abs of repos) {
    const m = readMarker(abs)?.data ?? {};
    if (typeof m.owner === "string" && m.owner) {
      const at = findRegionRepo(m.owner, abs);
      if (at) edges.push({ from: id(at), to: id(abs), kind: "owner" });
    }
    const uses = (m.uses && typeof m.uses === "object" ? m.uses : {}) as Record<string, unknown>;
    for (const [kind, target] of Object.entries(uses)) {
      const at = typeof target === "string" && target ? findRegionRepo(target, abs) : null;
      if (at) edges.push({ from: id(abs), to: id(at), kind: "uses", label: kind });
    }
  }
  return { base, nodes, edges };
}

type GateJson = { hook?: string | string[]; gate?: unknown; prompt?: unknown; read?: unknown; conform?: unknown };

function gateJson(dir: string): GateJson | null {
  try {
    return JSON.parse(readFileSync(join(dir, "gate.json"), "utf8")) as GateJson;
  } catch {
    return null; // absent or unreadable: conform reports an unreadable one, the graph just has no gate edge
  }
}

/**
 * The parts of a folder harness as nodes, and the declared ties between them: the set that assembled each part (`from:`),
 * structure → slot, part → gate/hook (`gate.json`), skill → law (`## Implements` and a law's `Implements:` line, one edge),
 * a law's `Repo declares` / `Related` links, and a part's `checked:` list. Every tie is parsed from the files, never guessed.
 * Slot nodes keep the `slot:<name>` id the file layer uses, so `slot → file` edges are added by the caller's loop.
 */
function addFolderParts(
  root: string,
  agentDir: string,
  rel: (abs: string) => string,
  add: (n: StdNode) => void,
  edges: StdEdge[],
  slotType: (s: string) => StdNodeType,
): void {
  const seenEdge = new Set<string>();
  const edge = (from: string, to: string, kind: StdEdge["kind"]): void => {
    const k = `${from}\0${to}\0${kind}`;
    if (from === to || seenEdge.has(k)) return;
    seenEdge.add(k);
    edges.push({ from, to, kind });
  };

  const kit = readMarker(root)?.data.kit;
  const setId = typeof kit === "string" && kit ? `set:${kit}` : null;
  if (setId) add({ id: setId, label: String(kit), type: "set", dir: ".", src: "docs/.harness.json" });

  const byLeaf = new Map<string, string>(), stateOf = storeStateReader(undefined, harnessHome(root));
  const placed: Array<{ p: Part; id: string }> = [];
  const put = (p: Part, id: string, label: string, type: StdNodeType): void => {
    add({ id, label, type, dir: rel(dirname(p.dir)), src: rel(mainPath(p.dir, mainOf(p))), state: stateOf(p) });
    byLeaf.set(leafOf(p.folder), id);
    placed.push({ p, id });
    if (setId && p.from) edge(setId, id, "assembled");
  };

  for (const p of listParts(agentDir, SHELF.rules)) if (!isRetired(p)) put(p, `rule:${p.key}`, leafOf(p.folder), "rule");
  for (const p of listParts(agentDir, SHELF.constitution)) if (!isRetired(p)) put(p, `cons:${p.key}`, leafOf(p.folder), "cons");
  // a frame (Skill_Frame_Own) is the shape a repo's own skill is written in, not a skill: the host builds nothing from it
  for (const p of listParts(agentDir, SHELF.skills)) {
    if (String(p.meta.frame ?? "") !== "true") put(p, `skill:${leafOf(p.folder)}`, leafOf(p.folder), "skill");
  }
  const slots = listParts(agentDir, SHELF.structure).filter((p) => p.meta.kind !== "guide");
  for (const p of slots) put(p, `slot:${p.name}`, String(p.meta.path || `${p.name}/`), slotType(p.name));
  for (const s of listStructures(agentDir)) {
    const id = `structure:${leafOf(s.folder)}`;
    put(s, id, leafOf(s.folder), "structure");
    for (const slot of structureSlots(s, slots).slots) edge(id, `slot:${slot.name}`, "contains");
  }

  for (const { p, id } of placed) {
    const g = gateJson(p.dir);
    if (g) {
      const mech = (mark: string): void => {
        add({ id: `gate:${mark}`, label: mark, type: "gate", dir: "gate", src: "gate.json" });
        edge(id, `gate:${mark}`, "gate");
      };
      for (const h of hooksOf(g)) {
        const file = rel(join(p.dir, h));
        add({ id: `hook:${file}`, label: basename(h), type: "hook", dir: rel(p.dir), src: file });
        edge(id, `hook:${file}`, "gate");
        // a part's hook file is called by the guard
        add({ id: "gate:guard", label: "guard", type: "gate", dir: "gate", src: "gate.json" });
        edge(`hook:${file}`, "gate:guard", "gate");
      }
      if (typeof g.gate === "string" && g.gate) mech(g.gate);
      if (g.prompt) mech("prompt");
      if (g.read) mech("read-first");
      if (g.conform) mech("conform");
    }
    const text = read(root, relative(root, mainPath(p.dir, mainOf(p)))) ?? "";
    if (p.shelf === SHELF.skills) {
      for (const law of implementsOf(text)) {
        const to = byLeaf.get(law);
        if (to) edge(id, to, "implements");
      }
    } else {
      for (const l of linksOf(text)) {
        const other = byLeaf.get(l.name);
        if (!other) continue;
        // one direction for one tie: implements always runs skill → law, whichever side wrote it
        if (l.kind === "implements") edge(other, id, "implements");
        else edge(id, other, l.kind);
      }
    }
    const checked = p.meta.checked;
    for (const name of Array.isArray(checked) ? checked : typeof checked === "string" && checked ? [checked] : []) {
      const to = byLeaf.get(name);
      if (to) edge(id, to, "checked");
    }
  }

  for (const f of [LEDGER.todo, LEDGER.changes]) {
    const abs = join(agentDir, f);
    if (existsSync(abs)) add({ id: `doc:${rel(abs)}`, label: f.replace(/\.md$/, ""), type: "harness_doc", dir: rel(agentDir), src: rel(abs) });
  }
}
