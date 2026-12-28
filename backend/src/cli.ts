#!/usr/bin/env node
// zemory CLI — thin dispatcher. Each verb lives in commands/<group>.ts; this file
// only parses argv and routes (03_STRUCTURE §3: surface is thin, wires a domain).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"),
) as { version: string };

const [cmd, ...args] = process.argv.slice(2);

// SHORTCUT for the hook — must stand BEFORE every other import of the CLI.
//
// Why: `hook stop` runs after EVERY reply turn (per-message capture), and ESM static imports
// are all pulled in before a single line of code runs — meaning every message pays for loading
// all of `ui.ts`, `mcp`, `graph`, `memory`… while the hook needs exactly one module. Measured
// 2026-08-02: whole CLI ~340ms, the real work ~70ms. Loading DYNAMICALLY just what is needed cuts most of that.
// Other commands keep the old path below (switching all to dynamic is a wider refactor than the work
// at hand, and no other command runs on every message).
try {
  // The container reads the committed HS from git for the commands that walk it (plan/30 §3f ⑥); before any module that
  // loads the store. Native: does nothing. `init` assembles the sets as sync does: from the working tree it was refused
  // whenever another session had HS edits in progress (the gate's init tests went red on them, 2026-11-05).
  // `<command> --help` is REFUSED here, once, for every command: usage + exit 1, nothing runs. Commands have no `--help` of
  // their own and most ignore unknown flags, so `zemory init --help` ran a real init (reported from Dept_CTL 2026-10-09).
  // Same contract the heavy-write commands already had (2026-08-22: `memory embed --help` started an hours-long job):
  // unknown flag ⇒ fail with usage, write nothing. One way for all commands. Decided BEFORE the HS snapshot: a refused
  // command copied the whole HS first (16/12: `init --help` 26 s with ZEMORY_HS_FROM_GIT, 0.25 s without; cli-help red in the gate).
  const refusedHelp = Boolean(cmd && cmd !== "help" && (args.includes("--help") || args.includes("-h")));
  if (!refusedHelp && (cmd === "sync" || cmd === "conform" || cmd === "init")) (await import("./docs/hs-snapshot.js")).useHsSnapshot();
  if (refusedHelp) {
    (await import("./commands/help.js")).cmdHelp(cmd);
    process.exitCode = 1;
  } else if (cmd === "hook") {
    const { cmdHook } = await import("./commands/hook.js");
    await cmdHook(args);
  } else if (cmd === "peers") {
    (await import("./commands/peers.js")).cmdPeers(args);
  } else if (cmd === "next") {
    await (await import("./commands/next.js")).cmdNext(args);
  } else if (cmd === "rest") {
    (await import("./commands/rest.js")).cmdRest(args);
  } else if (cmd === "keeper") {
    (await import("./commands/keeper.js")).cmdKeeper(args);
  } else if (cmd === "account") {
    await (await import("./commands/account.js")).cmdAccount(args);
  } else if (cmd === "msg") {
    await (await import("./commands/msg.js")).cmdMsg(args);
  } else if (cmd === "phone") {
    (await import("./commands/phone.js")).cmdPhone(args);
  } else if (cmd === "agent") {
    await (await import("./commands/agent.js")).cmdAgent(args);
  } else if (cmd === "ask") {
    await (await import("./commands/ask.js")).cmdAsk(args);
  } else if (cmd === "gates") {
    await (await import("./commands/gates.js")).cmdGates(args);
  } else if (cmd === "store") {
    (await import("./commands/gates.js")).cmdStore(args);
  } else if (cmd === "impact") {
    (await import("./commands/gates.js")).cmdImpact(args);
  } else if (cmd === "project") {
    await (await import("./commands/project.js")).cmdProject(args);
  } else if (cmd === "tidy") {
    (await import("./commands/tidy.js")).cmdTidy(args);
  } else if (cmd === "vecpost") {
    (await import("./commands/vecpost.js")).cmdVecPost(args);
  } else {
    await runRest();
  }
} catch (error) {
  // One catch point for EVERY command: a thrown error prints one short line + exit 1, not a raw
  // UnhandledRejection stack (e.g. export with a wrong path).
  console.error(`zemory ${cmd ?? ""}: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}

async function runRest(): Promise<void> {
const { startUi } = await import("./ui.js");
const { runMcpStdio } = await import("./mcp.js");
const { runMcpHttp } = await import("./mcphttp.js");
const { cmdGraph } = await import("./commands/graph.js");
const { cmdMemory } = await import("./commands/memory.js");
const { cmdHook } = await import("./commands/hook.js");
const { cmdPlan, cmdDocs, cmdChangelog } = await import("./commands/docs.js");
const {
  cmdInit,
  cmdMigrate,
  cmdSync,
  cmdDoctor,
  cmdArchive,
  cmdValidate,
  cmdConform,
  cmdPaths,
  cmdSetup,
  cmdStructure,
  cmdGrill,
  cmdReindex,
  cmdTodoVerify,
} = await import("./commands/harness.js");
const { cmdHelp } = await import("./commands/help.js");
await main();

async function main(): Promise<void> {
switch (cmd) {
  case "init":
    cmdInit(args);
    break;
  case "sync":
    cmdSync(args);
    break;
  case "migrate":
    cmdMigrate();
    break;
  case "doctor":
    await cmdDoctor();
    break;
  case "ui": {
    // Started under node.exe (the npm shim) while dist/zemory.exe exists ⇒ hand over to it: Task Manager names and
    // icons a process by its exe (2026-10-07: a hand-typed restart showed as "Node.js JavaScript Runtime").
    const { relaunchBranded } = await import("./platform/autostart.js");
    const handed = relaunchBranded(args);
    if (handed) {
      console.log(`zemory ui: started under ${handed.exe}${handed.pid ? ` (pid ${handed.pid})` : ""} — this node.exe exits.`);
      break;
    }
    // `--no-window`: start daemon + serve, do not open the window (smoke-test / restart by an agent).
    await startUi({ window: !args.includes("--no-window") });
    break;
  }
  case "archive":
    cmdArchive(args);
    break;
  case "validate":
    cmdValidate();
    break;
  case "selfupdate":
    await (await import("./commands/selfupdate.js")).cmdSelfUpdate(args);
    break;
  case "conform":
    cmdConform(args);
    break;
  case "paths":
    cmdPaths(args);
    break;
  case "sweep":
    (await import("./commands/sweep.js")).cmdSweep(args);
    break;
  case "reindex":
    cmdReindex();
    break;
  case "todo":
    cmdTodoVerify(args);
    break;
  case "plan":
    await cmdPlan(args);
    break;
  case "docs":
    await cmdDocs(args);
    break;
  case "changelog":
    await cmdChangelog(args);
    break;
  case "memory":
    await cmdMemory(args);
    break;
  case "mcp":
    // stdio is the default path (the host spawns the process itself). `--http` for hosts that CANNOT spawn:
    // an agent in a VM/sandbox, or a host that only speaks HTTP. Same tool set.
    if (args.includes("--http")) {
      const at = args.indexOf("--port");
      const port = at >= 0 ? Number(args[at + 1]) : undefined;
      if (at >= 0 && (!Number.isInteger(port) || port! < 1 || port! > 65535)) {
        console.error("zemory mcp --http: --port needs a valid port number (1-65535).");
        process.exitCode = 1;
        break;
      }
      await runMcpHttp(port);
    } else {
      await runMcpStdio();
    }
    break;
  case "hook":
    await cmdHook(args);
    break;
  case "grill":
    cmdGrill();
    break;
  case "structure":
    cmdStructure();
    break;
  case "graph":
    await cmdGraph(args);
    break;
  case "setup":
    cmdSetup(args);
    break;
  case "--version":
  case "-v":
    console.log(`zemory ${VERSION.version}`);
    break;
  default:
    cmdHelp();
}
}
}
