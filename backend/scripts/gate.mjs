// Entry point of `npm test`: runs `run-tests.mjs` INSIDE A RAM CAGE when possible.
//
// Windows: `gate-cage.ps1` (Job Object) caps the total RAM of the whole process tree (default 4 GB) and lowers
// priority — user settled 2026-08-27 after two gate runs overflowed 16 GB and killed the agent session. Other OSes: no equivalent
// cage here yet ⇒ run the runner directly (the runner still lowers its own priority + turns off the ONNX arena for the model group),
// and SAY CLEARLY that it runs without a cage — silently skipping a protection layer is the kind of failure `02_RULES` forbids.
// ZEMORY_GATE_NO_CAGE=1 forces a direct run on Windows (for debugging PowerShell).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const RUNNER = "backend/scripts/run-tests.mjs";
const CAGE = "backend/scripts/gate-cage.ps1";
const useCage = process.platform === "win32" && process.env.ZEMORY_GATE_NO_CAGE !== "1" && existsSync(CAGE);

let r;
if (useCage) {
  r = spawnSync(
    "powershell",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", CAGE, process.execPath, RUNNER],
    { stdio: "inherit" },
  );
  if (r.error) {
    console.error(`[gate] could not start PowerShell (${r.error.message}) - running WITHOUT the RAM cage.`);
    r = spawnSync(process.execPath, [RUNNER], { stdio: "inherit" });
  }
} else {
  console.log(`[gate] ${process.platform === "win32" ? "ZEMORY_GATE_NO_CAGE=1" : process.platform}: running WITHOUT the RAM cage - only the low priority and the arena switch of the runner are left.`);
  r = spawnSync(process.execPath, [RUNNER], { stdio: "inherit" });
}
process.exit(r.status ?? 1);
