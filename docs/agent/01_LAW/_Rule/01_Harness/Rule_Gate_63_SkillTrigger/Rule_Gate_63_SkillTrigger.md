---
id: Rule_63
aka: 02-63
name: skill-trigger
version: 13
kind: action
code: 01_Harness
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_63_SkillTrigger @v13 #441bbe8b04f1
---
# Rule_Gate_63_SkillTrigger — Work that matches a skill opens the skill first

## What
When a task matches the trigger of a skill in the repo, the agent reads the whole skill before working and follows it, by the
skill's type: every step of a `process` skill is due; a `design` skill only suggests and its suggestion is shown first.

## When
- A task matches the `description` (trigger) of a skill in the repo.

## Do
1. Read the whole skill before starting; never work from memory of it.
2. Look at the skill's header `type:`. `process` ⇒ do every step. `design` ⇒ draw a recommendation and show it before applying
   it (`Rule_Keys_62_DesignChangeApproval`).
3. Read the skill's own file in the repo, `docs/agent/03_SKILLS/<Skill>/<Skill>.md` (a skill of the repo's own:
   `Skill_Own_<Name>/`), never HS and never the copy a host reads by default (`.claude/skills`), which zemory writes for one host.
4. A thought from this table, about work a skill covers, is a sign the skill is being skipped: stop, open the skill, then go on.

   | The thought | Why it does not hold |
   |---|---|
   | "It is only a quick question" | A question that a skill covers is work; the skill says how to answer it. |
   | "Let me look at the files first" | The skill says what to look at and in what order. |
   | "I remember what the skill says" | Skills change; the skill's file in the repo is read each time. |
   | "This case is too small for the skill" | Small cases are where a skipped step goes unnoticed. |
   | "I will do this one step, then open it" | The first step is the one the skill most often puts in another order. |
   | "I know what the word means" | Knowing the idea is not doing the repo's steps for it. |
   | "The skill is overkill here" | A step that truly does not apply is said out loud, never dropped in silence. |

## Example
- Situation: the agent fills the monthly numbers into a regular report template; the repo has a fill skill (`type: process`).
- ✗ Wrong: work from last time's memory and skip the step that checks the total against the source; the report goes out wrong.
- ✓ Right: open the fill skill, do every step including the total check, then send.

## Check
- The read-first latch asks for the skill at the doors a machine can see (`gate.json › read` of the skill: writing under
  `frontend/` ⇒ the app-base skill; running a mail script ⇒ the write-style skill).
- The store reds a skill whose header has no `type:` or a value other than `process` / `design` (Do 2).
- The read-first latch blocks the write at those doors until the skill's file in `docs/agent/03_SKILLS` was read whole in the
  session, or the host loaded the skill itself; a Read of the host copy in `.claude` does not count, and the block names the
  skill's file (Do 1, 3).
- Do 4; judgment: a thought that skips a skill is seen only in the reasoning.

## Links
- Related: `Rule_Keys_62_DesignChangeApproval` — showing a design suggestion first
- Related: `Rule_Gate_59_ReadFirst` — the read-first latch
