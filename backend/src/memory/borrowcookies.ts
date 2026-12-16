// Borrow an ALREADY SIGNED-IN session from the browser the user actually uses, so
// nobody has to type a password into a window zemory opened.
//
// Why this exists (user, 2026-07-30): being asked for a password is both annoying and
// suspicious-looking — *"cookie là cái có sẵn thì phải xài"*. Correct: a live session
// already sits in their normal Chrome/Edge profile. This moves that ONE session across.
//
// WHAT IT DOES NOT DO — this is the whole design, not a disclaimer:
//   · never reads a cookie VALUE. It copies the file, then DELETES the rows that do not
//     belong to the target site. Decryption happens only inside the browser, as always.
//   · never touches passwords. `Login Data` is not copied; nothing here can read one.
//   · borrows the PLATFORM's cookies + the identity providers it logs in through (Google/
//     Microsoft/Apple — see AUTH_HOSTS), so a fresh OAuth shows the account chooser instead of
//     a blank form. Still NOT the whole jar: bank/mail/arbitrary sites are pruned out. The SSO
//     widening is a user-approved tradeoff (2026-09-02) — the Google session then lives in
//     zemory's local profile. Before that it copied ONE site only.
//
// LIMITS, measured or documented, so nobody is sold magic:
//   · the source profile must ACTUALLY be signed in. A cookie is a session, not a
//     password: if the source is signed out too, there is nothing to borrow.
//   · the target profile must be opened by the SAME browser the cookies came from —
//     App-Bound Encryption ties the key in `Local State` to that browser. That is why
//     the brand marker is written here.
//   · the browser may hold the cookie file open; on Windows the copy usually still
//     works, and if it does not the user closes the browser and retries.
//   · Chromium hardens against exactly this shape every release. It can break on an
//     update — that is the cost of this route, and it is the user's call to take it.

import Database from "better-sqlite3";
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { freeSlotProfile } from "../platform/browsersweep.js";
import { homedir } from "node:os";
import { join } from "node:path";
import { currentMemoryDir } from "./db.js";
import { Q } from "./store/queries.js";

export interface CookieSource {
  key: string;
  label: string;
  userData: string;
  exe: string;
}

const WIN = process.platform === "win32";
const LOCAL = process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");

/** Where each browser keeps its profiles + which binary must reopen them. */
export function cookieSources(): CookieSource[] {
  if (!WIN) return [];
  return [
    {
      key: "chrome",
      label: "Google Chrome",
      userData: join(LOCAL, "Google", "Chrome", "User Data"),
      exe: ["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"].find((p) => existsSync(p)) ?? "",
    },
    {
      key: "edge",
      label: "Microsoft Edge",
      userData: join(LOCAL, "Microsoft", "Edge", "User Data"),
      exe: ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].find((p) => existsSync(p)) ?? "",
    },
    {
      // 🔴 THIẾU TỪ ĐẦU, user bắt 2026-09-02 (*"mở browser đó thì lấy chính cookie web đã có"*).
      // Danh sách này chỉ có Chrome + Edge, trong khi **trình duyệt mặc định của máy này là Brave**
      // — và chính zemory cũng mở Brave (`opening chatgpt window in brave.exe` trong log). Nên
      // phiên thật của người dùng nằm ở Brave mà bộ mượn **không bao giờ nhìn tới**: nó báo
      // "không có trình duyệt nào còn phiên" trong khi phiên đang nằm ngay đó.
      key: "brave",
      label: "Brave",
      userData: join(LOCAL, "BraveSoftware", "Brave-Browser", "User Data"),
      exe: ["C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe", "C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe"].find((p) => existsSync(p)) ?? "",
    },
  ].filter((s) => existsSync(s.userData) && s.exe);
}

/** Profiles inside one browser's User Data ("Default", "Profile 2", …). */
export function listSourceProfiles(src: CookieSource): string[] {
  try {
    return readdirSync(src.userData).filter((d) => (d === "Default" || d.startsWith("Profile ")) && existsSync(join(src.userData, d, "Network", "Cookies")));
  } catch {
    return [];
  }
}

