---
id: Rule_103
name: law-spec-first
version: 1
kind: action
code: 01_Harness
checked: [Rule_Gate_59_ReadFirst, Rule_Gate_63_SkillTrigger, Rule_Gate_79_HarnessEdit, Rule_Gate_86_LawLayersAgree]
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_103_LawSpecFirst @v1 #ac060cfe5d13
---
# Rule_Gate_103_LawSpecFirst — Read the law spec before touching a law

## What
The law spec (`Skill_Harness_RuleGate` §0) says what a law holds and how it is written. Every agent reads it whole before it
touches a law or a constitution frame. This law stands above every other law on writing laws.

## When
- About to create, edit, trim, split, merge, translate, move or retire a law or a constitution frame, on HS or in a repo
  (`01_LAW/`).
- The main session and every subagent, in every repo.

## Do
1. Read `Skill_Harness_RuleGate` whole in the session before the first write to a law or a frame; a skim or a search does not
   count.
2. Write the law as the spec says: a law states only the duty (when it applies, what must hold, what the machine checks); every
   way of doing the work lives in the skill the law names under `Implements`, whatever the length of the law.
3. A law found holding how-to ⇒ move that text into its skill, never delete it.

## Example
- Situation: an agent is asked to shorten a long law.
- ✗ Wrong: cut sentences straight in the law file without the spec; duties and examples are lost.
- ✓ Right: read the spec, move the how-to into the skill, keep every duty in the law, and show the table before writing.

## Check
- The read-first latch blocks the first write under `docs_template/_Store/01_LAW/` or `docs/agent/01_LAW/` until
  `Skill_Harness_RuleGate` was read whole or loaded as a skill in the session; no flag (Do 1).
- Do 2, 3; judgment: whether a law holds only its duty, and which skill a piece of how-to belongs in, are read from the text.

## Links · Liên kết
- Implements · Thi hành: `Skill_Harness_RuleGate` — the law spec: what a law holds and how it is written · quy cách luật: luật chứa gì và viết thế nào
- Related · Liên quan: `Rule_Gate_59_ReadFirst` — the read-first latch · chốt đọc trước khi ghi
- Related · Liên quan: `Rule_Gate_86_LawLayersAgree` — the law states the duty, the skill teaches how · luật nêu nghĩa vụ, skill dạy cách làm
