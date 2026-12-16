// Code graph — a DERIVED, deterministic import graph of a project's source
// (0 LLM, constitution article 6). Nodes = source files; edges = intra-project imports. Each
// node carries the standard slot its folder maps to (03_STRUCTURE) and its
// top-level symbol names, so the cockpit can draw the graph AND light up the
// matching folder in the structure tree.
//
// Declared edges only (plan 13 §4): imports parsed statically. No AST library —
// a lightweight import/symbol scan is enough for a file-level graph and keeps the
// tool dependency-free. Fail-open: unreadable files are skipped, never fatal.
// SQL files (plan/13 §10): their import layer is the objects they use that another
// file creates — table, view, procedure, function (graph-sql.ts).

import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { declaredSlots, ITEM_FOLDER_SLOTS, NONAPP_FREEFORM_PARENTS, SLOT_ROLES } from "../../docs/structure-tree.js";
import { isDistVariant, listDir } from "../../util/list-dir.js";
import { parseSql, sqlEdges, type SqlFacts } from "./graph-sql.js";

/**
 * The slot dictionary OF ONE REPO = the APP standard table (`SLOT_ROLES`) ∪ the slots that repo declares itself in
 * `03_STRUCTURE §3` (`declaredSlots`). This is exactly the source the FOLDER TREE uses — constitution article 13 demands that the three
 * lenses (03 · index · graph) say the same thing, yet until 2026-09-16 the graph still only read the hard-coded
 * table: a NON-APP repo declaring `tasks/` · `sources/` · `measures/` in §3 was recognized by the tree while the graph labelled it
 * `(ngoài chuẩn)` (measured on `Dept_TEC`: legend `(ngoài chuẩn) 8`). In an APP repo the two sets coincide, so
 * this drift was invisible from the start. Fail-open: reading §3 fails ⇒ `declaredSlots` returns an empty set ⇒ back to the old behavior.
 */
export function slotDictFor(root: string): Set<string> {
  const out = new Set(Object.keys(SLOT_ROLES));
  for (const s of declaredSlots(root)) out.add(s);
  return out;
}

/**
 * The slot of ONE file: its containing folder if that name is a slot, otherwise climb up to a **free-form parent**.
 *
 * The NON-APP standard allows free naming INSIDE a few slots (`NONAPP_FREEFORM_PARENTS` — `tasks/` is
 * "1 case = 1 folder", inside it can be split any way). So `tasks/IT_Daily_ProductCheck/
 * pipeline/01_check.py` has the parent folder `pipeline` — NOT a slot — yet it still belongs to the slot
 * `tasks`. The folder tree has handled this case for a long time (`extraDirOk` ① "declared freeform parent"); the graph
 * had not, so 8/10 files of `Dept_TEC` were called "(ngoài chuẩn)" (measured 2026-09-16) even though they sit in the right place.
 *
 * Only climbs when the FIRST segment is a free-form parent and the repo declares it — NO blind climbing, because the APP standard says the
 * opposite ("inside a domain use only slots from the dictionary") and free climbing there would open a real hole.
 */
export function slotOfDir(dir: string, dict: Set<string>, declared?: Set<string>): string | undefined {
  if (!dir) return undefined;
  const segs = dir.split("/").filter(Boolean);
  const last = segs[segs.length - 1];
  if (last && dict.has(last)) return last;
  // one sub-folder per item by the slot's own layout (`training/<model>/`)
  const parent = segs[segs.length - 2];
  if (parent && dict.has(parent) && ITEM_FOLDER_SLOTS.includes(parent)) return parent;
  const first = segs[0];
  // 🔴 The climbing condition is `declared` (the repo DECLARES it itself in §3), NOT `dict` (= standard ∪ declared). The first version
  // used `dict`, so `pipelines/` — a slot of the APP standard table — was also exempted in app repos, i.e. the
  // non-app exemption SPREAD to apps. The `conform` gate case *"THE REVERSE of 6"* caught exactly that, and
  // I nearly blamed someone else because the verification run only reverted `declaredSlots` and not
  // this function. The APP standard says the opposite ("inside a domain use only slots from the dictionary"),
  // so free climbing there opens a real hole — the same reasoning as `extraDirOk` ①, which also checks `declared`.
  if (first && segs.length > 1 && declared?.has(first) && NONAPP_FREEFORM_PARENTS.includes(first)) return first;
  return undefined;
}

/**
 * A STABLE identifier for an edge — so it can be cited.
 *
 * Why: right now the agent can only say "A imports B"; there is no way to point at EXACTLY that
 * edge and no way to check it again later. With a stable id, a claim can cite
 * its source (`edge:9f2c…`) and we can MEASURE whether the cited edge really exists — true to
 * the spirit of constitution article 12 (measure for real, do not trust words).
 *
 * `rel` is INSIDE the hash on purpose: for the same pair (A,B), a declared edge and an
 * inferred edge are TWO facts of different tiers (constitution article 13 forbids mixing) ⇒ they must have different ids.
 * Purely deterministic: the same input always gives the same id, independent of build order or machine.
 */
/**
 * Stamps `eid` on a list of edges ALREADY MERGED across every layer.
 *
 * Split into a shared function because before, each surface stamped in its own way: the UI payload had
 * `eid`, while `graph export` (the very CONTRACT) did not — so ids were not stable ACROSS
 * SURFACES and citing edges became meaningless. One function ⇒ same input, same id, everywhere.
 */
