/**
 * MEASURES THE NAT TYPE via public STUN — the MEASURE step of plan/24 §7 ⑩ (NAT hole punching).
 *
 * Why this layer exists: `§7 ⑩` forbids choosing a hole-punching path **on paper** — the real success
 * rate between two networks must be measured FIRST. And it cannot be measured without a tool that runs
 * on BOTH machines. This is that tool, and it is also exactly what the hole-punching layer will later
 * use to learn its own external address.
 *
 * **Passes the `§1a-0` test:** public STUN — no account, no sign-up, no
 * server of the user's. The server only answers *"I see you at this address"*, keeps **0 bytes
 * of data** ⇒ does not touch constitution article 7 (the same reasoning settled for global discovery in `§1c-a`).
 *
 * **0 new dependencies** (constitution article 2): `node:dgram` · `node:net` · `node:dns` ·
 * `node:crypto`. A STUN Binding Request is 20 bytes, no library needed.
 *
 * **Absolute fail-open** (constitution article 9): the network blocks STUN, DNS misses, the server stays silent — this layer
 * returns `unknown` and NEVER throws. It is a yardstick, not a gate.
 *
 * 🔴 **Constitution article 13 — a conclusion and a non-conclusion must not be mixed up.** A NAT classification is only valid
 * when **≥ 2 DIFFERENT server IPs** answer: with one server answering it is impossible to tell
 * *cone* from *symmetric*, and guessing the comfortable way is exactly the error constitution article 12 forbids. That case returns
 * `unknown`, not `endpoint-independent`.
 *
 * 🔴 **A trap paid for at the first measurement 2026-09-21 — why this code DEDUPES BY IP and SPACES THE BEATS:**
 * `stun.l.google.com` and `stun1.l.google.com` resolve to **THE SAME address**
 * (`74.125.250.129`), so the first run hit it twice and then the five probes after that **all timed out**.
 * Reading that as *"the network blocks"* is completely wrong: asking that same IP again with a new socket after
 * 5 seconds, it answered in **107 ms** — that is the **server's rate limit**, not
 * the network's. Five probes all failing in one direction ⇒ suspect the YARDSTICK (`Rule_Gate_11_VerifyClaims`).
 */
import dgram from "node:dgram";
import net from "node:net";
import dns from "node:dns/promises";
import { randomBytes } from "node:crypto";

/** RFC 5389's magic cookie — it is what tells the new STUN apart from the old RFC 3489. */
const MAGIC_COOKIE = 0x2112a442;
const TYPE_BINDING_REQUEST = 0x0001;
const TYPE_BINDING_SUCCESS = 0x0101;
const ATTR_MAPPED_ADDRESS = 0x0001;
const ATTR_XOR_MAPPED_ADDRESS = 0x0020;
const FAMILY_IPV4 = 0x01;

/**
 * Default public STUN servers. Deliberately many different providers: NAT classification needs
 * **≥ 2 different IPs** answering, so a single provider is not enough however many names it has.
 *
 * Measured 2026-09-21 on this machine's network: UDP **5/6 answered**; TCP only **2/7**
 * (`stun.nextcloud.com:443` · `stun.antisip.com:3478`) — most servers simply do
 * NOT serve STUN over TCP, that is not a sign of the network blocking.
 */
export const PUBLIC_STUN_SERVERS = [
  "stun.cloudflare.com:3478",
  "stun.nextcloud.com:443",
  "stun.l.google.com:19302",
  "stun.antisip.com:3478",
  "stun.ekiga.net:3478",
  "stun.sipgate.net:3478",
] as const;

export interface StunServer {
  host: string;
  ip: string;
  port: number;
}

export interface MappedAddress {
  ip: string;
  port: number;
}

/** A Binding request with a transaction ID to match the answer against. */
export function buildBindingRequest(): { request: Buffer; txid: Buffer } {
  const request = Buffer.alloc(20);
  request.writeUInt16BE(TYPE_BINDING_REQUEST, 0);
  request.writeUInt16BE(0, 2); // no attributes
  request.writeUInt32BE(MAGIC_COOKIE, 4);
  const txid = randomBytes(12);
  txid.copy(request, 8);
  return { request, txid };
}

