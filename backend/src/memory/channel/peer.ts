/**
 * PEER SESSION - one machine-to-machine sync link (plan/24 §7c ②, §13).
 *
 * Symmetric: both ends run the SAME state machine, only who called first differs. Order:
 *   ① TLS + certificate fingerprints checked both ways  (identity - identity.ts)
 *   ② hello {nonce, proto} ↔ proof {hmac}               (same share key, nonce challenge)
 *   ③ have                                              (opens a round: "send me what you owe me")
 *   ④ blk {id} + block bytes, per block                 (made from the sender's db for THIS peer - `BlockIO.outgoing`)
 *   ⑤ ack {id} | nack {id}                              (the receiver merged it into its db, or could not)
 *   ⑥ done                                              (my part of the round is sent)
 *
 * Protocol 2 (HP 18): no block is stored on either side. The sender raises its mark for this peer only on `ack`, so a
 * link that drops mid-round loses nothing - the next round sends again from the same mark, and merge dedups. A round
 * closes only when every block sent was answered. A frame not yet whole never reaches the disk (plan/24 §6b test ④).
 */
import tls, { type TLSSocket } from "node:tls";
import { peerDeviceId, sameDeviceId, type ChannelIdentity } from "./identity.js";
import { hashBytes, MIRROR_AREAS, type MirrorArea, type MirrorEntry } from "./mirror.js";
import { asEnvelope, sameHost as sameMailHost, type MailHooks } from "../mail.js";
import { phoneHost } from "../phone.js";
import {
  FRAME_BLOCK,
  FRAME_FILE,
  FRAME_JSON,
  computeProof,
  createFrameReader,
  encodeBlock,
  encodeFile,
  encodeJson,
  MAX_FRAME_BYTES,
  P2P_PROTO,
  newNonce,
  parseControl,
  proofMatches,
  type ControlMessage,
} from "./wire.js";

export interface SyncOutcome {
  peerDeviceId: string | null;
  sentBlocks: number;
  receivedBlocks: number;
  bytesSent: number;
  /** plan/24 §9 — the FILE layer. Kept apart from the block counter: the two layers fail independently so they must be read independently. */
  sentFiles: number;
  receivedFiles: number;
  /** Received files written directly (content-addressed entries, or the target side of a one-way pair). */
  appliedFiles: number;
  /** Received files WAITING for a person to approve (§9.3). */
  queuedFiles: number;
  /** Files STILL MISSING on the other machine that this run had no time to carry — the surface must say so, otherwise
   *  the user sees "done" and then the next run still has work and does not understand why. */
  filesLeft: number;
  error?: string;
  /** Set when the other end was a paired phone (plan/41): the caller must not book it as a machine. */
  remote?: string;
}

/**
 * The EMPTY result — ONE single source for its shape.
 *
 * 🔴 Why a function and not typed by hand at each place: add a field to `SyncOutcome`
 * and forget one construction site, and either it breaks at compile time (lucky), or it returns a counter set missing a field that
 * the surface reads as `0` (unlucky) — the same lesson *"adding a field to a state = walk ALL
 * the paths that return it"* already paid for in `plan/14`. Now there is only one path.
 */
export function emptyOutcome(error?: string): SyncOutcome {
  return {
    peerDeviceId: null,
    sentBlocks: 0,
    receivedBlocks: 0,
    bytesSent: 0,
    sentFiles: 0,
    receivedFiles: 0,
    appliedFiles: 0,
    queuedFiles: 0,
    filesLeft: 0,
    ...(error ? { error } : {}),
  };
}

/**
 * What the session needs to run the mirror layer. Injected rather than calling `mirrorstate` directly from here:
 * the session is the WIRE layer, it must not own the decision *apply or ask* — that decision lives in
 * one single place (`mirrorstate.receiveFile`), and being injectable is the condition for the gate to run
 * the session over loopback without touching the real store.
 */
export interface MirrorHooks {
  /** Inventory of THIS MACHINE. Absent ⇒ the session does not run the mirror phase. */
  inventory: () => MirrorEntry[];
  /** The PEER's declared inventory (`mfiles`) — kept for the full convergence check of §9.2 ①. */
  declared?: (peerId: string, entries: MirrorEntry[]) => void;
  /**
   * Bytes of ONE entry in the inventory. `null` = could not read (file just vanished, permissions, …)
   * ⇒ skip one file, do not kill the whole run.
   *
   * 🔴 **The session must NOT resolve paths by itself.** The first version called `mirrorRoots()` directly here, so
   * the inventory went through the INJECTED root while the read went through the DEFAULT root — two sources of truth for
   * the same question *"where does this file live"*. The gate caught it on the very first run: the fake machine declared one
   * of its files but carried the content of the SAME-NAMED file in the real repo. On a production machine the two
   * roots coincide so this bug is **invisible forever** — exactly the class of bug a gate must catch for us.
   */
  read: (area: MirrorArea, rel: string) => Buffer | null;
  /**
   * Handle a file just received. Returns whether it was written directly or queued.
   *
   * Takes `peerId` as a parameter rather than hard-wiring it into the hook: ONE hook set serves every session,
   * including LISTEN runs where we do not know in advance who will call. The session knows the other side's fingerprint
   * from the certificate-reading step, before even the first message, so it can always pass it.
   */
  receive: (peerId: string, area: MirrorArea, rel: string, body: Buffer) => { applied: boolean; queued: boolean; error?: string; verdict?: string };
  /** May this machine PUSH to that machine — `false` on the target side of a one-way pair (§9.2). */
  mayPush: (peerId: string) => boolean;
  /**
   * What this machine has RECEIVED but is still waiting for a person to approve — declared so the other side stops resending.
   * Absent ⇒ not declared, and the other side behaves exactly like the old version. See `MirrorPendingEntry`.
   */
  pending?: (peerId: string) => Array<{ area: string; rel: string; hash: string }>;
  /**
   * Both sides HAVE MATCHED at this hash (the other machine's inventory = this machine's file) ⇒ write the `base` mark.
   * Without it the mark was only written on the RECEIVING side, and the sender kept the old mark forever — on the next run its
   * OWN version coming back was read as "the other machine edited it" and asked again (user 25/09).
   */
  converged?: (peerId: string, area: MirrorArea, rel: string, hash: string) => void;
  /** This machine just CARRIED this version out — that version coming back is our own, not new work. */
  sent?: (peerId: string, area: MirrorArea, rel: string, hash: string) => void;
}

/**
 * The data side of a session, injected: the session is the WIRE layer and never opens the db itself (the daemon runs the
 * db work off its event loop - `p2pio.ts`; the gate drives a fake).
 */
export interface BlockIO {
  /** The blocks this machine owes `peerId` now - made fresh from the db, never stored. */
  outgoing: (peerId: string) => Promise<Array<{ id: string; bytes: number; read: () => Promise<Buffer> }>>;
  /** `peerId` merged block `id` - move its mark past it. */
  acked: (peerId: string, id: string) => Promise<void>;
  /**
   * Block `id` got no ack. `refused`: `peerId` could not merge it (nack, or too big to travel) - forget it, the mark stays.
   * `link`: the round ended before its answer - the peer may still be merging it, so the next round offers the SAME block.
   */
  dropped: (peerId: string, id: string, why?: "refused" | "link") => void;
  /** A block from `peerId`: resolves once it is merged into this machine's db, rejects when it cannot be. */
  incoming: (peerId: string, id: string, bytes: Buffer) => Promise<void>;
}

/** One UI call, as a phone makes it and as it is forwarded between machines (plan/41 §6a · §6f). */
export interface UiCall {
  method: string;
  path: string;
  body?: Buffer;
  type?: string;
}
export interface UiReply {
  status: number;
  type: string;
  body: Buffer;
}
export interface ForwardHub {
  /** A live link to `host` can carry calls; returns the unregister. */
  register: (host: string, call: (r: UiCall) => Promise<UiReply>) => () => void;
  /** Run a call another machine forwarded here (its phone asked for THIS machine). */
  serve: (r: UiCall) => Promise<UiReply>;
}

