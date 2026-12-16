/**
 * GLOBAL DISCOVERY — layer 3 of `plan/24 §1c`, exactly Syncthing's **global discovery v3** protocol.
 *
 * 🔴 **This is the piece labelled "✅ TAKE — CORE" since 2026-09-13 that by 22/09 was still `0 lines`** (the measurement table
 * `§6d` records exactly that number). Nine days labelled as taken yet no one wrote it, while sessions went off
 * building a relay (then removed it), address-carrying codes (then removed them), hole punching — all home-grown ideas. What blocked it was a line
 * **written by an agent itself** in `§1c-a` (*"DO NOT use Syncthing's public cluster"*), not something the user settled.
 * The user had asked to use Syncthing's own method **dozens of times**. That line is now reversed.
 *
 * ── MECHANISM (their protocol, verbatim) ───────────────────────────────────────────────────
 * · **Announce:** `POST <server>/v2/` body `{"addresses":["tcp://0.0.0.0:<port>"]}`, **authenticated by
 *   the client certificate ITSELF** (mTLS) — the server derives the device ID from the cert, so **no account,
 *   no registration, no password**. Declaring `0.0.0.0` ⇒ **the server takes the packet's SOURCE IP**, so one
 *   call both announces the address and tells us our own public address.
 * · **Lookup:** `GET <server>/v2/?device=<ID>` → `200 {"addresses":[…]}` · `404` no one has announced.
 * · `Reannounce-After` (seconds) gives the next beat; `429` means too often.
 *
 * ── WHY IT WORKS WITH OUR ID ────────────────────────────────────────────────────────
 * zemory's identity **already is their scheme** (`§1b ①` took it "almost verbatim"):
 * `device ID = base32(SHA-256 of the DER)`. The server only hashes the cert we present and stores it — it does not need
 * to know which app we are. The only difference is **the grouping for display**: we group 7+1, Syncthing groups
 * 13+1 into 4 clusters of 14 characters. So on the wire it must be converted to their canonical form, while at home we
 * keep our own form — `toSyncthingId` is the only place that knows about that.
 *
 * **Satisfies `§1a-0`:** a public server cluster, free, **no account** — the user does not have to register
 * anything, does not have to run any machine. That is exactly the test the self-hosted relay failed.
 *
 * **Constitution article 7:** the server holds `ID → address`, **0 bytes of content** — the same argument settled in `§1c-a`, and far lighter
 * than Drive (which holds the whole store as `.enc`).
 *
 * **Absolutely fail-open** (constitution article 9): server silent, network blocked, returns junk — this lane returns empty and every old path
 * (LAN discovery · shared folder table · address in a code) runs exactly as before. It ADDS one path.
 */
import https from "node:https";
import { luhn32, normalizeDeviceId, type ChannelIdentity } from "./identity.js";

/**
 * Syncthing's public server cluster.
 *
 * Several hosts so one dead server does not drag down the whole lane; the order is the try order. Server fingerprint pinning is NOT
 * done here: we do not authenticate the server by CA (`rejectUnauthorized: false`) because what we send up is
 * **our own public address** — there is no secret to lose by talking to the wrong machine, and
 * an address received must always pass the TLS handshake + shared key before it can be used.
 */
export const PUBLIC_DISCOVERY = [
  "https://discovery.syncthing.net/v2/",
  "https://discovery-v4.syncthing.net/v2/",
  "https://discovery-v6.syncthing.net/v2/",
] as const;

/** Default re-announce beat when the server does not say `Reannounce-After`. */
export const DEFAULT_REANNOUNCE_S = 1800;

/** State of the latest announce — enough to decide whether to announce again, no more. */
export interface AnnounceMark {
  ok: boolean;
  /** Time of the next announce, per the server's `Reannounce-After`. */
  nextAt: number;
  /** External address at announce time. `null`/missing = not measured ⇒ we lose the change detection, no harm. */
  host?: string | null;
}