export function stampEdgeIds<
  T extends {
    from: string;
    to: string;
    type?: string;
    kind?: string;
    // `fromSymbol` is null when the call sits at module level (not inside any function) — accepts
    // null too so that edge can still be hashed, instead of making the caller coerce the type.
    fromSymbol?: string | null;
    toSymbol?: string | null;
  },
>(edges: T[]): (T & { eid: string })[] {
  return edges.map((e) => {
    // FUNCTION-LEVEL edges must hash BOTH symbols. Measured 2026-08-06 on this very repo: leaving the symbols out,
    // 2,526 `calls` edges shrank to 949 ids — one id carried **157 different edges** (every call
    // from `go` into one file shared the same id). An id pointing at 157 places identifies
    // nothing, i.e. it breaks exactly the job `eid` was created for. `imports` edges have no symbol, so
    // their ids do NOT change — staying compatible with ids already published.
    const sym = e.fromSymbol || e.toSymbol ? `${e.fromSymbol ?? ""}>${e.toSymbol ?? ""}` : "";
    return { ...e, eid: edgeId(e.from, e.to, `${e.type ?? "imports"}${sym ? `#${sym}` : ""}`, e.kind ?? "declared") };
  });
}

export function edgeId(from: string, to: string, kind: string, rel: string): string {
  return createHash("sha1").update(`${from}|${to}|${kind}|${rel}`).digest("hex").slice(0, 12);
}

// Exported so the folder-tree view (structure-tree.ts) walks the EXACT same file
// set as the graph — tree and graph must never drift (one is the "map", the
// other the "territory" of the same node set).
export const SRC_EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py"]);

/** EXTENDED languages — detect-then-load (user settled 2026-08-21: zemory serves users of other languages
 *  too, but "not every store applies a pile of languages" ⇒ each store loads exactly what that store
 *  HAS; a pure ts/js/py repo does not spend a single extra byte). Nodes of these languages have AST symbols
 *  (grammars prebuilt in tree-sitter-wasms, loaded LAZILY on demand) but NO import edge layer
 *  yet ⇒ they carry the `noImportLayer` flag and are not counted in `isolated_pct` — the test measured
 *  2026-08-21: isolated was at 29.4/30%, counting nodes whose edges cannot be measured yet turns the gate falsely red at once. */
export const EXTRA_LANG_EXT: Record<string, string> = {
  ".sh": "bash",
  ".bash": "bash",
  ".java": "java",
  ".go": "go",
  ".rs": "rust",
  ".cs": "c_sharp",
  ".rb": "ruby", // measured 2026-08-21: ruby grammar LOAD FAIL — kept as a live negative case, fail-open to empty regex
};

/**
 * ONE single definition for the question *"is this file a source-code leaf"* — used by BOTH the code
 * graph (`walk` below) and the standard folder tree (`docs/structure-tree.ts`). Those two are two
 * LENSES of the same structure (constitution article 13), so the extension sets must match exactly.
 *
 * Why a function rather than each side assembling the condition itself: the multi-language opening of 2026-08-21 added
 * `EXTRA_LANG_EXT` for the graph but **forgot the folder tree**, and the audit the same day measured on a fake repo:
 * graph 5 nodes · tree 2 lines ⇒ **3 nodes (.go/.java/.sh) in the graph with no line in the
 * tree** — exactly what two comments in two files declared "must never drift". A condition assembled by
 * hand in two places will drift again next time; one function will not.
 * Guard gate: `structure-sync.test.mjs` compares the TWO SETS on a fake repo with all 5 kinds of extension.
 */
export function isSourceLeaf(name: string): boolean {
  const ext = extname(name);
  return SRC_EXT.has(ext) || ext in EXTRA_LANG_EXT || isSqlFile(name);
}

/** A SQL file (plan/13 §10): read by graph-sql.ts, with an import layer of its own (the objects it uses that another file
 *  creates). `conform` leaves it out of where-code-sits, as it leaves out the extended languages (see conform.ts). */
export function isSqlFile(name: string): boolean {
  return extname(name).toLowerCase() === ".sql";
}
const IGNORE = new Set([
  "node_modules", ".git", "dist", "build", "coverage", ".venv", "__pycache__",
  "data", "generated", ".turbo", ".next", ".cache", "attic", "external",
  // run output. Measured 2026-12-02 over every repo of this machine: the only source-like files under a `logs/` folder were
  // 24 SQL copies a warehouse build writes there (git-ignored) - read, they would stand as a second maker of each procedure.
  "logs",
  // `global-memory/` — the STORE ROOT that travels across machines (`03_STRUCTURE` line 164, built 2026-09-14 when the store split
  // off from `data/`). Inside it, `files/` are FILES THE USER sends to the agent, not the repo's code.
  // Without this line, the graph counts them as "source files nobody imports": measured 2026-09-16 there were **162**
  // code files inside the store (out of 5,445 files), enough to push `isolated_pct` to 47.9% and turn the gate RED over
  // something that is not source code. Same family as the store move: the standard changed place and the derived layer did not follow.
  "global-memory",
]);

export interface GraphNode {
  /** repo-relative path with forward slashes (stable id) */
  id: string;
  /** file name */
  label: string;
  /** immediate folder (repo-relative) */
  dir: string;
  /** the standard slot this file's folder maps to, if recognized */
  slot?: string;
  /** lines of code (rough size signal) */
  loc: number;
  /** file size in chars — the real cost of READING this file (≈ bytes/4 tokens) */
  bytes: number;
  /** top-level symbol names (functions / classes / exported consts) */
  symbols: string[];
  /** true = an extended language with NO import edge layer yet — excluded from isolated_pct (don't penalize
   *  what cannot be measured yet); symbols come from the AST if the grammar loads, otherwise empty (fail-open). */
  noImportLayer?: boolean;
  /** Phase B (graph-symbols.ts): AST-accurate symbols with kind + line span.
   *  Absent when tree-sitter is unavailable — `symbols` (regex) still stands. */
  symbolsDetail?: { name: string; kind: "function" | "class" | "method"; line: number; endLine: number }[];
  /** Phase C internal: raw call sites collected during enrichment. `member` =
   *  x.foo() / attribute call (only ever matched against METHOD defs). Stripped
   *  from the UI payload — resolveCalls() turns these into edges on demand. */
  callSites?: { name: string; member: boolean; line: number; enclosing: string | null }[];
  /** how many files import this one (fan-in) */
  fanIn: number;
  /** how many files this one imports (fan-out) */
  fanOut: number;
}

export interface GraphEdge {
  from: string;
  to: string;
}

export interface CodeGraph {
  root: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** files no one imports and that import nothing intra-project (dead-ish / entry) */
  orphans: string[];
  stats: { files: number; edges: number; slots: number; bytes: number };
}

/**
 * Folders read for their SQL only. `models/` is the SQL model layer of a data repo (the standard's `models` slot: dbt, tabular)
 * and, in an app, the weights of a model with the code that came with them (conversion scripts, ORM classes: 60+ such files
 * measured 2026-12-02 in the repos of this machine). Until 2026-12-02 the walk skipped it whole, and with it 55 of the 254 SQL
 * files of a warehouse. Its other files stay out of the graph, the folder tree and conform as before: reading them is a change
 * of its own, with conform's verdict on the folders that hold them. The folder tree takes the same rule (structure-tree.ts).
 */
export const SQL_ONLY_DIRS = new Set(["models"]);

/** Collect every source file under a root (bounded, ignoring output/vendor dirs). */
function collectFiles(absRoot: string, absDir: string, out: string[], depth: number, sqlOnly = false): void {
  if (depth > 8) return;
  for (const { name, abs, isDir } of listDir(absDir) ?? []) {
    if (name.startsWith(".") || IGNORE.has(name) || (isDir && isDistVariant(name))) continue;
    if (isDir) collectFiles(absRoot, abs, out, depth + 1, sqlOnly || SQL_ONLY_DIRS.has(name));
    else if (sqlOnly ? isSqlFile(name) : isSourceLeaf(name)) out.push(abs); // the ONE leaf rule, shared with the folder tree
  }
}

// JS/TS: import … from "x" · import "x" · require("x")
// `import\s*\(` stands BEFORE `import\s*` on purpose: it catches DYNAMIC imports `await import("x")`.
// Without this branch, every module that is only loaded dynamically (the hook shortcut in `cli.ts` loads almost all of
// commands/ that way) becomes a FAKE orphan — measured 2026-08-24: `commands/selfupdate.ts` isolated even though
// `cli.ts` really calls it, and isolated_pct went up because of exactly this kind of node.
const JS_IMPORT_RE = /(?:import[\s\S]*?from\s*|import\s*\(\s*|import\s*|export[\s\S]*?from\s*|require\s*\(\s*)["']([^"']+)["']/g;
const JS_SYMBOL_RE = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+)|(?:const|let)\s+([A-Za-z0-9_$]+)\s*=)/;
// Python: from a.b import c  ·  import a.b  ·  from . import x
const PY_FROM_RE = /^[ \t]*from[ \t]+([.\w]+)[ \t]+import\b/gm;
const PY_IMPORT_RE = /^[ \t]*import[ \t]+([.\w]+)/gm;
const PY_SYMBOL_RE = /^\s*(?:async[ \t]+)?(?:def[ \t]+([A-Za-z0-9_]+)|class[ \t]+([A-Za-z0-9_]+))/;

export interface RawImport {
  spec: string;
  py: boolean;
}

/** Extract import specifiers (tagged JS vs Python) + top-level symbols. */
function parseFile(text: string, isPy: boolean): { imports: RawImport[]; symbols: string[] } {
  const imports: RawImport[] = [];
  const symbols: string[] = [];
  if (isPy) {
    for (const m of text.matchAll(PY_FROM_RE)) imports.push({ spec: m[1], py: true });
    for (const m of text.matchAll(PY_IMPORT_RE)) imports.push({ spec: m[1], py: true });
    for (const line of text.split("\n")) {
      const m = PY_SYMBOL_RE.exec(line);
      if (m) {
        const name = m[1] || m[2];
        if (name && !symbols.includes(name)) symbols.push(name);
      }
    }
  } else {
    for (const m of text.matchAll(JS_IMPORT_RE)) imports.push({ spec: m[1], py: false });
    for (const line of text.split("\n")) {
      const m = JS_SYMBOL_RE.exec(line);
      if (m) {
        const name = m[1] || m[2] || m[3];
        if (name && !symbols.includes(name)) symbols.push(name);
      }
    }
  }
  return { imports, symbols };
}

/**
 * Resolve a Python dotted import to a project file. Package roots vary (some
 * projects import `services.x`, others `backend.services.x`), so we suffix-match
 * the dotted path against every .py file's path — preferring the longest match.
 * `from a.b import c` may mean module a/b/c OR name c in module a/b — try both.
 */
function resolvePy(spec: string, fromId: string, pyIndex: Map<string, string>): string | null {
  const relDots = spec.match(/^\.+/);
  let dotted = spec.replace(/^\.+/, "");
  if (relDots) {
    // relative import: anchor to the importing file's package dir
    const base = dirname(fromId).replace(/\\/g, "/");
    const up = relDots[0].length - 1; // one dot = same dir
    const baseSegs = base ? base.split("/") : [];
    const anchor = baseSegs.slice(0, baseSegs.length - up).join("/");
    dotted = (anchor ? anchor.replace(/\//g, ".") + "." : "") + dotted;
  }
  const slash = dotted.replace(/\./g, "/");
  const candidates = [slash, slash.split("/").slice(0, -1).join("/")].filter(Boolean);
  for (const cand of candidates) {
    if (pyIndex.has(cand)) return pyIndex.get(cand) as string;
  }
  // suffix match (longest key wins — handled by insertion of exact keys above)
  for (const cand of candidates) {
    for (const [key, id] of pyIndex) {
      if (key === cand || key.endsWith("/" + cand)) return id;
    }
  }
  return null;
}

/**
 * Resolve a relative import specifier to a real file id within the project.
 * Tries the literal path, common extensions, and /index.* — mirrors Node/TS
 * resolution enough for a file-level graph. Bare specifiers (packages) → null.
 */
function resolveImport(fromAbs: string, spec: string, fileSet: Set<string>, absRoot: string): string | null {
  if (!spec.startsWith(".")) return null; // external package
  const baseAbs = join(dirname(fromAbs), spec);
  const candidates: string[] = [];
  const rawExt = extname(baseAbs);
  if (rawExt && SRC_EXT.has(rawExt)) candidates.push(baseAbs);
  // TS emits ".js" specifiers that map to ".ts" sources — try sibling extensions.
  const noExt = rawExt ? baseAbs.slice(0, -rawExt.length) : baseAbs;
  for (const ext of [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]) candidates.push(noExt + ext);
  for (const ext of [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]) candidates.push(join(baseAbs, "index" + ext));
  for (const abs of candidates) {
    const id = relative(absRoot, abs).replace(/\\/g, "/");
    if (fileSet.has(id)) return id;
  }
  return null;
}

/** A source file as seen from its path alone: what `conform` needs, without reading the file. */
export interface SourceNode {
  id: string;
  dir: string;
  slot?: string;
  noImportLayer?: true;
}

/** Placement of one file id (folder, slot, extra-language flag) - the ONE rule both builders below use. */
function placeOf(id: string, slotDict: Set<string>, declaredHere: Set<string>): SourceNode {
  const dir = dirname(id) === "." ? "" : dirname(id);
  const slot = slotOfDir(dir || basename(dir || id), slotDict, declaredHere);
  return { id, dir, slot, ...(EXTRA_LANG_EXT[extname(id)] ? { noImportLayer: true as const } : {}) };
}

/**
 * The project's source files with their slots, from a directory walk only - no file is opened. `conform` reads nothing
 * else from the code graph, and through a Docker mount of a Windows drive opening every source file is the cost that
 * dominates (measured 2026-11-02 on the DW repo: conform 9.4 s native, 78-403 s in the container; plan/30 §3f).
 */
export function sourceNodes(root: string): SourceNode[] {
  if (!existsSync(root)) return [];
  const absFiles: string[] = [];
  collectFiles(root, root, absFiles, 0);
  const slotDict = slotDictFor(root);
  const declaredHere = declaredSlots(root);
  return absFiles.map((abs) => placeOf(relative(root, abs).replace(/\\/g, "/"), slotDict, declaredHere));
}

/** Build the code graph for a project root. */
export function buildCodeGraph(root: string): CodeGraph {
  const empty: CodeGraph = { root, nodes: [], edges: [], orphans: [], stats: { files: 0, edges: 0, slots: 0, bytes: 0 } };
  if (!existsSync(root)) return empty;
  const absFiles: string[] = [];
  collectFiles(root, root, absFiles, 0);
  const ids = absFiles.map((abs) => relative(root, abs).replace(/\\/g, "/"));
  // Reads the repo's §3 ONCE, outside the file loop (`declaredSlots` opens the file on every call).
  const slotDict = slotDictFor(root);
  const declaredHere = declaredSlots(root); // only the slots the repo DECLARES ITSELF — the condition for climbing to a free-form parent
  const idSet = new Set(ids);
  const absById = new Map<string, string>();
  ids.forEach((id, i) => absById.set(id, absFiles[i]));

  // Python module index: dotted-module key (path minus .py / /__init__) → file id.
  const pyIndex = new Map<string, string>();
  for (const id of ids) {
    if (!id.endsWith(".py")) continue;
    const key = id.replace(/\.py$/, "").replace(/\/__init__$/, "");
    pyIndex.set(key, id);
  }

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const fanIn = new Map<string, number>();
  const fanOut = new Map<string, number>();
  const seenEdge = new Set<string>();
  // SQL edges need every file's objects first: collected here, linked after the loop
  const sqlFiles: Array<{ id: string; facts: SqlFacts }> = [];

  for (const id of ids) {
    const abs = absById.get(id) as string;
    const isPy = id.endsWith(".py");
    let text: string;
    try {
      text = readFileSync(abs, "utf8");
    } catch {
      continue; // fail-open
    }
    // Extended languages: the js/py import/symbol regexes do NOT understand their syntax — running them only
    // spawns junk. The node still goes into the graph (countable, AST enrichment fills symbols if the grammar loads),
    // import edges left empty + the noImportLayer flag so fitness knows its way and does not penalize wrongly.
    const place = placeOf(id, slotDict, declaredHere);
    let sql: SqlFacts | null = null;
    if (isSqlFile(id)) {
      try {
        sql = parseSql(text);
      } catch {
        sql = { defs: [], refs: [] }; // fail-open: the node stands without edges
      }
      sqlFiles.push({ id, facts: sql });
    }
    const { imports, symbols } = sql
      ? { imports: [] as RawImport[], symbols: [...new Set(sql.defs.map((d) => d.label))] }
      : place.noImportLayer
        ? { imports: [] as RawImport[], symbols: [] as string[] }
        : parseFile(text, isPy);
    nodes.push({
      id,
      label: basename(id),
      dir: place.dir,
      slot: place.slot,
      loc: text.split("\n").length,
      bytes: text.length,
      symbols: symbols.slice(0, 40),
      fanIn: 0,
      fanOut: 0,
      ...(place.noImportLayer ? { noImportLayer: true as const } : {}),
    });
    for (const imp of imports) {
      const to = imp.py ? resolvePy(imp.spec, id, pyIndex) : resolveImport(abs, imp.spec, idSet, root);
      if (!to || to === id) continue;
      const key = id + " -> " + to;
      if (seenEdge.has(key)) continue;
      seenEdge.add(key);
      edges.push({ from: id, to });
      fanOut.set(id, (fanOut.get(id) ?? 0) + 1);
      fanIn.set(to, (fanIn.get(to) ?? 0) + 1);
    }
  }
  // SQL: a file that uses an object another file creates gets an edge to that file (plan/13 §10)
  for (const e of sqlEdges(sqlFiles)) {
    const key = e.from + " -> " + e.to;
    if (seenEdge.has(key)) continue;
    seenEdge.add(key);
    edges.push(e);
    fanOut.set(e.from, (fanOut.get(e.from) ?? 0) + 1);
    fanIn.set(e.to, (fanIn.get(e.to) ?? 0) + 1);
  }

  for (const n of nodes) {
    n.fanIn = fanIn.get(n.id) ?? 0;
    n.fanOut = fanOut.get(n.id) ?? 0;
  }
  // `orphans` = 0 edges AND edges could be measured. For an extended-language node with no import parser yet,
  // "0 edges" is a limit of the measurement — calling it an orphan is a lying surface (same reason fitness excludes
  // them from isolated_pct; the two surfaces must say ONE thing, a drift between them is a misreading somewhere).
  const orphans = nodes.filter((n) => countsForImportHealth(n) && n.fanIn === 0 && n.fanOut === 0).map((n) => n.id);
  const slots = new Set(nodes.map((n) => n.slot).filter(Boolean));
  const bytes = nodes.reduce((n, x) => n + x.bytes, 0);
  return { root, nodes, edges, orphans, stats: { files: nodes.length, edges: edges.length, slots: slots.size, bytes } };
}

/**
 * Cheap change-signature of a project's source (file count + newest mtime +
 * a hash of the file PATHS). Used to invalidate the daemon's graph cache:
 * re-parse only when a file actually changed, not on every request. Walk+stat is
 * far cheaper than the read+parse of a full buildCodeGraph.
 *
 * The path hash matters: `git mv a.ts b.ts` keeps the file COUNT the same and
 * preserves mtimes, so count+mtime alone would miss the rename and serve a stale
 * graph. Folding the paths in makes any add/remove/rename flip the signature.
 */
export function sourceSignature(root: string): string {
  if (!existsSync(root)) return "0:0";
  const files: string[] = [];
  collectFiles(root, root, files, 0);
  let newest = 0;
  let pathHash = 0; // FNV-1a over the sorted paths — order-independent set identity
  for (const f of files.slice().sort()) {
    try {
      const m = statSync(f).mtimeMs;
      if (m > newest) newest = m;
    } catch {
      /* skip unreadable */
    }
    for (let i = 0; i < f.length; i++) {
      // Math.imul: a plain `* 0x01000193` overflows 2^53 and loses the low bits
      // BEFORE >>> 0, so use a true 32-bit multiply for a proper FNV-1a.
      pathHash = Math.imul(pathHash ^ f.charCodeAt(i), 0x01000193) >>> 0;
    }
  }
  return `${files.length}:${Math.round(newest)}:${pathHash.toString(16)}`;
}

// ── Fitness (plan 13 §9 Phase A — idea absorbed from CALM's fitness_report) ──
// Deterministic health metrics over the file-level graph, each with a gate
// threshold like `memory bench`. HONEST NAMING: a file with no edges is
// "isolated", not "dead" — at file level entries/scripts legitimately have none.

/** A file is a HUB when this many files import it — a change there fans wide. */
export const HUB_FANIN = 8;
/** Gate thresholds (percentages). Deliberately loose to start; tighten with data. */
export const FITNESS_GATES = { hubPct: 20, isolatedPct: 4, utilViolations: 0 };

/**
 * COUNT FLOOR for `isolated_pct` — below this level the PERCENTAGE means nothing, no judgment.
 *
 * Caught thanks to the gate 2026-09-02: tightening the ceiling 30%→4% turned RED the "small healthy repo" fixture of
 * `graph.test.mjs` — 1 isolated file out of 3 files = 33%, yet that is a 3-file repo with an entry point, not
 * rotten code. A ratio over a tiny sample is noise, not evidence.
 * The same doctrine paid for in `plan/17 §1.3b` (`ABSTAIN_MIN_VECTORS`): *"an ABSOLUTE threshold only means
 * something when the index is DENSE enough"* — there a sparse store makes every neighbor look "far", here a tiny sample makes every
 * entry point look like "junk".
 * A floor BY COUNT, not by repo size: a size-based floor would let off a 20-file repo with 5 dead
 * modules (25%!), while the count-based floor still catches it (5 ≥ 3 and 25% > 4%). Red requires BOTH: many enough AND a high enough ratio.
 */
export const ISOLATED_MIN_COUNT = 3;

/**
 * Files of the ENTRY-POINT class — things that, by STRUCTURE, never have an import edge inside the project.
 *
 * 🔴 Why excluded from `isolated_pct` (user settled 2026-09-02, after an audit measured this gate going WRONGLY red).
 * The purpose of the measurement is to catch **dead modules** — modules that exist but nobody imports. But the old version
 * also counted things that CANNOT be imported: test files (only the test runner calls them, and they load from
 * `dist/` not from `src/`), standalone scripts, hooks the host calls at run time, template assets, config
 * files read by tools. Measured 2026-09-02: **88/272 isolated (32.4% > the 30% ceiling) but 0 dead code** —
 * 65 test · 17 script · 2 hook · 2 template · `eslint.config.js` · `platform/window.ts` (daemon
 * SPAWNS it by path). A consequence worse than the wrong number: the denominator is dominated by the NUMBER OF TEST FILES, so
 * the gate **gets redder every time a test is added** — it penalizes exactly the good work, and a gate that can never go green
 * is sooner or later ignored (`02_RULES`: a noisy gate ⇒ the gate gets ignored).
 * The same doctrine as the existing `noImportLayer`: *don't penalize what has no measurable edges yet / at all*.
 * ⚠ The trade-off said plainly: excluding them, the measurement STOPS seeing "tests nobody runs" / "scripts nobody
 * calls". Acceptable because the test runner scans the whole folder and scripts are called from `package.json`
 * or by hand — while dead modules have NO other mechanism to catch them.
 */
/**
 * Whether this node is in the SCOPE of the import-layer health measurement — SHARED by `orphans` AND
 * `isolated_pct`.
 *
 * 🔴 ONE test for TWO surfaces, because of the invariant written right at `orphans` (and in `plan/13 §9`):
 * *"the two surfaces must say ONE thing, a drift between them is a misreading somewhere"*. The first version of the
 * entry-point class exclusion (2026-09-02) only applied to `graphFitness` and FORGOT `orphans` ⇒ the same test file was both
 * excluded from `isolated_pct` and listed in `orphans`, and `orphans` shows up in the real UI (the
 * "orphans only" filter + the count in `graph-render.js`) ⇒ the UI reported ~82 orphans while the gate said 1. Exactly the bug
 * "patch one surface, forget the other" paid for the same day in `webLaneLinked`. DUPLICATE sources drift sooner
 * or later; one function does not.
 */
export function countsForImportHealth(n: { id: string; noImportLayer?: boolean }): boolean {
  return !n.noImportLayer && !isEntryClassFile(n.id);
}

export function isEntryClassFile(id: string): boolean {
  const p = id.replace(/\\/g, "/").toLowerCase();
  return (
    /(^|\/)tests?\//.test(p) || // backend/test/…
    /\.test\.(mjs|cjs|js|ts|tsx)$/.test(p) || // …/x.test.mjs anywhere
    /(^|\/)scripts?\//.test(p) || // backend/scripts/… — entry points run by hand/npm
    /(^|\/)hooks\//.test(p) || // docs/hooks/guard.cjs — the host calls it at run time
    /(^|\/)docs_template\//.test(p) || // template assets, not part of the repo's import tree
    /(^|\/)attic\/legacy-templates\//.test(p) || // the templates the sets replaced: reference only, nothing imports them
    /\.config\.(js|mjs|cjs|ts)$/.test(p) // eslint.config.js — read by tools, nobody imports it
  );
}

export interface FitnessMetric {
  metric: string;
  value: number;
  threshold: number;
  passed: boolean;
  detail: string;
}

export interface GraphFitness {
  passed: boolean;
  metrics: FitnessMetric[];
  hubs: { id: string; fanIn: number }[];
  /** util-slot files importing non-util project files (slot-boundary rule v1:
   *  03_STRUCTURE §5 — util is PURE helpers, it must not reach into logic). */
  utilViolations: { from: string; to: string }[];
}

// a byte order, not localeCompare: the same answer on every OS and locale
const cmpId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Score a built graph against the gates. Pure function — no I/O. */
export function graphFitness(g: CodeGraph): GraphFitness {
  const files = g.nodes.length;
  const hubs = g.nodes
    .filter((n) => n.fanIn >= HUB_FANIN)
    // ties broken by id: node order follows the directory walk, which differs between NTFS and a Docker mount
    .sort((a, b) => b.fanIn - a.fanIn || cmpId(a.id, b.id))
    .map((n) => ({ id: n.id, fanIn: n.fanIn }));
  const hubPct = files ? Math.round((hubs.length / files) * 1000) / 10 : 0;
  // isolated_pct counts ONLY nodes WITH an IMPORT EDGE LAYER (2026-08-21): for an extended language with no
  // import parser yet, "0 edges" is a limit of the measurement, not an illness of the repo — counting them
  // would make opening each new language falsely red once (measured: 29.4/30% before opening).
  // …and does NOT count the ENTRY-POINT class (2026-09-02, user settled): see `isEntryClassFile`. Before this version
  // 65 test files + 17 scripts made up 82/88 of the "isolated", i.e. the gate measured the NUMBER OF TEST FILES, not dead code.
  const excluded = g.nodes.filter((n) => !countsForImportHealth(n));
  const eligible = g.nodes.filter((n) => countsForImportHealth(n));
  const isolated = eligible.filter((n) => n.fanIn === 0 && n.fanOut === 0).sort((a, b) => cmpId(a.id, b.id));
  const isolatedPct = eligible.length ? Math.round((isolated.length / eligible.length) * 1000) / 10 : 0;

  const isUtil = (id: string) => {
    const n = g.nodes.find((x) => x.id === id);
    return n?.slot === "util" || /(^|\/)util\.(ts|tsx|js|jsx|mjs|cjs|py)$/.test(id);
  };
  const utilViolations = g.edges.filter((e) => isUtil(e.from) && !isUtil(e.to)).map((e) => ({ from: e.from, to: e.to }))
    .sort((a, b) => cmpId(a.from, b.from) || cmpId(a.to, b.to));

  const metrics: FitnessMetric[] = [
    {
      metric: "hub_pct",
      value: hubPct,
      threshold: FITNESS_GATES.hubPct,
      passed: hubPct <= FITNESS_GATES.hubPct,
      detail: `${hubs.length}/${files} file(s) with fan-in >= ${HUB_FANIN}`,
    },
    {
      metric: "isolated_pct",
      value: isolatedPct,
      threshold: FITNESS_GATES.isolatedPct,
      // Red requires BOTH conditions: MANY enough (the count floor — see `ISOLATED_MIN_COUNT`) AND over the ratio.
      passed: isolated.length < ISOLATED_MIN_COUNT || isolatedPct <= FITNESS_GATES.isolatedPct,
      // 🔴 SAY EXACTLY WHAT IT COUNTS (fixed 2026-09-02): the old sentence was "no intra-project edges" — WRONG, and
      // it is what made the audit misread. `fanIn/fanOut` are built only from the **IMPORT layer**; the other two layers of the
      // graph are not counted. Measured on this repo: `imports` 445 edges ⇒ 88/272 isolated (32.4%), while
      // adding `calls` (4,482 edges) leaves **6/272 (2.2%)**. DELIBERATELY does NOT count `calls` — it is an
      // INFERRED edge (name-match), letting it silence a dead-code signal goes against constitution article 13.
      // And all 88 files inspected by hand: 65 tests · 17 scripts · `platform/window.ts` (the daemon SPAWNS it by
      // path, not import) · 2 `guard.cjs` hooks (the host calls them at run time) · 2 template assets ·
      // `eslint.config.js` ⇒ **0 dead code**. So this number is dominated by the NUMBER OF TEST FILES,
      // so it only gets redder each time a test is added — see `05_TODO` to change the definition (the user's call).
      detail:
        `${isolated.length}/${eligible.length} source file(s) with no IMPORT edge` +
        `${isolated.length ? `: ${isolated.slice(0, 5).map((n) => n.id).join(", ")}${isolated.length > 5 ? ", …" : ""}` : ""}` +
        ` · ${excluded.length} excluded as entry-class (test/script/hook/template/config) or without an import layer` +
        // Only mentions the floor when it is REALLY rescuing (the ratio is over the ceiling but the count has not reached the floor).
        // Saying it even when the ratio already passes reads as "the gate is turned off", i.e. yet another misleading sentence.
        (isolatedPct > FITNESS_GATES.isolatedPct && isolated.length < ISOLATED_MIN_COUNT
          ? ` · over the ratio but UNDER the floor of ${ISOLATED_MIN_COUNT} isolated file(s), so the ratio is not judged (a ratio on a tiny population is noise)`
          : "") +
        ` · 'calls'/'api' edge layers deliberately not counted`,
    },
    {
      metric: "util_violations",
      value: utilViolations.length,
      threshold: FITNESS_GATES.utilViolations,
      passed: utilViolations.length <= FITNESS_GATES.utilViolations,
      detail: utilViolations.length
        ? `util imports logic: ${utilViolations.slice(0, 3).map((v) => `${v.from} -> ${v.to}`).join(", ")}${utilViolations.length > 3 ? ", …" : ""}`
        : "util stays pure (imports nothing outside util)",
    },
  ];
  return { passed: metrics.every((m) => m.passed), metrics, hubs, utilViolations };
}

// ── Impact (plan 13 §9 Phase A — `zemory graph impact <file>`) ──────────────
// ADVISORY blast-radius: who imports this file (direct + transitive), what it
// imports, and a hub flag. Data only — the host's permission system governs
// edits (constitution article 10), zemory never blocks.

export interface FileImpact {
  /** resolved graph id, or null with `candidates` when the query is ambiguous */
  file: string | null;
  candidates: string[];
  fanIn: number;
  fanOut: number;
  isHub: boolean;
  importers: string[];
  imports: string[];
  /** files that reach this one through 2+ hops (change may still surface there) */
  transitiveImporters: string[];
  symbols: string[];
  /** AST symbols when enriched (Phase B) — kind + line span per symbol. */
  symbolsDetail?: GraphNode["symbolsDetail"];
  loc: number;
}

/** Resolve a user-supplied path (absolute, repo-relative, suffix, or bare name)
 *  against graph ids, then report its blast radius. */
export function fileImpact(g: CodeGraph, query: string): FileImpact {
  const empty: FileImpact = { file: null, candidates: [], fanIn: 0, fanOut: 0, isHub: false, importers: [], imports: [], transitiveImporters: [], symbols: [], loc: 0 };
  // The matcher moved out to `matchFileId` (2026-08-21) — `graph path` needs exactly the same notion of "match";
  // keeping two copies is bound to drift.
  const m = matchFileId(g, query);
  if (!m.id && m.candidates.length) return { ...empty, candidates: m.candidates };
  if (!m.id) return empty;

  const id = m.id;
  const node = g.nodes.find((n) => n.id === id) as GraphNode;
  const importers = g.edges.filter((e) => e.to === id).map((e) => e.from).sort();
  const imports = g.edges.filter((e) => e.from === id).map((e) => e.to).sort();
  // Transitive fan-in via reverse BFS (who would feel a change here indirectly).
  const seen = new Set<string>([id, ...importers]);
  let frontier = importers;
  while (frontier.length) {
    const next: string[] = [];
    for (const f of frontier) {
      for (const e of g.edges) {
        if (e.to === f && !seen.has(e.from)) {
          seen.add(e.from);
          next.push(e.from);
        }
      }
    }
    frontier = next;
  }
  const transitiveImporters = [...seen].filter((x) => x !== id && !importers.includes(x)).sort();
  return {
    file: id,
    candidates: [],
    fanIn: node.fanIn,
    fanOut: node.fanOut,
    isHub: node.fanIn >= HUB_FANIN,
    importers,
    imports,
    transitiveImporters,
    symbols: node.symbols,
    ...(node.symbolsDetail ? { symbolsDetail: node.symbolsDetail } : {}),
    loc: node.loc,
  };
}

// ── Absorbed from the Graphify survey 2026-08-21 (user settled "the 2 systems support each other, borrow what it wins at"):
//    `path A B` fills exactly the self-admitted hole in §1 of plan 13 — "the graph cannot answer multi-hop traceability yet".
//    Pure BFS over EXISTING edges, 0 dependencies, 0 LLM (constitution articles 6/13); Leiden/wiki DELIBERATELY NOT brought along.

/** Shared file-id matcher (exact → suffix → basename) — ONE source for both impact and path;
 *  two matchers are two notions of "match" and are bound to drift (the duplicate-source lesson). */
export function matchFileId(g: CodeGraph, query: string): { id: string | null; candidates: string[] } {
  const q = query.replace(/\\/g, "/").replace(/^\.\//, "");
  const ids = g.nodes.map((n) => n.id);
  let matches = ids.filter((id) => id === q);
  if (!matches.length) matches = ids.filter((id) => id.endsWith("/" + q) || id.endsWith(q));
  if (!matches.length) {
    const base = q.split("/").pop() as string;
    matches = ids.filter((id) => id.split("/").pop() === base);
  }
  if (!matches.length) return { id: null, candidates: [] };
  if (matches.length > 1) return { id: null, candidates: matches.slice(0, 10) };
  return { id: matches[0], candidates: [] };
}

export interface PathStep {
  from: string;
  to: string;
  type: string;
  kind: "declared" | "inferred";
  /** false = the original edge points the other way (BFS goes both ways — "related" has no direction, but
   *  the printed step must tell the truth about which way the real edge points). */
  forward: boolean;
}

/** The SHORTEST path between two nodes over the merged edge set (imports · calls · api …).
 *  Undirected BFS, deterministic (edges walked in input order); null = cannot be connected. */
export function shortestPathEdges(
  edges: Array<{ from: string; to: string; type: string; kind: "declared" | "inferred" }>,
  from: string,
  to: string,
): PathStep[] | null {
  if (from === to) return [];
  const adj = new Map<string, PathStep[]>();
  const add = (key: string, step: PathStep): void => {
    const arr = adj.get(key);
    if (arr) arr.push(step);
    else adj.set(key, [step]);
  };
  for (const e of edges) {
    add(e.from, { from: e.from, to: e.to, type: e.type, kind: e.kind, forward: true });
    add(e.to, { from: e.to, to: e.from, type: e.type, kind: e.kind, forward: false });
  }
  const prev = new Map<string, PathStep>();
  const queue: string[] = [from];
  const seen = new Set<string>([from]);
  while (queue.length) {
    const cur = queue.shift() as string;
    for (const step of adj.get(cur) ?? []) {
      if (seen.has(step.to)) continue;
      seen.add(step.to);
      prev.set(step.to, step);
      if (step.to === to) {
        const path: PathStep[] = [];
        let at = to;
        while (at !== from) {
          const p = prev.get(at) as PathStep;
          path.unshift(p);
          at = p.from;
        }
        return path;
      }
      queue.push(step.to);
    }
  }
  return null;
}

/** Top "god nodes" by total degree (fan-in + fan-out) — the ranking for the fitness report;
 *  the per-node numbers already exist, this is just a PRINTOUT a reader can scan quickly. */
export function topHubs(g: CodeGraph, n = 5): Array<{ id: string; fanIn: number; fanOut: number; slot?: string }> {
  return [...g.nodes]
    .sort((a, b) => b.fanIn + b.fanOut - (a.fanIn + a.fanOut))
    .slice(0, n)
    .map((x) => ({ id: x.id, fanIn: x.fanIn, fanOut: x.fanOut, slot: x.slot }));
}
