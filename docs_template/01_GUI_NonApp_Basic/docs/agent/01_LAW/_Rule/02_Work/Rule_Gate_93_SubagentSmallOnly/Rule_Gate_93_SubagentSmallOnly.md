---
id: Rule_93
name: subagent-small-only
version: 8
kind: action
code: 02_Work
checked: [Rule_Keys_07_ScopeOnly, Rule_Gate_11_VerifyClaims, Rule_Keys_03_ShowSteps, Rule_Gate_105_HandoffDown]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_93_SubagentSmallOnly @v8 #ef751e112c20
---
# Rule_Gate_93_SubagentSmallOnly — The main session does the work; a subagent takes only a small errand

## What
The session the person talks to does the work itself. A subagent (the Agent tool, a background agent, a workflow) takes only a
small errand that costs few tokens and needs no large context. A subagent never re-reads what the main session has already
loaded: templates, standards, specs, large files. Re-reading them costs the whole context again, and the person waits with no
progress shown.

## When
- Before starting a subagent, a background agent or a workflow.

## Do
1. Ask yourself first: does the errand need many files read, a file read whole, or a long brief to be understood? Yes ⇒ do it in the main
   session.
2. A subagent is fit for: one lookup with a known target · one command whose output is long and only its conclusion is needed ·
   independent small checks that do not need what the main session holds.
3. The brief of a subagent names the target and the question only; it never asks the subagent to read standards, templates or
   specs the main session already has.
4. The person asks for a subagent or a workflow by name for a large job ⇒ it may run once: one-use flag `.allow-agent`, created
   only after that request, typed here or quoted verbatim from another session (`Rule_Gate_61_HookSafetyNet` Do 6).
5. A handoff down the management tree under `Rule_Gate_105_HandoffDown` (`zemory agent give`) is not a subagent: it runs as a
   session in the receiving repo, with its own ledger, budget, heartbeat and the person's approval. The host's `Agent` tool stays
   under this law on every level of the tree.

## Example
- Situation: a UI port of an approved template; the main session has already read the 180 KB template and the design standard.
- ✗ Wrong: start a background agent whose brief names 18 files and asks it to port stage 1 — it re-reads the template and the
  standard and runs for an hour while nothing shows.
- ✓ Right: the main session ports stage 1 itself, showing each step; a subagent at most measures one page with the checker and
  returns the count.

## Check
- Guard hook: a call of `Agent` · `Task` · `Workflow` whose brief names 5 sources or more (files, folders, skills, and the
  standards · templates · specs · plans it hands over, counted only when it names two or more of them), asks for files to be read whole, or is
  4,000 characters or longer is blocked; the one-use flag `.allow-agent` lets one through (Do 1, 3, 4).
- The guard matcher covers `Agent|Task|Workflow` (`zemory doctor` reds a repo whose host wiring misses them).
- Gate examples in `gate.json` replay a large brief (blocked) and a small errand (passes).
- Do 2; judgment: what an errand is fit for is weighed before the call; the hook of Do 1 holds the size.
- Do 3; judgment: the hook cannot see what the main session has loaded; a brief below its limits still breaks Do 3 when it
  asks the subagent to read even one standard, template or spec the main session already has.
- Do 5; judgment: a permission, not a duty - the handoff carries its own checks under `Rule_Gate_105_HandoffDown`.
- Do 5; no duty: it says what is not a subagent.

## Links
- Related: `Rule_Keys_07_ScopeOnly` — only the task given
- Related: `Rule_Gate_11_VerifyClaims` — a subagent's result is checked before it is used
- Related: `Rule_Keys_03_ShowSteps` — the work shows its steps
- Related: `Rule_Gate_105_HandoffDown` — a handoff down the tree is not a subagent
- Related: `Rule_Gate_61_HookSafetyNet` — the person's word counts from every session