export interface SessionOptions {
  blocks: BlockIO;
  identity: ChannelIdentity;
  shareKey: string;
  appVersion: string;
  /** IDs allowed to talk. Empty ⇒ REFUSE all (never open by default). */
  allowedPeers: string[];
  /**
   * CALLER side: the user just typed an address to connect to an UNKNOWN machine ⇒ ask to be accepted after proving
   * the same key. Not set ⇒ the session only talks to machines already in the ledger.
   */
  wantPair?: boolean;
  /**
   * LISTENER side: write the fingerprint of the machine that just proved the same key into the ledger, return `true` if accepted.
   *
   * 🔄 **PAIRING CODE dropped (user settled 2026-09-20).** This used to be `acceptPair(code, peerId)` and an unknown
   * machine had to read out an extra 6-digit code. Re-measuring the handshake order, the code came AFTER the step proving the same
   * `share.key` — and that key can already decrypt the WHOLE store, so the code guarded a door that sat behind a door
   * far stronger than it. The user's exact words: *"now that we use IP, just one mechanism to enter the IP, why also enter a code
   * and make it messier"*. Dropping the code loses NO real layer of protection, and gives back constitution article 16 item 9
   * (*automatic — the user does not have to remember to click anything*).
   */
  acceptPeer?: (peerDeviceId: string) => boolean;
  /** CALLER side: the other machine accepted, here is its fingerprint — write it down so next time no address needs typing.*/
  onPaired?: (peerDeviceId: string) => void;
  /**
   * SILENCE cap of a session — how long with NO byte passing before it counts as hung. Only runs AFTER
   * the handshake is done. This is NOT a total time cap: while the session still carries cargo it stays alive (see
   * the clock in `runSession`).
   */
  timeoutMs?: number;
  /**
   * Cap for CONNECT + HANDSHAKE (`connectToPeer`). Unlike `timeoutMs`: that one guards the SESSION, this one guards
   * the stretch BEFORE the session — the only stretch where an address swallowing packets hangs forever.
   */
  connectTimeoutMs?: number;
  /**
   * Report things that happen IN the session that are not errors — e.g. a block being skipped.
   *
   * Without this hole every silent decision of the session is invisible, and two machines drift one block apart
   * with neither side knowing.
   */
  log?: (m: string) => void;
  /**
   * The FOLDER MIRROR layer (plan/24 §9). Absent ⇒ the session runs exactly as before, carrying blocks only.
   *
   * Absent also means we **do not declare** `mirror` in `hello`, so the other machine knows right away
   * not to wait for our `mdone` — the same rule as the old version, just a different reason.
   */
  mirror?: MirrorHooks;
  /**
   * PERMANENT LINK — the session does NOT close after one sync round.
   *
   * 🔴 User settled 2026-09-24: *"it must always be connected and reconnect automatically even when the network changes, the session must not
   * end, unless I click unpair"*. With this flag on, `runSession`'s promise only settles when **the wire breaks**,
   * while each sync round reports through `onRound`. Default OFF: every old caller waits for one round and then
   * moves on, changing that promise's semantics would hang them all.
   */
  persistent?: boolean;
  /**
   * Each finished sync round reports here (permanent mode only). A SNAPSHOT, not a live reference.
   *
   * The name has the `Sync` prefix because `onRound` already has an owner in the hole-punching layer, with a COMPLETELY DIFFERENT meaning (packet firing round).
   * Two concepts with the same name in one contract is a place for misreading — the compiler caught it
   * this time, but it only caught it because the two types differ.
   */
  onSyncRound?: (r: SyncOutcome) => void;
  /**
   * Handshake DONE (same key, already known) — the link is ALIVE, even though no round has closed its books yet.
   *
   * 🔴 Why `onSyncRound` cannot replace it: the first round between two machines can carry 800 MB over a
   * public relay — many minutes. All that time the machine card would still say *"reconnecting"* if the state only
   * changed when a whole round finished. Measured 2026-09-25: a relay session shook hands at 16:31:38, had sent blocks and files,
   * yet the card lied until the log was inspected. "Connected" must mean *the pipe is open*, not *has converged*.
   */
  onOpen?: (peerDeviceId: string) => void;
  /** Our machine name, declared in `hello`. */
  hostName?: string;
  /**
   * Agent mail (plan/40). Absent => no `mail` capability in `hello` and no letter is carried. Letters go once both sides
   * proved the same key and know each other, independent of the block round: a letter never waits for a sync to close.
   */
  mail?: MailHooks;
  /**
   * Paired phones this side accepts (plan/41 §4), listener only. Present => a stranger may speak up to its `hello`; one that
   * says `role: "remote"` with a paired phone name proves itself with THAT phone's token and gets a mail-only session.
   * Absent => strangers are refused right after TLS, as before.
   */
  remotes?: {
    tokenFor: (phoneName: string) => string | null;
    host: string;
    /** Run one UI API call on this machine's own daemon (plan/41 §6a). Absent = the phone gets mail only. */
    request?: (r: UiCall & { host?: string }) => Promise<UiReply>;
    /** The phone's settings blob: read, and keep when `data` is given (plan/41 §6c). */
    prefs?: (phoneName: string, data?: string) => string | null;
  };
  /**
   * Phone calls forwarded between machines (plan/41 §6f). A live machine-to-machine link registers itself here under the
   * other machine's host name (so a phone linked to THIS machine reaches that one through it), and `serve` runs a call the
   * other machine forwarded to us.
   */
  forward?: ForwardHub;
  /** The other machine declared its name in `hello` ⇒ write it to the ledger. */
  onPeerName?: (peerDeviceId: string, name: string) => void;
  /**
   * Hand the caller a KICK: calling it opens the next sync round AT ONCE, without waiting for `ROUND_GAP_MS`.
   *
   * 🔴 Why it is needed: the *Sync now* button used to build a NEW connection session from scratch (probe addresses →
   * direct call → relay) while the permanent link was already there — measured 2026-09-25: no answer after
   * **90 seconds**, the button did not spin, the user read it as "button broken". With the link alive the right thing
   * is one `have` frame on that very pipe — a few milliseconds.
   * Returns `true` if a round was opened (or one is already running), `false` if the pipe is dead.
   */
  onKick?: (kick: () => boolean) => void;
  /** How long silent before firing a heartbeat. Default `PING_IDLE_MS` — the gate lowers it to a few hundred ms to inspect quickly. */
  pingIdleMs?: number;
  /** How long hearing nothing before counting it as broken (permanent mode only). Default `LINK_DEAD_MS`. */
  linkDeadMs?: number;
  /** How far apart to open the next sync round (permanent mode only). */
  roundGapMs?: number;
  /** A stuck round ends the session after this long. Default `STUCK_ROUND_MS`; tests shorten it. */
  stuckRoundMs?: number;
  /** A round still open this long after both "done"s of the other machine landed is called stuck. Default `STUCK_SAY_MS`. */
  stuckSayMs?: number;
  /**
   * The DISCONNECT HANDLE of the permanent link — and the ONLY path for the user to cut it.
   *
   * 🔴 User settled 2026-09-24: the link *"must not end the session, unless I click unpair"*. The second half is a
   * requirement on a par with the first: a link that never expires on its own yet has NO way to
   * cut it means `unpair` only erases the name in the ledger, while the pipe keeps running and carrying content —
   * the user clicks remove yet the two machines still sync, exactly the worst class of silent failure.
   */
  stop?: AbortSignal;
}

const DEFAULT_TIMEOUT_MS = 120_000;
let sessionSeq = 0;

/** How long silent before sending a heartbeat. See `PingMessage` for why the heartbeat is mandatory. */
export const PING_IDLE_MS = 20_000;
/** How often an open link looks at the outbox (plan/40 §6 ③: a letter must reach the other inbox within seconds). */
export const MAIL_SCAN_MS = 3_000;
/** A letter sent on this link with no `mailack` yet is offered again after this; the receiver keeps one copy by id. */
export const MAIL_RESEND_MS = 60_000;
/**
 * How long hearing nothing before counting it as BROKEN.
 *
 * Must be a MULTIPLE of `PING_IDLE_MS`, not a round number: set them close and one heartbeat dropped by a network
 * glitch wrongly cuts a live link. Three beats leave room for two drops in a row.
 */
export const LINK_DEAD_MS = PING_IDLE_MS * 3;
/**
 * How far apart to open the next sync round on an existing link.
 *
 * No need to be dense: the `have` frame only says *"here is what I have"*, once converged the next round carries 0 blocks
 * / 0 files and stops at once. Too sparse and a change just written has to wait; too dense means rescanning the whole
 * inventory (5,559 files, ~1.6 seconds of disk reading) over and over while most rounds buy nothing.
 */
export const ROUND_GAP_MS = 30_000;
/** A round stuck this long after saying so ends the session (see `stuckTimer`). */
export const STUCK_ROUND_MS = 10 * 60_000;
/**
 * Grace before a round is called stuck. The two machines' rounds run half a beat apart: the other side's "done" lands
 * while this side's own is a round gap (30 s) away, and the round then closes normally. Saying "stuck" at once wrote
 * 29,971 false lines into the laptop's daemon.log (measured 21/11, two a minute for weeks).
 */
export const STUCK_SAY_MS = 3 * 60_000;

/**
 * Is it time to send a heartbeat — silent past `PING_IDLE_MS` since the LAST time a byte passed.
 *
 * Kept pure so the gate can inspect the rule without two machines and without sitting through twenty seconds.
 */
export function keepaliveDue(now: number, lastTraffic: number, idleMs = PING_IDLE_MS): boolean {
  return now - lastTraffic >= idleMs;
}

/**
 * Is the link DEAD — only when the other machine answers nothing for the whole `LINK_DEAD_MS`.
 *
 * 🔴 This replaces the old "session timeout" cap, and differs from it in nature, not in the number. The old
 * cap counted from the HANDSHAKE, so it chopped even a session carrying cargo: really measured 24/09 between two machines on different networks,
 * the inventory was **5,559 files / 829.8 MB** over a public relay — that part alone needs many MINUTES on the wire,
 * so every round died midway, `mdone` did not pass, neither side closed its books, and the machine card said
 * *"cannot connect"* while files were still flowing.
 *
 * The new rule counts from the LAST time the other machine was heard. A busy link keeps moving that mark ⇒ it never
 * hits the cap. An idle link has the heartbeat move it ⇒ it does not hit either. Only a machine that is really gone hits it
 * — so it guards EXACTLY the illness the old cap meant to guard (`plan/24 §6f`: session hung because the other end went silent), and guards it
 * MORE TIGHTLY: a real death shows within a minute, not after the two minutes of a healthy session.
 */
export function linkDead(now: number, lastHeard: number, deadMs = LINK_DEAD_MS): boolean {
  return now - lastHeard > deadMs;
}