/**
 * Extracts the address the server sees. Prefers `XOR-MAPPED-ADDRESS`, falls back to `MAPPED-ADDRESS`
 * for old servers (measured: `stun.ekiga.net` only returns the NON-xor version).
 *
 * Returns `null` for anything unreadable — including when the transaction ID mismatches. Dropping that check
 * means accepting the answer to ANOTHER request, i.e. reading your own external port wrong.
 */
export function parseMappedAddress(msg: Buffer, txid: Buffer): MappedAddress | null {
  if (msg.length < 20) return null;
  if (msg.readUInt16BE(0) !== TYPE_BINDING_SUCCESS) return null;
  if (msg.readUInt32BE(4) !== MAGIC_COOKIE) return null;
  if (!msg.subarray(8, 20).equals(txid)) return null;

  const end = Math.min(msg.length, 20 + msg.readUInt16BE(2));
  let offset = 20;
  let plain: MappedAddress | null = null;
  while (offset + 4 <= end) {
    const type = msg.readUInt16BE(offset);
    const length = msg.readUInt16BE(offset + 2);
    const value = msg.subarray(offset + 4, offset + 4 + length);
    if (type === ATTR_XOR_MAPPED_ADDRESS && value.length >= 8 && value[1] === FAMILY_IPV4) {
      const port = value.readUInt16BE(2) ^ (MAGIC_COOKIE >>> 16);
      const octets: number[] = [];
      for (let i = 0; i < 4; i++) octets.push(value[4 + i] ^ msg[4 + i]);
      return { ip: octets.join("."), port };
    }
    if (type === ATTR_MAPPED_ADDRESS && value.length >= 8 && value[1] === FAMILY_IPV4) {
      plain = { ip: Array.from(value.subarray(4, 8)).join("."), port: value.readUInt16BE(2) };
    }
    offset += 4 + length + ((4 - (length % 4)) % 4); // attributes padded to a multiple of 4
  }
  return plain;
}

/**
 * Resolves ONE name to IPv4 — **`dns.lookup` FIRST, `dns.resolve4` as the fallback**.
 *
 * 🔴 Why this order, measured on the second machine 2026-09-21: `channel probe` there printed
 * *"no server answered (0 asked)"* — **0 asked**, i.e. it had not sent a single packet.
 * The root was the old version only calling `dns.resolve4`, and that function goes straight to the DNS server through c-ares and
 * **skips the operating system's name resolver**: it does not read `hosts`, does not use Windows's cache/DoH,
 * and asks the wrong DNS server when the machine has a virtual adapter (that machine has a
 * Hyper-V/WSL adapter). `dns.lookup` goes through `getaddrinfo` — the same path every other app uses, so it resolves.
 *
 * Keeps `resolve4` as the fallback because the reverse case exists: `getaddrinfo` broken/slow while
 * direct DNS still resolves. Two paths of different mechanisms ⇒ covers two different kinds of failure.
 */
async function resolveOne(host: string): Promise<string | null> {
  const viaOs = await dns
    .lookup(host, { family: 4 })
    .then((r) => r.address)
    .catch(() => null);
  if (viaOs) return viaOs;
  const ips = await dns.resolve4(host).catch(() => [] as string[]);
  return ips[0] ?? null;
}

/** Name resolution result — keeps the MISSES too so the surface names exactly what is failing. */
export interface StunResolution {
  servers: StunServer[];
  /** Names that could NOT be resolved. All empty ⇒ the illness is DNS, ENTIRELY DIFFERENT from "server silent". */
  unresolved: string[];
}

/**
 * Resolves the server names, then **dedupes BY IP**. Two names pointing at the same machine count as ONE —
 * see the rate trap at the top of the file: a duplicate IP both makes the classification meaningless and causes timeouts by itself.
 *
 * Returns the list of MISSES too: without it `asked = 0` reads as *"asked and nobody
 * answered"*, while the truth is **nobody was asked yet**. That is exactly the lying surface
 * `Rule_Keys_22_FailLoud` forbids, and it burned one real diagnosis.
 */
export async function resolveStunServersDetailed(
  hostports: readonly string[] = PUBLIC_STUN_SERVERS,
): Promise<StunResolution> {
  const servers: StunServer[] = [];
  const unresolved: string[] = [];
  for (const hostport of hostports) {
    const [host, portText] = hostport.split(":");
    const port = Number(portText);
    if (!host || !Number.isInteger(port) || port <= 0) continue;
    const ip = await resolveOne(host);
    if (!ip) {
      unresolved.push(host);
      continue;
    }
    if (servers.some((s) => s.ip === ip)) continue;
    servers.push({ host, ip, port });
  }
  return { servers, unresolved };
}