/** Cookie hosts a platform needs. Kept narrow ON PURPOSE — see the header. */
const PLATFORM_HOSTS: Record<string, string[]> = {
  chatgpt: ["chatgpt.com", "openai.com"],
  claude: ["claude.ai", "anthropic.com"],
  // Nền hạng CHỈ-NỐI (2026-09-10). Gemini đăng nhập BẰNG phiên Google, nên host của nền chính là
  // `google.com` — trùng với AUTH_HOSTS, và đó là lý do đường Mượn hợp lý ở đây: người dùng đã đăng
  // nhập Google trong trình duyệt của họ thì không phải gõ lại gì.
  gemini: ["gemini.google.com", "google.com"],
  copilot: ["github.com"],
  // Hai nền Copilot của Microsoft: phiên nằm ở chính miền của chúng; AUTH_HOSTS sẵn có lo
  // phần đăng nhập Microsoft nên không cần nhét login.* vào đây.
  mscopilot: ["copilot.microsoft.com"],
  m365copilot: ["m365.cloud.microsoft", "copilot.cloud.microsoft"],
  // Nền hạng CHỈ-NỐI thêm 2026-09-12. Giữ HẸP — đúng miền của nền, không kéo theo miền mẹ: `grok`
  // đăng nhập qua X nhưng nhét `x.com` vào đây là chép cả phiên mạng xã hội của người dùng sang
  // profile của zemory, rộng hơn hẳn thứ việc này cần. Ai đã đăng nhập X sẵn thì `AUTH_HOSTS` không
  // phủ — họ đăng nhập một lần trong cửa sổ, đúng đường mặc định của hạng này.
  grok: ["grok.com"],
  deepseek: ["deepseek.com"],
  perplexity: ["perplexity.ai"],
  mistral: ["mistral.ai"],
  qwen: ["qwen.ai"],
  kimi: ["kimi.com"],
};

/**
 * Cookie NAME that proves a LIVE session (SQL LIKE pattern; names only, values never read).
 *
 * 🔴 Why "any cookie counts" was a real bug (user hit it 2026-09-02): Chrome held ONE stray
 * chatgpt.com cookie, so the UI offered "borrow from Chrome" — while the actual session sat in
 * Brave, whose locked store was never mentioned. Borrowing the stray cookie produced a signed-out
 * profile, ChatGPT bounced to Google OAuth, and the user faced an EMPTY login form and rightly
 * asked why their account was not there. One junk cookie is not a session.
 *
 * chatgpt: NextAuth token — chunked variants are `…session-token.0/.1`, hence the trailing `%`.
 * claude: `sessionKey`. If a platform is missing here the check is skipped (fail-open): better
 * to offer a maybe-stale borrow than to silently disable the feature on a renamed cookie.
 */
const SESSION_COOKIE_LIKE: Record<string, string | null> = {
  chatgpt: "__Secure-next-auth.session-token%",
  claude: "sessionKey",
  // Tên cookie phải CHỨNG MINH có phiên, không phải cookie vãng lai (bài học 2026-09-02: một cookie
  // lạc của chatgpt.com làm bề mặt mời mượn từ nguồn KHÔNG có phiên). `__Secure-1PSID` = Google đã
  // đăng nhập · `user_session` = GitHub đã đăng nhập.
  gemini: "__Secure-1PSID",
  copilot: "user_session",
  // ⚠ `mscopilot` VẪN CHƯA ĐO (máy này không có tài khoản Microsoft cá nhân — user chốt 2026-09-11
  // *"ko cần, t ko có tk này"*). Giữ tên theo tài liệu công khai; sai thì hậu quả là KHÔNG mời mượn
  // (bỏ sót), không phải mời nhầm một nguồn rỗng — hướng an toàn hơn.
  mscopilot: "%ESTSAUTH%",
  // 🔴 `m365copilot` ĐÃ ĐO 2026-09-11 và tên cũ (`%ESTSAUTH%`) SAI — sai theo kiểu tệ nhất: hàm này
  // đòi cookie nằm trên HOST CỦA NỀN, mà `ESTSAUTH` sống ở `login.microsoftonline.com` (nhà cung cấp
  // danh tính), không ở `m365.cloud.microsoft`. Kết quả: `jarHasSession` trả **false** cho một khe
  // ĐANG đăng nhập — đo được trên chính profile vừa đọc ra 11 hội thoại thật. Hai thứ hỏng theo:
  // `restoreShelvedSession` không bao giờ trả phiên về (nó đòi bak có `true`), và vòng tự kéo đọc
  // "khe này mất phiên" rồi bỏ qua vĩnh viễn.
  // Tên ĐO ĐƯỢC trên host của nền: `OhpAuth` (cookie PHIÊN, 3.498 byte, `m365.cloud.microsoft`) —
  // cùng jar còn `OhpToken` bền trên `.m365.cloud.microsoft`. Lấy `Ohp%` để phủ cả hai mà không
  // đụng cookie vãng lai (`CS` · `NavSS` · `SSREnabled` đều không mang chữ Ohp).
  m365copilot: "Ohp%",
  // ── Nền hạng CHỈ-NỐI thêm 2026-09-12: `null` = **CHƯA ĐO**, và đó là một khẳng định có chủ đích,
  // không phải chỗ bỏ trống. Máy dựng chúng không có tài khoản nào (user: *"t ko có tk"*), nên tên
  // cookie phiên không đo được — mà ĐOÁN thì đã trả giá đúng ở chỗ này: `m365copilot` từng khai
  // `%ESTSAUTH%` theo tài liệu công khai và tên đó SAI, khiến `jarHasSession` trả `false` cho một
  // khe ĐANG đăng nhập rồi kéo theo hai lớp hỏng. `null` đi vào nhánh "không kết luận được" sẵn có
  // của `jarHasSession` (trả `null` = *hands off*) và của hai đường Mượn — tức mất phép lọc nguồn
  // rác, KHÔNG mất chức năng. Đo được tên thật thì điền vào đây, đừng bỏ trống.
  grok: null,
  deepseek: null,
  perplexity: null,
  mistral: null,
  qwen: null,
  kimi: null,
};

