// Borrow an ALREADY SIGNED-IN session from the browser the user actually uses, so
// nobody has to type a password into a window zemory opened.
//
// Why this exists (user, 2026-07-30): being asked for a password is both annoying and
// suspicious-looking — *"a cookie that's already there should be used"*. Correct: a live session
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
      // 🔴 MISSING FROM THE START, caught by the user 2026-09-02 (*"when you open that browser, take the web cookie it already has"*).
      // This list only had Chrome + Edge, while **this machine's default browser is Brave**
      // — and zemory itself opens Brave (`opening chatgpt window in brave.exe` in the log). So
      // the user's real session lived in Brave, which the borrower **never looked at**: it reported
      // "no browser still has a session" while the session sat right there.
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
  // LINK-ONLY class platform (2026-09-10). Gemini signs in WITH the Google session, so the platform's host is
  // `google.com` — the same as AUTH_HOSTS, and that is why the Borrow path makes sense here: a user already signed
  // in to Google in their browser does not have to type anything again.
  gemini: ["gemini.google.com", "google.com"],
  copilot: ["github.com"],
  // Microsoft's two Copilot platforms: the session lives on their own domains; the existing AUTH_HOSTS handle
  // the Microsoft sign-in part so there is no need to put login.* in here.
  mscopilot: ["copilot.microsoft.com"],
  m365copilot: ["m365.cloud.microsoft", "copilot.cloud.microsoft"],
  // LINK-ONLY class platform added 2026-09-12. Kept NARROW — exactly the platform's domain, not dragging in the parent domain: `grok`
  // signs in through X but putting `x.com` here would copy the user's whole social network session into
  // zemory's profile, far wider than this job needs. Anyone already signed in to X is not covered by `AUTH_HOSTS`
  // — they sign in once in the window, exactly the default path of this class.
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
  // The cookie name must PROVE a session, not be a passing cookie (lesson 2026-09-02: a stray cookie
  // of chatgpt.com made the surface offer borrowing from a source with NO session). `__Secure-1PSID` = Google signed
  // in · `user_session` = GitHub signed in.
  gemini: "__Secure-1PSID",
  copilot: "user_session",
  // ⚠ `mscopilot` STILL NOT MEASURED (this machine has no personal Microsoft account — user settled 2026-09-11
  // *"not needed, I don't have that account"*). The name is kept from public docs; if wrong the consequence is NOT offering borrow
  // (a miss), not wrongly offering an empty source — the safer direction.
  mscopilot: "%ESTSAUTH%",
  // 🔴 `m365copilot` MEASURED 2026-09-11 and the old name (`%ESTSAUTH%`) WAS WRONG — wrong in the worst way: this function
  // requires the cookie on the PLATFORM'S HOST, while `ESTSAUTH` lives at `login.microsoftonline.com` (the identity
  // provider), not at `m365.cloud.microsoft`. Result: `jarHasSession` returned **false** for a slot
  // THAT WAS signed in — measured on the very profile that had just read out 11 real conversations. Two things broke as a result:
  // `restoreShelvedSession` never gave the session back (it requires the bak to have `true`), and the auto-pull loop read
  // "this slot lost its session" and skipped it forever.
  // The name MEASURED on the platform's host: `OhpAuth` (SESSION cookie, 3,498 bytes, `m365.cloud.microsoft`) —
  // the same jar also has a durable `OhpToken` on `.m365.cloud.microsoft`. Use `Ohp%` to cover both without
  // touching passing cookies (`CS` · `NavSS` · `SSREnabled` none carry the letters Ohp).
  m365copilot: "Ohp%",
  // ── LINK-ONLY class platforms added 2026-09-12: `null` = **NOT YET MEASURED**, and that is a deliberate statement,
  // not a blank. The machine that built them has no account (user: *"I don't have an account"*), so the session
  // cookie name could not be measured — and GUESSING already cost us right here: `m365copilot` once declared
  // `%ESTSAUTH%` from public docs and that name was WRONG, making `jarHasSession` return `false` for a
  // slot THAT WAS signed in and then dragging two layers of failure with it. `null` goes into the existing "cannot conclude" branch
  // of `jarHasSession` (returns `null` = *hands off*) and of the two Borrow paths — so we lose the junk-source
  // filter, NOT the function. Once the real name is measured, fill it in here, do not leave it blank.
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
 * 🔴 WIDER than one site ON PURPOSE — user chose this 2026-09-02 (*"it has to have the cookie show up on the web
 * when signed in"*), knowing the tradeoff: the Google/Microsoft SSO session (the master key to
 * Gmail/Drive) then lives in zemory's LOCAL profile under `data/browser/` (gitignored, encrypted
 * per-machine — constitution article 14). This overrides the original header rule "borrows ONE site's cookies,
 * not the jar". Still narrow: only these identity providers, never bank/mail/arbitrary sites.
 */
