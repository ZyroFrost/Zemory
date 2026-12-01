// Persistent global settings (~/.zemory/config.json) — small toggles the UI can
// flip and that every fresh CLI process reads. Local-only JSON; fail-open to
// defaults if missing/corrupt. The env var still wins as an explicit override.

import { mkdirSync, readFileSync } from "node:fs";
import { writeJsonAtomic } from "../util/fs-atomic.js";
import { dirname, join } from "node:path";
import { currentMemoryDir } from "../memory/db.js";
import { toLocalPath } from "../util/hostpath.js";

// Resolved per call (not a module const) so a `memory relocate` mid-process makes
// every subsequent read/write hit the config.json that moved with the data dir.
function configPath(): string {
  return join(currentMemoryDir(), "config.json");
}

/** A provenance lane selector. Fields left undefined act as wildcards, so
 *  `{origin:'web'}` matches every web session and `{origin:'local',host:'X',
 *  source:'codex'}` matches exactly one agent on one machine. Used to EXCLUDE
 *  "shared" lanes from sync/recall without deleting anything. */
export interface ScopeLane {
  origin?: string;
  host?: string;
  source?: string;
  /** v24 — the ACCOUNT SLOT of a web source. Conversations belong to an ACCOUNT rather than to a platform, so
   *  one platform can hold several child lanes; without this dimension a per-account tick box filters
   *  nothing (user asked for it 2026-08-28). NULL in the store (an older session) => the lane is unknown. */
  account?: string;
}

interface ZConfig {
  hybrid?: boolean;
  rerank?: boolean;
  scope?: boolean;
  drive?: string;
  /** UI language: 'vi' (default) | 'en'. */
  lang?: string;
  scopeExclude?: ScopeLane[];
  /** UI UI layout (panel sizes / resize positions) — persisted so a reopen
   *  restores exactly what the user dragged (localStorage resets per random port). */
  ui?: Record<string, unknown>;
  /** Khung cửa sổ lần trước: vị trí · kích thước · có đang phóng to không.
   *  Mở lại phải ra ĐÚNG chỗ cũ — mở full thì lần sau full, để ở góc nào thì lần sau ở đó
   *  (user chốt 2026-09-17). Lưu ở đây chứ không phải localStorage: cổng daemon đổi thì
   *  localStorage mất, mà khung cửa sổ là thứ người ta chỉnh một lần rồi muốn nó nằm yên. */
  windowBox?: { x: number; y: number; w: number; h: number; max: boolean };
  /** Kênh Drive đang bật hay tắt. TÁCH khỏi `drive` (đường dẫn) để tắt kênh không làm mất đường. */
  driveOn?: boolean;
  /** Start zemory when the OS starts (plan 14 §6.B). Default false. */
  autostart?: boolean;
  /** Auto-sync the memory via the Drive bundle when data drifts (plan 14 §3b).
   *  Default false — it moves data off the machine, so it stays opt-in. */
  autosync?: boolean;
  /** The daemon syncs every linked repo behind HS by itself (jobs/repo-autoupdate.ts); default on (user 24/11). */
  autoRepoUpdate?: boolean;
  /** Idle background scheduler (scan → embed → digest) while the daemon runs
   *  (plan 14 §6.B). Default true — this is the "it just keeps itself current" bit. */
  scheduler?: boolean;
  /** % cửa sổ context mà hook nhắc chốt sổ. Mặc định 95, kẹp [50,99]. */
  contextWarnPercent?: number;
  /** Realtime capture: nạp phiên vào GM sau MỖI lượt trả lời (Stop hook của host).
   *  Default true — đây là đường nạp CHÍNH; scheduler chỉ còn là lưới bù. */
  realtime?: boolean;
  /** How DEEP a cross-machine sync carries (plan 08 §7). "lean" = source rows
   *  only (default, ~74% smaller); "full" = whole-DB snapshot incl. derived
   *  layers (disaster-restore copy). */
  syncLevel?: SyncLevel;
  /** L3: chở blob đính kèm trong bundle sync (mặc định TẮT — xem getSyncAttachments). */
  syncAttachments?: boolean;
  /** Chip cập nhật có KIỂM các repo khác trong registry còn khớp chuẩn không (mặc định có). Tắt ⇒ chip chỉ báo
   *  bản zemory mới trên kênh chung — cho máy chỉ dùng zemory làm bộ nhớ, không quản chuẩn repo (user 2026-08-29). */
  repoStdCheck?: boolean;
  /** plan/21 §5.7 — watch dead paths across linked repos (row · chip · badge · daemon sweep). Default ON. */
  pathsWatch?: boolean;
  /** Đã HỎI người dùng về lối tắt (Start Menu + Desktop) lúc cài chưa. Chỉ là "đã hỏi", KHÔNG phải
   *  "đã tạo" — hỏi rồi mà chọn KHÔNG thì vẫn không được hỏi lại. Cờ này là thứ duy nhất giữ cho
   *  lời mời lúc cài khỏi thành một lời nhắc lải nhải. */
  shortcutPrompted?: boolean;
  /** plan/24 §5 — peer-to-peer channel. NHẬN qua kênh p2p; bật được cùng lúc với Drive. Default OFF. */
  p2pEnabled?: boolean;
  /** plan/24 §5 — đích GHI, đúng MỘT tại một thời điểm (hai kẻ ghi đã hỏng kho hai lần, HP điều 11). */
  syncTransport?: "drive" | "p2p";
  /**
   * plan/24 §5 — device ID của máy đã ghép đôi. Rỗng ⇒ không nhận ai.
   *
   * 🔄 **Nâng lên BẢN GHI 2026-09-23** (`plan/24 §9.2`): mỗi cặp ghép mang thêm CHIỀU đồng bộ
   * của lớp mirror thư mục. Hai dạng cùng đọc được — chuỗi trần là cặp ghép đời trước, hiểu là
   * `two-way` (mặc định). Giữ được cả hai dạng là điều kiện để `p2pPeers` KHÔNG phải một
   * migration: cấu hình cũ chạy y nguyên, và `getP2pPeers()` vẫn trả về đúng danh sách ID như
   * trước nên 15 chỗ gọi không đổi một chữ.
   */
  p2pPeers?: Array<string | PeerRecord>;
  p2pPeerAddrs?: Record<string, string[]>;
  /** plan/24 §9 — lượt nối GẦN NHẤT với từng máy: `{ at, via, ok }`. Xem getPeerLastSync. */
  p2pPeerLastSync?: Record<string, { at?: string; via?: string; ok?: boolean; error?: string }>;
  /** Tên máy đã ghép theo vân tay — xem `getPeerNames`. */
  p2pPeerNames?: Record<string, string>;
  /** 02-61 Do 6 — xem getMainMachine. */
  mainMachine?: string;
  /** plan/24 §5 — cổng lớp kênh nghe. */
  p2pPort?: number;
  /** plan/24 §9.6b — tự duyệt hàng chờ hai chiều — xem getMirrorAuto. */
  mirrorAuto?: { mode?: string; machine?: string };
  /** Lịch tự sync — xem getAutosyncSchedule. */
  autosyncSchedule?: { mode?: string; everyMin?: number; times?: string[] };
  /** Tự kiểm lại màn Tính năng theo chu kỳ — xem getChecksAuto. */
  checksAuto?: { on?: boolean; everyMin?: number };
  /** Root "chưa liên kết" người dùng bảo BỎ QUA (không đưa lên danh sách chọn). Chỉ là bộ lọc của danh sách —
   *  phiên vẫn trong kho, vẫn recall/sync. Khôi phục được từ nhóm "Đã bỏ qua" (user chốt 2026-08-29). */
  ignoredRoots?: string[];
  /** Mốc tự sync gần nhất (ms epoch) — xem getAutosyncLastAt. */
  autosyncLastAt?: number;
  /** Mốc lượt ĐỐI CHIẾU KÊNH gần nhất (ms epoch) — xem getVecReconcileLastAt. */
  vecReconcileLastAt?: number;
  /** Mốc lượt tự sync ĐANG chạy (ms epoch), xoá khi có kết cục — xem getAutosyncRunAt. */
  autosyncRunAt?: number | null;
  /** Kết cục lượt tự sync GẦN NHẤT — xem getAutosyncLastResult. */
  autosyncLastResult?: { at: string; ok: boolean; kind?: string; detail?: string };
  /** Kết quả kiểm đăng nhập gần nhất của từng nền web — xem getWebAuth. */
  webAuth?: Record<string, { ok: boolean; at: string; who?: string }>;
  /**
   * Kết cục lượt KÉO gần nhất của từng lane web — xem getWebPull.
   *
   * Tách khỏi `webAuth` vì đây là hai sự thật khác nhau: *"đăng nhập còn sống không"* và
   * *"lượt kéo vừa rồi ra sao"*. Gộp lại thì không phân biệt nổi **chưa bao giờ chạy** với
   * **chạy rồi và hỏng** — mà đó đúng là hai thứ người dùng cần đọc khác nhau.
   */
  webPull?: Record<string, { at: string; ok: boolean; status: string; pulled?: number; error?: string }>;
  /** Tên các tool mà tin `tool_use` của chúng ĐƯỢC nhúng vector — xem getEmbedTools. */
  embedTools?: string[];
  /** Embedding paused on this machine — see getEmbedPaused. */
  embedPaused?: { reason: string; at: string };
  /** Search-query dtype on this machine, apart from the index's (see getQueryDtype). */
  queryDtype?: string;
  /** The root of this machine's data tree (Struc_Disk_Data), as the host names it — see getTreeRoot. */
  treeRoot?: string;
}

