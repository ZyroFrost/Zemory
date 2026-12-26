/**
 * Entry point of the machine-to-machine channel layer (plan/24).
 *
 * Gathers the paths + config in one place so the CLI, the daemon and the UI surface all call ONE
 * function — no place builds a path or reads a setting on its own again (that is how two surfaces
 * of the same feature drift apart, the `zemory sweep` lesson of 12/09).
 */
import { join } from "node:path";
import { hostname } from "node:os";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import Database from "better-sqlite3";
import { currentMemoryDb, currentMemoryDir } from "../db.js";
import { getDriveDir, getDriveOn, getP2pEnabled, getP2pPeers, getP2pPort, getSyncTransport } from "../../config/settings.js";
import { base32, unbase32, loadOrCreateIdentity, deviceIdBytes, deviceIdFromBytes, sameDeviceId, type ChannelIdentity } from "./identity.js";
import { serveChannel, type ChannelServer, type ForwardHub, type SessionOptions, type SyncOutcome, type UiCall, type UiReply } from "./peer.js";
import { startDiscovery, stripMappedV4, type DiscoveryHandle, type PeerSighting } from "./discovery.js";
import { punchToPeer } from "./punch.js";
import { stunPublicIp } from "./stun.js";
import { publishPresence, withdrawPresence } from "./presence.js";
import { announceGlobal, shouldAnnounceNow } from "./globaldisco.js";
import {
  connectViaRelay,
  fetchRelayPool,
  joinRelay,
  openRelaySession,
  parseRelayUrl,
  type RelayEndpoint,
  type RelayJoin,
} from "./relaypool.js";
import { secureSocket } from "./punch.js";
import { runSessionOn } from "./peer.js";
import { mirrorHooks } from "./mirrorstate.js";
import { mailHooks } from "../mail.js";
import { PHONE_DRIVE_TICK_MS, listPhones, phoneDriveTick, phonePrefs, savePhonePrefs } from "../phone.js";
import { blockIO } from "./p2pio.js";
import http from "node:http";
import { uiPort } from "../../core/config.js";
import { PHONE_HEADER, PHONE_KEY } from "../../auth/person-door.js";
import { getPeerLastSync, getPeerNames, getPeerSync, setPeerLastSync, setPeerName } from "../../config/settings.js";

/** UI routes a phone may never call through its link: they run commands or hooks, not the interface (plan/41 §6a). */
// `/approval/ask` too: only the machine's own hook may raise a question - a phone answers questions, never asks them
// `/phone/` too: pairing and revoking phones is done at the machine, never by a phone
const PHONE_DENIED = /^\/(cli|hook|hooks|mcp|approval\/ask|phone)(\/|\?|$)/i;
/** A phone's UI call: bodies and answers are capped - the interface moves JSON and the odd attachment, not bulk data. */
const PHONE_REQ_MAX = 16 * 1024 * 1024;

/** Live machine-to-machine links that carry phone calls, by the other machine's host (plan/41 §6f). */
const forwardLinks = new Map<string, (r: UiCall) => Promise<UiReply>>();
const forwardHub: ForwardHub = {
  register: (host, call) => {
    const k = host.trim().toLowerCase();
    forwardLinks.set(k, call);
    return () => {
      if (forwardLinks.get(k) === call) forwardLinks.delete(k);
    };
  },
  // a call another machine forwards here runs under the SAME door as a phone's own (deny list, size caps)
  serve: (r) => phoneRequest(r),
};

/** The cluster as a phone linked to this machine sees it: this machine, then every paired machine, and whether a live
 *  link reaches it now (plan/41 §6f). */
export function clusterMachines(): { host: string; self: boolean; linked: boolean }[] {
  const me = hostname();
  const names = Object.values(getPeerNames()).filter((h) => h && h.toLowerCase() !== me.toLowerCase());
  return [
    { host: me, self: true, linked: true },
    ...[...new Set(names)].map((h) => ({ host: h, self: false, linked: forwardLinks.has(h.toLowerCase()) })),
  ];
}

/** Run one UI API call on this machine's own daemon over loopback, exactly as the desktop window would - or, when the phone
 *  names another machine of the cluster, hand it over the live link to that machine. */
function phoneRequest(r: UiCall & { host?: string }): Promise<UiReply> {
  if (r.host && r.host.trim().toLowerCase() !== hostname().toLowerCase()) {
    const call = forwardLinks.get(r.host.trim().toLowerCase());
    if (!call) return Promise.resolve({ status: 503, type: "text/plain", body: Buffer.from(`${r.host} is not linked to ${hostname()} right now`) });
    if (PHONE_DENIED.test(r.path)) return Promise.resolve({ status: 403, type: "text/plain", body: Buffer.from("not available from a phone") });
    return call({ method: r.method, path: r.path, ...(r.body ? { body: r.body } : {}), ...(r.type ? { type: r.type } : {}) });
  }
  return new Promise((resolve) => {
    const deny = (status: number, why: string) => resolve({ status, type: "text/plain", body: Buffer.from(why) });
    if (!r.path.startsWith("/") || r.path.startsWith("//") || PHONE_DENIED.test(r.path)) return deny(403, "not available from a phone");
    if (r.method !== "GET" && r.method !== "POST") return deny(405, "GET or POST only");
    if (r.body && r.body.length > PHONE_REQ_MAX) return deny(413, "body too large");
    const req = http.request(
      {
        host: "127.0.0.1",
        port: uiPort(),
        method: r.method,
        path: r.path,
        // the daemon's loopback guard: a loopback Host and no Origin is what its own window sends; the phone has proved its token
        headers: { host: `127.0.0.1:${uiPort()}`, [PHONE_HEADER]: PHONE_KEY, ...(r.type ? { "content-type": r.type } : {}), ...(r.body ? { "content-length": String(r.body.length) } : {}) },
        timeout: 60_000,
      },
      (res) => {
        const parts: Buffer[] = [];
        let size = 0;
        res.on("data", (d: Buffer) => {
          size += d.length;
          if (size > PHONE_REQ_MAX) {
            res.destroy();
            return deny(413, "answer too large for a phone");
          }
          parts.push(d);
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 502, type: String(res.headers["content-type"] ?? "application/octet-stream"), body: Buffer.concat(parts) }));
        res.on("error", (e) => deny(502, e.message));
      },
    );
    req.on("timeout", () => req.destroy(new Error("the daemon took over 60 s")));
    req.on("error", (e) => deny(502, e.message));
    if (r.body) req.write(r.body);
    req.end();
  });
}

/** Paired phones the listening doors accept (plan/41 §4). Read per session, so pairing or revoking a phone takes effect on
 *  the next connection without restarting the channel. */
const phoneRemotes = (): NonNullable<SessionOptions["remotes"]> => ({
  tokenFor: (name) => listPhones().find((p) => p.name === name)?.token ?? null,
  host: hostname(),
  request: phoneRequest,
  prefs: (name, data) => {
    if (data !== undefined) savePhonePrefs(name, data);
    return phonePrefs(name);
  },
});

/**
 * Records the outcome of one connection attempt with a machine — the ONLY DOOR, called from EVERY session path.
 *
 * Four paths lead to a session (listen · direct dial · relay · hole punch). Record on three paths and forget
 * the fourth, and the machine card says the wrong thing exactly in the case that goes through that path — and the DIALER/LISTENER role is decided by whichever
 * handshake wins first, so it breaks like a coin toss.
 */
/**
 * Which state a machine card is in — a PURE function, and it is the ONLY SOURCE of this judgement.
 *
 * 🔴 Real case the user reported 2026-09-24: the card showed *"not detected"* while the two machines were carrying files
 * over the relay at that very moment. Root: the surface judged by the LAN discovery tier ALONE. But LAN discovery answers
 * *"is it seen on the local network"* — a question entirely DIFFERENT from *"can it connect"*. On different networks the first
 * question is forever "no", so the card says the opposite of the truth (`app-design §F3`: empty shell).
 *
 * FOUR states, ordered by how FRESH the evidence is — merging the last three is exactly the lie:
 *   `lan`    seen on the local network right now   · `synced` connected before, with when and through what
 *   `failed` the latest attempt did NOT connect      · `never`  never tried
 *
 * Kept in the BACKEND, not in the surface: a surface that combines two raw sources itself is how two surfaces (the card and
 * the status line) drift apart, and is the place no gate can reach.
 */
export function peerCardState(
  seenOnLan: boolean,
  last: { at?: string; via?: string; ok?: boolean; error?: string } | undefined | null,
): { kind: "lan" | "synced" | "failed" | "never"; at?: string; via?: string } {
  if (seenOnLan) return { kind: "lan" };
  if (last?.ok) return { kind: "synced", at: last.at, via: last.via };
  if (last?.at) return { kind: "failed", at: last.at };
  return { kind: "never" };
}

export function notePeerSync(peerDeviceId: string | null | undefined, via: string, r: { error?: string }): void {
  if (!peerDeviceId) return;
  try {
    setPeerLastSync(peerDeviceId, { at: new Date().toISOString(), via, ok: !r.error, ...(r.error ? { error: r.error } : {}) });
  } catch {
    /* a failed record must NOT break the sync run (constitution article 9) */
  }
}

export * from "./identity.js";
export * from "./wire.js";
export * from "./p2pio.js";
export * from "./peer.js";
export * from "./discovery.js";
export * from "./portmap.js";
export * from "./stun.js";
export * from "./punch.js";
export * from "./presence.js";
export * from "./globaldisco.js";
export * from "./mirror.js";
export * from "./mirrorstate.js";
export * from "./relaypool.js";

/**
 * Home of this machine's certificate + PRIVATE KEY — stays in THIS MACHINE'S FOLDER, NOT in the
 * store root.
 *
 * Why it is split from `channelDir()`: `device.key` is the TRANSPORT identity of this machine
 * (plan/24 §1b ①). Keep it in a folder that travels to another machine and that machine can impersonate it —
 * same class as `share.key`, so it goes to the right home for secrets: `secrets/` (constitution article 14).
 */
