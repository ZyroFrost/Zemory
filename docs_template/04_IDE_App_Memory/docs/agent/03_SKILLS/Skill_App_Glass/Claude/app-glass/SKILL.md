---
id: Skill_App_Glass
name: app-glass
version: 12
type: process
checked: [Skill_App_Base, Skill_PBI_White, Design_172_Design]
installs: [scripts/fx_check.mjs]
description: The Glass kind of an app surface - translucent panels over a coloured wallpaper, light and dark, a switch to solid panels. Use when a repo declares {"style": "Glass"} in frontend/config/ui.json, or when building, porting or changing colours, fonts, spacing, shadows, blur, animations or icons of a Glass app. The rules every kind shares are in app-base. Vietnamese triggers - "kiểu glass", "kính mờ", "giao diện glass", "đổi màu theme", "hiệu ứng", "bóng đổ", "blur".
from: _Store/03_SKILLS/Skill_App_Glass @v12 #da7086e3489f
---

# app-glass — the Glass kind of an app surface

> A KIND skill, in the mould of the Power BI kinds: `app-base` holds what every app follows whatever it looks like; this skill
> holds only what makes a surface Glass. It names the token keys and the effects; the real values live in the approved template
> and in the repo's `frontend/styles/`, never copied here.

## 0. Choosing the kind

- A repo with a UI declares its ONE kind in `frontend/config/ui.json`: `{"style": "Glass"}`. No declaration ⇒ no kind skill
  applies, only `app-base`.
- A new kind (another look) is a new skill `Skill_App_<Kind>` beside this one, with the same sections; a repo never mixes two
  kinds on one surface.
- The direction is settled BEFORE any code: a surface built "to be styled later" falls back to a generic look and is redone.

## 1. The source of the kind

- The approved Glass template lives in the organisation's design repo (slot `Design_172_Design`, `Web_Template/`). It is the
  ONE source of every token value and every effect; a running app ports from it, never from another app's copy.
- A repo carries the ported tokens and effects in `frontend/styles/` (one file for the kind, e.g. `glass.css`), the page CSS
  in its own files. Two apps that disagree ⇒ both are checked against the template, not against each other.
- A change of look is made in the template first, approved (`Rule_Keys_62_DesignChangeApproval`), then ported.

## 2. Tokens — the keys a Glass surface carries

Every colour, size, curve and duration is a CSS variable with the `--g-` prefix, declared once at `:root`; a literal in a rule
is a bug (`app-base`, tokens). Each theme redeclares the WHOLE set.

| group | keys | rule |
|---|---|---|
| ground and text | `--g-bg` · `--g-text` · `--g-muted` | contrast of text on the glass layer meets WCAG AA in both themes |
| glass layers | `--g-glass` · `--g-glass-strong` · `--g-edge` · `--g-edge-soft` · `--g-dim` | the strong layer is what a panel falls back to without blur |
| depth | `--g-shadow` · `--g-blur` | one shadow token per elevation; blur only through the token |
| accent and states | `--g-accent` · `--g-accent-2` · `--g-good` · `--g-warn` · the brand colour | a state colour never doubles as an accent (`app-base` F11) |
| wallpaper and its accent | `--g-blob-a` · `--g-blob-b` · `--g-blob-c` and `--g-accent` · `--g-accent-2` (with `-rgb`) · `--g-on-accent`, one set per `data-wall` value and theme | the default tone is the brand's; others are choices; choosing one changes the whole page, never only the wallpaper (v8, the requester 25/11) |
| neutrals | `--g-shade-rgb` (shadows) · `--g-light-rgb` (highlights) · `--g-solid` (the solid switch's fill) · `--g-native-ink` (the browser's own lists) | no colour of a page is written as a literal outside a token's definition (Rule_Gate_77_ColoursFromTheme); a colour that must not follow the tone carries `/* theme-fixed: <why> */` |
| type | `--g-font` (one family with a system fallback) + one size scale | no second family on a page |
| motion | `--g-spring` · `--g-out` (the two curves) | durations stay in the 0.2–0.8 s band of the template |

- **Light and dark:** `[data-theme="light"]` redeclares every ground, glass, depth, accent and state key; a key missing from one
  theme shows the other theme's value — measure both.
- **Spacing, radius and density** follow the template's scale; a new value joins the scale, never a one-off number.

## 3. Effects

The template names each effect with an `FX:` marker; a port keeps the marker so the two can be compared line by line.

| effect | what it does | rule |
|---|---|---|
| wallpaper | blurred colour blobs behind the shell, drifting slowly | fixed, behind everything, never catches a click |
| glass | translucent panel with `backdrop-filter` blur and an edge line | readable over every wallpaper tone, both themes |
| pill · switch | the moving highlight of a tab row · a toggle | one engine for every pill |
| tooltip · popover · toast | floating layers | a popover is OPAQUE (`app-base` F18); a toast never covers a control |
| route · reveal · ripple · progress | page change · content entering · press feedback · load bar | short; never delays input |