/**
 * The root of this machine's data tree (Struc_Disk_Data §Tree root): a drive root (`D:\`), a folder, or a cloud folder
 * such as `%OneDrive%\` when the owner keeps everything there. The slots below the root are the same everywhere; only the
 * root is per machine. Empty = not declared, and `conform --layout` then needs the root on the command line.
 * The host's path is kept; readers translate it at their own door (the container sees it through the data-root mount).
 */
export function getTreeRoot(): string {
  return getTreeRoots()[0] ?? "";
}

/**
 * Every root of this machine's tree: a machine whose tree spans several drives declares each (`D:\;F:\;H:\` -
 * Struc_Disk_Data §One logical tree: every storage place holds the whole tree). PC 01/12: one root per machine left F:\
 * and H:\ unjudged. `;` separates, as in PATH; the layout door reads the same key.
 */
export function getTreeRoots(): string[] {
  const v = read().treeRoot;
  return typeof v === "string" ? splitRoots(v) : [];
}

export function splitRoots(v: string): string[] {
  return [...new Set(v.split(";").map((s) => s.trim()).filter(Boolean))];
}

export function setTreeRoot(path: string | string[]): void {
  const c = read();
  const roots = Array.isArray(path) ? path.flatMap(splitRoots) : splitRoots(path);
  if (roots.length) c.treeRoot = roots.join(";");
  else delete c.treeRoot;
  write(c);
}

/**
 * Lớp tin TOOL nào được nhúng vector, MẶC ĐỊNH — phạm vi này là kết quả ĐO, không phải
 * phỏng đoán: nó phủ đủ 14/14 nhãn `tool_use` của corpus và đưa lớp đó từ **0% lên 21%@10**
 * (`06_CHANGES [2026-08-11f]`). Các tool còn lại (`Read` · `Grep` · `TodoWrite` · `Glob`…)
 * CỐ Ý đứng ngoài: 29% lớp này dưới 200 ký tự — đường dẫn, pattern, tham số — tức token
 * literal mà FTS word khớp tốt hơn, nhúng một đường dẫn thành 768 chiều gần như vô nghĩa
 * (`plan/17 §3.2`). Thêm chúng vào là ~19.600 tin ≈ nhiều giờ máy cho phần rẻ nhất.
 */
export const EMBED_TOOLS_DEFAULT = ["Edit", "Write", "Bash", "PowerShell", "Artifact"];

/** Cross-machine sync depth (plan 08 §7).
 *  • "lean" — source rows only (sessions/messages/known_stores); the receiver
 *    rebuilds FTS + re-embeds. This is the default and the lean bundle (~74%
 *    smaller). Maps to the "rows" bundle payload.
 *  • "full" — a byte-for-byte snapshot of the whole DB (ships every derived
 *    layer). A disaster-restore copy; much larger. Maps to the "full" payload. */
export type SyncLevel = "lean" | "full";

function read(): ZConfig {
  try {
    return JSON.parse(readFileSync(configPath(), "utf8")) as ZConfig;
  } catch {
    return {};
  }
}

function write(c: ZConfig): void {
  const path = configPath();
  mkdirSync(dirname(path), { recursive: true });
  writeJsonAtomic(path, c);
}