export function identityDir(machineDir = currentMemoryDir()): string {
  const dir = join(machineDir, "secrets", "channel");
  mkdirSync(dir, { recursive: true });
  // The previous build kept the identity in `<machineDir>/channel/identity`. MOVE it, do not regenerate:
  // deviceId is the certificate's fingerprint; regenerating it changes the identity and cuts every paired pair.
  const legacy = join(machineDir, "channel", "identity");
  if (!existsSync(join(dir, "device.key")) && existsSync(join(legacy, "device.key"))) {
    for (const f of ["device.key", "device.crt"]) {
      try {
        copyFileSync(join(legacy, f), join(dir, f));
      } catch {
        /* a file missing ⇒ let loadOrCreateIdentity treat it as not there yet, do not guess */
      }
    }
  }
  return dir;
}

export function channelIdentity(machineDir = currentMemoryDir()): ChannelIdentity {
  return loadOrCreateIdentity(identityDir(machineDir));
}

export interface ChannelStatus {
  /** Whether it RECEIVES over the p2p channel. */
  enabled: boolean;
  /** The current WRITE target — exactly ONE (constitution article 11). */
  transport: "drive" | "p2p";
  /** Where the channel REALLY writes now: the chosen transport, or "none" when it is Drive and the Drive channel is off
   *  (05_TODO: `channel status` said "writes to: drive" with Drive switched off - the setting, not the fact). */
  writesTo: "drive" | "p2p" | "none";
  deviceId: string;
  port: number;
  peers: string[];
  /**
   * The LATEST connection attempt with each paired machine.
   *
   * 🔴 This is what the surface lacked, and without it the machine card SAYS THE WRONG THING: it used to read only the LAN discovery tier,
   * so two machines on different networks always showed "not detected" even while carrying files over the relay. LAN discovery
   * answers *"is it seen on the local network"* — a question entirely DIFFERENT from *"can it connect"*.
   */
  peerSync: Record<string, { at?: string; via?: string; ok?: boolean; error?: string }>;
  /** The COMPUTED state of each machine — see `peerCardState`. The surface draws from this, it does not judge on its own. */
  peerNames: Record<string, string>;
  /** Sync direction of each pair (plan/24 §9.2) — the peer card shows and changes it. */
  peerDirection: Record<string, { direction: "two-way" | "one-way"; source?: string }>;
  peerState: Record<string, { kind: "lan" | "synced" | "failed" | "never"; at?: string; via?: string }>;
  /**
   * Newest message of each paired machine that is IN THIS STORE (plan/24 §12.2 ④): the card says "latest from it: N ago",
   * so the user sees whether the other side's chat has arrived without asking over Zalo. Absent = nothing of it here yet.
   */
  peerLatest: Record<string, string>;
  /** THIS machine's name — a label for the card in the machine cluster; not the identity (the identity is `deviceId`). */
  hostName: string;
}

/** The channel's state on THIS machine (its identity lives in the machine folder). */
export function channelStatus(machineDir = currentMemoryDir()): ChannelStatus {
  return {
    enabled: getP2pEnabled(),
    transport: getSyncTransport(),
    writesTo: getSyncTransport() === "drive" && !getDriveOn() ? "none" : getSyncTransport(),
    deviceId: channelIdentity(machineDir).deviceId,
    port: getP2pPort(),
    peers: getP2pPeers(),
    // Latest connection attempt per machine — what the machine card needs to stop saying "unknown" (see `notePeerSync`).
    peerSync: getPeerLastSync(),
    // Names of paired machines (from LAN discovery + `hello`) — the card prints the NAME, not a piece of the fingerprint.
    peerNames: getPeerNames(),
    peerDirection: Object.fromEntries(getP2pPeers().map((id) => [id, getPeerSync(id)])),
    // COMPUTED state for each machine — the surface only draws, it does not combine two raw sources itself.
    peerState: Object.fromEntries(
      getP2pPeers().map((id) => [id, peerCardState(seenPeers().some((s) => sameDeviceId(s.deviceId, id)), getPeerLastSync()[id])]),
    ),
    peerLatest: peerLatestAt(getPeerNames()),
    hostName: hostname(),
  };
}

/**
 * device id → newest `sessions.ended_at` of the machine with that name, read-only. The sessions table is small and indexed
 * on `host` — no scan of `messages` on the 15 s status poll. Any trouble ⇒ `{}` (fail-open, art. 9).
 */
export function peerLatestAt(names: Record<string, string>, dbPath = currentMemoryDb()): Record<string, string> {
  const out: Record<string, string> = {};
  const ids = Object.keys(names).filter((id) => names[id]);
  if (!ids.length || !existsSync(dbPath)) return out;
  let db: Database.Database | null = null;
  try {
    db = new Database(dbPath, { readonly: true, fileMustExist: true });
    db.pragma("busy_timeout = 1000");
    const q = db.prepare("SELECT MAX(ended_at) AS at FROM sessions WHERE host = ?");
    for (const id of ids) {
      const at = (q.get(names[id]) as { at: string | null } | undefined)?.at;
      if (at) out[id] = at;
    }
  } catch {
    /* status must never fail over this line */
  } finally {
    db?.close();
  }
  return out;
}

/** One write target: which channel, and its folder. */
export interface SyncTarget {
  channel: "drive" | "p2p";
  dir: string;
}

/**
 * EVERY enabled channel is a write target — there is no more picking one.
 *
 * 🔴 Why this was flipped (user settled 2026-09-16: *"there's no picking a side at all, they don't collide, you can use
 * several"*). The user is right: Drive and the machine-to-machine channel are TWO different targets, writing both does not
 * break either — constitution article 11 forbids **two writers on the SAME store**, not one writer into two stores.
 *
 * What truly blocked that was the DELTA LEDGER sharing one key (`drive:<host>` for every target):
 * once a push to Drive finished the watermark jumped, and the other channel never saw those messages again. Split by
 * `wmKeyFor` (`share.ts`) — one watermark per channel — so only now is this safe.
 *
 * The p2p channel is NOT a target any more (plan/24 §13, HP 18): its links make blocks from the db per receiving machine,
 * so a sync round has nothing to write for it.
 */
export function syncTargets(): SyncTarget[] {
  const drive = getDriveDir();
  return drive ? [{ channel: "drive", dir: drive }] : [];
}

/** Kicks of the live INBOUND persistent links (direct `serveChannel` and relay `acceptRelayInvite` sessions). A kick that
 *  answers `false` is a dead pipe. */
const inboundKicks = new Set<() => boolean>();

/** Offer our inventory NOW on every live inbound link (plan/24 §12 fast lane). Returns how many pipes took it. */
export function kickInboundLinks(): number {
  let n = 0;
  for (const k of [...inboundKicks]) {
    let ok: boolean;
    try {
      ok = k();
    } catch {
      ok = false;
    }
    if (ok) n++;
    else inboundKicks.delete(k);
  }
  return n;
}

/** Record of a channel server running in this process. */
let running: {
  server: ChannelServer;
  port: number;
  discovery?: DiscoveryHandle;
  presence?: NodeJS.Timeout;
  phone?: NodeJS.Timeout;
  relay?: RelayJoin;
} | null = null;
// ── THIS MACHINE'S EXTERNAL ADDRESS — the piece that makes the DIFFERENT-NETWORK case run with one code ────────────────────────
/**
 * On different networks no discovery tier finds the other machine, so the address must travel INSIDE the code. The machine measures its
 * own external address with public STUN (no account, no server of the user's — `§1a-0`), then
 * `encodeMachineCode` carries it. The user pastes ONE string and never sees an IP — exactly what the user
 * settled 2026-09-13: *"the ID is the IP declaration, it's just that the IP doesn't show on the outside"*.
 *
 * 🔴 **There is a CACHE, and the cache is mandatory, not an optimisation.** Public STUN is **rate limited**: measured
 * 2026-09-21, hitting the same server IP three runs in a row made the next five requests time out cleanly, and read at face value that gives
 * the WRONG conclusion *"the network blocks it"* (`§6e`). The surface redraws the code every time the panel opens ⇒ asking STUN on every draw is
 * shooting yourself in the foot.
 *
 * TTL 5 minutes: the external address changes slower than the LAN address but is NOT immutable ⇒ the code must be fresh when the person
 * copies it. Refreshed in the BACKGROUND, so nobody has to wait for a network call to see their own code.
 */
/**
 * HOLE-PUNCH port = channel port + 1, derived DETERMINISTICALLY on both machines.
 *
 * Why it must be offset: the daemon holds the channel port to LISTEN, and Node does not let one TCP port be shared between the listening layer
 * and the dialing layer (`EADDRINUSE`, measured in `§6e`) ⇒ the machine CANNOT open a hole on the channel port itself. The adjacent port
 * can be opened, and since both machines derive the same number the code only needs to carry the **channel port**.
 */
export const PUNCH_PORT_OFFSET = 1;
export function punchPortOf(channelPort: number): number {
  return channelPort + PUNCH_PORT_OFFSET;
}

// ── GLOBAL DISCOVERY — state of the latest registration on Syncthing's public cluster ────────────
/**
 * 🔴 **This lane does NOT need STUN.** We announce `0.0.0.0` and the server replaces it with the **packet's source IP**, so
 * it registers the right address even on a machine where STUN is silent — exactly the case the second machine was stuck on 22/09
 * (`externalAddr: null`). That is why it ranks BEFORE the shared folder table, which needs STUN to write
 * a single row.
 *
 * Keeps a `nextAt` mark rather than a timer of its own: the re-announce interval is set by the SERVER
 * (`Reannounce-After`, measured at 3774 seconds on 22/09) and it is ~60 times longer than the shared table's interval. A
 * second timer is a second lifecycle to close when the channel turns off — the 60-second `beat()` already runs, it only
 * needs to ask itself *"is it time yet"*. Announcing more often than the server says earns a `429`.
 */
