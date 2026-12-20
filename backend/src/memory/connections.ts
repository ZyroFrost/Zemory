// "Connections" — the connection state of EACH source in Sources.
//
// Why it exists (user settled 2026-07-30): a login dialog popping up in the middle of a scan is
// the wrong kind — it appears exactly when nobody asked, and cannot answer the real
// question *"in the end, which source is connected, which is broken?"*. So the state is DISPLAYED
// as a table next to Sources: a source still connected gets a green tick, a broken source gets
// an exclamation mark with a reconnect button. The user clicks when they want, without being interrupted.
//
// MEASUREMENT PRINCIPLE (constitution article 12 — do not display numbers that cannot be measured):
//   · LOCAL source: connected = the agent's store folder IS STILL ON DISK. Measurable at once, cheap.
//   · WEB source: connected = the login session is still alive. Checking for real means OPENING A BROWSER, so
//     here only the result of the LATEST check is shown with its time — no making up "connected"
//     from a profile folder existing. Clicking the button does the real check.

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
  /** `source` as in Sources/scope tree: `codex` · `claude-code` · `chatgpt-web`… */
  source: string;
  label: string;
  kind: "local" | "web";
  /** The corresponding web platform (chatgpt/claude) — so the reconnect button knows whom to call. */
  platform?: string;
  /** The account slot of that platform ("main", "2", …). */
  account?: string;
  connected: boolean;
  /** The daemon is WATCHING the login window of this slot (after a "Log in" click): once the user finishes
   *  logging in the daemon picks it up + pulls by itself, the UI only needs to redraw. */
  watching?: boolean;
  /** A SHORT explanation, always something measurable: the store path, or the last check. */
  detail?: string;
  /**
   * The SAME sentence but as a CODE + PARAMETERS, so the UI composes it in its own language.
   *
   * Why it is needed: `detail` is a Vietnamese sentence pre-composed in the backend, so the UI has **no way**
   * to translate it — setting `lang=en` the Connections table still came out in Vietnamese (against `02_RULES` Language section).
   * ADDED rather than replacing `detail`: everything currently reading `detail` still runs unchanged, a UI that understands
   * the code uses the code. The day nobody reads `detail` any more, dropping it is a separate job, with checks.
   */
  detailCode?: "lastChecked" | "neverChecked" | "needLogin" | "storePath" | "storeGone" | "noStore";
  /** Name of the browser HOLDING THE LOCK on the cookie store — borrowable if it is closed. */
  borrowBlocked?: string;
  detailArgs?: { at?: string; who?: string; path?: string };
  /** Number of messages currently in memory for this source. */
  messages: number;
  /** Web platform: a session already exists in the real browser ⇒ reconnect with ONE click, no password. */
  canBorrow?: { from: string; label: string; profile: string; cookies: number } | null;
  /** Never checked even once (quite different from "checked and found broken"). */
  unknown?: boolean;
}