/**
 * Write ONE frame then WAIT for the pipe to drain if the buffer is full.
 *
 * 🔴 Why the mirror layer must write through here and not call `sock.write` directly:
 *
 * `write()` returns **immediately** even when the bytes are still sitting in the process buffer — it only
 * returns `false` to SIGNAL it is full, and the previous version had no one reading that `false`. Measured consequence on two
 * real machines over relay (24/09): the carry loop queued all **4,586 files / ~800 MB** into the pipe in **6 seconds**
 * then declared "all sent". But the real wire only flows a few MB per second, so the other machine was still swallowing
 * the body of file number several hundred when we had used up 120 seconds — it had not read up to the `mdone` frame so it could not close
 * its books, and every session died at EXACTLY the cap with the line *"session timed out"*.
 *
 * In other words: the `mirrorBudgetMs` budget was right, but it was pressing the WRONG CLOCK — measuring
 * *listing* time (6 seconds) instead of time *on the wire* (many minutes). Waiting for the pipe to drain makes those two clocks
 * one, and only then does "carry what fits in one round" mean anything.
 *
 * `close`/`error` also unlock, not just `drain`: the wire breaking during the wait while only listening for `drain`
 * hangs forever on a promise no one calls — the session dies but the carry loop never knows.
 */
export function writeFlow(
  sock: {
    write(b: Buffer): boolean;
    once(e: string, f: () => void): unknown;
    off(e: string, f: () => void): unknown;
  },
  buf: Buffer,
): Promise<void> {
  if (sock.write(buf)) return Promise.resolve();
  return new Promise<void>((res) => {
    const go = (): void => {
      sock.off("drain", go);
      sock.off("close", go);
      sock.off("error", go);
      res();
    };
    sock.once("drain", go);
    sock.once("close", go);
    sock.once("error", go);
  });
}

/**
 * How much of a session's time is given to the MIRROR layer.
 *
 * Half the silence cap: the other half is breathing room for both sides' `mdone` to pass, for the block layer to finish
 * its part, and for the receiver to write the last files to disk.
 *
 * ⚠ Since the session cap became a SILENCE cap, this budget is NO longer "the part allowed before
 * being chopped" — a session that is carrying is no longer chopped. It is now *"how much to carry before CLOSING THE BOOKS on a
 * round"*: each session a part that fits, `mdone` passes, the receiver's queue moves forward, the next round's
 * `have` frame says by itself what is still missing. A giant session that never closes its books leaves the receiver unable to approve
 * anything — that is what this budget is guarding.
 *
 * Split into a PURE function so the gate can inspect the rule without two machines and without waiting two minutes.
 */
export function mirrorBudgetMs(sessionTimeoutMs: number): number {
  return Math.max(5_000, Math.floor(sessionTimeoutMs / 2));
}

/** Key of a file on the wire. Entry + path, never an absolute path. */
const fileKey = (area: string, rel: string): string => `${area}/${rel}`;

/** Valid entries. Built FROM the list of `mirror.ts` — typing it by hand a second time lets the two places drift apart. */
const MIRROR_AREA_SET: ReadonlySet<string> = new Set<string>(MIRROR_AREAS);