export interface GlobalAnnounceState {
  ok: boolean;
  at: number;
  nextAt: number;
  server?: string;
  /** External address at announce time — the mark to know whether the machine changed IP since the latest announce. */
  host?: string | null;
  /** Relay announced along with it — the mark to know whether we just changed relay since the latest announce. */
  relay?: string | null;
}
let globalAnn: GlobalAnnounceState | null = null;

/**
 * The relay this machine is WAITING AT — `null` = has not joined any relay yet.
 *
 * 🔴 This address must go into the global discovery REGISTRATION, otherwise tier 4 is useless even when built:
 * two machines both in the pool with neither knowing which relay to find the other at. This is exactly where
 * a complete tier can still connect nothing.
 */
let relayAt: RelayEndpoint | null = null;
/** A relay join request is half done — blocks two overlapping requests when the beat comes early. */
let relayJoining = false;

/**
 * One global registration beat — SKIPS ITSELF when it is not time yet.
 *
 * The *"is it time yet"* decision lives in `shouldAnnounceNow` (a PURE function, with its own gate) — including
 * the **address changed, announce now** clause, which decides whether this lane lives or dies. Do not copy that rule
 * here: two copies of one rule are two copies that drift apart.
 *
 * On failure, retry SOON (1 minute) rather than on the long interval: a missed run is usually the network just
 * blipping or the machine just changing IP, and waiting a whole hour to retry lets the lane die exactly when it is needed most.
 * On success, follow the server's interval exactly — that is their contract, not a number we pick.
 */
async function announceBeat(port: number, host: string | null, now = Date.now()): Promise<void> {
  // Just joined a relay DIFFERENT from the previous announce ⇒ announce again NOW, do not wait out the interval: until
  // then the discovery cluster still says we have no relay path, and the other machine will not try tier 4.
  const relayChanged = (globalAnn?.relay ?? null) !== (relayAt?.url ?? null);
  if (!relayChanged && !shouldAnnounceNow(globalAnn, host, now)) return;
  /**
   * 🔴 SNAPSHOT the relay address ONCE, shared by both the message body and the ledger. Writing `relayAt` after `await`
   * records what we INTENDED to send, not what WAS sent — and it broke for real, caught while running the real app
   * 23/09:
   *
   *   `relayAt` is still `null` when the body is built ⇒ the announce goes out WITHOUT a relay · the relay join
   *   finishes **while waiting on HTTP** ⇒ `relayAt` has a value · the announce returns, the ledger records that NEW
   *   value ⇒ the next beat compares `url !== url`, sees *"unchanged"* and **never announces again**.
   *
   * Outcome: this machine is in the relay pool, yet the discovery cluster forever says it has no relay path — tier
   * 4 built and still useless, and **not a single error fires**. The gate did not catch this case; only a real run
   * caught it. The wider lesson: a ledger must record **what was done**, not what is about to be done.
   */
  const sentRelay = relayAt?.url ?? null;
  try {
    const r = await announceGlobal({
      identity: channelIdentity(),
      port,
      relays: sentRelay ? [sentRelay] : [],
    });
    globalAnn = {
      ok: r.ok,
      at: now,
      nextAt: now + (r.ok ? r.reannounceAfterS * 1000 : 60_000),
      server: r.server,
      host,
      relay: sentRelay,
    };
  } catch {
    // Never throws to the caller: this lane only ADDS a path (constitution article 9).
    globalAnn = { ok: false, at: now, nextAt: now + 60_000, host, relay: sentRelay };
  }
}

const EXT_TTL_MS = 5 * 60_000;
let extAddr: { host: string; port: number; at: number } | null = null;
let extBusy = false;
/** Why there is no external address yet — `dns` · `no-answer` · `null` (have one, or never measured). */
let extWhy: "dns" | "no-answer" | null = null;

/**
 * The reason the external address could NOT be measured, so the surface names exactly what to fix.
 *
 * A bare `externalAddr: null` makes the reader guess between *the machine's DNS is broken* and *the network blocks STUN* —
 * two illnesses patched two different ways. The second machine got stuck exactly here 2026-09-22.
 */
export function externalAddressWhy(): "dns" | "no-answer" | null {
  return extWhy;
}

/** The measured external address, a PURE READ — no socket opened, no waiting on the network. `null` = not measured yet. */
export function externalAddress(): { host: string; port: number } | null {
  return extAddr ? { host: extAddr.host, port: extAddr.port } : null;
}

/** Whether the cache is past its age — the caller decides whether to refresh. */
export function externalAddressStale(): boolean {
  return !extAddr || Date.now() - extAddr.at > EXT_TTL_MS;
}

/**
 * Measure the external address again — ONE question, not the whole NAT classification table.
 *
 * `measureNat` asks every server to classify the mapping; here we only need *"which address am I at"*, so
 * `stunPublicIp` takes the first server that answers and stops.
 *
 * 🔴 **Ask UDP FIRST — the old build asked only TCP and that was a real bug, not a missed optimisation.** Measured
 * 21/09: UDP **5/6** servers answered, TCP only **2/6**. A machine that lands on 0/6 on the TCP side never
 * gets an external address ⇒ the machine code comes out BARE ⇒ the other machine pastes it and gets *"that machine was not found"*,
 * and nobody guesses why because the surface does not say it lacks the ADDRESS. Exactly the second machine's case on 21/09.
 *
 * The port comes from CONFIG, not from the measurement: the measurement goes out through an arbitrary port so the port it reports back
 * is its own, useless to the other machine. What the other machine must dial is this machine's **channel port** —
 * and it is right on the outside because the measured NAT KEEPS the source port (`§6e`).
 *
 * **Fail-open** (constitution article 9): cannot measure ⇒ keep the old cache, the code falls back to the build that carries NO address and the
 * same-network case runs unchanged. Against double calls: two runs at once, the later one uses the cache.
 */
export async function refreshExternalAddress(localPort = getP2pPort()): Promise<{ host: string; port: number } | null> {
  if (extBusy) return externalAddress();
  extBusy = true;
  try {
    const r = await stunPublicIp({ timeoutMs: 3000 });
    extWhy = r.why;
    if (r.ip) extAddr = { host: r.ip, port: localPort, at: Date.now() };
    return externalAddress();
  } catch {
    return externalAddress();
  } finally {
    extBusy = false;
  }
}

// ── HOLE-PUNCH WAITING SLOT — the "slot" the side that pastes the code first opens so the other side meets it whenever it comes ─────────
/**
 * 🔴 **Why it must exist, and why it is a BACKGROUND STATE rather than a click.**
 *
 * The first build of the hole-punch layer ran ~20 seconds and then returned a result, so both machines had to click *almost at the same time*.
 * The user rejected exactly that: *"who would time clicking at the same moment"* · *"you have to set up a waiting slot so the other side
 * can pick it up"*. They are right, and it is a design hole, not misuse.
 *
 * The physical condition cannot change: NAT only lets the other machine's packets in **after we have sent out** to its
 * address, so we must fire steadily to keep the hole open. What was wrong is the **duration**: keeping the hole is the job of the
 * daemon (a process that is already alive), not of one click. So: clicking Connect = **open a waiting
 * slot**; whenever the other side clicks, it meets within one or two rounds.
 *
 * Both machines opening a waiting slot is even surer — the two clocks run free so the two *fire/listen* halves drift
 * against each other and certainly overlap at some point. The phase stagger by fingerprint (`dialsFirst`) handles exactly the one
 * remaining case: both sides happening to start at the same instant.
 *
 * The WAITING beat is deliberately sparser than the FIRING beat of a short run (`retryMs` ~300 ms instead of 40 ms): keeping a
 * hole open for many minutes does not need rapid fire, and it must be cheap enough to live in the daemon.
 */
export interface PunchWaitInfo {
  /** Fingerprint of the machine being waited for — so the surface says WHO it is waiting for, not something vague. */
  peerId: string;
  addr: string;
  since: string;
  /** How many rounds have passed — the ONLY number that proves it is still alive, not a `true` flag. */
  rounds: number;
  /** Once there is an outcome keep it so the surface says done/failed, rather than vanishing silently. */
  outcome?: { won: "call" | "receive" | null; error?: string; at: string; received: number; sent: number };
}

let punchWait: { info: PunchWaitInfo; stopped: boolean } | null = null;

/** The current waiting slot (including one with an outcome), or `null` when nobody has opened one. */
export function punchWaitState(): PunchWaitInfo | null {
  return punchWait ? { ...punchWait.info } : null;
}

/**
 * Floor on the time between two openings of a SELF-HELD waiting slot. A normal run uses up the ceiling (10 minutes)
 * so this floor is never reached; it only fires when a run ends abnormally fast — and that is
 * exactly when a tight spin must be blocked.
 */
export const RENEW_FLOOR_MS = 3000;

/** Close the waiting slot. Being able to take back your own click is the condition for it not becoming a trap. */
export function cancelPunchWait(): void {
  if (punchWait) punchWait.stopped = true;
  punchWait = null;
}

/**
 * Open a waiting slot to a machine. Called again ⇒ **replaces** the old slot (one waiting slot at a time, no hidden queue —
 * two hole-punch loops holding the same port block each other).
 *
 * Returns AT ONCE: the person who clicked sees *"waiting"*, rather than watching a 20-second bar and then getting an error.
 */