/**
 * Identity-provider hosts kept ALONGSIDE the platform during borrow, so the OAuth login shows
 * the account chooser instead of a blank email form.
 *
 * 🔴 WIDER than one site ON PURPOSE — user chose this 2026-09-02 (*"phải nó có cookie hiện lên web
 * khi đăng nhập"*), knowing the tradeoff: the Google/Microsoft SSO session (the master key to
 * Gmail/Drive) then lives in zemory's LOCAL profile under `data/browser/` (gitignored, encrypted
 * per-machine — HP điều 14). This overrides the original header rule "borrows ONE site's cookies,
 * not the jar". Still narrow: only these identity providers, never bank/mail/arbitrary sites.
 */
const AUTH_HOSTS = ["accounts.google.com", "google.com", "login.microsoftonline.com", "login.live.com", "appleid.apple.com"];

/** Whether an identity provider in AUTH_HOSTS holds a LIVE session (names only). */
function hasAuthSession(dbPath: string): boolean {
  if (!existsSync(dbPath)) return false;
  // Câu hỏi này KHÔNG phụ thuộc nền — mọi nền hỏi y hệt nhau, nên trước khi có đệm nó bị lặp
  // đúng N-nền lần trên cùng một kho. Đây là phần đắt nhất của lượt quét.
  return jarCached(dbPath, "auth", () => hasAuthSessionRaw(dbPath));
}

function hasAuthSessionRaw(dbPath: string): boolean {
  const db = new Database(dbPath, { readonly: true });
  try {
    const hostLike = AUTH_HOSTS.map(() => "host_key LIKE ?").join(" OR ");
    // __Secure-1PSID = Google signed-in · ESTSAUTHPERSISTENT = Microsoft signed-in.
    const row = db.prepare(`SELECT COUNT(1) n FROM cookies WHERE name IN ('__Secure-1PSID','ESTSAUTHPERSISTENT') AND (${hostLike})`).get(...AUTH_HOSTS.map((h) => `%${h}`)) as { n: number };
    return (row?.n ?? 0) > 0;
  } finally {
    db.close();
  }
}

/**
 * Does this Chromium jar hold a LIVE session for the platform?
 * `false` = readable and definitely no session (missing jar counts) · `true` = session cookie
 * present · `null` = cannot tell (jar locked by a running window, or platform has no known
 * session-cookie name) — callers must treat `null` as "hands off", not as "no".
 * Names only — values are never read.
 */
export function jarHasSession(dbPath: string, platform: string): boolean | null {
  const hosts = PLATFORM_HOSTS[platform];
  const like = SESSION_COOKIE_LIKE[platform];
  if (!hosts || !like) return null;
  if (!existsSync(dbPath)) return false;
  try {
    return sessionCount(dbPath, hosts, like) > 0;
  } catch {
    return null;
  }
}