export async function resolveStunServers(hostports: readonly string[] = PUBLIC_STUN_SERVERS): Promise<StunServer[]> {
  return (await resolveStunServersDetailed(hostports)).servers;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** One query over UDP on an ALREADY OPEN socket — keeping the same socket is the condition for measuring the mapping. */
export function stunQueryUdp(
  socket: dgram.Socket,
  server: { ip: string; port: number },
  timeoutMs = 3000,
): Promise<MappedAddress | null> {
  return new Promise((resolve) => {
    const { request, txid } = buildBindingRequest();
    let settled = false;
    const finish = (r: MappedAddress | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.off("message", onMessage);
      resolve(r);
    };
    const onMessage = (msg: Buffer, from: dgram.RemoteInfo): void => {
      if (from.address !== server.ip) return;
      const mapped = parseMappedAddress(msg, txid);
      if (mapped) finish(mapped);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    socket.on("message", onMessage);
    try {
      socket.send(request, server.port, server.ip, (err) => {
        if (err) finish(null);
      });
    } catch {
      finish(null);
    }
  });
}

/**
 * One query over TCP (RFC 5389 allows a Binding Request over TCP 3478).
 *
 * This is the DECIDING half of `§7 ⑩`: the channel layer speaks **TCP + TLS 1.3**. If the NAT maps TCP
 * just like UDP, then TCP hole punching reuses `runSession` **without changing a line**, no need to write
 * a reliability layer over UDP — exactly the most expensive item the plan warned about.
 */
export function stunQueryTcp(
  server: { ip: string; port: number },
  o: { localPort?: number; timeoutMs?: number } = {},
): Promise<MappedAddress | null> {
  return new Promise((resolve) => {
    const { request, txid } = buildBindingRequest();
    let settled = false;
    let buf = Buffer.alloc(0);
    let socket: net.Socket;
    const finish = (r: MappedAddress | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.destroy();
      } catch {
        /* closing is nice if it works */
      }
      resolve(r);
    };
    const timer = setTimeout(() => finish(null), o.timeoutMs ?? 5000);
    try {
      socket = net.connect({ host: server.ip, port: server.port, family: 4, localPort: o.localPort });
    } catch {
      clearTimeout(timer);
      resolve(null);
      return;
    }
    socket.on("connect", () => socket.write(request));
    socket.on("data", (chunk: Buffer) => {
      buf = buf.length === 0 ? Buffer.from(chunk) : Buffer.concat([buf, chunk]);
      const mapped = parseMappedAddress(buf, txid);
      if (mapped) finish(mapped);
    });
    socket.on("error", () => finish(null));
    socket.on("close", () => finish(null));
  });
}

/** The NAT's mapping type — what decides whether hole punching is feasible. */
export type NatMapping =
  /** Same external port to every destination ⇒ cone, hole punching has a chance. */
  | "endpoint-independent"
  /** External port changes per destination ⇒ symmetric NAT, hole punching is dead from this side. */
  | "address-dependent"
  /** Not enough facts to judge — must NOT be read as either of the two above. */
  | "unknown";

export interface NatSide {
  asked: number;
  answered: number;
  /** Number of DIFFERENT server IPs that answered — below 2 it cannot be classified. */
  distinctServers: number;
  mapping: NatMapping;
  /** Whether the external port equals the internal port; `null` = not measured yet. */
  portPreserved: boolean | null;
  /** The external address the server sees — used for the hole-punching layer's rendezvous. */
  externalAddress?: string;
  externalPorts: number[];
}

export interface NatMeasurement {
  udp: NatSide;
  tcp: NatSide;
  /** Whether the mapping stays stable across spaced-out runs; `null` = not measured yet. */
  stable: boolean | null;
  /**
   * How many names resolved out of how many. **`resolved === 0` is a DNS illness, not a network illness** —
   * without this field `asked = 0` reads as *"no server answered"* and the reader
   * goes checking the firewall for a run that never sent a packet (this really happened, second machine 21/09).
   */
  dns: { names: number; resolved: number };
}

const emptySide = (asked: number): NatSide => ({
  asked,
  answered: 0,
  distinctServers: 0,
  mapping: "unknown",
  portPreserved: null,
  externalPorts: [],
});

/**
 * Judges the mapping type from the set of external ports seen.
 *
 * Split out as a PURE function so the test gate can inspect the rule without a network — and so a mutation
 * removing the `< 2 servers` check can be proven to go RED.
 */
export function classifyMapping(externalPorts: readonly number[], distinctServers: number): NatMapping {
  if (distinctServers < 2 || externalPorts.length < 2) return "unknown";
  return new Set(externalPorts).size === 1 ? "endpoint-independent" : "address-dependent";
}

function openUdp(localPort: number): Promise<dgram.Socket> {
  return new Promise((resolve, reject) => {
    const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
    socket.once("error", reject);
    socket.bind(localPort, "0.0.0.0", () => resolve(socket));
  });
}

const closeQuietly = (socket: dgram.Socket): void => {
  try {
    socket.close();
  } catch {
    /* already closed, fine */
  }
};

/**
 * Measures both halves, UDP and TCP.
 *
 * `localPort` is the channel's listening port: measuring with THAT very port is what answers the question that is
 * really needed — *"can this machine's external port be predicted from its listening port"*. If it can,
 * the rendezvous only has to exchange an ADDRESS, not negotiate a port.
 *
 * The `spacingMs` spacing is not decoration: see the rate-limit trap at the top of the file.
 */
export async function measureNat(
  o: { localPort: number; servers?: readonly string[]; timeoutMs?: number; spacingMs?: number } = { localPort: 0 },
): Promise<NatMeasurement> {
  const timeoutMs = o.timeoutMs ?? 3000;
  const spacingMs = o.spacingMs ?? 400;
  const names = (o.servers ?? PUBLIC_STUN_SERVERS).length;
  const { servers } = await resolveStunServersDetailed(o.servers);
  const dnsInfo = { names, resolved: servers.length };
  if (!servers.length) return { udp: emptySide(0), tcp: emptySide(0), stable: null, dns: dnsInfo };

  // ── UDP: ONE socket asks every server. Keeping the same socket is the whole test —
  // changing sockets between queries changes the external port for other reasons, and the classification becomes meaningless.
  const udp: NatSide = emptySide(servers.length);
  // Listening port taken ⇒ fall back to an arbitrary port. The mapping TYPE can still be measured, only the part
  // "does the external port equal the listening port" is lost — so keep measuring rather than give up (constitution article 9).
  const socket: dgram.Socket | null = await openUdp(o.localPort).catch(() => openUdp(0).catch(() => null));
  const udpLocalPort = socket?.address().port ?? 0;
  if (socket) {
    for (const server of servers) {
      const mapped = await stunQueryUdp(socket, server, timeoutMs);
      if (mapped) {
        udp.answered += 1;
        udp.distinctServers += 1;
        udp.externalPorts.push(mapped.port);
        udp.externalAddress = mapped.ip;
      }
      await sleep(spacingMs);
    }
  }
  udp.mapping = classifyMapping(udp.externalPorts, udp.distinctServers);
  udp.portPreserved = udp.externalPorts.length && udpLocalPort ? udp.externalPorts.every((p) => p === udpLocalPort) : null;

  // ── Stability over time: the same socket, ROTATING servers so no server gets hammered.
  // A mapping that jumps ports between two queries kills the whole "both sides call into the predicted port" scheme.
  let stable: boolean | null = null;
  if (socket && servers.length) {
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) {
      const mapped = await stunQueryUdp(socket, servers[i % servers.length], timeoutMs);
      if (mapped) seen.push(mapped.port);
      if (i < 2) await sleep(spacingMs * 2);
    }
    if (seen.length >= 2) stable = new Set(seen).size === 1;
  }
  if (socket) closeQuietly(socket);

  // ── TCP: each server its OWN internal port. Reusing one internal port for the second query
  // leaves it in TIME_WAIT on Windows and the measurement fails by itself — that is the yardstick, not the NAT.
  const tcp: NatSide = emptySide(servers.length);
  let tcpIndex = 0;
  for (const server of servers) {
    const localPort = o.localPort ? o.localPort + 1 + tcpIndex : 0;
    const mapped = await stunQueryTcp(server, { localPort, timeoutMs: timeoutMs + 2000 });
    if (mapped) {
      tcp.answered += 1;
      tcp.distinctServers += 1;
      tcp.externalPorts.push(mapped.port);
      tcp.externalAddress = mapped.ip;
      if (localPort) tcp.portPreserved = (tcp.portPreserved ?? true) && mapped.port === localPort;
    }
    tcpIndex += 1;
    await sleep(spacingMs);
  }
  // Internal ports differ per query ⇒ the external port sets cannot be compared directly. When the port is
  // KEPT THE SAME, that itself is proof that the mapping does not depend on the destination.
  tcp.mapping =
    tcp.distinctServers >= 2 && tcp.portPreserved === true
      ? "endpoint-independent"
      : classifyMapping(tcp.externalPorts, tcp.distinctServers);

  return { udp, tcp, stable, dns: dnsInfo };
}

