/**
 * FRAMES + MESSAGES of the machine-to-machine channel protocol (plan/24 §7c ②).
 *
 * Frame: `<1 byte type><4 byte length, big-endian><body>`.
 *   type 0 = control JSON · type 1 = RAW BYTES of a block · type 2 = RAW BYTES of a mirror FILE.
 *
 * 🔴 Why the block body does NOT go through JSON: base64-in-JSON was measured to cost **+33%**
 * (plan/24 §6b — a 0.300 MB body became 0.400 MB on the wire). Blocks are the heaviest part
 * of every round, so a text encoding layer here is a tax levied exactly on the expensive spot.
 *
 * A frame that is not COMPLETE never touches disk — that is what makes test ④ (wire broken mid
 * carry) pass: the reader gathers bytes until the length is reached before handing over a complete message.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const FRAME_JSON = 0;
export const FRAME_BLOCK = 1;
/**
 * Raw bytes of a mirror FILE (plan/24 §9). Its own frame rather than reusing `FRAME_BLOCK`:
 * the two go to quite different places — blocks join a `.enc` chunk of the store, files are written into the folder
 * tree — so merging into one type would turn a misplaced bug into a WRONG-PLACE WRITE bug.
 */
export const FRAME_FILE = 2;
/** Cap of one frame — stops the other side declaring a crazy length that makes us allocate without limit. */
export const MAX_FRAME_BYTES = 512 * 1024 * 1024;
/** The block protocol of this build (`HelloMessage.proto`). A peer that says another number cannot sync with this one. */
export const P2P_PROTO = 2;

export interface HelloMessage {
  t: "hello";
  deviceId: string;
  appVersion: string;
  nonce: string;
  /** `true` for the caller; decides the order of joining nonces when computing the proof. */
  initiator: boolean;
  /**
   * This machine knows FOLDER MIRROR (plan/24 §9). A capability declaration, not an on/off switch.
   *
   * 🔴 Without this field a new version connecting to an old version **HANGS until timeout**: the new version waits for an
   * `mdone` the old version does not know to send, and the session only dies after the 120-second cap — every sync round
   * two minutes, no error to explain it. The old version reads JSON and only takes the fields it knows, so
   * adding a key is safe one way; missing key ⇒ treated as NOT present ⇒ the mirror phase is dropped entirely.
   */
  mirror?: boolean;
  /**
   * This machine takes CARRIED REPOS (plan/24 §9.12). Absent (an older build, or no tree root to put one under) = it is told of no repo
   * and sent none: it would drop each file as an unknown area and be sent it again every round.
   */
  repos?: boolean;
  /** Machine name (hostname) — so the other machine prints a NAME instead of a fingerprint when they cannot see each other on the LAN. Old versions do not send it. */
  name?: string;
  /**
   * The block protocol (`P2P_PROTO`). 2 = blocks are made from the db per receiving machine and merged straight into the
   * receiver's db (plan/24 §13, HP 18). Absent = 1, the old stored-block channel: the two cannot sync, the session says so.
   */
  proto?: number;
  /** This machine carries agent mail (plan/40). Absent (older build) = no mail is sent to it; it would only drop it. */
  mail?: boolean;
  /**
   * `"remote"` = a paired PHONE (plan/41 §4), not a machine: `name` is the phone's name, the proof is keyed by that phone's
   * own pairing token (never `share.key`), and only mail · mailack · ping · pong follow. Absent = a machine, as before.
   */
  role?: "remote";
}
/**
 * A phone's call into this machine's own UI API (plan/41 §6a): run on the loopback daemon, answered by `res` with the
 * same `id`. Bodies travel base64 (the UI posts text, JSON and files).
 */
export interface ReqMessage {
  t: "req";
  id: string;
  method: "GET" | "POST";
  path: string;
  body?: string;
  type?: string;
  /** Run it on THIS machine of the cluster instead (plan/41 §6f): the paired machine forwards it over its own link. */
  host?: string;
}
/**
 * A phone's UI call forwarded between two paired MACHINES (plan/41 §6f): the machine the phone is linked to hands it to
 * the cluster machine it names. Never from a phone - only a session proved with `share.key` carries these.
 */