/** Rows whose NAME marks a live session for this platform. Names only — values are never read. */
/**
 * Đệm kết quả đọc kho cookie theo (đường kho · mốc sửa · câu hỏi).
 *
 * 🔴 Vì sao cần — ĐO 2026-09-12 trong lượt audit: `/connections` mất **10–12 giây** ở lượt ẤM, và
 * truy xuống thì chi phí không nằm ở việc đọc (ba kho cộng lại chỉ **0,6 MB**) mà ở việc **MỞ** file
 * SQLite đang bị chính trình duyệt của người dùng giữ: một lượt quét ba kho mất **1.455 ms**. Mà
 * `listConnections` hỏi lại đúng ba kho đó cho TỪNG nền — `hostCounts` · `sessionCount` ·
 * `hasAuthSession` — nên 12 nền thành ~17 s. Đo A/B một biến: 6 nền cũ 7,3 s · 12 nền 16,2 s. Tức
 * đợt thêm sáu nền CHỈ-NỐI đã nhân đôi một chi phí vốn đã đắt sẵn.
 *
 * Đệm theo **mốc sửa file**, không chỉ theo thời gian: người dùng đăng nhập vào trình duyệt là kho
 * cookie đổi ⇒ khoá đệm tự lệch ⇒ lượt sau đọc lại thật. Trần 30 giây là lưới thứ hai cho ca
 * Chromium còn giữ thay đổi trong WAL mà chưa chạm file chính. Cửa sổ cũ nhất có thể thấy vì vậy là
 * 30 giây, và thứ nó ảnh hưởng chỉ là GỢI Ý *"mượn được từ Chrome"* — không phải quyết định ghi.
 */
const JAR_TTL_MS = 30_000;
const jarCache = new Map<string, { at: number; mtimeMs: number; v: number | boolean }>();
/** Kho MỞ KHÔNG ĐƯỢC, nhớ theo lượt — xem `jarCached`. */
const jarUnreadable = new Map<string, number>();

/** Số lượt THẬT SỰ chạm vào kho, và số lượt được đệm cứu. Chỉ để ĐO — xem `jarProbeCounters`. */
const jarProbe = { opened: 0, skipped: 0 };

/**
 * Đếm lượt chạm kho, cho cổng đo được thứ bản vá hứa.
 *
 * Vì sao phải phơi ra: hiệu quả ở đây là **không làm một việc**, mà "không làm" thì không quan sát
 * được từ kết quả trả về — hai bản (có đệm và không) trả y hệt nhau, chỉ khác thời gian. Neo cổng
 * vào thời gian thì nó chập chờn theo máy; neo vào bộ đếm thì nó đo đúng cơ chế. Không có nó,
 * bản vá này mục đi mà mọi cổng vẫn xanh — đúng cách `/connections` tụt xuống 16 giây mà không ai
 * biết (audit 2026-09-12).
 */
export function jarProbeCounters(): { opened: number; skipped: number } {
  return { ...jarProbe };
}

/** Test seam: bỏ đệm để một ca dựng kho rồi đọc lại trong cùng tiến trình không thấy giá trị cũ. */
export function clearJarCache(): void {
  jarCache.clear();
  jarUnreadable.clear();
  jarProbe.opened = 0;
  jarProbe.skipped = 0;
}

/**
 * 🔴 CHỖ ĐẮT THẬT SỰ, đo 2026-09-12: **một kho KHÔNG mở được**. Trình duyệt đang chạy giữ khoá
 * `Cookies` của nó, và một lượt `new Database(...)` trượt mất **1.448 ms** mới chịu ném — trong khi
 * hai kho mở được chỉ tốn **0–1 ms**. Code cũ thử lại đúng kho bị giữ đó cho TỪNG nền, nên
 * `/connections` = số nền × 1,45 s: đo 12 nền **17,4 s**, và `findBorrowSource` 12 nền **16,2 s**.
 * Sáu nền thêm hôm nay không tạo ra chi phí này — chúng chỉ nhân đôi nó (6 nền: 7,3 s).
 *
 * Nên đệm ở đây gồm HAI phần: kết quả đọc được (theo mốc sửa file — người dùng đăng nhập là kho
 * đổi, khoá tự lệch, đọc lại thật) **và** sự kiện *"kho này mở không được"*. Vế thứ hai mới là vế
 * cứu thời gian: nhớ một lần rồi ném NGAY, thay vì chờ hết 1,45 s cho mỗi nền.
 * Hành vi phía ngoài KHÔNG đổi — vẫn ném đúng như trước, người gọi vẫn `try/catch` như cũ.
 * Cái giá: đóng trình duyệt xong thì tối đa 30 giây zemory mới thấy kho mở được. Chấp nhận được,
 * vì thứ bị ảnh hưởng chỉ là GỢI Ý *"mượn được từ Chrome"*, không phải một phép ghi.
 */
