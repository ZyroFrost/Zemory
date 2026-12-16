/**
 * RELAY — tier 4 of `plan/24 §1c`, going through **Syncthing's PUBLIC relay cluster**.
 *
 * 🔴 **Why this tier must exist, and why no code can replace it.** Hole punching only works when at least
 * one end can be dialed. `§6d` measured: **both** ends sealed behind NAT ⇒ neither side can open a port. That case
 * is not rare — one machine at the office, one at home is exactly it. Then **a third machine is mandatory**
 * that both can dial OUT to. That is a physical fact, not a shortcoming of the previous build.
 *
 * ⛔ **But the third machine is NOT the user's machine.** This is where the 21/09 build went wrong: it built
 * `zemory relay serve` — a SELF-HOSTED relay — and then had to remove it for failing `§1a-0` (making the user run a machine with a public
 * IP). Syncthing's public relay cluster solves exactly that case: **~100 relays, free, no
 * account**. We are a CLIENT of the cluster, not a server owner.
 *
 * ── MEASURED FOR REAL 2026-09-23, before writing a single line (constitution article 12) ──────────────────────────────
 * · `GET relays.syncthing.net/endpoint` → **200**, **100 relay** ·
 * · `JoinRelayRequest` with zemory's certificate → **3/3 relays answer `code=0 "success"`** ·
 * · one LISTENING end + one DIALING end through a real relay ⇒ **both receive a `SessionInvitation`** ·
 * · `JoinSessionRequest` → **`code=0 "success"`** ⇒ from there on it is a raw byte pipe for our TLS.
 *
 * ── WHY IT DOES NOT TOUCH CONSTITUTION ARTICLE 7 ───────────────────────────────────────────────────────────────
 * The two ends do a **TLS handshake INSIDE** the session (`secure()` on this very socket), and blocks are already `.enc`.
 * The relay sees **metadata**: two IDs talking to each other, how many bytes. Not a single content byte.
 * Far lighter than Drive — which holds the WHOLE store.
 *
 * ── THE PROTOCOL'S GIFT: THE RELAY ASSIGNS THE ROLES ───────────────────────────────────────────────
 * `SessionInvitation.serverSocket` says outright which end is the TLS server. The hole-punch layer does NOT have this —
 * there the role is decided by whichever handshake wins first, i.e. **a coin toss**, and that is exactly the family of bugs
 * *"hook set on the wrong role"* that burned many days (`06_CHANGES [2026-09-22]`). Here there is no room left for it.
 *
 * **Absolutely fail-open** (constitution article 9): cluster silent, network blocked, relay full — this lane returns empty and every old
 * path (LAN discovery · shared table · discovery cluster · hole punching) runs unchanged. It is the LAST path, tried after all others.
 */
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import { deviceIdBytes, type ChannelIdentity } from "./identity.js";

/** Home of the public relay cluster list. */
export const RELAY_POOL_URL = "https://relays.syncthing.net/endpoint";

/**
 * Frame identifier of the relay v1 protocol.
 *
 * Every message opens with these 4 bytes. Receiving something else means **we are talking to something that is not a
 * relay** — close at once rather than trying to read on: reading on from a strange stream builds a new failure of its own.
 */
export const RELAY_MAGIC = 0x9e79bc40;

/** The message types of relay v1 — exactly the names in their protocol, do not rename them. */
export const RELAY_MSG = {
  ping: 0,
  pong: 1,
  joinRelay: 2,
  joinSession: 3,
  response: 4,
  connect: 5,
  invite: 6,
  relayFull: 7,
} as const;

/** Ceiling for reading one message. A strange relay returning a huge length has no right to eat all the RAM. */
const MAX_FRAME = 64 * 1024;

export interface RelayEndpoint {
  host: string;
  port: number;
  /** The cluster's verbatim `relay://…` — this is what goes into the global discovery registration. */
  url: string;
}

/**
 * `relay://1.2.3.4:22067/?id=…` → `{host, port}`.
 *
 * Returns `null` for what is unusable instead of guessing: a wrong relay address makes the whole lane hang until
 * the ceiling runs out, while the other paths finished long ago.
 */
export function parseRelayUrl(raw: string): RelayEndpoint | null {
  const s = raw.trim();
  if (!s.startsWith("relay://")) return null;
  try {
    const u = new URL("http://" + s.slice("relay://".length));
    const port = Number(u.port || 22067);
    if (!u.hostname || !Number.isInteger(port) || port <= 0 || port > 65535) return null;
    return { host: u.hostname, port, url: s };
  } catch {
    return null;
  }
}

