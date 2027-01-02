// `zemory project move <from> <to> [--apply] [--claude-config <file>]...` — move a project folder and everything that
// remembers it by path (memory/projectmove.ts). Without --apply it only prints what would change.
// --claude-config: another Claude Code settings file carrying the same "projects" map (a claude-swap slot copy).
//
// --apply is the whole move in one command (02/01, zemory's own repo renamed on the second machine): the daemon is stopped so
// that nothing starts it again from the old path, the folder is renamed, every link to it is re-pointed at once, and the
// daemon comes back from where the install now is - also when the move stops half way.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { uiPort } from "../core/config.js";
import { linksInto } from "../memory/movelinks.js";
import { hostForm, hostRoot, swapPrefix, under } from "../memory/movepaths.js";
import { projectMove, renameClaudeProjectKey, type MoveOptions, type MoveReport } from "../memory/projectmove.js";
import { daemonPid, holdDaemon, startDaemon } from "../platform/daemon-hold.js";
import { programsUnder, stopProgramsUnder } from "../platform/programs-under.js";
import { RUNTIME } from "../util/runtime.js";

/** Set for the run that finishes a move of zemory's own folder from the new place. */
const SECOND_HALF = "ZEMORY_MOVE_SECOND_HALF";

const stop = (...lines: string[]): void => {
  for (const l of lines) console.log(l);
  process.exitCode = 1;
};
const real = (p: string): string => {
  try {
    return realpathSync.native(p);
  } catch {
    return p;
  }
};

/** The move itself; null = it did not run or stopped, and the reason is printed. `waitS`: how long a held folder is tried again. */
async function moveFolder(from: string, to: string, opts: MoveOptions, waitS = 0): Promise<MoveReport | null> {
  for (let left = waitS; ; left--) {
    try {
      const r = projectMove(from, to, opts);
      if (!r.blockers.length) return r;
      stop("zemory project move: cannot move — nothing was changed:", ...r.blockers.map((b) => `  ✗ ${b}`));
      return null;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? "";
      if (!/^(EACCES|EPERM|EBUSY)$/.test(code)) throw e;
      if (left > 0) {
        await new Promise((r) => setTimeout(r, 1000)); // a program just stopped lets go of its files a moment later
        continue;
      }
      // Windows refuses to rename a folder while any program holds a file or a folder inside it (measured 28/10: a closed VS
      // Code window left two helper processes on .git and the root, Explorer kept a subfolder) - the error names none of them
      stop(
        `zemory project move: ${code} — a program holds a file or folder inside ${from} (an editor window, Explorer, a terminal standing in it, a file watcher).`,
        "  Close it and run again: every step looks at the current state first, so a run stopped here simply continues.",
      );
      return null;
    }
  }
}

function printReport(r: MoveReport, apply: boolean): void {
  console.log(`zemory project move${apply ? "" : " (dry run)"}: ${r.from} → ${r.to}`);
  for (const s of r.steps) console.log(`  ${s.n ? (apply ? "✓" : "→") : "·"} ${s.what.padEnd(48)} ${String(s.n).padStart(5)}${s.note ? "   " + s.note : ""}`);
  if (r.brokenLinks.length) {
    stop(
      `  ✗ ${r.brokenLinks.length} link(s) could not be re-pointed and still lead to the old place. Run this command again, or by hand:`,
      ...r.brokenLinks.map((l) => `      ${l.link}  →  ${swapPrefix(l.target, r.from, r.to)}`),
    );
  }
}

function printExtra(files: string[], r: MoveReport, apply: boolean): void {
  for (const f of files) {
    const n = renameClaudeProjectKey(f, r.from, r.to, apply);
    console.log(`  ${n ? (apply ? "✓" : "→") : "·"} ${("claude config " + f).padEnd(48)} ${String(n).padStart(5)}`);
  }
}

/**
 * zemory's own folder: the code this process runs on lies in it, and the SQLite library it has not loaded yet would be looked
 * for at the old path. So this process does only the rename and the links, and the same command run from the new place does
 * the rest - every step looks at the current state first. It opens no database: Global Memory can lie in the folder, and an
 * open file holds it (a loaded library does not, measured 02/01).
 */
async function moveOwnFolder(from: string, to: string, newInstall: string, extra: string[]): Promise<boolean> {
  for (const p of [from, ...linksInto(from).map((l) => l.link)]) await stopProgramsUnder(join(p, "dist"), console.log);
  const r = await moveFolder(from, to, { apply: true, folderOnly: true }, 30);
  if (!r) return false;
  printReport(r, true);
  console.log("  … the rest runs from the new place:");
  const args = [join(newInstall, "dist", "cli.js"), "project", "move", from, to, "--apply", ...extra.flatMap((f) => ["--claude-config", f])];
  const c = spawnSync(process.execPath, args, { cwd: newInstall, stdio: "inherit", windowsHide: true, env: { ...process.env, [SECOND_HALF]: "1" } });
  if (c.status !== 0) process.exitCode = c.status || 1;
  return true;
}