/** Drive a session over a socket that has finished the TLS handshake. Shared by both the caller and the listener. */
function runSession(sock: TLSSocket, o: SessionOptions, initiator: boolean): Promise<SyncOutcome> {
  return new Promise((resolve) => {
    const out: SyncOutcome = emptyOutcome();
    let settled = false;
    const myNonce = newNonce();
    let peerNonce = "";
    let proofOk = false;
    /** We have SENT a pairing request and are waiting for the answer — see the `have` branch for why this must be remembered. */
    let pairAsked = false;
    let sentDone = false;
    let gotDone = false;
    /** Blocks received and not yet handed to the merge (in order). */
    const pending: Array<{ id: string; bytes: Buffer }> = [];
    /** Id announced by the last `blk`: the next `FRAME_BLOCK` is that block. */
    let pendingBlockId: string | null = null;
    /** Blocks I sent that the peer has not answered (`ack` / `nack`) - the round stays open while any is out. */
    const awaiting = new Set<string>();
    /** Blocks I received that are still merging into my db - their `ack` goes when the merge ends. */
    let merging = 0;

    // ── MIRROR layer (plan/24 §9) — its own books, its own ending ──────────────────────────
    /** Did the other machine declare it knows mirror. No `hello` received yet ⇒ not known yet ⇒ nothing sent yet. */
    let peerMirror = false;
    let mSentDone = false;
    let mGotDone = false;
    /** Timer to open the next round on the permanent link — see `tryFinish`. */
    let roundTimer: ReturnType<typeof setTimeout> | null = null;
    /** A kick landed mid-round ⇒ the next round opens the moment this one closes (see `onKick`). */
    let kickPending = false;
    /** Have we said "round not closed" for this round yet — one line per round, not a cry per frame. */
    let stuckSaid = false;
    /**
     * A round that said it is stuck and still has not closed after this long ends the session: the link reconnects and opens a
     * fresh round, and unanswered blocks stay in flight. Without it a round waiting on one flag (a mirror file stuck on a slow
     * relay, a merge report lost) held the live link idle for good (2026-10-25: 25 minutes with no round on either machine).
     */
    let stuckTimer: ReturnType<typeof setTimeout> | null = null;
    /** Session number within the process — two parallel sessions with the SAME machine can only be told apart by this number. */
    const sid = ++sessionSeq;
    let peerVersion = "?";
    /** Number of rounds closed on this session — the detailed log only prints at round 0 so it does not flood. */
    let roundNo = 0;
    /** Header of the upcoming `FRAME_FILE` frame. The bytes do not say which path they belong to. */
    let pendingFile: { area: MirrorArea; rel: string; hash: string; size: number } | null = null;
    /** Does our mirror layer run in this session — BOTH ends must know it. */
    const mirrorOn = (): boolean => Boolean(o.mirror) && peerMirror;

    // ── Agent MAIL (plan/40) - its own ledger, never part of a round ──────────────────────────────
    let peerMail = false;
    let peerName = "";
    /** Letters sent on this link and not acked yet -> when. Re-offered after MAIL_RESEND_MS; a new link starts empty. */
    const mailInFlight = new Map<string, number>();
    let lastMailScan = 0;
    const mailOn = (): boolean => Boolean(o.mail) && peerMail && Boolean(peerName);
    // ── Phone calls forwarded over THIS machine-to-machine link (plan/41 §6f) ─────────────────────────────────────────
    let forwardOff: (() => void) | null = null;
    const xPending = new Map<string, (r: UiReply) => void>();
    let xSeq = 0;
    const offerForward = (): void => {
      if (forwardOff || remote || !o.forward || !peerName || !proofOk || !paired) return;
      forwardOff = o.forward.register(peerName, (r) =>
        new Promise<UiReply>((resolve) => {
          if (settled) return resolve({ status: 502, type: "text/plain", body: Buffer.from("link closed") });
          const id = `x${++xSeq}`;
          const timer = setTimeout(() => {
            xPending.delete(id);
            resolve({ status: 504, type: "text/plain", body: Buffer.from(`${peerName} did not answer in 60 s`) });
          }, 60_000);
          timer.unref?.();
          xPending.set(id, (v) => {
            clearTimeout(timer);
            resolve(v);
          });
          send(encodeJson({ t: "xreq", id, method: r.method === "POST" ? "POST" : "GET", path: r.path, ...(r.body?.length ? { body: r.body.toString("base64") } : {}), ...(r.type ? { type: r.type } : {}) }));
        }),
      );
    };
    const flushMail = (): void => {
      offerForward();
      if (!mailOn() || !proofOk || !paired) return;
      lastMailScan = Date.now();
      let owed: ReturnType<MailHooks["outgoing"]>;
      try {
        owed = o.mail?.outgoing(peerName) ?? [];
      } catch (e) {
        o.log?.(`[channel] mail: could not read the outbox (${e instanceof Error ? e.message : String(e)}) - next tick`);
        return;
      }
      for (const env of owed) {
        const at = mailInFlight.get(env.id);
        if (at !== undefined && Date.now() - at < MAIL_RESEND_MS) continue;
        mailInFlight.set(env.id, Date.now());
        send(encodeJson({ t: "mail", m: env }));
        o.log?.(`[channel] #${sid} mail ${env.id.slice(0, 8)} sent to ${peerName} (${env.to.repo})`);
      }
    };

    /**
     * Errors while RECEIVING a file: print the first few lines, GATHER the rest into one line at the end of the session.
     *
     * 🔴 Why it must be capped: errors here are almost never isolated — they are SYSTEMIC errors, so
     * one failed round fails the WHOLE inventory. Measured in a real case 24/09: the receiving side refused all **5,560**
     * files every round. One line per file is 5,560 lines every 30 minutes, drowning exactly the
     * log that `plan/24 §10.1` makes mandatory after hiding the console window. A flooded log
     * is a log no one reads — the same doctrine *"a gate that cries all the time is a gate about to be ignored"*.
     *
     * Gathered by REASON, not by path: the reader needs to know *what illness* and *how many*, while
     * 5,560 paths say nothing more.
     */
    const RECV_ERR_SHOWN = 3;
    let idleShown = 0;
    const recvErrors = new Map<string, number>();
    let recvErrShown = 0;
    const noteRecvError = (area: string, rel: string, err: string): void => {
      recvErrors.set(err, (recvErrors.get(err) ?? 0) + 1);
      if (recvErrShown++ < RECV_ERR_SHOWN) o.log?.(`[channel] mirror: ${area}/${rel} — ${err}`);
    };
    const flushRecvErrors = (): void => {
      let total = 0;
      for (const n of recvErrors.values()) total += n;
      if (total <= RECV_ERR_SHOWN) return;
      const parts = [...recvErrors].map(([why, n]) => `${n}× ${why}`).join(" · ");
      o.log?.(`[channel] mirror: không nhận được ${total} file — ${parts}`);
    };

    /**
     * 🔴 `end()` to FLUSH the rest, `destroy()` only on FAILURE.
     *
     * A real bug caught while building the gate: the first version called `end()` then `destroy()` on the very next
     * line. `destroy()` **discards writes not yet flushed**, so the other side lost exactly the blocks
     * just queued into the buffer — showing up as `block join missed (saw 0 blocks, expected 1)`.
     * The healthy path must let `end()` finish its work; only the error/timeout case cuts hard.
     */
    const finish = (error?: string): void => {
      if (settled) return;
      settled = true;
      if (error) out.error = error;
      // unanswered blocks stay in flight: the mark did not move, and the next session offers the same blocks again
      for (const id of awaiting) o.blocks.dropped(peerId ?? "", id, "link");
      awaiting.clear();
      clearInterval(timer);
      if (roundTimer) clearTimeout(roundTimer);
      if (stuckTimer) clearTimeout(stuckTimer);
      forwardOff?.();
      for (const done of xPending.values()) done({ status: 502, type: "text/plain", body: Buffer.from("link closed") });
      xPending.clear();
      try {
        if (error) sock.destroy();
        else sock.end();
      } catch {
        /* closing works, fine; if not, never mind */
      }
      resolve(out);
    };

    /**
     * 🔴 The session cap is a SILENCE cap, NOT a total time cap.
     *
     * The previous version set a timer once from the handshake and chopped when time was up — meaning it **killed a session
     * carrying cargo**. Really measured 24/09 between two machines on different networks: the inventory was **5,559 files / 829.8 MB**,
     * and a public relay flows a few MB per second ⇒ the `files/` part alone needs many MINUTES on the wire. The
     * 120-second cap was never reachable, so every round died midway with exactly one line *"session timed
     * out"*, `mdone` did not pass, neither side closed its books — and the machine card said *"cannot connect"*
     * while files were still flowing. The user said plainly where it was wrong: *"a connection should just stay connected,
     * why does the session expire"*.
     *
     * That cap was born to guard a **session HUNG because the other end went silent** (`§6f`) — and the silence cap guards exactly that illness,
     * guards it MORE TIGHTLY: a really dead session dies as soon as it goes silent, not after two minutes; a session
     * that is running lives as long as it runs. The mark moves whenever REAL bytes pass: a frame comes in
     * (the other machine is alive) or the pipe just drained (our bytes just left the machine).
     */
    let lastHeard = Date.now();
    const bump = (): void => {
      lastHeard = Date.now();
    };
    /**
     * PERMANENT link: does not close after one round, lives until the wire breaks or the user unpairs.
     *
     * Only turned on for the link-management layer. Every old caller (`channel sync`, a click, hole punching) still gets
     * exactly the ONE-ROUND promise as before — changing that promise's semantics would hang every caller.
     */
    const persistent = o.persistent === true;
    const idleMs = o.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const pingMs = o.pingIdleMs ?? PING_IDLE_MS;
    const deadMs = persistent ? (o.linkDeadMs ?? LINK_DEAD_MS) : idleMs;
    // Inspection beat: dense enough that a small cap (the gate uses a few hundred ms) is still right, sparse enough that the real cap does not
    // wake the process hundreds of times.
    const tickMs = Math.min(5_000, Math.max(50, Math.floor(Math.min(pingMs, deadMs) / 4)));
    let lastPingAt = 0;
    const timer = setInterval(() => {
      const now = Date.now();
      if (linkDead(now, lastHeard, deadMs)) return finish(persistent ? "máy kia mất tín hiệu" : "máy kia im quá lâu");
      // a letter queued while the link is open goes within one scan (the CLI writes the outbox in another process)
      if (now - lastMailScan >= MAIL_SCAN_MS) flushMail();
      // The heartbeat only means something on a permanent link. A one-shot round already has work to do; firing
      // extra beats into it adds frames that buy nothing.
      // A one-shot round pings too while it waits on answers: the peer may merge a large block for minutes, silently.
      if (!proofOk || (!persistent && awaiting.size === 0 && merging === 0)) return;
      if (keepaliveDue(now, Math.max(lastHeard, lastPingAt), pingMs)) {
        lastPingAt = now;
        try {
          send(encodeJson({ t: "ping" }));
        } catch {
          /* write failed ⇒ the dead clock will take care of it, do not throw inside a timer */
        }
      }
    }, tickMs);
    // The clock must NOT keep the process alive: the pipe already does, and a leftover permanent link
    // would make this timer alone enough to stop the process from ever exiting (caught by the gate —
    // the test cluster hung forever instead of going red).
    timer.unref?.();
    // DISCONNECT on request — `unpair` goes through exactly this path. Already disconnected before the session runs ⇒
    // cut at once, do not open a link we know for sure no one wants.
    if (o.stop) {
      // The caller says WHY on the signal (`dropLink(id, reason)`). A bare `abort()` sets a DOMException
      // as the reason, so only a string counts; anything else keeps the old default.
      const stop = o.stop;
      const why = (): string => (typeof stop.reason === "string" ? stop.reason : "người dùng ngắt liên kết");
      if (stop.aborted) return finish(why());
      stop.addEventListener("abort", () => finish(why()), { once: true });
    }

    // ① The other side's fingerprint — computed OURSELVES, not left to a CA to judge.
    const peerId = peerDeviceId(sock.getPeerCertificate()?.raw);
    out.peerDeviceId = peerId;
    if (!peerId) return finish("đối phương không xuất trình chứng chỉ");
    // An unknown machine can only go on while this side HAS the pairing window OPEN — and must still pass the same-key proof
    // before being written into the ledger. No window ⇒ refuse just as before.
    const known = o.allowedPeers.some((a) => sameDeviceId(a, peerId));
    // BOTH ENDS must loosen: the LISTENER while the pairing window is open, the CALLER while holding the pairing code. The first version only
    // loosened the listener, so the first pairing run died right at the calling machine — its list was still empty.
    const pairing = !known && (typeof o.acceptPeer === "function" || Boolean(o.wantPair));
    // A paired phone has no fingerprint on file (its pairing code carries only a token), so a stranger is heard up to its
    // `hello` when this side accepts phones; a hello that is not a phone's ends the session there (see `hello`).
    const mayBeRemote = !known && !initiator && Boolean(o.remotes);
    if (!known && !pairing && !mayBeRemote) {
      return finish(`máy lạ, chưa ghép đôi: ${peerId}`);
    }
    let paired = known;
    /** The phone's name once its hello said `role: "remote"`; its token keys the proof. */
    let remote: string | null = null;
    let remoteToken = "";
    const REMOTE_FRAMES = new Set(["hello", "proof", "mail", "mailack", "ping", "pong", "req", "prefs"]);

    const send = (buf: Buffer): void => {
      out.bytesSent += buf.length;
      sock.write(buf);
    };
    /** Write WITH WAITING FOR THE PIPE TO DRAIN — only the mirror layer uses it, since only it carries hundreds of MB (see `writeFlow`). */
    const sendFlow = async (buf: Buffer): Promise<void> => {
      out.bytesSent += buf.length;
      await writeFlow(sock, buf);
      bump(); // the pipe just finished taking this frame ⇒ the session IS running, not hung
    };

    /**
     * Only declare the store after the proof matches — say nothing to a machine that has not proved the same key.
     *
     * The FILE inventory goes AT THE SAME TIME as the block inventory, not queued after: the two layers are independent, and
     * chaining them only lets a slow layer hold the other back for nothing.
     */
    const sendHave = (): void => {
      send(encodeJson({ t: "have" }));
      sendMirrorInventory();
    };

    const sendMirrorInventory = (): void => {
      if (!mirrorOn()) return;
      let entries: MirrorEntry[];
      try {
        entries = o.mirror?.inventory() ?? [];
      } catch (e) {
        // A failed scan must NOT kill the block-carrying round — the mirror layer is an EXTRA layer (constitution article 9).
        o.log?.(`[channel] mirror: quét thư mục thất bại (${e instanceof Error ? e.message : "?"}) — bỏ pha mirror lượt này`);
        send(encodeJson({ t: "mdone", sent: 0 }));
        mSentDone = true;
        return;
      }
      // Also declare what is WAITING FOR APPROVAL: otherwise the other side sees us as "still missing" and carries it again every
      // round — harmless at a 30-minute beat, but the permanent link runs a round every 30 seconds.
      let pending: Array<{ a: string; p: string; h: string }> = [];
      try {
        pending = (o.mirror?.pending?.(peerId ?? "") ?? []).map((q) => ({ a: q.area, p: q.rel, h: q.hash }));
      } catch {
        /* reading the queue failed ⇒ declare less, at worst something is carried twice — must not kill the mirror phase */
      }
      send(
        encodeJson({
          t: "mfiles",
          entries: entries.map((e) => ({ a: e.area, p: e.rel, ...(e.hash ? { h: e.hash } : {}), s: e.size })),
          ...(pending.length ? { pending } : {}),
        }),
      );
    };

    const onControl = (m: ControlMessage): void => {
      // a phone gets mail and keepalive, nothing that reads or writes the GM
      if (remote && !REMOTE_FRAMES.has(m.t)) return finish(`phone ${remote} sent a frame it may not (${m.t})`);
      if (m.t === "hello" && (m as { role?: unknown }).role === "remote") {
        const name = typeof m.name === "string" ? m.name.slice(0, 32) : "";
        const token = name && o.remotes ? o.remotes.tokenFor(name) : null;
        if (initiator || !token) return finish(`phone "${name || "?"}" is not paired with this machine`);
        remote = name;
        remoteToken = token;
        out.remote = name;
        peerNonce = m.nonce;
        peerVersion = typeof m.appVersion === "string" && m.appVersion ? m.appVersion.slice(0, 20) : "?";
        peerMail = true;
        peerName = phoneHost(name);
        send(encodeJson({ t: "proof", hmac: computeProof(remoteToken, peerNonce, myNonce) }));
        return;
      }
      if (m.t === "hello" && mayBeRemote && !pairing) return finish(`máy lạ, chưa ghép đôi: ${peerId}`);
      if ((m.t === "req" || m.t === "prefs") && !(remote && proofOk)) return finish(`${m.t} before a phone proved its token`);
      if (m.t === "req") {
        const id = String(m.id ?? "").slice(0, 64);
        const reply = (status: number, type: string, body: Buffer): void => {
          if (!settled) send(encodeJson({ t: "res", id, status, type, body: body.toString("base64") }));
        };
        if (!o.remotes?.request) return reply(501, "text/plain", Buffer.from("this machine serves mail only"));
        o.remotes
          .request({
            method: m.method,
            path: String(m.path ?? ""),
            ...(m.body ? { body: Buffer.from(m.body, "base64") } : {}),
            ...(m.type ? { type: m.type } : {}),
            ...(typeof m.host === "string" && m.host ? { host: m.host.slice(0, 64) } : {}),
          })
          .then((r) => reply(r.status, r.type, r.body))
          .catch((e) => reply(502, "text/plain", Buffer.from(e instanceof Error ? e.message : String(e))));
        return;
      }
      // a phone call the other MACHINE forwards to us (plan/41 §6f) - machines only, after the share-key proof
      if (m.t === "xreq" || m.t === "xres") {
        if (remote || !proofOk || !paired) return finish(`${m.t} before the machine proved the same key`);
        if (m.t === "xres") {
          xPending.get(m.id)?.({ status: m.status, type: m.type, body: Buffer.from(m.body ?? "", "base64") });
          xPending.delete(m.id);
          return;
        }
        const id = String(m.id ?? "").slice(0, 64);
        const answer = (r: UiReply): void => {
          if (!settled) send(encodeJson({ t: "xres", id, status: r.status, type: r.type, body: r.body.toString("base64") }));
        };
        if (!o.forward) return answer({ status: 501, type: "text/plain", body: Buffer.from("this machine does not serve forwarded calls") });
        o.forward
          .serve({ method: m.method, path: String(m.path ?? ""), ...(m.body ? { body: Buffer.from(m.body, "base64") } : {}), ...(m.type ? { type: m.type } : {}) })
          .then(answer)
          .catch((e) => answer({ status: 502, type: "text/plain", body: Buffer.from(e instanceof Error ? e.message : String(e)) }));
        return;
      }
      if (m.t === "prefs") {
        const held = o.remotes?.prefs?.(remote ?? "", typeof m.data === "string" ? m.data : undefined) ?? null;
        send(encodeJson({ t: "prefs", ...(held !== null ? { data: held } : {}) }));
        return;
      }
      if (m.t === "proof" && remote) {
        if (!proofMatches(computeProof(remoteToken, peerNonce, myNonce), m.hmac)) return finish(`phone ${remote}: wrong pairing token`);
        proofOk = true;
        paired = true;
        o.log?.(`[channel] #${sid} phone ${remote} connected (app ${peerVersion}) - mail only`);
        flushMail();
        return;
      }
      if (m.t === "hello") {
        peerNonce = m.nonce;
        peerVersion = typeof m.appVersion === "string" && m.appVersion ? m.appVersion.slice(0, 20) : "?";
        if (typeof m.name === "string" && m.name && peerId) o.onPeerName?.(peerId, m.name);
        // Before any proof or block: a peer on the old stored-block channel would wait for block ids that never come.
        if ((m.proto ?? 1) !== P2P_PROTO) {
          return finish(`the other machine runs sync protocol ${m.proto ?? 1} (app ${peerVersion}), this one ${P2P_PROTO} - update both machines to the same version`);
        }
        // Capabilities are declared BEFORE everything else, so by the time the store is declared we already know whether to run the
        // mirror phase. The old version had no such field ⇒ `undefined` ⇒ off, exactly as it should be.
        peerMirror = m.mirror === true;
        peerMail = m.mail === true;
        peerName = typeof m.name === "string" ? m.name.slice(0, 64) : "";
        const [a, b] = initiator ? [myNonce, peerNonce] : [peerNonce, myNonce];
        send(encodeJson({ t: "proof", hmac: computeProof(o.shareKey, a, b) }));
        return;
      }
      if (m.t === "proof") {
        if (!peerNonce) return finish("nhận bằng chứng trước khi có nonce");
        const [a, b] = initiator ? [myNonce, peerNonce] : [peerNonce, myNonce];
        if (!proofMatches(computeProof(o.shareKey, a, b), m.hmac)) {
          // Disconnect BEFORE carrying any byte — with a different key every block is useless.
          return finish("chìa share KHÁC nhau — hai máy không đọc được kho của nhau");
        }
        proofOk = true;
        // Known machine + same key ⇒ the link is ALIVE right here, without waiting for the first round to close its books.
        if (paired && persistent) {
          o.log?.(`[channel] phiên #${sid} với ${(peerId ?? "?").slice(0, 11)}… (bản ${peerVersion}) — ${initiator ? "ta gọi" : "máy kia gọi"}`);
        }
        if (paired) o.onOpen?.(peerId ?? "");
        if (paired) flushMail();
        if (paired && persistent) {
          o.onKick?.((): boolean => {
            if (settled) return false;
            // In the middle of a round ⇒ do not stack two rounds. But this round's `have` was declared BEFORE the block just closed (the continuous
            // send path, plan/24 §12) ⇒ remember the kick, once the round closes its books open the next round AT ONCE instead of sleeping `roundGapMs` (up to 30 s).
            if (!roundTimer) {
              kickPending = true;
              return true;
            }
            clearTimeout(roundTimer);
            roundTimer = null;
            try {
              sendHave();
            } catch {
              return false;
            }
            return true;
          });
        }
        // The CALLER is connecting to an unknown machine ⇒ ask to be accepted before declaring the store.
        //
        // 🔴 `acceptPeer` also counts as "ready to get acquainted", not just `wantPair`. Without that half
        // one side opens its door to unknown machines but NEVER asks by itself when it falls into the CALLER role — and
        // which role it gets is decided by which handshake wins first, i.e. **a coin toss**. Half the rounds
        // would die with `"declared the store before pairing"`: the other side declared its store because it already knew us, while
        // we were still waiting for a pairing request that we ourselves should have sent. The `unknown door` gate caught
        // this case on the very first run.
        //
        // `!paired` so no extra request is sent when the two sides already know each other.
        // `wantPair` keeps its old meaning — the user just typed an address so they are INTRODUCING THEMSELVES, and
        // we do not know whether the other side remembers us, so just ask. The `acceptPeer` half is the EXTRA part:
        // a side that opens its door to unknown machines must also know to ask by itself when it falls into the CALLER role.
        // 🔴 ONLY ask to pair when NOT yet acquainted. The previous version asked even when `wantPair` was on with an ALREADY known machine: it sent `pair`
        // INSTEAD of `have`, the listener answered `paired`, and the `paired` branch below saw it was already acquainted ⇒
        // `return` WITHOUT declaring the store. The listener waited for `have` forever, never sent `done`, the round never
        // closed its books. Measured on the spot 2026-09-25 by session number (`#1 we call` received the other machine's inventory
        // while the other machine did not receive ours; `#2 the other machine calls` the reverse). The link-keeping layer passes the fingerprint
        // as the address ⇒ `wantPair` always on ⇒ EVERY call of it got stuck. This is also the root of the `session timed
        // out` at second 120 all through 24/09 — a one-round session waiting for a `done` that never comes.
        if (initiator && !paired && (o.wantPair || typeof o.acceptPeer === "function")) {
          pairAsked = true;
          send(encodeJson({ t: "pair" }));
          return;
        }
        if (!paired) return; // LISTENER: wait for the request to be accepted, declare nothing yet
        sendHave();
        return;
      }
      if (m.t === "pair") {
        if (!proofOk) return finish("xin kết nối trước khi chứng minh cùng chìa");
        // Already acquainted ⇒ must still ANSWER. Skipping silently leaves the other side waiting for a line
        // that never comes; a request left unanswered is exactly a silent hang.
        if (paired) {
          send(encodeJson({ t: "paired", id: o.identity.deviceId }));
          return;
        }
        if (!o.acceptPeer || !peerId || !o.acceptPeer(peerId)) {
          return finish("máy này không nhận kết nối mới");
        }
        paired = true;
        send(encodeJson({ t: "paired", id: o.identity.deviceId }));
        sendHave();
        return;
      }
      if (m.t === "paired") {
        // CALLER: the other machine accepted. Write down its fingerprint and only then declare the store.
        if (!proofOk) return finish("nhận xác nhận ghép trước khi chứng minh cùng chìa");
        // Already paired ⇒ a second confirmation is redundant — declaring the store again would carry DUPLICATES.
        // Already acquainted yet still receiving `paired` (an old-version machine, or we asked needlessly) ⇒ must still DECLARE THE STORE if not yet
        // declared — a silent `return` here is exactly the other half of the bug above.
        if (paired) {
          if (pairAsked) sendHave();
          return;
        }
        paired = true;
        o.onPaired?.(m.id || peerId || "");
        sendHave();
        return;
      }
      if (m.t === "have") {
        if (persistent && roundNo === 0) o.log?.(`[channel] #${sid} round opened by the other machine`);
        // 🔴 The other machine OPENS A ROUND while we are waiting for the next round ⇒ JOIN that round at once. A round only closes its books
        // when BOTH sides have declared `have` (each side carries what the other lacks based on the `have` it received);
        // the kick (`onKick`) only makes ONE side declare, the other side still sleeps until `roundGapMs` — the gate caught exactly
        // this case: after the kick, the second round never closed its books. In the first round `roundTimer` is null so
        // no double declaration; if the two clocks fire at once the receiver sees `roundTimer` already null, so no either.
        if (persistent && roundTimer) {
          clearTimeout(roundTimer);
          roundTimer = null;
          sendHave();
        }
        // 🔴 Receiving `have` WHILE ASKING to pair = the other side ALREADY knew us. That is the
        // acceptance itself, just arriving by another path — and it arrives BEFORE our request because the other side
        // declares its store right after the key-proof step, waiting for no one.
        //
        // Without this branch the case *"we do not know it yet, it already knows us"* dies with the line
        // `"declared the store before pairing"` — and the CALLER/LISTENER role is decided by which handshake wins
        // first, so it fails like a COIN TOSS. The `unknown door` gate caught it on the very first run.
        //
        // `sendHave()` here is mandatory: without declaring our store the other side does not know what we
        // lack and **never carries anything back**, and the sync round becomes one-way with no one reporting it.
        if (!paired && proofOk) {
          if (pairAsked) {
            // We are asking to pair, and the other side declares its store ⇒ it already knew us. That IS the acceptance.
            paired = true;
            o.onPaired?.(peerId || "");
            sendHave();
          } else if (peerId && o.acceptPeer?.(peerId)) {
            // We are the LISTENER, we do not know it yet, but our door is `acceptPeer` and it has proved
            // the same key. This case is REAL and is the user's machine case: machine A's ledger was cleared when the pairing
            // mechanism changed (20/09) while B still remembered A ⇒ B saw no need to ask to pair, and A
            // had nothing to open the door with. Both sides were "right" by their own ledger and the session died silently.
            paired = true;
            sendHave();
          }
        }
        if (!paired) return finish("khai kho trước khi ghép đôi");
        if (!proofOk) return finish("khai kho trước khi chứng minh cùng chìa");
        void shipOwed();
        return;
      }
      if (m.t === "blk") {
        if (!proofOk || !paired) return finish("block announced before the peer proved the same key");
        pendingBlockId = typeof m.id === "string" && m.id ? m.id.slice(0, 64) : null;
        return;
      }
      if (m.t === "ack" || m.t === "nack") {
        if (!awaiting.delete(m.id)) return; // not ours, or answered twice
        if (m.t === "nack") {
          o.log?.(`[channel] #${sid} the other machine could not take block ${m.id.slice(0, 8)} (${m.why ?? "?"}) - sent again next round`);
          o.blocks.dropped(peerId ?? "", m.id, "refused");
          tryFinish();
          return;
        }
        o.blocks
          .acked(peerId ?? "", m.id)
          .catch((e) => o.log?.(`[channel] #${sid} could not record the ack of ${m.id.slice(0, 8)}: ${e instanceof Error ? e.message : String(e)} - sent again next round`))
          .finally(() => tryFinish());
        return;
      }
      // Heartbeat: answer AT ONCE, check nothing more. It touches no content so there is nothing to guard,
      // and `bump()` at the `data` level has already recorded that the other machine is alive before reaching here.
      if (m.t === "ping") {
        send(encodeJson({ t: "pong" }));
        return;
      }
      if (m.t === "pong") return;
      if (m.t === "mail") {
        if (!proofOk || !paired) return finish("mail sent before the peer proved the same key");
        const env = asEnvelope(m.m);
        const id = env?.id ?? (typeof (m.m as { id?: unknown })?.id === "string" ? String((m.m as { id: string }).id).slice(0, 64) : "");
        if (!env) {
          o.log?.(`[channel] #${sid} mail: dropped a malformed letter ${id.slice(0, 8)}`);
          if (id) send(encodeJson({ t: "mailack", id })); // acked so it is not offered for ever; it can never be read
          return;
        }
        // the token proves which phone this is: it may speak only as itself and only to this machine
        if (remote && (!sameMailHost(env.from.host, peerName) || !o.remotes || !sameMailHost(env.to.host, o.remotes.host))) {
          o.log?.(`[channel] #${sid} phone ${remote}: dropped letter ${id.slice(0, 8)} (from ${env.from.host} to ${env.to.host})`);
          send(encodeJson({ t: "mailack", id }));
          return;
        }
        try {
          o.mail?.receive(env, peerName || peerId || "?");
        } catch (e) {
          // not acked: the sender offers it again, the store may be free by then
          o.log?.(`[channel] #${sid} mail ${id.slice(0, 8)}: could not store it (${e instanceof Error ? e.message : String(e)}) - the other machine sends it again`);
          return;
        }
        o.log?.(`[channel] #${sid} mail ${id.slice(0, 8)} from ${env.from.host}/${env.from.repo} -> ${env.to.repo}`);
        send(encodeJson({ t: "mailack", id }));
        return;
      }
      if (m.t === "mailack") {
        if (typeof m.id !== "string") return;
        mailInFlight.delete(m.id);
        try {
          o.mail?.acked(m.id);
        } catch (e) {
          o.log?.(`[channel] #${sid} mail ${m.id.slice(0, 8)}: ack not recorded (${e instanceof Error ? e.message : String(e)}) - sent again, the receiver keeps one copy`);
        }
        return;
      }
      if (m.t === "done") {
        // Say both directions of `done`: a session hanging until timeout is almost always ONE side not
        // closing its books, and without these two lines there is no way to know which side.
        o.log?.(`[channel] #${sid} nhận "xong" từ máy kia (${m.sent ?? "?"} khối)`);
        gotDone = true;
        tryFinish();
        return;
      }
      if (m.t === "mfiles") {
        if (persistent && roundNo === 0) o.log?.(`[channel] #${sid} nhận kiểm kê tệp (${Array.isArray(m.entries) ? m.entries.length : "?"})`);
        if (!proofOk) return finish("khai thư mục trước khi chứng minh cùng chìa");
        if (!paired) return finish("khai thư mục trước khi ghép đôi");
        if (peerId && Array.isArray(m.entries) && o.mirror?.declared) {
          // Wire form is `{a, p, h, s}`; unknown areas are dropped the same way `mfile` drops them.
          o.mirror.declared(
            peerId,
            m.entries
              .filter((e) => MIRROR_AREA_SET.has(e.a))
              .map((e) => ({ area: e.a as MirrorArea, rel: e.p, size: e.s, mtimeMs: 0, ...(e.h ? { hash: e.h } : {}) })),
          );
        }
        void shipMirror(m.entries, m.pending ?? []);
        return;
      }
      if (m.t === "mfile") {
        if (!proofOk) return finish("gửi file trước khi chứng minh cùng chìa");
        // The header must NOT be trusted: `p` comes from the other machine. The path-escape block lives in
        // `resolveMirrorPath` on the `mirrorstate` side, but the entry is checked right here — an unknown
        // entry means two versions drifting apart in protocol, and guessing on means writing to a place no one declared.
        if (!MIRROR_AREA_SET.has(m.a)) {
          o.log?.(`[channel] mirror: bỏ qua mục lạ "${m.a}"`);
          pendingFile = null;
          return;
        }
        pendingFile = { area: m.a as MirrorArea, rel: m.p, hash: m.h, size: m.s };
        return;
      }
      if (m.t === "mdone") {
        o.log?.(`[channel] #${sid} mirror: nhận "xong" từ máy kia (${m.sent ?? "?"} file)`);
        // Gather errors RIGHT here, not waiting for `finish()`: `finish()` also runs in the wire-broken and
        // timeout branches, while this is the only place that knows for sure the other side has finished carrying its part.
        flushRecvErrors();
        mGotDone = true;
        tryFinish();
      }
    };

    /**
     * 🔴 ONLY close the session once ALL pending blocks HAVE BEEN JOINED.
     *
     * A real bug caught while building the gate: the `done` frame and the BLOCK frames arrive in
     * the SAME `data` pass. The first version handled `done` synchronously then called `finish()` right away,
     * while the blocks were still being joined to disk asynchronously ⇒ `destroy()` cut in and the receiver
     * lost blocks — silently, exactly the kind of failure this whole plan was born to stop.
     */
    const tryFinish = (): void => {
      // Permanent link: a round where BOTH "done" messages of the other machine have arrived yet it still does not close its books is
      // a STUCK round — content stops flowing while the pipe is still alive. Say exactly which flag is still missing, once per round
      // (measured 2026-09-25: received `done` + `mdone` then silence, no idea why).
      if (persistent && gotDone && (mGotDone || !mirrorOn()) && !stuckSaid) {
        const miss = [
          !sentDone && "my done",
          mirrorOn() && !mSentDone && "my mdone",
          pending.length > 0 && `${pending.length} block(s) queued`,
          merging > 0 && `${merging} block(s) merging`,
          awaiting.size > 0 && `${awaiting.size} ack(s) from the other machine`,
        ].filter(Boolean);
        if (miss.length) {
          stuckSaid = true;
          const round = roundNo;
          // say it only if the round is STILL open after the grace - a half-beat round closes well inside it
          stuckTimer = setTimeout(() => {
            stuckTimer = null;
            if (settled || roundNo !== round) return;
            const still = [
              !sentDone && "my done",
              mirrorOn() && !mSentDone && "my mdone",
              pending.length > 0 && `${pending.length} block(s) queued`,
              merging > 0 && `${merging} block(s) merging`,
              awaiting.size > 0 && `${awaiting.size} ack(s) from the other machine`,
            ].filter(Boolean);
            const why = (still.length ? still : miss).join(" · ");
            o.log?.(`[channel] phiên #${sid}: lượt chưa đóng sổ — còn chờ: ${why}`);
            stuckTimer = setTimeout(() => {
              stuckTimer = null;
              if (settled || roundNo !== round) return;
              o.log?.(`[channel] phiên #${sid}: lượt kẹt quá ${STUCK_ROUND_MS / 60_000}′ — đóng phiên để nối lại và mở lượt mới`);
              finish(`round stuck: ${why}`);
            }, o.stuckRoundMs ?? STUCK_ROUND_MS);
            stuckTimer.unref?.();
          }, o.stuckSayMs ?? STUCK_SAY_MS);
          stuckTimer.unref?.();
        }
      }
      if (!sentDone || !gotDone) return;
      // The mirror layer only counts toward the closing condition when it REALLY runs. Demanding `mdone` from a
      // machine that does not know mirror hangs until timeout — see `HelloMessage.mirror`.
      if (mirrorOn() && (!mSentDone || !mGotDone)) return;
      if (pending.length > 0 || draining || merging > 0 || awaiting.size > 0) return;
      if (!persistent) return finish();

      // ── PERMANENT LINK: close the books on the ROUND, not close the LINK ────────────────────────
      //
      // 🔴 This is where the nature changes. Before, "one round done" = "close the pipe", so every sync was
      // a reconnect from scratch: probe addresses, request a relay, handshake, prove the same key — then throw it all away.
      // Between two rounds, the two machines had NO link at all, so the surface had nothing to call "connected".
      //
      // Now the pipe stays. The next round is just one more `have` frame on that same pipe.
      o.onSyncRound?.({ ...out });
      // Counters back to 0 for the next round: keeping them makes the next round add up the previous round's numbers, and the surface reads
      // it as "still carrying" while it has actually converged.
      out.sentBlocks = 0;
      out.receivedBlocks = 0;
      out.sentFiles = 0;
      out.receivedFiles = 0;
      out.appliedFiles = 0;
      out.queuedFiles = 0;
      out.filesLeft = 0;
      sentDone = false;
      gotDone = false;
      mSentDone = false;
      mGotDone = false;
      stuckSaid = false;
      if (stuckTimer) clearTimeout(stuckTimer);
      stuckTimer = null;
      roundNo++;
      if (roundTimer) clearTimeout(roundTimer);
      const gap = kickPending ? 0 : (o.roundGapMs ?? ROUND_GAP_MS);
      kickPending = false;
      roundTimer = setTimeout(() => {
        roundTimer = null; // done waiting ⇒ a round is running; the kick reads this variable to know
        if (settled) return;
        // Declaring our store again = opening a new round. The other machine sees `have` and carries what we lack by itself,
        // exactly the same rule as the first round — there is no second sync path (constitution article 17).
        try {
          sendHave();
        } catch {
          /* failing here, the dead clock will take care of it; do not throw inside a timer */
        }
      }, gap);
      roundTimer.unref?.();
    };

    /** Send what this machine owes the peer: blocks made from the db above its mark, each announced by `blk {id}`. */
    const shipOwed = async (): Promise<void> => {
      try {
        const owed = await o.blocks.outgoing(peerId ?? "");
        let shipped = 0;
        for (const block of owed) {
          if (settled) return;
          // the sender cuts blocks to fit a frame; one that still does not fit cannot travel - say so, never kill the round
          if (block.bytes > MAX_FRAME_BYTES) {
            o.log?.(`[channel] skipped a ${Math.round(block.bytes / 1024 / 1024)} MB block - over the ${Math.round(MAX_FRAME_BYTES / 1024 / 1024)} MB frame cap`);
            o.blocks.dropped(peerId ?? "", block.id, "refused");
            continue;
          }
          const bytes = await block.read();
          awaiting.add(block.id);
          await sendFlow(encodeJson({ t: "blk", id: block.id }));
          await sendFlow(encodeBlock(bytes));
          out.sentBlocks++;
          shipped++;
        }
        if (settled) return;
        send(encodeJson({ t: "done", sent: shipped }));
        o.log?.(`[channel] #${sid} sent "done" (${shipped} block(s)) - waiting for the other machine`);
        sentDone = true;
        tryFinish();
      } catch (e) {
        finish(e instanceof Error ? e.message : "could not send the blocks");
      }
    };

    /**
     * Carry the FILE part the other machine still lacks (plan/24 §9).
     *
     * Two entries, two rules, and they DIFFER at the deciding point:
     * · `files/` — content-addressed ⇒ only send paths the other side **does not have**. Same name
     *   means same content, so resending a file they already have throws bytes away and buys nothing.
     * · `docs/` · `docs_visual/` · `attic/` — send when the other side **lacks it OR has a different hash**. We deliberately
     *   do NOT judge who is right here: the `§9.3` classification needs the `base` mark, and that mark belongs to
     *   the RECEIVER — only it knows where the two sides last matched. Send candidates, let the receiver
     *   decide. This is also why the approval queue lives on the receiving side, not the sending side.
     */
    const shipMirror = async (
      peerEntries: Array<{ a: string; p: string; h?: string; s: number }>,
      peerPending: Array<{ a: string; p: string; h: string }> = [],
    ): Promise<void> => {
      if (!mirrorOn()) return;
      try {
        if (!o.mirror?.mayPush(peerId ?? "")) {
          // The TARGET side of a one-way pair: receives, yes; pushes, never (§9.2).
          send(encodeJson({ t: "mdone", sent: 0 }));
          mSentDone = true;
          tryFinish();
          return;
        }
        const theirs = new Map(peerEntries.map((e) => [fileKey(e.a, e.p), e.h ?? ""]));
        // "Already held, waiting for a person to approve" counts as ARRIVED — keyed by path + HASH, because for the same
        // path that we just edited again, the new version must still go.
        const theirPending = new Set(peerPending.map((q) => `${fileKey(q.a, q.p)}\u0000${q.h}`));
        let shipped = 0;
        let left = 0;
        const until = Date.now() + mirrorBudgetMs(o.timeoutMs ?? DEFAULT_TIMEOUT_MS);
        for (const e of o.mirror.inventory()) {
          const k = fileKey(e.area, e.rel);
          const has = theirs.has(k);
          if (has && theirs.get(k) === (e.hash ?? "")) {
            if (e.hash) o.mirror.converged?.(peerId ?? "", e.area, e.rel, e.hash);
            continue;
          }
          // THIS version is already in their approval queue ⇒ carrying it again carries exactly what they hold.
          if (theirPending.has(`${k}\u0000${e.hash ?? ""}`)) continue;
          // 🔴 OUT OF BUDGET ⇒ CLOSE THE BOOKS CLEANLY, the rest is left for the next round. DO NOT try to carry it all.
          //
          // A real case measured 2026-09-24 on two machines over relay: the first mirror round was ~820 MB, while the session
          // had a 120-second cap. The sender queued all 5,117 files into the pipe and then the session was chopped midway
          // — `mdone` never passed, neither side closed its books, and the log only said *"session timed
          // out"*. Every round the same: crept forward a few hundred files then died, never finishing.
          //
          // Raising the session cap to tens of minutes is the WRONG DIRECTION — that cap guards a different illness
          // (session hung because the other end went silent, already paid for in `§6f`). The right thing is to carry IN ROUNDS: each session
          // a part that fits, close the books properly, the next round's `have` says by itself what is still missing so it
          // continues at the right place — resume is built into the protocol, no extra bookkeeping needed.
          if (Date.now() > until) {
            left++;
            continue;
          }
          // A file vanishing between the scan and the send is normal (an agent is working).
          // Skip ONE file, do not kill the whole round.
          const bytes = o.mirror.read(e.area, e.rel);
          if (!bytes) continue;
          // The inventory is a scan up to 15 s old and the file may have changed since ⇒ the hash is the one of THESE bytes. Remembered
          // before they leave: under the scan's hash, or not at all when the link broke midway, this machine did not know its own
          // version when it came back, and asked or took it as the other machine's work (23/12: edited 19:06:47, carried 19:06:48).
          const hash = e.hash ? hashBytes(bytes) : "";
          if (hash) o.mirror.sent?.(peerId ?? "", e.area, e.rel, hash);
          await sendFlow(encodeJson({ t: "mfile", a: e.area, p: e.rel, h: hash, s: bytes.length }));
          await sendFlow(encodeFile(bytes));
          // The session may have died WHILE we waited for the pipe to drain. Writing more into a closed pipe throws
          // bytes away, and sending `mdone` after that closes the books for a session with no one on the other side.
          if (settled) return;
          out.sentFiles++;
          shipped++;
        }
        out.filesLeft = left;
        send(encodeJson({ t: "mdone", sent: shipped }));
        o.log?.(
          `[channel] #${sid} mirror: đã gửi "xong" (${shipped} file)` +
            (left > 0 ? ` — còn ${left} file cho lượt sau (hết ngân sách của phiên này)` : ""),
        );
        mSentDone = true;
        tryFinish();
      } catch (e) {
        // A broken mirror layer must NOT drag the block layer down (constitution article 9): close the mirror books and move on.
        o.log?.(`[channel] mirror: lỗi khi chở file (${e instanceof Error ? e.message : "?"})`);
        if (!mSentDone) {
          send(encodeJson({ t: "mdone", sent: 0 }));
          mSentDone = true;
        }
        tryFinish();
      }
    };

    /**
     * Hand received blocks to the merge in arrival order. The hand-off is quick (the block goes to the merge lane's inbox);
     * the merge itself runs in the fast lane, and each block's `ack` goes when its own merge ends - so a slow merge never
     * holds the next block on the wire.
     */
    let draining = false;
    const drain = async (): Promise<void> => {
      if (draining) return;
      draining = true;
      try {
        while (pending.length > 0) {
          const b = pending.shift() as { id: string; bytes: Buffer };
          merging++;
          out.receivedBlocks++;
          o.blocks
            .incoming(peerId ?? "", b.id, b.bytes)
            .then(
              () => {
                if (!settled) send(encodeJson({ t: "ack", id: b.id }));
              },
              (e) => {
                const why = e instanceof Error ? e.message : String(e);
                o.log?.(`[channel] #${sid} could not take block ${b.id.slice(0, 8)}: ${why}`);
                if (!settled) send(encodeJson({ t: "nack", id: b.id, why: why.slice(0, 200) }));
              },
            )
            .finally(() => {
              merging--;
              tryFinish();
            });
        }
      } finally {
        draining = false;
      }
      tryFinish();
    };

    const read = createFrameReader();
    sock.on("data", (data: Buffer) => {
      if (settled) return;
      bump(); // bytes from the other machine ⇒ it is still alive, even though this frame is not complete yet
      let frames;
      try {
        frames = read(data);
      } catch (e) {
        return finish(e instanceof Error ? e.message : "khung hỏng");
      }
      for (const f of frames) {
        if (f.kind === FRAME_JSON) {
          const m = parseControl(f.body);
          if (!m) return finish("tin điều khiển không đọc được");
          onControl(m);
        } else if (f.kind === FRAME_BLOCK) {
          if (!proofOk) return finish("block sent before the peer proved the same key");
          const id = pendingBlockId;
          pendingBlockId = null;
          // bytes without a `blk` header have no id to answer with - nothing could ever confirm them
          if (!id) {
            o.log?.("[channel] block bytes without a header - dropped");
            continue;
          }
          pending.push({ id, bytes: Buffer.from(f.body) });
          void drain();
        } else if (f.kind === FRAME_FILE) {
          if (!proofOk) return finish("gửi file trước khi chứng minh cùng chìa");
          // 🔴 Bytes with NO header ⇒ DISCARD, do not guess. Writing a file without knowing which path it
          // belongs to leaves only an invented name to guess with — exactly what must not be done
          // with content arriving from another machine.
          const head = pendingFile;
          pendingFile = null;
          if (!head) {
            o.log?.("[channel] mirror: nhận byte file mà không có tiêu đề — bỏ qua");
            continue;
          }
          const body = Buffer.from(f.body);
          out.receivedFiles++;
          const r = o.mirror?.receive(peerId ?? "", head.area, head.rel, body);
          if (!r) continue;
          if (r.applied) out.appliedFiles++;
          if (r.queued) out.queuedFiles++;
          if (r.error) noteRecvError(head.area, head.rel, r.error);
          // 🔴 Received but NOT written, NOT queued, NO error = the other machine will carry it again EVERY ROUND, and before
          // it left no trace at all (measured 25/09: 527 rounds in a row of "1 file" with no one knowing which
          // file). Say the path + reason, capped per session.
          else if (!r.applied && !r.queued && r.verdict && idleShown++ < RECV_ERR_SHOWN) {
            o.log?.(`[channel] #${sid} mirror: ${head.area}/${head.rel} — nhận nhưng không áp (${r.verdict})`);
          }
        }
      }
    });
    sock.on("error", (e: NodeJS.ErrnoException) => finish(e.code ?? e.message));
    sock.on("close", () => {
      // A broken wire does NOT mean dropping what was received: finish joining, then close the books.
      if (pending.length === 0 && !draining) finish();
    });

    send(
      encodeJson({
        t: "hello",
        deviceId: o.identity.deviceId,
        appVersion: o.appVersion,
        nonce: myNonce,
        initiator,
        mirror: Boolean(o.mirror),
        mail: Boolean(o.mail),
        proto: P2P_PROTO,
        ...(o.hostName ? { name: o.hostName } : {}),
      }),
    );
  });
}

