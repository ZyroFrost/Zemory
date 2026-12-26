/**
 * NAT HOLE PUNCHING — the last piece of Syncthing that zemory still lacked (plan/24 §7 ⑩).
 *
 * The problem: both machines sit behind sealed NATs, neither side can receive an unsolicited incoming connection
 * (measured `§6d`: NAT-PMP silent at BOTH ends, no UPnP). Hole punching solves it by having
 * **both dial OUT at once**: the outgoing dial creates a mapping on its own NAT, and that mapping is
 * the hole through which the other machine's packets come in.
 *
 * ── WHY THIS SHAPE, rather than the two textbook shapes ──────────────────
 * Measured on Node 24 / Windows 10 (`§6e` consequence 1):
 *   · **listening on port P AND dialing out from that same P at once ⇒ `EADDRINUSE`.** Node does not
 *     expose `SO_REUSEADDR` for TCP, so the *listener + hole punch on the same port* shape —
 *     the shape with the highest success rate — **cannot be written**.
 *   · **TCP simultaneous open ⇒ NOT YET MEASURABLE** (loopback answers RST at once, the measurement is
 *     void). Do not build a design on something nobody has measured.
 *   · **firing again from the same source port after a missed SYN ⇒ 3/3 worked.**
 * That leaves exactly one shape that uses all three facts: **FIRE then LISTEN, STAGGERED PHASES.**
 * Each round splits in two halves — the *fire* half dials out from port P (that SYN punches the hole, a miss
 * is fine too), the *listen* half binds exactly P to receive the other machine's SYN coming through the hole just punched.
 * At no moment is the port held by two owners ⇒ no `EADDRINUSE`.
 *
 * 🔴 **STAGGERED PHASES are what make it work, not a minor detail.** Two machines running the SAME
 * schedule have their two *fire* halves coincide and their two *listen* halves coincide ⇒ a dial never
 * meets a listener. So the phase is derived DETERMINISTICALLY from the two fingerprints: the side with the
 * **smaller** device ID fires in the FIRST half, the other listens in the first half. Both compute the same
 * split from data they already have — **not a single extra negotiation message**.
 *
 * ── Keep everything that already exists ────────────────────────────────────────────────────
 * This layer only takes care of **opening a TCP socket**. Once that is done:
 *   the RECEIVING side ⇒ TLS server · the DIALING side ⇒ TLS client · then `runSessionOn` UNCHANGED.
 * No second copy of the session protocol (constitution article 1), no change to the block format,
 * no touching merge/watermark (`§8` non-goals).
 *
 * **0 new dependencies** (constitution article 2): `node:net` · `node:tls`.
 * **Fail-open** (constitution article 9): rounds run out without connecting ⇒ return a clear reason, do not throw,
 * and every old path (same network · hand-typed address) is untouched.
 */
import net from "node:net";
import tls from "node:tls";
import { normalizeDeviceId, type ChannelIdentity } from "./identity.js";
import { emptyOutcome, runSessionOn, type SessionOptions, type SyncOutcome } from "./peer.js";

/** One round = one fire half + one listen half. 2 seconds is enough for one LAN/WAN handshake. */
export const DEFAULT_ROUND_MS = 2000;
/** Ten rounds ≈ 20 seconds. Beyond that it is almost certainly symmetric NAT, not bad luck. */
export const DEFAULT_ROUNDS = 10;

export interface PunchTarget {
  /** The other machine's EXTERNAL address (that machine measured it with STUN and declared it). */
  host: string;
  port: number;
  /** Fingerprint of the other machine — only to inform the reader; what GUARDS THE DOOR is still `allowedPeers`. */
  deviceId?: string;
}

export interface PunchOptions extends SessionOptions {
  /** INTERNAL port used to fire and to listen. Must NOT be the port the daemon is listening on. */
  localPort: number;
  rounds?: number;
  roundMs?: number;
  /**
   * Re-fire interval WITHIN one half. Dense by default (`RETRY_MS`) for a SHORT run started by a person who just clicked;
   * a long WAITING mode passes a bigger number — keeping a hole open for minutes needs no rapid fire.
   */
  retryMs?: number;
  /**
   * Stop midway. The condition for having a cancellable WAITING SLOT: without it a long wait
   * could only be stopped by stopping the daemon, and the user could not take back their click.
   */
  shouldStop?: () => boolean;
  /** Report progress to the surface — hole punching takes tens of seconds, silence makes the surface lie. */
  onRound?: (info: { round: number; phase: "ban" | "nghe"; note?: string }) => void;
}

export interface PunchResult extends SyncOutcome {
  /** Which door won: we dialed through, or we received. `null` = no round won. */
  won: "call" | "receive" | null;
  rounds: number;
}

