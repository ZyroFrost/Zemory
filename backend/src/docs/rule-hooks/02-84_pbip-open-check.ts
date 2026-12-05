// 02-84 — a .pbip opens only when pbi_gate --open-check finds nothing that breaks the file (a department repo's own hook,
// up to the store 2026-10-18). Design and warehouse findings never block the opening. Bounded below the host's hook
// timeout: a guard killed by the host lets every other rule's check go with it.
import { hook } from "./shared.js";

export default hook("02-84_pbip-open-check.cjs", String.raw`
const { spawnSync } = require("node:child_process");
const OPEN_CAP_MS = 40000;
function check(payload, root, policy) {
  try {
    const cmd = String((payload.tool_input || {}).command || "");
    // 04/12: the aliases (ii · saps), Explorer and PBIDesktop open it too, and so does the report's definition.pbir
    if (!/\.pbi[pr]\b/i.test(cmd) || !/start-process|invoke-item|\bstart\b|^\s*&\s*['"]|(^|[\s;&|(])(ii|saps|explorer(\.exe)?|pbidesktop(\.exe)?)\s/i.test(cmd)) return null;
    const m = cmd.match(/["']([^"']*\.pbi[pr])["']/i) || cmd.match(/(\S*\.pbi[pr])/i);
    if (!m) return null;
    const gate = path.join(root, "scripts", "pbi_gate.py");
    if (!fs.existsSync(gate)) return null;
    const file = path.isAbsolute(m[1]) ? m[1] : path.join(root, m[1]);
    // a .pbir sits in <name>.Report/: the report's folder is the one above it
    const reportDir = /\.pbir$/i.test(file) ? path.dirname(path.dirname(file)) : path.dirname(file);
    let strict = null;
    try {
      const cfg = JSON.parse(fs.readFileSync(path.join(root, "config", "pbi-gate.json"), "utf8"));
      for (const [k, v] of Object.entries(cfg.strict_page || {})) if (reportDir.replace(/\\/g, "/").toLowerCase().includes(k.toLowerCase())) strict = v;
    } catch { /* no settings: the light check */ }
    const args = [gate, reportDir, "--open-check", ...(strict ? ["--page", strict] : [])];
    // the Python the repo declares (config/runtime.json, slot Software_149_Program: <data root>\Software\Dev\Python\<version>\
    // App\python.exe on the drive holding _ConfigVault, as bin/_python.cmd resolves it) - never py, never a bare python from PATH.
    // The drive holding the repo comes first: a backup drive can carry a full copy of the tree (_ConfigVault and Software\).
    const runners = [];
    try {
      const ver = JSON.parse(fs.readFileSync(path.join(root, "config", "runtime.json"), "utf8")).python;
      const own = path.parse(path.resolve(root)).root.charAt(0).toUpperCase();
      for (const d of [own, ...["E", "D", "C"].filter((x) => x !== own)]) {
        if (!ver || !fs.existsSync(d + ":\\_ConfigVault")) continue;
        const exe = d + ":\\Software\\Dev\\Python\\" + ver + "\\App\\python.exe";
        if (fs.existsSync(exe)) { runners.push([exe, []]); break; }
      }
    } catch { /* no declaration: nothing to run */ }
    let r = null;
    for (const [exe, pre] of runners) {
      r = spawnSync(exe, [...pre, ...args], { cwd: root, encoding: "utf8", timeout: OPEN_CAP_MS, windowsHide: true,
        env: Object.assign({}, process.env, { PYTHONIOENCODING: "utf-8" }) });
      // not found, or the Windows store stub that stands in for a missing python (9009): try the next one
      if (!(r.error && r.error.code === "ENOENT") && r.status !== 9009) break;
    }
    // the gate cannot run, ran out of time, or found nothing that breaks the file: do not block. Only the gate's own
    // finding lines block - an exit code alone (a missing interpreter, a crash) never does
    if (!r || r.error || r.status === null || r.status === 0 || r.status === 2 || r.status === 3) return null;
    const found = String(r.stdout || "").split("\n").filter((l) => /^\s+X /.test(l));
    if (!found.length) return null;
    return blocked(root, policy, "02-84", "this opens " + path.basename(m[1]) + " while it is BROKEN (Desktop would refuse it or open it " +
      "with issues). Fix these, then open again - scripts/pbi_gate.py " + path.relative(root, reportDir) + " --open-check:\n\n" +
      found.join("\n"));
  } catch { return null; }
}`, true);