/**
 * Run ONE session over a TLS socket that has finished its handshake — so the relay layer (`relay.ts`) reuses
 * the WHOLE session protocol over a pipe going through a third party. No second copy of the logic.
 */
export function runSessionOn(sock: TLSSocket, o: SessionOptions, initiator: boolean): Promise<SyncOutcome> {
  return runSession(sock, o, initiator);
}

/**
 * Cap for CONNECT + HANDSHAKE of `connectToPeer`.
 *
 * 🔴 **Without a cap here it hangs FOREVER, and it really happened** (the second machine reported 2026-09-22,
 * version 3.4.1): connecting to an address on another network whose firewall SWALLOWS packets — the TCP handshake finishes but
 * `ServerHello` never arrives — makes `tls.connect` wait forever, `/channel-sync` `await`s it so
 * **the endpoint never returns**, and the app window reads it as DEAD.
 *
 * This is exactly the case `punch.ts` `secure()` already described in a long comment and then patched with `setTimeout` —
 * but that patch **only applied to the hole-punching path**, while the direct call path was missed. The same failure
 * mechanism, two call paths, half patched: the lesson is *patch one case, then inspect EVERY call site of that same layer*.
 *
 * The socket's `error` CANNOT save this case: it only fires when TCP fails, not when TCP is healthy but
 * TLS is silent. Nor can `SessionOptions.timeoutMs` — that clock lives INSIDE `runSession`, i.e. it only
 * runs AFTER the handshake is done.
 */