function jarCached<T extends number | boolean>(dbPath: string, question: string, read: () => T): T {
  const now = Date.now();
  const failedAt = jarUnreadable.get(dbPath);
  if (failedAt !== undefined && now - failedAt < JAR_TTL_MS) {
    jarProbe.skipped++;
    throw new Error(`cookie store is held open by the browser: ${dbPath}`);
  }
  let mtimeMs: number;
  try {
    mtimeMs = statSync(dbPath).mtimeMs;
  } catch {
    return read(); // không stat được thì đừng đệm — đọc thẳng, fail-open
  }
  const key = `${dbPath}|${question}`;
  const hit = jarCache.get(key);
  if (hit && hit.mtimeMs === mtimeMs && now - hit.at < JAR_TTL_MS) return hit.v as T;
  let v: T;
  jarProbe.opened++;
  try { // 16/12: a store the browser holds (Brave) fails a plain open in 1 ms (EBUSY); SQLite took 1.47 s to give up, every 30 s
    closeSync(openSync(dbPath, "r")); v = read();
  } catch (e) {
    jarUnreadable.set(dbPath, now);
    throw e;
  }
  jarCache.set(key, { at: now, mtimeMs, v });
  return v;
}

function sessionCount(dbPath: string, hosts: string[], nameLike: string): number {
  return jarCached(dbPath, `sess|${nameLike}|${hosts.join(",")}`, () => {
    const db = new Database(dbPath, { readonly: true });
    try {
      const like = hosts.map(() => "host_key LIKE ?").join(" OR ");
      const row = db.prepare(`SELECT COUNT(1) n FROM cookies WHERE name LIKE ? AND (${like})`).get(nameLike, ...hosts.map((h) => `%${h}`)) as { n: number };
      return row?.n ?? 0;
    } finally {
      db.close();
    }
  });
}

export interface BorrowResult {
  ok: boolean;
  platform: string;
  source?: string;
  sourceProfile?: string;
  /** How many cookie rows survived pruning (i.e. belong to the target site). */
  kept?: number;
  /** How many rows were dropped as none of zemory's business. */
  dropped?: number;
  browser?: string;
  /** Bản profile cũ được dời sang một bên — gọi restoreProfile() để trả lại nguyên trạng. */
  backup?: string;
  error?: string;
}

export interface BorrowOptions {
  platform: string;
  /** "chrome" | "edge"; default = the first source that has the platform's cookies. */
  from?: string;
  /** Source profile folder name; default "Default". */
  profile?: string;
  /** Overwrite an existing zemory profile for this platform. */
  replace?: boolean;
  /** Test seam: where zemory's browser profiles live. */
  browserRoot?: string;
  /** Test seam: use this source list instead of probing the real browsers. */
  sources?: CookieSource[];
}

/** Count rows per host in a cookie DB. Names only — values are never read. */
function hostCounts(dbPath: string, hosts: string[]): number {
  return jarCached(dbPath, `hosts|${hosts.join(",")}`, () => {
    const db = new Database(dbPath, { readonly: true });
    try {
      const like = hosts.map(() => "host_key LIKE ?").join(" OR ");
      const row = db.prepare(`SELECT COUNT(1) n FROM cookies WHERE ${like}`).get(...hosts.map((h) => `%${h}`)) as { n: number };
      return row?.n ?? 0;
    } finally {
      db.close();
    }
  });
}

export interface BorrowSource {
  from: string;
  label: string;
  profile: string;
  cookies: number;
  /**
   * WHY this source is offered — the count above does NOT say it, and a surface that shows only
   * a number reads as nonsense in the SSO case ("borrow from Chrome (0 cookies)"), which is the
   * exact confusion the junk-cookie fix was meant to end.
   * · `platform` = holds the platform's own live session ⇒ borrowing logs straight in.
   * · `sso`      = only the identity provider is signed in ⇒ borrowing gives a ONE-CLICK OAuth
   *                login (account chooser), not a direct one.
   */
  via: "platform" | "sso";
}

/**
 * First real browser profile that ACTUALLY holds a session for this platform.
 *
 * The UI asks this before offering "borrow" — offering a button that then fails with
 * "your browser is signed out too" is worse than not offering it. Counts rows only.
 */