/**
 * Phạm vi nhúng lớp tool — LƯU TRONG CONFIG, không phải biến môi trường.
 *
 * 🔴 Vì sao phải đổi (đo 2026-08-12): phạm vi này từng CHỈ sống ở `ZEMORY_EMBED_TOOLS`, tức
 * nó chết theo cửa sổ terminal đã gõ lệnh. Job 11/08 chạy với biến đó và phủ 100%; nhưng
 * daemon + scheduler + hook chạy KHÔNG có biến ⇒ mọi tin tool sinh ra sau đó không ai nhặt.
 * Đo được nhịp rò: **72 tin lúc 10h → 146 tin lúc 11h30 ≈ 50 tin/giờ** trôi ra ngoài lớp
 * vector. Và vì `vectorRemaining()` đếm bằng CHÍNH bộ lọc này, chúng không xuất hiện trong
 * bất kỳ con số nào — `/memory-status` vẫn báo `remaining 0`. Một lớp tự teo, không cổng nào
 * kêu, đúng kiểu hỏng lặng mà `02_RULES` cấm.
 *
 * Nằm trong config thì MỌI tiến trình đọc được: một lần chỉnh là scheduler tự lo từ đó về sau.
 * Biến môi trường VẪN thắng khi có mặt (đường thử nghiệm một lần, không ghi vào config).
 */
export function getEmbedTools(): string[] {
  const v = read().embedTools;
  return Array.isArray(v) ? v : EMBED_TOOLS_DEFAULT;
}

export function setEmbedTools(names: string[]): void {
  const c = read();
  c.embedTools = names;
  write(c);
}

/**
 * Embedding paused on THIS machine (`zemory memory embed --pause <reason>` / `--resume`). While set, no path embeds:
 * the fast lane, the maintain chain and `memory embed` all stop at `embedPending`. Messages still sync without vectors -
 * the send lane never waits for a vector - so the other machine keeps receiving everything.
 *
 * Why it exists: an index being replaced (one machine moved to a new profile, this one still on the old) makes every
 * vector this machine writes a vector the other refuses and this one drops at the swap. Stopping the old model is the
 * only way to stop that waste; turning the channel off would stop the messages too.
 */
export function getEmbedPaused(): { reason: string; at: string } | null {
  const v = read().embedPaused;
  return v && typeof v.reason === "string" ? v : null;
}

export function setEmbedPaused(reason: string | null): void {
  const c = read();
  if (reason) c.embedPaused = { reason, at: new Date().toISOString() };
  else delete c.embedPaused;
  write(c);
}

/**
 * Dtype for SEARCH QUERIES on THIS machine, apart from the index's dtype (`zemory memory embed --query-dtype q4|off`).
 * Null = the query uses the index's dtype (the default everywhere).
 *
 * Why it exists (2026-11-18): the shared index is Gemma 2 fp32 - the home PC embeds it - and the laptop runs in a 2 GB WSL
 * VM where the fp32 model (954 MB peak) chokes it. Measured on 40 real queries against 240 GM messages: q4 queries over
 * fp32 documents MRR 0.552 vs fp32 over fp32 0.557, #1 18/40 both, top-10 28 vs 29/40, at 522 MB peak. The laptop stops
 * embedding documents (the PC does, vectors arrive in packages) and only encodes its queries in q4.
 */
export function getQueryDtype(): string | null {
  const v = read().queryDtype;
  return typeof v === "string" && v ? v : null;
}

export function setQueryDtype(dtype: string | null): void {
  const c = read();
  if (dtype) c.queryDtype = dtype;
  else delete c.queryDtype;
  write(c);
}

/** Khung cửa sổ lần trước — `null` nghĩa là chưa từng lưu (lần đầu chạy). */
export function getWindowBox(): { x: number; y: number; w: number; h: number; max: boolean } | null {
  const b = read().windowBox;
  if (!b || typeof b.w !== "number" || typeof b.h !== "number") return null;
  // Khung vô lý (cửa sổ thu nhỏ hết cỡ, hoặc số rác) thì coi như CHƯA CÓ — thà mở mặc định
  // còn hơn mở một cửa sổ 1×1 mà người dùng không tìm thấy.
  if (b.w < 320 || b.h < 240) return null;
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h), max: !!b.max };
}

export function setWindowBox(b: { x: number; y: number; w: number; h: number; max: boolean }): void {
  const c = read();
  c.windowBox = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h), max: !!b.max };
  write(c);
}

/** Hybrid recall on? Default true (benchmark gate passed). */
export function getHybridSetting(): boolean {
  return read().hybrid ?? true;
}

export function setHybridSetting(on: boolean): void {
  const c = read();
  c.hybrid = on;
  write(c);
}

/**
 * Cross-encoder rerank on? **MẶC ĐỊNH TẮT** — `plan/05 §4.E` chốt rerank là *opt-in*, bật
 * qua nút UI / `ZEMORY_RERANK=1` / `--rerank`; và HP điều 12 cấm bật mặc định một lớp chưa
 * qua gate thắng net.
 *
 * Trước đây hàm này trả `?? true` với lý do "UI defaults all filters on" — cái giá đo được
 * 2026-07-28 trên corpus thật: **rerank=false 4.616 ms · rerank=true 29.304 ms (6,3×)**.
 * Đợt 07-26 đã bắt đúng triệu chứng nhưng chỉ vá GIÁ TRỊ trong `config.json`; khi file đó
 * rỗng thì mặc định lại bật lên và recall lại 23–29 s. Sửa đúng chỗ là ở đây.
 */
export function getRerankSetting(): boolean {
  return read().rerank === true;
}

export function setRerankSetting(on: boolean): void {
  const c = read();
  c.rerank = on;
  write(c);
}

/** Recall scope = all projects? Default true (memory is global); persisted. */
export function getScopeSetting(): boolean {
  return read().scope ?? true;
}

// `setScopeSetting` GỠ 2026-09-09 (audit mặt ③): không một lời gọi nào, kể cả test. Nó mất người
// gọi khi route `/set-scope` bị xoá ở 2.15.1 (FE dùng `/set-scope-exclude`); từ đó cờ `scope` chỉ
// còn ĐỌC (`getScopeSetting` → payload `/memory-status`). Giữ một setter không ai với tới được là
// giữ một lời hứa sai: đọc code tưởng cờ này chỉnh được, mà thực tế không có đường nào chỉnh.

