// "Liên kết" — trạng thái kết nối của TỪNG nguồn trong Sources.
//
// Vì sao có (user chốt 2026-07-30): hộp thoại đăng nhập tự nhảy ra giữa lúc quét là
// kiểu sai — nó xuất hiện đúng lúc người ta không hỏi, và không trả lời được câu hỏi
// thật là *"rốt cuộc nguồn nào đang nối, nguồn nào đứt?"*. Nên trạng thái được TRƯNG
// RA thành một bảng cạnh Sources: nguồn nào còn nối thì tick xanh, nguồn nào đứt thì
// chấm than kèm nút nối lại. Người dùng bấm khi họ muốn, không bị hỏi ngang.
//
// NGUYÊN TẮC ĐO (điều 12 — không trưng số không đo được):
//   · nguồn LOCAL: nối = thư mục store của agent CÒN TRÊN ĐĨA. Đo được ngay, rẻ.
//   · nguồn WEB: nối = phiên đăng nhập còn sống. Kiểm thật thì phải MỞ TRÌNH DUYỆT, nên
//     ở đây chỉ hiện kết quả của lần kiểm GẦN NHẤT kèm thời điểm — không bịa "đang nối"
//     từ việc có sẵn thư mục profile. Bấm nút mới đi kiểm thật.

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { currentMemoryDir, openMemory } from "./db.js";
import { allAdapters } from "./adapters/index.js";
import { borrowBlockedBy, findBorrowSource } from "./borrowcookies.js";
import { accountsOf, webLaneLinked } from "./webslots.js";
import { getWebAuth, getWebPull } from "../config/settings.js";
import { Q } from "./store/queries.js";

export interface ConnectionRow {
  /** `source` như trong Sources/scope tree: `codex` · `claude-code` · `chatgpt-web`… */
  source: string;
  label: string;
  kind: "local" | "web";
  /** Nền web tương ứng (chatgpt/claude) — để nút nối lại biết gọi ai. */
  platform?: string;
  /** Khe tài khoản của nền đó ("main", "2", …). */
  account?: string;
  connected: boolean;
  /** Daemon đang CANH cửa sổ đăng nhập của khe này (sau một cú "Đăng nhập"): người dùng đăng
   *  nhập xong là daemon tự nhận + tự kéo, UI chỉ cần vẽ lại. */
  watching?: boolean;
  /** Câu giải thích NGẮN, luôn là thứ đo được: đường dẫn store, hoặc lần kiểm cuối. */
  detail?: string;
  /**
   * CÙNG câu đó nhưng ở dạng MÃ + THAM SỐ, để UI tự ghép theo ngôn ngữ của nó.
   *
   * Vì sao cần: `detail` là câu tiếng Việt đã ghép sẵn ở backend, nên UI **không có cách nào**
   * dịch — bật `lang=en` là bảng Liên kết vẫn ra tiếng Việt (trái `02_RULES §Ngôn ngữ`).
   * Thêm MỚI chứ không thay `detail`: mọi thứ đang đọc `detail` vẫn chạy y nguyên, UI nào hiểu
   * mã thì dùng mã. Ngày không còn ai đọc `detail` nữa thì bỏ nó đi là việc riêng, có kiểm.
   */
  detailCode?: "lastChecked" | "neverChecked" | "needLogin" | "storePath" | "storeGone" | "noStore";
  /** Tên trình duyệt đang GIỮ KHOÁ kho cookie — mượn được nếu đóng nó. */
  borrowBlocked?: string;
  detailArgs?: { at?: string; who?: string; path?: string };
  /** Số tin đang có trong bộ nhớ của nguồn này. */
  messages: number;
  /** Nền web: có phiên sẵn trong trình duyệt thật ⇒ nối lại bằng MỘT bấm, khỏi mật khẩu. */
  canBorrow?: { from: string; label: string; profile: string; cookies: number } | null;
  /** Chưa từng kiểm lần nào (khác hẳn "đã kiểm và thấy đứt"). */
  unknown?: boolean;
}

