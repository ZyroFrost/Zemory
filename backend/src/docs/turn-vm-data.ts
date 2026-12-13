// Skill_Task_VmAutomation at the end of a turn (07/12, a department repo: an agent ran two VM tasks by hand on the work PC; their
// results stayed in 03_output and their inputs in 02_processing/_input, no hook said a word, and the session closed as clean:
// tidy skipped the gitignored data/, validate was green, only conform saw it - and session-close did not run conform).
import { findProjectRoot } from "../core/config.js";
import { vmTaskDataFindings } from "./case-checks.js";

/**
 * A turn that ran a command naming a task on the VM, or wrote a file of it, while that task still keeps data on the work PC
 * (the findings of conform's vm-task-local-data) is blocked once, with what is left. A turn that only read is let through.
 */
export function vmDataLeft(calls: { name: string; input: Record<string, unknown> }[], root: string): string | null {
  const said = calls.map((c) => /^(Bash|PowerShell)$/.test(c.name) ? String(c.input.command ?? "")
    : /^(Write|Edit|NotebookEdit)$/.test(c.name) ? String(c.input.file_path ?? c.input.notebook_path ?? "") : "").join("\n");
  if (!root || !said.trim()) return null;
  // the session may stand in a task folder: the tasks are read from the repo root
  const left = vmTaskDataFindings(findProjectRoot(root) ?? root).filter((f) => said.includes(f.split("/")[1] ?? "\u0000"));
  if (!left.length) return null;
  return `Skill_Task_VmAutomation: this turn worked on a task that runs on the VM, and its data is still on the work PC - ${left.join(" · ")}. ` +
    "01_raw and 03_output hold only _SharePoint.url (and reference/), 02_processing is empty once a trial is looked at: move the results " +
    "where the skill puts them (SharePoint and the VM) and delete the drafts before the turn ends (zemory conform › vm-task-local-data).";
}
