// Small filesystem + text helpers shared by adapters.

import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ParsedAttachment, TranscriptFile } from "./types.js";

// REMOVED 2026-07-26: `clip()` used to truncate every block > 4,000 characters.
//
// Why removed: `plan/06 §6` declares the `messages` layer to be the **FULL** layer ("digest (thin) → anchor →
// messages (full)"), digest is the filtering layer. But clip() cut straight into the full layer, and cut BLINDLY —
// not telling duplicates / junk / secrets apart, only looking at length. The other four filter layers all HAVE A REASON and
// are kept: dedup `UNIQUE(session_id,uuid)` · `redact()` · drop empty/unparseable lines ·
// drop `thinking` (the source is empty anyway, see 05_TODO).
//
// Measured before removing (374 transcripts · 83,337 blocks · 92.7 MB): **95.25% of blocks < 4k**, only
// **4.75% truncated**, largest block **1.30 MB** — no pathological case ⇒ dropping the cap is safe.
// The loss being carried: **16.8% of the full layer's volume**.
//
// Remaining risk (stated plainly, not hidden): there is now NO cap at all. One giant paste/tool-dump
// will go into the DB whole. Accepted on purpose — "full" is what the standard requires; to block a
// pathological case add a HIGH cap (e.g. 8 MB) rather than going back to cutting at 4k.

/** Blob cap for one attachment. Over it ⇒ downgraded to `ref` (records that it existed), NOT dropped silently. */
export const MAX_BLOB_BYTES = 8 * 1024 * 1024;

/**
 * One content block → an attachment, for EVERY adapter (one single definition — before, only
 * `claude.ts` knew how to read images, and the other 4 adapters silently dropped every non-text block:
 * `chatgpt` filtered `typeof p === "string"`, `continue`/`lmstudio` only took `.text`. That is exactly
 * the bug family that lost 93 MB of images in the Claude Code layer).
 *
 * Three shapes DECLARED in the platforms' public contracts:
 *  ① Anthropic  `{type:'image', source:{type:'base64', media_type, data}}` — really measured, 678 images.
 *  ② OpenAI     `{type:'image_url', image_url:{url:'data:<mime>;base64,<data>'}}`.
 *  ③ ChatGPT export `{content_type:'image_asset_pointer', asset_pointer:'file-service://…'}`
 *     — NO bytes in the export file ⇒ `kind:'ref'`: better to record "there was an image here"
 *     than let it vanish without a trace.
 *  ④ Anthropic DOCUMENT `{type:'document', source:{type:'base64', media_type:'application/pdf', data}}`
 *     — the SAME shape as ① , only `type` differs. This branch was added 2026-09-15 after measuring REAL
 *     transcripts (357 files): exactly 1 block, `application/pdf`. Before that the adapter branched on `case "image"`
 *     so documents fell into the default branch and were lost silently — the same bug family that lost 93 MB of images.
 * Unknown shape ⇒ `null` (the caller keeps the old behaviour), NO wild guessing.
 */
export function fileAttachment(block: unknown): ParsedAttachment | null {
  if (!block || typeof block !== "object") return null;
  const b = block as Record<string, any>;

  let b64: string | undefined;
  let mime = "application/octet-stream";

  const src = b.source;
  if (src && typeof src === "object" && src.type === "base64" && typeof src.data === "string" && src.data) {
    b64 = src.data;
    if (typeof src.media_type === "string") mime = src.media_type;
  } else if (b.type === "image_url" || b.image_url) {
    const url = typeof b.image_url === "string" ? b.image_url : b.image_url?.url;
    const m = typeof url === "string" ? url.match(/^data:([^;,]+);base64,(.+)$/s) : null;
    if (m) {
      mime = m[1];
      b64 = m[2];
    }
  } else if (b.content_type === "image_asset_pointer" || typeof b.asset_pointer === "string") {
    const ptr = typeof b.asset_pointer === "string" ? b.asset_pointer : "";
    if (!ptr) return null;
    const bytes = Number(b.size_bytes) || 0;
    return {
      mime: "image/*",
      bytes,
      // No content ⇒ hash the POINTER so two encounters with the same image still dedup into one row.
      sha256: createHash("sha256").update("asset:" + ptr).digest("hex"),
      kind: "ref",
      srcPath: ptr,
    };
  }
  if (!b64) return null;

  let buf: Buffer;
  try {
    buf = Buffer.from(b64, "base64");
  } catch {
    return null;
  }
  if (!buf.length) return null;
  const sha256 = createHash("sha256").update(buf).digest("hex");
  if (buf.length > MAX_BLOB_BYTES) return { mime, bytes: buf.length, sha256, kind: "ref" };
  return { mime, bytes: buf.length, sha256, kind: "blob", blob: buf };
}

