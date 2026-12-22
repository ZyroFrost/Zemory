// `zemory selfupdate` — pull the new version of the tool ITSELF and rebuild, in ONE command.
//
// Why this command exists (user settled 2026-08-23): the yellow chip + hook already knew how to say *"there is a new version"*
// (shared channel stamp, `share.ts §VERSION STAMP`), but people/agents in other repos still had to remember
// four commands — while the ledger says plainly: *"A repo on the SAME machine can do it RIGHT AWAY; the other machine waits for a push."* One
// copy-paste command is enough for the agent over there to apply it itself, without waiting for anyone to remind it.
//
// Why it does NOT run by itself (user settled in the same round): an automatic `git pull` into a tree that may have another agent
// session working in it overwrites someone's work — running straight into `02_RULES §Project scope`.
// This command only runs when SOMEONE TYPES IT.
//
// One updater, two doors (constitution article 17): this command asks about local edits, then runs the same
// backend/scripts/selfupdate-run.mjs the app's Update button runs, in the foreground. The two doors had drifted - the button
// stopped neither the tray nor merged a diverged branch, so a machine left behind came back on its old build after every
// press. The steps (pull to the newest commit, stop what holds dist/, check Node, build, relaunch) now live in one place.

import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { runtimeOutsideDist, underDist } from "../platform/runtime-copy.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { appVersion } from "../core/config.js";
import { cmpSemver } from "../util/semver.js";
import { npmInvocation } from "../platform/npm.js";
import { uiPort } from "../ui.js";
import { refreshRemoteVersion } from "../update/remote-version.js";
import { localChangePlan, setAsideClashes } from "../update/local-changes.js";
import { logsDir } from "../logging/daemon-log.js";
import { createInterface } from "node:readline/promises";

/** Repo root of the tool itself (dist/commands/… → up two levels). */
function toolRoot(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "..");
}

/** The pid of the running daemon of this install (its /ping answer), or 0 when none answers. */
async function daemonPid(): Promise<number> {
  try {
    // 3 s: a daemon busy starting up answers late (measured 04/12 with 600 ms: no answer, so no relaunch was asked for)
    const r = await fetch(`http://127.0.0.1:${uiPort()}/ping`, { signal: AbortSignal.timeout(3000) });
    const b = (await r.json()) as { app?: string; pid?: number };
    return b?.app === "zemory" && b.pid ? b.pid : 0;
  } catch {
    return 0;
  }
}

/** One question per clashing file on a terminal; Enter = keep yours (the answer that loses nothing). */
async function askEach(paths: string[]): Promise<string[]> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const keep: string[] = [];
  try {
    for (const p of paths) {
      const a = (await rl.question(`    ${p} — [k]eep yours / [t]ake the new one? (k) `)).trim().toLowerCase();
      if (a !== "t") keep.push(p);
    }
  } finally {
    rl.close();
  }
  return keep;
}

/**
 * The runtime the updater runs on. A runtime that lies under dist/ (dist/zemory.exe) would lock the folder the build is about
 * to delete, so it is copied to the OS temp folder first - the same rule the Update button follows.
 */
function updaterRuntime(root: string): string {
  const exe = runtimeOutsideDist("updater", { fresh: true, dist: join(root, "dist") });
  if (exe === process.execPath && underDist(exe, join(root, "dist"))) throw new Error("cannot stage the updater binary outside dist/");
  return exe;
}

