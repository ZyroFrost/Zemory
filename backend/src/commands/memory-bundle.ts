// `zemory memory export` · `zemory memory import`: an encrypted bundle of the local store, written or read by hand (the sync and
// the channel make their own). Out of commands/memory.ts since the attachments-only export (07/12).
import { basename } from "node:path";
import { currentProjectRoot } from "../core/config.js";
import { withWriteTurn } from "../jobs/writeturn.js";
import { containerSegments, exportMemoryBundle, importMemoryBundle, mergeMemoryBundle, readExportWatermark, resolveShareKey, writeExportWatermark } from "../memory/share.js";
import { vectorRemaining } from "../memory/vectors.js";
import { flagValue, positionalArgs } from "./_shared.js";

/** Flags followed by a value: the value is never the bundle's path. */
const VALUE_FLAGS = new Set(["--db", "--key-file", "--hosts", "--from", "--to"]);
/** A day, or a moment of one, as `created_at` holds it: compared as text. */
const MOMENT = /^\d{4}-\d{2}(-\d{2}([T ][\d:.]+Z?)?)?$/;
const mb = (b: number): string => `${(b / 1048576).toFixed(1)} MB`;

function refuse(line: string): void {
  console.log(`zemory memory export: ${line}`);
  process.exitCode = 1;
}

export async function cmdMemoryExport(args: string[]): Promise<void> {
  const out = positionalArgs(args.slice(1), VALUE_FLAGS)[0];
  if (!out) {
    console.log("usage: zemory memory export <out.zemory.enc> [--delta] [--full] [--key-file <path>] [--db <path>] [--force]");
    console.log("       zemory memory export <out.zemory.enc> --attachments-only [--hosts <h1,h2>] [--from <day>] [--to <day>]");
    console.log("  default: LEAN bundle — the rows (sessions/messages) and the vectors this machine holds for them;");
    console.log("           the receiver rebuilds FTS itself and embeds only what came without a vector it can use.");
    console.log("  --delta: only messages added since this bundle's last export (watermark per bundle name).");
    console.log("  --full : byte-for-byte snapshot of the whole DB (disaster restore; much larger).");
    console.log("  --attachments-only: the attachments created from --from up to (not including) --to, of the sessions of");
    console.log("           --hosts (every host when left out) - no session, no message. For a machine that holds the messages");
    console.log("           but not their attachments; it merges the file with `zemory memory import <file> --merge`.");
    console.log("  Key source: --key-file <path> or env ZEMORY_SHARE_KEY. Raw DB is never written to the repo.");
    return;
  }
  const dbPath = flagValue(args, "--db");
  // The key is FOUND, as `sync` finds it: `readShareSecret` reads only `--key-file` and the env, so before 2026-08-11 these
  // commands said "no share key" while the key sat beside the store (`data/share.key`). That broke the sync path, not just
  // a habit: whoever handed over a new machine typed the command of the docs, failed, and went looking for a way round. One
  // sync path means every door into it finds the key the same way.
  const keyFile = resolveShareKey(currentProjectRoot(), flagValue(args, "--key-file"));
  if (args.includes("--attachments-only")) return exportAttachmentsOnly(args, out, dbPath, keyFile);
  const delta = args.includes("--delta");
  const bundleKey = basename(out);
  const since = delta ? readExportWatermark(bundleKey, dbPath) : undefined;
  const r = await exportMemoryBundle({
    outPath: out,
    dbPath,
    keyFile,
    force: args.includes("--force"),
    payload: args.includes("--full") ? "full" : "rows",
    sinceMessageId: since,
  });
  console.log(`zemory memory export — wrote ${r.outPath}`);
  if (r.rows) {
    const span = r.rows.since > 0 ? `delta since message #${r.rows.since}` : "full row set";
    console.log(`  ${span}: ${r.rows.sessions} session(s) · ${r.rows.messages} message(s) → ${mb(r.bundleBytes)}`);
    // Only advance the watermark once the bundle is safely on disk.
    writeExportWatermark(bundleKey, r.rows.maxMessageId, dbPath);
  } else {
    console.log(`  full DB snapshot ${mb(r.sourceBytes)} → ${mb(r.bundleBytes)} bundle`);
  }
}

