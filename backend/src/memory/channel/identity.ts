/**
 * MACHINE IDENTITY for the machine-to-machine channel (plan/24 §1b ① · §7c).
 *
 * Ed25519 → SELF-SIGNED certificate → device ID = base32(SHA-256 of the DER).
 * The receiving side recomputes the fingerprint from the peer's certificate and compares it with the declared ID ⇒
 * two machines trust each other WITHOUT needing a third party as witness.
 *
 * 🔴 Why the DER must be BUILT BY HAND: `node:crypto` can generate Ed25519 keys and READ
 * certificates (`X509Certificate`), but has NO API to CREATE a certificate. Relying on an external openssl
 * loses the "0 dependency" part, and no machine is sure to have it. So here is a
 * minimal DER encoder — just enough for exactly one shape: a self-signed Ed25519 v3 certificate.
 *
 * This certificate is NOT a secret: it is the PUBLIC key, and the device ID can be printed on screen
 * freely (unlike `share.key` — see plan/24 §5).
 */
import { generateKeyPairSync, createHash, sign as cryptoSign, randomBytes, X509Certificate, createPrivateKey } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

/** OID 1.3.101.112 (Ed25519), already DER-encoded. */
const OID_ED25519 = Buffer.from([0x06, 0x03, 0x2b, 0x65, 0x70]);
/** OID 2.5.4.3 (commonName). */
const OID_CN = Buffer.from([0x06, 0x03, 0x55, 0x04, 0x03]);

// ── Minimal DER encoder ──────────────────────────────────────────────────
/** DER-style length: < 128 takes one byte, otherwise the long form. */
function derLength(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const bytes: number[] = [];
  let v = n;
  while (v > 0) {
    bytes.unshift(v & 0xff);
    v >>>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
function tlv(tag: number, value: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), derLength(value.length), value]);
}
const seq = (...parts: Buffer[]): Buffer => tlv(0x30, Buffer.concat(parts));
const set = (...parts: Buffer[]): Buffer => tlv(0x31, Buffer.concat(parts));
/** INTEGER — DER is a SIGNED number, so a first byte ≥ 0x80 must get 0x00 inserted in front. */
function derInteger(raw: Buffer): Buffer {
  let b = raw;
  while (b.length > 1 && b[0] === 0x00 && (b[1] & 0x80) === 0) b = b.subarray(1);
  if (b.length === 0) b = Buffer.from([0x00]);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0x00]), b]);
  return tlv(0x02, b);
}
const derIntSmall = (n: number): Buffer => derInteger(Buffer.from([n]));
/** BIT STRING with 0 unused bits. */
const derBitString = (value: Buffer): Buffer => tlv(0x03, Buffer.concat([Buffer.from([0x00]), value]));
const derUtf8 = (s: string): Buffer => tlv(0x0c, Buffer.from(s, "utf8"));
/**
 * A time in the certificate — PICK THE FORMAT BY YEAR, never pin one format.
 *
 * 🔴 Trap paid for in the very first test run: `UTCTime` only carries TWO year digits (RFC 5280:
 * valid 1950–2049), so a 100-year expiry became `2126 % 100 = 26` ⇒ every reader took it as
 * **2026** and the certificate WAS BORN EXPIRED. RFC 5280 requires: up to 2049 use
 * `UTCTime`, from 2050 on use `GeneralizedTime` (four year digits).
 */
function derTime(d: Date): Buffer {
  const p = (n: number) => String(n).padStart(2, "0");
  const y = d.getUTCFullYear();
  const tail =
    p(d.getUTCMonth() + 1) + p(d.getUTCDate()) +
    p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + "Z";
  return y < 2050
    ? tlv(0x17, Buffer.from(p(y % 100) + tail, "ascii"))        // UTCTime
    : tlv(0x18, Buffer.from(String(y) + tail, "ascii"));        // GeneralizedTime
}
/** EXPLICIT context tag `[n]`. */
const explicit = (n: number, inner: Buffer): Buffer => tlv(0xa0 | n, inner);

