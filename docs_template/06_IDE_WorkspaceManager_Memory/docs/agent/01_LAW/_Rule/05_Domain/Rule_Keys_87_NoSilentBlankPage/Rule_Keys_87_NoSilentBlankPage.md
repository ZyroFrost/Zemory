---
id: Rule_87
name: no-silent-blank-page
version: 7
kind: action
code: 05_Domain
checked: [Rule_Keys_22_FailLoud, Rule_Gate_84_PbipOpenCheck]
from: _Store/01_LAW/_Rule/05_Domain/Rule_Keys_87_NoSilentBlankPage @v7 #dff53113ec56
---
# Rule_Keys_87_NoSilentBlankPage — A report page never goes blank from its own default filters without a check catching it

## What
A page's own default filters (a slicer's baked-in selection) must never intersect to zero rows against each other. When one
slicer defaults to a fixed value or range and another defaults to a moving one ('Current Year' / 'Current Month' / 'Current
Week'), the fixed one goes stale over time and the page silently shows no data — no error anywhere, only a reader finding a
blank page. The static gate must catch this before it reaches a reader.

## When
- Building or editing the default selection of a slicer on a White / Red report page.
- Merging a page's slicers into another page (a slicer's own default travels with it).
- Running the static gate on a White / Red report.

## Do
1. A slicer's own default is a FIXED value or range (a date literal, a specific name) ⇒ check every other slicer on the same
   page for a MOVING default ('Current Year' / 'Current Month' / 'Current Week' or the like); a fixed default next to a moving
   one is a defect, not a design choice — drop the fixed default; drop the whole slicer only when holding that default is all it is there for.
2. Merging pages ⇒ carry over content, never a hidden slicer's fixed default that would sit next to a moving default there; re-check
   every moved slicer against the
   receiving page's own defaults.
3. The static gate's `stale-default` check must run on every White / Red report before it is called built; its failure blocks
   the gate the same as a file-breaking error.
4. Two fixed defaults on one page that return no rows together are a defect too: look at the data before saving them, and change or drop one.

## Example
- Situation: a page is assembled from two merged pages; one brings a hidden DateKey slicer defaulting to a fixed March 2025
  range, the other's own Year/Month slicers default to 'Current Year'/'Current Month'.
- ✗ Wrong: ship it; the intersection is empty from April 2025 onward and every visual on the page shows no data, found only
  by a reader screenshotting a blank page months later.
- ✓ Right: the `stale-default` check in `scripts/pbi_gate.py` catches the conflict at build time; drop the fixed-range
  slicer before publishing.

## Check
- `scripts/pbi_gate.py`'s `check_stale_default_filter` (the `stale-default` check) runs on every White report's static layer
  and fails when a page carries both a fixed-default slicer and a moving-default slicer.
- Do 1-3; judgment: the report's own static gate `pbi_gate.py` runs `stale-default`; zemory's guard does not run it, and carrying content when pages merge is read from the report.
- Do 4; judgment: `stale-default` does not test two fixed defaults; whether they return rows together is read from the data.
- Do 1, 3; repo gate: `pbi_gate.py` fails a page that holds a fixed-default slicer next to a moving one (`stale-default`).

## Links
- Implements: `Skill_PBI_Pbip` — the stale-default check and how to fix it