export interface XReqMessage {
  t: "xreq";
  id: string;
  method: "GET" | "POST";
  path: string;
  body?: string;
  type?: string; phone?: string; // the paired phone it came from: the note of where a line was typed names it
}
export interface XResMessage {
  t: "xres";
  id: string;
  status: number;
  type: string;
  body: string;
}
export interface ResMessage {
  t: "res";
  id: string;
  status: number;
  type: string;
  body: string;
}
/** A phone's settings blob (plan/41 §6c): `data` present = keep it; answered with what this machine holds. */
export interface PrefsMessage {
  t: "prefs";
  data?: string;
}
/** One letter of the agent mailbox (plan/40). The receiver stores it by `m.id` and answers `mailack`, a duplicate too. */
export interface MailMessage {
  t: "mail";
  m: unknown;
}
/** The letter is stored on the receiving machine - the sender stops offering it. */
export interface MailAckMessage {
  t: "mailack";
  id: string;
}
export interface ProofMessage {
  t: "proof";
  hmac: string;
}
/** Opens a round: "send me what you owe me". Each side works out what it owes from its own db (plan/24 §13). */
export interface HaveMessage {
  t: "have";
}
/** Header sent right before one `FRAME_BLOCK`: the id the receiver answers with `ack` or `nack`. */
export interface BlockMessage {
  t: "blk";
  id: string;
}
/** The block is merged into the receiver's db - the sender may move its mark past it. */
export interface AckMessage {
  t: "ack";
  id: string;
}
/** The block could not be merged - the sender drops it and makes it again from its mark next round. */
export interface NackMessage {
  t: "nack";
  id: string;
  why?: string;
}
export interface DoneMessage {
  t: "done";
  sent: number;
}
/**
 * The CALLER asks to be accepted into the ledger. Only sent AFTER proving the same key.
 *
 * 🔄 The `code` field was DROPPED (user settled 2026-09-20) — see `peer.ts` `acceptPeer`. This message is now a
 * BARE request: what lets it go on is the same-`share.key` proof in the previous step, not
 * a number the user has to read out over the phone.
 */
export interface PairMessage {
  t: "pair";
}
/** The LISTENER accepts the request: declares its own fingerprint so the caller writes it down, no copying by hand in the other direction. */
export interface PairedMessage {
  t: "paired";
  id: string;
}
/**
 * FILE inventory of the mirror entries (`plan/24 §9`) — symmetric with the block layer's `have`.
 *
 * `hash` is absent for content-addressed entries (`files/`): the file name IS the signature, rehashing
 * 832 MB every round pays for a question that already has an answer (`mirror.ts`).
 */
export interface MirrorListMessage {
  t: "mfiles";
  entries: Array<{ a: string; p: string; h?: string; s: number }>;
  /**
   * Received but WAITING FOR APPROVAL — do not resend. Absent (old-generation machine) ⇒ handled as before: resend.
   * See `MirrorPendingEntry` for why it must not be merged into `entries`.
   */
  pending?: MirrorPendingEntry[];
  /** More pages to come — reserved for stores with many files, not used in the first round. */
  more?: boolean;
}
/** Header sent RIGHT BEFORE a `FRAME_FILE` frame. The bytes do not say which path they belong to. */
export interface MirrorFileMessage {
  t: "mfile";
  a: string;
  p: string;
  h: string;
  s: number;
}
/** Our mirror part is done. Kept apart from the block layer's `done`: the two layers finish independently. */
export interface MirrorDoneMessage {
  t: "mdone";
  sent: number;
}
/**
 * HEARTBEAT — keeps the link alive, and is the ONLY thing that tells *"silent because idle"* from *"dead"*.
 *
 * 🔴 Why it is needed (settled on 2026-09-24): always connected, connected again by itself when the network changes, and the
 * session ends only when the pair is undone — i.e. the link must behave like a phone pairing.
 * Without a heartbeat an IDLE link looks exactly like a DEAD link, so any clock
 * is forced to choose: either wrongly chop a live link, or hold forever onto a broken pipe. The heartbeat resolves
 * exactly that dilemma — silent yet answering means alive, silent and not answering means dead.
 */