export function armPunchWait(o: {
  /**
   * The machine to meet. **`null` = KEEP THE HOLE OPEN without knowing where the other machine is** — the *fire* half aims at a server
   * public one only to create a mapping, the *listen* half still binds exactly the hole-punch port.
   *
   * 🔴 This is the **ONE-SIDE-PASTES** path: A holds the hole, B pastes A's code (the code carries A's external address) and then dials
   * in. A's NAT filters INDEPENDENT of the destination ⇒ B's packets get in and A does not need to know who B is. Filtering
   * dependent on the address ⇒ they cannot get in, and only then do both sides need to paste.
   * ⚠ **That property CANNOT YET BE MEASURED from one machine** (`§6e`: server 5780, the only one, does not honour
   * CHANGE-REQUEST) ⇒ this path is built so TWO REAL MACHINES give the answer, not to claim that it works.
   */
  target: { host: string; port: number; deviceId?: string } | null;
  shareKey: string;
  appVersion: string;
  allowedPeers: string[];
  wantPair?: boolean;
  /**
   * 🔴 **The LISTEN half of the waiting slot must have this, otherwise it REFUSES strangers and the whole
   * ONE-SIDE-PASTES path is dead by construction.**
   *
   * The first build passed only `onPaired` — and `onPaired` is the DIALER side's hook (`peer.ts`), it never
   * fires on the listening side. What opens the door to an unfamiliar machine is `acceptPeer`: `peer.ts` computes
   * `pairing = !known && (typeof acceptPeer === "function" || wantPair)`, so without it the machine
   * ledger is empty ⇒ the "stranger, not paired yet" refusal ⇒ B pastes A's code and sits waiting, A receives nothing.
   * Exactly the symptom the user reported on 21/09. The key still guards the door: this function only runs AFTER the step proving
   * the same `share.key`.
   */
  acceptPeer?: (peerDeviceId: string) => boolean;
  localPort: number;
  /** Ceiling on waiting time. Unlimited is a trap: the hole kept forever with nobody telling the user. */
  waitMs?: number;
  /**
   * When the ceiling is reached, OPEN AGAIN, as long as the channel is still on. Only for a SELF-HELD waiting slot (`target: null`).
   *
   * 🔴 Why it is mandatory: `startChannelServer` opens the waiting slot exactly ONCE when the daemon starts, and the ceiling is
   * 10 minutes ⇒ from minute 11 on **nobody listens on the hole-punch port any more**, while the surface still claims
   * *"any machine that has this machine's code can dial in"*. Measured in the log of 21/09: the waiting slot closed at
   * `14:52:57Z` and stayed silent for the rest of the day. A promise that expires after 10 minutes with nobody saying so is worse
   * than no promise.
   *
   * NOT applied to a waiting slot a person CLICKED (`target` other than `null`): a click is a bounded task; reopening it
   * forever keeps a NAT hole for a task the user thinks is done.
   */
  renew?: boolean;
  roundMs?: number;
  retryMs?: number;
  onPaired?: (peerDeviceId: string) => void;
  /** INCOMING link over the relay: each round + the handshake moment — passed on down to `acceptRelayInvite`. */
  onLinkRound?: (peerDeviceId: string, r: SyncOutcome) => void;
  onLinkOpen?: (peerDeviceId: string, via: "direct" | "relay") => void;
  /** INCOMING link closed — fires only for a session that HAS finished the handshake (pairs with `onLinkOpen`). */
  onLinkClose?: (peerDeviceId: string) => void;
  onReceived?: (blocks: number) => void;
  log?: (msg: string) => void;
}): PunchWaitInfo {
  cancelPunchWait();
  const log = o.log ?? (() => {});
  const roundMs = o.roundMs ?? 2000;
  const waitMs = o.waitMs ?? 10 * 60_000;
  const info: PunchWaitInfo = {
    peerId: o.target?.deviceId ?? "",
    // EMPTY = not aiming at any machine (holding the hole open). This field is DATA, not a sentence:
    // the backend does not compose Vietnamese text for the UI — text goes through i18n (the Language section, audit 07/09 #3).
    addr: o.target ? `${o.target.host}:${o.target.port}` : "",
    since: new Date().toISOString(),
    rounds: 0,
  };
  const slot = { info, stopped: false };
  punchWait = slot;
  log(
    o.target
      ? `[channel] đã mở phiên chờ kết nối tới ${info.addr} — máy kia có thể kết nối bất kỳ lúc nào`
      : `[channel] phiên chờ kết nối đang mở ở cổng ${o.localPort} — mọi máy có mã của máy này đều kết nối được`,
  );

  // Other machine unknown ⇒ fire at a PUBLIC target only to create a mapping. What the target is does not matter;
  // what matters is that the NAT sees a packet GOING OUT from this port. An RFC 5737 documentation address gets no
  // answer (enough to open the mapping), but with a REAL STUN server the packet also gets a reply so the mapping
  // lives longer — and it is already in the public list of `stun.ts`.
  const hold = { host: "203.0.113.1", port: 9, deviceId: o.target?.deviceId };

  const armedAt = Date.now();
  /**
   * Reopen the SELF-HELD waiting slot when this run ends — including a run that just MET the other machine.
   *
   * Reopening after a WIN matters as much as after a miss: finish one session without reopening and
   * this machine goes silent from then on, and the other machine's next sync run has no door left to come in.
   *
   * `RENEW_FLOOR_MS` blocks a tight spin: a run that ends abnormally fast (the port taken
   * permanently, for example) and reopens at once burns CPU on a task that can never run.
   * `unref` so a background timer does not keep the process alive — exactly the case `stopChannelServer` already
   * had to patch when a test gate hung for 10 minutes; this is a WATCHDOG clock, not a beat that
   * someone is waiting on (`05_TODO` `unref` trap).
   */
  const renewIfWanted = (): void => {
    // The check HERE is only a cheap exit — it is NOT the guard. The state can change between
    // scheduling and firing, so what truly decides is the check INSIDE the clock below.
    // (Written down because a mutation that drops the check on this line does NOT turn the gate red — it is equivalent, and
    // misreading that as "the gate checks nothing" is a wrong conclusion.)
    if (!o.renew || slot.stopped || punchWait !== slot || !getP2pEnabled()) return;
    const timer = setTimeout(
      () => {
        // 🔴 THE REAL GUARD. Between scheduling and running, the user may have turned the channel off or opened another
        // waiting slot; reopening then keeps a NAT hole for a channel that is off (`app-design §F15`).
        if (slot.stopped || punchWait !== slot || !getP2pEnabled()) return;
        armPunchWait(o);
      },
      Math.max(0, RENEW_FLOOR_MS - (Date.now() - armedAt)),
    );
    timer.unref?.();
  };

  void punchToPeer(o.target ?? hold, {
    blocks: blockIO(),
    identity: channelIdentity(),
    shareKey: o.shareKey,
    appVersion: o.appVersion,
    allowedPeers: o.allowedPeers,
    wantPair: o.wantPair,
    mirror: mirrorHooks(),
    mail: mailHooks(),
    forward: forwardHub,
    // the peer addresses mail by host name: a punched session that did not say it carried no mail (plan/40)
    hostName: hostname(),
    // Two hooks, two different ROLES — pass one too few and one direction is sealed with no error firing:
    // `acceptPeer` opens the door when WE are the listener · `onPaired` records when WE are the dialer.
    acceptPeer: o.acceptPeer,
    onPaired: o.onPaired,
    localPort: o.localPort,
    rounds: Math.max(1, Math.ceil(waitMs / roundMs)),
    roundMs,
    retryMs: o.retryMs ?? 300,
    // The stop check includes the waiting slot identity comparison TOO: open a new slot and the old loop must withdraw itself, otherwise
    // two loops fight over one port and both miss.
    shouldStop: () => slot.stopped || punchWait !== slot,
    onRound: ({ round }) => {
      slot.info.rounds = round;
    },
  })
    .then((r) => {
      slot.info.outcome = {
        won: r.won,
        error: r.error,
        at: new Date().toISOString(),
        received: r.receivedBlocks,
        sent: r.sentBlocks,
      };
      log(
        r.won
          ? `[channel] phiên chờ đã kết nối với máy ${r.peerDeviceId ?? "(không rõ)"} sau ${r.rounds} vòng — đã nhận ${r.receivedBlocks} khối · đã gửi ${r.sentBlocks} khối`
          : `[channel] phiên chờ đã đóng sau ${r.rounds} vòng: ${r.error ?? "không rõ"}`,
      );
      if (r.receivedBlocks > 0) o.onReceived?.(r.receivedBlocks);
      renewIfWanted();
    })
    .catch((e) => {
      slot.info.outcome = { won: null, error: String(e).slice(0, 140), at: new Date().toISOString(), received: 0, sent: 0 };
      log(`[channel] phiên chờ gặp lỗi: ${String(e).slice(0, 140)}`);
      renewIfWanted();
    });

  return { ...info };
}


/** Machine code prefix. Changing the version changes the prefix — an old machine sees at once it cannot read it, no guessing. */
const CODE_PREFIX = "ZM1.";
export interface MachineCode {
  fingerprint: string;
  /**
   * The EXTERNAL address the machine measured itself with STUN. Absent ⇒ the code only works when the two machines are on the SAME NETWORK.
   *
   * 🔴 **Why the code carries an address AGAIN, after it was removed on `[2026-09-21c]`.** The removed part was the **LAN
   * address**, and the reason was that it changes (measured: `.90 → .81 → .6` in one day) **and the LAN discovery tier does that better**
   * — it sees the CURRENT address. That reason **does not apply to the external address**: on different networks no
   * discovery tier can replace it, so the code is the ONLY place that can carry it.
   *
   * This is exactly the model the user settled 2026-09-13: *"the ID is the IP declaration, it's just that the IP doesn't show on the
   * outside — it can still link directly"*. The user pastes ONE string, never sees an IP.
   *
   * ⚠ **Only PUBLIC addresses are accepted.** Putting a private-range address here recreates exactly the trap
   * `[2026-09-21c]` just removed: it is useless on another network and expires fast. A NEGATIVE case holds it.
   */
  external?: { host: string; port: number };
}

