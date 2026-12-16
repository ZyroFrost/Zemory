/**
 * LAN DISCOVERY — layer 1 of the connection stack (plan/24 §1c).
 *
 * Fire a UDP broadcast packet on a beat, carrying `{id, port}`; the receiver takes **the SOURCE IP
 * of the packet itself** so no machine has to declare an IP by hand. Idea taken from Syncthing's
 * local discovery, with different numbers.
 *
 * ⚠ **DO NOT use port 21027** — this machine may be running a real Syncthing (plan/24 §0);
 * listening on the same port means two apps fighting. Own port, own magic.
 */
import dgram from "node:dgram";
import { hostname, networkInterfaces } from "node:os";
import { sameDeviceId } from "./identity.js";

/** zemory's own magic — another app's packet landing here is dropped at once. */
const MAGIC = "ZMCH1";
export const DEFAULT_DISCOVERY_PORT = 21037;
const DEFAULT_BEAT_MS = 30_000;
/** The link-local multicast group Syncthing uses for IPv6 local discovery (localdisco v4). The port is still
 *  zemory's OWN port (21037), NOT 21027 — so it does not touch a real Syncthing, the magic still filters. */
const MULTICAST6_GROUP = "ff12::8384";

/** SUBNET broadcast address of a card from (address, mask): `addr | ~mask`. */
export function subnetBroadcast(addr: string, mask: string): string | null {
  const a = addr.split(".").map(Number);
  const m = mask.split(".").map(Number);
  if (a.length !== 4 || m.length !== 4 || a.some(Number.isNaN) || m.some(Number.isNaN)) return null;
  return a.map((oct, i) => (oct & m[i]) | (~m[i] & 255)).join(".");
}

/**
 * Broadcast TARGETS — one for EACH real LAN card, NOT just `255.255.255.255`.
 *
 * 🔴 Why: `255.255.255.255` goes out EXACTLY ONE card chosen by the OS routing table. A machine with a virtual card
 * (WSL/Hyper-V, on a private range quite apart from the LAN) easily sends the packet out the virtual card ⇒ a machine on the same LAN never
 * receives it, `seen` empty though the two machines share a router (measured 2026-09-22). Firing directly at the SUBNET broadcast of
 * each card (`<card's network>.255`) forces the packet out the RIGHT LAN card — exactly how Syncthing's local discovery
 * does it. ⚠ REAL addresses are not written here: the `no-data-in-git` gate forbids private-range IPs in tracked
 * files, and this very comment turned it red once.
 * Keep `255.255.255.255` as a fallback for environments where cards cannot be listed.
 */
export function broadcastTargets(): string[] {
  const out = new Set<string>(["255.255.255.255"]);
  try {
    for (const list of Object.values(networkInterfaces())) {
      for (const ni of list ?? []) {
        // Node 18+ returns `family: "IPv4"`; older versions return the number `4` — accept both. Skip internal cards (loopback).
        if ((ni.family !== "IPv4" && (ni.family as unknown) !== 4) || ni.internal) continue;
        const b = subnetBroadcast(ni.address, ni.netmask);
        if (b) out.add(b);
      }
    }
  } catch {
    /* cannot list cards ⇒ only the 255.255.255.255 path is left */
  }
  return [...out];
}

/**
 * Real IPv6 cards (loopback skipped), with the SCOPED address so link-local multicast goes out the RIGHT card.
 * `ff12::` is link-local, so the card must be named via scope id — without it the OS picks a card by itself again,
 * exactly the multihomed trap the IPv4 leg just patched.
 */
function ipv6Interfaces(): { address: string; scoped: string }[] {
  const out: { address: string; scoped: string }[] = [];
  try {
    for (const list of Object.values(networkInterfaces())) {
      for (const ni of list ?? []) {
        if ((ni.family !== "IPv6" && (ni.family as unknown) !== 6) || ni.internal) continue;
        out.push({ address: ni.address, scoped: ni.scopeid ? `${ni.address}%${ni.scopeid}` : ni.address });
      }
    }
  } catch {
    /* cannot list ⇒ drop the IPv6 leg, the IPv4 leg still runs */
  }
  return out;
}