// Built from `emptyOutcome()` rather than retyping each field: the shape of `SyncOutcome` has
// exactly ONE source, so adding a counter in the session layer leaves no place returning missing numbers.
const fail = (error: string, rounds: number): PunchResult => ({ ...emptyOutcome(error), won: null, rounds });

/**
 * Who fires in the FIRST half of the round.
 *
 * Split out as a PURE function so a test gate can inspect the rule without a network: this is where
 * a mutation (returning a constant) kills the whole mechanism while it still "runs" — two machines in the same phase
 * never meet, and the only symptom is *"hole punching doesn't work"*, not an error.
 */
export function dialsFirst(myDeviceId: string, peerDeviceId: string): boolean {
  const a = normalizeDeviceId(myDeviceId);
  const b = normalizeDeviceId(peerDeviceId);
  if (!b) return true; // other machine unknown ⇒ just fire first, better than both listening
  return a < b;
}

/**
 * Phase of ONE SPECIFIC ROUND — fixed when the other machine is known, ALTERNATING every round when it is not.
 *
 * 🔴 Why the phase must alternate when unknown: `dialsFirst` returns `true` for an empty peer, i.e. we fire
 * in the first half of EVERY round. The other machine knows us so its phase is fixed by ID order — and if its ID is smaller
 * it ALSO fires in the first half ⇒ both sides fire at once, listen at once, **never meet**.
 * No error fires; the only symptom is *"hole punching doesn't work"*. Alternating the phase by round means that however
 * the other side's phase is fixed, **every two rounds they coincide once**.
 *
 * Split out as a PURE function on purpose: this is a rule where a mutation kills the whole mechanism while everything
 * still "runs", so it must be inspectable **without a network**. An end-to-end measurement is NOT enough to guard it —
 * the two sides drift over time so they sometimes still meet even with the wrong phase (measured: a mutation that
 * fixed the phase still left the end-to-end gate GREEN).
 */
export function dialsFirstInRound(myDeviceId: string, peerDeviceId: string, round: number): boolean {
  if (!normalizeDeviceId(peerDeviceId)) return round % 2 === 1;
  return dialsFirst(myDeviceId, peerDeviceId);
}

/**
 * Wrap TLS over an open TCP socket. The receiving side is the server, the dialing side is the client.
 *
 * 🔴 **THE TIME CEILING HERE IS MANDATORY, not excess caution.** Caught while building the
 * gate: the first version had no ceiling and **the test hung for over 7 minutes**. Mechanism: our dial connected
 * exactly as the other side's listener HAD JUST finished its half — the OS had completed the TCP handshake
 * into the backlog before the server closed, so we got an open socket but **nobody on the other side
 * reads it any more** ⇒ `tls.connect` waits for a `ServerHello` that never comes, forever.
 * This is exactly the family of bugs `02_RULES` calls a silent hang: no error fires, it just never finishes.
 */
/**
 * 🔄 EXPORTED since 2026-09-23: the RELAY layer SHARES this function. A relay session is also just a TCP
 * socket, so it must be wrapped by EXACTLY this TLS layer — writing a second TLS copy for the relay opens
 * the way for two copies drifting apart exactly where security is decided.
 */
export function secureSocket(
  raw: net.Socket,
  // Requires ONLY what is really used — `PunchOptions` drags in `localPort`, meaningless for a relay
  // session. Making the caller build a fake field to pass the type check is how a signature lies about dependencies.
  o: { identity: ChannelIdentity },
  asServer: boolean,
  timeoutMs: number,
): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    // There is no CA here BY DESIGN — the identity is the certificate fingerprint, checked
    // in `runSession`. Exactly like `connectToPeer`/`serveChannel`, not loosened one notch.
    const common = {
      key: o.identity.keyPem,
      cert: o.identity.certPem,
      rejectUnauthorized: false,
      minVersion: "TLSv1.3" as const,
    };
    let settled = false;
    const done = (err: Error | null, sock?: tls.TLSSocket): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) {
        try {
          raw.destroy();
        } catch {
          /* closing it is nice to have */
        }
        reject(err);
        return;
      }
      resolve(sock as tls.TLSSocket);
    };
    const timer = setTimeout(() => done(new Error("bắt tay TLS hết giờ")), Math.max(1000, timeoutMs));
    if (asServer) {
      const sock = new tls.TLSSocket(raw, { ...common, isServer: true, requestCert: true });
      sock.once("secure", () => done(null, sock));
      sock.once("error", (e) => done(e));
      return;
    }
    const sock = tls.connect({ ...common, socket: raw }, () => done(null, sock));
    sock.once("error", (e) => done(e));
  });
}

