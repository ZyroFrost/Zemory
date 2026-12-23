---
id: Skill_App_SneatGlass
name: app-sneat-glass
version: 151
type: process
checked: [Skill_App_Sneat, Skill_App_Glass, Skill_App_Base, Design_172_Design, Skill_App_Shell, Skill_App_ShellUse]
installs: [scripts/sneat_glass_check.mjs, scripts/panel_check.mjs]
description: The Sneat-Glass kind of an app surface - the Sneat layout (skill app-sneat) wearing the Glass look (skill app-glass) - plus the rules this mix needs of its own - one page toolbar, the frame that stays put, the dialog sizes, the layout settings, the glass controls. Use when a repo declares {"style": "SneatGlass"} in frontend/config/ui.json, or when building or fixing such a surface. Vietnamese triggers - "sneat glass", "kiểu sneat-glass", "thanh lọc", "bộ lọc trang", "neo khung", "cỡ hộp thoại", "bố cục rộng", "bố cục gọn".
from: _Store/03_SKILLS/Skill_App_SneatGlass @v151 #88f94f7ddee9
---

# app-sneat-glass — the Sneat layout with the Glass look

> A KIND skill made of two: `app-sneat` holds the layout of the Sneat kit as the kit has it; `app-glass` holds the look; this
> skill holds what the mix needs of its own. Each rule came from a correction of the requester and has its machine check in
> `scripts/sneat_glass_check.mjs` (named in brackets), which the repo's browser test runs on every page; a rule a page cannot
> show by its DOM alone is a probe of the browser test, named in §6.

## 0. Choosing the kind

- A repo declares `{"style": "SneatGlass"}` in `frontend/config/ui.json`; it follows `app-sneat` for the layout and `app-glass`
  for the look, and this skill where the three meet. A rule here beats the other two on such a surface.

## 1. The page bar — two groups that never meet

