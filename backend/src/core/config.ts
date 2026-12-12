import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stripBom } from "../util/read-text.js";
import { toHostPath, toLocalPath } from "../util/hostpath.js"; import { wslOffline } from "../util/wsl-offline.js";
import type { Context, HarnessConfig, HarnessPaths } from "./types.js";
import { LEDGER_NAMES } from "../docs/harness-names.js";

/** Đường marker MẶC ĐỊNH khi tạo mới (nếp cũ — repo của chính zemory dùng nó).
 *  ĐỌC thì KHÔNG được dùng hằng này: hãy gọi `findMarker()`, vì marker có thể nằm
 *  ở `harness/` hoặc ở gốc (ADAPT v2 · N5). */
export const CONFIG_FILE = join("docs", ".harness.json");

/** Thang tìm marker tại MỘT thư mục, theo đúng thứ tự ưu tiên (ADAPT v2 · N5).
 *  ① `harness/` — mặc định v2, đo trên 23 repo lớn: 0/23 cấn tên.
 *  ② `docs/`    — nếp cũ 1.1.0. Đứng thứ hai để repo đang chạy KHÔNG phải sửa gì.
 *  ③ gốc repo   — dùng cho ca N4 (tên folder harness phải đổi vì bị chiếm); nội dung
 *     có thể chỉ là con trỏ `{"home": "<folder>"}`. Dot-entry ở gốc là khe cắm được
 *     96% mẫu repo chấp nhận, nên nó không cấn ai. */
export const MARKER_CANDIDATES = [
  join("harness", ".harness.json"),
  join("docs", ".harness.json"),
  ".harness.json",
] as const;

/**
 * Số hiệu bản zemory đang chạy — MỘT nguồn cho mọi bề mặt (`/ping`, UI, tem kênh chung).
 *
 * Trước đây `package.json` bị đọc rời ở hai chỗ; thêm chỗ thứ ba là đúng kiểu "nguồn trùng"
 * mà mặt ③ của `audit` gọi tên. `cli.ts` CỐ Ý giữ bản đọc riêng của nó: nó chạy trước mọi
 * import tĩnh để giữ lối tắt hook (~340ms → ~70ms), nhập module này vào đó là phá lối tắt.
 *
 * Fail-open: đọc hỏng ⇒ chuỗi rỗng, người gọi tự hiểu là "không tra được".
 */
export function appVersion(): string {
  try {
    const p = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "package.json");
    return (JSON.parse(readFileSync(p, "utf8")) as { version?: string }).version ?? "";
  } catch {
    return "";
  }
}

/**
 * Cổng daemon — CHỐT 4444 (plan 14 §3, user 2026-07-18), đổi được qua `ZEMORY_UI_PORT`.
 *
 * Ở đây chứ không ở `ui.ts` vì cùng lý lẽ với `appVersion()`: đây là **cấu hình mọi bề mặt
 * cần biết**, không phải nghiệp vụ của máy chủ HTTP. Đo 2026-08-28: `tools/index.ts` cần
 * biết cổng để hỏi daemon *"anh đang làm gì"*, mà nhập `ui.js` vào đó là kéo NGUYÊN máy chủ
 * (kèm scheduler · tray · autostart) vào tiến trình MCP stdio — thứ chỉ cần đọc một số.
 */
export const DEFAULT_UI_PORT = 4444;

export function uiPort(): number {
  const raw = Number(process.env.ZEMORY_UI_PORT);
  return Number.isInteger(raw) && raw > 0 && raw < 65536 ? raw : DEFAULT_UI_PORT;
}

/** Marker THẬT của một project root — đường tuyệt đối, hoặc null nếu chưa nối harness.
 *  Đây là phép thử "đã nối harness chưa" DUY NHẤT; đừng tự ghép `join(root, CONFIG_FILE)`
 *  ở chỗ khác, vì làm vậy là mù với hai bậc kia của thang. */
