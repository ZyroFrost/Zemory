// Account slots of web sources — a SHARED primitive.
//
// Split into its own module 2026-08-28: four places need it (`scanweb` to pull · `connections` to draw
// the table · `scheduler` to pick self-pulling lanes · `scope` to build the tree's account tier), and
// `scanweb` already imports `scope`, so the other direction would be a circular import. Before that this logic
// was COPIED in two places (`scanweb.accountsOf` + `connections.browserAccounts`) and the cost
// showed up right away: the patch filtering backup folders applied to one copy only, the other surface still showed ghost slots.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { currentMemoryDir } from "./db.js";
import { getWebAuth } from "../config/settings.js";

/** The web-chat platforms the Scan button/command knows about.
 *  The last six platforms were added 2026-09-12 at the CONNECT-ONLY tier (`PLATFORMS[k].loginOnly`): present so a user WHO HAS
 *  an account can click connect, NOT auto-connected and not part of the combined scan (`plan/07 §17`). */
export const WEB_PLATFORMS = [
  "chatgpt",
  "claude",
  "gemini",
  "copilot",
  "mscopilot",
  "m365copilot",
  "grok",
  "deepseek",
  "perplexity",
  "mistral",
  "qwen",
  "kimi",
];

/**
 * Which platforms ARE IN USE on this machine = already have a zemory browser profile.
 *
 * There is no "include web chat" switch any more (user settled 2026-07-30: *"no fucking need for a checkbox to
 * scan web at all… 1 scan button, it auto-detects which one is missing and then shows the sign-in"*).
 * But it does NOT blindly scan every platform either: a machine that never used ChatGPT clicking Scan and getting
 * two browser windows popped up is another kind of annoyance. Used before ⇒ has a profile ⇒ scan.
 */
export function platformsInUse(): string[] {
  const root = join(currentMemoryDir(), "browser");
  return WEB_PLATFORMS.filter((k) => existsSync(join(root, k)));
}

/**
 * The ACCOUNT SLOTS a platform currently has: `main` + every `<platform>-<account>`.
 *
 * Conversations live by ACCOUNT, not by platform — measured 2026-07-31: 3 Cowork sessions the user
 * needed were in a different Claude account from the one signed in. Without slots, getting them
 * would mean signing out of the one in use.
 */
export function accountsOf(platform: string): string[] {
  const root = join(currentMemoryDir(), "browser");
  const out = existsSync(join(root, platform)) ? ["main"] : [];
  try {
    for (const d of readdirSync(root)) {
      const m = new RegExp(`^${platform}-(.+)$`).exec(d);
      if (m && isRealSlot(m[1])) out.push(m[1]);
    }
  } catch {
    /* no folder yet */
  }
  return out.length ? out : ["main"];
}

/**
 * A REAL slot name, or a BACKUP folder left behind by `borrowCookies`?
 *
 * Measured 2026-08-28 on the real machine: `accountsOf("claude")` returned **4** slots —
 * `main · 2 · 2.chrome-bak-1786354307845 · 2chrome-bak-1786354307845` — the last two are
 * profile backups, not accounts. Consequence: one Claude scan opened **4 browser
 * windows**, two of them pointing at junk profiles. The `chatgpt` platform escaped only because its backup
 * uses a DOT (`chatgpt.chrome-bak-…`) so it does not match `^chatgpt-(.+)$` — i.e. this hole had not blown up on
 * that platform by LUCK, not by design.
 *
 * Two exclusions, each curing one form seen on disk:
 *  · **has a dot** ⇒ cannot be a real slot: `accountSlot()` filters names down to `[a-zA-Z0-9_-]`,
 *    so a slot set by the user NEVER contains `.` (catches `2.chrome-bak-…`);
 *  · **contains `bak-`** ⇒ the backup sign in every naming generation (`.bak-` now, `.chrome-bak-`
 *    / `-msedge-bak-` in old ones) — also catches `2chrome-bak-…`, the one that lost its dot so the test above misses it.
 */
function isRealSlot(name: string): boolean {
  return !name.includes(".") && !/bak-/i.test(name);
}