/**
 * Is it time to announce again?
 *
 * 🔴 **Address changed ⇒ announce AT ONCE, do not wait out the beat** — this is where this lane lives or
 * dies, so it is split into a PURE function so a gate can inspect it. The server's beat is ~63 minutes (measured 22/09:
 * `Reannounce-After: 3774`), while this machine's external address changed **FOUR times in under two days**.
 * Just following the beat leaves stretches of an hour where the discovery cluster returns an address that has changed owner — repeating
 * exactly the illness of the address-carrying code this lane was born to cure.
 *
 * Only counts as "changed" when the previous run SUCCEEDED and both addresses are known: a previous run that failed
 * already has a short `nextAt` (1 minute), and `null` means *not measured*, not *changed* — treating it
 * as changed would hammer the public cluster every 60-second beat and earn a `429`.
 */
export function shouldAnnounceNow(mark: AnnounceMark | null, host: string | null, now: number): boolean {
  if (!mark) return true; // never announced
  if (mark.ok && host && mark.host && host !== mark.host) return true; // address changed
  return now >= mark.nextAt;
}

/**
 * Convert our device ID to Syncthing's CANONICAL form.
 *
 * Two SEPARATE steps, do not merge them — this is exactly where I got it wrong the first time:
 * 1. *luhnify*: cut the 52 raw characters into 4 chunks of 13, append a check digit to each → **joined TOGETHER**
 *    into 56 characters. The check digit is computed per 13-chunk, NOT per 7-chunk.
 * 2. *chunkify*: insert a dash after **every 7** characters of that 56-character string → 8 groups of 7.
 *
 * Group-of-13 and group-of-7 are two different operations stacked; merging them into "4 groups of 14" gives exactly 56 characters
 * of payload so **the lookup still hits** (the server strips the dashes before comparing) — what breaks is the string shown on the surface:
 * paste it into a real Syncthing and it fails. Measured 22/09: the 4-groups-of-14 version announced `204`, lookup `200`,
 * still returned the right address — so the gate must inspect **the string's shape**, because the network does not tell us.
 *
 * We group 7+1 (a check digit every 7) for easy copying; they group 13+1 then cut into 7. The same hash,
 * a different presentation — the only place allowed to know this is this function, do not scatter it elsewhere.
 */
export function toSyncthingId(deviceId: string): string | null {
  const raw = normalizeDeviceId(deviceId);
  if (raw.length !== 52) return null; // not an ID of this scheme ⇒ do not guess
  const luhnified = (raw.match(/.{13}/g) ?? []).map((g) => g + luhn32(g)).join("");
  if (luhnified.length !== 56) return null;
  return (luhnified.match(/.{7}/g) ?? []).join("-");
}

interface HttpOut {
  status: number;
  body: string;
  headers: Record<string, string | string[] | undefined>;
}

/** One HTTPS call carrying the client certificate. Never throws — every error becomes `status: 0`. */
function call(
  url: string,
  o: { method: "GET" | "POST"; identity?: ChannelIdentity; body?: string; timeoutMs: number },
): Promise<HttpOut> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (r: HttpOut): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => done({ status: 0, body: "", headers: {} }), o.timeoutMs);
    try {
      const u = new URL(url);
      const req = https.request(
        {
          host: u.hostname,
          port: u.port || 443,
          path: u.pathname + u.search,
          method: o.method,
          // The client certificate IS the identity — this is what replaces an account/password.
          key: o.identity?.keyPem,
          cert: o.identity?.certPem,
          // No CA judges the server: see the comment at `PUBLIC_DISCOVERY`.
          rejectUnauthorized: false,
          headers: o.body ? { "content-type": "application/json", "content-length": Buffer.byteLength(o.body) } : {},
        },
        (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (c: string) => {
            // Read cap: a strange server returning endlessly has no right to eat all the RAM.
            if (body.length < 64 * 1024) body += c;
          });
          res.on("end", () => done({ status: res.statusCode ?? 0, body, headers: res.headers }));
        },
      );
      req.on("error", () => done({ status: 0, body: "", headers: {} }));
      if (o.body) req.write(o.body);
      req.end();
    } catch {
      done({ status: 0, body: "", headers: {} });
    }
  });
}

