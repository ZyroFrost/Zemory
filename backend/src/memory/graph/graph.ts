// Code graph — a DERIVED, deterministic import graph of a project's source
// (0 LLM, HP điều 6). Nodes = source files; edges = intra-project imports. Each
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
 * Từ điển slot CỦA MỘT REPO = bảng chuẩn APP (`SLOT_ROLES`) ∪ slot repo đó tự khai ở
 * `03_STRUCTURE §3` (`declaredSlots`). Đây đúng nguồn mà CÂY THƯ MỤC đang dùng — điều 13 đòi ba
 * lăng kính (03 · index · graph) nói cùng một chuyện, mà tới 2026-09-16 graph vẫn chỉ đọc bảng
 * cứng: repo NON-APP khai `tasks/` · `sources/` · `measures/` ở §3 thì cây nhận ra còn graph dán
 * `(ngoài chuẩn)` (đo trên `Dept_TEC`: legend `(ngoài chuẩn) 8`). Repo APP hai tập trùng nhau nên
 * lệch này vô hình từ đầu. Fail-open: đọc §3 hỏng ⇒ `declaredSlots` trả tập rỗng ⇒ về hành vi cũ.
 */
export function slotDictFor(root: string): Set<string> {
  const out = new Set(Object.keys(SLOT_ROLES));
  for (const s of declaredSlots(root)) out.add(s);
  return out;
}

/**
 * Slot của MỘT file: thư mục chứa nó nếu tên đó là slot, nếu không thì leo lên **cha tự do**.
 *
 * Chuẩn NON-APP cho phép đặt tên tự do BÊN TRONG vài slot (`NONAPP_FREEFORM_PARENTS` — `tasks/` là
 * "1 case = 1 folder", bên trong muốn chia sao cũng được). Vì vậy `tasks/IT_Daily_ProductCheck/
 * pipeline/01_check.py` có thư mục cha là `pipeline` — KHÔNG phải slot — nhưng nó vẫn thuộc slot
 * `tasks`. Cây thư mục đã xử ca này từ lâu (`extraDirOk` ① "declared freeform parent"); graph thì
 * chưa, nên 8/10 file của `Dept_TEC` bị gọi là "(ngoài chuẩn)" (đo 2026-09-16) dù chúng nằm đúng chỗ.
 *
 * Chỉ leo khi đoạn ĐẦU là một cha tự do và repo có khai nó — KHÔNG leo bừa, vì chuẩn APP nói ngược
 * lại ("trong một domain chỉ dùng slot của từ điển") và leo tự do ở đó sẽ mở một lỗ thật.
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
  // 🔴 Điều kiện leo là `declared` (repo TỰ KHAI ở §3), KHÔNG phải `dict` (= chuẩn ∪ khai). Bản đầu
  // dùng `dict` nên `pipelines/` — một slot của bảng chuẩn APP — cũng được miễn trên repo app, tức
  // miễn trừ của non-app LAN sang app. Cổng `conform` ca *"THE REVERSE of 6"* bắt đúng điều đó, và
  // tôi suýt đổ oan cho người khác vì lượt kiểm chứng chỉ hoàn nguyên `declaredSlots` chứ không
  // hoàn nguyên hàm này. Chuẩn APP nói ngược lại ("trong một domain chỉ dùng slot của từ điển"),
  // nên leo tự do ở đó là mở một lỗ thật — cùng lý lẽ `extraDirOk` ① vốn cũng xét `declared`.
  if (first && segs.length > 1 && declared?.has(first) && NONAPP_FREEFORM_PARENTS.includes(first)) return first;
  return undefined;
}

/**
 * Định danh ỔN ĐỊNH cho một cạnh — để trích dẫn được.
 *
 * Vì sao: hiện agent chỉ nói được "A import B"; không có cách nào chỉ vào ĐÚNG cạnh
 * đó và cũng không có cách nào kiểm lại sau. Có id ổn định thì một khẳng định mới dẫn
 * được nguồn (`edge:9f2c…`) và ta mới ĐO được cạnh được dẫn có thật hay không — đúng
 * tinh thần điều 12 (đo thật, đừng tin lời).
 *
 * `rel` nằm TRONG hash một cách cố ý: cùng cặp (A,B) mà một cạnh khai báo và một cạnh
 * suy luận là HAI sự thật khác hạng (điều 13 cấm trộn) ⇒ phải khác id.
 * Tất định thuần: cùng đầu vào luôn ra cùng id, không phụ thuộc thứ tự dựng hay máy.
 */
