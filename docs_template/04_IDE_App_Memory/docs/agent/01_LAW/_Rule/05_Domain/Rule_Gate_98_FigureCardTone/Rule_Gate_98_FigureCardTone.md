---
id: Rule_98
name: figure-card-tone
version: 9
kind: action
code: 05_Domain
checked: [Skill_App_Report, Skill_App_SneatGlass, Rule_Gate_97_BarOneSize]
from: _Store/01_LAW/_Rule/05_Domain/Rule_Gate_98_FigureCardTone @v9 #ae7152391ea9
---
# Rule_Gate_98_FigureCardTone — A figure card wears the frame's plain card fill; its tone lives on its icon

## What
On a report page of an app of a Sneat or Glass kind, a figure card (`.kpi-card` in a card row) is filled by the frame, as
every other card: the glass, or the solid fill of the solid switch. The app paints no fill, stripe or border of colour on it.
The card's tone (a slot of the theme) colours its icon only (`bg-label-<slot>` on the icon); the figure stands in the text
colour; the change line takes the colour of what the change means (good, bad, flat).

## When
- Writing or editing a style rule (`.css` · `.scss` · `.less`) whose selector ends on a figure card (`.kpi-card`, a
  `[data-tone]` card) in a repo whose `frontend/config/ui.json` declares a Sneat, Glass or SneatGlass style.
- Adding a figure card to a report page of such a repo.

## Do
1. The card carries no `data-tone`; the tone goes on the icon: `<span class="avatar-initial bg-label-<slot>">`.
2. No style of the app sets the card's background, nor a coloured border, outline or inset edge on it. A coloured edge already
   there comes off.
3. The figure keeps the text colour; colour on the card is the icon's, and the change line's by its meaning.

## Example
- Situation: a sales board's eight figure cards are each filled with a pastel of a different colour.
- ✗ Wrong: `.kpi-card[data-tone] { background: linear-gradient(160deg, color-mix(in srgb, var(--kpi-c) 34%, transparent), …); }` -
  eight colours that mean nothing, the page reads as a patchwork.
- ✓ Right: no fill rule on `.kpi-card`; `<span class="avatar-initial bg-label-success">` on the icon of the card; the frame
  paints the card as the cards around it.

## Check
- The hook blocks a write to a style file that adds, under a selector ending on a figure card, any `background` /
  `background-color` / `background-image` declaration, a coloured border on one side, an inset shadow along one side
  (`inset 4px 0 0 …`), or the whole border or outline in a tone's colour (`var(--tone…)`, `var(--kpi-c…)`); nested rules are
  read with their parents joined. Passed: a rule on what is inside the card (its title, figure, change line, icon) · a hover · a
  border set to `0` / `none` · a repo of another style · a declaration already there (the hook judges only what a write adds; a fill or coloured edge that an old declaration still puts on the card still breaks Do 2). The hook failing lets the write through (Do 2).
- Guard hook `hook_markup.cjs`: new markup that puts `data-tone` on a `kpi-card` element is blocked (Do 1); a new stylesheet
  rule that sets `color` on the figure (`.kpi-main` · `.kpi-value`) to anything but the text colour is blocked; the change line
  keeps its colour by meaning (Do 3).
- What the hook cannot see (an inline style, a card drawn by a script) the shared rule `rp-card-tone` of
  `scripts/report_layout_check.mjs` (skill app-report) catches on the drawn page: a figure card whose fill differs from the
  frame's card fill fails.

## Links
- Implements: `Skill_App_Report` — the figure cards of a report page
- Related: `Rule_Gate_97_BarOneSize` — a style rule of the kind locked by a hook
