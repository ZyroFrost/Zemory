---
id: Rule_85
name: propose-checked
version: 16
kind: action
code: 01_Harness
checked: [Rule_Gate_83_HarnessFromStore, Rule_Keys_80_SharedChangeImpact, Rule_Keys_62_DesignChangeApproval, Rule_Gate_86_LawLayersAgree, Rule_Gate_11_VerifyClaims, Skill_Harness_RuleGate]
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_85_ProposeChecked @v16 #37f82d6f9c42
---
# Rule_Gate_85_ProposeChecked — Search HS before proposing a new part; amend an existing part when it fits

## What
Before anyone proposes a new law, constitution article, slot, frame or skill, they search HS (the harness store) for a part that already says it
or can hold it. A new part is proposed only when nothing existing can take it. Giving an existing part a new law takes the same
search. A law or a gate is also weighed against the real cases in Global Memory, so it answers what happened and blocks
nothing the person asked for.

## When
- A repo or a session wants a new law, article, slot, frame or skill — shared or for one repo only.
- A request says "add a rule", "new skill", "propose a law" or the like, and means a law, article, slot, frame or skill of the
  harness; a rule in an app's own code is not one.
- An existing law, frame or skill is edited so that it gains a law: a 🔴 line, a new key in its `gate.json`, a new labelled
  check in its script.

## Do
1. Search HS for a part that already says the same thing ⇒ if found, add nothing.
2. A part that can take it (one more point, one more case, one more check) ⇒ propose amending that part.
3. Only when no part can take it ⇒ propose a new part.
4. The proposal names the parts that were weighed and says why each cannot take it. A new part lists them in its header:
   `checked: [<existing part>, …]`.
5. `Rule_Gate_83_HarnessFromStore` still applies, to a new part and to a change of an existing part (Do 2, Do 7) alike: the requester approves, and the session that law's step 7 names writes it.
6. A new slot or structure template ⇒ weigh the existing slots by PATH and by KIND OF FILE, not by name
   (`Skill_Harness_Structure` §5). A new slot says in its text what rule of its own sets it apart from each slot it overlaps, whether by path or by kind of file.
7. Adding a law to an existing part ⇒ the same search first, over the laws and the skills tied to the part. Then, in the part:
   `checked:` names what was weighed · `version` goes up · a skill names under `## Implements` the law or frame it carries out
   (no law holds the new duty ⇒ propose it in a law, `Rule_Gate_86_LawLayersAgree`) · every labelled check of the skill's
   script is named in a skill's text.
8. A new law, a change to what a law demands or blocks, or a new gate ⇒ search Global Memory and the ledger before proposing it, for the real cases it
   touches (how: `Skill_Harness_RuleGate` §1). The proposal lists those cases with their repo and date. A gate that would block
   a case the person asked for is not proposed; a case a recorded change already closed needs nothing new.

## Example
- Situation: a department repo wants a law "never edit a stored procedure in a source database".
- ✗ Wrong: create a new constitution article for that repo straight away.
- ✓ Right: search HS; `Cons_Gate_11_WriteBoundary` already holds what may be written and where ⇒ propose one more case in that
  frame; no new article is needed.

## Check
- The guard blocks a Write that creates a new part on HS (its main file `<part>.md` is not there yet, even when another file
  already made the folder) when its header has no `checked:` or names a part that is not on HS; the block lists the closest
  existing parts (Do 4).
- A keyword reminder fires when a request talks about adding or proposing a law, article, skill or slot.
- The gate (`npm run check`) reds a slot that is new against HEAD and overlaps an existing slot by path or kind of file,
  unless its `checked:` names that slot and its text says how it differs. The gate sees parts written by a script too (Do 6).
- The guard blocks a change that adds a law to an existing part (a 🔴 line in its header file, a new gate key in its
  `gate.json`) until `checked:` names existing parts, `version` is above the last commit's and, for a skill, `## Implements`
  is not empty. It finds HS from the absolute path, so a repo that writes into HS is held by its own guard (Do 7).
- The gate (`npm run check`) reds a labelled check in a skill's script that no skill's text names (older ones listed, the list
  only shrinks) (Do 7).
- Do 1, 2, 3, 5, 8; judgment: whether HS already says it, which part can take it, who approved, and which real cases the proposal touches, are read from HS, Global Memory and the talk.
- Do 5; no duty: it repeats the duty of another law.

## Links
- Implements: `Skill_Harness_RuleGate` — writing a law and its machine check
- Implements: `Skill_Harness_Structure` — proposing a slot or a structure template
- Related: `Rule_Gate_83_HarnessFromStore` — who may change the harness
- Related: `Rule_Gate_35_OneHome` — one thing, one home
- Related: `Rule_Gate_86_LawLayersAgree` — a skill's law hangs on a law