/** Address type in the code. This byte is the byte `0` left unused since the relay days — reused, the format is not widened. */
const CODE_ADDR_NONE = 0;
const CODE_ADDR_IPV4 = 1;

/**
 * The four bytes of a **PUBLIC** IPv4 address, or `null`.
 *
 * Rejects outright loopback · private ranges (10/8 · 172.16/12 · 192.168/16) · link-local (169.254/16) ·
 * CGNAT (100.64/10). Such an address in the code does not help the different-network case, yet makes the person
 * believe it does — the surface lying with data instead of with words.
 */
export function publicIpv4Bytes(host: string): Buffer | null {
  const parts = host.trim().split(".");
  if (parts.length !== 4) return null;
  const n = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
  if (n.some((x) => x < 0 || x > 255)) return null;
  const [a, b] = n;
  if (a === 0 || a === 127 || a === 10) return null;
  if (a === 172 && b >= 16 && b <= 31) return null;
  if (a === 192 && b === 168) return null;
  if (a === 169 && b === 254) return null;
  if (a === 100 && b >= 64 && b <= 127) return null;
  if (a >= 224) return null; // multicast + reserved
  return Buffer.from(n);
}
/**
 * ONE string to hand to the other machine: **fingerprint + relay**. Pasted once, the other machine knows WHO it is and WHERE TO
 * MEET — asks nothing more (app-design §F0).
 *
 * 🔴 **Does NOT carry the LAN address**, even though it used to. Two reasons, the second weighs more: it takes over half the string,
 * and it **expires** — measured 2026-09-21 on this very machine, the Wi-Fi address changed **three times in one day**
 * (`.90 → .81 → .6`). A code someone copies and pastes a few days later that carries a dead address only
 * makes the other machine dial a place where nobody is. The same-network case is handled by the LAN discovery tier (it sees the CURRENT address);
 * whoever needs to declare by hand, the input box still accepts `host:port` as before.
 *
 * Binary format, not JSON: `[ver 1][fingerprint 32 bytes][extension 1 byte = 0]` then base32 — the same
 * alphabet as the device ID so the code can be read and typed back. The last byte is reserved for the NAT HOLE-PUNCH layer (`§7 ⑩`)
 * to carry rendezvous data; in this build it is always 0.
 */
export function encodeMachineCode(m: MachineCode): string {
  const fp = deviceIdBytes(m.fingerprint);
  if (!fp) return "";
  const ip = m.external ? publicIpv4Bytes(m.external.host) : null;
  const port = m.external?.port ?? 0;
  if (!ip || !(port > 0 && port <= 65535)) {
    return CODE_PREFIX + base32(Buffer.concat([Buffer.from([1]), fp, Buffer.from([CODE_ADDR_NONE])]));
  }
  const tail = Buffer.alloc(7);
  tail.writeUInt8(CODE_ADDR_IPV4, 0);
  ip.copy(tail, 1);
  tail.writeUInt16BE(port, 5);
  return CODE_PREFIX + base32(Buffer.concat([Buffer.from([1]), fp, tail]));
}
/** Read a machine code. Not a code ⇒ `null` (so the caller falls back to the bare address branch), does NOT throw. */
export function parseMachineCode(raw: string): MachineCode | null {
  const s = raw.trim();
  if (!s.startsWith(CODE_PREFIX)) return null;
  const buf = unbase32(s.slice(CODE_PREFIX.length).replace(/[^A-Za-z0-9]/g, "").toUpperCase());
  if (!buf || buf.length < 34 || buf.readUInt8(0) !== 1) return null;
  const out: MachineCode = { fingerprint: deviceIdFromBytes(buf.subarray(1, 33)) };
  // A code WITHOUT an address is still valid — it is the code of a machine that has not measured its external address, and the
  // same-network case does not need it. Read further ONLY when the type byte says so, and only when the address is PUBLIC.
  if (buf.readUInt8(33) === CODE_ADDR_IPV4 && buf.length >= 40) {
    const host = Array.from(buf.subarray(34, 38)).join(".");
    const port = buf.readUInt16BE(38);
    if (publicIpv4Bytes(host) && port > 0) out.external = { host, port };
  }
  return out;
}

export interface ChannelServeResult {
  listening: boolean;
  port?: number;
  reason?: string;
}

/**
 * LISTEN for connections from paired machines — the last piece that lets two machines talk.
 *
 * 🔴 Without this function the whole channel layer is a door NOBODY OPENS: `serveChannel` was finished
 * on 13/09 but **nothing called it**, so the other machine, even with the right build installed, still could not connect, and
 * the surface still boasted "channel ready". Measured 2026-09-15: `grep serveChannel` over all of `backend/src`
 * found exactly one line — the place that declares it.
 *
 * TWO REFUSAL DOORS, and each states its reason instead of silently not listening:
 *  ① `p2pEnabled` off ⇒ do not listen (the default on every machine);
 *  ② no shared key yet ⇒ do not listen, because the same-key proof (`plan/24 §7c ②`) is what stops
 *    two STRANGE stores carrying blocks to each other — and since 2026-09-20 it is the ONLY thing guarding the door.
 *
 * 🔄 The "no machine paired yet" door was REMOVED together with the connection code (user settled 2026-09-20). It existed because back then
 * a stranger still had to read a 6-digit code, so opening the port with nobody paired was pointless. Now any machine that proves
 * the same key gets in, so turning the channel on = listening at once — exactly constitution article 16 item 9 (*automatic, the user
 * does not have to remember to click anything*).
 *
 * Called again while running ⇒ close the old instance and reopen with the new config (the user just changed the port
 * or just paired another machine). Fail-open (constitution article 9): port busy/taken ⇒ return `reason`, do NOT
 * throw — an error in a side layer is not allowed to kill the daemon.
 */