- **Every page card carries one bar of one design** in row 2 of the top bar (§2b), in two groups:
  - the **page's own tools** stand from the LEFT: what the page shows beside its name (who is online), its main action (the
    add button);
  - the **seek group** stands at the RIGHT end, always side by side in this order: the filters pinned on the bar (§5), the
    filter button, the filter box, the view switch (list · grid, or the page's own views). [bar-anchor]
- The seek group takes the rest of the line and its pinned filters shrink (ending in "…") before it would reach the left
  group; the two never overlap; pinning a filter never moves the left group. [bar-anchor] [filter-row]
- **Every button of the page's own tools is a framed button** (v41): in the left group each button wears the filter button's frame - the toolbar
  height, a fill or an edge, the kit radius, the accent when on, a press that gives - never a bare icon; a coloured button
  (the add button) keeps its colour at the same height. The frame gives a plain button this look by itself. [tool-framed]
  Every button of the left group, the add button too, stands at the height of the filters on the right, within 1 px (v42). [tool-framed]
- **Every control of the bar is ONE size, locked** (v43: the "+" stood 38 px beside pinned filters of 34 px,
  "phải khóa lại chính xác size"): the page's tools and the "+", every pinned filter, the filter button, the filter box and the
  view switch are drawn at `--tool-h` (38 px, set once on `.page-toolbar`) within 1 px; a button carrying only an icon is a
  square of it. No style rule of the frame or of an app writes a number for the height of a control of the bar, or for an icon
  button's width - `Rule_Gate_97_BarOneSize` blocks it as it is written; the size changes only through `--tool-h`. [bar-one-size]
- **Both ends of each row keep the same room** (v42): row 1 and the page bar - from the left edge to the first
  control as from the last control to the right edge, within 2 px. [bar-ends-even]
- **One room from the edge, from the top down** (v75, 14/11): row 1, row 2 and the content of every panel of the page
  (each part of a card - its header, body, table, footer) stand the frame's room `--frame-pad` (16 px) from their panel's edge -
  never against it, never off the line of the rest. A part centred on purpose (an empty state) and the right end of a part that
  scrolls sideways are not judged. An app never sets its own room on a panel: the frame's token is the one. A table is read by its
  framed box (v78, 16/11: "từ mép padding tới chữ và khung matrix luôn"): the box stands the room from both edges and
  its first column's words stand `--table-pad` (.75rem) inside it - 28 px from the panel's edge. A panel that keeps its table in its own body block (`.card > .rp-body` or `[data-rp-body]`) is read the same way (v79, 16/11), and so is a block that only wraps one table box, a bare panel with no `.card` included
  (v80, 17/11). Only what is whole in view is read, and a thing cut by the window's top or foot takes its whole row out with it
  (v103, Automation 28/11 at D4: a row's icon ended 2 px past the foot, its name was whole and the row was read at 66 px). The edge is pulled again
  until it stands still: a thing the new edge cuts takes its row out too (v106, Automation 30/11 at D4: one pull stopped at a
  row's second line, its icon left, its name stayed). [pad-even]
- **One scroll bar per column** (v75, 14/11: a panel held to the screen showed two bars side by side): a box that
  scrolls up and down never stands inside another box of the page that scrolls up and down. In a page card that fills the frame
  a list window is as tall as the room the body leaves it (the body's height less the panel head, paddings and edges round
  it); a window left too little room scrolls with the body. [one-scroll]
- **Every setting works for real, and is checked for real** (v75, 15/11: the number setting was kept by the frame and
  read by no report - a check run only at the setting as it stood could never see it). A setting is proven by changing it:
  the frame's check presses every choice of every frame setting and each must change what the person sees; the live check
  saves each choice of the number format and of the date format as Settings saves it, and every number cell
  (`td[data-rp-num][data-rp-raw]`, a % as a share: 0.125) and every date of a table must follow within 15 s - then puts the
  person's setting back. A cell that reads as a report number but is tied to no format is the same fault. A page without React
  reads the formats on `<html data-num-format>` / `<html data-date-format>` and writes with `sasinShell.fmtNum` /
  `sasinShell.fmtDate`. The probe writes numbers as the frame 1.33.6 does: an amount under the chosen unit steps down to the unit it fills, the bracket form keeps its minus `(-132)` (v81, 18/11); a money cell naming its column's one unit (`data-rp-unit`, skill app-report v33) stands in it under `auto` (v83, 20/11). [num-format-works] [date-format-works]
- **The frame's Settings keeps the choice in every app** (v76, 15/11): Settings > Date format and Settings > Numbers, pressed
  as a person presses them, still stand 3 s later with no error. An app never reroutes or blocks the frame's own calls
  (`/api/auth/*`, `/api/apps`, `/api/notifications`, `/api/health`); the live probes save and read through a clean fetch, so an
  app's fetch wrapper cannot turn them aside. [settings-save-works]
- **Choosing a tone changes the whole page** (v90, the requester 25/11: "chọn theme phải đổi toàn bộ ko chỉ cái ảnh nền"; frame
  1.44.0): each tone carries its accent pair, so a button on, a switch on, a link, the chosen tab and view, a table's head line,
  a row's hover and chosen state and the scrollbar all change with it, light and dark (skill app-glass, tokens). No colour of
  the page is written as a literal (Rule_Gate_77_ColoursFromTheme). [theme-follow: the probe sees the page under two tones, Ocean and Sunset]
- **Row 1's buttons are framed** (v42): the apps and the
  bell are squares with the bar's frame (fill, edge, kit radius) at the search box's height; open, lit as the filter button.
  [head-framed] **The search is the middle third of row 1** (v89, the requester 25/11: "chỉnh lại cái search này vào giữa cho cân bằng",
  over v51's one third at the end): from a desktop up (1200 px) row 1 is three thirds of the top bar - the crumbs, the search
  with its centre on the bar's, the actions ending at the end of the row, apart from each other by the page bar's own gap. The
  search fills the middle third; where the crumbs need more room to read whole it gives way from both ends, staying centred,
  never below 14rem; crumbs longer still push it right at 14rem. From 768 px to a desktop row 1 is the same row: the crumbs, the
  search in the middle, the greeting and the actions, the crumbs and the greeting shrinking to "…" first. [row1-thirds]
  **The crumbs are parted by the kit's chevron,** never a typed "/" ("cái path nên thành >"). [crumb-chevron]
- **What is chosen is lit, the rest wears the grey frame** (v42): every tab of a row is framed at rest; the chosen tab, the chosen view of
  the switch and a tool that is on are filled with the accent (white words), and a light runs across the one just chosen,
  once (FX: sheen; off with the pointer effects (`html.fx-off`), never with reduced motion). [chosen-lit] (v113, Infrastructure 1/12) The check compares the chosen menu row with an idle one only once both stopped easing their colour in. **The menu row of the page on screen
  keeps the template's own chosen look** (v50): it stands on the white glass pill (the glass-strong colour), its words the text colour, its icon the accent -
  never the accent fill of a chosen tab. [menu-pill-glass]
- A page with one view (every report) shows no switch at all (a faded switch only took room on the bar); a switch, when shown, has two views or more. A page with no filter yet still shows the filter button, turned off.
  [toolbar] A switch that is on does what it says: the list view shows rows (a table, sortable by its headers where it helps -
  status, latency), the grid view cards; a page of cards (a launcher) gets a real list view, never a switch that changes
  nothing. [view-real]
- **One design:** box, filter button and view switch have the same height, corner radius, glass fill and edge; the view
  switch is one group; never a Sneat button beside a Glass box. The chosen view is lit in the accent, and so is the filter
  button while its popover is open. [toolbar]
- **The filter box keeps its width on focus** - the focus lights its border, never grows it (a box that grows runs out of its
  panel) - and keeps room for its icon (Sneat narrows a focused field's padding; the surface pins the start padding).
  [search-steady] [toolbar]

## 2. The frame stays put (`app-base` F21 in this kind)

🔴 The whole section is in [`references/frame.md`](references/frame.md). Read it to the last line before touching the frame, the page bar's zones and tabs, a table's scroll box, the scale of the window, or a list that pages.

## 2b. The top bar — one glass head of two rows, the same in every app of the family

- **One glass block, two rows, no gap:** row 1 (56 px) is the family's bar, row 2 (44 px) the page's bar, a hairline between
  them. **Whether row 1 folds is the person's setting** (v45), Settings > Layout > "Thu gọn hàng 1
  khi cuộn" (`head_fold`): **Fixed** (the default) - row 1 always shown; **Most room** - scrolling down the page's own scroll
  folds row 1 away so only the page bar stays on top and the page takes its room, scrolling up or reaching the top brings it
  back, and while it is folded a button at the end of the page bar (the bar's one size) opens it by hand, the next scroll down
  folding it again. The page's own scroll is the window, the page column, the page card's body, a box marked
  `data-page-scroll`, and on a page that fills the frame the table's own scroll box in the card body when at least half its
  height; a small box inside the page (a log at its foot, a list in a dialog) never folds row 1 (v42, Reconcile 07/11). One
  scroll only: the header row, a pinned first column and the page bar always stay. A page with no bar of its own shows row 1 only. [crumbs] [frame] The head grows with its two rows - never the kit's fixed
  `block-size: 4rem` that the page bar spills out of - and the page starts below it, nothing of the page under the bar.
  [head-whole]
- **Row 1 gives its room to the crumbs:** the crumbs from its start, the one search in the middle (row1-thirds; the same row from
  768 px), the buttons at its end, and the buttons are only apps · bell · account. No day and time. A phone drops the crumbs from row 1. [crumbs] The app
  and the page on screen always read whole; only the layers between them shrink to "…" and show their whole name on
  hover. [crumbs-whole]
- **The crumbs are app / [group] / page** (v123): no family layer - the family is always the same and the menu's brand leads
  to the launcher. A small app is `<app> / <page>`; the system-manager is itself an app, the home app (`<home app> / Administration /
  Users`). The first crumb is the app named under the family name in the menu. Every layer before the current page is a link
  to that layer's home (the home app's home is the launcher, a group's its first page) - even when that home is the page on
  screen; only the current page is plain text
  (`aria-current="page"`); no title repeats the last crumb. [crumbs] The current page, the last crumb of row 1, stands bold and
  a size up from the other crumbs, a metallic glint running across it now and then (FX: crumb-shine, off with `html.fx-off` and
  with reduced motion); row 1 keeps its height (v149, frame 1.80.0). [crumb-current]
- **The greeting stands in row 1, right before the actions** (v94, the requester 26/11: "chào + tên sso ở ngoài luôn để đỡ cấn,
  chức vụ để lại trong popover tài khoản"): "Good morning, <the account's full name>" on one line, cut with "…" when long, from
  768 px. **The account menu is the kit's:** the name (its part before " - ") with the role under it; then My profile,
  Settings, the quick settings - language (VI · EN), light / dark, the glass switch - and Sign out. [crumbs] [bar-switches]
- **The version of the open app stands at the foot of the menu** (`v<M.m.p>`, read from the app's health), hidden while the
  menu is folded; never in row 1.
- **A page bar carries no tab of the app's own to a page of the menu:** the pages of an app are found in the menu; the page
  bar's left group is the page's tools (its main action, a switch, the cross-filter chips). Only the frame's tab cluster may
  stand in row 2 (v56, [tabs-cluster]). [tabs-in-menu]
- **A name a person reads carries no record code before it:** the menu, the crumbs and the card titles say the name
  ("Internal Control Report"), never the code first ("IC_02 …") - the code is an identifier. [no-code-prefix]
- **The menu brand shows the app's name with its accent part (`.text-primary`, the end of the name) in the shared brand
  colour token `--g-brand`,** in both themes; the app defines the token. [brand-one-red]
- **The family wallpaper tone is red, white and black, white the most** (v43): the family's brand tone (named by the frame in `data-wall-brand` on `<html>`) in both themes: the
  large blob a a white light, the large blob b black (charcoal on the light theme), the brand colour (`--g-brand`) only in the
  small middle blob c, smaller and fainter than the others; the tone's swatch in Settings shows the same three. [wall-brand]
- **Under the family name,** the small line names only the app currently open (`data-app-name` of the menu): the dashboard
  app's name in the dashboard app, the home app's own name in the home app. It stays fixed while moving between that app's pages; the
  crumbs name the current page. [brand-area]
- **A menu group label clears its short divider line** by at least 8 px while the menu is open. [menu-header-gap]
- **A group of the menu is a layer of the crumbs, never a heading in the page:** a department or an area the menu groups pages
  under is one layer of the crumbs (`<app> / <group> / ... / <page>` - several group layers when the menu nests them),
  its own page lists what it holds, and every page under it shows it in its crumbs. A page card never repeats a group's name as
  a heading over its content; an inner card's own title is its own name. [group-in-crumbs]

## 2c. Layers — one order for every app (v91)

The requester 25/11, through Dashboard: "bảng skill phải có thứ tư lớp cho từng loại và mọi app phải bám theo"; "mấy cái popover và
dialogbox phải luôn ở lớp cao nhất". The frame names the layers as CSS variables (frame 1.43.6; the order below from 1.45.0); an
app takes them - its own z-index is a variable of this table (`var(--z-focus)`), never a number of its own.

| Layer, low to high | Variable | What stands there |
|---|---|---|
| 1 | `--z-page` (1) | the page, its cards, their sticky heads and pinned columns (local layers inside a card stay under 10) |
| 2 | `--z-bar` (1075) | the top bar with the page bar |
| 2b | `--z-menu` (1077) | the menu at the left in every state - open, folded, hovered open, over a narrow window (its overlay just under it) - over the top bar (v149, frame 1.80.0) |
| 3 | `--z-ai` (1078) | the AI chat and its button - over the top bar and the menu (the requester 19/11: "chat phải luôn ở trên cùng") [ai-over-menu] |
| 4 | `--z-focus` (1079) | a visual enlarged over the page, inside the page frame, over the AI chat (skill app-report, rp-focus) |
| 5 | `--z-offcanvas` (1090) | drawers, the sheet over the page |
| 5b | `--z-modal` (1095) | a dialog drawn as an overlay: the search (Ctrl+K), a Bootstrap `.modal` and its backdrop (frame 1.47.0) |
| 6 | `--z-tip` (1100) | tips (a tip inside an open dialog or popover joins it) |
| 7 | top layer | the menus and popovers of the head (`--z-float` 1080 only for a float drawn in place) |
| 8 | top layer | dialogs |
| 9 | top layer | toasts |

- A floating layer - a dropdown, a menu, a popover, a tip, a dialog - is never covered by anything of the page, an enlarged
  visual or the AI chat included. [float-on-top]
- No app lifts content of the page into the top layer: the top layer holds the frame's menus, popovers, dialogs and toasts.
- A box that holds a floating layer makes no stacking context that traps it (z-index with a position, transform, filter,
  backdrop-filter, isolation, contain): the float goes to `<body>` or to the open dialog, as the frame's select menu and tip do.

## 3. Dialogs — exactly S / M / L (`app-base` F2 in this kind)

- A dialog is a `<dialog>` holding the kit's `modal-content`, size class `sz-s` · `sz-m` · `sz-l`: `width: min(P vw, P vh × 16/9)`
  and `aspect-ratio: 16 / 9`, P = 40 / 60 / 90. No `min-width`, no `max-height` that bends it; the body scrolls inside; switching a
  tab never moves or resizes the frame. Full screen on a phone. Opened, a dialog ends its opening effect at its full size: one
  standing still while shrunk never got its opened state, and is named so (v57). [dialog-size]
- A floating layer - an open drawer (`.offcanvas.show`), an open dialog's body, an open menu - is solid: its fill at least 85 %
  opaque, or a backdrop blur behind it; the glass paper colour alone reads through to the page (v85, CRM 23/11). [layer-solid]
- **A dialog that lists data can be searched:** a table or matrix of more than ten rows in a dialog has a search box at the
  right end of the dialog's own bar (the seek cluster, as on the page bar), whichever screen or shared function opens the
  dialog. A glossary, a list of keys and a table marked `data-seek="off"` are exempt. [dialog-seek]

## 4. Layout settings (the kit's customizer)

- Settings › Layout, for every person, saved as their UI setting: **content width** wide (the default: the content fills the frame,
  `app-base` F22) or compact (the kit's container width); **menu** expanded or collapsed (the round button on the menu saves the
  same setting). [wide]

## 5. Controls and effects

🔴 The whole section is in [`references/controls.md`](references/controls.md). Read it to the last line before adding or changing a button, a filter, a select, a date, a chart figure, an effect, a tab or an avatar.

## 5b. Menus, tables, accordions (v29)

- **The menu scrolls inside itself** when its rows are taller than the window; the brand and the collapse button stay.
  [menu-scroll] **Rows with sub-rows fold** by their chevron (`menu-toggle` with `aria-expanded`), the branch of the page on
  screen open. [menu-fold] **Every name stays inside the menu** - a long one ends in "…" and shows whole on hover; the round
  collapse button on the edge holds no name. [menu-fits] **The pages of one group wear different icons**, each chosen for
  what the page shows. [menu-icons-distinct]
- **Every data table resizes and sorts:** a table with a header row and rows of data carries the resize handles and sorts by
  its headers (`aria-sort`), whatever it is called; a help dialog of keys is exempt, and so is a table or header the page
  marks `data-sort="off"`. [table-resize-every] [table-sort]
- **An accordion inside a page card is flat** - no fill, no radius, no gap, a line between items - and **its chevron reads**
  (3:1 against the card at least). [accordion-flat] [chevron-visible]
- **Nothing of the head runs past its left or right edge** (a tool of the page bar at 390 px). [head-whole]

- **A dialog, a menu and a popover are opaque** in every theme, glass on or off - the page never reads through them (`app-base` F18 with its machine check). [surface-opaque]
- **An empty place and a wait wear the one template**: centred where they stand - an empty place a round icon, a
  title and a hint (the frame's `Empty`, `sasinShell.empty`); a wait the kit's large spinner, its words for screen readers only
  (`Loading`, `sasinShell.loading`). Never a lone line of text such as "no matching rows" or "loading". [state-template] (v121) A cell of a table row that holds
  other cells is a value of that row, not a state: "no target yet" on a day with no target (the words `app-report`
  rp-pct-sane asks for) passes; an empty table's row of one cell is still a state. (v137) The name of a data point is a value
  from the data, not a state: a ranking bar's name, a legend entry or a chart mark reading "Không có dấu hiệu…" passes.

- **A field of many values is a slicer with its find box** (`data-searchable`; v31): the stores, dishes or staff a
  report cross-filters on stand on the page's one filter; a plain pick list still holds 10 values at most. [filter-set]
- **The top bar holds its crumbs and its controls only** - no loose line of dates beside them; a period the page holds is said by
  its filter. [bar-no-extra-text]
- **Every row of a table scrolled into view is drawn** - only the rows under its own pinned header, or behind its footer pinned at the bottom (a TOTAL row, v32; pinned on its cells, its row or the `tfoot`, v40, Reconcile 07/11: a TOTAL pinned on its row read as a row not drawn), are left out (a table
  mid-page lost its first rows). A probe: `PROBES` of the check script, evaluated awaited on every page with a table. It
  measures inside the table's own scrolling frame, its scroll bars left out, and puts back every box it moved (v34, Reconcile
  06/11: a grid in a nested frame read as not drawn, and a box left moved pushed the top bar's avatar out of view).
  [rows-painted] The rows passing under a pinned header are cut there, in any scrolling frame (v32), and under
  the page bar or the page's tab bar pinned on a phone (v115, v116). The cut reaches the lowest pinned row of a head of two
  rows, and is measured in the page's own px under a page zoom, within 1 px (v124). [head-clear] The rows
  passing behind a footer pinned at the bottom are cut at its upper edge, and the box's vertical scrollbar runs between the
  pinned header and the pinned footer (v33, a probe). The box is the sticky cells' scroll container; one that does not overflow
  covers no row and is passed (v77, Dashboard 15/11). [foot-clear]

## 5c. Panels — balanced rows, nothing cut (v136)

For dashboards and for the content of every app: panels laid out for the best fit, with no long thin row that
leaves the frame half empty, no short panel beside a tall one with one side empty, two panels paired only when their content is
about equal, and nothing inside a panel overlapping or cut off. The menu on the left is not touched. Only the panels of the
content area move.

- **The panels of a page stand in a `.panel-grid`** (the frame, shell 1.73.0). The frame measures each panel at half the grid's
  width and pairs two neighbours only when their heights differ by 15 % of the taller or less. Any other panel stands alone on
  its row, at full width. Pairing runs left to right and never leaves a half panel without its partner. The app writes no
  column widths (`col-*`) for panels. A panel marked `data-panel="wide"` always stands alone. [panel-pair]
- **A table that needs more than half the room stands alone** on its row at full width. A panel that shares its row never
  holds a table squeezed until it scrolls sideways. A narrow table that fits may share its row, the same as app-report
  `rp-table-slack` pairs two such tables. [panel-table-alone]
- **A panel alone on its row spreads its fields across its width.** A `.form-grid` lays the fields out in auto-fit columns
  (`minmax(220px, 1fr)`), so the fields reach at least two thirds of the panel and never sit in one thin column. [panel-fill]
- **Two panels of one row stand equally tall** (grid stretch). A part that may grow (a list) is a `.panel-scroll`, which
  scrolls inside its panel.
- **Nothing in a panel is cut off or overlaps.** Words wrap, and no value hides behind an ellipsis or a clipped box. A field's
  value never runs past the field, and no two fields of a form are drawn over each other. When the room runs short, the panels
  stack instead of squeezing their content. A table keeps its own rules, and a part that is meant to clip carries
  `data-clip-ok`. [panel-clip]
- **A box narrower than 1200 px stacks every panel** into one column (a container query on the grid).
- **An app that lays out its own rows keeps them and lets the frame balance them** (v139, Dashboard 17/12: a report kit puts
  three or four panels on a row, a grid of 6 columns with spans, a page rebuilt from a Power BI report). It marks the block
  `data-panel-balance` (shell 1.75.0), with the selector of its panels as the value, or empty for the block's direct children.
  The frame keeps the app's columns and spans. It marks every panel of a row whose heights differ by more than 15 % with
  `data-panel-alone`, and that panel takes a row of its own. An app never writes its own row balancing.
- **A panel never stands inside another panel** (v149): no card inside another card. A page of figure cards, charts or two panels
  or more is a board (the frame's `board`, references/frame.md §2): no page card round it, each card its own glass straight on
  the wallpaper, a table of the board in a card of its own. A page card holds the one list of a table page. Apart: a record card
  of a list shown as a grid (`data-item`, a page card in its grid view), a tile of a gallery (`[data-tiles]`), and what a dialog,
  a drawer, a menu or a popover holds. The framed box round a table inside a card stays. [card-nested]
- **Every panel can be enlarged alone** (v151): a panel that holds a chart or a table carries its enlarge button
  (`.rp-focus-btn`, skill app-report rp-focus), read from what the panel holds, never from what it declares. Apart: figure
  cards, and a page whose only card is that panel. [panel-enlarge]
- **Not panels:** a row of figure cards (`.kpi-grid`, or a report's row `[data-rp-visual="cards"]` of app-report, v138), a gallery of like tiles (`[data-tiles]`), a record card of a list's grid view, and
  anything inside a dialog.
- The six rules live in `scripts/panel_check.mjs`. They are spread into `RULES` and run on every page at every screen of the
  check.

## 5d. The last step ends on a green tick (v136)

Once a thing is sent it must show a green tick that it was received; most processes end with no green tick for
received or done.

- **Every process ends on the frame's `DoneMark`** (shell 1.73.0) in the place of its form or its last step. This covers a form
  sent, a request filed, an import or a run finished, and the last step of a wizard. The mark is a green tick drawn in a circle,
  a title that says what was received or done (with its number when it has one), one line on what happens next, and the way on
  (send another, close, open what was made). An app without React draws the same mark with
  `window.sasinShell.done(el, {title, text, action})` (shell 1.73.2). It empties `el`, and the function it returns puts the form
  back. An app never copies the mark's markup.
- A toast alone is not the end of a process: it slides away and leaves the form as if nothing happened. The toast may still
  come with the mark.
- A failure never shows the tick. The form stays as it was, with the error at its place.
- The repo's browser test runs each process to its end once and finds `[data-done]` shown.

## 6. Check

- The repo's browser test imports `scripts/sneat_glass_check.mjs` and evaluates every `RULES` entry on every page, and every
  `DIALOG_RULES` entry on every dialog it opens, at a desktop and a phone width and in both themes, once the opening transitions
  have settled, with focus emulation on (a background tab matches no `:focus`). A rule added here adds its entry there in the
  same change; each new entry is proven red by breaking what it guards - with code that still builds: the test rebuilds before
  it runs, so a failed build never leaves it checking an old bundle.
- What the DOM cannot show is a probe of the browser test, each proven red the same way:
  - **the scrollbar under the header:** the strip at the box's right edge is captured (`Page.captureScreenshot`) with the box at
    its top, the thumb's colour read just under the header, and no pixel of the scrollbar column beside the header may carry it
    (the box's overflow toggled first, so a changed rule shows);
  - **the column drag:** a real pointer (`Input.dispatchMouseEvent`) drags a handle 80 px wider and 200 px narrower on several
    tables, and the column is checked AS DRAWN (`th` width) against the width asked for; header cells drawn anew must get their
    handles back and drag;
  - **the flight of a pin:** `Element.animate` is recorded - a pinned filter starts below its place on the bar, an unpinned one
    above its place in the popover;
  - **the draft:** two picks in the popover leave the rows and the count unchanged until Apply, which runs both;
  - **the press:** each text button of a dialog pressed with the real pointer keeps its size while held;
  - **the clean open:** each page opened in a profile with nothing applied shows no filter count and no X (a period the page
    always holds is not a filter); where the X shows after a filter is set, pressing it brings the count to 0, takes the X
    away and changes the rows shown.

## 7. Who builds what in a family

In a family the frame is ONE package kept by the system-manager (`frontend/shell/`, `Frontend_173_Shell`) and published by number
(`Rule_Keys_90_AppFamilyContract` Do 6). The rules of this skill hold on every page of every app; who builds each part:

| Part (section) | Built by |
|---|---|
| the head of two rows (§2b), the menu, the crumbs, the account menu, the brand line | the frame (`Skill_App_Shell`) |
| the page bar and its seek group (§1), the filter popover, pins, draft and clear (§5), the filter box, the view switch | the frame; the page hands its filters, tools and views |
| the frame that stays put, the page card that fills it, the pinned header, column resize, the scrollbar under the header (§2, §5) | the frame; the page renders a plain table |
| dialogs S / M / L (§3), toasts, the one tip (§5), Settings and the layout settings (§4) | the frame; the page gives a dialog its content |
| the content of a page: its cards, rows, cells, charts, names, dates, its own pinned rows | the app (`Skill_App_ShellUse`) |

An app moving onto this kind, in this order:
1. Declare `{"style": "SneatGlass"}` in `frontend/config/ui.json`; `zemory sync` brings this skill, `app-sneat`, `app-glass`,
   `app-shell-use` and `scripts/sneat_glass_check.mjs`.
2. Pin a published build of the frame and mount it with the app's config (`Skill_App_ShellUse` §2–3); remove every part of the
   app's own frame - an app never builds a part the table above gives the frame.
3. Build every list page as page content (`Skill_App_ShellUse` §4): its filters declared, each value taken when it takes effect
   (on Apply in the popover, at once on the bar), cut by the server
   where the rows are limited; its tools and views handed to the page bar.
4. Run the check: the app's browser test imports `RULES` and `DIALOG_RULES` and evaluates them on every page and dialog WITH the
   frame mounted, at a desktop and a phone width in both themes, and runs the probes of §6; green on every page before the app's
   first release in the kind.
5. Tell the system-manager when the app is live on its path, so the family's app table and gateway route it.

A repo outside any family builds the frame itself by §1–§5, with the system-manager's frontend as the living reference.

## Implements · Thi hành luật
- `Rule_Keys_62_DesignChangeApproval` — the look of a kind is approved on its template before it is ported · kiểu được duyệt trên template trước khi chép sang app
- `Rule_Gate_97_BarOneSize` — every control of the page bar is the bar's one size · mọi control của thanh trang cùng một cỡ
- `Rule_Keys_90_AppFamilyContract` — in a family, the frame of this kind is built once by the system-manager · trong một hệ, khung của kiểu này do repo quản hệ dựng một lần