/** Start-with-OS toggle (the config flag; the actual OS hook is in autostart.ts). */
export function getAutostart(): boolean {
  return read().autostart ?? false;
}
export function setAutostartSetting(on: boolean): void {
  const c = read();
  c.autostart = on;
  write(c);
}

/** Auto-sync the memory via Drive when data drifts (plan 14 §3b). Opt-in. */
export function getAutoRepoUpdate(): boolean {
  return read().autoRepoUpdate !== false;
}
export function setAutoRepoUpdate(on: boolean): void {
  const c = read();
  c.autoRepoUpdate = on;
  write(c);
}
export function getAutosync(): boolean {
  return read().autosync ?? false;
}
export function setAutosyncSetting(on: boolean): void {
  const c = read();
  c.autosync = on;
  write(c);
}

/**
 * Realtime capture — nạp phiên vào GM sau MỖI lượt trả lời (Stop hook), thay vì chờ nhịp nền.
 *
 * Mặc định BẬT (user chốt 2026-08-02: *"mỗi 1 mes phải tự đưa lên luôn mới đúng"*). Rẻ hơn
 * poll chứ không đắt hơn: hook trả chi phí theo CÔNG VIỆC (không tin = 0 chạy, có tin = <1s
 * cho MỘT file), còn nhịp 10' trả theo THỜI GIAN (6 lần scan/giờ kể cả máy rảnh, 1,8–7s/lần).
 * Cờ này chỉ là Ý ĐỊNH của user; thứ thực sự làm việc là hook trong settings của host, nên
 * `setRealtimeSetting` phải kéo theo install/uninstall (xem ui.ts `/set-realtime`).
 */
export function getRealtime(): boolean {
  return read().realtime ?? true;
}
export function setRealtimeSetting(on: boolean): void {
  const c = read();
  c.realtime = on;
  write(c);
}

/** Idle background scheduler (scan/embed/digest). Default ON. */
export function getScheduler(): boolean {
  return read().scheduler ?? true;
}
export function setSchedulerSetting(on: boolean): void {
  const c = read();
  c.scheduler = on;
  write(c);
}

/** Mặc định ngưỡng cảnh báo context (%). Xem `getContextWarnPercent`. */
const CONTEXT_WARN_PERCENT_DEFAULT = 95;

/**
 * Ngưỡng % cửa sổ context mà hook `UserPromptSubmit` chốt sổ + nhắc MỘT lần.
 *
 * Trước đây là hằng `WARN_AT_PERCENT` chôn trong `capture-hook.ts` với lý do "chưa ai xin
 * thì đừng phơi ra". Nay phơi vì cùng một ngưỡng KHÔNG hợp cho mọi cửa sổ: ở 200k thì 95%
 * còn chừa ~10k token để chốt việc, ở 1M thì 95% chừa 50k — mà ở 200k, 95% có khi đã trễ.
 * Kẹp trong [50, 99]: dưới 50 là nhắc suốt ngày (thành tiếng ồn, rồi bị bỏ qua), từ 100 trở
 * lên là không bao giờ kịp nhắc.
 */
export function getContextWarnPercent(): number {
  const raw = read().contextWarnPercent;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return CONTEXT_WARN_PERCENT_DEFAULT;
  return Math.min(99, Math.max(50, Math.round(raw)));
}
export function setContextWarnPercent(percent: number): void {
  const c = read();
  c.contextWarnPercent = Math.min(99, Math.max(50, Math.round(percent)));
  write(c);
}

/** Cross-machine sync depth (plan 08 §7). Default "lean" (the ~74%-smaller
 *  rows bundle); "full" ships the whole-DB snapshot for disaster restore. */
export function getSyncLevel(): SyncLevel {
  return read().syncLevel === "full" ? "full" : "lean";
}
export function setSyncLevel(level: SyncLevel): void {
  const c = read();
  c.syncLevel = level === "full" ? "full" : "lean";
  write(c);
}

/**
 * L3 (plan 08 §7 bước ③) — có chở ẢNH/FILE đính kèm trong bundle sync không.
 *
 * MẶC ĐỊNH TẮT, và cố ý: bundle lean vừa cắt được −74%, thả 54 MB blob vào là xoá phần
 * lớn lợi ích đó. Nên đây là CÔNG TẮC theo máy (user chốt 2026-07-28: *"dạng check có lấy
 * hay không, giống setting đang có"*) — máy nào cần ảnh xuyên máy thì tự bật.
 */
export function getSyncAttachments(): boolean {
  return read().syncAttachments === true;
}
export function setSyncAttachments(on: boolean): void {
  const c = read();
  c.syncAttachments = on;
  write(c);
}

/**
 * LỊCH tự sync (user chốt 2026-08-29: ⚙ ở panel Auto-sync → hộp chọn). Hai kiểu, một lúc một kiểu:
 *  · `interval` — sau mỗi `everyMin` phút (mặc định 30 = hành vi cũ, không đổi gì nếu chưa chỉnh);
 *  · `times` — vào các mốc giờ trong ngày (`"12:00"` · `"18:00"`, giờ máy), mỗi mốc bắn một lần/ngày.
 * Nút "Đồng bộ ngay" không bị lịch này ràng.
 */
export interface AutosyncSchedule {
  mode: "interval" | "times";
  everyMin: number;
  times: string[];
}
export function getAutosyncSchedule(): AutosyncSchedule {
  const s = read().autosyncSchedule;
  const everyMin = Number(s?.everyMin);
  return {
    mode: s?.mode === "times" ? "times" : "interval",
    everyMin: Number.isFinite(everyMin) && everyMin >= 5 ? Math.round(everyMin) : 30,
    times: Array.isArray(s?.times) ? s.times.filter((t) => /^\d{2}:\d{2}$/.test(String(t))).slice(0, 12) : [],
  };
}
export function setAutosyncSchedule(v: Partial<AutosyncSchedule>): void {
  const c = read();
  c.autosyncSchedule = { ...getAutosyncSchedule(), ...v };
  write(c);
}

/**
 * TỰ KIỂM LẠI các phép kiểm của màn Tính năng (user 2026-09-09). Mặc định TẮT, cùng lý lẽ với
 * autostart/autosync: thứ tự chạy theo đồng hồ phải là lựa chọn có ý thức, không phải mặc định.
 * `everyMin` kẹp [5, 1440] — dưới 5 phút là gõ cửa daemon vô ích (kết quả `/check` vốn đã có cache
 * 10 phút phía daemon), trên một ngày thì không còn là "định kỳ" nữa.
 */
