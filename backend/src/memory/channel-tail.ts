/**
 * plan/08 §8c ⑤ — bytes after the last whole block of a shared-channel container.
 *
 * Measured 11/12: `global_memory.009.enc` held 48 whole blocks and then 1,626,528 bytes with no block header. Every machine's
 * block count stops there, so each append landed behind those bytes and stayed invisible; the append check then cut back to
 * the size that still held them and failed the same way on every sync (three auto-syncs in a row, "48 blocks, expected 49").
 *
 * Those bytes are read by no machine. Before an append they are copied to the machine's quarantine folder (so they can be
 * looked at or put back) and cut off, and the new block goes right after the last whole block, where every machine sees it.
 * A container with no whole block is left alone: with nothing parsed there is no proof its tail is junk.
 */
import { closeSync, mkdirSync, openSync, readSync, statSync, truncateSync, writeSync } from "node:fs";
import { basename, join } from "node:path";
import { currentMemoryDir } from "./db.js";

/** The machine's quarantine folder for such bytes (a test points it elsewhere with ZEMORY_QUARANTINE_DIR). */
export function quarantineDir(): string {
  return process.env.ZEMORY_QUARANTINE_DIR || join(currentMemoryDir(), "channel-quarantine");
}

/**
 * Cuts a container back to the end of its last whole block when bytes follow it, keeping those bytes in the quarantine
 * folder first. Returns the size the container has afterwards (the size an append starts from).
 */
export function quarantineTail(containerPath: string, blocks: ReadonlyArray<{ offset: number; len: number }>): number {
  const size = statSync(containerPath).size;
  const last = blocks[blocks.length - 1];
  if (!last) return size;
  const end = last.offset + last.len;
  if (end >= size) return size;
  const dir = quarantineDir();
  mkdirSync(dir, { recursive: true });
  const out = join(dir, `${basename(containerPath)}.${end}-${size}.${Date.now()}.bin`);
  const src = openSync(containerPath, "r");
  const dst = openSync(out, "wx");
  try {
    const buf = Buffer.alloc(1 << 20);
    for (let pos = end; pos < size; ) {
      const got = readSync(src, buf, 0, Math.min(buf.length, size - pos), pos);
      if (got <= 0) break;
      writeSync(dst, buf, 0, got);
      pos += got;
    }
  } finally {
    closeSync(src);
    closeSync(dst);
  }
  if (statSync(out).size !== size - end) throw new Error(`[sync] could not copy the ${size - end} unreadable bytes of ${containerPath} to ${out}; nothing was cut.`);
  truncateSync(containerPath, end);
  console.error(`[sync] ${basename(containerPath)}: ${size - end} bytes after the last block carry no block header (every machine stops counting there) - copied to ${out}, cut back to ${end} bytes.`);
  return end;
}