/**
 * This machine's own external address — **UDP FIRST, TCP as the fallback**.
 *
 * Split from `measureNat` because the two questions differ: that one classifies the NAT (must ask EVERY server,
 * space the beats, takes tens of seconds), this one only needs *"what address am I at"* ⇒ the first server that answers
 * is enough.
 *
 * 🔴 **The UDP-first order is a fix, not a taste.** The old version (`refreshExternalAddress`) only
 * asked TCP, and measured 2026-09-21: UDP **5/6** servers answered, TCP only **2/6** — most servers
 * do not serve STUN over TCP. A machine that lands on 0/6 TCP can **never** measure its external
 * address ⇒ the machine code comes out as the BARE 59-character version ⇒ the other machine pastes it and gets *"cannot see that machine"*.
 * That is exactly the case met on the second machine.
 *
 * Fail-open (constitution article 9): cannot measure ⇒ `null`, the caller handles it.
 */
export interface PublicIpResult {
  ip: string | null;
  /**
   * Why there is NO address. `null` = there is one.
   * · `dns` — no server name could be resolved ⇒ the illness is in the MACHINE's name resolver, not the network.
   * · `no-answer` — names resolved, queried, **nobody answered** ⇒ the network blocks STUN.
   *
   * 🔴 Why they must be split: a bare `null` says nothing, and the second machine got stuck exactly there on 22/09 —
   * the machine code came out BARE, and the reader had no way to know whether to go fix DNS or the firewall.
   */
  why: "dns" | "no-answer" | null;
  names: number;
  resolved: number;
}