/** Ed25519 uses an AlgorithmIdentifier with NO parameters (RFC 8410) — no NULL. */
const algEd25519 = (): Buffer => seq(OID_ED25519);
const nameCN = (cn: string): Buffer => seq(set(seq(OID_CN, derUtf8(cn))));

/**
 * Builds a self-signed v3 certificate for an Ed25519 key.
 * 100-year expiry: the certificate here only carries a FINGERPRINT, there is no CA to revoke it, so
 * expiry would only break the channel without adding any safety.
 */
export function buildSelfSignedCert(cn: string, keys: { publicKey: Buffer; privateKey: ReturnType<typeof createPrivateKey> }): Buffer {
  const notBefore = new Date(Date.now() - 24 * 3600 * 1000);
  const notAfter = new Date(notBefore.getTime() + 100 * 365 * 24 * 3600 * 1000);
  const tbs = seq(
    explicit(0, derIntSmall(2)),            // version v3
    derInteger(randomBytes(16)),            // serialNumber
    algEd25519(),                           // signature
    nameCN(cn),                             // issuer  (self-signed ⇒ same as subject)
    seq(derTime(notBefore), derTime(notAfter)),
    nameCN(cn),                             // subject
    keys.publicKey,                         // subjectPublicKeyInfo (SPKI DER)
  );
  const signature = cryptoSign(null, tbs, keys.privateKey);
  return seq(tbs, algEd25519(), derBitString(signature));
}

// ── Identity ────────────────────────────────────────────────────────────────
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** base32 RFC 4648, no padding. */
export function base32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