export interface PingMessage {
  t: "ping";
}
/**
 * The EXTRA declaration in `mfiles`: what this machine HAS TAKEN but is still WAITING FOR A PERSON TO APPROVE (`§9.3`).
 *
 * 🔴 Why kept apart from `entries` rather than stuffed in together: `entries` answers *"what do I have ON
 * DISK"*, while this answers *"I already received it, do not resend"*. Merging the two lies about the first —
 * the other side would think the file already sits on this machine's disk.
 *
 * Why it is mandatory, and why it became urgent when the link went permanent: a file in the
 * queue NEVER appears in the disk inventory, so the sender sees *"the other machine still lacks it"* and
 * carries it again — **once every round, forever**. With the old 5–30 minute beat it was only waste; with a permanent
 * link (rounds 30 seconds apart) a queue of 114 items is 114 files running again all day.
 * When the user dismisses an item its row disappears from this declaration ⇒ the next round invites it again —
 * self-healing, no extra bookkeeping needed.
 */
export interface MirrorPendingEntry {
  a: string;
  p: string;
  h: string;
}
export interface PongMessage {
  t: "pong";
}
export type ControlMessage =
  | HelloMessage
  | ProofMessage
  | HaveMessage
  | BlockMessage
  | AckMessage
  | NackMessage
  | DoneMessage
  | PairMessage
  | PairedMessage
  | MirrorListMessage
  | MirrorFileMessage
  | MirrorDoneMessage
  | PingMessage
  | PongMessage
  | MailMessage
  | MailAckMessage
  | ReqMessage
  | ResMessage
  | PrefsMessage
  | XReqMessage
  | XResMessage;

export function encodeJson(msg: ControlMessage): Buffer {
  const body = Buffer.from(JSON.stringify(msg), "utf8");
  return frame(FRAME_JSON, body);
}
export function encodeBlock(bytes: Buffer): Buffer {
  return frame(FRAME_BLOCK, bytes);
}
export function encodeFile(bytes: Buffer): Buffer {
  return frame(FRAME_FILE, bytes);
}
function frame(kind: number, body: Buffer): Buffer {
  const head = Buffer.alloc(5);
  head.writeUInt8(kind, 0);
  head.writeUInt32BE(body.length, 1);
  return Buffer.concat([head, body]);
}

export interface DecodedFrame {
  kind: number;
  body: Buffer;
}

/**
 * Frame gatherer. Returns the COMPLETE frames; the unfinished part is kept waiting for the next bytes.
 * Throws when the other side declares a length over the cap — closing the connection is right, no guessing.
 */
export function createFrameReader(): (data: Buffer) => DecodedFrame[] {
  let buf: Buffer = Buffer.alloc(0);
  return (data: Buffer): DecodedFrame[] => {
    buf = buf.length === 0 ? Buffer.from(data) : Buffer.concat([buf, data]);
    const out: DecodedFrame[] = [];
    for (;;) {
      if (buf.length < 5) return out;
      const kind = buf.readUInt8(0);
      const len = buf.readUInt32BE(1);
      if (len > MAX_FRAME_BYTES) throw new Error(`khung quá lớn: ${len} byte`);
      if (buf.length < 5 + len) return out;
      out.push({ kind, body: buf.subarray(5, 5 + len) });
      buf = buf.subarray(5 + len);
    }
  };
}

export function parseControl(body: Buffer): ControlMessage | null {
  try {
    const m = JSON.parse(body.toString("utf8")) as ControlMessage;
    return m && typeof m.t === "string" ? m : null;
  } catch {
    return null;
  }
}

// ── SAME-KEY proof: challenge–response with a nonce ───────────────────────────────────
/**
 * 🔴 DO NOT use a static value derived from the key (like `sha256(label ‖ key)`).
 * `memory key set` lets the user PASTE a key of their choice, so a static value can be
 * precomputed. A fresh nonce per session ⇒ no lookup table can be built, and replaying the proof
 * of an old session is useless too. Same family as the fixed-salt lesson in plan/16 §5.
 *
 * Without this step two machines with DIFFERENT keys would carry all their blocks to each other and only then die
 * at decryption — spending a whole transfer to get an error that could have been known from the first second.
 */
export const newNonce = (): string => randomBytes(32).toString("base64");

export function computeProof(shareKey: string, initiatorNonce: string, responderNonce: string): string {
  return createHmac("sha256", shareKey).update(`${initiatorNonce}|${responderNonce}`).digest("base64");
}

/** Compare the proof in CONSTANT time — avoids leaking through comparison timing. */
export function proofMatches(expected: string, got: string): boolean {
  const a = Buffer.from(expected, "base64");
  const b = Buffer.from(got, "base64");
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}