- **EVERY effect of the template is ported - none goes missing.** The table above names the shell effects only; the
  template carries more (charts, lens, tilt, palette, timeline...), and each one comes over with its `FX:` marker on the
  code that carries it. Not porting one is a decision: it is written in `frontend/config/ui.json` `fx_dropped` with the
  reason and who approved it; nothing else counts. Effects that belong to a page are ported with that page, never left
  for later without that entry.
- **The solid switch:** a visible setting turns blur off (`html.solid`): panels take `--g-glass-strong` (dark: an opaque
  colour), no `backdrop-filter`. Low-power machines and remote desktops use it; it is saved like any UI setting (`app-base` F8).
- **Blur strength is visible and real:** the slider changes the shared `--g-blur` token used by glass panels and by a
  high-detail preview under the slider. A smooth wallpaper can hide the change, so the preview must make 0 and 40 px
  visibly different. Gate: compare computed `backdrop-filter` on a panel and the preview before/after input and reload;
  preserve the solid switch's zero-blur behavior.
- **Reduced motion stops no effect:** the system's `prefers-reduced-motion: reduce` (a remote desktop sets it) changes
  nothing: every effect above (drift · pill · route · reveal · ripple · toast slide · tooltip lift) runs under it as without it
  (the person 12/12: "nếu t remote mà ko thấy hiệu ứng cũng là lỗi ko chấp nhận dc", "cấm tắt hiệu ứng"). Effects stop only by the person's Effects switch in Settings (`html.fx-off`). The app's CSS carries no
  `@media (prefers-reduced-motion: reduce)` block; a kit whose CSS has such blocks (Bootstrap) is built with a PostCSS plugin
  that drops them (the frame's `shell/util/keep-motion.mjs`, 1.64.4).
- **Supplied artwork** (logos, pictures) keeps its own colours over glass (`app-base` F20): no blend mode, no filter on it.
- **Icons:** one icon set, one stroke width and one size scale across the app; an icon-only button still carries a label
  (`app-base` F4 ②).
- **Effect selectors belong to one component.** An avatar ping uses `.ava.online::before/::after`, not a generic
  `.online` selector: on a home app, that generic selector drew a green dot on an online app card over its Open button.
  Keep the original animation, but scope its selector. The browser gate checks that non-avatar statuses have no such
  pseudo-element and that the action remains fully within the card (`app-base` F23).

## 4. Check

- `scripts/fx_check.mjs` (installed by this skill) lists every `FX:` marker of the template named in
  `frontend/config/ui.json` (`{"style": "Glass", "template": "<path>"}`) and every marker in `frontend/src`: a template
  effect the app does not carry and has not dropped with a reason is red (exit 1); a dropped entry without a reason, or for
  an effect that is in fact ported, is red too. `--self-test` judges six built-in cases. A marker proves the port, not that
  the effect runs: the repo's own browser test measures each effect running.
- `scripts/ui_check.mjs` of `app-base` runs on every page at every width, in both themes and with the solid switch on.
- Every `--g-` key used in a rule is declared at `:root` and again in `[data-theme="light"]` where the template declares it:
  compare the two key lists of the repo's kind file with the template's.
- Reduced motion: the browser test emulates `prefers-reduced-motion: reduce`; the effects still run, and no stylesheet of the
  page holds a `reduce` block (the frame's `test/qa-motion.mjs` measures both).

## 5. Surfaces every Glass app shares

The next kind is built on the same rules.

- **One search.** The header search (palette) is the only search box; a page carries no search of its own. On a page that
  filters its list, the palette offers "Filter this page by <text>" first; the filter shows as the chip "<text> x" in the page
  toolbar, and x clears it.
- **The page toolbar, one order on every page:** chip · Add · filters · view switch. Filters and the view switch are anchored
  at the right edge because every page has them; the Add button ("+ <label>", primary, one per page) comes before them only on
  pages that add. A page with one view still carries the view switch, turned off, so it never moves.
- **List or cards.** Every list page has the list and the card (grid) view; the choice is the person's, saved per page.
- **Settings is where an admin types configuration.** The Settings dialog has a Configuration tab apart from Appearance (and
  Layout); app-wide values and shared registries (servers, intervals) live there, not on an Administration page. A screen
  ported from an older app keeps the layout and every button of the old one (connections: list + form, Test connection ·
  Save · Delete · Close).
- **Glass fields in every dialog:** translucent box (`--g-glass`), soft edge (`--g-edge-soft`), the template's radius, the
  accent ring on focus. A floating label never sits on text: a select always has its label raised, and a hint goes into the
  label, never into a placeholder.
- **Glass controls, never browser ones:** a yes/no is the Glass switch (FX: switch), never a checkbox; the chosen item of a
  list sits on the FX pill; state colours come from `--g-good` · `--g-warn` · `--g-danger`.
- **One Save keeps everything typed** in a dialog; nothing typed is dropped without a word.
- **Delete in a shared registry turns the row off:** it asks first, naming who uses the row, and the row can be turned on again.
- Check: the repo's browser test fails a page search box, a toolbar out of order, a checkbox or a non-glass field in a dialog,
  a label over text, and a typed value lost by Save.

## Implements · Thi hành luật
- `Rule_Keys_62_DesignChangeApproval` — the look of a kind is approved in the template before it is ported · kiểu được duyệt trên template trước khi chép sang app