/**
 * SOURCE address of a packet, shaped into a form reusable at the connection layer.
 *
 * Two things must be cut, and both are artefacts of the socket layer, not real addresses:
 * · **the IPv6 link-local scope** (`fe80::1%12`) — the scope number only means something on the machine that produced it;
 * · **IPv4 mapped into IPv6** (`::ffff:203.0.113.29`) — Node returns this form when the socket runs dual-stack.
 *
 * 🔴 Why the second form is costly, measured on the spot 2026-09-24: two machines on the SAME Wi-Fi, LAN discovery saw each other steadily
 * every 30 seconds, yet **not once could they call directly**. The candidate built was
 * `::ffff:203.0.113.29:21038`, and `parsePeerAddress` returns `null` for it — by the rule, since with many
 * `:` and no brackets the last chunk must NOT be cut off as the port (that rule blocks a different bug). So
 * the LAN candidate was skipped **silently**, the whole cluster fell back to the old address then relay, and the machine card showed
 * *"reconnecting"* forever while the two machines sat one router apart.
 *
 * Shaped HERE rather than at the consumer: this is the only place that form is born. Teaching every reader about a
 * form that should never have existed leaves exactly the trap for a third place to forget.
 */
export function normalizeSourceHost(addr: string): string {
  return stripMappedV4((addr ?? "").replace(/%.*$/, ""));
}

/** A REAL IPv4 octet: 0–255. `\d{1,3}` swallows `300` too, and the gate's negative case catches exactly that. */
const OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
/**
 * Strip the `::ffff:` prefix of a mapped IPv4 — ONE rule, used for both bare addresses and `host:port`.
 *
 * Only matches when what follows is a VALID IPv4 ending at the end of the string or right before the port's `:`.
 * Invalid ⇒ **returned as is**, no guessing: a broken address must stay in its broken form so the caller
 * rejects it, rather than being shaped into something that looks valid (`::ffff:203.0.113.300` is that case).
 */
export function stripMappedV4(s: string): string {
  return (s ?? "").replace(new RegExp(`^::ffff:((?:${OCTET}\\.){3}${OCTET})(?=$|:)`, "i"), "$1");
}

export interface PeerSighting {
  deviceId: string;
  host: string;
  port: number;
  seenAt: string;
  /** The other machine's self-declared name. May be missing (old versions do not send it) ⇒ the surface falls back to the ID.
   *  NOT used for identification — identity is still `deviceId`; this is only a label for the reader,
   *  since in a cluster of machines all shown as 52-character strings no one can tell which is which. */
  name?: string;
}

export interface DiscoveryHandle {
  stop: () => void;
  /** Machines seen, newest for each ID. */
  seen: () => PeerSighting[];
}

export interface DiscoveryOptions {
  deviceId: string;
  /** Port the channel layer is listening on — what the other side will call into. */
  channelPort: number;
  discoveryPort?: number;
  beatMs?: number;
  /** Only accept paired machines; empty ⇒ record everything but NO ONE uses it to connect. */
  allowedPeers?: string[];
  onPeer?: (p: PeerSighting) => void;
}

/**
 * Open a discovery loop. **Fail-open** (constitution article 9): every socket error only turns off the discovery loop, never
 * throws upward — the channel is still usable with a hand-declared address.
 */