const WEB_LABEL: Record<string, { label: string; platform: string }> = {
  "chatgpt-web": { label: "ChatGPT (web)", platform: "chatgpt" },
  "claude-web": { label: "Claude.ai (web)", platform: "claude" },
  // `claude-cowork` là LANE PHỤ của cùng nền claude.ai (`PLATFORMS.claude.sub`), không phải
  // nguồn local. Thiếu dòng này nó rơi xuống nhánh local vì có thư mục `imports/cowork` trên
  // đĩa ⇒ bày ra như một "kho local đang nối", TRÙNG TÊN với chính nó ở cây Web chat. Đo
  // 2026-08-28: đúng cái tên `claude-cowork` hiện HAI LẦN trên một màn — thứ user đang bắt.
  "claude-cowork": { label: "Cowork (claude.ai)", platform: "claude" },
  "gemini-web": { label: "Gemini (web)", platform: "gemini" },
  // BA nền tên Copilot, BA hệ khác nhau (plan/07 §17.3) — nhãn phải nói rõ cái nào, không để
  // trơ chữ "copilot". Thiếu dòng nào ở đây thì lane đó KHÔNG hiện trên /connections: đo
  // 2026-09-11 là copilot-web vắng mặt hẳn khỏi 11 hàng, đúng kiểu hỏng mà chú thích
  // claude-cowork phía trên đã cảnh báo.
  "copilot-web": { label: "GitHub Copilot", platform: "copilot" },
  "mscopilot-web": { label: "Microsoft Copilot", platform: "mscopilot" },
  "m365copilot-web": { label: "Microsoft 365 Copilot", platform: "m365copilot" },
  // Hạng CHỈ-NỐI thêm 2026-09-12. Nhãn là TÊN NỀN, không kèm chữ "(chưa kéo được)": trạng thái là
  // việc của cột trạng thái (`login-only`), nhét nó vào tên là một sự thật bị đóng băng sai chỗ
  // — ngày đường kéo mở thì cái tên vẫn nói dối.
  "grok-web": { label: "Grok", platform: "grok" },
  "deepseek-web": { label: "DeepSeek", platform: "deepseek" },
  "perplexity-web": { label: "Perplexity", platform: "perplexity" },
  "mistral-web": { label: "Le Chat (Mistral)", platform: "mistral" },
  "qwen-web": { label: "Qwen Chat", platform: "qwen" },
  "kimi-web": { label: "Kimi", platform: "kimi" },
};

const LOCAL_LABEL: Record<string, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  continue: "Continue",
  lmstudio: "LM Studio",
  cowork: "Cowork",
};

/**
 * Should `liveConnections` spend a browser probe on this lane now? Probing is a CDP round-trip
 * into a real browser profile — measured 2026-09-07: `/connections` took 29–30 s because every
 * disconnected web lane was probed on EVERY load of the Sources panel (async, so /ping stayed at
 * 60–230 ms, but 30 s per open is still 30 s the user waits). A probe result is reused for
 * `ttlMs`; `/connect` (the user's explicit click) never consults this — it always tries.
 */
export function probeDue(lastAt: number | undefined, now: number, ttlMs: number): boolean {
  return lastAt === undefined || now - lastAt >= ttlMs;
}

/**
 * Mọi nguồn có mặt trong Sources + trạng thái liên kết của nó.
 *
 * Liệt kê theo dữ liệu THẬT trong bộ nhớ (`sessions.source`) chứ không theo một danh
 * sách cứng — Sources hiện gì thì bảng này có đúng cái đó, khỏi lệch nhau. Riêng hai
 * nền web thì luôn có mặt kể cả khi chưa nạp tin nào, vì đó chính là thứ cần nối.
 */
/** Local sources zemory writes itself, with no adapter: the letters (`MAIL_SOURCE` of `mail-gm.ts`, store `mail/mail.db`). */
const GM_BUILT_IN = new Set(["zemory-mail"]);