const AUTH_HOSTS = ["accounts.google.com", "google.com", "login.microsoftonline.com", "login.live.com", "appleid.apple.com"];

/** Whether an identity provider in AUTH_HOSTS holds a LIVE session (names only). */
function hasAuthSession(dbPath: string): boolean {
  if (!existsSync(dbPath)) return false;
  // This question does NOT depend on the platform — every platform asks exactly the same, so before the cache it was repeated
  // exactly N-platforms times on the same jar. This is the most expensive part of a scan.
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
 * Cache of cookie-jar read results by (jar path · modification time · question).
 *
 * 🔴 Why it is needed — MEASURED 2026-09-12 during the audit: `/connections` took **10–12 seconds** on a WARM run, and
 * digging down the cost was not in the reading (the three jars together are only **0.6 MB**) but in **OPENING** the
 * SQLite file held by the user's own browser: one scan of the three jars took **1,455 ms**. And
 * `listConnections` asked those same three jars again for EACH platform — `hostCounts` · `sessionCount` ·
 * `hasAuthSession` — so 12 platforms became ~17 s. One-variable A/B measurement: 6 old platforms 7.3 s · 12 platforms 16.2 s. So
 * the round adding six LINK-ONLY platforms doubled a cost that was already expensive.
 *
 * Cached by **file modification time**, not just by time: the user signing in to the browser changes the cookie
 * jar ⇒ the cache key drifts by itself ⇒ the next run really reads again. The 30-second cap is the second net for the case where
 * Chromium still holds changes in the WAL without touching the main file. The oldest window one can see is therefore
 * 30 seconds, and all it affects is the HINT *"can borrow from Chrome"* — not a write decision.
 */
const JAR_TTL_MS = 30_000;
const jarCache = new Map<string, { at: number; mtimeMs: number; v: number | boolean }>();
/** Jars that CANNOT BE OPENED, remembered per run — see `jarCached`. */
const jarUnreadable = new Map<string, number>();

/** Number of runs that REALLY touched the jar, and number of runs saved by the cache. For MEASURING only — see `jarProbeCounters`. */
const jarProbe = { opened: 0, skipped: 0 };

/**
 * Count jar touches, so the gate can measure what the fix promises.
 *
 * Why it must be exposed: the effect here is **not doing something**, and "not doing" cannot be observed
 * from the return value — the two versions (with and without cache) return exactly the same, only the time differs. Anchoring the gate
 * on time makes it flaky by machine; anchoring on the counter measures the mechanism itself. Without it,
 * this fix rots away while every gate stays green — exactly how `/connections` slid to 16 seconds with no one
 * knowing (audit 2026-09-12).
 */
export function jarProbeCounters(): { opened: number; skipped: number } {
  return { ...jarProbe };
}

/** Test seam: drop the cache so a case that builds a jar then reads it again in the same process does not see the old value. */
export function clearJarCache(): void {
  jarCache.clear();
  jarUnreadable.clear();
  jarProbe.opened = 0;
  jarProbe.skipped = 0;
}

/**
 * 🔴 THE REALLY EXPENSIVE PART, measured 2026-09-12: **a jar that CANNOT be opened**. A running browser holds the lock on
 * its `Cookies`, and one failing `new Database(...)` takes **1,448 ms** before it gives up and throws — while
 * two jars that open cost only **0–1 ms**. The old code retried that same locked jar for EACH platform, so
 * `/connections` = number of platforms × 1.45 s: measured 12 platforms **17.4 s**, and `findBorrowSource` 12 platforms **16.2 s**.
 * The six platforms added today did not create this cost — they only doubled it (6 platforms: 7.3 s).
 *
 * So the cache here has TWO parts: the result read (by file modification time — the user signing in changes the jar,
 * the key drifts by itself, it really reads again) **and** the event *"this jar cannot be opened"*. The second part is the one
 * that saves time: remember once then throw AT ONCE, instead of waiting out 1.45 s for every platform.
 * Outside behaviour does NOT change — it still throws exactly as before, callers still `try/catch` as before.
 * The cost: after closing the browser it takes at most 30 seconds for zemory to see the jar can open. Acceptable,
 * since all that is affected is the HINT *"can borrow from Chrome"*, not a write.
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
    return read(); // cannot stat ⇒ do not cache — read directly, fail-open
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
  /** The old profile copy moved aside — call restoreProfile() to put it back as it was. */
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
  // 🔴 A PLATFORM SESSION BEATS AN SSO SESSION — this order is LOAD-BEARING, not a preference.
  // A source with a PLATFORM session gives DIRECT sign-in; a source with only SSO gives just one click on the OAuth page.
  // Scanning once with "whoever qualifies first wins" lets the FOLDER ORDER decide, and that order is
  // chrome→edge→brave. Measured 2026-09-02 on a real machine: chrome with only a Google session (0 ChatGPT sessions)
  // still BEAT brave holding a real platform session ⇒ the surface offered exactly the WEAKER path and hid the strong one.
  // So: on meeting a platform session return AT ONCE; an SSO source is only remembered as a FALLBACK.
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
        // Profile locked/unreadable ⇒ try the next profile. SAYING "it is locked" is the job of
        // `borrowBlockedBy` — mixing it in here would make one return value carry two meanings.
        continue;
      }
    }
  }
  if (ssoFallback) return ssoFallback;
  // No READABLE source found. If some source is locked, that is a COMPLETELY different answer
  // ("the door is locked") and the caller must be able to tell — see `borrowBlockedBy`.
  return null;
}