export async function cmdProject(args: string[]): Promise<void> {
  const [verb, fromArg, toArg] = args;
  const apply = args.includes("--apply");
  const extra: string[] = [];
  for (let i = 0; i < args.length; i++) if (args[i] === "--claude-config" && args[i + 1]) extra.push(resolve(args[i + 1]));
  const known = new Set(["--apply", "--claude-config"]);
  const unknown = args.filter((a, i) => a.startsWith("-") && !known.has(a) && args[i - 1] !== "--claude-config");
  if (verb !== "move" || !fromArg || !toArg || fromArg.startsWith("-") || toArg.startsWith("-") || unknown.length) {
    stop(
      unknown.length ? `zemory project: unknown flag: ${unknown.join(" ")}` : "zemory project: usage",
      "  usage: zemory project move <from> <to> [--apply] [--claude-config <file>]...",
    );
    return;
  }
  const from = hostForm(fromArg);
  const to = hostForm(toArg);
  if (!apply) {
    const plan = await moveFolder(from, to, {});
    if (!plan) return;
    printReport(plan, false);
    printExtra(extra, plan, false);
    console.log("  Add --apply to write. It stops the daemon for the move and starts it again after.");
    return;
  }
  const pid = await daemonPid(uiPort());
  if (RUNTIME === "docker" && pid) {
    // In the container the daemon is the container's own process, so it can never be stopped from here (measured 28/10):
    // the host's zemory command stops the container and runs the move in a one-off container beside it.
    stop("zemory project move: this runs inside the daemon's container — run it from the host's zemory command, which stops the container, moves in a one-off container with ~/.claude writable, and starts it again. Nothing was changed.");
    return;
  }

  const install = real(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const inside = !process.env[SECOND_HALF] && under(install, real(from)); // zemory's own folder moves
  const newInstall = inside ? swapPrefix(install, real(from), to) : install;
  // Another drive: the source is copied and stays, so nothing this process runs on goes away and one run does it all.
  const own = inside && hostRoot(from) === hostRoot(to);
  if (!(await moveFolder(from, to, { folderOnly: true }))) return; // what forbids the move is said before the daemon is touched
  if (own) {
    // the Chat keeper holds the hidden sessions: it runs from data/, and stopping it would cut them
    const busy = (await Promise.all([from, ...linksInto(from).map((l) => l.link)].map((p) => programsUnder(join(p, "data"))))).flat();
    if (busy.length) {
      stop(`zemory project move: programs run from inside the folder (${[...new Set(busy)].join(" · ")}) — close the sessions of the Chat page first. Nothing was changed.`);
      return;
    }
  }
  // A scan running between the steps would read the renamed session folder as new files.
  const held = await holdDaemon(pid);
  if (!held.down) {
    stop("zemory project move: the daemon runs and could not be stopped — quit it (tray ▸ Quit), then run again. Nothing was changed.");
    return;
  }
  let home = install;
  process.chdir(homedir()); // a process standing in the folder holds it
  try {
    if (own) {
      if (await moveOwnFolder(from, to, newInstall, extra)) home = newInstall;
      return;
    }
    const r = await moveFolder(from, to, { apply: true });
    if (!r) return;
    home = newInstall;
    printReport(r, true);
    printExtra(extra, r, true);
  } finally {
    if (held.was) console.log(startDaemon(home) ? `  ✓ the daemon starts again from ${home}` : `  ✗ no build at ${home}: start zemory by hand`);
  }
  // The move renames the session folder only; the skill's steps 2-3 are still to do (Skill_Harness_RepoMove), and no other
  // place says so at the moment it matters (28/10: the SasinHub move ran without the skill being opened).
  console.log("  Done. Next, by skill harness-repo-move (Skill_Harness_RepoMove):");
  console.log("  2. point the old sessions at the new path: in ~/.claude/projects/<new session folder>/*.jsonl, back up first, then edit");
  console.log("     cwd · trackingPath (paths) and customTitle · agentName (<Repo>_<Brand>_<d-m-yyyy>) value by JSON value, never a line-wide replace;");
  console.log("  3. accept with the whole table: folder · git log -1 and status unchanged · `zemory conform --gate` in the new folder ·");
  console.log("     0 old names in those fields · `zemory peers --all --check` · an old session reopened; then list what still points at the old path.");
}
