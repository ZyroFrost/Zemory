/**
 * AUTOMATIC PORT OPENING — layer 2 of the connection stack (plan/24 §1c · §7c ③).
 *
 * This is the piece that answers *"install the app and it runs, no VPN, no going into the router"*:
 * the app asks the router itself to open a port for inbound connections, then renews it itself.
 *
 * Does **NAT-PMP/PCP first** (RFC 6886): a 12-byte request packet over UDP port 5351,
 * hand-written with `node:dgram` ⇒ keeps the **0 dependency** promise. UPnP-IGD (SSDP + SOAP +
 * XML) is much heavier and is ONLY done if measurement shows the router does not speak NAT-PMP — building it first means
 * building for a case not known to exist (plan/24 §7c ③).
 *
 * **Absolute fail-open** (constitution article 9): if the port cannot be opened this machine **can still call OUT**,
 * and as long as THE OTHER END can open one, sync still runs. This layer is never
 * allowed to block the sync path.
 */
import dgram from "node:dgram";
import { networkInterfaces } from "node:os";

const NAT_PMP_PORT = 5351;
const OP_MAP_TCP = 2;
const DEFAULT_LIFETIME_S = 3600;

export interface PortMapping {
  externalPort: number;
  lifetimeSeconds: number;
  gateway: string;
  /** Public address the router declares itself — may be absent; DO NOT treat it as truth. */
  externalAddress?: string;
}

/**
 * Gateway guess: the `.1` of each private IPv4 network present.
 * ⚠ This is a GUESS, not the real routing table — most home routers
 * fit it, some networks do not. A wrong guess only costs one UDP packet timing out, so it is
 * acceptable; reading the real route table is a job for a later version if measurement shows it is needed.
 */
export function guessGateways(): string[] {
  const out = new Set<string>();
  for (const list of Object.values(networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family !== "IPv4" || ni.internal) continue;
      const parts = ni.address.split(".");
      if (parts.length !== 4) continue;
      const a = Number(parts[0]);
      const b = Number(parts[1]);
      const isPrivate = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
      if (!isPrivate) continue;
      out.add(`${parts[0]}.${parts[1]}.${parts[2]}.1`);
    }
  }
  return [...out];
}

/** NAT-PMP port-mapping request packet: version 0, op 2 (TCP), 12 bytes. */
export function buildMapRequest(internalPort: number, externalPort: number, lifetimeSeconds: number): Buffer {
  const b = Buffer.alloc(12);
  b.writeUInt8(0, 0);              // version
  b.writeUInt8(OP_MAP_TCP, 1);     // opcode: map TCP
  b.writeUInt16BE(0, 2);           // reserved
  b.writeUInt16BE(internalPort, 4);
  b.writeUInt16BE(externalPort, 6);
  b.writeUInt32BE(lifetimeSeconds, 8);
  return b;
}

export interface MapReply {
  ok: boolean;
  resultCode: number;
  externalPort: number;
  lifetimeSeconds: number;
}

/** Reads a NAT-PMP reply (16 bytes). A non-zero `resultCode` means the router refused. */
export function parseMapReply(buf: Buffer): MapReply | null {
  if (buf.length < 16) return null;
  if (buf.readUInt8(1) !== OP_MAP_TCP + 128) return null; // reply op = op + 128
  const resultCode = buf.readUInt16BE(2);
  return {
    ok: resultCode === 0,
    resultCode,
    externalPort: buf.readUInt16BE(10),
    lifetimeSeconds: buf.readUInt32BE(12),
  };
}

function askGateway(gateway: string, req: Buffer, timeoutMs: number): Promise<MapReply | null> {
  return new Promise((resolve) => {
    let done = false;
    const sock = dgram.createSocket("udp4");
    const finish = (r: MapReply | null): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        sock.close();
      } catch {
        /* good if it closes */
      }
      resolve(r);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    sock.on("error", () => finish(null));
    sock.on("message", (buf) => finish(parseMapReply(buf)));
    try {
      sock.send(req, 0, req.length, NAT_PMP_PORT, gateway);
    } catch {
      finish(null);
    }
  });
}

/**
 * Asks the router to open a port. Returns `null` when no router answers — that is a
 * VALID answer, not an error: it means this machine cannot be called into, and the other end must be
 * the one that opens a port.
 */
export async function mapPort(
  internalPort: number,
  o: { externalPort?: number; lifetimeSeconds?: number; timeoutMs?: number; gateways?: string[] } = {},
): Promise<PortMapping | null> {
  const lifetime = o.lifetimeSeconds ?? DEFAULT_LIFETIME_S;
  const req = buildMapRequest(internalPort, o.externalPort ?? internalPort, lifetime);
  for (const gw of o.gateways ?? guessGateways()) {
    const reply = await askGateway(gw, req, o.timeoutMs ?? 1500);
    if (reply?.ok) {
      return { externalPort: reply.externalPort, lifetimeSeconds: reply.lifetimeSeconds, gateway: gw };
    }
  }
  return null;
}