/** A one-line label left in `content` — readers and FTS still see "there is an image here". */
export function imageLabel(a: ParsedAttachment): string {
  // The label left in the message TEXT. Images keep the word `image:` — changing it kills every
  // place that cuts that label out (viewer, Preview box, "Has image" filter), and that is the surface
  // the user looks at. Documents use their own word because they CANNOT be shown like an image.
  const tag = (a.mime ?? "").startsWith("image/") || a.mime === "image/*" ? "image" : "file";
  return `[${tag}:${a.mime ?? "?"} ${(a.bytes / 1024).toFixed(0)}KB ${a.sha256.slice(0, 12)}]`;
}

/** Old name — KEPT so the 7 existing call sites need not be changed at once; the same function. */
export const imageAttachment = fileAttachment;

/** Load the project-id → project-name map dropped next to the transcript as
 *  `_projects.json` ({"g-p-…":"Video-Music Maker", …}) by `memory scan-web`, or
 *  seeded by hand for a bulk "Export data" dump (which carries ids only).
 *  Absent/bad → {}. Shared: both web adapters resolve project labels this way —
 *  ChatGPT keys it by `gizmo_id`, claude.ai by `project_uuid`. */
export function readProjectMap(dir: string): Record<string, string> {
  try {
    const m = JSON.parse(readFileSync(join(dir, "_projects.json"), "utf8"));
    return m && typeof m === "object" ? (m as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function safeReaddir(p: string): string[] {
  try {
    return readdirSync(p);
  } catch {
    return [];
  }
}

export function safeStat(p: string) {
  try {
    return statSync(p);
  } catch {
    return undefined;
  }
}

export function isDir(p: string): boolean {
  return safeStat(p)?.isDirectory() ?? false;
}

export function toTranscript(source: string, path: string): TranscriptFile | null {
  const st = safeStat(path);
  if (!st || !st.isFile()) return null;
  return { source, path, size: st.size, mtimeMs: Math.floor(st.mtimeMs) };
}

/** Recursively collect files matching `ext` (without dot), up to `depth` levels. */
export function walkFiles(root: string, ext: string, depth = 6): string[] {
  const out: string[] = [];
  const suffix = "." + ext;
  const rec = (dir: string, left: number): void => {
    for (const name of safeReaddir(dir)) {
      const p = join(dir, name);
      const st = safeStat(p);
      if (!st) continue;
      if (st.isDirectory()) {
        if (left > 0) rec(p, left - 1);
      } else if (name.endsWith(suffix)) {
        out.push(p);
      }
    }
  };
  rec(root, depth);
  return out;
}

/** Decode a file:// URI (Continue's workspaceDirectory) to a native path. */
export function decodeFileUri(uri: string | undefined): string | undefined {
  if (!uri) return undefined;
  if (!uri.startsWith("file://")) return uri;
  let p = decodeURIComponent(uri.replace(/^file:\/\//, ""));
  // "/d:/x" -> "d:\x" on Windows-style drive paths
  const m = p.match(/^\/([a-zA-Z]):\/(.*)$/);
  if (m) p = `${m[1]}:\\${m[2].replace(/\//g, "\\")}`;
  return p;
}