export interface AnnounceResult {
  /** Did any server accept. `false` = this lane is silent, NOT an error. */
  ok: boolean;
  /** Seconds until the next announce, per the server's `Reannounce-After`. */
  reannounceAfterS: number;
  /** Which servers accepted — so the surface can say what it is relying on. */
  server?: string;
  /** Status code of each server, for diagnosis. `0` = could not connect. */
  tried: { server: string; status: number }[];
}

/**
 * Announce this machine's address to the global discovery cluster.
 *
 * Declaring `tcp://0.0.0.0:<port>` IS ON PURPOSE: the server replaces `0.0.0.0` with the **source IP** of this very packet,
 * so we do not need to know our public address in advance — one call does both jobs. This is
 * where their protocol is far neater than the home-grown path (measure STUN separately and only then announce).
 */
export async function announceGlobal(o: {
  identity: ChannelIdentity;
  port: number;
  /**
   * The RELAY address waiting (`relay://…`), if this machine has joined a relay.
   *
   * 🔴 This is the piece that makes layer 4 WORK, not extra information: the other machine must know WHICH relay
   * we are waiting at to request a session at the right place. Without announcing it the relay layer, even fully built, is useless —
   * two machines in the same pool with neither side knowing how to find the other.
   */
  relays?: readonly string[];
  servers?: readonly string[];
  timeoutMs?: number;
}): Promise<AnnounceResult> {
  const servers = o.servers ?? PUBLIC_DISCOVERY;
  const body = JSON.stringify({
    addresses: [`tcp://0.0.0.0:${o.port}`, ...(o.relays ?? []).filter((r) => r.startsWith("relay://"))],
  });
  const tried: { server: string; status: number }[] = [];
  for (const server of servers) {
    const r = await call(server, { method: "POST", identity: o.identity, body, timeoutMs: o.timeoutMs ?? 8000 });
    tried.push({ server, status: r.status });
    // 204 is the protocol's correct answer; also accept other 2xx for other server versions.
    if (r.status >= 200 && r.status < 300) {
      const raw = r.headers["reannounce-after"];
      const secs = Number(Array.isArray(raw) ? raw[0] : raw);
      return {
        ok: true,
        reannounceAfterS: Number.isFinite(secs) && secs > 0 ? secs : DEFAULT_REANNOUNCE_S,
        server,
        tried,
      };
    }
  }
  return { ok: false, reannounceAfterS: DEFAULT_REANNOUNCE_S, tried };
}

/**
 * Look up the CURRENT address of a machine by device ID.
 *
 * Returns a list of `host:port` stripped from their `tcp://…` form. Empty = no one announced, or the server is silent
 * — those two cases **cannot be told apart at this layer** and need not be: the caller just tries another path.
 */
export interface GlobalAddresses {
  /** DIRECT call addresses (`host:port`), private ranges dropped. */
  direct: string[];
  /** RELAY addresses verbatim (`relay://…`) — the other machine is waiting there. */
  relays: string[];
}

/**
 * Look up and CLASSIFY a machine's addresses.
 *
 * 🔴 Why return both in ONE call: the discovery cluster returns one list for both kinds, so splitting
 * into two functions means two network round trips for the same answer — and worse, two places for the classification rule
 * to drift apart. The caller chooses which to try first.
 */