export function findMarker(projectRoot: string): string | null {
  if (wslOffline(projectRoot)) return null; for (const rel of MARKER_CANDIDATES) { // a stopped WSL distro blocks each check 70-90 s
    // the root rung inside a repo's own `docs/` or `harness/` folder is that repo's rung-1/2 marker seen from one level down,
    // not a project of its own - unless the folder is a git repo itself. Measured 2026-11-27: a command run in
    // `Zemory\docs\plan` climbed to `Zemory\docs`, took `docs/.harness.json` as a root marker, registered `…\Zemory\docs`, and
    // the daemon's repo-autoupdate then assembled kit 04 into `docs/` (AGENTS.md · .claude · scripts · docs/docs/…).
    if (rel === ".harness.json" && isRungFolder(projectRoot)) continue;
    // a host root is looked up where this process sees it - under a mount in the Docker container (util/hostpath.ts)
    const p = toLocalPath(join(projectRoot, rel));
    if (existsSync(p)) return p;
  }
  return null;
}

/** A folder named like a ladder rung (`docs` · `harness`) that is not a git repo of its own: its `.harness.json` belongs to
 *  the folder above (see findMarker). */
function isRungFolder(dir: string): boolean {
  const name = basename(dir).toLowerCase();
  return (name === "docs" || name === "harness") && !existsSync(toLocalPath(join(dir, ".git")));
}

/** Repo đã nối harness chưa (bất kể harness nằm ở đâu). */
export function isConnected(projectRoot: string): boolean {
  return findMarker(projectRoot) !== null;
}

/** ĐỌC + PARSE marker — MỘT hàm cho mọi người đọc "mềm" (fail-open trả null).
 *
 *  Vì sao phải gom: từng có 5 chỗ tự `JSON.parse(readFileSync(marker))` riêng
 *  (loadContext · foreignLayout · buildPolicy · projectProfile · doctor) — đúng lớp lỗi
 *  "5 bản norm", và cả 5 cùng ngã trên một ca Windows RẤT thật: PowerShell 5.1
 *  `Set-Content -Encoding utf8` ghi BOM (U+FEFF), `JSON.parse` ném ngay ký tự đầu. Hậu quả đo được
 *  trên fixture: buildPolicy nuốt lỗi im lặng ⇒ policy MẤT `protected`; harnessPathsAt
 *  rơi fallback ⇒ guard sinh nhầm chỗ. Sai-im-lặng, không ai biết mình đang mất gì.
 *  (`loadContext` KHÔNG dùng hàm này — nó phải NÉM TO khi marker hỏng, chỉ mượn bước
 *  lột BOM.) */
export function readMarker(projectRoot: string): { path: string; data: Record<string, unknown> } | null {
  const p = findMarker(projectRoot);
  if (!p) return null;
  try {
    const data: unknown = JSON.parse(stripBom(readFileSync(p, "utf8")));
    return data && typeof data === "object" ? { path: p, data: data as Record<string, unknown> } : null;
  } catch {
    return null;
  }
}


function assertConfig(value: unknown, markerRel: string): HarnessConfig {
  if (!value || typeof value !== "object") throw new Error(`Invalid ${markerRel}: expected an object.`);
  const config = value as Partial<HarnessConfig>;
  if (typeof config.docs !== "string" || !config.docs.trim()) {
    throw new Error(`Invalid ${markerRel}: docs must be a relative path.`);
  }
  // ADAPT v2 · N1/N2 — BỎ ràng buộc "docs phải nằm trong docs/" của bản 1.1.0.
  // Ràng buộc đó là lý do repo trỏ harness sang `harness/` bị `zemory doctor` trả
  // "not connected": tool hứa thích nghi mọi repo nhưng lại ép đúng một tên folder.
  // Thứ CẦN chặn là thoát ra ngoài gốc repo, và việc đó `resolveHarnessRel` lo.
  if (!config.adapters || typeof config.adapters !== "object") config.adapters = {};
  if (!config.thresholds || typeof config.thresholds !== "object") config.thresholds = {};
  // Structure profile: which standard validate/structure enforce (03_STRUCTURE).
  config.profile = config.profile === "non-app" ? "non-app" : "app";
  return config as HarnessConfig;
}