export function listConnections(dbPath?: string): ConnectionRow[] {
  const db = openMemory(dbPath);
  let rows: { source: string; origin: string; n: number }[];
  let stores: { root: string; source: string }[];
  try {
    rows = db
      .prepare(
        // the count each session already keeps (as ingest's stats read it): the JOIN over every message took 9.5 s on the
        // synchronous driver and froze the daemon on each Accounts read - same 12 rows, same numbers, 31 ms (measured 16/12)
        `SELECT source, origin, COALESCE(SUM(message_count),0) AS n FROM sessions GROUP BY source, origin`,
      )
      .all() as { source: string; origin: string; n: number }[];
    stores = db.prepare(Q.knownStores).all() as { root: string; source: string }[];
  } finally {
    db.close();
  }

  const byMessages = new Map(rows.map((r) => [r.source, r.n]));
  const seen = new Set(rows.map((r) => r.source));
  // Web LUÔN hiện ở đây: `/connections` là nguồn của hộp "＋ Thêm nguồn", tức bề mặt KHÁM PHÁ —
  // nó phải bày đủ mọi nền zemory hỗ trợ kèm trạng thái thật. (Cây Nguồn thì ngược lại, chỉ bày
  // nền ĐÃ dùng — hai bề mặt hai vai, xem khối "BỘ CHUẨN" ở `scope.ts`.)
  // 🔴 Ngoại lệ cứng `s !== "gemini-web"` ĐÃ GỠ 2026-09-11: nó là vết của thời Gemini chưa được
  // hỗ trợ, và từ 10/09 thì Gemini đã nối được thật — để nguyên là nền duy nhất đã đăng nhập mà
  // vắng mặt khỏi bảng Liên kết lẫn hộp Thêm nguồn. Cùng họ với việc `copilot-web` thiếu nhãn.
  for (const s of Object.keys(WEB_LABEL)) seen.add(s);
  const auth = getWebAuth();
  // 🔴 BẰNG CHỨNG MỚI NHẤT THẮNG (bug đo 2026-09-02). `webAuth` là kết quả lần KIỂM cuối — có thể
  // đã nhiều ngày tuổi; `webPull` là kết quả lần KÉO cuối. Khi máy đổi trình duyệt mặc định
  // (Brave → Edge) thì `borrowCookies` dời profile sang bên và cả 4 khe mất phiên NGAY, nhưng
  // `webAuth` vẫn giữ `ok:true` từ 29/08 ⇒ bề mặt báo "đã nối" cho khe đang `need-login` từ 02/09.
  // Đúng thứ `02_RULES` gọi là bề mặt NÓI DỐI, và nó còn nguy hơn từ khi vòng tự kéo thôi mở cửa
  // sổ đăng nhập: không có cảnh báo thì khe chết IM LẶNG, không ai biết mà bấm nối lại.
  const pull = getWebPull();

  const out: ConnectionRow[] = [];
  for (const source of [...seen].sort()) {
    const web = WEB_LABEL[source];
    const messages = byMessages.get(source) ?? 0;
    if (web) {
      // MỘT DÒNG MỖI TÀI KHOẢN. Hội thoại nằm theo tài khoản: đo 2026-07-31, 3 phiên
      // Cowork user cần nằm ở một tài khoản Claude khác cái đang đăng nhập — gộp thành
      // một dòng thì không nhìn ra điều đó, và cũng không có chỗ để nối tài khoản kia.
      for (const acct of browserAccounts(web.platform)) {
        const key = acct === "main" ? web.platform : `${web.platform}#${acct}`;
        const st = auth[key];
        const pl = pull[key];
        // MỘT hàm dùng chung với cây Nguồn (`webLaneLinked`) — nguồn TRÙNG thì sớm muộn cũng
        // lệch, và nó đã lệch thật một lượt trong ngày (xem chú thích ở `webLaneLinked`).
        const lost = webLaneLinked(st, pl) === false;
        // MỘT lời gọi, dùng lại hai chỗ. Bản cũ gọi `findBorrowSource` HAI lần cho cùng một hàng —
        // tốn gấp đôi phép đọc jar, và về nguyên tắc hai lời gọi có thể trả khác nhau (trình duyệt
        // đóng/mở giữa chừng) ⇒ một hàng tự mâu thuẫn.
        const borrow = acct === "main" && st?.ok !== true ? findBorrowSource(web.platform) : undefined;
        out.push({
          source,
          label: acct === "main" ? web.label : `${web.label} · tài khoản ${acct}`,
          kind: "web",
          platform: web.platform,
          account: acct,
          connected: !lost && st?.ok === true,
          unknown: !st && !pl,
          // Mất kết nối thì NÓI RA việc phải làm, đừng bắt người dùng đoán: vòng tự kéo đã thôi
          // đụng khe này (không được tự bật khung đăng nhập), nên chỉ còn đường người bấm.
          // Chỉ MÃ + tham số — chữ người đọc do FE dịch (`connDetail`, hai dict). Bản cũ còn ghép
          // sẵn một câu tiếng Việt vào `detail` làm đường lùi cho "server cũ"; audit 2026-09-07 đo
          // được câu đó lọt ra hàng "Where" của cây Nguồn bất kể ngôn ngữ — backend ghép chữ cho
          // UI là trái luật 0-hardcode (`02_RULES §Ngôn ngữ`). `detail` nay chỉ còn ở lane local
          // (đường kho — không phải chữ, không phải dịch).
          detailCode: lost ? "needLogin" : st ? "lastChecked" : "neverChecked",
          // 🔴 `pl` CÓ THỂ VẮNG khi `lost` đúng. `lost` = `webLaneLinked(st,pl) === false`, mà hàm
          // đó trả false chỉ cần `st.ok === false` — không đòi có sổ KÉO. Bản cũ đọc thẳng `pl.at`
          // nên khe "đã thử nối, hỏng, chưa kéo lần nào" làm `listConnections` NÉM, kéo sập cả
          // `/connections`. Nằm im được lâu vì khe duy nhất từng `ok:false` (chatgpt main) tình cờ
          // cũng có sổ kéo `need-login`; lộ ra 2026-09-11 khi `m365copilot` rơi đúng ca đó.
          detailArgs: lost ? { at: pl?.at ?? st?.at } : st ? { at: st.at, who: st.who } : undefined,
          // Số tin là của cả LANE (mọi tài khoản dồn về một lane) — chỉ ghi ở dòng đầu để
          // không cộng dồn nhìn như nhân đôi.
          messages: acct === "main" ? messages : 0,
          canBorrow: borrow,
          // Mượn không được VÌ TRÌNH DUYỆT ĐANG MỞ là một câu khác hẳn "không có phiên nào" —
          // và nó có việc để làm (đóng trình duyệt), nên phải tới được người dùng.
          // 🔴 Câu này phải sống sót cả khi ĐÃ CÓ đường mượn chỉ-SSO. Đo 2026-09-02: chrome qualify
          // bằng phiên Google ⇒ chỉ dẫn "đóng Brave" bị che, trong khi Brave mới là nơi giữ phiên
          // ChatGPT thật (đường đăng nhập THẲNG). Chỉ đường mượn `platform` mới được phép che nó.
          ...(lost && acct === "main" && borrow?.via !== "platform"
            ? { borrowBlocked: borrowBlockedBy(web.platform) ?? undefined }
            : {}),
        });
      }
      continue;
    }
    // Local: nối = còn thư mục store trên đĩa. Máy khác đồng bộ sang thì không có store
    // ở đây — đó KHÔNG phải đứt liên kết, chỉ là dữ liệu của máy khác.
    // Sổ `known_stores` không có hàng cho nguồn này ⇒ lùi về đường MẶC ĐỊNH của adapter
    // (`~/<signature>`). Đo 2026-08-29: `claude-code-memory` đọc chung `.claude/projects` với
    // claude-code nên chưa từng có hàng riêng trong sổ ⇒ bảng phán "không có kho trên máy này"
    // ngay trên máy đang có 224 tin của nó. Thiếu sổ ≠ thiếu kho.
    // The letters between machines (`mail-gm.ts` MAIL_SOURCE) have no adapter: their store is this machine's mail.db (the path of
    // `mail.ts` mailDbPath, not imported here: mail.ts reaches this file through mail-gm). 13/12: the adapter path it looked for
    // never exists, so it read "no store on this machine" and warned on this machine's whole row of the Sources tree.
    if (GM_BUILT_IN.has(source)) {
      const root = join(currentMemoryDir(), "mail", "mail.db");
      const has = existsSync(root);
      out.push({ source, label: LOCAL_LABEL[source] ?? source, kind: "local", connected: has, detail: root, detailCode: has ? "storePath" : "noStore", detailArgs: { path: root }, messages });
      continue;
    }
    let mine = stores.filter((s) => s.source === source);
    if (!mine.length) {
      const sig = allAdapters().find((a) => a.source === source)?.signature;
      if (sig) mine = [{ root: join(homedir(), sig), source }];
    }
    const alive = mine.filter((s) => existsSync(s.root));
    out.push({
      source,
      label: LOCAL_LABEL[source] ?? source,
      kind: "local",
      connected: alive.length > 0,
      detail: alive.length ? alive[0].root : mine.length ? `store đã biết nhưng không còn trên đĩa: ${mine[0].root}` : "không có store trên máy này (dữ liệu đồng bộ từ máy khác)",
      detailCode: alive.length ? "storePath" : mine.length ? "storeGone" : "noStore",
      detailArgs: alive.length ? { path: alive[0].root } : mine.length ? { path: mine[0].root } : undefined,
      messages,
    });
  }
  return out;
}

