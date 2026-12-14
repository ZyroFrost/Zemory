/**
 * plan/42 §5.4 — ✕ on a web chat account (the person 14/12: "sign out, keep the chats"): its sign-in browser profile is removed
 * and its slot marked signed out, so it is no longer pulled; the chats already in memory stay and can still be recalled. The row
 * leaves the Accounts page and comes back once that account is signed in again. A profile another shown row still uses
 * (claude.ai and Cowork share one) is kept, and that row stays hidden for good.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setWebAuth } from "../../config/settings.js";
import { currentMemoryDir } from "../../memory/db.js";
import { freeSlotProfile } from "../../platform/browsersweep.js";
import { stateDir } from "./store.js";

const file = (): string => join(stateDir(), "web-hidden.json");
export const webRowKey = (source: string, account: string): string => `${source}|${account}`;

/** "out": signed out (shown again once connected) · "kept": its profile is shared, hidden while the person keeps it so. */
export type HiddenKind = "out" | "kept";

export function hiddenWebRows(): Map<string, HiddenKind> {
  try {
    const j = JSON.parse(readFileSync(file(), "utf8"));
    return new Map(Object.entries(j?.hidden ?? {}).filter(([, v]) => v === "out" || v === "kept") as [string, HiddenKind][]);
  } catch { return new Map(); }
}

function writeHidden(m: Map<string, HiddenKind>): void {
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(`${file()}.tmp`, JSON.stringify({ hidden: Object.fromEntries(m) }, null, 1));
  renameSync(`${file()}.tmp`, file());
}

/** Whether a row is left off the page: hidden for good, or signed out and not connected again since. */
export const isHiddenRow = (m: Map<string, HiddenKind>, source: string, account: string, connected: boolean): boolean => {
  const k = m.get(webRowKey(source, account));
  return k === "kept" || (k === "out" && !connected);
};

export interface WebRemoveArgs { platform: string; slot?: string; source: string; account: string; sharedWith?: number }

/** `sharedWith`: how many other shown rows sign in through the same slot (their profile must stay). */
export function removeWebAccount(a: WebRemoveArgs, profileRoot = join(currentMemoryDir(), "browser"), markOut: (key: string, ok: boolean) => void = setWebAuth): { ok: boolean; profile: "removed" | "kept" | "none"; error?: string } {
  if (!a.platform || !a.source) return { ok: false, profile: "none", error: "no platform" };
  let profile: "removed" | "kept" | "none" = "none";
  if (a.slot) {
    const dir = join(profileRoot, a.slot === "main" ? a.platform : `${a.platform}-${a.slot}`);
    if ((a.sharedWith ?? 0) > 0) profile = "kept";
    else if (existsSync(dir)) {
      freeSlotProfile(dir); // a window left open holds the profile: closed first
      try { rmSync(dir, { recursive: true, force: true }); } catch (e) { return { ok: false, profile: "none", error: `the sign-in window of this account is still open - close it and try again (${e instanceof Error ? e.message : e})` }; }
      markOut(a.slot === "main" ? a.platform : `${a.platform}#${a.slot}`, false);
      profile = "removed";
    }
  }
  const m = hiddenWebRows();
  m.set(webRowKey(a.source, a.account), profile === "kept" ? "kept" : "out");
  writeHidden(m);
  return { ok: true, profile };
}