/** Canonical spelling of a project root, for use as an index key.
 *
 *  On Windows the case of the drive letter depends on how the shell entered the
 *  directory (`cd d:\x` vs `cd D:\x`), so process.cwd() hands back two different
 *  spellings of the SAME folder. Measured 2026-07-29: this repo's own doc index was
 *  split in two — 24 rows under `D:\Zyro\Tool\Zemory` and 15 stale duplicates under
 *  `d:\Zyro\Tool\Zemory` — so a project-scoped search saw only whichever half matched
 *  the casing of the moment. Upper-casing the drive letter is a safe canonical form
 *  (Windows drive letters are case-insensitive); the rest of the path is left alone,
 *  since folder names are meaningful and other platforms are case-sensitive. */
export function normalizeRoot(path: string): string {
  const abs = realOf(resolve(path));
  return process.platform === "win32" ? abs.replace(/^([a-z]):/, (_m, drive: string) => `${drive.toUpperCase()}:`) : abs;
}

/** The key the docs and changelog index stores a project under: the real place of the folder, spelled as the host names
 *  it (plan/30 §3e). Natively this is `normalizeRoot`; in the container `/host/workspace/…` becomes `D:\Workspace\…`, so
 *  the container reads and writes the rows the host wrote (measured 2026-11-04: `plan search` in the container asked
 *  with the mount path and found nothing in an index of 23 docs). Accepts a host or a local path. */
export function indexKey(root: string): string {
  return toHostPath(normalizeRoot(toLocalPath(root)));
}

/** A repo-relative path as the index stores it under `key`: with the separator of the host that owns the key, so the
 *  same file is one row whichever side indexed it. */
