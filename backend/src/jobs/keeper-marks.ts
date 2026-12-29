// plan/44 §5b - what the keeper measures: every mark a repo shows in yellow, by the checks the rail's chips read. No kind is left out for being
// hard or for being somebody's to decide later: a repo that is not to follow the standard leaves zemory's list (projects.ts forgetProject).
import { basename } from "node:path";
import { loadContext } from "../core/config.js";
import { conform } from "../docs/conform.js";
import { pathsFixProposals } from "../docs/paths.js";
import { repoGateLines, repoGates } from "../docs/repo-gates.js";
import { verifyTodo } from "../docs/todo-verify.js";
import { validate } from "../docs/validate.js";

/** One finding: `kind` names the check, `text` where and what. */
export interface Mark { kind: "path" | "conform" | "validate" | "todo" | "gate"; text: string }

/** Every mark of a repo, measured now. A check that throws gives none: the app's sweep column names it (docs/repo-sweep.ts `failed`). */
export function marksOf(root: string): Mark[] {
  const ctx = loadContext(root);
  const of = (kind: Mark["kind"], texts: () => string[]): Mark[] => {
    try { return texts().map((text) => ({ kind, text })); } catch { return []; }
  };
  return [
    ...of("path", () => pathsFixProposals(ctx).monitor.newlyDead.map((h) => `${h.file}:${h.line} names ${h.text}, which is not there`)),
    ...of("conform", () => conform(root).items.filter((i) => i.level === "blocking")
      .map((i) => `[${i.check}] ${i.title}: ${(i.all ?? i.samples).slice(0, 10).join(" · ")} → ${i.fix}`)),
    ...of("validate", () => validate(ctx, { paths: false }).issues.filter((i) => i.level === "error").map((i) => i.msg)),
    ...of("todo", () => verifyTodo(root).findings.map((f) => `${f.title} - ${f.detail}`)),
    ...of("gate", () => { const g = repoGates(root, basename(root)); return g?.gaps ? repoGateLines(g) : []; }),
  ];
}

/** What tells one set of marks from another: line numbers move with every edit above them, so they do not count. */
export const gapOf = (marks: Mark[]): string => marks.map((m) => `${m.kind}|${m.text.replace(/:\d+/g, "")}`).sort().join("\n");