export function startDiscovery(o: DiscoveryOptions): DiscoveryHandle {
  const port = o.discoveryPort ?? DEFAULT_DISCOVERY_PORT;
  const sightings = new Map<string, PeerSighting>();
  let timer: NodeJS.Timeout | null = null;
  let sock: dgram.Socket | null = null; // IPv4 leg (broadcast)
  let sock6: dgram.Socket | null = null; // IPv6 leg (multicast ff12::8384)
  let stopped = false;

  const stop = (): void => {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
    for (const s of [sock, sock6]) {
      try {
        s?.close();
      } catch {
        /* closing works, fine */
      }
    }
    sock = null;
    sock6 = null;
  };

  // ONE handler for BOTH legs: the packets are identical (magic + JSON), only the route differs.
  const onMessage = (buf: Buffer, rinfo: dgram.RemoteInfo): void => {
    try {
      const text = buf.toString("utf8");
      if (!text.startsWith(`${MAGIC}{`)) return;
      const m = JSON.parse(text.slice(MAGIC.length)) as { id?: string; port?: number; name?: string };
      if (!m.id || typeof m.port !== "number") return;
      if (sameDeviceId(m.id, o.deviceId)) return; // our own packet
      if (o.allowedPeers?.length && !o.allowedPeers.some((a) => sameDeviceId(a, m.id as string))) return;
      // The address is taken from the packet SOURCE, the other side's self-declared address is not trusted. IPv6 link-local carries a scope
      // (`fe80::…%12`) — cut the scope off so the address is reusable at the connection layer.
      const host = normalizeSourceHost(rinfo.address);
      const p: PeerSighting = {
        deviceId: m.id,
        host,
        port: m.port,
        seenAt: new Date().toISOString(),
        // Truncate + filter: this string is sent by ANOTHER MACHINE, it goes straight to the surface.
        ...(typeof m.name === "string" && m.name ? { name: m.name.replace(/[^\w.-]/g, "").slice(0, 40) } : {}),
      };
      sightings.set(m.id, p);
      o.onPeer?.(p);
    } catch {
      /* junk packet — dropped, never thrown */
    }
  };

  const payload = (): Buffer =>
    Buffer.from(`${MAGIC}${JSON.stringify({ id: o.deviceId, port: o.channelPort, name: hostname() })}`, "utf8");

  // ── IPv4 leg: broadcast out EACH real LAN card.
  try {
    sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
    sock.on("error", () => {
      /* IPv4 leg error ⇒ drop this leg, do NOT drag down the whole discovery loop (the IPv6 leg may still run). */
      try {
        sock?.close();
      } catch {
        /* closing works, fine */
      }
      sock = null;
    });
    sock.on("message", onMessage);
    sock.bind(port, () => {
      try {
        sock?.setBroadcast(true);
      } catch {
        /* some environments forbid broadcast — this leg becomes useless, no harm */
      }
    });
  } catch {
    sock = null;
  }

  // ── IPv6 leg: link-local multicast ff12::8384, joined on EACH real IPv6 card.
  try {
    sock6 = dgram.createSocket({ type: "udp6", reuseAddr: true });
    sock6.on("error", () => {
      try {
        sock6?.close();
      } catch {
        /* closing works, fine */
      }
      sock6 = null;
    });
    sock6.on("message", onMessage);
    sock6.bind(port, () => {
      for (const ni of ipv6Interfaces()) {
        try {
          sock6?.addMembership(MULTICAST6_GROUP, ni.scoped);
        } catch {
          /* this card cannot join (no IPv6 route…) — other cards still try */
        }
      }
    });
  } catch {
    sock6 = null;
  }

  const beat = (): void => {
    if (stopped) return;
    const buf = payload();
    // IPv4: EXACTLY EVERY real LAN card, not leaving it to the OS to pick one card (see `broadcastTargets`).
    if (sock) {
      for (const dest of broadcastTargets()) {
        try {
          sock.send(buf, 0, buf.length, port, dest);
        } catch {
          /* this card cannot send — other cards still go, the next beat retries */
        }
      }
    }
    // IPv6: multicast to ff12::8384 on EACH card (set the card before each send because link-local
    // requires naming the exact card — the same multihomed reason as IPv4).
    if (sock6) {
      for (const ni of ipv6Interfaces()) {
        try {
          sock6.setMulticastInterface(ni.scoped);
          sock6.send(buf, 0, buf.length, port, MULTICAST6_GROUP);
        } catch {
          /* this card cannot send — other cards still go */
        }
      }
    }
  };

  if (sock || sock6) {
    timer = setInterval(beat, o.beatMs ?? DEFAULT_BEAT_MS);
    if (typeof timer.unref === "function") timer.unref();
    beat();
  }

  return { stop, seen: () => [...sightings.values()] };
}