export async function lookupGlobalAddresses(
  deviceId: string,
  o: { identity?: ChannelIdentity; servers?: readonly string[]; timeoutMs?: number } = {},
): Promise<GlobalAddresses> {
  const raw = await lookupGlobalRaw(deviceId, o);
  return {
    direct: [...new Set(raw.map((a) => parseWireAddress(a)).filter((a): a is string => Boolean(a)))],
    // Only keep the `relay://` form — the real filtering lives in the relay layer's `parseRelayUrl`, do not guess here.
    relays: [...new Set(raw.filter((a) => a.trim().startsWith("relay://")))],
  };
}

/** Like `lookupGlobalAddresses` but only takes DIRECT call paths — kept for old callers. */
export async function lookupGlobal(
  deviceId: string,
  o: { identity?: ChannelIdentity; servers?: readonly string[]; timeoutMs?: number } = {},
): Promise<string[]> {
  return (await lookupGlobalAddresses(deviceId, o)).direct;
}

/** The RAW address list exactly as the discovery cluster returns it — not filtered, not classified. */
async function lookupGlobalRaw(
  deviceId: string,
  o: { identity?: ChannelIdentity; servers?: readonly string[]; timeoutMs?: number } = {},
): Promise<string[]> {
  const id = toSyncthingId(deviceId);
  if (!id) return [];
  const servers = o.servers ?? PUBLIC_DISCOVERY;
  const timeoutMs = o.timeoutMs ?? 5000;
  // 🔴 IN PARALLEL, not sequential — and this is a TIME constraint, not an optimisation for fun.
  // The caller is `/channel-sync`, which has a 25-second cap for the WHOLE run (including handshakes with every candidate).
  // Sequential 3 servers × each one's cap = a number no one can promise, and it eats the whole budget before
  // any machine gets called. For a lookup, whichever server answers first is equally usable — quite unlike
  // ANNOUNCING, where the order matters (`discovery.syncthing.net` is read-only, returns `403` on announce).
  const answers = await Promise.all(
    servers.map(async (server) => {
      const r = await call(`${server}?device=${encodeURIComponent(id)}`, {
        method: "GET",
        identity: o.identity,
        timeoutMs,
      });
      if (r.status !== 200) return [];
      try {
        const j = JSON.parse(r.body) as { addresses?: unknown };
        const list = Array.isArray(j.addresses) ? j.addresses : [];
        // Truly RAW — NO filtering here. The first version called `parseWireAddress` right here, and it silently
        // threw away every `relay://`: the relay layer would never see which relay the other machine is waiting at, and
        // no error would fire either. Classification is the job of `lookupGlobalAddresses`, in exactly one place.
        return list.map((a) => String(a).trim()).filter(Boolean);
      } catch {
        return []; // server returns junk ⇒ treat as silent, the other servers still count
      }
    }),
  );
  // Merge in server order then drop duplicates: two servers often return the SAME address, and one machine may
  // announce several addresses (several ways out) — keep them all, the caller tries them in turn.
  return [...new Set(answers.flat())];
}

/**
 * `tcp://1.2.3.4:22000` → `1.2.3.4:22000`. Returns `null` for anything unusable.
 *
 * Drops **private-range addresses**: the other machine may announce its LAN address too (the protocol allows it), and a
 * LAN address of a machine on another network is useless **and** misleads the reader — the same argument as the address
 * table in `presence.ts`. IPv6 dropped in this version: the connection layer runs on IPv4 (`family: 4`).
 */
export function parseWireAddress(wire: string): string | null {
  const m = /^(?:tcp|tcp4|quic)?:?\/*\[?([0-9.]+)\]?:(\d{1,5})$/.exec(wire.trim());
  if (!m) return null;
  const [, host, portText] = m;
  const port = Number(portText);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  const p = host.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  const [a, b] = p;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return null;
  if (a === 172 && b >= 16 && b <= 31) return null;
  if (a === 192 && b === 168) return null;
  if (a === 169 && b === 254) return null;
  if (a === 100 && b >= 64 && b <= 127) return null; // CGNAT — cannot be called into
  return `${host}:${port}`;
}