export interface ChecksAuto {
  on: boolean;
  everyMin: number;
}
export function getChecksAuto(): ChecksAuto {
  const s = read().checksAuto;
  const everyMin = Number(s?.everyMin);
  return {
    on: s?.on === true,
    everyMin: Number.isFinite(everyMin) ? Math.min(1440, Math.max(5, Math.round(everyMin))) : 30,
  };
}
export function setChecksAuto(v: Partial<ChecksAuto>): void {
  const c = read();
  c.checksAuto = { ...getChecksAuto(), ...v };
  write(c);
}

/** Mốc lượt TỰ sync gần nhất — LƯU BỀN, không phải biến trong tiến trình (đo 2026-08-29: 28 lần daemon khởi động lại
 *  trong ngày, mỗi lần đồng hồ sync về 0 rồi nhường embed ⇒ 8 giờ không một lượt tự sync nào, 5.896 tin chưa đẩy). */
export function getAutosyncLastAt(): number | null {
  const v = read().autosyncLastAt;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function setAutosyncLastAt(ms: number): void {
  const c = read();
  c.autosyncLastAt = ms;
  write(c);
}

/**
 * Mốc lượt ĐỐI CHIẾU KÊNH gần nhất — dựng lại kho chung vào kho tạm rồi so vector (`vectors-catchup`).
 *
 * Vì sao phải có một mốc RIÊNG, không dùng chung với `autosyncLastAt`: hai việc trả lời hai câu
 * khác nhau. Lượt sync hỏi CUỐN SỔ (`vec_shipped`) *"tôi đã gửi cái này chưa"*; lượt đối chiếu hỏi
 * CHÍNH KÊNH *"cái này có thật sự nằm trên đó không"*. Sổ được **gieo** bằng toàn bộ vector đang có
 * lúc nâng schema v23, nên nó mù cấu trúc với phần hụt có TRƯỚC mốc đó (`plan/08 §8b`) — nghĩa là
 * đường sync sẽ KHÔNG BAO GIỜ tự phát hiện, dù chạy bao nhiêu lượt.
 * LƯU BỀN chứ không phải biến trong tiến trình: daemon khởi động lại hàng chục lần mỗi ngày (đo
 * 2026-08-29: 28 lần), mốc trong RAM sẽ về 0 mỗi lần và biến nhịp 7 ngày thành "mỗi lần khởi động".
 */
export function getVecReconcileLastAt(): number | null {
  const v = read().vecReconcileLastAt;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function setVecReconcileLastAt(ms: number): void {
  const c = read();
  c.vecReconcileLastAt = ms;
  write(c);
}

/**
 * Mốc lượt tự sync ĐANG chạy — đặt lúc phóng job, xoá lúc có kết cục.
 *
 * Còn sót lại lúc daemon khởi động = lượt đó chết mà KHÔNG kịp báo gì (callback kết cục sống
 * trong tiến trình daemon, daemon chết là nó chết theo). Đo 2026-08-30: 11 lượt tự sync kể từ
 * lúc có log kết cục (27/08) thì **7 lượt CÂM** — không OK, không FAIL, chỉ một dòng "starting"
 * rồi im, vì lần khởi động lại kế tiếp cắt ngang. Phải LƯU BỀN mới nói được câu đó ở phiên sau.
 */
export function getAutosyncRunAt(): number | null {
  const v = read().autosyncRunAt;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function setAutosyncRunAt(ms: number | null): void {
  const c = read();
  c.autosyncRunAt = ms;
  write(c);
}

/**
 * Kết cục lượt tự sync GẦN NHẤT — để UI đọc được, không riêng `daemon.log`.
 *
 * Vì sao phải LƯU BỀN (user chốt 2026-08-30, nguyên văn: *"nó gãy ở drive thì cũng phải báo
 * sync vấn đề… user chỉ nhìn thông số và dashboard"*): kết cục trước đây chỉ đi vào log, mà
 * người dùng không đọc log — họ nhìn card Drive Sync. Một lượt hỏng (Drive chập · bị restart
 * cắt) không được hiển thị ở đâu ⇒ dashboard hiện số CŨ như thể mọi thứ ổn. `kind`:
 * `"fail"` = chạy xong và hỏng · `"interrupted"` = chết không kịp báo (phát hiện lúc daemon lên).
 */
export function getAutosyncLastResult(): { at: string; ok: boolean; kind?: string; detail?: string } | null {
  const v = read().autosyncLastResult;
  return v && typeof v.at === "string" && typeof v.ok === "boolean" ? v : null;
}
export function setAutosyncLastResult(v: { ok: boolean; kind?: string; detail?: string }): void {
  const c = read();
  c.autosyncLastResult = { at: new Date().toISOString(), ...v };
  write(c);
}

export function getIgnoredRoots(): string[] {
  const v = read().ignoredRoots;
  return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x) : [];
}
/** Thêm/bỏ một root khỏi danh sách bỏ qua — so không phân biệt hoa/thường (đường Windows). */
export function setIgnoredRoot(root: string, on: boolean): string[] {
  const c = read();
  const cur = getIgnoredRoots().filter((r) => r.toLowerCase() !== root.toLowerCase());
  c.ignoredRoots = on ? [...cur, root] : cur;
  write(c);
  return c.ignoredRoots;
}

export function getRepoStdCheck(): boolean {
  return read().repoStdCheck !== false;
}
export function setRepoStdCheck(on: boolean): void {
  const c = read();
  c.repoStdCheck = on;
  write(c);
}

/** Dead-path watch (plan/21 §5.7). OFF ⇒ the Features row says Off, /harness-updates carries no deadPaths (chip + badge
 *  go quiet), the daemon skips the `paths` sweep. The CLI (`paths check|sweep|fix`) still runs — typing it is intent. */
export function getPathsWatch(): boolean {
  return read().pathsWatch !== false;
}
export function setPathsWatch(on: boolean): void {
  const c = read();
  c.pathsWatch = on;
  write(c);
}

/** Đã hỏi về lối tắt lúc cài chưa (xem `shortcutPrompted`). Mặc định CHƯA. */
export function getShortcutPrompted(): boolean {
  return read().shortcutPrompted === true;
}
export function setShortcutPrompted(on: boolean): void {
  const c = read();
  c.shortcutPrompted = on;
  write(c);
}

/**
 * KÊNH MÁY-TỚI-MÁY (plan/24 §5). Mặc định **TẮT** — bật là lựa chọn có ý thức của
 * từng máy, và tắt thì mọi thứ chạy y như hôm nay (Drive nguyên trạng).
 *
 * 🔴 Hai khái niệm TÁCH ĐÔI, đừng gộp vào một công tắc:
 *   · `p2pEnabled`   = có NHẬN qua kênh máy-tới-máy không  → bật được CÙNG LÚC với Drive.
 *   · `syncTransport` = GỬI đi đâu, **đúng MỘT đích** tại một thời điểm.
 * Hai kẻ cùng GHI đã làm hỏng kho HAI LẦN (HP điều 11, plan/22 §0); một cái tick
 * đọc ra thành "bật thêm kênh nữa" là đúng cách người ta hiểu sai chỗ này.
 */
export function getP2pEnabled(): boolean {
  return read().p2pEnabled === true;
}
export function setP2pEnabled(on: boolean): void {
  const c = read();
  c.p2pEnabled = on;
  write(c);
}
/** Đích GHI hiện hành. `drive` là mặc định và là đường đã chạy lâu nay. */
export function getSyncTransport(): "drive" | "p2p" {
  return read().syncTransport === "p2p" ? "p2p" : "drive";
}
export function setSyncTransport(t: "drive" | "p2p"): void {
  const c = read();
  c.syncTransport = t;
  write(c);
}
/** Máy đã ghép đôi (device ID). Rỗng ⇒ không nhận ai — không bao giờ mặc định mở. */
export function getP2pPeers(): string[] {
  return readPeerRecords().map((r) => r.id);
}
export function setP2pPeers(peers: string[]): void {
  const c = read();
  // 🔴 XOÁ SẠCH SỔ MÁY là thao tác BẤT KHẢ ĐẢO đối với người dùng: mất ghép đôi nghĩa là
  // không máy nào gọi vào được nữa, và không gì trên bề mặt nói vì sao. Đã xảy ra HAI LẦN
  // (23/09 và 24/09) và sổ ghi thẳng *"không tìm ra kẻ ghi"* — vì lượt ghi đó IM LẶNG.
  //
  // Không CẤM (gỡ máy cuối cùng là việc hợp lệ), nhưng bắt nó để lại DẤU VẾT kèm chồng lời
  // gọi. Lần sau sổ rỗng thì có tên thủ phạm ngay trong nhật ký thay vì một phiên đi dò.
  const before = readPeerRecords().length;
  if (before > 0 && peers.filter((p) => p.trim()).length === 0) {
    console.error(
      `zemory: XOÁ SẠCH sổ máy đã ghép (${before} máy) — nếu đây không phải chủ đích thì đây là chỗ cần truy:
` +
        (new Error("stack").stack ?? "(không có chồng lời gọi)"),
    );
  }
  // Giữ chiều đồng bộ đã đặt cho máy còn trong danh sách — bản ghi cũ không được rơi chỉ vì
  // một chỗ gọi đời trước chỉ biết truyền mảng ID. Đây là nửa còn lại của tương thích ngược:
  // đọc được dạng cũ là chưa đủ, phải GIỮ được phần dạng mới khi đường cũ ghi đè.
  const known = new Map(readPeerRecords().map((r) => [normPeerId(r.id), r]));
  const seen = new Set<string>();
  const out: Array<string | PeerRecord> = [];
  for (const raw of peers) {
    const id = raw.trim();
    if (!id) continue;
    const key = normPeerId(id);
    if (seen.has(key)) continue;
    seen.add(key);
    const prev = known.get(key);
    out.push(prev && (prev.direction === "one-way" || prev.origin) ? { ...prev, id } : id);
  }
  c.p2pPeers = out;
  write(c);
}

/**
 * CHIỀU đồng bộ của lớp mirror thư mục, theo TỪNG CẶP GHÉP (`plan/24 §9.2`).
 *
 * `two-way` (mặc định) — hai bên đều đẩy, áp luật phân loại + hàng đợi duyệt.
 * `one-way` — `source` là máy NGUỒN; máy còn lại chỉ đọc, nhận và áp thẳng, không đẩy ngược
 * và không có hàng đợi (không có gì để tranh).
 */
export type PeerDirection = "two-way" | "one-way";
export interface PeerRecord {
  id: string;
  direction?: PeerDirection;
  /** Device ID của máy NGUỒN. Chỉ có nghĩa khi `direction === "one-way"`. */
  source?: string;
  /**
   * Device ID của máy GỐC khi `two-way`: hai bên vẫn đẩy và vẫn duyệt, nhưng tệp bị chặn được GỢI Ý giữ bản
   * của máy này, và hàng đợi có nút giữ bản gốc cho mọi tệp (user 13/10: *"bên nào là gốc thì bên đó giữ"*).
   */
  origin?: string;
}

/** So device ID bỏ gạch nối + không phân biệt hoa thường — cùng phép `sameDeviceId` của lớp kênh. */
const normPeerId = (s: string): string => s.replace(/-/g, "").toUpperCase();

function readPeerRecords(): PeerRecord[] {
  const v = read().p2pPeers;
  if (!Array.isArray(v)) return [];
  const out: PeerRecord[] = [];
  for (const x of v) {
    if (typeof x === "string") {
      if (x.trim()) out.push({ id: x.trim() });
    } else if (x && typeof x === "object" && typeof x.id === "string" && x.id.trim()) {
      out.push({ id: x.id.trim(), direction: x.direction, source: x.source, ...(typeof x.origin === "string" && x.origin ? { origin: x.origin } : {}) });
    }
  }
  return out;
}

/**
 * LƯỢT NỐI GẦN NHẤT với từng máy — thứ bề mặt cần để nói *"đã nối được"* thay vì *"chưa rõ"*.
 *
 * 🔴 Vì sao phải LƯU chứ không suy từ tầng dò: thẻ máy trước đây đọc DUY NHẤT tầng dò LAN, nên
 * hai máy khác mạng thì nó vĩnh viễn hiện *"chưa phát hiện"* — kể cả lúc đang chở file qua relay
 * ngay tại thời điểm đó. Bề mặt nói ngược với sự thật, đúng hạng *vỏ rỗng* mà `app-design §F3`
 * cấm. Dò LAN trả lời *"có thấy trên mạng nội bộ không"*; nó KHÔNG trả lời *"có nối được không"*.
 *
 * Lưu vào cấu hình chứ không giữ trong RAM daemon: người dùng khởi động lại app luôn, mà mất
 * trạng thái là thẻ lại về *"chưa rõ"* đúng lúc họ vừa mở app lên xem.
 */
/**
 * TÊN máy đã ghép, theo vân tay — thứ thẻ máy in ra thay cho một mẩu vân tay.
 *
 * Tên chỉ tới từ dò LAN (và từ `hello` ở bản mới); đi relay thì không có ⇒ phải NHỚ. Không nhớ thì
 * hai máy khác mạng thấy nhau là `SGEKJ2R3-A6KS7XNZ…` (user 25/09: *"số dài là số gì, phải lấy tên máy"*).
 * Tên là chuỗi do máy KHÁC gửi ⇒ nơi ghi đã lọc ký tự + cắt ngắn.
 */
export function getPeerNames(): Record<string, string> {
  const v = read().p2pPeerNames;
  return v && typeof v === "object" ? v : {};
}
export function setPeerName(peerId: string, name: string): void {
  const id = peerId.trim();
  const nm = name.replace(/[^\w.-]/g, "").slice(0, 40);
  if (!id || !nm) return;
  const c = read();
  if (c.p2pPeerNames?.[id] === nm) return; // không đổi thì không ghi — dò LAN báo 30 s một lần
  c.p2pPeerNames = { ...(c.p2pPeerNames ?? {}), [id]: nm };
  write(c);
}

/** The requester's main machine (02-61 Do 6): on the OTHER machines, a letter from it that quotes the requester's own words
 *  verbatim counts as their word in the session. Empty = none declared (every letter is only another agent's word). */
export function getMainMachine(): string {
  const v = read().mainMachine;
  return typeof v === "string" ? v.trim() : "";
}
export function setMainMachine(host: string): void {
  const c = read();
  const h = host.replace(/[^\w.-]/g, "").slice(0, 64);
  if (h) c.mainMachine = h;
  else delete c.mainMachine;
  write(c);
}
export function getPeerLastSync(): Record<string, { at?: string; via?: string; ok?: boolean; error?: string }> {
  const v = read().p2pPeerLastSync;
  return v && typeof v === "object" ? v : {};
}
export function setPeerLastSync(peerId: string, info: { at: string; via: string; ok: boolean; error?: string }): void {
  const id = peerId.trim();
  if (!id) return; // không có danh tính thì không ghi sổ — đừng đẻ một hàng "(không rõ)"
  const c = read();
  c.p2pPeerLastSync = { ...(c.p2pPeerLastSync ?? {}), [id]: info };
  write(c);
}

/**
 * plan/24 §9.6b — how THIS machine settles the two-way review queue without asking:
 *   · `ask`    every item waits for a click (the default — the old behaviour);
 *   · `author` the machine that made the change wins; both changed the same lines ⇒ the EARLIER edit wins and the later
 *              one is stashed on the machine that wrote it; no way to tell which was earlier ⇒ ask;
 *   · `fixed`  one chosen machine of the cluster (`machine` = its device ID, this machine included) always wins.
 * One-way pairs are untouched (their source already wins). Per machine: each machine decides what it takes.
 */
export type MirrorAutoMode = "ask" | "author" | "fixed";
export interface MirrorAuto {
  mode: MirrorAutoMode;
  machine?: string;
}
export function getMirrorAuto(): MirrorAuto {
  const v = read().mirrorAuto;
  if (v && (v.mode === "author" || v.mode === "ask")) return { mode: v.mode };
  if (v && v.mode === "fixed" && typeof v.machine === "string" && v.machine.trim()) return { mode: "fixed", machine: v.machine.trim() };
  return { mode: "ask" };
}
export function setMirrorAuto(v: MirrorAuto): void {
  const c = read();
  c.mirrorAuto = v.mode === "fixed" ? { mode: "fixed", machine: v.machine } : { mode: v.mode };
  write(c);
}

/** Cấu hình chiều của một máy. Máy lạ hoặc cặp đời cũ ⇒ `two-way` — mặc định của `§9.2`. */
export function getPeerSync(peerId: string): { direction: PeerDirection; source?: string; origin?: string } {
  const key = normPeerId(peerId);
  const rec = readPeerRecords().find((r) => normPeerId(r.id) === key);
  if (rec?.direction === "one-way") return { direction: "one-way", source: rec.source };
  return rec?.origin ? { direction: "two-way", origin: rec.origin } : { direction: "two-way" };
}

/**
 * Đặt chiều cho một cặp ghép.
 *
 * 🔴 KHÔNG kiểm "hai bên đã hội tụ chưa" ở đây — đó là chốt ① của `§9.2` và nó thuộc về CỬA
 * người dùng bấm (nơi đọc được số file còn lệch để nêu lý do từ chối), không thuộc về bộ ghi
 * cấu hình. Đặt phép kiểm ở đây thì mọi đường ghi cấu hình khác lại phải nhớ nó lần nữa.
 */
export function setPeerSync(peerId: string, cfg: { direction: PeerDirection; source?: string; origin?: string }): void {
  const c = read();
  const key = normPeerId(peerId);
  const recs = readPeerRecords();
  const next: Array<string | PeerRecord> = [];
  // two-way + máy gốc ⇒ bản ghi; two-way trơn ⇒ ID trần như đời cũ.
  const rec = (id: string): string | PeerRecord =>
    cfg.direction === "one-way"
      ? { id, direction: "one-way", source: cfg.source }
      : cfg.origin
        ? { id, direction: "two-way", origin: cfg.origin }
        : id;
  let found = false;
  for (const r of recs) {
    if (normPeerId(r.id) !== key) {
      next.push(r.direction === "one-way" || r.origin ? r : r.id);
      continue;
    }
    found = true;
    next.push(rec(r.id));
  }
  if (!found) next.push(rec(peerId));
  c.p2pPeers = next;
  write(c);
}
/**
 * Địa chỉ ĐÃ BIẾT của từng máy đã ghép: `{ <device id>: ["203.0.113.7:21038", …] }`.
 *
 * Người dùng KHÔNG cầm IP. Mã máy dán sang đã mang sẵn địa chỉ (user chốt 2026-09-19: *"1 id sẽ chứa
 * cả ip"*), nên ghép xong là có đường quay số — kể cả khi hai máy khác mạng, nơi tầng dò LAN không
 * thấy gì. Tầng dò vẫn chạy song song và luôn thắng khi nó thấy máy kia: địa chỉ nó báo là địa chỉ
 * HÔM NAY, còn địa chỉ trong mã là địa chỉ lúc tạo mã.
 */
export function getP2pPeerAddrs(): Record<string, string[]> {
  const v = read().p2pPeerAddrs;
  if (!v || typeof v !== "object") return {};
  const out: Record<string, string[]> = {};
  for (const [id, list] of Object.entries(v)) {
    if (Array.isArray(list)) out[id] = list.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
  }
  return out;
}
export function setP2pPeerAddrs(map: Record<string, string[]>): void {
  const c = read();
  c.p2pPeerAddrs = map;
  write(c);
}

/** Cổng lớp kênh nghe. 0 ⇒ để hệ tự chọn (dùng cho test). */
export function getP2pPort(): number {
  const raw = read().p2pPort;
  // an explicit 0 stays 0 so the OS picks a free port (measured 20/11: read as 21038, the gate's channel-serve tests
  // fought the running daemon for its real port and failed EADDRINUSE); only a missing or bad value takes the default
  if (raw === 0) return 0;
  const v = Number(raw);
  return Number.isFinite(v) && v > 0 && v < 65536 ? v : 21038;
}
export function setP2pPort(port: number): void {
  const c = read();
  c.p2pPort = port;
  write(c);
}

/**
 * Kết quả kiểm đăng nhập GẦN NHẤT của từng nền web.
 *
 * Kiểm thật thì phải mở trình duyệt, nên bảng "Liên kết" không thể tự kiểm mỗi lần vẽ.
 * Nó hiện kết quả lần cuối KÈM thời điểm — nói rõ mình đang trưng số cũ, thay vì đoán
 * "chắc còn nối" (điều 12). Không có bản ghi ⇒ hiện "chưa kiểm lần nào", khác hẳn "đứt".
 */
export function getWebAuth(): Record<string, { ok: boolean; at: string; who?: string }> {
  const v = read().webAuth;
  return v && typeof v === "object" ? v : {};
}
export function setWebAuth(platform: string, ok: boolean, who?: string): void {
  const c = read();
  // GIỮ danh tính cũ khi lượt kiểm không mang `who` (mất phiên ⇒ `ok:false` không biết email). Bản cũ xoá
  // `who` ⇒ email không tra ra khe nào ⇒ bấm "Liên kết" trên hàng zyrofrost mở KHE MỚI `chatgpt#2` thay vì
  // khe main đang giữ lịch sử (đo 2026-08-29 06:15Z). Mất phiên là đổi TRẠNG THÁI, không đổi NGƯỜI.
  const prev = c.webAuth?.[platform];
  const keep = who ?? prev?.who;
  c.webAuth = { ...(c.webAuth ?? {}), [platform]: { ok, at: new Date().toISOString(), ...(keep ? { who: keep } : {}) } };
  write(c);
}

export function getWebPull(): Record<string, { at: string; ok: boolean; status: string; pulled?: number; error?: string }> {
  return read().webPull ?? {};
}

/**
 * Ghi kết cục một lượt kéo. **Ghi CẢ khi hỏng** — đó là toàn bộ lý do bảng này tồn tại
 * (user chốt 2026-08-28: *"bất cứ source nào check vào mà nó lỗi ko kéo dc là phải báo"*).
 * Chỉ ghi lúc thành công thì một nguồn chết trông y hệt một nguồn chưa tới lượt.
 */
export function setWebPull(lane: string, v: { ok: boolean; status: string; pulled?: number; error?: string }): void {
  const c = read();
  c.webPull = { ...(c.webPull ?? {}), [lane]: { at: new Date().toISOString(), ...v } };
  write(c);
}

/** Drive sync folder (where encrypted bundles live), as THIS process opens it. Empty = not linked.
 *  The config keeps the host's path (G:\My Drive\…); in the container the folder is mounted, so the path is translated
 *  here, the one door every Drive reader and writer goes through (plan/30 §3e rule: patch at the door). */
export function getDriveDir(): string {
  return toLocalPath(read().drive ?? "");
}

/**
 * Kênh Drive có đang BẬT không. Mặc định: bật khi đã có đường.
 *
 * ⚠ Vì sao tách khỏi đường dẫn: bản cũ dùng CHÍNH đường dẫn làm công tắc — gạt tắt là gọi
 * `/set-drive?path=` tức XOÁ đường khỏi config. Tắt một tính năng không được phép làm mất cấu
 * hình của nó: bật lại là phải đi tìm lại thư mục, mà chính app vừa quên nó. Đo 2026-09-17:
 * `drive` trong config về chuỗi rỗng đúng sau một cú gạt, và thẻ hiện "chưa link".
 */
export function getDriveOn(): boolean {
  const c = read();
  if (!(c.drive ?? "")) return false;      // chưa có đường thì không có gì để bật
  return c.driveOn !== false;
}

export function setDriveOn(on: boolean): void {
  const c = read();
  c.driveOn = !!on;
  write(c);
}

export function setDriveDir(path: string): void {
  const c = read();
  c.drive = path;
  write(c);
}

/** UI language. Default Vietnamese (the tool's primary audience); 'en' available. */
export function getLang(): string {
  return read().lang === "en" ? "en" : "vi";
}

export function setLang(lang: string): void {
  const c = read();
  c.lang = lang === "en" ? "en" : "vi";
  write(c);
}

/** Lanes EXCLUDED from sync + recall (default none). A filter, never a delete. */
export function getScopeExclude(): ScopeLane[] {
  const v = read().scopeExclude;
  return Array.isArray(v) ? v : [];
}

export function setScopeExclude(lanes: ScopeLane[]): void {
  const c = read();
  c.scopeExclude = lanes;
  write(c);
}

// getUiState/setUiState đã gỡ 2026-07-27 cùng cockpit cũ. Chúng tồn tại vì cockpit
// bind cổng ngẫu nhiên mỗi lần chạy nên localStorage (khoá theo origin) mất layout;
// app hiện chốt cổng 4444 nên seam tự lưu qua localStorage. Khoá `ui` trong
// config.json của máy cũ trở thành mồ côi — vô hại, không cần migration để xoá.