/**
 * A port just released cannot necessarily be bound again RIGHT AWAY.
 *
 * 🔴 This is not precaution — it is measured: both halves use the SAME port and swap
 * roles every ~350 ms, so Windows often still holds the old socket for a beat and the next bind
 * gets a **temporary** `EADDRINUSE`. The first version treated that as "this half missed" and dropped the whole half ⇒ the hole-punch
 * run lost a great many chances, and the test gate swung **474 ms ↔ 5,635 ms** between runs
 * (a flaky gate is worse than no gate). Now it retries WITHIN the same half.
 *
 * Two kinds of `EADDRINUSE` are told apart: **temporary** (just released, a retry works) and **real**
 * (this machine's own daemon holds the port — retrying any number of times is the same). They cannot be told apart
 * by error code, so the only honest way is **stop when the half ends**, and the caller
 * must pick a port other than the daemon's.
 */
const RETRY_MS = 40;

/** FIRE half: one dial out from `localPort`. Success ⇒ we are the DIALER. Miss ⇒ the hole is punched anyway. */
function dialHalf(
  target: PunchTarget,
  localPort: number,
  windowMs: number,
  retryMs: number,
  stop?: () => boolean,
  /** The FIRST error code of this half — only once, so as not to scatter logs every 40 ms. */
  report?: (code: string) => void,
): Promise<net.Socket | null> {
  return new Promise((resolve) => {
    let settled = false;
    let current: net.Socket | null = null;
    const until = Date.now() + windowMs;
    const finish = (s: net.Socket | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!s && current) {
        try {
          current.destroy();
        } catch {
          /* closing it is nice to have */
        }
      }
      resolve(s);
    };
    const timer = setTimeout(() => finish(null), windowMs);
    const attempt = (): void => {
      if (settled || stop?.()) return;
      let sock: net.Socket;
      try {
        sock = net.connect({ host: target.host, port: target.port, localPort, family: 4 });
      } catch {
        if (Date.now() + retryMs < until) setTimeout(attempt, retryMs);
        return;
      }
      current = sock;
      sock.once("connect", () => finish(sock));
      sock.once("error", (err: NodeJS.ErrnoException) => {
        if (report) {
          report(err.code ?? "ERR");
          report = undefined;
        }
        try {
          sock.destroy();
        } catch {
          /* closing it is nice to have */
        }
        // 🔴 Retry on EVERY error code, not only `EADDRINUSE`.
        // The previous build only retried when the source port had not been released, and the test gate was **red 4/5 runs**. Root:
        // both ends swap phase SIMULTANEOUSLY, so the dial always fires before the other side's listener has come up
        // ⇒ `ECONNREFUSED` in the first millisecond, then lies still for the rest of the half. A real hole puncher
        // **fires repeatedly throughout its half** — each SYN is both an attempt and a way to keep the hole open.
        if (Date.now() + retryMs < until) setTimeout(attempt, retryMs);
      });
    };
    attempt();
  });
}

/** LISTEN half: binds exactly `localPort` to receive a SYN coming through the hole just punched. */
function listenHalf(
  localPort: number,
  windowMs: number,
  retryMs: number,
  stop?: () => boolean,
  /** The FIRST bind error code of this half — a listen half that cannot bind is the most silent failure. */
  report?: (code: string) => void,
): Promise<net.Socket | null> {
  return new Promise((resolve) => {
    let settled = false;
    let current: net.Server | null = null;
    const until = Date.now() + windowMs;
    const finish = (s: net.Socket | null): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Close the listener AS SOON AS something is received: the port must be free for the next round's fire half.
      // The received socket stays alive after the server closes — that is `net`'s behaviour, and it is
      // the condition for the session to keep running on it.
      //
      // 🔴 An EMPTY half (received nobody) must WAIT for the port to be REALLY released before returning.
      // `server.close()` is asynchronous; returning at once makes the next round's FIRE half grab that very port
      // and get `EADDRINUSE`, then it loops retrying throughout the half and holds the port, making the next LISTEN half
      // fail to bind too — **a cascade**, and the only symptom is *"hole punching doesn't work"*.
      // Measured: the meet-up test gate was red in ~50% of runs, a red run used up all 8 rounds.
      //
      // Wait ONLY when the half is empty: `close(cb)` waits for every open connection to end, so when a socket
      // HAS been received (which we deliberately keep alive) the callback would never come.
      // Plus a 150 ms ceiling so it never hangs because of a stubborn handle.
      if (!s && current?.listening) {
        let released = false;
        const release = (): void => {
          if (released) return;
          released = true;
          resolve(s);
        };
        const guard = setTimeout(release, 150);
        guard.unref?.();
        try {
          current.close(() => {
            clearTimeout(guard);
            release();
          });
        } catch {
          clearTimeout(guard);
          release();
        }
        return;
      }
      try {
        current?.close();
      } catch {
        /* closing it is nice to have */
      }
      resolve(s);
    };
    const timer = setTimeout(() => finish(null), windowMs);
    const attempt = (): void => {
      if (settled || stop?.()) return;
      const srv = net.createServer();
      current = srv;
      srv.once("connection", (s) => finish(s));
      // Port taken ⇒ the listen half retries within this half; when the half ends it skips and
      // does NOT kill the whole hole-punch run (fail-open, constitution article 9).
      srv.once("error", (err: NodeJS.ErrnoException) => {
        if (report) {
          report(err.code ?? "ERR");
          report = undefined;
        }
        try {
          srv.close();
        } catch {
          /* closing it is nice to have */
        }
        if (Date.now() + retryMs < until) setTimeout(attempt, retryMs);
      });
      srv.listen(localPort, "0.0.0.0");
    };
    attempt();
  });
}