export async function cmdSelfUpdate(args: string[] = []): Promise<void> {
  const known = ["--dry-run", "--check", "--keep-local", "--take-new", "--skills"];
  const bad = args.filter((a) => a.startsWith("--") && !known.includes(a));
  if (bad.length || (args.includes("--keep-local") && args.includes("--take-new"))) {
    console.log(`zemory selfupdate: ${bad.length ? `unknown flag ${bad.join(" ")}` : "--keep-local and --take-new are opposite answers"}`);
    console.log("  usage: zemory selfupdate [--check] [--dry-run] [--keep-local | --take-new] · --skills [--dry-run]");
    process.exitCode = 1;
    return;
  }
  const dryRun = args.includes("--dry-run");
  const root = toolRoot();

  // ── `--skills`: the machine's own skills (~/.claude/skills) brought to the HS of this build, nothing else ──────────
  if (args.includes("--skills")) {
    const { installMachineSkills, machineSkillsReport } = await import("../docs/machine-skills.js");
    const steps = installMachineSkills({ dryRun });
    console.log(`zemory selfupdate --skills${dryRun ? " (dry-run)" : ""} — ${steps.length} machine skill(s) in HS`);
    for (const l of machineSkillsReport(steps)) console.log(l);
    return;
  }

  // ── `--check`: MEASURE ONLY, touch nothing ──────────────────────────────────────
  // This is the REAL measurement (with network) behind every reminder surface: the daemon launches exactly this command in a child
  // process when the cache expires, and a person typing it by hand can run it to know at once. Kept apart from the
  // UPDATE run because the two jobs are of different grades: measuring is reading, updating overwrites the code tree.
  if (args.includes("--check")) {
    const have = appVersion();
    const c = refreshRemoteVersion(root, undefined, appVersion());
    if (!c.ok) {
      console.log(`zemory selfupdate --check — could not measure the latest version: ${c.error ?? "?"}`);
      process.exitCode = 1;
      return;
    }
    const newer = cmpSemver(c.latest ?? "", have) > 0;
    console.log(`zemory selfupdate --check — running ${have || "?"} · git origin ${c.latest} (${c.commit ?? "?"})`);
    console.log(newer ? "  ⚠ NEW VERSION AVAILABLE — apply with: `zemory selfupdate`" : "  ✓ already the latest version.");
    return;
  }

  const before = appVersion();
  console.log(`zemory selfupdate — ${root} (running ${before || "?"})`);

  if (!existsSync(join(root, ".git"))) {
    console.log("  ✗ this is not a source install (no .git found) — cannot update itself.");
    process.exitCode = 1;
    return;
  }

  // ── LATCH 1: LOCAL EDITS — ASK, NEVER OVERWRITE (plan/27 §2f) ──────────────
  // A pull over uncommitted edits is how someone else's work gets lost — the tool's repo often has an agent session
  // open. Only the files the update ALSO changes need an answer; an edit the update does not touch rides through intact.
  const plan = localChangePlan(root);
  if (!plan.ok) {
    console.log(`  ✗ could not compare local edits with the update: ${plan.error}`);
    process.exitCode = 1;
    return;
  }
  let keep: string[] = [];
  if (plan.dirty.length) {
    console.log(`  · ${plan.dirty.length} uncommitted change(s); ${plan.clash.length} of them also changed by the update${plan.same.length ? ` (${plan.same.length} more already equal to the update: taken as they are)` : ""}.`);
    if (plan.clash.length) {
      const all = plan.clash.map((c) => c.path);
      if (args.includes("--keep-local")) keep = all;
      else if (args.includes("--take-new")) keep = [];
      else if (process.stdin.isTTY && !dryRun) keep = await askEach(all);
      else {
        for (const p of all) console.log(`      ${p}`);
        console.log("    ? keep your version of these files, or take the new one? Run again with one of:");
        console.log("        zemory selfupdate --keep-local   your version stays on top of the update");
        console.log("        zemory selfupdate --take-new     the new version; yours is kept in data/selfupdate-keep/");
        process.exitCode = 1;
        return;
      }
    }
  }

  if (dryRun) {
    console.log(`  (--dry-run) would run backend/scripts/selfupdate-run.mjs: pull to the newest commit · check Node · stop what holds dist/ · npm install · npm run build · npm link${plan.clash.length ? ` · keep ${keep.length}, take ${plan.clash.length - keep.length}` : ""}`);
    return;
  }

  const helper = join(root, "backend", "scripts", "selfupdate-run.mjs");
  if (!existsSync(helper)) {
    console.log(`  ✗ missing updater: ${helper}`);
    process.exitCode = 1;
    return;
  }
  const sideline = [...plan.clash, ...plan.same]; // an identical file is taken, never kept: no question, still restorable
  const aside = sideline.length ? setAsideClashes(root, sideline, keep) : "";
  if (aside) console.log(`  · local versions of ${sideline.length} file(s) copied to ${aside}`);
  // The updater stops the daemon itself (--kill 1), right before it needs dist/, and brings it back on every way out. Its
  // heartbeat gets the exit mark first (--beat): no hook or window starts the old build mid-update (platform/daemon-revive.ts).
  const pid = await daemonPid();
  const inv = npmInvocation([]);
  const r = spawnSync(updaterRuntime(root), [
    helper,
    "--root", root,
    "--pid", String(pid),
    "--kill", "1",
    "--beat", join(logsDir(), "daemon-heartbeat"),
    "--relaunch", pid ? "1" : "0",
    "--link", "1",
    "--npm-cmd", inv.cmd,
    "--npm-prefix", JSON.stringify(inv.args),
    "--npm-shell", inv.shell ? "1" : "0",
    ...(aside ? ["--keep-dir", aside] : []),
  ], { cwd: root, stdio: "inherit", windowsHide: true });
  if (r.status !== 0) {
    console.log(`  ✗ the update stopped (exit ${r.status ?? r.error?.message ?? "?"}) — the reason is above and in data/logs/selfupdate.log`);
    process.exitCode = 1;
    return;
  }
  // Measure again now: a cache holding the previous round's number keeps the chip saying "new version" right after an
  // update, which reads as "the update did not take". Cheap: the sha just pulled is already on disk.
  refreshRemoteVersion(root, undefined, appVersion());
  console.log(`  ✓ done: ${before || "?"} → ${appVersion() || "?"}`);
  // the machine skills of the NEW build: this process still runs the old code, so the new one is asked (the daemon the
  // updater brought back does the same at its start)
  spawnSync(process.execPath, [join(root, "dist", "cli.js"), "selfupdate", "--skills"], { cwd: root, stdio: "inherit", windowsHide: true });
}