/** Frame of one relay message: `<magic u32><type i32><length i32><body>`. */
export function frameMessage(type: number, body: Buffer = Buffer.alloc(0)): Buffer {
  const head = Buffer.alloc(12);
  head.writeUInt32BE(RELAY_MAGIC, 0);
  head.writeInt32BE(type, 4);
  head.writeInt32BE(body.length, 8);
  return Buffer.concat([head, body]);
}

/**
 * Their byte-string field: `<length u32><data><padding to a multiple of 4>`.
 *
 * The PADDING is the easiest part to forget and it fails SILENTLY: without padding the next field reads a few bytes off, the relay
 * only sees a meaningless message and quietly ignores it — no error to trace.
 */
export function bytesField(b: Buffer): Buffer {
  const pad = (4 - (b.length % 4)) % 4;
  const head = Buffer.alloc(4);
  head.writeUInt32BE(b.length, 0);
  return Buffer.concat([head, b, Buffer.alloc(pad)]);
}

export interface RelayFrame {
  type: number;
  body: Buffer;
}

/**
 * Peel COMPLETE messages off the buffer, return the remainder to the caller.
 *
 * A PURE function, split out to have a gate: one message can arrive in several TCP pieces, and TWO messages can
 * arrive in the SAME packet. A hand-written read loop usually handles only the one-message-one-packet case correctly and breaks on
 * the other — and the other only happens when the network is busy, i.e. when it is hardest to trace.
 */
export function readFrames(buf: Buffer): { frames: RelayFrame[]; rest: Buffer; bad: boolean } {
  const frames: RelayFrame[] = [];
  let b = buf;
  for (;;) {
    if (b.length < 12) return { frames, rest: b, bad: false };
    if (b.readUInt32BE(0) !== RELAY_MAGIC) return { frames, rest: b, bad: true };
    const type = b.readInt32BE(4);
    const len = b.readInt32BE(8);
    if (len < 0 || len > MAX_FRAME) return { frames, rest: b, bad: true };
    if (b.length < 12 + len) return { frames, rest: b, bad: false };
    frames.push({ type, body: b.subarray(12, 12 + len) });
    b = b.subarray(12 + len);
  }
}

export interface SessionInvitation {
  /** ID (32 raw bytes) of the machine on the other side. */
  from: Buffer;
  /** Session key — the only thing that opens the byte pipe at the relay. */
  key: Buffer;
  /** Session address. EMPTY means *use the relay's own IP* — see the note below. */
  host: string | null;
  port: number;
  /** The relay assigns roles: `true` ⇒ this end is the TLS **server**. */
  serverSocket: boolean;
}

/**
 * Decode `SessionInvitation`: `from` · `key` · `address` (byte string) · `port` (u32) · `serverSocket` (u32).
 *
 * ⚠ **An EMPTY `address` is the NORMAL case, not an error** — measured 23/09: both invitations returned 0 bytes, and
 * it means *"connect back to this relay itself"*. Treating empty as broken kills the lane in exactly the most common
 * case; so this function returns `host: null` and the caller fills in the relay's host.
 */
export function parseInvitation(body: Buffer): SessionInvitation | null {
  try {
    let off = 0;
    const take = (): Buffer => {
      const n = body.readUInt32BE(off);
      off += 4;
      if (n > MAX_FRAME || off + n > body.length) throw new Error("trường vượt khung");
      const v = body.subarray(off, off + n);
      off += n + ((4 - (n % 4)) % 4);
      return v;
    };
    const from = take();
    const key = take();
    const addr = take();
    if (off + 8 > body.length) return null;
    const port = body.readUInt32BE(off);
    const serverSocket = body.readUInt32BE(off + 4) !== 0;
    if (!from.length || !key.length) return null;
    if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
    // A 4-byte address = IPv4. Other lengths (including 0) ⇒ let the caller use the relay's host.
    const host = addr.length === 4 ? Array.from(addr).join(".") : null;
    return { from, key, host, port, serverSocket };
  } catch {
    return null;
  }
}

/** Open a TLS connection to the relay, carrying the machine's certificate — the certificate IS the identity. */
function connectRelay(e: RelayEndpoint, identity: ChannelIdentity, timeoutMs: number): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const sock = tls.connect(
      {
        host: e.host,
        port: e.port,
        key: identity.keyPem,
        cert: identity.certPem,
        // No CA is asked to judge the relay: what we send up is an address + a session invite, no secret at all.
        // What really guards the door is OUR OWN TLS layer running INSIDE the session, plus the shared key.
        rejectUnauthorized: false,
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(sock);
      },
    );
    const fail = (e2: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        sock.destroy();
      } catch {
        /* closing it is nice to have */
      }
      reject(e2);
    };
    const timer = setTimeout(() => fail(new Error("ETIMEDOUT")), timeoutMs);
    sock.on("error", fail);
  });
}

export interface PoolOptions {
  timeoutMs?: number;
  poolUrl?: string;
}