export async function startChannelServer(o: {
  shareKey?: string | null;
  appVersion: string;
  /** A machine that just proved the same key asks to join the ledger ⇒ this function records its fingerprint and returns `true`. */
  acceptPeer?: (peerDeviceId: string) => boolean;
  onReceived?: (blocks: number) => void;
  /**
   * Each sync ROUND finished on an INCOMING link — what the surface needs to say *"connected"*.
   *
   * 🔴 Why `onDone` cannot be used: since the listening layer became persistent, `onDone` only fires when the link
   * DIES. A healthy link, carrying data all the time, would be **silent at every report hook** — and the machine card would again show
   * *"not connected"* exactly like the bug being patched, only with a different cause.
   *
   * And it is the ONLY hook for the case where the other machine can dial us but we cannot dial it (one-way NAT):
   * the link IS REAL, but the link-keeping layer on this side knows nothing about it.
   */
  onLinkRound?: (peerDeviceId: string, r: SyncOutcome) => void;
  /**
   * Handshake DONE on an INCOMING link, with the path (direct/relay) — the card goes to "connected" here.
   *
   * 🔴 Measured 2026-09-25: the other machine green, this one not, on the same link. Because the other machine's OUTGOING path comes up
   * right at the handshake (`onOpen` in the link-keeping layer), while this machine has only the INCOMING path and that path only
   * reports when a whole round completes (`onLinkRound`) — the first round carries the whole store. Two machines looking at the SAME pipe, one
   * side saying "connected", the other saying "reconnecting".
   */
  onLinkOpen?: (peerDeviceId: string, via: "direct" | "relay") => void;
  /** INCOMING link closed — fires only for a session that HAS finished the handshake (pairs with `onLinkOpen`). */
  onLinkClose?: (peerDeviceId: string) => void;
  log?: (msg: string) => void;
} ): Promise<ChannelServeResult> {
  const log = o.log ?? (() => {});
  stopChannelServer();
  if (!getP2pEnabled()) {
    // Invariant: turning the channel OFF turns off EVERYTHING of the channel. Leaving a waiting slot alive after the user switches it off
    // keeps a NAT hole open for a channel they just turned off — exactly the switch-that-does-not-really-switch-off that §F15 forbids.
    cancelPunchWait();
    return { listening: false, reason: "kênh đang TẮT" };
  }
  const peers = getP2pPeers();
  const key = (o.shareKey ?? "").trim();
  if (!key) return { listening: false, reason: "chưa có chìa share" };
  const port = getP2pPort();
  // Number of INCOMING sessions that finished the handshake, per machine — so `onLinkClose` fires only for sessions that opened.
  const openedIn = new Map<string, number>();
  try {
    const server = await serveChannel(
      {
        port,
        // NO `ensure`: turning the channel on is not a write yet. The block receiving layer (`blocks.ts`) creates the folder itself
        // exactly when there are real blocks. Creating it ahead here spawns an EMPTY folder that `conform` complains about every run —
        // exactly the footprint that had to be patched on 15/09, and a gate that complains all the time is a gate about to be ignored.
        blocks: blockIO(),
        identity: channelIdentity(),
        shareKey: key,
        appVersion: o.appVersion,
        allowedPeers: peers,
        acceptPeer: o.acceptPeer,
        mirror: mirrorHooks(),
    mail: mailHooks(),
    forward: forwardHub,
    remotes: phoneRemotes(),
        hostName: hostname(),
        onPeerName: (id: string, nm: string) => setPeerName(id, nm),
        // The DIRECT listening door used to pass no log ⇒ every session arriving over the direct path was MUTE: no `session #n` line,
        // no diagnosis of a stuck round, not a single mirror line (measured 25/09 when the link switched to the direct path).
        log,
        // 🔴 THE LISTENING LAYER MUST ALSO BE PERSISTENT — a link is an agreement between TWO machines.
        //
        // Measured on the spot 2026-09-24, right after 3.5.8 went onto both machines: both forever showed *"reconnecting"*,
        // yet the log had "session with … — received 122 blocks" and then "merge done: 231
        // new blocks". Data DID flow; that line is exactly when the session **ends**. The dialer set the persistent
        // flag, the listener did not, so the listening end closed the pipe after round one and killed the other end's
        // link too. The two machines took turns doing that ⇒ neither side could keep a link.
        //
        // The `p2p-mirror` gate caught exactly this hole on its first run — but it was patched IN THE
        // TEST and forgotten here. Lesson: when a test catches a hole, ask *"has the REAL place been patched
        // yet"*, not only *"is the test green yet"*.
        persistent: true,
        // An INBOUND link needs a kick too: when the other machine is the one that dialled, this is the only live pipe,
        // and the fast lane (plan/24 §12) must offer a freshly sealed block on it now, not at the next 30 s round.
        onKick: (k: () => boolean) => {
          inboundKicks.add(k);
        },
        onOpen: (id: string) => {
          openedIn.set(id, (openedIn.get(id) ?? 0) + 1);
          o.onLinkOpen?.(id, "direct");
        },
        onSyncRound: (r: SyncOutcome) => {
          notePeerSync(r.peerDeviceId, "nghe", r);
          if (r.peerDeviceId) o.onLinkRound?.(r.peerDeviceId, r);
          // Speak only when something REAL happens. A persistent link runs a round every 30 seconds; printing
          // the empty rounds too is a few thousand lines a day, and a flooded log is a log nobody reads.
          if (r.receivedBlocks > 0 || r.receivedFiles > 0) {
            log(`[channel] nhận từ ${(r.peerDeviceId ?? "?").slice(0, 11)}… — ${r.receivedBlocks} khối · ${r.receivedFiles} file`);
          }
          if (r.receivedBlocks > 0) o.onReceived?.(r.receivedBlocks);
        },
      },
      // Since the listening layer became PERSISTENT, this hook only fires when the link DIES — so the sentence here must be about
      // the death, not about a sync round. Each round is already reported in `onSyncRound` above.
      (r: SyncOutcome) => {
        notePeerSync(r.peerDeviceId, "nghe", r);
        // Only drop a session that HAS opened: a failed handshake must not erase another incoming link that is alive.
        const pid = r.peerDeviceId ?? "";
        const n = openedIn.get(pid) ?? 0;
        if (n > 0) {
          if (n === 1) openedIn.delete(pid);
          else openedIn.set(pid, n - 1);
          o.onLinkClose?.(pid);
        }
        log(
          `[channel] liên kết đến từ ${(r.peerDeviceId ?? "(không rõ)").slice(0, 11)}… đã đóng` +
            (r.error ? ` — ${String(r.error).slice(0, 80)}` : ""),
        );
      },
    );
    // TIER 1 — LAN DISCOVERY (plan/24 §1c). Same bug as `serveChannel`: `startDiscovery` was finished
    // on 13/09 and NOTHING called it, so two machines on the same network still had to declare IPs by hand. Started together with
    // the listener because it advertises that very port; fail-open (constitution article 9) — if discovery fails the channel is still usable
    // with a hand-declared address, so it is NOT allowed to break the start-up.
    let discovery: DiscoveryHandle | undefined;
    try {
      discovery = startDiscovery({
        deviceId: channelIdentity().deviceId,
        channelPort: server.port,
        allowedPeers: peers,
        onPeer: (p) => {
          if (p.name) setPeerName(p.deviceId, p.name); // LAN discovery has a name ⇒ remember it, so the card still prints the name when going through the relay
          log(`[channel] phát hiện máy ${p.deviceId.slice(0, 11)}… tại ${p.host}:${p.port} (mạng nội bộ)`);
        },
      });
    } catch (e) {
      log(`[channel] không bật được dò mạng nội bộ: ${e instanceof Error ? e.message.slice(0, 90) : e}`);
    }
    running = { server, port: server.port, discovery };
    // 🔴 The old sentence was *"receives from N paired machines"* — with an empty ledger it printed "receives from 0 machines", read
    // as **refuse all**, while since 2026-09-20 what guards the door is the SHARED KEY, not the ledger.
    // The user read that line and went looking for a way to "pair" a mechanism that had been removed. Now it states the rule
    // actually running, and the number of known machines is only side data.
    log(
      `[channel] đang lắng nghe cổng ${server.port} · chấp nhận máy chứng minh được cùng khoá chia sẻ` +
        (peers.length ? ` · ${peers.length} máy đã biết` : "") +
        (discovery ? " · dò mạng nội bộ đang bật" : ""),
    );

    // Measure the external address in the BACKGROUND so the machine code carries it from the first draw (fail-open).
    // Measure the external address then PUBLISH it to the shared table — the piece that makes the DIFFERENT-NETWORK case run (`plan/24 §11`).
    // It must publish AFTER the measurement finishes, so it sits in `.then` rather than a separate call: publishing
    // before there is an address writes an empty entry, and the other machine reads a useless line.
    /**
     * Publish the address to the shared table, and PUBLISH AGAIN on a beat.
     *
     * 🔴 The beat is mandatory, not an optimisation: entries older than `PRESENCE_STALE_MS` (10 minutes) are DROPPED by the other side,
     * so publishing exactly once at start-up means the table dies after 10 minutes and the whole different-network lane dies with it.
     * And the external address really changes — measured on this machine: THREE times in ~17 hours.
     *
     * The 60-second beat uses the address CACHE (cheap, no network touched); only when the cache is past its age (5 minutes) does it ask
     * STUN again — STUN is rate limited, hitting it every minute is shooting yourself in the foot (`§6e`).
     */
    const beat = async (): Promise<void> => {
      let host: string | null = null;
      /** Publish the CURRENT address to the shared table — can be called several times in one beat, see the end of the function. */
      const publish = (): void => {
        publishPresence(getDriveDir(), {
          deviceId: channelIdentity().deviceId,
          host,
          port: server.port,
          // The relay address goes WITH the shared table: this is the only dynamic channel left when the registration run
          // on the global discovery cluster fails. See the note on `PresenceEntry.relay`.
          relay: relayAt?.url ?? null,
        });
      };
      try {
        const ext = externalAddressStale() ? await refreshExternalAddress(server.port) : externalAddress();
        host = ext?.host ?? null;
        publish();
      } catch {
        /* shared drive blipped / STUN silent — the next beat retries, the old path is untouched (constitution article 9) */
      }
      // Announce on the public cluster — kept OUT of the `try` above on purpose: this lane does NOT need a measured
      // address (the server takes the source IP itself), so a dead STUN is not allowed to drag it down with it. `host`
      // goes in here only to CATCH A CHANGE, and `null` (not measured yet) only loses that catch, it does not
      // block the announce.
      await announceBeat(server.port, host);
      // Keep a relay to wait at at all times: rejoin after dropping, and retry after a miss.
      const relayBefore = relayAt?.url ?? null;
      await keepRelay(server, key, peers, o, log);
      // 🔴 JOINED A NEW RELAY IN THIS VERY BEAT ⇒ report AGAIN at once, do not wait for the next beat.
      //
      // `publish()` above runs BEFORE `keepRelay`, so a relay just joined only reaches the shared table on the next
      // beat — a full 60 seconds late. On a stable network that is invisible (the relay is joined exactly once at start-up),
      // but on a 4G network rotating IPs the relay connection breaks on every IP change, so **every rotation is a
      // 60-second hole** in which the other machine, looking up at that moment, sees the OLD relay or nothing.
      //
      // Measured 23/09 on this machine: the public IP changed THREE times in ~10 minutes, and the two machines missed each other exactly
      // that way — the other machine reported `connectViaRelay` returning `null` and then fell down to hole punching.
      if ((relayAt?.url ?? null) !== relayBefore) {
        publish();
        // The global discovery cluster was also just missed for the same reason: `announceBeat` above runs before
        // `keepRelay`. Call it again — it sees for itself that the relay changed and announces at once.
        await announceBeat(server.port, host);
      }
    };
    void beat().then(() => {
      if (externalAddress()) log(`[channel] đã đăng địa chỉ lên bảng chung — máy đã kết nối đọc được địa chỉ mới nhất`);
      if (globalAnn?.ok) log(`[channel] đã đăng lên cụm dò toàn cầu — máy khác mạng tra được địa chỉ hiện tại`);
    });
    const presence = setInterval(() => void beat(), 60_000);
    presence.unref?.();
    // Attached to the running record so `stopChannelServer` can close it — a beat surviving after the channel is turned
    // off keeps publishing the address of a channel that is off (§F15, and it invites the other machine to fire at a closed port).
    if (running) running.presence = presence;
    // Phone path 2 (plan/41 §5): letters to and from paired phones through `phone/` on the shared Drive folder.
    // Cheap when no phone is paired (one file read), so it rides the channel's lifetime like presence does.
    const phoneTick = (): void => {
      try {
        const r = phoneDriveTick({ driveDir: getDriveDir(), fp: channelIdentity().deviceId, host: hostname(), hooks: mailHooks(), log });
        if (r.received || r.sent || r.rejected)
          log(`[phone] Drive: ${r.received} letter(s) in · ${r.sent} out${r.rejected ? ` · ${r.rejected} dropped` : ""}`);
      } catch {
        /* fail-open: the phone path never touches the channel */
      }
    };
    const phone = setInterval(phoneTick, PHONE_DRIVE_TICK_MS);
    phone.unref?.();
    if (running) running.phone = phone;

    // KEEP THE HOLE OPEN — the ONE-SIDE-PASTES path. Turning the channel on makes this machine open a hole on the hole-punch port itself, so any machine
    // that has its code can dial in without this machine knowing beforehand who it is. Does not override a waiting slot
    // the user is aiming at a specific machine — that one is doing a more specific job.
    const cur = punchWaitState();
    if (!cur || cur.outcome || !cur.peerId) {
      armPunchWait({
        target: null,
        shareKey: key,
        appVersion: o.appVersion,
        allowedPeers: peers,
        localPort: punchPortOf(server.port),
        log,
        // 🔴 `acceptPeer`, NOT `onPaired`. The first build passed `onPaired: () => o.acceptPeer?.()`
        // — and `onPaired` only fires on the DIALER side, so the LISTEN half of this waiting slot never received
        // a single stranger: `peer.ts` saw an empty ledger and no `acceptPeer` ⇒ the "stranger, not paired yet" refusal.
        // The ONE-SIDE-PASTES path of `§6g` was therefore dead by construction, not because of NAT.
        acceptPeer: o.acceptPeer,
        // This waiting slot is a STATE of the channel, not a click ⇒ when the ceiling is reached it reopens.
        renew: true,
        onReceived: o.onReceived,
        // The two report hooks of the INCOMING link are passed on down to the relay listening door — not threaded through, that door is mute.
        onLinkRound: o.onLinkRound,
        onLinkOpen: o.onLinkOpen,
        onLinkClose: o.onLinkClose,
      });
    }

    // ── TIER 4: JOIN THE PUBLIC RELAY CLUSTER ──────────────────────────────────────────────
    //
    // 🔴 Why it must exist: hole punching only works when at least ONE end can be dialed, and `§6d` measured **both**
    // ends sealed behind NAT. That case needs a third machine — a physical fact. The public cluster gives us that machine without the user
    // having to run anything (`§1c-d`), quite unlike the self-hosted relay removed on 21/09 for failing `§1a-0`.
    //
    // The `beat` (60 seconds) calls `keepRelay` again — it does NOT run exactly once at start-up. See the note
    // on `keepRelay` for why once is wrong.
    void keepRelay(server, key, peers, o, log);

    return { listening: true, port: server.port };
  } catch (e) {
    const reason = e instanceof Error ? e.message.slice(0, 120) : "không mở được cổng";
    log(`[channel] không lắng nghe được cổng ${port}: ${reason}`);
    return { listening: false, reason };
  }
}