export function findBorrowSource(platform: string, sources?: CookieSource[]): BorrowSource | null {
  const hosts = PLATFORM_HOSTS[platform];
  if (!hosts || !WIN) return null;
  const sessionLike = SESSION_COOKIE_LIKE[platform];
  // 🔴 PHIÊN NỀN THẮNG PHIÊN SSO — thứ tự này LOAD-BEARING, không phải sở thích.
  // Nguồn có phiên NỀN cho đăng nhập THẲNG; nguồn chỉ có SSO chỉ cho một cú bấm ở trang OAuth.
  // Quét một lượt "ai qualify trước thì thắng" là để THỨ TỰ THƯ MỤC quyết định, mà thứ tự đó là
  // chrome→edge→brave. Đo 2026-09-02 trên máy thật: chrome chỉ có phiên Google (0 phiên ChatGPT)
  // vẫn THẮNG brave đang giữ phiên nền thật ⇒ bề mặt mời đúng đường YẾU HƠN và giấu đường mạnh.
  // Nên: gặp phiên nền là trả NGAY; nguồn SSO chỉ được nhớ làm ĐƯỜNG LÙI.
  let ssoFallback: BorrowSource | null = null;
  for (const src of sources ?? cookieSources()) {
    for (const profile of listSourceProfiles(src)) {
      try {
        const jar = join(src.userData, profile, "Network", "Cookies");
        const n = hostCounts(jar, hosts);
        // "Has cookies" is NOT "is signed in": a jar must hold the SESSION cookie to be offered.
        // Offering a junk-cookie source sends the user to an empty login form (see SESSION_COOKIE_LIKE).
        if (n > 0 && (!sessionLike || sessionCount(jar, hosts, sessionLike) > 0)) {
          return { from: src.key, label: src.label, profile, cookies: n, via: "platform" };
        }
        // Platform session gone but the SSO provider still signed in ⇒ borrowing gives a one-click
        // OAuth login instead of a blank form (user chose 2026-09-02). Keep the FIRST such source.
        if (!ssoFallback && hasAuthSession(jar)) {
          ssoFallback = { from: src.key, label: src.label, profile, cookies: n, via: "sso" };
        }
      } catch {
        // Hồ sơ bị khoá/không đọc được ⇒ thử hồ sơ kế. Việc NÓI RA "đang khoá" là của
        // `borrowBlockedBy` — trộn vào đây thì một giá trị trả về phải mang hai nghĩa.
        continue;
      }
    }
  }
  if (ssoFallback) return ssoFallback;
  // Không tìm được nguồn ĐỌC ĐƯỢC. Nếu có nguồn bị khoá thì đó là câu trả lời KHÁC hẳn
  // ("cửa đang khoá") và người gọi phải phân biệt được — xem `borrowBlockedBy`.
  return null;
}

/**
 * Có nguồn cookie nào ĐANG BỊ KHOÁ vì trình duyệt còn mở không — trả về TÊN nguồn, hoặc null.
 *
 * Tách khỏi `findBorrowSource` thay vì nhồi một giá trị đặc biệt (`cookies: -1`) vào cùng kiểu
 * trả về: người gọi hiện đang làm `Boolean(findBorrowSource(...))`, nên một object 'khoá' sẽ
 * lặng lẽ thành `canBorrow: true` ⇒ UI mời **Mượn** rồi thất bại. Hai câu hỏi khác nhau —
 * "mượn được không" và "có phải đang khoá không" — thì hai hàm, không phải một kiểu trả về
 * mang cờ ngầm.
 *
 * Đo trên máy này 2026-09-02: Chromium giữ khoá độc quyền trên kho cookie khi đang chạy — đọc
 * thẳng ném `unable to open database file`, và `copyFileSync` ném **EBUSY**. Tức khi trình duyệt
 * còn mở thì KHÔNG có đường đọc nào; câu duy nhất dùng được cho người dùng là *đóng nó rồi thử
 * lại*. Bản cũ nuốt lỗi và báo 'không có trình duyệt nào còn phiên' — sai, và không chỉ được
 * việc phải làm.
 */
export function borrowBlockedBy(platform: string, sources?: CookieSource[]): string | null {
  const hosts = PLATFORM_HOSTS[platform];
  if (!hosts || !WIN) return null;
  for (const src of sources ?? cookieSources()) {
    for (const profile of listSourceProfiles(src)) {
      const p = join(src.userData, profile, "Network", "Cookies");
      try {
        hostCounts(p, hosts);
      } catch {
        return src.label;
      }
    }
  }
  return null;
}

