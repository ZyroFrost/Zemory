---
id: Skill_Frame_Own
name: frame-own
version: 2
type: process
frame: true
checked: [Skill_Harness_RuleGate, Skill_Task_Case, Skill_Harness_Structure]
description: The frame every skill of a repo's own follows (Skill_Own_<Name>). Not a skill to run - copy it into docs/agent/03_SKILLS/Skill_Own_<Name>/ and fill every section; never add, remove or rename a section.
from: _Store/03_SKILLS/Skill_Frame_Own @v2 #ce79b576b09d
---
# Skill_Frame_Own — The frame of a repo's own skill

> A repo's own skill (`Skill_Own_<Name>`, in `docs/agent/03_SKILLS/`) teaches one piece of work only this repo does, for example
> how one department calculates one measure. It is the repo's, not HS's. It keeps exactly the sections below, in this order, in
> English; a translation for people sits beside it as `Skill_Own_<Name>.<code>.md`. A section the repo needs but the frame lacks ⇒
> propose it to HS (`Rule_Gate_85_ProposeChecked`).

## Used for
<department · report · case this skill serves>

## Calculates
<the measure or result, in business words>

## Where
<paths in the repo: model, measure, script, query>

## How
1. <step, with the number it should give>

## How to check
<compared with which source, by which number>

## Implements
- `<law or frame>` — <which part of this skill carries it out>