/**
 * KEEP this machine always having a relay to wait at — called again every beat, skips itself when it already has one.
 *
 * 🔴 **Why it does NOT run exactly once when the channel turns on.** The first build did that and it broke in two ways,
 * both caught while running the real app on 23/09:
 * · **missing the whole pool was silent** — the 19:08 start-up joined no relay and NOT a single
 *   log line said so; the relay address the discovery cluster returned then was **a leftover from the previous run**,
 *   so the surface lied with old data. (Measured right after from a separate process: 4/4 relays accepted
 *   normally ⇒ it was a transient glitch, exactly what a retry would get past.)
 * · **a relay disconnect killed tier 4 for good** — `onClose` cleared `relayAt` but NOTHING rejoined, so
 *   one network drop lost tier 4 until the app restarted, with nobody knowing.
 *
 * Hooked into the existing 60-second beat rather than spawning a second timer: one more lifecycle is one more place
 * to remember to close when the channel turns off.
 */
async function keepRelay(
  server: ChannelServer,
  shareKey: string,
  peers: string[],
  o: { appVersion: string; acceptPeer?: (id: string) => boolean; onReceived?: (n: number) => void },
  log: (m: string) => void,
): Promise<void> {
  if (relayAt || relayJoining) return; // already have a waiting slot, or a run is in flight
  relayJoining = true;
  try {
    const pool = await fetchRelayPool();
    // Try several relays rather than one: a full or dying relay is common in a volunteer
    // cluster. Stopping at the first is hanging the whole of tier 4 on one stranger's machine.
    for (const ep of pool.slice(0, 4)) {
      if (!running || running.server !== server) return; // channel turned off midway
      try {
        const join = await joinRelay({
          endpoint: ep,
          identity: channelIdentity(),
          onInvite: (inv) => {
            void acceptRelayInvite(ep, inv, server, shareKey, peers, o, log);
          },
          onClose: (why) => {
            // Clear the mark so the next beat REJOINS. Without this line one drop loses tier 4 forever.
            if (relayAt?.url === ep.url) {
              relayAt = null;
              log(`[channel] relay ngắt (${why}) — sẽ tìm relay khác ở nhịp sau`);
            }
          },
        });
        if (!running || running.server !== server) {
          join.stop();
          return;
        }
        running.relay = join;
        relayAt = ep;
        log(`[channel] đang chờ ở relay công khai ${ep.host}:${ep.port} — máy kín NAT vẫn kết nối được`);
        return;
      } catch {
        /* this relay did not accept ⇒ try the next relay */
      }
    }
    // 🔴 SAY SO when everything misses. Silence here lets the surface show off a LEFTOVER relay address from the previous
    // run — lying with old data, harder to see than lying with words.
    log(
      pool.length
        ? `[channel] chưa vào được relay nào (thử ${Math.min(pool.length, 4)}/${pool.length}) — thử lại ở nhịp sau`
        : `[channel] chưa lấy được danh sách relay — thử lại ở nhịp sau`,
    );
  } finally {
    relayJoining = false;
  }
}

/**
 * Accept a session dialing in over the relay: open the byte pipe → wrap in TLS → run the session like every other path.
 *
 * 🔴 **The TLS role is assigned by the RELAY** (`inv.serverSocket`), not guessed by us. The hole-punch layer does not have
 * this — there the role is decided by whichever handshake wins first, a coin toss, and that is exactly the family of bugs that
 * burned many days. Here the two ends receive opposite roles from the same source, so they cannot drift.
 *
 * `acceptPeer` MUST be passed down: this end is the LISTENING end, and without it `peer.ts` refuses every machine
 * not yet in the ledger — exactly the bug that made the one-side-pastes path dead by construction.
 */
async function acceptRelayInvite(
  ep: RelayEndpoint,
  inv: { from: Buffer; key: Buffer; host: string | null; port: number; serverSocket: boolean },
  server: ChannelServer,
  shareKey: string,
  peers: string[],
  o: {
    appVersion: string;
    acceptPeer?: (id: string) => boolean;
    onReceived?: (n: number) => void;
    onLinkRound?: (peerDeviceId: string, r: SyncOutcome) => void;
    onLinkOpen?: (peerDeviceId: string, via: "direct" | "relay") => void;
    onLinkClose?: (peerDeviceId: string) => void;
  },
  log: (m: string) => void,
) {
  const raw = await openRelaySession(ep, inv);
  if (!raw) return;
  let openedId: string | null = null;
  try {
    const opts = {
      blocks: blockIO(),
      identity: channelIdentity(),
      shareKey,
      appVersion: o.appVersion,
      allowedPeers: peers,
      acceptPeer: o.acceptPeer,
      mirror: mirrorHooks(),
    mail: mailHooks(),
    forward: forwardHub,
    remotes: phoneRemotes(),
      hostName: hostname(),
      onPeerName: (id: string, nm: string) => setPeerName(id, nm),
      log,
      // 🔴 The LISTEN-OVER-RELAY door must also be persistent. Measured 25/09: "relay session with … — 0 blocks"
      // at 16:58:37 is this door closing the pipe after ONE round — exactly the hole patched on the direct listening door (3.5.10)
      // but missed on this door. Three listening doors, one rule; miss one and the other machine drops like a coin toss
      // (relay or direct is decided by whichever handshake wins first).
      persistent: true,
      // The fast lane's kick must reach this pipe too (plan/24 §12). Measured 12/10: the home machine dialled in over the
      // relay, this was the ONLY live link, and every sealed block logged "no live link" and waited for the 30 s round —
      // only the direct listening door handed its kick over.
      onKick: (k: () => boolean) => {
        inboundKicks.add(k);
      },
      onOpen: (id: string) => {
        openedId = id;
        o.onLinkOpen?.(id, "relay");
      },
      onSyncRound: (r: SyncOutcome) => {
        notePeerSync(r.peerDeviceId, "relay", r);
        if (r.peerDeviceId) o.onLinkRound?.(r.peerDeviceId, r);
        if (r.receivedBlocks > 0 || r.receivedFiles > 0) {
          log(`[channel] nhận qua relay từ ${(r.peerDeviceId ?? "?").slice(0, 11)}… — ${r.receivedBlocks} khối · ${r.receivedFiles} file`);
        }
        if (r.receivedBlocks > 0) o.onReceived?.(r.receivedBlocks);
      },
    };
    const sock = await secureSocket(raw, opts, inv.serverSocket, 20_000);
    const out = await runSessionOn(sock, opts, !inv.serverSocket);
    // 🔴 Do NOT swallow session errors. The previous build did a mute `return` here, so the case *handshake done, then the session dies*
    // was completely invisible — exactly the last layer the second machine pointed out on 23/09: both sides saw "running
    // session" and then no block moved, and nobody knew why. Mismatched key, session dropped right after the hand-
    // shake, or the block protocol not running over the relay pipe — three different illnesses, the same silence.
    if (out.error) {
      log(`[channel] phiên qua relay HỎNG sau khi bắt tay: ${String(out.error).slice(0, 120)}`);
      return;
    }
    log(
      // Since this door became PERSISTENT, this line only prints when the link DIES — speak of the death, not
      // as a round that just finished. Each round is already reported in `onSyncRound`.
      `[channel] liên kết relay đến từ ${(out.peerDeviceId ?? "(không rõ)").slice(0, 11)}… đã đóng`,
    );
    if (out.receivedBlocks) o.onReceived?.(out.receivedBlocks);
  } catch {
    // A failed session must NOT kill the relay waiting slot — the other machine retries and meets it.
    try {
      raw.destroy();
    } catch {
      /* closing it is nice to have */
    }
  } finally {
    if (openedId) o.onLinkClose?.(openedId);
  }
}