/** Attachments only: no watermark moves, as no message travels. */
async function exportAttachmentsOnly(args: string[], out: string, dbPath: string | undefined, keyFile: string | undefined): Promise<void> {
  if (args.includes("--delta") || args.includes("--full")) return refuse("--attachments-only carries no message: it takes neither --delta nor --full");
  const from = flagValue(args, "--from");
  const to = flagValue(args, "--to");
  for (const [flag, v] of [["--from", from], ["--to", to]] as const) {
    if (v !== undefined && !MOMENT.test(v)) return refuse(`${flag} takes a day such as 2026-06-01, got "${v}"`);
  }
  const named = flagValue(args, "--hosts");
  if (args.includes("--hosts") && (!named || named.startsWith("--"))) return refuse("--hosts takes the session hosts, comma-separated (web,SOME-PC)");
  const hosts = (named ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  const r = await exportMemoryBundle({ outPath: out, dbPath, keyFile, force: args.includes("--force"), attachmentsOnly: { hosts, from, to } });
  console.log(`zemory memory export --attachments-only — wrote ${r.outPath}`);
  const span = `${from ?? "the first"} to ${to ? `${to} (not included)` : "the last"}`;
  console.log(`  ${r.rows?.attachments ?? 0} attachment link(s) of ${hosts.length ? hosts.join(", ") : "every host"}, created ${span} → ${mb(r.bundleBytes)}`);
  console.log("  the receiver: zemory memory import <file> --merge (what it holds already, by sha256, is skipped)");
}

export async function cmdMemoryImport(args: string[]): Promise<void> {
  const bundle = positionalArgs(args.slice(1))[0];
  if (!bundle) {
    console.log("usage: zemory memory import <in.zemory.enc> [--merge] [--key-file <path>] [--db <path>] [--force]");
    console.log("  default: REPLACE the DB (refuses without --force; old DB renamed to .bak-*).");
    console.log("  --merge: ADD sessions/messages/attachments into the existing DB (INSERT OR IGNORE; nothing overwritten).");
    return;
  }
  const keyFile = resolveShareKey(currentProjectRoot(), flagValue(args, "--key-file"));
  if (args.includes("--merge")) {
    // The Drive store is segmented: `global_memory.enc` is only segment 1, sealed long ago; `.002`, `.003`… hold everything
    // after it. Importing the file the docs name read segment 1 alone - measured 29/10, a new machine handed over this way
    // would get 2,793 of 3,519 sessions and nothing after 2 Sept, with no word said. Pointed at segment 1, every segment
    // beside it merges, in order (the same list the Drive sync reads).
    const parts = containerSegments(bundle);
    let r: Awaited<ReturnType<typeof mergeMemoryBundle>> | null = null;
    let sessionsAdded = 0;
    let messagesAdded = 0;
    let attachmentsAdded = 0;
    for (const part of parts) {
      // the store's write queue, as every other writer takes it (jobs/writeturn.ts)
      r = await withWriteTurn(() => mergeMemoryBundle({ bundlePath: part, dbPath: flagValue(args, "--db"), keyFile }));
      sessionsAdded += r.sessionsAdded;
      messagesAdded += r.messagesAdded;
      attachmentsAdded += r.attachmentsAdded ?? 0;
    }
    if (!r) throw new Error(`nothing to import at ${bundle}`);
    console.log(`zemory memory import --merge — ${r.dbPath}${parts.length > 1 ? `  (${parts.length} segments)` : ""}`);
    console.log(
      `  +${sessionsAdded} session(s) · +${messagesAdded} message(s) · +${attachmentsAdded} attachment(s)  (now ${r.sessionsAfter} sessions · ${r.messagesAfter} messages)`,
    );
    const remaining = vectorRemaining(r.dbPath);
    if (remaining) console.log(`  ${remaining} message(s) need embedding → run \`zemory memory embed --all\` to vectorize the new ones.`);
    return;
  }
  const r = await importMemoryBundle({ bundlePath: bundle, dbPath: flagValue(args, "--db"), keyFile, force: args.includes("--force") });
  console.log(`zemory memory import — restored ${r.dbPath}`);
  console.log(`  decrypted ${r.bytes} byte(s) from ${r.bundlePath}`);
  if (r.backupPath) console.log(`  previous DB backup: ${r.backupPath}`);
}
