// Cleans up BROWSER PROFILES that were set aside — something nobody has cleaned up since 2026-08-04.
//
// Why they exist: when the machine changes its default browser, `borrowCookies` (`scanweb.ts`) does NOT
// delete the old profile but **sets it aside** (`<slot>.<browser>-bak-<epoch>`), exactly a deliberate rule written
// there: *"the old profile is set aside, NOT deleted — always possible to go back"*. That rule is right and does not change.
//
// The hole is its SECOND HALF: there is no door to reclaim them. Measured 2026-08-31 on the real machine: **14 bak/empty
// folders · 3,367 MB**, the oldest 04/08 (27 days), while the 4 live slots take only 579 MB.
// They sit under `data/`, which is already gitignored, so NO gate sees them grow — exactly the spot
// `02_RULES` names: *".gitignore HIDES, it does not CLEAN"*, and exactly the spot that once swallowed 3 GB before.
//
// ⚠ ONLY cleans what the APP ITSELF GENERATES (`borrowCookies`'s `-bak-`). Copies made by hand by a person/agent —
// `.trong-<epoch>` for instance — are NEVER touched: see the note at `isSetAsideProfile`.
//
// The policy deliberately keeps the spirit of the original rule instead of reversing it:
//   ① ROLLBACK WINDOW — copies newer than `keepMs` (7 days by default) are NOT touched. Going back is the original
//      purpose; reclaiming the very next day takes away exactly what that rule protects.
//   ② ONLY TOUCHES folders matching the bak/empty pattern, and they MUST sit directly in `data/browser/`. A
//      LIVE slot never matches: `accountSlot()` filters names down to `[a-zA-Z0-9_-]` so a real slot
//      has no dot, and no slot name contains `bak-` (the same test `isRealSlot` in
//      `webslots.ts` uses so it never opens a browser window onto a junk profile).
//   ③ Deleting is DESTRUCTIVE ⇒ the deciding function is a PURE function, measurable, and an I/O error in one folder must not
//      break the cleanup of the remaining folders.
//   ④ **THE LAST WAY BACK IS NOT DELETED, WHATEVER ITS AGE** (added 2026-09-02). Window ① is counted in
//      AGE, and age is a poor proxy for VALUE: an audit measured that the 7-day rule was about to delete exactly two copies holding
//      the ONLY saved sign-in session left for a slot — `chatgpt.msedge-bak-…` (103 MB, 64
//      hours left, while the live `chatgpt` slot was `session=false`) and `claude-3.msedge-bak-…` (122 MB,
//      45 hours left, the live `claude-3` slot NO longer exists so `restoreShelvedSession` could never
//      reach it). Losing them = the user must sign in by hand again, i.e. the junk-cleaning loop turns into
//      a data-losing loop — exactly what `[2026-08-31d]` distilled into a rule.
//      The protection: a copy WITH a session (`jarHasSession === true`) whose LIVE slot CANNOT be proven
//      to have a session ⇒ kept. A one-way safe direction: it only KEEPS MORE, never deletes
//      more, so it cannot create a loss of its own. Once the live slot signs in again ⇒ the old copy becomes redundant ⇒ it stops
//      being protected and falls back to window ① as before (measured: `claude.msedge-bak-…` 505 MB, exactly this case).

import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { currentMemoryDir } from "./db.js";
import { jarHasSession } from "./borrowcookies.js";
import { WEB_PLATFORMS } from "./webslots.js";

/** Default rollback window: 7 days. Enough to notice "this slot lost its session" and go back, not enough to swell. */
export const DEFAULT_BROWSER_KEEP_MS = 7 * 24 * 60 * 60_000;

function browserDir(): string {
  return join(currentMemoryDir(), "browser");
}

/**
 * Is this folder name a SET-ASIDE copy **CREATED BY THE APP ITSELF** (not a live slot)?
 *
 * 🔴 A BOUNDARY NOT TO CROSS: only recognizes what the app generates itself, i.e. the `-bak-` set by
 * `scanweb.borrowCookies` (`renameSync(profileDir, ...-bak-${Date.now()})`, `scanweb.ts`).
 * Also catches the old form that LOST ITS DOT (`claude-2chrome-bak-1786354307845`), so the `bak-` test stands
 * independent of the dot test, just as `isRealSlot` had to learn in `webslots.ts`.
 *
 * ⚠ **`.trong-<epoch>` is DELIBERATELY NOT in here** (fixed 2026-08-31, the same day as the first version). The first
 * version of this function caught `.trong-` too because I saw it on disk and INFERRED from the name that the app created it.
 * Checked again: **no line of code generates `.trong-`** — the only two `grep` hits are the word
 * "trong-tiến-trình" in a comment. So `claude.trong-1787902837` is a copy an agent session MADE BY HAND.
 * Automatically deleting what someone deliberately parked is something the cleanup loop may not do, even if its name looks
 * like junk. The right boundary is WHO CREATED IT, not WHAT ITS NAME LOOKS LIKE.
 */
export function isSetAsideProfile(name: string): boolean {
  return /bak-/i.test(name);
}

/**
 * Set-aside copy name → the name of its LIVE SLOT (`chatgpt-2.brave-bak-178…` → `chatgpt-2`), or null when
 * it cannot be inferred. Only cuts at the FIRST dot; the old form that LOST its dot (`claude-2chrome-bak-…`) deliberately
 * returns null — guessing here means guessing the wrong slot and then judging the protection part wrong too, while null falls back to the
 * safe direction (treated as not proven that the slot still has a session ⇒ KEEP).
 */
