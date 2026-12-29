// zemory keeper - the harness keeper that repairs the marks of the rail by itself (jobs/keeper.ts, plan/44 §5b).
import { existsSync, readFileSync } from "node:fs";
import { changeKeeper, keeperLog, keeperRun, keeperSweep, readKeeper } from "../jobs/keeper.js";

const USAGE = [
  "zemory keeper [--log] | sweep | run <repo folder> | --off | --on",
  "  (no flag)   what the keeper did last in each repo, and the marks it handed to a session at work there",
  "  sweep       one look now, the one the app takes every 10 minutes: repairs by script, writes to the session at work, opens the agent for one repo at most",
  "  run         the agent's run in one repo (the look starts it); measures before and after",
  "  --off/--on  the keeper of this machine   --log  the last 20 lines of what it did",
];

function list(): void {
  const s = readKeeper();
  console.log(`zemory keeper: ${s.off ? "OFF" : "on"}`);
  const row = (at: number, what: string, name: string, rest: string): { at: number; line: string } =>
    ({ at, line: `  ${what.padEnd(8)} ${name.padEnd(24)} ${new Date(at).toISOString().slice(0, 16)}  ${rest}` });
  const rows = [
    ...Object.values(s.notes).map((n) => row(n.at, n.end ?? "running", n.name, `${n.before} → ${n.left ?? "?"}${n.costUsd !== undefined ? `  $${n.costUsd.toFixed(2)}` : ""}  ${n.why ?? ""}`)),
    ...Object.values(s.asked).map((a) => row(a.at, "asked", a.name, `the session at work: ${a.to}`)),
  ];
  for (const r of rows.sort((a, b) => b.at - a.at)) console.log(r.line);
}

export function cmdKeeper(args: string[]): void {
  const [verb, root] = args;
  if (!args.length) list();
  else if (args.length === 1 && (verb === "--off" || verb === "--on")) {
    changeKeeper((s) => { s.off = verb === "--off"; });
    console.log(`zemory keeper: ${verb === "--off" ? "OFF" : "on"}`);
  } else if (args.length === 1 && verb === "--log") {
    console.log(existsSync(keeperLog()) ? readFileSync(keeperLog(), "utf8").trimEnd().split("\n").slice(-20).join("\n") : "zemory keeper: nothing done yet");
  } else if (args.length === 1 && verb === "sweep") console.log(keeperSweep().join("\n") || "zemory keeper: nothing to do now");
  else if (args.length === 2 && verb === "run" && existsSync(root)) {
    const n = keeperRun(root);
    console.log(`zemory keeper: ${n.name} ${n.before} → ${n.left} mark(s), ${n.end}`);
  } else {
    for (const l of USAGE) console.log(l);
    process.exitCode = 1;
  }
}
