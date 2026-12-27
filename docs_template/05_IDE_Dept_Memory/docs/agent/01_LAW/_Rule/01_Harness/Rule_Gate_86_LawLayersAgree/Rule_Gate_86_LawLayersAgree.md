---
id: Rule_86
name: law-layers-agree
version: 9
kind: action
code: 01_Harness
checked: [Rule_Gate_35_OneHome, Rule_Gate_83_HarnessFromStore, Rule_Keys_80_SharedChangeImpact]
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_86_LawLayersAgree @v9 #b28284703325
---
# Rule_Gate_86_LawLayersAgree — The layers of law never contradict each other, and stay linked

## What
A rule lives on three layers: the law or constitution frame (on HS) states the duty · the repo's `Cons.md` states the repo's own
decision · a skill teaches how to carry it out. A lower layer never says the opposite of a higher one, and every layer names the
others it is tied to.

## When
- Writing or editing a law, a frame, a `Cons.md` or a skill.
- Two layers are seen to say different things.

## Do
1. Order: constitution frame and law > the repo's `Cons.md` > skill. A `Cons.md` never loosens the duty of its frame; a skill
   never teaches against the law it implements. A lower layer may be stricter than the higher one: stricter is not a contradiction.
2. A contradiction found ⇒ the lower layer is fixed to follow the higher, or a change of the higher layer is proposed through HS
   (`Rule_Gate_83_HarnessFromStore`); a skill that comes from HS is fixed through HS too.
3. Links are written in the body: a law or frame ends with `## Links` (`Implements` · `Repo declares` · `Related`); a
   skill names the laws it carries out in `## Implements`. Both directions agree.
4. Changing one layer ⇒ check every layer linked to it (`zemory impact <part>` lists them).
5. Filling a frame (a constitution, a repo's own text) ⇒ every factual sentence (it says how things are: where a key lives, which tool a task uses, how data is read) is checked against the skills and the standard
   in force before it is written; old text carried over is checked the same way. A machine name, a path or a host comes from a
   measurement, never from another repo's fill.

## Example
- Situation: the law on secrets says values never enter git; a department's skill says "keep the password in `config.json` for the
  scheduled job".
- ✗ Wrong: follow the skill because it is more specific; the password goes into git.
- ✓ Right: the law wins; the skill is fixed to read the value from the vault, and the fix goes through HS.

## Check
- `conform` and the HS test: every name in `## Links` and `## Implements` is a living part, and both directions match.
- `conform`: a section of the frame that the repo's `Cons.md` dropped or left with a template mark `<…>` is red (Do 1).
- The app shows the same findings (it uses the conform engine).
- Hook `hook.cjs`: a write to a part's header file on HS that adds a name under
  `## Links` or `## Implements` HS does not have is blocked before it is written, read by the same `law-links.ts`; no flag.
  Both directions of a link need two files changed and stay with conform (Do 3).
- Do 2, 4, 5; judgment: whether two layers contradict, every linked layer was checked, and a filled sentence holds against the skills, is read from the text; `zemory impact` lists the layers.

## Links
- Implements: `Skill_Harness_Conform` — the check that finds broken links and contradictions
- Related: `Rule_Gate_83_HarnessFromStore` — fixing a law, a frame or a skill from HS goes through HS
- Related: `Rule_Gate_35_OneHome` — one home for each piece
- Related: `Rule_Keys_80_SharedChangeImpact` — changing a shared part
