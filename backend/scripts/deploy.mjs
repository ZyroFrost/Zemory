// Brings this tree into the running app, the one way in: the gate of the number, the compile, the chat program's build, the start again at a moment when
// no sync or merge of a law runs, and the proof - /ping answers with the new number. A hidden session lives through it, at work (29/12) or idle for 42 minutes (30/12).
//   node backend/scripts/deploy.mjs [--rust] [--dry]     --rust: zemory-chat is built and pinned too · --dry: the gate and what a start again would cut now
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { syncDist } from "./build-dist.mjs";
import { staleNumber } from "./version-gate.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)).replace(/[\\/]$/, ""), APP = "http://127.0.0.1:4444", has = (f) => process.argv.includes(f);
const say = (s) => console.log(`${new Date().toTimeString().slice(0, 8)} ${s}`), rest = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (script, env = process.env) => execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", windowsHide: true, timeout: 90_000, maxBuffer: 32e6, env });
const get = async (path, ms = 10_000) => (await fetch(APP + path, { signal: AbortSignal.timeout(ms) })).json();
const node = (...a) => { const r = spawnSync(process.execPath, a, { cwd: ROOT, stdio: "inherit", windowsHide: true }); if (r.status !== 0) throw new Error(`${a[0]} failed`); };
const processes = () => JSON.parse(ps("ConvertTo-Json -Compress @(Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(claude|zemory|node)' } | ForEach-Object { [pscustomobject]@{ pid=[int]$_.ProcessId; ppid=[int]$_.ParentProcessId; name=[string]$_.Name; cmd=[string]$_.CommandLine } })"));

/** What a start again would cut: a sync, a run the app itself started, a merge of a law (it writes dist/ too). A review of a law runs detached and lives
 *  through it (runner.ts startHidden): waiting for one held a build back for over an hour (29/12). */
const CUT = [/\bgates merge \S+/, /\bsyncrun\b/, /cli\.js"? (?:memory )?sync\b/];
function cut(procs, app) {
  const out = [];
  for (const p of procs) {
    if (p.ppid === app && p.name === "claude.exe") out.push(`a run of the app (${p.pid})`);
    if (!/^(node|zemory)/.test(p.name) || p.cmd.includes("heartbeat.mjs")) continue;
    const hit = CUT.map((re) => re.exec(p.cmd)?.[0]).find(Boolean);
    if (hit) out.push(`${hit.replace(/^cli\.js"? /, "")} (${p.pid})`);
  }
  return out;
}
/** The app that runs now, null when none does. One that is only busy answers late (over 10 s, 29/12): its process says it is there, never a second one is started. */
async function running() {
  for (let i = 0; i < 6; i++) { try { return await get("/ping"); } catch { await rest(2000); } }
  const p = processes().find((x) => /^(zemory|node)/.test(x.name) && /cli\.js"? ui\b/.test(x.cmd));
  return p ? { pid: p.pid, version: "an app that does not answer" } : null;
}
const views = async () => (await get("/chat/events?after=0&wait=0", 15_000)).views ?? [];

function build() {
  const next = join(tmpdir(), `zemory-dist-next-${process.pid}`);
  try {
    node(join(ROOT, "node_modules", "typescript", "bin", "tsc"), "-p", ROOT, "--outDir", next);
    const r = syncDist(next, join(ROOT, "dist"));
    say(`dist/: ${r.copied} file(s) brought in, ${r.removed} stale removed`);
  } finally { rmSync(next, { recursive: true, force: true }); }
  node("backend/scripts/build-stamp.mjs");
  if (has("--rust")) node("backend/scripts/chat-exe.mjs", "--pack");
}

/** A moment when a start again cuts nothing, at most 4 minutes away; null when none came. */
async function moment() {
  let last = "";
  for (const end = Date.now() + 240_000; Date.now() < end; await rest(5000)) {
    try {
      const app = (await get("/ping")).pid, waits = [...cut(processes(), app), ...((await get("/sync-status")).running ? ["sync"] : [])];
      const line = waits.length ? `waits on: ${waits.join(", ")}` : "nothing a start again would cut";
      if (line !== last) say((last = line));
      if (!waits.length || has("--dry")) return { app, views: await views() };
    } catch (e) { say(`not measured: ${String(e.message).split("\n")[0].slice(0, 160)}`); }
  }
  return null;
}

async function main() {
  const number = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version, was = await running();
  const why = staleNumber(ROOT) || (was?.version === number ? `the app runs ${number} already: a new build gets a new number` : "");
  if (why) { say(`REFUSED: ${why}`); return 1; }
  say(`${was?.version ?? "no app"} -> ${number}`);
  if (!has("--dry")) build();
  const found = was && (await moment());
  if (has("--dry")) return 0;
  if (was && !found) { say("no such moment in 4 minutes: the new build lies in dist/, the app still runs the old one - run this again"); return 1; }

  // started as a boot starts it: with nothing of this session in its environment
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDECODE|CLAUDE_CODE_|CLAUDE_PROJECT_DIR|CLAUDE_ENV|ZEMORY_KEEPER)/i.test(k))), started = Date.now();
  const stop = found ? `Stop-Process -Id ${found.app} -Force -Confirm:$false; Start-Sleep -Seconds 1; ` : "";
  ps(`${stop}Start-Process -FilePath '${ROOT}\\dist\\zemory.exe' -ArgumentList '"${ROOT}\\dist\\cli.js" ui' -WorkingDirectory '${ROOT}' -WindowStyle Hidden`, env);
  let now = null;
  while (!now && Date.now() - started < 90_000) { try { const p = await get("/ping", 2000); if (p.pid !== found?.app) now = p; } catch { await rest(400); } }
  if (now?.version !== number) { say(now ? `the app answers ${now.version}, not ${number}` : "the app did not come back within 90 s"); return 3; }
  say(`the app answers ${now.version} after ${((Date.now() - started) / 1000).toFixed(1)} s (pid ${now.pid})`);

  const before = found?.views ?? []; let after = [];
  for (const end = Date.now() + 45_000; Date.now() < end && after.length < before.length;) { await rest(2500); try { after = await views(); } catch { /* not up yet */ } }
  say(`open sessions ${before.length} -> ${after.length}; hidden ones: ${before.filter((v) => v.own).map((v) => `${v.name} ${after.some((n) => n.session === v.session) ? "there" : "GONE"}`).join(", ") || "none"}`);
  return 0;
}
process.exitCode = await main();