/**
 * Copy ONE site's live session from a real browser profile into zemory's profile for
 * that platform. Returns what it kept/dropped so the caller can report honestly.
 */
/** One rename, retried while a just-closed browser lets go of its files (`tries` × 500 ms). */
function tryRename(from: string, to: string, tries = 1): boolean {
  for (let i = 0; i < tries; i++) {
    try { renameSync(from, to); return true; } catch { if (i + 1 < tries) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500); }
  }
  return false;
}

export function borrowCookies(opts: BorrowOptions): BorrowResult {
  const platform = opts.platform;
  const hosts = PLATFORM_HOSTS[platform];
  if (!hosts) return { ok: false, platform, error: `unknown platform '${platform}' (chatgpt · claude)` };
  if (!WIN) return { ok: false, platform, error: "borrowing cookies is implemented for Windows browsers only" };

  const sources = opts.sources ?? cookieSources();
  if (!sources.length) return { ok: false, platform, error: "no Chrome/Edge installation found" };
  const src = opts.from ? sources.find((s) => s.key === opts.from) : sources[0];
  if (!src) return { ok: false, platform, error: `unknown source '${opts.from}' (${sources.map((s) => s.key).join(" · ")})` };

  const profile = opts.profile ?? "Default";
  const srcCookies = join(src.userData, profile, "Network", "Cookies");
  const srcLocalState = join(src.userData, "Local State");
  if (!existsSync(srcCookies)) return { ok: false, platform, source: src.key, error: `no cookie store at ${srcCookies}` };

  // Nothing to borrow if the source is signed out of BOTH the platform and its SSO providers —
  // say so instead of producing an empty profile that fails later with a confusing "please log in".
  const sessionLike = SESSION_COOKIE_LIKE[platform];
  let platSess: boolean;
  let authSess: boolean;
  let available: number;
  try {
    available = hostCounts(srcCookies, hosts);
    platSess = sessionLike ? sessionCount(srcCookies, hosts, sessionLike) > 0 : available > 0;
    authSess = hasAuthSession(srcCookies);
  } catch (e) {
    return { ok: false, platform, source: src.key, error: `cannot read the source cookie store (browser may hold it open): ${e instanceof Error ? e.message : e}` };
  }
  // Neither a live platform session NOR a signed-in SSO provider ⇒ borrowing yields a signed-out
  // profile. Refuse with the real reason instead of a confusing "please log in" later.
  if (!platSess && !authSess) {
    const has = available ? `has ${available} ${hosts[0]} cookie(s) but no live session` : `has no ${hosts[0]} cookies and is not signed into Google/Microsoft`;
    return { ok: false, platform, source: src.key, sourceProfile: profile, error: `${src.label} profile '${profile}' ${has} — sign in there first, or pick another --profile` };
  }

  const target = join(opts.browserRoot ?? join(currentMemoryDir(), "browser"), platform);
  if (existsSync(target) && readdirSync(target).length && !opts.replace) {
    return { ok: false, platform, source: src.key, error: `zemory already has a ${platform} browser profile — pass --replace to overwrite it (its current session is lost)` };
  }
  // ĐỔI CHỖ, KHÔNG XOÁ. Đo 2026-07-30: cookie mượn về KHÔNG chắc mở được phiên (App-Bound
  // Encryption), mà profile bị thay có thể đang đăng nhập ngon lành — xoá thẳng là biến
  // một nút "thử xem có mượn được không" thành nút phá. Người gọi kiểm xong: mượn được
  // thì dọn bản lùi, không được thì `restoreProfile()` trả nguyên trạng.
  let backup: string | undefined;
  if (existsSync(target)) {
    backup = `${target}.bak-${process.hrtime.bigint().toString(36)}`;
    if (!tryRename(target, backup)) {
      // Locked. A browser of zemory's with no window (the person closed the sign-in window, the browser stayed in the
      // background) is closed and the move tried again; a window on screen is the person's: nothing is closed (13/12).
      const held = freeSlotProfile(target);
      if (held !== "freed" || !tryRename(target, backup, 20)) {
        const error = held === "open"
          ? "the sign-in window of this slot is open - sign in there, or close it and retry"
          : "the profile of this slot is locked by another program - close it and retry";
        return { ok: false, platform, source: src.key, error }; // never delete a live profile: EPERM mid-way hung /connect (13/12)
      }
    }
  }
  mkdirSync(join(target, "Default", "Network"), { recursive: true });

  try {
    copyFileSync(srcLocalState, join(target, "Local State")); // holds the app-bound key
    // KHÔNG copyFileSync cho cookie DB: Chromium chạy WAL, nên phần ghi gần nhất — đúng
    // cái cookie phiên vừa đăng nhập — còn nằm ở `Cookies-wal`, chưa vào file chính.
    // Chép file trần khi trình duyệt đang mở là lấy về một bản CŨ, và triệu chứng của nó
    // là "mượn xong vẫn báo chưa đăng nhập". `VACUUM INTO` đọc qua SQLite nên gộp cả WAL
    // và cho một bản sao nhất quán. (Đọc read-only ⇒ không đụng gì tới file gốc.)
    const srcDb = new Database(srcCookies, { readonly: true });
    try {
      srcDb.prepare("VACUUM INTO ?").run(join(target, "Default", "Network", "Cookies"));
    } finally {
      srcDb.close();
    }
  } catch (e) {
    rmSync(target, { recursive: true, force: true });
    if (backup) renameSync(backup, target);
    return { ok: false, platform, source: src.key, error: `copy failed (close ${src.label} and retry): ${e instanceof Error ? e.message : e}` };
  }

  // PRUNE: keep the target site + its identity providers (AUTH_HOSTS), drop everything else.
  // This is the step that keeps the feature defensible — zemory's profile ends up holding the
  // platform session and the SSO login it flows through, not the user's whole life (bank, mail…).
  let kept: number;
  let dropped: number;
  try {
    const db = new Database(join(target, "Default", "Network", "Cookies"));
    try {
      const keepHosts = [...hosts, ...AUTH_HOSTS];
      const like = keepHosts.map(() => "host_key LIKE ?").join(" OR ");
      const args = keepHosts.map((h) => `%${h}`);
      const before = (db.prepare(Q.countCookies).get() as { n: number }).n;
      db.prepare(`DELETE FROM cookies WHERE NOT (${like})`).run(...args);
      kept = (db.prepare(Q.countCookies).get() as { n: number }).n;
      dropped = before - kept;
      db.exec("VACUUM");
    } finally {
      db.close();
    }
  } catch (e) {
    rmSync(target, { recursive: true, force: true }); // never leave a half-pruned jar behind
    if (backup) renameSync(backup, target); // trả lại profile cũ
    return { ok: false, platform, source: src.key, error: `pruning failed, nothing kept: ${e instanceof Error ? e.message : e}` };
  }

  // The copied key can only be unwrapped by the browser it came from.
  writeFileSync(join(target, ".zemory-browser"), src.exe, "utf8");
  return { ok: true, platform, source: src.key, sourceProfile: profile, kept, dropped, browser: src.exe, backup };
}