const WEB_LABEL: Record<string, { label: string; platform: string }> = {
  "chatgpt-web": { label: "ChatGPT (web)", platform: "chatgpt" },
  "claude-web": { label: "Claude.ai (web)", platform: "claude" },
  // `claude-cowork` is a SIDE LANE of the same claude.ai platform (`PLATFORMS.claude.sub`), not a
  // local source. Without this line it falls into the local branch because an `imports/cowork` folder exists on
  // disk ⇒ displayed as a "connected local store", WITH THE SAME NAME as itself in the Web chat tree. Measured
  // 2026-08-28: exactly the name `claude-cowork` showed TWICE on one screen — what the user caught.
  "claude-cowork": { label: "Cowork (claude.ai)", platform: "claude" },
  "gemini-web": { label: "Gemini (web)", platform: "gemini" },
  // THREE platforms named Copilot, THREE different systems (plan/07 §17.3) — the label must say which one, not leave
  // the bare word "copilot". Missing a line here and that lane does NOT show on /connections: measured
  // 2026-09-11, copilot-web was absent entirely from the 11 rows, exactly the kind of failure the
  // claude-cowork note above warned about.
  "copilot-web": { label: "GitHub Copilot", platform: "copilot" },
  "mscopilot-web": { label: "Microsoft Copilot", platform: "mscopilot" },
  "m365copilot-web": { label: "Microsoft 365 Copilot", platform: "m365copilot" },
  // The CONNECT-ONLY class added 2026-09-12. The label is the PLATFORM NAME, without "(cannot pull yet)": the state is
  // the state column's job (`login-only`), stuffing it into the name is a fact frozen in the wrong place
  // — the day the pull path opens, the name would still lie.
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
 * Every source present in Sources + its connection state.
 *
 * Listed from the REAL data in memory (`sessions.source`) rather than a hard
 * list — whatever Sources shows, this table has exactly that, no drift between them. The two
 * web platforms are always present even before any message is loaded, because they are exactly what needs connecting.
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
  // Web ALWAYS shows here: `/connections` is the source of the "＋ Add source" box, i.e. a DISCOVERY surface —
  // it must lay out every platform zemory supports with its real state. (The Sources tree is the opposite, showing only
  // platforms ALREADY used — two surfaces, two roles, see the "STANDARD SET" block (Vietnamese heading) in `scope.ts`.)
  // 🔴 The hard exception `s !== "gemini-web"` was REMOVED 2026-09-11: it was a trace of the time Gemini was not
  // supported, and since 10/09 Gemini really connects — leaving it made it the only logged-in platform
  // absent from both the Connections table and the Add source box. Same family as `copilot-web` missing a label.
  for (const s of Object.keys(WEB_LABEL)) seen.add(s);
  const auth = getWebAuth();
  // 🔴 THE NEWEST EVIDENCE WINS (bug measured 2026-09-02). `webAuth` is the result of the last CHECK — possibly
  // many days old; `webPull` is the result of the last PULL. When the machine changed its default browser
  // (Brave → Edge), `borrowCookies` moved the profile over and all 4 slots lost their session AT ONCE, but
  // `webAuth` still held `ok:true` from 29/08 ⇒ the surface reported "connected" for slots that had been `need-login` since 02/09.
  // Exactly what `02_RULES` calls a LYING surface, and it is even more dangerous since the auto-pull loop stopped opening the login
  // window: without a warning the slot dies SILENTLY, and nobody knows to click reconnect.
  const pull = getWebPull();

  const out: ConnectionRow[] = [];
  for (const source of [...seen].sort()) {
    const web = WEB_LABEL[source];
    const messages = byMessages.get(source) ?? 0;
    if (web) {
      // ONE ROW PER ACCOUNT. Conversations live per account: measured 2026-07-31, 3 Cowork sessions
      // the user needed sat in a Claude account other than the one logged in — merged into
      // one row you could not see that, and there was no place to connect the other account either.
      for (const acct of browserAccounts(web.platform)) {
        const key = acct === "main" ? web.platform : `${web.platform}#${acct}`;
        const st = auth[key];
        const pl = pull[key];
        // ONE function shared with the Sources tree (`webLaneLinked`) — a DUPLICATED source drifts sooner or
        // later, and it really did drift once in a day (see the note on `webLaneLinked`).
        const lost = webLaneLinked(st, pl) === false;
        // ONE call, reused in two places. The old version called `findBorrowSource` TWICE for the same row —
        // double the jar reads, and in principle two calls could return different results (the browser
        // closed/opened midway) ⇒ a row contradicting itself.
        const borrow = acct === "main" && st?.ok !== true ? findBorrowSource(web.platform) : undefined;
        out.push({
          source,
          label: acct === "main" ? web.label : `${web.label} · tài khoản ${acct}`,
          kind: "web",
          platform: web.platform,
          account: acct,
          connected: !lost && st?.ok === true,
          unknown: !st && !pl,
          // Connection lost ⇒ SAY what must be done, do not make the user guess: the auto-pull loop no longer
          // touches this slot (it may not open the login frame by itself), so only the click path remains.
          // Only CODE + parameters — the text people read is translated by the FE (`connDetail`, two dicts). The old version also
          // pre-composed a Vietnamese sentence into `detail` as a fallback for "old servers"; the 2026-09-07 audit measured
          // that sentence leaking into the "Where" row of the Sources tree whatever the language — the backend composing text for the
          // UI breaks the 0-hardcode rule (`02_RULES` Language section). `detail` now only remains in the local lane
          // (a store path — not text, nothing to translate).
          detailCode: lost ? "needLogin" : st ? "lastChecked" : "neverChecked",
          // 🔴 `pl` MAY BE ABSENT when `lost` is true. `lost` = `webLaneLinked(st,pl) === false`, and that function
          // returns false as soon as `st.ok === false` — it does not require a PULL record. The old version read `pl.at` directly
          // so a slot "tried to connect, failed, never pulled" made `listConnections` THROW, bringing down the whole
          // `/connections`. It lay dormant long because the only slot that was ever `ok:false` (chatgpt main) happened
          // to also have a `need-login` pull record; exposed 2026-09-11 when `m365copilot` fell into exactly that case.
          // 20/12 (PC): a lost slot keeps the account it had, so the row says which one to sign back into
          detailArgs: lost ? { at: pl?.at ?? st?.at, who: st?.who } : st ? { at: st.at, who: st.who } : undefined,
          // The message count belongs to the whole LANE (every account feeds into one lane) — written only on the first row so
          // it does not add up looking doubled.
          messages: acct === "main" ? messages : 0,
          canBorrow: borrow,
          // Cannot borrow BECAUSE THE BROWSER IS OPEN is a sentence entirely different from "there is no session" —
          // and it has something to do (close the browser), so it must reach the user.
          // 🔴 This sentence must survive even when an SSO-only borrow path EXISTS. Measured 2026-09-02: chrome qualifies
          // with a Google session ⇒ the "close Brave" hint was hidden, while Brave was where the real ChatGPT session
          // lived (the DIRECT login path). Only the `platform` borrow path is allowed to hide it.
          ...(lost && acct === "main" && borrow?.via !== "platform"
            ? { borrowBlocked: borrowBlockedBy(web.platform) ?? undefined }
            : {}),
        });
      }
      continue;
    }
    // Local: connected = the store folder is still on disk. Another machine syncing over has no store
    // here — that is NOT a broken link, just another machine's data.
    // The `known_stores` ledger has no row for this source ⇒ fall back to the adapter's DEFAULT path
    // (`~/<signature>`). Measured 2026-08-29: `claude-code-memory` reads `.claude/projects` together with
    // claude-code so it never had its own row in the ledger ⇒ the table judged "no store on this machine"
    // right on a machine holding 224 of its messages. No ledger entry ≠ no store.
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
 * The ACCOUNT SLOTS a platform currently has: `main` + every `<platform>-<acct>` folder.
 *
 * Conversations live per ACCOUNT, not per platform — measured 2026-07-31: three Cowork sessions that needed looking
 * up again sat in a Claude account other than the one logged in. Without slots, getting them
 * meant logging out of the one in use, i.e. giving up this session to get the other.
 */
// 🔴 COPY REMOVED (2026-08-28). This function used to copy the whole logic of `accountsOf` in
// `memory/scanweb.ts` — the same fact in TWO places, exactly what facet ③ of `audit` calls
// a **DUPLICATED SOURCE**. The price measured that very day: the patch filtering backup folders (`…bak-…`) went
// into `accountsOf` but did NOT cover this path, so the "Connections" table still showed two phantom slots
// (`account 2.chrome-bak-…`, shown in Vietnamese) with a Link button — right on the surface the user looks at.
// Now it calls the original directly: one place to fix, every surface follows.
const browserAccounts = accountsOf;

/** Browser profile folder of an account slot. */
export function webProfileDir(platform: string, account?: string): string {
  const a = (account ?? "main").trim();
  return join(currentMemoryDir(), "browser", !a || a === "main" ? platform : platform + "-" + a);
}