/**
 * DIAL a machine over the relay — the LAST path, used only when every direct dial path has missed.
 *
 * `relayUrls` are the relay addresses the other machine HAS ANNOUNCED on the discovery cluster. We do not probe the whole pool: the other machine only
 * waits at the relay IT picked, so asking for a session at another relay surely misses — and costs exactly one network round
 * for each wrong guess.
 *
 * Returns `null` when no path goes through. This is still fail-open: the caller still has the hole-punch waiting slot.
 */
export async function syncViaRelay(o: {
  relayUrls: readonly string[];
  peerDeviceId: string;
  shareKey: string;
  appVersion: string;
  allowedPeers: string[];
  wantPair?: boolean;
  acceptPeer?: (id: string) => boolean;
  onPaired?: (id: string) => void;
  /**
   * Ceiling for the WHOLE relay phase. Measured 23/09: one run took **2 minutes 20 seconds** — each relay address adds up
   * ask-for-invite + open-session + handshake, and the handshake waits until timeout when the other end does not open a session.
   * Nobody can promise that number to the person clicking.
   */
  budgetMs?: number;
  /** Say each step — this path used to be COMPLETELY SILENT when it missed, so the two machines could only guess. */
  log?: (m: string) => void;
  /**
   * Turn on the PERSISTENT LINK for a session opened over the relay.
   *
   * 🔴 It must be threaded through here, not only through `connectToPeer`: for two machines on DIFFERENT NETWORKS sealed behind NAT
   * the relay is the only path that connects (measured throughout 23–24/09). Turning persistence on only on each direct dial path
   * makes exactly the case the user is hitting run just as before — connected, then dropped.
   */
  link?: Pick<SessionOptions, "persistent" | "stop" | "onSyncRound" | "onOpen" | "onKick" | "roundGapMs" | "pingIdleMs" | "linkDeadMs">;
}): Promise<SyncOutcome | null> {
  const say = o.log ?? ((): void => {});
  const until = Date.now() + (o.budgetMs ?? 45_000);
  for (const url of o.relayUrls) {
    if (Date.now() > until) {
      say(`[channel] relay: hết trần sau khi thử ${o.relayUrls.indexOf(url)}/${o.relayUrls.length} địa chỉ`);
      return null;
    }
    const ep = parseRelayUrl(url);
    if (!ep) {
      say(`[channel] relay: địa chỉ không đọc được — ${url.slice(0, 60)}`);
      continue;
    }
    const inv = await connectViaRelay({ endpoint: ep, identity: channelIdentity(), peerDeviceId: o.peerDeviceId });
    if (!inv) {
      // The relay says the other machine is NOT here: either it has left, or the address we read is stale.
      say(`[channel] relay ${ep.host}:${ep.port}: máy kia không có ở đây (địa chỉ có thể đã cũ)`);
      continue;
    }
    say(`[channel] relay ${ep.host}:${ep.port}: đã xin được phiên — đang mở ống`);
    const raw = await openRelaySession(ep, inv);
    if (!raw) {
      say(`[channel] relay ${ep.host}:${ep.port}: mở ống thất bại`);
      continue;
    }
    try {
      const opts = {
        blocks: blockIO(),
        identity: channelIdentity(),
        shareKey: o.shareKey,
        appVersion: o.appVersion,
        allowedPeers: o.allowedPeers,
        wantPair: o.wantPair,
        acceptPeer: o.acceptPeer,
        onPaired: o.onPaired,
        mirror: mirrorHooks(),
    mail: mailHooks(),
    forward: forwardHub,
        hostName: hostname(),
        onPeerName: (id: string, nm: string) => setPeerName(id, nm),
        log: say,
        ...(o.link ?? {}),
      };
      // The TLS role is assigned by the RELAY (`inv.serverSocket`) — the two ends receive opposite roles from the SAME
      // source, so they cannot drift. This is what the hole-punch layer does not have.
      const sock = await secureSocket(raw, opts, inv.serverSocket, 20_000);
      say(`[channel] relay ${ep.host}:${ep.port}: bắt tay xong — đang chạy phiên`);
      const out = await runSessionOn(sock, opts, !inv.serverSocket);
      // Say the OUTCOME, do not just return. "Running session" followed by silence is an unfinished sentence: the reader
      // thinks it is done, while the session may have just died or carried 0 blocks.
      say(
        out.error
          ? `[channel] relay ${ep.host}:${ep.port}: phiên hỏng — ${String(out.error).slice(0, 120)}`
          : `[channel] relay ${ep.host}:${ep.port}: xong — đã nhận ${out.receivedBlocks} khối · đã gửi ${out.sentBlocks} khối`,
      );
      return out;
    } catch (e) {
      // 🔴 Almost always ONE case: the other end got the invite but did NOT open a session from its side, so
      // our TLS handshake waits until timeout. Say it plainly, do not leave the two machines guessing — this very
      // silence made both sides wrongly look at the network all through 23/09.
      say(
        `[channel] relay ${ep.host}:${ep.port}: mở ống được nhưng không bắt tay được — nhiều khả năng máy kia không mở phiên từ phía nó (${e instanceof Error ? e.message.slice(0, 60) : "không rõ"})`,
      );
      try {
        raw.destroy();
      } catch {
        /* closing it is nice to have */
      }
    }
  }
  say(`[channel] relay: đã thử hết ${o.relayUrls.length} địa chỉ, không đường nào đi được`);
  return null;
}

/** Close the channel server if it is running. Safe to call when nothing is running. */
export function stopChannelServer(): void {
  // CLOSING closes EVERYTHING of the channel, including a waiting slot holding a hole. Without this line a turn-on-then-
  // off leaves a hole-punch loop running 10 minutes: in the daemon that keeps a NAT hole for a channel that is off, and
  // in a TEST PROCESS its timer keeps the event loop alive ⇒ **the gate hangs 10 minutes**.
  // Caught exactly like that when the full sweep stood still at the `p2p-channel` group.
  cancelPunchWait();
  if (running?.presence) clearInterval(running.presence);
  if (running?.phone) clearInterval(running.phone);
  // LEAVE the relay: a waiting slot surviving after the channel is off invites the other machine to open a session to a channel that is
  // off — and in a test process that persistent connection keeps the event loop alive forever.
  try {
    running?.relay?.stop();
  } catch {
    /* closing it is nice to have */
  }
  relayAt = null;
  relayJoining = false;
  // Remove the entry from the shared table: leaving it invites the other machine to fire at a port just closed (`§11`).
  try {
    withdrawPresence(getDriveDir(), channelIdentity().deviceId);
  } catch {
    /* removing it is nice to have; otherwise the entry expires by itself */
  }
  // Forget the global registration. Their protocol has NO remove command — the entry expires on the server by itself —
  // so the only thing we can fix is **the surface**: leaving `globalAnn` makes the screen boast "announced
  // on the discovery cluster" for a channel that is off. And the old `nextAt` mark (possibly an hour away still) would make the next
  // start-up NOT announce — new channel, new port, while the discovery cluster still keeps the old number.
  globalAnn = null;
  if (!running) return;
  try {
    running.discovery?.stop();
  } catch {
    /* discovery loop already off */
  }
  try {
    running.server.close();
  } catch {
    /* closing it is nice to have */
  }
  running = null;
}

/** Machines on the same network seen through tier 1 — empty when the channel is off or nobody has advertised. */
export function seenPeers(): PeerSighting[] {
  try {
    return running?.discovery?.seen() ?? [];
  } catch {
    return [];
  }
}

/** Port being listened on, `null` if not listening — so the surface states the REAL state. */
export function channelServingPort(): number | null {
  return running?.port ?? null;
}

/**
 * Split the "address of the machine to connect to" that a PERSON pastes — accepts exactly what the surface prints.
 *
 * The surface prints a machine's address as ONE string `203.0.113.7:21038`, so making people cut it in two and type it into
 * two boxes invents an extra step (user 2026-09-19: *"why make people type it in"*). The port belongs to
 * EACH machine so it must still be enterable — but it comes inside that same string, and when absent it falls back to
 * the product's default port.
 *
 * Accepts: `host` · `host:port` · `[::1]:port` (IPv6 in brackets) · with/without a pasted `tcp://`.
 * Returns `null` when there is no host, or the port is outside 1–65535 — a person who pastes wrong must be TOLD, not
 * quietly connected to another port.
 */
export function parsePeerAddress(raw: string, fallbackPort = 21038): { host: string; port: number } | null {
  const s0 = (raw ?? "").trim().replace(/^[a-z]+:\/\//i, "");
  // 🔴 IPv4 mapped into IPv6 WITH a port (`::ffff:203.0.113.29:21038`) — the only case where the rule *"several
  // `:` without brackets ⇒ bare IPv6, do not cut"* answers WRONG. Bend it back to IPv4 before entering that rule.
  //
  // The root is patched in `normalizeSourceHost` (LAN discovery no longer produces this form). Still blocked here because
  // OLDER machines still push that form to the shared table, and addresses remembered in old config still have that form —
  // patching one end leaves the bug intact on the path next to it.
  const s = stripMappedV4(s0);
  if (!s) return null;
  let host = s;
  let port = fallbackPort;
  const v6 = /^\[([^\]]+)\](?::(\d+))?$/.exec(s);
  if (v6) {
    host = v6[1];
    if (v6[2]) port = Number(v6[2]);
  } else {
    const i = s.lastIndexOf(":");
    // Several `:` and no brackets ⇒ bare IPv6, the last segment must NOT be cut off as the port.
    if (i > 0 && s.indexOf(":") === i) {
      host = s.slice(0, i);
      const tail = s.slice(i + 1);
      if (!/^\d+$/.test(tail)) return null;
      port = Number(tail);
    }
  }
  host = host.trim();
  // An orphan `:` at the start/end = the person pasted one half short (`:21038`) — report it, do not accept blindly.
  if (!host || /^:|:$/.test(host)) return null;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { host, port };
}