/**
 * Fetch the public relay cluster list.
 *
 * Returns empty when it cannot be fetched — and that is NOT an error to report: this lane is the last path, silently
 * giving way to the other paths exactly as constitution article 9 says.
 */
export async function fetchRelayPool(o: PoolOptions = {}): Promise<RelayEndpoint[]> {
  const url = o.poolUrl ?? RELAY_POOL_URL;
  const raw = await new Promise<string>((resolve) => {
    let done = false;
    const fin = (s: string): void => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve(s);
      }
    };
    const timer = setTimeout(() => fin(""), o.timeoutMs ?? 8000);
    try {
      const req = https.get(url, { timeout: o.timeoutMs ?? 8000 }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return fin("");
        }
        let b = "";
        res.setEncoding("utf8");
        res.on("data", (c: string) => {
          if (b.length < 1024 * 1024) b += c;
        });
        res.on("end", () => fin(b));
      });
      req.on("error", () => fin(""));
      req.on("timeout", () => {
        req.destroy();
        fin("");
      });
    } catch {
      fin("");
    }
  });
  if (!raw) return [];
  try {
    const j = JSON.parse(raw) as { relays?: { url?: unknown }[] };
    const list = Array.isArray(j.relays) ? j.relays : [];
    return list.map((r) => parseRelayUrl(String(r?.url ?? ""))).filter((x): x is RelayEndpoint => Boolean(x));
  } catch {
    return [];
  }
}

export interface RelayJoin {
  endpoint: RelayEndpoint;
  stop(): void;
}

/**
 * JOIN the cluster in the LISTENING role: keep a persistent connection, wait for a `SessionInvitation`.
 *
 * 🔴 **`ping` must be answered with `pong`, and that is the condition for the lane to LIVE.** The relay kicks out any
 * client that stays silent — so drop the pong branch and the lane runs a few minutes and then dies silently, the hardest kind of failure to trace
 * (no error, no log, just one day nobody can dial in any more).
 */
export function joinRelay(o: {
  endpoint: RelayEndpoint;
  identity: ChannelIdentity;
  onInvite: (inv: SessionInvitation, endpoint: RelayEndpoint) => void;
  onClose?: (why: string) => void;
  timeoutMs?: number;
}): Promise<RelayJoin> {
  return new Promise((resolve, reject) => {
    let stopped = false;
    let joined = false;
    connectRelay(o.endpoint, o.identity, o.timeoutMs ?? 10_000).then(
      (sock) => {
        let buf: Buffer = Buffer.alloc(0);
        const shut = (why: string): void => {
          if (stopped) return;
          stopped = true;
          try {
            sock.destroy();
          } catch {
            /* closing it is nice to have */
          }
          o.onClose?.(why);
          if (!joined) reject(new Error(why));
        };
        sock.on("data", (d: Buffer) => {
          buf = Buffer.concat([buf, d]);
          const r = readFrames(buf);
          buf = r.rest;
          if (r.bad) return shut("khung lạ — không phải relay");
          for (const f of r.frames) {
            if (f.type === RELAY_MSG.ping) {
              sock.write(frameMessage(RELAY_MSG.pong));
            } else if (f.type === RELAY_MSG.response) {
              const code = f.body.length >= 4 ? f.body.readInt32BE(0) : -1;
              if (code !== 0) return shut(`relay từ chối: mã ${code}`);
              joined = true;
              resolve({
                endpoint: o.endpoint,
                stop: () => shut("đã dừng"),
              });
            } else if (f.type === RELAY_MSG.relayFull) {
              return shut("relay đầy");
            } else if (f.type === RELAY_MSG.invite) {
              const inv = parseInvitation(f.body);
              if (inv) o.onInvite(inv, o.endpoint);
            }
          }
        });
        sock.on("error", (e: Error) => shut(e.message.slice(0, 90)));
        sock.on("close", () => shut("relay đóng kết nối"));
        sock.write(frameMessage(RELAY_MSG.joinRelay));
      },
      (e: Error) => reject(e),
    );
  });
}

/**
 * REQUEST A SESSION to a machine through the relay: send `ConnectRequest`, wait for `SessionInvitation`.
 *
 * `null` = the relay does not know that machine (it has not joined THIS relay), or the network is silent. The caller tries another
 * relay or gives up — nothing to report as an error, since this is still the last path.
 */
