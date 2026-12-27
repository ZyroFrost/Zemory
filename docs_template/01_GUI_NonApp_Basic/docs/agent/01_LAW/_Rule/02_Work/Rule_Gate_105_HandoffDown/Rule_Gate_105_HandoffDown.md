---
id: Rule_105
name: handoff-down
version: 6
kind: action
code: 02_Work
checked: [Rule_Gate_93_SubagentSmallOnly, Rule_Gate_11_VerifyClaims, Rule_Gate_102_HeartbeatEveryRun, Rule_Keys_07_ScopeOnly]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_105_HandoffDown @v6 #a23c61debdcf
---
# Rule_Gate_105_HandoffDown — A node hands work only one level down, in a brief with a fixed shape and a ceiling

## What
The repos of a machine form a management tree: zemory at the root, each repo under the repo its marker names as `owner`, and a
repo's own agents (agent instances) as leaves under it. A node (a repo on the tree) may hand a piece of work to a node one level
below it with `zemory agent give`. The receiving node runs as a session in its own repo, with its own laws, ledgers and memory;
that is what sets a handoff apart from a subagent (`Rule_Gate_93_SubagentSmallOnly`). The difference holds only while the brief
stays short, the level stays one, the result is measured again and every run has a budget and the person's approval.

## When
- Before `zemory agent give`, and before a result handed back up is accepted.
- Before `zemory agent approve`, which only the person decides.

## Do
1. Hand down only work that lies wholly inside the receiving repo: the test is that the receiving repo can do it from its own
   docs plus a short brief. It cannot ⇒ the work stays with the upper node.
2. The brief has exactly four parts — goal · inputs · done when · send back — plus a budget in dollars. Background is given only
   as pointers (a Global Memory message id · a `05_CHANGES` key · a plan path); the receiving session opens the original itself.
3. Hand down one level only, to a direct child by `owner`. A leaf (an agent instance) hands nothing further down. The host's
   `Agent` tool stays under `Rule_Gate_93_SubagentSmallOnly` on every level.
4. The result comes back with its measurements; the upper node measures again (`Rule_Gate_11_VerifyClaims`) before accepting it.
   No measurement, or a measurement that does not match ⇒ hand it back.
5. Every run has a budget; at its budget the run stops and reports up.
6. Every brief waits for the person's approval before it runs. Loosening that level of autonomy goes through a measured gate.
7. Measure before switching the tree on: try it in one department, compare tokens and correctness with the main session doing the same
   work; no win ⇒ it stays off.

## Example
- Situation: zemory is asked for the monthly revenue check of `Dept_Finance`, a repo whose marker names `DW_Hub` as
  `owner`.
- ✗ Wrong: zemory runs `zemory agent give --to Dept_Finance --goal "check revenue"` with no inputs, no done-when and no budget,
  and pastes six plan files into the goal — two levels down, no ceiling, a brief the receiving session must re-read.
- ✓ Right: zemory gives `DW_Hub` the brief `--goal "revenue check of 2026-11" --inputs "GM msg 48213" --done "the
  three totals agree with the ledger" --return "the totals and the query used" --budget 2`; the person approves it; the result
  comes back with its totals, and zemory counts them again before reporting.

## Check
- Guard hook `hook.cjs` on Bash · PowerShell: a `zemory agent give` command missing one of `--goal` · `--inputs` · `--done` ·
  `--return` · `--budget`, naming 5 sources or more, or 4,000 characters long or more is blocked (Do 2); the same command run
  inside a leaf's run (environment `ZEMORY_AGENT_LEAF`) is blocked (Do 3).
- The same hook: `zemory agent approve`, the same command through its `cli.js`, and a call to the app's `/agents/approve`
  are blocked unless the one-use flag `.allow-handoff` exists, created only on the person's
  word, typed here or quoted verbatim from another session (Do 6; `Rule_Gate_61_HookSafetyNet` Do 6).
- `zemory agent give` refuses a target that is not a direct child of the current repo by `owner`, and refuses inside a leaf
  (Do 3); the runner opens no run without `approvedAt` (Do 6), stops a run at its budget with status `budget` (Do 5), and writes
  `verify: returned` for a result with no measurement (Do 4).
- Gate examples in `gate.json` replay each case both ways.
- Do 1; judgment: whether the work lies wholly inside the receiving repo is weighed before the brief is written.
- Do 4; judgment: whether the upper node's own measurement matches is weighed by the upper node.
- Do 7; judgment: the trial in one department is measured before the tree is switched on.

## Links
- Related: `Rule_Gate_93_SubagentSmallOnly` — the same brief ceiling; the host's Agent tool stays blocked
- Related: `Rule_Gate_11_VerifyClaims` — the upper node measures the result again
- Related: `Rule_Gate_102_HeartbeatEveryRun` — every run reports its beat
- Related: `Rule_Gate_61_HookSafetyNet` — the person's word counts from every session