/**
 * Đóng dấu `eid` cho một DANH SÁCH cạnh ĐÃ GỘP ĐỦ mọi lớp.
 *
 * Tách thành hàm dùng chung vì trước đây mỗi bề mặt tự đóng dấu một kiểu: payload UI có
 * `eid`, còn `graph export` (chính là CONTRACT) thì không — nên id không ổn định GIỮA CÁC
 * BỀ MẶT và việc trích dẫn cạnh trở nên vô nghĩa. Một hàm ⇒ cùng đầu vào, cùng id, ở mọi nơi.
 */
export function stampEdgeIds<
  T extends {
    from: string;
    to: string;
    type?: string;
    kind?: string;
    // `fromSymbol` là null khi lời gọi nằm ở mức module (không trong hàm nào) — nhận cả
    // null để cạnh đó vẫn băm được, thay vì bắt phía gọi tự nắn kiểu.
    fromSymbol?: string | null;
    toSymbol?: string | null;
  },
>(edges: T[]): (T & { eid: string })[] {
  return edges.map((e) => {
    // Cạnh CẤP HÀM phải băm CẢ hai symbol. Đo 2026-08-06 trên chính repo này: bỏ symbol ra
    // thì 2.526 cạnh `calls` co lại còn 949 id — có id gánh **157 cạnh khác nhau** (mọi lời
    // gọi từ `go` sang một file đều trùng id). Một id trỏ 157 chỗ thì không định danh được
    // gì, tức là hỏng đúng cái việc `eid` sinh ra để làm. Cạnh `imports` không có symbol nên
    // id của chúng KHÔNG đổi — giữ nguyên tương thích với id đã công bố.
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

/** Ngôn ngữ MỞ RỘNG — detect-then-load (user chốt 2026-08-21: zemory phục vụ cả user ngôn ngữ
 *  khác, nhưng "không phải kho nào cũng áp một đống ngôn ngữ" ⇒ kho nào tự nạp đúng thứ kho đó
 *  CÓ; repo thuần ts/js/py không tốn thêm một byte). Node của các ngôn ngữ này có symbol AST
 *  (grammar prebuilt sẵn trong tree-sitter-wasms, nạp LƯỜI theo nhu cầu) nhưng CHƯA có lớp cạnh
 *  import ⇒ mang cờ `noImportLayer` và không bị tính vào `isolated_pct` — đo được phép thử
 *  2026-08-21: isolated đang 29,4/30%, tính cả node chưa-đo-được-cạnh là gate đỏ oan tức thì. */
export const EXTRA_LANG_EXT: Record<string, string> = {
  ".sh": "bash",
  ".bash": "bash",
  ".java": "java",
  ".go": "go",
  ".rs": "rust",
  ".cs": "c_sharp",
  ".rb": "ruby", // đo 2026-08-21: grammar ruby LOAD FAIL — giữ làm ca âm sống, fail-open về regex-rỗng
};

/**
 * MỘT định nghĩa duy nhất cho câu hỏi *"file này có phải lá mã nguồn không"* — dùng bởi CẢ code
 * graph (`walk` dưới đây) và cây folder chuẩn (`docs/structure-tree.ts`). Hai thứ đó là hai
 * LĂNG KÍNH của cùng một cấu trúc (HP điều 13) nên tập đuôi phải khớp tuyệt đối.
 *
 * Vì sao thành hàm chứ không để mỗi bên tự ghép điều kiện: đợt mở đa ngôn ngữ 2026-08-21 thêm
 * `EXTRA_LANG_EXT` cho graph mà **quên cây folder**, và audit cùng ngày đo được trên repo giả:
 * graph 5 node · cây 2 dòng ⇒ **3 node (.go/.java/.sh) có trong graph mà cây không có dòng
 * nào** — đúng thứ hai comment ở hai file tự khai là "không bao giờ được lệch". Điều kiện ghép
 * tay ở hai nơi thì lần sau vẫn sẽ lệch; một hàm thì không.
 * Cổng canh: `structure-sync.test.mjs` so HAI TẬP trên repo giả có đủ 5 loại đuôi.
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
  // `global-memory/` — GỐC KHO đi xuyên máy (`03_STRUCTURE` dòng 164, dựng 2026-09-14 khi kho tách
  // khỏi `data/`). Trong đó `files/` là TỆP NGƯỜI DÙNG gửi cho agent, không phải mã của repo.
  // Thiếu dòng này, graph đếm chúng thành "file nguồn không ai import": đo 2026-09-16 có **162**
  // tệp mã nằm trong kho (trên 5.445 tệp), đủ để đẩy `isolated_pct` lên 47,9% và làm cổng ĐỎ vì
  // một thứ không thuộc mã nguồn. Cùng họ với lượt dời kho: chuẩn đổi chỗ mà lớp dẫn xuất không theo.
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
  /** true = ngôn ngữ mở rộng CHƯA có lớp cạnh import — loại khỏi isolated_pct (đừng phạt
   *  thứ chưa đo được); symbol đến từ AST nếu grammar nạp được, không thì rỗng (fail-open). */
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
// `import\s*\(` đứng TRƯỚC `import\s*` có chủ đích: bắt import ĐỘNG `await import("x")`.
// Thiếu nhánh này thì mọi module chỉ được nạp động (lối tắt hook của `cli.ts` nạp gần hết
// commands/ kiểu đó) thành orphan GIẢ — đo 2026-08-24: `commands/selfupdate.ts` cô lập dù
// `cli.ts` gọi nó thật, và isolated_pct đội lên vì đúng loại node này.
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
  // Đọc §3 của repo MỘT lần, ngoài vòng lặp file (`declaredSlots` mở file mỗi lần gọi).
  const slotDict = slotDictFor(root);
  const declaredHere = declaredSlots(root); // chỉ slot repo TỰ KHAI — điều kiện leo cha tự do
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
    // Ngôn ngữ mở rộng: regex import/symbol của js/py KHÔNG hiểu cú pháp họ — chạy lên chỉ
    // đẻ rác. Node vẫn vào graph (đếm được, AST enrich lấp symbol nếu grammar nạp được),
    // cạnh import để trống + cờ noImportLayer cho fitness biết đường mà không phạt oan.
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
  // `orphans` = 0 cạnh VÀ đã đo được cạnh. Node ngôn ngữ mở rộng chưa có parser import thì
  // "0 cạnh" là giới hạn phép đo — gọi nó mồ côi là bề mặt nói dối (cùng lý do fitness loại
  // chúng khỏi isolated_pct; hai bề mặt phải nói MỘT câu, lệch nhau là đọc sai một chỗ).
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
 * SÀN SỐ LƯỢNG cho `isolated_pct` — dưới mức này thì PHẦN TRĂM không có nghĩa, không phán.
 *
 * Bắt được nhờ gate 2026-09-02: siết trần 30%→4% làm ĐỎ luôn fixture "repo nhỏ lành mạnh" của
 * `graph.test.mjs` — 1 file cô lập trên 3 file = 33%, mà đó là một repo 3 file có điểm vào, không
 * phải code mục. Một tỉ lệ trên mẫu bé là nhiễu, không phải bằng chứng.
 * Cùng doctrine đã trả giá ở `plan/17 §1.3b` (`ABSTAIN_MIN_VECTORS`): *"ngưỡng TUYỆT ĐỐI chỉ có
 * nghĩa khi chỉ mục đủ DÀY"* — ở đó kho thưa làm mọi hàng xóm trông "xa", ở đây mẫu bé làm mọi
 * điểm vào trông như "rác".
 * Chọn SÀN THEO SỐ ĐẾM, không theo cỡ repo: sàn-theo-cỡ sẽ tha cho một repo 20 file có 5 module
 * chết (25%!), còn sàn-theo-đếm vẫn bắt (5 ≥ 3 và 25% > 4%). Đỏ đòi ĐỦ HAI: đủ nhiều VÀ đủ tỉ lệ.
 */
export const ISOLATED_MIN_COUNT = 3;

/**
 * File thuộc lớp ĐIỂM VÀO — thứ mà theo CẤU TRÚC không bao giờ có cạnh import trong project.
 *
 * 🔴 Vì sao loại khỏi `isolated_pct` (user chốt 2026-09-02, sau khi audit đo ra cổng này đỏ OAN).
 * Mục đích của phép đo là bắt **module chết** — module có thật mà không ai import. Nhưng bản cũ
 * đếm cả những thứ KHÔNG THỂ được import: file test (chỉ trình chạy test gọi, và chúng nạp từ
 * `dist/` chứ không từ `src/`), script độc lập, hook do host gọi lúc chạy, tài sản template, file
 * cấu hình do công cụ đọc. Đo 2026-09-02: **88/272 cô lập (32,4% > trần 30%) nhưng 0 code chết** —
 * 65 test · 17 script · 2 hook · 2 template · `eslint.config.js` · `platform/window.ts` (daemon
 * SPAWN nó bằng đường dẫn). Hệ quả tệ hơn cả con số sai: mẫu số bị chi phối bởi SỐ FILE TEST, nên
 * cổng **đỏ thêm mỗi lần thêm một test** — nó phạt đúng việc tốt, và một cổng không bao giờ xanh
 * được thì sớm muộn bị bỏ qua (`02_RULES`: gate nhiễu ⇒ gate bị bỏ qua).
 * Cùng doctrine với `noImportLayer` đã có: *đừng phạt thứ chưa/không đo được cạnh*.
 * ⚠ Đánh đổi nói thẳng: loại ra thì phép đo THÔI nhìn thấy "test không ai chạy" / "script không ai
 * gọi". Chấp nhận được vì trình chạy test quét cả thư mục và script được gọi từ `package.json`
 * hoặc bằng tay — còn module chết thì KHÔNG có cơ chế nào khác bắt.
 */
/**
 * Node này có nằm trong DIỆN ĐO sức khoẻ lớp import không — dùng CHUNG cho `orphans` VÀ
 * `isolated_pct`.
 *
 * 🔴 MỘT phép cho HAI bề mặt, vì bất biến đã ghi ngay tại `orphans` (và ở `plan/13 §9`):
 * *"hai bề mặt phải nói MỘT câu, lệch nhau là đọc sai một chỗ"*. Bản đầu của phép loại lớp
 * điểm-vào (2026-09-02) chỉ áp cho `graphFitness` và QUÊN `orphans` ⇒ cùng một file test vừa bị
 * loại khỏi `isolated_pct` vừa nằm trong `orphans`, mà `orphans` hiện lên UI thật (bộ lọc
 * "chỉ orphan" + số đếm ở `graph-render.js`) ⇒ UI báo ~82 mồ côi trong khi cổng nói 1. Đúng lỗi
 * "vá một bề mặt, quên bề mặt kia" đã trả giá cùng ngày ở `webLaneLinked`. Nguồn TRÙNG thì sớm
 * muộn cũng lệch; một hàm thì không.
 */
export function countsForImportHealth(n: { id: string; noImportLayer?: boolean }): boolean {
  return !n.noImportLayer && !isEntryClassFile(n.id);
}

export function isEntryClassFile(id: string): boolean {
  const p = id.replace(/\\/g, "/").toLowerCase();
  return (
    /(^|\/)tests?\//.test(p) || // backend/test/…
    /\.test\.(mjs|cjs|js|ts|tsx)$/.test(p) || // …/x.test.mjs ở bất kỳ đâu
    /(^|\/)scripts?\//.test(p) || // backend/scripts/… — điểm vào chạy tay/npm
    /(^|\/)hooks\//.test(p) || // docs/hooks/guard.cjs — host gọi lúc chạy
    /(^|\/)docs_template\//.test(p) || // tài sản bản mẫu, không thuộc cây import của repo
    /(^|\/)attic\/legacy-templates\//.test(p) || // the templates the sets replaced: reference only, nothing imports them
    /\.config\.(js|mjs|cjs|ts)$/.test(p) // eslint.config.js — công cụ đọc, không ai import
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
  // isolated_pct CHỈ tính trên node có LỚP CẠNH IMPORT (2026-08-21): ngôn ngữ mở rộng chưa có
  // parser import thì "0 cạnh" là giới hạn của phép đo, không phải bệnh của repo — tính cả
  // vào là mở thêm một ngôn ngữ đỏ oan một lần (đo: 29,4/30% trước khi mở).
  // …và KHÔNG tính lớp ĐIỂM VÀO (2026-09-02, user chốt): xem `isEntryClassFile`. Trước bản này
  // 65 file test + 17 script chiếm 82/88 "cô lập", tức cổng đo SỐ FILE TEST chứ không đo code chết.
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
      // Đỏ đòi ĐỦ HAI điều kiện: đủ NHIỀU (sàn đếm — xem `ISOLATED_MIN_COUNT`) VÀ vượt tỉ lệ.
      passed: isolated.length < ISOLATED_MIN_COUNT || isolatedPct <= FITNESS_GATES.isolatedPct,
      // 🔴 NÓI ĐÚNG THỨ NÓ ĐẾM (sửa 2026-09-02): câu cũ là "no intra-project edges" — SAI, và
      // chính nó làm audit đọc lệch. `fanIn/fanOut` chỉ dựng từ **lớp IMPORT**; hai lớp kia của
      // graph không được tính. Đo trên repo này: `imports` 445 cạnh ⇒ 88/272 cô lập (32,4%), mà
      // thêm `calls` (4.482 cạnh) vào là còn **6/272 (2,2%)**. Cố ý KHÔNG đếm `calls` — nó là cạnh
      // SUY LUẬN (name-match), để nó bịt miệng một tín hiệu code-chết là trái điều 13.
      // Và soi tay đủ 88 file: 65 test · 17 script · `platform/window.ts` (daemon SPAWN nó bằng
      // đường dẫn, không import) · 2 hook `guard.cjs` (host gọi lúc chạy) · 2 tài sản template ·
      // `eslint.config.js` ⇒ **0 code chết**. Tức con số này đang bị chi phối bởi SỐ FILE TEST,
      // nên nó chỉ đỏ thêm mỗi lần thêm test — xem `05_TODO` nếu muốn đổi định nghĩa (việc của user).
      detail:
        `${isolated.length}/${eligible.length} source file(s) with no IMPORT edge` +
        `${isolated.length ? `: ${isolated.slice(0, 5).map((n) => n.id).join(", ")}${isolated.length > 5 ? ", …" : ""}` : ""}` +
        ` · ${excluded.length} excluded as entry-class (test/script/hook/template/config) or without an import layer` +
        // Chỉ nói tới sàn khi nó THẬT SỰ đang cứu (tỉ lệ đã vượt trần mà số đếm chưa tới sàn).
        // Nói cả khi tỉ lệ vốn đã đạt thì đọc ra thành "cổng bị tắt", tức lại một câu lệch nghĩa.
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
// edits (HP điều 10), zemory never blocks.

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
  // Matcher dời ra `matchFileId` (2026-08-21) — `graph path` cần đúng cùng cách hiểu "khớp";
  // giữ hai bản là thế nào cũng lệch.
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

// ── Hấp thụ từ khảo sát Graphify 2026-08-21 (user chốt "2 hệ hỗ trợ nhau, mượn cái nó thắng"):
//    `path A B` lấp đúng lỗ tự nhận ở §1 plan 13 — "graph chưa trả lời được traceability đa-hop".
//    Thuần BFS trên cạnh ĐÃ CÓ, 0 dependency, 0 LLM (điều 6/13); Leiden/wiki cố ý KHÔNG mang theo.

/** Matcher file-id dùng chung (exact → suffix → basename) — MỘT nguồn cho impact lẫn path;
 *  hai bản matcher là hai cách hiểu "khớp" rồi thế nào cũng lệch (bài học nguồn-trùng). */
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
  /** false = cạnh gốc chiều ngược lại (BFS đi hai chiều — "liên quan" không có hướng, nhưng
   *  bước in ra phải nói thật cạnh thật trỏ chiều nào). */
  forward: boolean;
}

/** Đường NGẮN NHẤT giữa hai node qua bộ cạnh đã gộp (imports · calls · api …).
 *  BFS không hướng, tất định (cạnh duyệt theo thứ tự đầu vào); null = không nối được. */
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

/** Top "god node" theo tổng bậc (fan-in + fan-out) — bản xếp hạng cho fitness report;
 *  con số từng node vốn đã có, đây chỉ là BẢN IN người đọc nhanh được. */
export function topHubs(g: CodeGraph, n = 5): Array<{ id: string; fanIn: number; fanOut: number; slot?: string }> {
  return [...g.nodes]
    .sort((a, b) => b.fanIn + b.fanOut - (a.fanIn + a.fanOut))
    .slice(0, n)
    .map((x) => ({ id: x.id, fanIn: x.fanIn, fanOut: x.fanOut, slot: x.slot }));
}