export async function connectViaRelay(o: {
  endpoint: RelayEndpoint;
  identity: ChannelIdentity;
  peerDeviceId: string;
  timeoutMs?: number;
}): Promise<SessionInvitation | null> {
  const id = deviceIdBytes(o.peerDeviceId);
  if (!id) return null; // malformed ID ⇒ do not touch the network
  const timeoutMs = o.timeoutMs ?? 10_000;
  let sock: tls.TLSSocket;
  try {
    sock = await connectRelay(o.endpoint, o.identity, timeoutMs);
  } catch {
    return null;
  }
  return new Promise((resolve) => {
    let done = false;
    const fin = (v: SessionInvitation | null): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        sock.destroy();
      } catch {
        /* closing it is nice to have */
      }
      resolve(v);
    };
    const timer = setTimeout(() => fin(null), timeoutMs);
    let buf: Buffer = Buffer.alloc(0);
    sock.on("data", (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      const r = readFrames(buf);
      buf = r.rest;
      if (r.bad) return fin(null);
      for (const f of r.frames) {
        if (f.type === RELAY_MSG.invite) return fin(parseInvitation(f.body));
        if (f.type === RELAY_MSG.response) {
          const code = f.body.length >= 4 ? f.body.readInt32BE(0) : -1;
          if (code !== 0) return fin(null); // the other machine is not on this relay
        }
        if (f.type === RELAY_MSG.ping) sock.write(frameMessage(RELAY_MSG.pong));
      }
    });
    sock.on("error", () => fin(null));
    sock.on("close", () => fin(null));
    sock.write(frameMessage(RELAY_MSG.connect, bytesField(id)));
  });
}

/**
 * OPEN THE BYTE PIPE of a session: connect to the session address then `JoinSessionRequest` with the session key.
 *
 * Returns a RAW socket — from here on the relay is just a pipe, and the calling layer wraps our TLS on top
 * (`secure()`), exactly like the hole-punch path. The relay does not have that layer's key.
 *
 * This socket is BARE TCP, NOT TLS: the invitation only gives us a meeting place, not a secure
 * channel. Wrapping in TLS is the caller's job, and skipping that step carries bare blocks through a stranger's machine.
 */
export function openRelaySession(
  endpoint: RelayEndpoint,
  inv: SessionInvitation,
  timeoutMs = 10_000,
): Promise<net.Socket | null> {
  return new Promise((resolve) => {
    let done = false;
    const host = inv.host ?? endpoint.host; // empty ⇒ this relay itself (measured 23/09)
    const sock = net.connect({ host, port: inv.port });
    const fin = (v: net.Socket | null): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (!v) {
        try {
          sock.destroy();
        } catch {
          /* closing it is nice to have */
        }
      }
      resolve(v);
    };
    const timer = setTimeout(() => fin(null), timeoutMs);
    let buf: Buffer = Buffer.alloc(0);
    /**
     * 🔴 Read with `readable` + `read()`, **NOT** with `data` — and this is a constraint, not a
     * preference. Attaching `data` pushes the socket into FLOWING mode, and in that mode `unshift` returns the bytes
     * and then they **are lost**: measured 23/09 — `readableLength` reported a full 12 bytes, but the layer attached later received
     * **0**. Trying `pause()` before `unshift` does not save it either: an explicit `pause()` makes
     * attaching `data` afterwards NOT reopen the stream.
     *
     * In read mode the socket has never flowed, so the bytes sit still in the buffer until the TLS layer takes them.
     * This is exactly the pattern Node uses for every protocol upgrade case.
     */
    const onReadable = (): void => {
      for (;;) {
        const d = sock.read() as Buffer | null;
        if (d === null) return;
        buf = Buffer.concat([buf, d]);
        const r = readFrames(buf);
        buf = r.rest;
        // 🔴 HANDLE MESSAGES FIRST, judge "strange frame" AFTER — this order is also a constraint. Right after `Response`
        // come the bytes of **TLS**, which never carry the relay magic ⇒ `readFrames` always returns
        // `bad: true` along with those very bytes. The first version checked `bad` first so it closed the session right as
        // the session opened — the lane died in exactly the SUCCESS case. The gate caught it, the network would not have.
        for (const f of r.frames) {
          if (f.type === RELAY_MSG.response) {
            const code = f.body.length >= 4 ? f.body.readInt32BE(0) : -1;
            if (code !== 0) return fin(null);
            // Remove the reader BEFORE returning the socket: leaving it makes this layer eat the first bytes of the TLS hand-
            // shake — a silent failure, TLS only sees a stream missing its head and reports a meaningless error.
            sock.off("readable", onReadable);
            if (buf.length) sock.unshift(buf); // the bytes after `Response` belong to TLS, returned intact
            return fin(sock);
          }
        }
        // No `Response` seen yet and the stream is already strange ⇒ this is NOT a relay. Close.
        if (r.bad) return fin(null);
      }
    };
    sock.on("readable", onReadable);
    sock.on("error", () => fin(null));
    sock.on("close", () => fin(null));
    sock.on("connect", () => sock.write(frameMessage(RELAY_MSG.joinSession, bytesField(inv.key))));
  });
}