/**
 * Các KHE TÀI KHOẢN đang có của một nền: `main` + mọi thư mục `<platform>-<acct>`.
 *
 * Hội thoại nằm theo TÀI KHOẢN, không theo nền — đo 2026-07-31: ba phiên Cowork cần tra
 * lại nằm ở một tài khoản Claude khác cái đang đăng nhập. Không có khe thì muốn lấy chúng
 * phải đăng xuất cái đang dùng, tức đổi mất phiên này để lấy phiên kia.
 */
// 🔴 BẢN SAO ĐÃ GỠ (2026-08-28). Hàm này từng chép nguyên logic của `accountsOf` bên
// `memory/scanweb.ts` — cùng một sự thật ở HAI nơi, đúng thứ mặt ③ của `audit` gọi là
// **NGUỒN TRÙNG**. Cái giá đo được ngay hôm nay: bản vá lọc thư mục sao lưu (`…bak-…`) áp
// vào `accountsOf` nhưng KHÔNG phủ đường này, nên bảng "Liên kết" vẫn bày hai khe ma
// (`tài khoản 2.chrome-bak-…`) kèm nút Link — trên đúng bề mặt người dùng nhìn.
// Nay gọi thẳng bản gốc: một chỗ sửa, mọi bề mặt ăn theo.
const browserAccounts = accountsOf;

/** Thư mục profile trình duyệt của một khe tài khoản. */
export function webProfileDir(platform: string, account?: string): string {
  const a = (account ?? "main").trim();
  return join(currentMemoryDir(), "browser", !a || a === "main" ? platform : platform + "-" + a);
}
