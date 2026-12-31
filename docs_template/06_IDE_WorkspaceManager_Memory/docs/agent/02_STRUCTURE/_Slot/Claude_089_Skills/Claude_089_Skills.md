---
id: Slot_89
aka: 03-89
name: skills
version: 6
path: .claude/skills/
from: _Store/02_STRUCTURE/_Slot/Claude_089_Skills @v6 #323500936b5d
---
# Claude_089_Skills skills — the host build of each skill

- Role:
  - The host build of every skill the repo carries, one folder per skill, so the host loads it by name. `zemory sync` writes it
    from the skill's source in `03_SKILLS` (a shared skill from HS, a skill of the repo's own from `Skill_Own_<Name>/`); it is
    never the source, and an agent reads the source, not this copy (`Rule_Gate_63_SkillTrigger`).
  - The NON-APP playbooks pull · fill · upload reach the host here the same way.
  - Not `external/skills/` (other people's skills vendored as they are).
- Naming: `<name>/SKILL.md`, the host name of the skill, written by `zemory sync`.

## Check

- Every skill here is rewritten by `zemory sync` from its source; one edited here is red (`harness-edited-here`), and a write here
  is blocked by the guard (`Rule_Gate_83_HarnessFromStore`).
- A skill found only here, with no source in `03_SKILLS`, is red (`skill-no-source`).
- What a repo's own skill says is judged by the owner, at its source.
