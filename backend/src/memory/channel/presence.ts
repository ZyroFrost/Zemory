/**
 * ADDRESS BOARD — the piece that makes the DIFFERENT-NETWORK case work (plan/24 §11).
 *
 * 🔴 **Why this lane exists — read before anyone plans to remove it again.** Hole punching needs TWO things:
 * each side knows the other's **CURRENT** address, and **both** fire toward each other. The design
 * before this failed at both: the address travelled inside the **copied code**, so it was a **snapshot** (measured on this
 * machine: the external address changed THREE times in ~17 hours, and the other machine pasted exactly the dead address), while the
 * waiting side fired into a black hole instead of toward the other machine — i.e. it bet on full-cone NAT, which
 * `§6g` measured as **unprovable**.
 *
 * ⚠ **This EXISTED ONCE and was removed by mistake.** The first `presence.ts` (19/09) did exactly this, and its commit
 * says *"pairing by number now works across networks"*; the removing commit (20/09) gave the reason as **a tidier
 * surface** — it sat next to the address field, so the screen had two ways to do one thing. Right for the surface, but
 * what was kept (*paste an address*) is what **expires**. Lesson: when cutting for tidiness, ask *which condition
 * the cut thing is CARRYING* — here it carried **the FRESHNESS of the address**, which is not visible on
 * screen, so after the cut nobody saw anything missing.
 *
 * ⛔ **This version is NOT a pairing surface** (that is what 20/09 rightly removed). Pairing stays as it is;
 * this is an **invisible** pipe, with no button at all, that only keeps the address fresh.
 *
 * **Satisfies `§1a-0`:** uses the shared folder the user already has — no new account, no unfamiliar service,
 * no server the user must keep running. And it is **not "carrying data over Drive"**: what goes through is the ADDRESS
 * (a few hundred bytes); the memory block still goes straight machine-to-machine.
 *
 * **Absolutely fail-open** (constitution article 9): no shared folder, cannot write, reads junk — this lane
 * goes quiet and every old path runs exactly as before. It ADDS a path, it replaces none.
 */
import { join } from "node:path";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { runInWorker } from "../../jobs/fnworker.js";
import { normalizeDeviceId, sameDeviceId } from "./identity.js";

/** Subfolder inside the shared folder. A self-explanatory name so whoever opens Drive understands at once what it is. */
export const PRESENCE_DIR = "presence";

/**
 * An entry older than this counts as expired.
 *
 * 10 minutes = exactly the cap of one hole-punch wait (`§6f`), so an entry still in date always comes with the chance that the other side
 * is still holding the hole open. Longer would invite people to fire at an address that has changed owner.
 */
export const PRESENCE_STALE_MS = 10 * 60_000;

export interface PresenceEntry {
  /** Certificate fingerprint — printable, the hash of the PUBLIC key (`§5`). */
  fp: string;
  /** The EXTERNAL address that machine measured itself. Private ranges are NEVER written here. */
  host: string;
  /** Its channel port. The hole-punch port is derived deterministically (`punchPortOf`), no need to carry it. */
  port: number;
  /** ISO timestamp at write time — the only thing that allows judging an entry expired. */
  at: string;
  /**
   * The RELAY address that machine is waiting at (`relay://host:port/?id=…`), empty if it has not got into any relay yet.
   *
   * 🔴 **Without this field tier 4 is dead on exactly the machines that need it most.** The relay address normally goes
   * through the global discovery cluster, but on a machine whose REGISTRATION failed (network blocked, cluster refused) that lane is
   * empty — and then the shared board is the only DYNAMIC channel left. Measured 23/09 on two real machines on different
   * networks: both got into a relay, both saw each other on the shared board, yet neither could call
   * the other — because the board only carried direct-call addresses.
   *
   * The machine code can NOT replace this: it is static, while the relay rotates on every start.
   */
  relay?: string;
}

/**
 * Ranges that must NOT be posted on the shared board.
 *
 * A LAN address on the shared board is useless to a machine on another network **and** makes the reader believe it is usable —
 * a surface lying through DATA, harder to see than lying through words. The same filter as `publicIpv4Bytes` of the
 * machine code layer; kept separately here so this lane does not depend on that layer.
 */
export function isPublicIpv4(host: string): boolean {
  const p = host.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = p;
  if (a === 10 || a === 127 || a === 0) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 169 && b === 254) return false; // link-local
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
  if (a >= 224) return false; // multicast + reserved
  return true;
}

