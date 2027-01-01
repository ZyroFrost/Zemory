// `zemory conform --layout` with no root, its second half: this machine against the person's other machines (docs/machine-places.ts, Struc_Disk_Data § Several
// machines of one owner). `--places` prints every thing with its path on each machine: what a new machine is set up from.
import { otherMachineGates } from "../docs/machine-gates.js";
import { driftLine, measurePlaces, placeDrift, placeId, toolsOnSystemDrive } from "../docs/machine-places.js";

export function conformMachines(args: string[], here = measurePlaces(), machines = otherMachineGates()): void {
  const own = new Set(here.map(placeId)), others = machines.filter((m) => m.places?.length), tools = toolsOnSystemDrive(here);
  for (const t of tools) console.log(`  ✗ [${t.check}] ${t.path}\n      → ${t.fix}`);
  if (!others.length) console.log("zemory conform --layout — no other machine has sent its list yet (it travels with the docs of zemory, every 6 hours)");
  let off = tools.length;
  for (const m of others) {
    const drift = placeDrift(here, [m]), both = (m.places ?? []).filter((p) => own.has(placeId(p))).length;
    off += drift.length;
    console.log(`zemory conform --layout — this machine against ${m.host} (its list of ${m.at.slice(0, 16)}Z): ${both} thing(s) on both, ${drift.length} by another path`);
    for (const d of drift) console.log(`  ✗ [${d.how}-differs] ${driftLine(d)}`);
  }
  if (off) process.exitCode = 1;
  if (!args.includes("--places")) return;
  const rows = new Map<string, string[]>(here.map((p) => [placeId(p), [`${p.kind} ${p.name}`, `here ${p.path}`]]));
  for (const m of others) for (const p of m.places ?? []) rows.set(placeId(p), [...(rows.get(placeId(p)) ?? [`${p.kind} ${p.name}`]), `${m.host} ${p.path}`]);
  for (const [, r] of [...rows].sort((a, b) => a[0].localeCompare(b[0]))) console.log(`  ${r[0]}\n      ${r.slice(1).join("\n      ")}`);
}