/**
 * Punch a hole to a machine, then run ONE session on the connection just opened.
 *
 * ⚠ `localPort` **must not** be the port the daemon is listening on — the listen half would miss completely because
 * the port is already held by this very machine. The surface's default is `channel port + 1`.
 */
export async function punchToPeer(target: PunchTarget, o: PunchOptions): Promise<PunchResult> {
  const rounds = o.rounds ?? DEFAULT_ROUNDS;
  const roundMs = o.roundMs ?? DEFAULT_ROUND_MS;
  const half = Math.max(200, Math.floor(roundMs / 2));
  const retryMs = Math.max(20, o.retryMs ?? RETRY_MS);
  // Ceiling FOR THE WHOLE RUN. Each half already has its own ceiling, but a hole-punch run sits on the
  // sync path: it must promise an end point, and must not leave the caller hanging because of some slow branch
  // nobody thought of. Loosened 50% over the schedule so as not to wrongly cut the last round.
  const deadline = Date.now() + Math.ceil(rounds * roundMs * 1.5);

  for (let round = 1; round <= rounds; round++) {
    // The user takes back the click ⇒ stop at a SAFE checkpoint, never cutting in the middle of a half that has a socket open.
    if (o.shouldStop?.()) return fail(`đã huỷ sau ${round - 1} vòng`, round - 1);
    if (Date.now() > deadline) return fail(`đục lỗ hết giờ sau ${round - 1} vòng`, round - 1);
    // The order of the two halves FLIPS with the phase — this is where the two machines meet. The rule lives in
    // `dialsFirstInRound` (a PURE function, with its own gate): other machine known ⇒ phase deterministic from the two finger-
    // prints, 0 negotiation messages; unknown ⇒ alternate the phase every round.
    const dialFirstNow = dialsFirstInRound(o.identity.deviceId, target.deviceId ?? "", round);
    const order: ("ban" | "nghe")[] = dialFirstNow ? ["ban", "nghe"] : ["nghe", "ban"];
    for (const phase of order) {
      o.onRound?.({ round, phase });
      // The first error code of each half goes out to `onRound` — "hole punching doesn't work" without a reason is
      // a useless sentence exactly when it is needed most: you cannot tell *port bind missed* from *the other side not yet
      // listening* from *the network has no path*, and those three are patched three different ways.
      const note = (what: string) => (code: string) => o.onRound?.({ round, phase, note: `${what}: ${code}` });
      const raw =
        phase === "ban"
          ? await dialHalf(target, o.localPort, half, retryMs, o.shouldStop, note("bắn trượt"))
          : await listenHalf(o.localPort, half, retryMs, o.shouldStop, note("nghe không bind được"));
      if (!raw) continue;

      const asServer = phase === "nghe";
      let sock: tls.TLSSocket;
      try {
        sock = await secureSocket(raw, o, asServer, half);
      } catch (e) {
        // TLS handshake missed ⇒ either a stranger or a broken wire. Close and try the next round; do NOT
        // conclude "hole punching failed" from one failed handshake.
        try {
          raw.destroy();
        } catch {
          /* closing it is nice to have */
        }
        o.onRound?.({ round, phase, note: `bắt tay TLS trượt: ${(e as Error).message}` });
        continue;
      }
      // The RECEIVING side is the server ⇒ `initiator: false`, exactly the role of `serveChannel`.
      const outcome = await runSessionOn(sock, o, !asServer);
      return { ...outcome, won: asServer ? "receive" : "call", rounds: round };
    }
  }
  return fail(
    `đục lỗ không ăn sau ${rounds} vòng — nghi NAT đối xứng ở một đầu; chạy \`channel probe\` ở CẢ HAI máy`,
    rounds,
  );
}
