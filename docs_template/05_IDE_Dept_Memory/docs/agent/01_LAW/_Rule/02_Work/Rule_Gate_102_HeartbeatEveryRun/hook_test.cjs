// hook_test.cjs - the session flow of Rule_Gate_102 that the stateless gate.json examples cannot replay: a wrapped background
// run, then other calls before and after its watch. v1 locked the session (every call blocked, the arming Monitor call too):
// this test fails on any lock. Run: node hook_test.cjs (exit 0 = green).
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { check } = require("./hook.cjs");

// one fixed folder, reused: a fresh label and session each run, so nothing is deleted
const root = path.join(os.tmpdir(), "zemory-hb102-test");
const policy = { rules_file: "docs/agent/01_LAW/_Rule", flags_dir: "docs/.harness-state" };
const W = "node docs/agent/01_LAW/_Rule/02_Work/Rule_Gate_102_HeartbeatEveryRun/heartbeat.mjs";
const run = String(Date.now()), sid = "flow-" + run, label = "t" + run;
const call = (tool_name, tool_input) => check({ tool_name, tool_input, session_id: sid }, root, policy);
const fails = [];
const expect = (what, got, blocked) => { if (Boolean(got) !== blocked) fails.push(what + ": expected " + (blocked ? "BLOCK" : "pass")); };
try {
  expect("wrapped background run", call("Bash", { run_in_background: true, command: W + " --every 60 --stall 600 --expect 600 --label " + label + ' --basis "last run 10 min" -- node x.js' }), false);
  const later = Date.now() + 5000;
  const realNow = Date.now;
  Date.now = () => later;
  expect("the arming Monitor call", call("Monitor", { timeout_ms: 1800000, command: W + " --watch " + label }), false);
  expect("first other call before the watch: one reminder", call("Read", { file_path: "a.md" }), true);
  expect("the same call retried", call("Read", { file_path: "a.md" }), false);
  expect("any later call: never a lock", call("Bash", { command: "git status" }), false);
  fs.mkdirSync(path.join(root, "docs/.harness-state/heartbeat"), { recursive: true });
  fs.writeFileSync(path.join(root, "docs/.harness-state/heartbeat/" + label + ".watched"), "1");
  expect("after the watch", call("Edit", { file_path: "b.md", old_string: "x", new_string: "y" }), false);
  Date.now = realNow;
} finally { /* the folder stays for the next run */ }
if (fails.length) { console.log("RED\n" + fails.join("\n")); process.exit(1); }
console.log("GREEN: the background flow reminds once and never locks");