/**
 * Is any cookie source CURRENTLY LOCKED because the browser is still open — returns the source NAME, or null.
 *
 * Split from `findBorrowSource` instead of stuffing a special value (`cookies: -1`) into the same return
 * type: callers currently do `Boolean(findBorrowSource(...))`, so a 'locked' object would
 * silently become `canBorrow: true` ⇒ the UI offers **Borrow** and then fails. Two different questions —
 * "can we borrow" and "is it locked" — means two functions, not one return type
 * carrying a hidden flag.
 *
 * Measured on this machine 2026-09-02: Chromium holds an exclusive lock on the cookie jar while running — reading
 * directly throws `unable to open database file`, and `copyFileSync` throws **EBUSY**. So while the browser
 * is open there is NO read path; the only sentence useful to the user is *close it and try
 * again*. The old version swallowed the error and reported 'no browser still has a session' — wrong, and it did not point to
 * what had to be done.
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
  // SWAP, DO NOT DELETE. Measured 2026-07-30: borrowed cookies are NOT sure to open the session (App-Bound
  // Encryption), while the replaced profile may be signed in perfectly well — deleting outright turns
  // a "try whether borrowing works" button into a destroy button. The caller checks after: borrowing works
  // ⇒ clean up the fallback copy, does not ⇒ `restoreProfile()` puts it back as it was.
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
    // NO copyFileSync for the cookie DB: Chromium runs WAL, so the most recent write — exactly
    // the session cookie just signed in — still sits in `Cookies-wal`, not yet in the main file.
    // Copying the bare file while the browser is open gets an OLD copy, and its symptom
    // is "borrowed but still says not signed in". `VACUUM INTO` reads through SQLite so it folds in the WAL
    // and gives a consistent copy. (Read-only ⇒ nothing touches the original file.)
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
    if (backup) renameSync(backup, target); // give back the old profile
    return { ok: false, platform, source: src.key, error: `pruning failed, nothing kept: ${e instanceof Error ? e.message : e}` };
  }

  // The copied key can only be unwrapped by the browser it came from.
  writeFileSync(join(target, ".zemory-browser"), src.exe, "utf8");
  return { ok: true, platform, source: src.key, sourceProfile: profile, kept, dropped, browser: src.exe, backup };
}

/**
 * Put the profile back to its state before borrowing (a borrow that did not work must leave no consequences).
 *
 * 🔴 CHECK THE FALLBACK COPY IS STILL THERE BEFORE DESTROYING THE TARGET (fix 2026-09-02, pointed out by an audit critique).
 * The old order was `rmSync(target)` then `renameSync(backup, target)` — both in ONE error-swallowing `try`.
 * The fallback copy vanishing for any reason (the 6-hour cleanup loop running right while `/connect` was still waiting for
 * `scanWebPlatforms` to open the browser · a disk error · the user deleting by hand) ⇒ `rmSync` SUCCESSFULLY deleted
 * the live profile, `renameSync` threw, `catch` swallowed ⇒ **the slot lost its whole profile without a single line reported**.
 * This is the worst kind of failure by `02_RULES`: it reports no error, it destroys and goes silent.
 * No fallback copy left ⇒ STOP, keep things as they are: a half-borrowed profile is still better than nothing.
 */
export function restoreProfile(target: string, backup: string): void {
  if (!existsSync(backup)) return;
  try {
    rmSync(target, { recursive: true, force: true });
    renameSync(backup, target);
  } catch {
    /* fail-open: the fallback copy still sits next to it, the user can rename it by hand */
  }
}

/** Clean up the fallback copy once it is certain it is no longer needed. */
export function dropBackup(backup: string): void {
  try {
    rmSync(backup, { recursive: true, force: true });
  } catch {
    /* leaving it is harmless too */
  }
}