export async function stunPublicIp(o: { timeoutMs?: number; servers?: readonly string[] } = {}): Promise<PublicIpResult> {
  const timeoutMs = o.timeoutMs ?? 3000;
  const names = (o.servers ?? PUBLIC_STUN_SERVERS).length;
  const { servers } = await resolveStunServersDetailed(o.servers);
  const base = { names, resolved: servers.length };
  if (!servers.length) return { ip: null, why: "dns", ...base };
  // ONE socket for every UDP query: opening a new socket per query changes the source port, costing another
  // NAT mapping for something that only needs to read the address.
  const socket = await openUdp(0).catch(() => null);
  if (socket) {
    try {
      for (const s of servers) {
        const mapped = await stunQueryUdp(socket, s, timeoutMs);
        if (mapped) return { ip: mapped.ip, why: null, ...base };
      }
    } finally {
      closeQuietly(socket);
    }
  }
  for (const s of servers) {
    const mapped = await stunQueryTcp(s, { timeoutMs: timeoutMs + 2000 });
    if (mapped) return { ip: mapped.ip, why: null, ...base };
  }
  return { ip: null, why: "no-answer", ...base };
}

/**
 * Whether hole punching has a chance, said in one sentence.
 *
 * Returns `null` when there are NOT ENOUGH FACTS — calling it "not possible" is as wrong as calling it "possible"
 * (constitution article 12: what cannot be measured is written as *not measured*, not as *clean*).
 */
export function holePunchViable(m: NatMeasurement): boolean | null {
  const sides = [m.udp, m.tcp];
  if (sides.some((s) => s.mapping === "endpoint-independent")) return true;
  if (sides.every((s) => s.mapping === "address-dependent")) return false;
  return null;
}
