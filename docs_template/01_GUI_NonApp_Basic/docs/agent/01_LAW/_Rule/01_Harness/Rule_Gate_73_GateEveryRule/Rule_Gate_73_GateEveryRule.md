---
id: Rule_73
aka: 02-73
name: gate-every-rule
version: 14
kind: action
code: 01_Harness
checked: [Skill_Harness_RuleGate, Rule_Gate_61_HookSafetyNet, Rule_Gate_86_LawLayersAgree, Rule_Gate_85_ProposeChecked, Rule_Gate_103_LawSpecFirst]
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_73_GateEveryRule @v14 #0e1567228d90
---
# Rule_Gate_73_GateEveryRule — Every duty in the harness has a machine check in its own folder; text is never the check

## What
Every part of the harness that states a duty — a law, a constitution article, a slot, a skill — has the strongest check the
machine can see, in the part's own folder: a block (hook · gate · conform · act · read) where a breach is visible to a machine,
and at least a keyword reminder (`prompt`) where it is not. Text alone is never the check, and neither is a word in the text that
names a check: a `## Check` that promises a machine check names the code that does it, and that code exists. A law is counted
step by step: every step of its `## Do` is named by a line of its `## Check`, so one check for one step never makes the other
steps count as covered. A case a check misses is added to that check in the same session. This law's own gate is
`zemory gates`: it counts every part, and every step of a law, whose duty has no working check.

## When
- Writing, adopting or editing a law, an article, a slot or a skill.
- The requester's message is about a part's topic and no reminder fired.
- A duty was broken in the session and no hook said anything.

## Do
1. Classify by the question "when it is broken, what does the machine see?" and build the check (`Skill_Harness_RuleGate` §2–3).
2. The floor: every law's `gate.json` holds a block (`hook` · `gate` · `conform` · `read`) or, with no block, at least a `prompt`
   whose `re` covers how people say it — Vietnamese with and without
   diacritics, English, and the words the requester actually used. A law no word can announce writes `"core": "<why>"` instead;
   that is the only way below the floor.
3. A word the requester used for a part's topic that the reminder missed ⇒ add it to that part's `re` in the same session, with
   the requester's sentence as a `block` case (from any repo this is an edit of HS, the harness store:
   say it in one line, then add it — `zemory gates learn`).
4. A duty broken while no hook fired ⇒ before the work is closed, build or tighten its check (`zemory gates learn`); the miss is
   the measurement.
5. A slot or a skill: what a machine can see (an item in the wrong place, a part a rule demands, a command, a file written) goes
   into the part's `gate.json` or a named code of `zemory conform`; its `## Check` names that code in backticks. What no machine
   can see, the `## Check` says in so many words is judged by the owner. "No machine check yet" is an open gap, not an answer.
6. No allowance for old debt: a part that falls short is a gap to close, never a number to keep under.
7. A new Do step in a law lands with its check in the same change: a hook or an action door in the law's `gate.json`, with a
   block case and a pass case of a tool call, built and run before the step is written. A keyword reminder is the floor for a
   breach no machine can see, never the check for one it can (a line the agent writes, a call it makes, a file it saves). A step
   truly out of a machine's sight is labelled as judgment (Do 8); a whole law that is out of sight and that no word can
   announce (Do 2) writes `"core": "<why>"`.
8. Every step of a law's `## Do` is named in its `## Check` as `Do N` (`Do 3-5` and `Do 3, 4` name several) on a line that
   either says what the machine blocks or reds, with the code behind it in `gate.json`, or carries a label: `no duty: <why>` (the step only bounds,
   defines or points), `repo gate: <what it fails>` (a repo's own gate script fails the step) or `judgment: <why no machine
   can see the breach>`. A step no line names is an open gap. A block outranks a label: a step a machine can see is never
   labelled judgment.

## Example
- Situation: a slot says "a repo on the shared Python never holds `.venv/`", and its `## Check` says `conform` reds it; no code
  does, and the HS test counted the word `conform` in the text as the check.
- ✗ Wrong: leave the slot as it is because its text mentions `conform`; twelve days later an agent builds a `.venv` from an old
  README and nothing stops it.
- ✓ Right: add `conform › forbid` and an action door to the slot's `gate.json` with block and pass cases; the `## Check` names
  them; `zemory gates` counts the slot as covered only once its cases run.
- Situation: a law of 11 steps has one hook, for step 6; step 11 says "data is called complete only after its values were
  checked".
- ✗ Wrong: count the law as gated because it has a hook; the next reply says "complete" after a row count and nothing blocks.
- ✓ Right: `zemory gates` lists the law with `Do 1,…,5,7,…,11` open; step 11 gets a hook that reads the line shown and the
  turn's tool calls, its Check line says `(Do 11)`; steps nobody can see get `judgment: <why>`.

## Check
- The HS test: every law has a `gate.json` holding `hook` · `gate` · `conform` · `read` · `prompt`, or a `core` reason (Do 2);
  judgment: the words people use for a topic are found by reading their requests, the test only sees that a `prompt` exists.
- The HS test: a code a slot's `## Check` names in backticks exists in zemory's checks; a slot counts as checked by its
  `gate.json` keys and its named codes, never by words in its text (Do 5).
- `zemory gates` in the repo that keeps HS reds on every slot whose `## Check` promises a machine check with no code behind it,
  every slot that declares an open gap, a law without its gate mark, a core law that carries one, and the core over its cap
  (Do 5, 6).
- `zemory gates` (`step-coverage.ts`) reds on every step of a law's `## Do` that no `## Check` line names with a block or a
  `judgment:`, `no duty:` or `repo gate:` label, and on a law whose Check claims a block while its `gate.json` holds no hook · act · gate · conform · read
  (Do 8, 6).
- Guard hook `hook_newdo.cjs` (Do 7, 8): a write to a law's header file on HS that leaves its `## Do` with more numbered steps
  than the last commit is blocked unless every new step is named in `## Check` with `judgment:` while `gate.json` keeps its
  `prompt`, or `gate.json` holds a `hook` or a `prompt.act` and more tool-call block cases than at the last commit, or a `core`
  reason. No flag.
- The reminder of this law on the words of a law, a gate or a missed check (Do 1, 3, 4); judgment: whether a breach is
  visible to a machine, and whether a miss happened, is read from the work, not from a tool call.
- Do 2: the HS test fails a law whose `gate.json` has none of those keys and no `core` reason.
- The two labels beside `judgment:` in a `## Check` line: `no duty: <why>` for a step that only bounds, defines or points (nothing to break), and
  `repo gate: <what it fails>` for a step a repo's own gate script fails. `zemory gates` counts both apart from judgment (Do 8).

## Links
- Implements: `Skill_Harness_RuleGate` — how to classify a law and build its check
- Related: `Rule_Gate_61_HookSafetyNet` — a hook catches, the text decides
- Related: `Rule_Gate_86_LawLayersAgree` — the layers stay linked