export const CONNECT_TIMEOUT_MS = 10_000;

/** Call a paired machine. */
export function connectToPeer(addr: { host: string; port: number }, o: SessionOptions): Promise<SyncOutcome> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (r: SyncOutcome): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(r);
    };
    const giveUp = (code: string): void => {
      try {
        sock.destroy();
      } catch {
        /* closing works, fine */
      }
      done(emptyOutcome(code));
    };
    const sock = tls.connect(
      {
        host: addr.host,
        port: addr.port,
        key: o.identity.keyPem,
        cert: o.identity.certPem,
        // There is no CA here BY DESIGN: identity is the certificate fingerprint,
        // checked in `runSession`. Skipping this step opens the door to unknown machines.
        rejectUnauthorized: false,
        minVersion: "TLSv1.3",
      },
      () => {
        // Handshake done ⇒ the SESSION cap (`runSession`) takes over. Keeping this clock running would
        // cut into a healthy block-carrying round.
        clearTimeout(timer);
        void runSession(sock, o, true).then(done);
      },
    );
    // The clock is declared AFTER `sock` so it is a `const` (lint), and the two functions above can still point to it since they
    // only RUN later — no run reads `timer` before it exists.
    const timer = setTimeout(() => giveUp("ETIMEDOUT"), o.connectTimeoutMs ?? CONNECT_TIMEOUT_MS);
    sock.on("error", (e: NodeJS.ErrnoException) => giveUp(e.code ?? e.message));
  });
}

export interface ChannelServer {
  port: number;
  close: () => void;
}

/** Listen for connections from paired machines. `onDone` fires after each session so the surface updates. */
export function serveChannel(
  o: SessionOptions & { port: number; host?: string },
  onDone?: (r: SyncOutcome) => void,
): Promise<ChannelServer> {
  return new Promise((resolve, reject) => {
    const srv = tls.createServer(
      {
        key: o.identity.keyPem,
        cert: o.identity.certPem,
        requestCert: true,          // MANDATORY: no cert means no identity
        rejectUnauthorized: false,  // handle the fingerprint ourselves, not via a CA
        minVersion: "TLSv1.3",
      },
      (sock) => {
        void runSession(sock, o, false).then((r) => onDone?.(r));
      },
    );
    srv.once("error", reject);
    srv.listen(o.port, o.host ?? "0.0.0.0", () => {
      const a = srv.address();
      resolve({
        port: typeof a === "object" && a ? a.port : o.port,
        close: () => {
          try {
            srv.close();
          } catch {
            /* closing works, fine */
          }
        },
      });
    });
  });
}