export function indexRel(key: string, rel: string): string {
  return /^[A-Za-z]:/.test(key) ? rel.replace(/\//g, "\\") : rel.replace(/\\/g, "/");
}

const realCache = new Map<string, string>();
/**
 * The real place of a path that exists: junctions and symlinks resolved (Struc_Disk_Data law 5 — one repo reached through a
 * link point and through its real place is ONE project, not two). A path that does not exist here (a host path read in the
 * container, a folder since moved) is kept as given; a result on a network share (`\\server\…`, a mapped drive) is not
 * taken, so a project opened from a mapped drive keeps the key it always had.
 */
function realOf(abs: string): string {
  const hit = realCache.get(abs);
  if (hit !== undefined) return hit;
  let out = abs;
  try {
    const r = realpathSync.native(abs);
    if (!/^\\\\/.test(r)) out = r;
  } catch {
    // not here: keep the path as given
  }
  if (realCache.size > 2000) realCache.clear();
  realCache.set(abs, out);
  return out;
}

/**
 * Chuẩn hoá CHỮ Ổ ĐĨA cho giá trị ghi vào `sessions.project_root` / `sessions.cwd` — KHÔNG `resolve`.
 *
 * Khác `normalizeRoot`: cột này chứa cả đường dẫn Windows (`d:\user\Project\Personal\Zemory`) lẫn TÊN
 * project của nguồn web (`Tarot study`) — `resolve("Tarot study")` sẽ biến tên thành một đường
 * dẫn tuyệt đối vô nghĩa. Nên chỉ đụng đúng mẫu `<chữ>:\` hoặc `<chữ>:/`; mọi giá trị khác trả
 * nguyên. Vì sao cần (đo 2026-08-29): fix `[2026-07-29d]` chắn ở sổ docs/project nhưng đường nạp
 * transcript vẫn ghi cwd thô ⇒ **79 phiên `d:\…` + 172 `cwd`** chẻ đôi nhóm project trên UI/digest,
 * và vẫn sinh mới mỗi ngày. Không phụ thuộc platform: bundle từ máy Windows merge trên máy khác
 * cũng phải ra cùng một khoá.
 */
export function canonProjectRoot<T extends string | null | undefined>(v: T): T {
  if (typeof v !== "string") return v;
  return v.replace(/^([a-z]):(?=[\\/])/, (_m, d: string) => `${d.toUpperCase()}:`) as T;
}

/**
 * KHOÁ SO SÁNH của một đường dẫn project — MỘT bản duy nhất cho cả hệ.
 *
 * Khác `normalizeRoot` (trả về dạng CHUẨN để GHI vào index): hàm này trả về khoá để SO,
 * nên nó nắn thêm ba thứ mà việc so hay vấp: dấu phân cách (`/` ↔ `\`), gạch cuối, và
 * hoa/thường trên Windows (hệ tệp không phân biệt).
 *
 * Vì sao phải gom (audit 2026-08-02 — F4): repo từng có **5 bản** tự chế —
 * `projects.ts::key` · `mergeprojects.ts::key` · `search.ts::norm` · `recall.ts::norm` ·
 * `graph-memory.ts::norm` — và chúng ĐÃ LỆCH NHAU: hai bản `norm` không cắt gạch cuối, bản
 * graph đổi ngược `\`→`/`. Hệ quả đo được: `D:\X\` khớp qua `key()` nhưng TRƯỢT qua `norm()`
 * của recall — cùng một thư mục, hai câu trả lời. Một sự thật thì phải có một hàm.
 *
 * In the container (ZEMORY_PATH_MAP set) the key is the HOST spelling: the store keeps `D:\Workspace\…` while a command
 * run here names the repo `/host/workspace/…` (measured 2026-11-04: `memory search` scoped to this project found 0 hits
 * that `--all` found in the same project). A drive-letter path is never `resolve`d on Linux (it would be read as a
 * relative name); it compares case-insensitively like on Windows.
 */
export function projectKey(path: string): string {
  if (process.env.ZEMORY_PATH_MAP) {
    const direct = toHostPath(path);
    const host = /^[A-Za-z]:/.test(direct) ? direct : toHostPath(realOf(resolve(path)));
    const key = host.replace(/\//g, "\\").replace(/[\\/]+$/, "");
    return /^[A-Za-z]:/.test(key) || process.platform === "win32" ? key.toLowerCase() : key;
  }
  const abs = realOf(resolve(path)).replace(/\//g, "\\").replace(/[\\/]+$/, "");
  return process.platform === "win32" ? abs.toLowerCase() : abs;
}

/** Walk up from `start` to find the nearest project root — thư mục MANG marker,
 *  bất kể marker nằm ở bậc nào của thang N5. */
export function findProjectRoot(start: string = process.cwd()): string | null {
  let dir = normalizeRoot(start);
  const ceilings = projectCeilings();
  while (true) {
    if (findMarker(dir)) return dir;
    // STOP at a repo boundary: a folder with `.git` and no harness marker is the root of a repo not yet
    // wired to a harness — never climb to the folder above and take its marker. Climbing made a repo that
    // sits inside another repo's folder be checked against the standard of the folder that holds it.
    // Measured 2026-09-19: zemory lost its marker (gitignored, gone after a `reset --hard`), so every
    // command and the daemon's start-up checks resolved to the marker of `…/Tools/` and scanned 10k files
    // of every sibling project — `validate` took 123 s, and runCheck at start-up blocked the daemon's
    // event loop (the app opened blank and slow).
    if (existsSync(join(dir, ".git"))) return null;
    const parent = dirname(dir);
    if (parent === dir || ceilings.has(parent.toLowerCase())) return null;
    dir = parent;
  }
}

/**
 * Folders the climb never enters, like git's GIT_CEILING_DIRECTORIES: `ZEMORY_PROJECT_CEILING`, a path-delimiter list. The
 * test runner sets it to its run folder inside this repo (slot Data_099_Tmp, user 02/11) - without it a fixture project in
 * `data/tmp/…` climbed into this repo and took its marker (measured 2026-10-29: 31 of 61 paths-* cases red).
 */
export function projectCeilings(): Set<string> {
  return new Set((process.env.ZEMORY_PROJECT_CEILING ?? "").split(delimiter).filter(Boolean).map((p) => normalizeRoot(p).toLowerCase()));
}

/** The project root for the current directory, falling back to the directory itself
 *  when there is no harness above it — always canonical, so what callers look up in
 *  the index matches what was written into it. */
export function currentProjectRoot(): string {
  return findProjectRoot() ?? normalizeRoot(process.cwd());
}

/**
 * Which project a MACHINE-level surface (the daemon) should report on.
 *
 * A CLI command is cwd-bound on purpose — cwd is the user saying which repo to write to. The daemon
 * is not: Startup launches it with the working directory Windows hands out, so `currentProjectRoot()`
 * resolves to `C:\WINDOWS\System32` and every per-project surface answers about a folder that is not
 * a project (measured 2026-09-09: `/status` `connected:false`, Features "Harness files 0/6" from the
 * not-connected branch of status.ts, validate Off — and "Recheck all" re-ran the same wrong root, so
 * it could never clear them).
 *
 * `here` WINS whenever it is a real project, so `zemory ui` from another repo still reports on that
 * repo. `own` (the repo this build runs from) is used only as a fallback, and only when it too is a
 * connected project — the point is to stop answering about a non-project, never to invent a root.
 * Dependency injected so the decision is testable without a filesystem.
 */
export function daemonProjectRoot(here: string, own: string, connected: (p: string) => boolean): string {
  if (connected(here)) return here;
  return connected(own) ? own : here;
}

/** Load the project context (config + resolved docs dir) from a project root. */
export function loadContext(rootIn: string): Context {
  // every file is opened at the local path; the host path is kept for the store (plan/30 §3e) - one path natively
  const projectRoot = toLocalPath(rootIn);
  const hostRoot = toHostPath(projectRoot);
  const markerPath = findMarker(projectRoot) ?? join(projectRoot, CONFIG_FILE);
  const markerRel = relative(projectRoot, markerPath).replace(/\\/g, "/");
  let raw: unknown;
  try {
    raw = JSON.parse(stripBom(readFileSync(markerPath, "utf8")));
  } catch (error) {
    throw new Error(
      `Invalid ${markerRel}: ${error instanceof Error ? error.message : "cannot read config"}`,
      { cause: error },
    );
  }
  // Bậc ③ của thang N5: marker ở gốc có thể chỉ là CON TRỎ `{"home": "<folder>"}` —
  // dùng khi tên folder harness mặc định bị repo chiếm (N4). Đi theo con trỏ đúng MỘT
  // bước; con trỏ trỏ tới con trỏ là vòng lặp không ai cần, nên không đuổi tiếp.
  const pointer = (raw as { home?: unknown } | null)?.home;
  if (typeof pointer === "string" && pointer.trim()) {
    const homeMarker = join(resolveHarnessRel(projectRoot, pointer), ".harness.json");
    if (existsSync(homeMarker)) {
      try {
        raw = JSON.parse(stripBom(readFileSync(homeMarker, "utf8")));
      } catch (error) {
        throw new Error(
          `Invalid ${relative(projectRoot, homeMarker).replace(/\\/g, "/")} (trỏ tới từ ${markerRel}): ` +
            `${error instanceof Error ? error.message : "cannot read config"}`,
          { cause: error },
        );
      }
    }
  }
  const config = assertConfig(raw, markerRel);
  return {
    projectRoot,
    hostRoot,
    docsDir: resolve(projectRoot, config.docs),
    config,
    log: (msg) => console.log(msg),
  };
}

/** Phân giải một đường của harness, CHẶN thoát ra ngoài gốc repo.
 *  Đây là ràng buộc còn lại sau khi bỏ luật "phải nằm trong docs/": harness được đặt ở
 *  đâu trong repo cũng được, nhưng không được trỏ ra ngoài cây repo. */
function resolveHarnessRel(projectRoot: string, rel: string): string {
  const abs = resolve(projectRoot, rel);
  const out = relative(projectRoot, abs);
  if (out.startsWith("..") || isAbsolute(out)) {
    throw new Error(`Invalid harness path "${rel}": phải nằm trong cây project.`);
  }
  return abs;
}

/**
 * MỌI đường của harness — MỘT hàm, MỘT sự thật (ADAPT v2 · N2).
 *
 * Trước v2, `docs/agent` · `docs/plan` · `.claude/skills` là literal nằm rải ở ≥6 module
 * (đo lúc viết hàm này: 147 chỗ / 37 file). Mỗi bản sao là một cơ hội lệch — đúng bài học
 * `projectKey` đã trả giá: *"5 bản norm đã lệch nhau — một sự thật thì phải có một hàm"*.
 *
 * Suy diễn giữ NGUYÊN nếp cũ khi marker không khai `paths`: `plan` là anh em cạnh `agent`,
 * `archive` nằm trong `agent`. Nhờ vậy repo đang chạy chuẩn 1.1.0 không phải sửa một chữ.
 */
/** Bảng đường harness của một repo, chỉ từ đường gốc — cho chỗ gọi không cầm `Context`
 *  (gate, checks, graph). FAIL-OPEN (điều 9): repo chưa nối hoặc marker hỏng ⇒ trả bộ mặc
 *  định theo nếp cũ, để cổng vẫn chạy được chứ không ném giữa chừng. */
export function harnessPathsAt(projectRoot: string): HarnessPaths {
  try {
    return harnessPaths(loadContext(projectRoot));
  } catch {
    // Repo chưa nối / marker hỏng ⇒ vẫn đi qua CHÍNH harnessPaths() với context mặc định
    // nếp cũ — KHÔNG chép tay bộ đường ở đây. Bản đầu của hàm này chép tay 5 đường và đó
    // đúng là lớp lỗi "5 bản norm đã lệch nhau" (audit F4): đổi mặc định trong
    // harnessPaths() là bản chép quên theo, mà fallback thì không test nào soi thường xuyên.
    const local = toLocalPath(projectRoot);
    return harnessPaths({
      projectRoot: local,
      hostRoot: toHostPath(local),
      docsDir: join(local, "docs", "agent"),
      config: { docs: join("docs", "agent"), adapters: {}, thresholds: {} },
      log: () => {},
    });
  }
}

/** The harness archive (plan/28 §0q, user 2026-10-18): `docs/archive/`, beside the harness folder, not inside it — it is
 *  history reached by search, never read at session start. A repo not yet moved still has `<agent>/archive/`: read there
 *  until sync moves it (the fallback goes once every repo on the board is moved). */
export function archiveDirOf(agent: string): string {
  const now = join(dirname(agent), "archive");
  const old = join(agent, "archive");
  return !existsSync(now) && existsSync(old) ? old : now;
}

export function harnessPaths(ctx: Context): HarnessPaths {
  const p = ctx.config.paths ?? {};
  const rel = (v: string | undefined, fallback: string): string =>
    resolveHarnessRel(ctx.projectRoot, v?.trim() ? v : fallback);
  const agent = p.agent?.trim() ? resolveHarnessRel(ctx.projectRoot, p.agent) : ctx.docsDir;
  return {
    agent,
    plan: p.plan?.trim() ? resolveHarnessRel(ctx.projectRoot, p.plan) : join(dirname(agent), "plan"),
    archive: p.archive?.trim() ? resolveHarnessRel(ctx.projectRoot, p.archive) : archiveDirOf(agent),
    skills: rel(p.skills, join(".claude", "skills")),
    entries: (p.entries?.length ? p.entries : ["AGENTS.md", "CLAUDE.md"]).map((e) =>
      resolveHarnessRel(ctx.projectRoot, e),
    ),
    todo: ledgerFile(agent, "todo"),
    changes: ledgerFile(agent, "changes"),
  };
}

/** A ledger file of a harness folder: the current name when it is there or when no older name is (so a new file gets the
 *  current name), else the older name the repo still has (plan/28 §0q). */
export function ledgerFile(agentDir: string, kind: keyof typeof LEDGER_NAMES): string {
  const names = LEDGER_NAMES[kind];
  for (const n of names) if (existsSync(join(agentDir, n))) return join(agentDir, n);
  return join(agentDir, names[0]);
}