/**
 * The slots WORTH PULLING for a platform — unlike `accountsOf` (lists EVERY profile folder).
 *
 * Why they must be separate (measured 2026-08-28): `accountsOf('claude')` returned `main · 2 · 3`, so one
 * Scan looped over all three and **opened three browser windows** — two were slots with NO session left, i.e. it popped up
 * sign-in forms the user never asked for. The user screenshotted exactly two "Sign in - Claude" windows
 * side by side and called it a bug. Right: pulling is the job of CONNECTED slots; reconnecting is something the user
 * deliberately clicks on the source row.
 *
 * `main` is always present: it is the default slot, and if it too has lost its session the pull must report
 * `need-login` so people know — not silently skip the whole platform.
 */
export function pullableAccountsOf(platform: string): string[] {
  const auth = getWebAuth();
  return accountsOf(platform).filter((a) => a === "main" || auth[`${platform}#${a}`]?.ok === true);
}

// ── IDENTITY vs SLOT ─────────────────────────────────────────────────────────────────────
//
// Measured 2026-08-28: claude's `main` slot was once signed in as `tai.khoan@canhan.example` (83 sessions, personal
// project), then today signed in again as `tai.khoan@congty.example`. The tree labelled the slot by the email
// CURRENTLY signed in ⇒ 83 old sessions "changed owner" on the surface — user: *"why did it kick out the old account
// that was signed in, it should show the accounts side by side"*. A slot is a profile FOLDER; an account is a PERSON.
// From now on `sessions.account` records the IDENTITY (email) when known, the slot is only the fallback when unknown.

export function isEmail(s: string | undefined | null): s is string {
  return !!s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(s);
}

/** Account key to stamp on a session: the email if there is one, otherwise the slot. */
export function accountKey(email: string | null | undefined, slot: string): string {
  return isEmail(email) ? email : slot;
}

/** The slot CURRENTLY holding this identity (per the `webAuth` log), or `null` if no slot is signed in to that account. */
export function slotOfIdentity(
  auth: Record<string, { ok?: boolean; who?: string } | undefined>,
  platform: string,
  identity: string,
): string | null {
  // Prefer the CONNECTED slot (`ok:true`): one email may sit in two slots — an old slot that lost its session and a new slot just
  // signed in (measured 2026-08-29: `chatgpt` main ok:false + `chatgpt#2` ok:true, both zyrofrost). Returning the old
  // slot shows a ⚠ row while the account is connected fine in the other slot.
  let fallback: string | null = null;
  for (const [k, v] of Object.entries(auth)) {
    if (!v || v.who !== identity) continue;
    const slot = k === platform ? "main" : k.startsWith(platform + "#") ? k.slice(platform.length + 1) : null;
    if (!slot) continue;
    if (v.ok === true) return slot;
    fallback ??= slot;
  }
  return fallback;
}

/**
 * Is this web slot STILL CONNECTED — ONE source of truth for EVERY surface.
 *
 * 🔴 Why it must be a shared function (paid for 2026-09-02): two surfaces read this same question —
 * the "Links" table (`connections.ts`) and the Sources tree (`scope.ts`) — and both read
 * `webAuth` on their own. I patched `connections.ts` so it also read `webPull`, forgot `scope.ts`,
 * and THE TWO SURFACES DIVERGED AT ONCE: the detail box showed `Link: linked` right above the line
 * `Last pull: could NOT run (need-login)`. The comment in `scope.ts` already said *"read from the same log …
 * so the two surfaces NEVER say different things"* — exactly what I had just broken. DUPLICATED sources sooner
 * or later diverge; one function does not.
 *
 * Rule: **the NEWEST evidence wins.**
 *  · `webAuth` = result of the last sign-in CHECK (may be days old).
 *  · `webPull` = result of the last PULL. `need-login` here is evidence of a break.
 * Compares TIMESTAMPS rather than hard-preferring one source: a check that just finished MUST beat a failed
 * pull from two days ago, and vice versa. Nothing yet ⇒ `null` = "unknown", DIFFERENT from "known broken":
 * only the latter deserves a warning-coloured reconnect button.
 */
export function webLaneLinked(
  auth: { ok: boolean; at: string } | undefined,
  pull: { ok: boolean; status: string; at: string } | undefined,
): boolean | null {
  const lostAt = pull && pull.ok === false && pull.status === "need-login" ? Date.parse(pull.at) : NaN;
  const checkedAt = auth ? Date.parse(auth.at) : NaN;
  if (Number.isFinite(lostAt) && (!Number.isFinite(checkedAt) || lostAt > checkedAt)) return false;
  return auth ? auth.ok === true : null;
}