/** Decodes base32 RFC 4648 (no padding) — symmetric with `base32`. An unknown character ⇒ `null`, no guessing. */
export function unbase32(s: string): Buffer | null {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of s) {
    const idx = B32.indexOf(ch);
    if (idx < 0) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/**
 * Luhn mod 32 check digit for one group — catches COPY ERRORS, not security errors.
 *
 * Why it is needed (measured 2026-09-15 on a real machine): with no check digit, an ID copied with one wrong character
 * while pairing **only shows up at the handshake**, and the message at that point is *"unknown machine, not paired"* —
 * the user goes checking the firewall, the network, the port, while the error is one mistyped key.
 * `plan/24 §1①` describes the ID WITH a check digit from the start; this is where the code had not caught up with the spec.
 */
export function luhn32(group: string): string {
  const n = B32.length;
  let factor = 1;
  let sum = 0;
  for (const ch of group) {
    const cp = B32.indexOf(ch);
    if (cp < 0) throw new Error(`ký tự ngoài base32: ${ch}`);
    let add = factor * cp;
    factor = factor === 2 ? 1 : 2;
    add = Math.floor(add / n) + (add % n);
    sum += add;
  }
  return B32[(n - (sum % n)) % n];
}

/** Device ID = base32(SHA-256 of the DER), groups of 7 characters + 1 check digit. */
export function deviceIdFromDer(der: Buffer): string {
  const raw = base32(createHash("sha256").update(der).digest());
  return (raw.match(/.{1,7}/g) ?? []).map((g) => g + luhn32(g)).join("-");
}

/**
 * Strips the check digit; `null` when the string does NOT carry a valid check digit.
 *
 * Returning `null` deliberately merges two meanings — *"old-style ID (no check digit yet)"* and *"miscopied"* — because
 * they cannot be told apart at this layer. A caller that needs to tell them apart uses `deviceIdLooksTyped`.
 */
function stripChecksum(flat: string): string | null {
  let out = "";
  let i = 0;
  while (i < flat.length) {
    const take = Math.min(8, flat.length - i);
    if (take < 2) return null;
    const body = flat.slice(i, i + take - 1);
    try {
      if (luhn32(body) !== flat[i + take - 1]) return null;
    } catch {
      return null;
    }
    out += body;
    i += take;
  }
  return out;
}

/**
 * Drops the dashes + uppercases, and strips the check digit if present.
 *
 * Stripping is what keeps **backward compatibility**: a machine paired with an old-style ID (no check digit)
 * still matches itself in the new version — comparing the whole string, the upgrade would cut every existing pair,
 * i.e. recreate by hand exactly the incident the check digit was born to prevent.
 */
export const normalizeDeviceId = (id: string): string => {
  const flat = id.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return stripChecksum(flat) ?? flat;
};

/** `true` when the string carries a CORRECT check digit — so the surface catches copy errors RIGHT when pasting. */
export const deviceIdLooksTyped = (id: string): boolean =>
  stripChecksum(id.replace(/[^A-Za-z0-9]/g, "").toUpperCase()) !== null;

/** The raw 32 bytes of the fingerprint (check digits + dashes dropped). Not a valid ID ⇒ `null`. */
export function deviceIdBytes(id: string): Buffer | null {
  const flat = stripChecksum(id.replace(/[^A-Za-z0-9]/g, "").toUpperCase());
  if (!flat) return null;
  const b = unbase32(flat);
  return b && b.length >= 32 ? b.subarray(0, 32) : null;
}
/** Rebuilds the human-readable ID from the raw 32 bytes — the inverse of `deviceIdBytes`. */
export function deviceIdFromBytes(raw: Buffer): string {
  return (base32(raw).match(/.{1,7}/g) ?? []).map((g) => g + luhn32(g)).join("-");
}

export const sameDeviceId = (a: string, b: string): boolean =>
  normalizeDeviceId(a).length > 0 && normalizeDeviceId(a) === normalizeDeviceId(b);


function pemToDer(pem: string): Buffer {
  const b64 = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  return Buffer.from(b64, "base64");
}
const derToPem = (der: Buffer, label: string): string =>
  `-----BEGIN ${label}-----\n${(der.toString("base64").match(/.{1,64}/g) ?? []).join("\n")}\n-----END ${label}-----\n`;

export interface ChannelIdentity {
  /** Human-readable device ID, in groups of 7. */
  deviceId: string;
  /** PEM to hand straight to `node:tls`. */
  certPem: string;
  keyPem: string;
  certDer: Buffer;
}

/**
 * Reads the identity from the folder, generates a new one if there is none.
 * The private key is written with mode 0600 — same discipline as `share.key` (plan/16 §7).
 */
export function loadOrCreateIdentity(dir: string, cn = "zemory"): ChannelIdentity {
  const certPath = join(dir, "device.crt");
  const keyPath = join(dir, "device.key");
  if (existsSync(certPath) && existsSync(keyPath)) {
    const certPem = readFileSync(certPath, "utf8");
    const certDer = pemToDer(certPem);
    return { deviceId: deviceIdFromDer(certDer), certPem, keyPem: readFileSync(keyPath, "utf8"), certDer };
  }
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spki = publicKey.export({ type: "spki", format: "der" }) as Buffer;
  const certDer = buildSelfSignedCert(cn, { publicKey: spki, privateKey });
  const certPem = derToPem(certDer, "CERTIFICATE");
  const keyPem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
  mkdirSync(dirname(certPath), { recursive: true });
  writeFileSync(certPath, certPem, { mode: 0o600 });
  writeFileSync(keyPath, keyPem, { mode: 0o600 });
  return { deviceId: deviceIdFromDer(certDer), certPem, keyPem, certDer };
}

/**
 * Fingerprint of the PEER's certificate taken from the TLS socket.
 * `raw` is the DER — exactly what the device ID is hashed from, so the format cannot drift.
 */
export function peerDeviceId(raw: Buffer | undefined): string | null {
  return raw && raw.length > 0 ? deviceIdFromDer(raw) : null;
}

/** Checks that the hand-built certificate can be read back — used by `doctor`/tests. */
export function certIsParsable(der: Buffer): boolean {
  try {
    const x = new X509Certificate(der);
    return typeof x.subject === "string" && x.subject.length > 0;
  } catch {
    return false;
  }
}