/** The file name for one machine — safe characters only, taken from the normalised fingerprint. */
function fileFor(deviceId: string): string {
  return `${normalizeDeviceId(deviceId).slice(0, 32)}.json`;
}

/**
 * Post this machine's address on the shared board. Returns `false` when it does NOT post (and that is normal,
 * not an error): no shared folder yet, or the external address has not been measured yet.
 */
export function publishPresence(
  sharedDir: string | null,
  o: { deviceId: string; host: string | null; port: number; relay?: string | null },
): boolean {
  // 🔴 STILL POSTS when the external address has not been measured, AS LONG AS there is a relay: a STUN-mute machine can still connect
  // through a relay, so silencing it would cut exactly the only path it has left.
  const host = o.host && isPublicIpv4(o.host) ? o.host : null;
  const relay = o.relay && o.relay.startsWith("relay://") ? o.relay : undefined;
  if (!sharedDir || (!host && !relay)) return false;
  try {
    const dir = join(sharedDir, PRESENCE_DIR);
    mkdirSync(dir, { recursive: true });
    const entry: PresenceEntry = { fp: o.deviceId, host: host ?? "", port: o.port, at: new Date().toISOString(), relay };
    writeFileSync(join(dir, fileFor(o.deviceId)), JSON.stringify(entry), "utf8");
    return true;
  } catch {
    return false; // shared drive flaky/read-only — this lane goes quiet, the old path is not touched
  }
}

let posting = false;
/** A write to the shared folder is still on its way: the drive answers late or stands still, so nothing on this thread may touch it now. */
export const driveBusy = (): boolean => posting;
/** `publishPresence` for the daemon: on a thread of its own, one at a time. Google Drive stood still for 453 s (29/12 16:46) and this write,
 *  once a minute on the daemon's only thread, held the whole app with it until its window gave up and closed. */
export function postPresence(...args: Parameters<typeof publishPresence>): void {
  if (posting) return;
  posting = true;
  void runInWorker<boolean>("memory/channel/presence.js", "publishPresence", args, 15 * 60_000, { unref: true }).finally(() => { posting = false; });
}

/** Remove this machine's entry. Closing the channel but leaving the entry invites the other machine to fire at a closed port. */
export function withdrawPresence(sharedDir: string | null, deviceId: string): void {
  if (!sharedDir) return;
  try {
    rmSync(join(sharedDir, PRESENCE_DIR, fileFor(deviceId)), { force: true });
  } catch {
    /* good if it can be removed; if not, the entry expires on its own after PRESENCE_STALE_MS */
  }
}

/**
 * Read the board — returns ONLY entries still in date, of machines ALREADY in the register, and not ourselves.
 *
 * Filter by the register right here (do not leave it for the caller to remember): the board sits in a shared folder, so in
 * principle anyone can write to it. The shared key is still the real gatekeeper at the session layer, but there is no reason
 * to fire at a machine we have never paired with.
 */
export function readPresence(
  sharedDir: string | null,
  o: { selfDeviceId: string; allowedPeers: readonly string[]; now?: number },
): PresenceEntry[] {
  if (!sharedDir) return [];
  const dir = join(sharedDir, PRESENCE_DIR);
  if (!existsSync(dir)) return [];
  const now = o.now ?? Date.now();
  const out: PresenceEntry[] = [];
  let names: string[];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch {
    return [];
  }
  for (const name of names) {
    try {
      const e = JSON.parse(readFileSync(join(dir, name), "utf8")) as Partial<PresenceEntry>;
      if (!e.fp || typeof e.port !== "number" || !e.at) continue;
      const relay = typeof e.relay === "string" && e.relay.startsWith("relay://") ? e.relay : undefined;
      // A relay-only entry (a machine that has not measured its external address) IS STILL usable — that is exactly the case tier 4 was
      // born to save. Dropping it would bring back exactly the illness just patched.
      if (!e.host && !relay) continue;
      if (sameDeviceId(e.fp, o.selfDeviceId)) continue; // our own entry
      if (!o.allowedPeers.some((a) => sameDeviceId(a, e.fp as string))) continue;
      if (e.host && !isPublicIpv4(e.host)) continue; // someone posted a LAN address — drop it, do not fire at it
      const at = Date.parse(e.at);
      if (!Number.isFinite(at) || now - at > PRESENCE_STALE_MS) continue; // expired
      out.push({ fp: e.fp, host: e.host ?? "", port: e.port, at: e.at, relay });
    } catch {
      /* junk file or half-written — skip, the next beat reads it again */
    }
  }
  // Newest first: if a machine has several entries (fingerprint changed), the fresher one is more trustworthy.
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