export function slotOfSetAside(name: string): string | null {
  const dot = name.indexOf(".");
  if (dot <= 0) return null;
  const head = name.slice(0, dot);
  // A real slot: only `[A-Za-z0-9_-]` (per `accountSlot`) and never contains `bak-`.
  if (!/^[A-Za-z0-9_-]+$/.test(head) || /bak-/i.test(head)) return null;
  return head;
}

/** Slot → platform (`chatgpt-2` → `chatgpt`). LONGEST match, and it must be on a `-` boundary. */
export function platformOfSlot(slot: string): string | null {
  let best: string | null = null;
  for (const k of WEB_PLATFORMS) {
    if (slot === k || slot.startsWith(`${k}-`)) {
      if (!best || k.length > best.length) best = k;
    }
  }
  return best;
}

export interface SetAside {
  name: string;
  path: string;
  mtimeMs: number;
  /** Whether this set-aside copy has a sign-in session. `null` = cannot read / cannot infer the platform. */
  session?: boolean | null;
  /** Whether the matching LIVE slot has a session. `null` = cannot read / do not know which slot. */
  laneSession?: boolean | null;
}

/**
 * Is this set-aside copy the slot's LAST WAY BACK (policy ④)?
 *
 * Strict `session === true`: `undefined` (not probed yet) and `null` (cannot read) are both NOT
 * taken as having a session — otherwise a future surface that builds a `SetAside` by hand would accidentally turn on
 * protection for everything. `laneSession !== true`, on the other hand, is deliberately LOOSE: only once the live slot is proven
 * to have a session does the protection stop.
 */
export function isLastWayBack(e: SetAside): boolean {
  return e.session === true && e.laneSession !== true;
}

/**
 * Folders WORTH reclaiming — a PURE function over the list already read, so the gate can measure it without a real disk.
 * Returns ONLY the copies that are past the rollback window AND are not the last way back (policy ④).
 */
export function setAsideToReclaim(entries: SetAside[], now: number, keepMs = DEFAULT_BROWSER_KEEP_MS): SetAside[] {
  return entries.filter((e) => isSetAsideProfile(e.name) && !isLastWayBack(e) && now - e.mtimeMs > keepMs);
}

/** The cookie store of a profile folder. One place for the path, so the two probes never drift apart. */
function jarOf(profileDir: string): string {
  return join(profileDir, "Default", "Network", "Cookies");
}

/**
 * Probes the session of a profile folder — READ ONLY, never touches cookie values.
 * Cannot infer the platform ⇒ `null` (not `false`): "don't know" and "know it is empty" are two different
 * statements, and policy ④ may only rely on the second.
 */
function probeSession(profileDir: string, slot: string | null): boolean | null {
  const platform = slot ? platformOfSlot(slot) : null;
  if (!platform) return null;
  try {
    return jarHasSession(jarOf(profileDir), platform);
  } catch {
    return null;
  }
}

/** Reads the `data/browser` folder into a list of set-aside copies. No folder ⇒ empty array. */
export function listSetAside(dir: string = browserDir()): SetAside[] {
  if (!existsSync(dir)) return [];
  const out: SetAside[] = [];
  for (const name of readdirSync(dir)) {
    if (!isSetAsideProfile(name)) continue;
    const p = join(dir, name);
    try {
      const st = statSync(p);
      if (!st.isDirectory()) continue;
      // Probes the session of the set-aside copy ITSELF and of the matching LIVE SLOT (policy ④). Measured cost:
      // 27 ms for 17 jars — cheap next to a 6-hour scan cycle, and it is the only thing that tells
      // "a 122 MB copy holding the last session" from "an empty 122 MB copy".
      const slot = slotOfSetAside(name);
      const live = slot ? join(dir, slot) : null;
      out.push({
        name,
        path: p,
        mtimeMs: st.mtimeMs,
        session: probeSession(p, slot),
        laneSession: live && existsSync(live) ? probeSession(live, slot) : null,
      });
    } catch {
      /* vanished midway — skip */
    }
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

export interface BrowserSweepResult {
  /** Paths deleted. */
  reclaimed: string[];
  /** Still kept because not yet past the rollback window. */
  kept: number;
  /** Threshold used (ms) — printed so the reader does not have to guess. */
  keepMs: number;
  /**
   * Number of copies KEPT because they are the last way back (policy ④) — must be shown, never silent.
   * An expired copy that is not deleted is something a log reader NEEDS to know, otherwise next time someone
   * thinks the cleanup loop is broken and goes to "fix" exactly what is protecting the data.
   */
  protected: number;
}

/** Cleans up one round. An error in one folder does NOT stop the round (locked ⇒ leave it to the next round, keeping extra harms nobody). */
export function sweepBrowserProfiles(
  opts: { dir?: string; now?: number; keepMs?: number } = {},
): BrowserSweepResult {
  const dir = opts.dir ?? browserDir();
  const now = opts.now ?? Date.now();
  const keepMs = opts.keepMs ?? DEFAULT_BROWSER_KEEP_MS;
  const all = listSetAside(dir);
  const doomed = setAsideToReclaim(all, now, keepMs);
  const reclaimed: string[] = [];
  for (const d of doomed) {
    try {
      rmSync(d.path, { recursive: true, force: true });
      reclaimed.push(d.path);
    } catch {
      /* held by the browser ⇒ next round */
    }
  }
  // Counts separately what policy ④ kept DESPITE BEING EXPIRED — the only number that proves
  // the protection part really runs, rather than "today by chance nothing was due yet".
  const protectedCount = all.filter((e) => isLastWayBack(e) && now - e.mtimeMs > keepMs).length;
  return { reclaimed, kept: all.length - reclaimed.length, keepMs, protected: protectedCount };
}
