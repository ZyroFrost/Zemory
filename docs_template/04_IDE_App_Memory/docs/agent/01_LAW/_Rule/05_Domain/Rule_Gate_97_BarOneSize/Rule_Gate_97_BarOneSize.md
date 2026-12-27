---
id: Rule_97
name: bar-one-size
version: 8
kind: action
code: 05_Domain
checked: [Skill_App_SneatGlass, Skill_App_Shell, Rule_Keys_90_AppFamilyContract]
from: _Store/01_LAW/_Rule/05_Domain/Rule_Gate_97_BarOneSize @v8 #a3693096e6b6
---
# Rule_Gate_97_BarOneSize — Every control of the page bar is the bar's one size

## What
In an app of the Sneat-Glass kind, every control of the page bar is ONE height: the page's own tools (the add button and its
"+"), every filter pinned on the bar, the filter button, the filter box and the view switch. The size is `--tool-h` (38 px), set
once on `.page-toolbar`; a button that carries only an icon is a square of it. No style rule gives a control of the bar a size
of its own.

## When
- Writing or editing a style rule (`.css` · `.scss` · `.less`) whose selector names a control of the page bar, in a repo whose
  `frontend/config/ui.json` declares a Sneat style.
- Adding a tool, a filter or a button to the page bar.

## Do
1. A control of the bar takes `height: var(--tool-h)`; an icon-only button also `width: var(--tool-h)`. Never write this height or this width as a number
   (`34px`, `2.5rem`).
2. To change the size of the bar, change `--tool-h` on `.page-toolbar` - every control follows.
3. This law sets no width for a field (the filter box, a pinned filter shrinking with the others); only its height is the bar's.

## Example
- Situation: the pinned filters of the bar are given a smaller height so they look lighter.
- ✗ Wrong: `.filter-row .form-select { height: 34px; }` - the "+" and the filter button stay 38 px and the row is uneven.
- ✓ Right: `.filter-row .form-select { height: var(--tool-h); }`; a lighter look comes from the fill, never the size.

## Check
- The hook blocks a write to a style file that adds, under a selector of a control of the page bar, a height (or a width for a
  button: the hook cannot tell an icon-only button from one with a label, so it blocks both) given as a number in `px` · `rem` · `em` instead of `var(--tool-h)`. Passed: `var(--tool-h)` and `calc()` of it ·
  a list or a popover that a control opens, an icon or a mark inside a control · a field's width · a repo not of a Sneat style · a declaration already
  there. A nested rule (SCSS, Less, CSS nesting with `&`) is read with its parents joined. The hook failing lets the write through (Do 1).
- What the hook cannot see (an inline style, a size from a script, a rule of the kit) the shared rule `bar-one-size` of
  `scripts/sneat_glass_check.mjs` (skill app-sneat-glass) catches on the drawn page: it runs on every page in the repo's browser
  test and in the live check, and fails a control drawn more than 1 px off `--tool-h` or an icon-only button that is not square.
- Do 2; judgment: where the bar's size is changed is read from the stylesheet; the hook of Do 1 blocks a control given a number.
- Do 3; no duty: it says the law sets no width for a field.
- Do 3; no duty: it says which size the law leaves to the field.

## Links
- Implements: `Skill_App_SneatGlass` — the page bar and its shared rules
- Related: `Rule_Keys_90_AppFamilyContract` — the frame is built once by the system-manager