/**
 * Trả profile về trạng thái trước khi mượn (mượn không ăn thì không được để lại hậu quả).
 *
 * 🔴 KIỂM BẢN LÙI CÒN ĐÓ TRƯỚC KHI PHÁ ĐÍCH (vá 2026-09-02, phản biện audit chỉ ra).
 * Thứ tự cũ là `rmSync(target)` rồi `renameSync(backup, target)` — cả hai trong MỘT `try` nuốt lỗi.
 * Bản lùi biến mất vì bất kỳ lý do (vòng dọn 6 giờ chạy trúng lúc `/connect` còn đang chờ
 * `scanWebPlatforms` mở trình duyệt · lỗi đĩa · người dùng xoá tay) ⇒ `rmSync` xoá THÀNH CÔNG
 * profile sống, `renameSync` ném, `catch` nuốt ⇒ **khe mất trắng cả profile mà không một dòng báo**.
 * Đây là kiểu hỏng tệ nhất theo `02_RULES`: nó không báo lỗi, nó phá rồi im.
 * Không còn bản lùi ⇒ THÔI, giữ nguyên hiện trạng: profile mượn-hụt vẫn tệ hơn không có gì.
 */
export function restoreProfile(target: string, backup: string): void {
  if (!existsSync(backup)) return;
  try {
    rmSync(target, { recursive: true, force: true });
    renameSync(backup, target);
  } catch {
    /* fail-open: bản lùi vẫn nằm cạnh đó, người dùng đổi tên tay được */
  }
}

/** Dọn bản lùi khi đã chắc chắn không cần nữa. */
export function dropBackup(backup: string): void {
  try {
    rmSync(backup, { recursive: true, force: true });
  } catch {
    /* để lại cũng vô hại */
  }
}
