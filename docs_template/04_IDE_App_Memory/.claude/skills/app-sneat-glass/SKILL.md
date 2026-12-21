---
id: Skill_App_SneatGlass
name: app-sneat-glass
version: 142
type: process
checked: [Skill_App_Sneat, Skill_App_Glass, Skill_App_Base, Design_172_Design, Skill_App_Shell, Skill_App_ShellUse]
installs: [scripts/sneat_glass_check.mjs, scripts/panel_check.mjs]
description: The Sneat-Glass kind of an app surface - the Sneat layout (skill app-sneat) wearing the Glass look (skill app-glass) - plus the rules this mix needs of its own - one page toolbar, the frame that stays put, the dialog sizes, the layout settings, the glass controls. Use when a repo declares {"style": "SneatGlass"} in frontend/config/ui.json, or when building or fixing such a surface. Vietnamese triggers - "sneat glass", "kiểu sneat-glass", "thanh lọc", "bộ lọc trang", "neo khung", "cỡ hộp thoại", "bố cục rộng", "bố cục gọn".
from: _Store/03_SKILLS/Skill_App_SneatGlass @v142 #68d2b138c28f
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

- From a tablet up the window never scrolls. A page of several cards scrolls the page column under the glass top bar: the
  bar stays where it is, lies over what passes under it, and nothing shows above it - cards slide under the bar, never get
  cut at its lower edge. [frame]
- A page whose content is one page card fills that area and scrolls INSIDE the card: the page bar (row 2 of the top bar) and
  its table's header row stay pinned, as in the Glass shell. A frame inside the card body is never a scroll box of its own
  unless it pins something itself (a matrix whose first column pins sideways). [frame]
- **A table page: the card fills, the table scrolls inside - settled** (v46, for every app of
  the family): a page of a table or a matrix is one page card that fills the frame (`fill`, the default), its table scrolling
  inside it with the header row and the first column pinned and the page bar always there; a page never scrolls its whole
  column for a table. Only a board of several cards (an overview of figures and charts) scrolls the column, and a board stands
  as the system manager's own overview of figures: the same page bar, no page card round it, each card its own glass straight on the wallpaper, apart
  by the kit's row gutters (the frame's `board`, v49).
  The room for the data comes from row 1 folding (`head_fold` Most room, §2b), never from scrolling the whole page. The
  table is level with the page bar: its framed box starts where the bar's tools start (the frame's room from the card edge)
  and its first column's text stands `--table-pad` inside the box (v78).
  The table of a table page stands straight in the page card's body, never wrapped in an inner card; a table in a panel of a
  board (an inner card) keeps that card's 1rem inset (v47, Dashboard 09/11). [table-edges] [card-inset]
- **The tab panel of the sibling pages** (v46, Dashboard 08/11 - "khu vực tab phải là khu vực tách rời, ko
  được load lại… gần như là panel khung dòng thứ 3… nó cũng phải neo"): an app that groups many pages under one menu row turns
  on the frame's tab panel (`pageHead`); it stands above the page and outside it - moving between its tabs changes only the
  page - pinned at the top; it is the top of the page card, the same glass block, parted from the page by a faint dashed line,
  never a panel apart (v48); low
  and tight, never wider than the card; one even space between its tabs, equal to its room at the ends ("phải cách bằng với
  padding 2 đầu chứ"); the page on screen is lit by a
  pill sliding from the tab before; tabs that do not fit one row go under "Thêm (n)", the page on screen always on the row
  (never tabs on three lines). [page-tabs] **One setting for how the pages of a group are seen** (v56), Settings > Layout:
  One page per tab (the default, for a new person on every screen) · Long scroll (every page of the group on one long page,
  only in an app that has one) · No tabs; the long page and no tabs show no strip - a long page needs no tabs, and an app never
  keeps its own switch for it on the page bar. [page-view-scroll] **The strip is the top bar's third row** (v50, v56): it pins
  right UNDER the top bar, never at the scroll box's top behind it (a board once lost its strip under the bar), docked on row 2
  with no gap whether row 1 shows or folds - one block, the bar's lower corners and the strip's upper ones square, a faint
  dashed line between - on screen with nothing over it; the one gap left is the block's to the page (a strip standing apart
  made the gap over it and the gap under it unequal). [tabs-dock] Over a board the strip ends the block, its lower corners
  rounded (v52); over a page card its lower corners join the card. [tabs-round] **The tabs are one cluster, led by a grip**
  (v56: a report of few pages lost a whole row to its strip): left automatic (the default) the cluster stands in row 2 - between
  the page's tools and the seek group, touching neither, one framed group at the bar's one height - when every tab fits there
  with room to spare, else as row 3; it moves back only when it no longer fits, never flipping on a few pixels. The person drags
  it by its grip onto row 2 or under the bar to pin it there (a setting of theirs; Settings > Layout puts it back on automatic);
  pinned to row 2 with too little room, the tabs left over go under "Thêm (n)". A phone keeps row 3. [tabs-cluster] Each
  person reorders the tabs of a group by dragging one onto another place; the order is theirs and kept per group, Settings >
  Layout puts every group back on the menu order (v58). [tabs-reorder] **Row 2 stands in zones, in every app** (v58): the page's
  buttons, then its info - words and figures about the page, in `.page-info` - then the tab cluster when it stands in row 2,
  the info zone apart from the buttons by the row's room and a faint divider, the tab cluster by its own frame alone - only the
  row's gap before it, never a divider and room of its own on top (v60: "nó bị cách tới 2 lần"); no words stand loose among the
  buttons. **Row 2 is managed in clusters** (v62, 11/11): the page's buttons stand side by side in ONE framed cluster
  led by a grip, the info in one framed cluster led by a grip with an edge that shortens it (its words end in "…"), the tab
  cluster the third; the person drags a cluster by its grip to another place among the three, or one item within its own cluster
  (never into another), and the layout is theirs, kept per page; Settings > Layout resets it. The frame builds the clusters for
  `PageCard` and `PageToolbar`. **Clusters are even** (v63, 12/11): every cluster - the buttons, the info, the tabs -
  wears the same frame at one height (the controls inside stand shorter, like the tabs), the info framed like the buttons, never
  bare words; two clusters side by side are parted by exactly the row's own padding at its ends, always. [bar-zones] **Short or
  long tabs** (v63, 12/11): a switch beside the cluster's grip folds the tabs to the one on screen and "more (n)" or
  shows them all (the default); the person's choice, kept per group, is the same choice in Settings > Layout. In row 2 the
  cluster never runs over the seek group or its pinned filters: it turns long only when every tab fits the room left, else it
  stays short and offers "move to row 3, every tab" or "keep short in row 2". [tabs-style] **Refresh and glossary head every
  page's buttons** (v63, 12/11: "khung chuẩn của nút riêng phải luôn có nút refresh với chú thích glossary đi kèm"):
  the frame draws both first in the buttons cluster on every page; the app hands its own loading (`onRefresh`) and its words
  (`glossary`), never a refresh or glossary button of its own; with no words the glossary button stands turned off. [page-std-tools]
  **The seek group is the fourth cluster** (v64, 12/11: "khu vực filter search tính là 1 khu vực riêng thứ 4 và dời được"):
  framed and led by a grip like the others; by default (and left automatic) it is anchored at the row's right end ("filter luôn
  neo bên phải như cũ… mặc định nó dính vào đó… khi người dùng kéo thì vẫn dc"); the person drags it elsewhere, and drags one pinned
  filter onto another to reorder them, as tabs ("kéo dc từng khung filter giống tab"). Every person opens row 2 on **tabs, page buttons, page info, seek group** until they
  drag ("mặc định… luôn là tab, nút trang, thông tin, filter… khi nào người dùng kéo mới đổi"). **Pinned filters
  never run over another cluster**: each one on the bar keeps a width it can be pressed at ("1 khung filter nhỏ xíu cũng ko bấm
  vào dc"); the first pinned ones that fit stand there, the others wait in the popover; measured in the page's own px, so each
  display size fits its own count. [seek-cluster] A cluster with nothing to show is hidden, never an empty frame. **Every
  cluster works when pressed** (v64, 12/11: "bộ kiểm phải kiểm luôn filter và search và mọi cụm chức năng đều phải hoạt
  động dc để các repo nó tự dò và sửa"): refresh asks the server again, the glossary opens its words, the filter button its
  popover of filters, the filter box filters the rows (and the chart items) and gives them back - a box shown takes typing, never a disabled fake one (v71, 14/11); a page with nothing to search draws no box at all, and the toolbar rules ask for the box only where it stands (v72), the refresh is pressed only once its earlier round ended - a button still busy counts as asked (v73), and after the press the check waits up to 60 s for that round to end before it presses the next cluster (v112, Dashboard 1/12, the requester 2/12: a page whose refresh takes longer than 15 s left the filter box measured over rows still loading); the bar of an inner layer - a dialog, a card head (sasinShell.toolbar) - meets row 2's zones under rule inner-bar: things only in its clusters, the buttons from the left, the info after, the seek cluster at the right end, one of each, framed, none over another, words only in the info, a box that takes typing (v74, Reconcile 14/11, approved), the tab switch changes the tabs - each pressed by the
  browser check on every page, the page left as it was. (v102, the requester 27/11) **One row, one size:** every cell of a table row, words and figures alike, is drawn at one font
  size; the size setting scales the whole table, never the figures alone. [row-one-size] (v101) A list drawn as a grid of cards marks each card `data-item`, so the
  filter box is measured over the cards as over rows. [bar-works] **Two anchored ends** (v66, 12/11: "ko dc để nó nằm
  giữa"): row 2 holds a left group packed from the left and a right group packed against the right, a spacer between - no cluster
  floats in the middle; a dragged cluster shows every place it can join (both ends, before, between and after the clusters of
  each end) and lands on the one nearest the pointer. **The phone too** (v66): every rule of row 2 holds on a phone as on a desktop
  - framed clusters with their grips, pinned filters, the tab grip. [seek-cluster] [bar-zones]
- **The whole app scales to the window from one design canvas** (v50): signed in, the page is drawn on 1920 x 1080 and zoomed to min(width/1920,
  height/1080), never above 1 nor below 0.7, so dragging the window never re-flows the layout; a phone (768 px and less) is
  never zoomed. Each person turns it off in Settings > Layout (Scale to the screen: fit the window | 100%). Under the zoom,
  window heights and widths come from the frame's --app-h / --app-w (never vh / vw), and a size or place written from a
  measure on screen (a dropdown, a popover, a tip, a menu, a pill, a drag) is divided by the zoom - the frame exports
  uiZoom / toPage for an app's own code. A checker measures the design's px: it turns the scale off
  (localStorage sasinShell.scale = off) before the page loads. [ui-scale]
- **A period the page always holds is never counted as a filter** (v52): the filter
  button counts only what the person set - a fixed period or business day (`fixed`, `data-fixed` on its field) is never part
  of the count, nor lit as set. [filter-count-fixed]
- **A tip shows one line per fact, at the page's size** (v51): each line of a `data-tip`
  (`\n`) is one line of the tip and never wraps; the box is as wide as its longest line (up to the window, placed back inside
  it); its words are the page's size (.875rem), never smaller; a number in a tip is written whole. [tip-lines]
- **Every table stands in a sideways scroll box of its own** (v51: a widened column
  ran a table out of its panel): a table of a page card, a board card or a dialog sits in its own box that scrolls sideways
  (`.table-responsive`, or the page card's body), inside its card; a column widened past the card scrolls there, never spills
  out of the card. A box that CAN scroll is no scrolling: only content wider than its box is (v52, an app of the family read
  this rule as at odds with the report rule against sideways scroll - they hold together: every table boxed, none spilling).
  [table-boxed]
- **A list longer than the screen stands in one screen** (v55, every app of the family): a table taller than the room under
  the top bar (`--table-room`) scrolls inside a box at most that tall, its header row pinned at the box's top - the body of a
  page card that fills the frame, or a box of its own (a panel, a journal); never the page column scrolling the whole list,
  never a box as tall as its list. The frame gives this itself: in a fill card each box of its own holding a table is a list
  window as tall as the card body on screen at most (`.list-window`, `--card-room`), on a page that does not fill the table
  window (1.13.1) - an app writes no cap of its own. Read once the page has drawn its tables. A window 500 px tall or less is a phone (skill app-screens §2): the page scrolls, the
  rule and the no-scroll frame rule skip it (v104, the requester 30/11). From v105 every rule that tells a phone by its width
  (crumbs, resize handles, dialogs, the bar) reads the height too, as frame 1.50.0 does (Automation 30/11 at P4). A page card
  that holds the rows of a table is at least 40 px tall on every screen (v105, Automation at P1/P4: cards drawn 0 px over
  their rows). A table in a panel its row stretches (a block beside it as tall: a chart, a column of panels) scrolls in a box as
  tall as the row, which may pass one screen: the row holds it, not the list (v114). [list-one-screen] A long list
  is paged (v115, every app): a list whose rows can
  pass one page is never cut to its newest N rows nor drawn whole - its API takes `limit` + `offset` and answers `total`, and
  the page shows the frame's `Pager` (shell 1.52.0, `PageCard({pager})`, `usePaged`) under the rows; the rows a page holds
  (20 · 50 · 100 · 200, default 50) are the person's choice per app, in Settings > Layout > This app only and at the pager. One filter per idea (v117, every app): no two filters of a page offer the same choices or split the rows the same way; a group and its members are one tree slicer (shell 1.54.0 `Option.parent`: a group ticks all its members). Two fields of one concept (a short and a full name of the same person, a code and its name, a group and its type) keep one filter (v119). [filter-dup] One kind of filter once a page (v142, every app): no two filters of one name, and ONE filter on the time axis (year, quarter, month, week, day, period) - how the period is cut (month · quarter · week) and any part of it are chosen inside the period filter (frame 1.77.0 `DateRange` `grains`), never a second period filter beside it. [filter-kind] A card that turns over moves nothing else (v119, every app): its faces never decide its size (both stand in one place), a loading state of a face stands inside that face, never inserted above the content, and a 3D turn never makes a scrollbar come or go. [flip-steady] [card-not-empty] A page that shows the frame's load error (`.message.danger[role=alert]`) has no
  list to filter: an empty filter set is not asked of it, and that error box is one part for the even padding (v108, Audit
  with its data down). [filter-set] [bar-works] [pad-even]
- **Every stop of the path is a page** (v53): every node of the menu is a page - a leaf the app's page, a branch (a
  department, a group of reports, a group inside it) the list of what it holds, a row the width of the page per part with its
  pages spread across it. The app gives a branch its own list page (`to` of the row, of a `toggle` group); without one the frame
  draws it at `/~/<keys>`, its crumbs the branches down to it. In the menu the words of a row with sub-rows open its list page,
  its chevron only folds or unfolds, hovering the row unfolds its tree (leaving folds it, the branch of the page on screen
  stays); folded, the icon opens the page. The crumbs, the menu and the list page read one tree. [nav-stops]
- On a phone the window scrolls and the top bar is sticky.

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
  (`aria-current="page"`); no title repeats the last crumb. [crumbs]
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
| 3 | `--z-ai` (1078) | the AI chat and its button - over the top bar (the requester 19/11: "chat phải luôn ở trên cùng") |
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

## 4. Layout settings (the kit's customizer)

- Settings › Layout, for every person, saved as their UI setting: **content width** wide (the default: the content fills the frame,
  `app-base` F22) or compact (the kit's container width); **menu** expanded or collapsed (the round button on the menu saves the
  same setting). [wide]

## 5. Controls and effects

- **Corners are rounded lightly, as the kit has them:** cards, fields, buttons and menus `.375rem`, dialogs and large frames
  `.5rem`, never more - except a shape round on purpose (a pill, a circle: its radius reaches half its height). [radius-kit]
- **A select opens a glass menu,** never the browser's own list: it springs in, is opaque, marks the chosen item, keeps the
  keyboard (arrows, Enter, Escape) and fires `change`. Inside an open dialog the menu joins the dialog (the top layer).
- **No per-cell hover squares:** in card view a card is one panel; the kit's `table-hover` paints each cell and is turned off
  there. [card-hover]
- **Effect elements carry no browser decoration:** a pill made of a list item has `list-style: none`; close buttons sit inside the
  row they close. An element an effect puts into a control (a ripple ring) is placed out of the flow by the kind's own CSS -
  one effect per control, never a former kind's effect whose CSS is gone (its ring then sat in the flow and grew every button
  it was pressed in). The browser test presses each dialog button with the real pointer and measures it while held (§6).
- **A floating menu over a glass card** (a row's dots menu, a select's menu, a filter's list) is placed on `<body>` (or the open
  dialog): a card with `backdrop-filter` becomes the box a fixed menu is placed in.
- **Every effect of the Glass template** keeps its `FX:` marker in the code (`app-glass`); the cards of a page rise in one after
  another when it shows (FX: reveal). (v99, the requester 27/11) **The pointer effects are alive and seen:** the light spot follows the
  pointer in a colour that shows in every tone (`--g-sheen` is never transparent), a `.tilt` panel leans, a `.magnet` button is
  pulled; the probe moves the pointer over each as a person does. (v109, the requester 1/12: "ánh sáng con trỏ phải là lớp trên
  cùng chứ, rê vào khoảng hở nó mất là ko đúng") **The light is the top layer of the whole page** (frame 1.50.5, `.g-spot`): one
  fixed layer above every card, gap, bar and dialog, taking no pointer, following the pointer over a card and over the gap beside
  it - never drawn inside each card, where its edge cut it. A frame before 1.50.5 is measured on the card's own light. (v110, the
  requester 1/12: "khối sáng bị lệch trung tâm con chuột") **The light's centre stands under the pointer on screen** at every page
  zoom: the pointer's screen px are turned into the zoomed page's px before they are written; the probe measures the centre on
  screen within 2 px, and once more with the page zoomed to .8 when the screen is not zoomed. (v111) A move and its read count only when the page zoom is the same at both: the frame may put its own zoom back in between. [fx-alive]
- **Scrollbars are the Glass template's** on every scroll box (12 px, a soft rounded track, the accent gradient thumb inset by
  a transparent border), never the browser's default; no rule sets `scrollbar-color` or `scrollbar-width` (Chromium then drops
  the template's parts). [scrollbar]
- **A pinned header row or column is the card's glass, clear through:** with glass on it paints nothing of its own - no fill,
  no blur layer (a layer inside a glass card only blurs the card's white: a white band; a table cell cannot carry a
  `backdrop-filter` anyway). The rows that scroll under a pinned header are CUT at its lower edge instead: the table body is
  clipped from the scroll offset (`clip-path: inset(var(--st) 0 0 0)`, `--st` set from the scroll box's `scrollTop`), so
  nothing reads through its titles. A pinned FIRST COLUMN is cut the same way sideways: each other cell clips what lies under
  the column (`clip-path: inset(0 0 0 max(0px, --sl + --fw - --x))` from the box's sideways offset, the column's width and the
  cell's left). With glass off a pinned cell carries the solid fill. [pin-cover]
- **The vertical scrollbar starts under the pinned header:** the scroll box carries the header's height (`--th`) as its
  scrollbar track's top margin, so neither the thumb nor the rows reach up beside the titles. (Probe of the browser test, §6.)
- **The glass switch sits in the account menu** beside light / dark, on while glass is on. [bar-switches]
- **What a page card holds keeps the kit inset:** the first inner card (a panel, a figure card, a tile) starts at least 1rem
  inside the page card body - below its top edge and within its sides - never flush; a table stands in its framed box, inset the same room (v78).
  [card-inset]
- **Only the kit's controls, one font:** every control is `form-control` · `form-select` · `form-check-input`, every dialog label
  `form-label` · `form-check-label`, forms on the kit's grid (`row g-*` · `col-*`), the token font everywhere - svg text and numbers too - and
  that font really LOADED: the app ships the font file itself (a font only named falls back to the system font unseen); no class
  of a former kind survives a port. A switch keeps a gap to its label. [kit-controls] [switch-gap]
- **The sign-in page keeps its own look but the app's font and reading size:** the token font, labels and fields 16 px (a
  field under 16 px makes a phone zoom the page on focus), notes 14 px or more. Sizes are measured as shown: a page drawn on a
  fixed canvas and zoomed to fit sets every size as a floor on screen (size × 1/zoom, never below the written size); the check
  multiplies the font size by `currentCSSZoom`.
- **A scrolling list never squeezes its rows** (a dropdown, a dialog list): the rows of a height-limited flex column keep
  their height (`flex-shrink: 0`), none overlaps the next; the list keeps a scrollbar gutter. [list-rows]
- **The folded menu is centred:** the badge, its brand row and every icon on the rail's centre line, within 1 px; the brand row
  is the rail's width while folded, never the kit's own (v43: the badge stood 6 px right of the icons); the brand
  word leaves no room behind. Each folded row is a square, so the lit pill on it is a square too (v44). [folded-centre]
- **The folded rail is slim and its badge whole** (v41; v43): 64 px (4rem), not the kit's 84; the badge 28 px at least, inside the rail, uncut, in its own shape - never
  squeezed or stretched. [rail-slim]
- **No fake button:** every button does something - a link styled as a button never points at the page already open; an
  item that would (a notification about the home page) gets the action it means (open that app, turn that card) or none.
  [real-actions]
- **Every data table keeps column resize,** both ways: a visible `col-resize` handle per header cell in list view; the widths
  are a UI setting of the person. A resizable table lays out by its set widths (`table-layout: fixed`, text longer than its
  column ending in "…"), so a column narrows as well as it widens, down to 48 px - the automatic layout keeps a column as wide
  as its longest line. Widths are measured on the layout (`offsetWidth`), never the painted page (a page rising in is scaled);
  a drag starts from the width drawn now and is followed on the window until the button is up (a handle drawn anew mid-drag
  must not end it); the handles carry no listeners of their own - one listener on the document takes every handle and each
  table keeps its widths on itself (a handle left from an earlier install, its listeners removed, never started a drag), and a press is taken by where
  it is - within 8 px of the right edge of a header cell - not by its target (another element may hold the pointer);
  header cells drawn anew get their handles back. A port carries the handles' CSS too. [resize] (The drag
  itself is a probe of the browser test, §6.)
- **Every chart shows its numbers,** as a report does: a value on each bar, data labels on a line (every point when they fit,
  else the highest, the lowest and the last), the share of each donut part beside its value. [chart-labels]
- **A touch screen changes the theme at once:** the theme-reveal circle (a view transition) runs only for a fine pointer;
  on a coarse pointer the page repaints directly, since phone browsers can keep the old snapshot on screen while the
  setting is saved. The phone's browser bar (`theme-color`) follows the theme.
- **The page declares its colour scheme** (`<meta name="color-scheme" content="light dark">`, `html { color-scheme }` = the
  theme), so the forced dark mode of a phone browser leaves the person's theme alone. [color-scheme]
- **The kit's icons:** ship only the icons the code names (a generated subset of the kit's icon CSS, checked by the build), not the
  whole set. Every icon of the shell - top bar, menu, command palette, page bar, menus - comes from the kit's icon set
  (`bx-…`), the page's icon the same in the menu and the palette; no emoji or typed sign stands in for one. [kit-icons]
- **Every figure card shows a percentage:** the change against the period before - WoW / MoM / QoQ by the range chosen, red
  when it falls - or the share the figure holds (people who signed in of the open person accounts, the top app's share of
  sign-ins); one second line may hold one more fact (agents apart from people). [kpi-pct]
- **The four Insights figures are distinct:** the account figure splits its main line into two halves, person accounts and
  agent accounts, each with its count and, on the percentage line under it, its share of their combined active total (the two
  shares add to 100%); the fourth figure reports apps used, its share of enabled apps and the enabled-app total, never repeats
  the sign-in comparison. [insights-kpis]
- **Every Insights figure has four typography roles in this order:** card title, main content, percentage, secondary content.
  Main content is larger than the title; percentage is stronger and differently coloured than secondary content. In the
  account figure each count is main content and the account-kind label beside it takes the secondary role, so a half never
  outgrows a narrow card. [kpi-type]
- **Figure cards on one row keep their lines level:** main line, percentage line and secondary line start at the same height
  in every card of the row, measured on the layout (a card rising in or leaning under the pointer does not count), and no
  line is wider than its card. [kpi-align]
- **The pointer effects can be turned off:** Settings › Appearance switches the light spot, sheen, tilt and ripple off for the
  person (UI setting `fx`, kept with their other UI settings; `html.fx-off`); the glass panels stay. The light spot under the
  pointer also has a switch of its own (UI setting `spot`, `html.spot-off`): off, the cards still lean.
- **Filters are report slicers, for fields of few values only:** a pick list (multi-pick with select all and clear, or a single
  pick) holds 10 values at most - status, kind, app, role, level, action; a column of dates gets a date range (from - to). The
  main records of a page (people, addresses, departments, heads) are found with the search box, never listed in a filter. A
  filter that is set is marked (`.filter-field.on`, its APPLIED value). A filter's list hangs on `<body>` under its control,
  like every menu over a glass card. [filter-set] An ordered time axis (the months of a year, quarters) is no list of records:
  it keeps all its values and is declared so (`data-filter-kind="period"`); a period the page always holds (from - to, never
  empty) is never marked set (`.on`) and is never cleared by Clear.
- **The filter button always opens its popover;** the person pins each filter on the bar or keeps it there. The popover's
  head is ONE line (v41: a tick per filter ate the popover's room): the pinned filters as chips (x unpins one), Pin
  all and Unpin all as two icons at its end; each filter in the popover carries its pin on its own label line, adding no
  height [pins-slim]; then every filter not pinned; it keeps one fixed width
  (22rem) whatever is pinned. The pins are the person's UI setting `filter_pins` (a JSON map page path → filter ids), so they
  hold in every app; a page with no pins of its own follows the UI setting `filters` (`bar` pins all, `popover` none). A
  phone keeps every filter in the popover. A pinned or unpinned filter FLIES from where it stood to its new place (FX: flip:
  its start noted before the pin, kept until it has moved - the bar's row comes one render after the first pin). Pinned
  filters stand against the filter button on the bar's one line, each one control carrying its label ("Role: All") at its
  standard width (12rem) at most, shrinking together, never pushed out, never a second line. [filter-row] [bar-anchor]
- **The popover fits the window and runs on Apply:** it never runs off the screen - its pins and filters scroll inside it
  (a body with its own scrollbar, its height set from where it opens), and its foot stays in sight at its bottom with Clear
  filters beside Apply. A filter changed in the popover is a DRAFT (`.filter-field.pending`): the rows do not move until
  Apply runs every draft at once (its count on the button: "Apply (2)"); closing the popover drops the draft. A pinned filter
  on the bar filters at once. [filter-pop] [filter-count]
- **The filter count and the X:** the filter button counts the filters that are set (applied, not drafts); while one is set
  the bar shows the X that clears them, beside the filter button - with filters pinned or all in the popover. [filter-count]
  A value the page always holds (the period of a report: a from and a to date that are never empty) is never counted as a set
  filter and Clear leaves it: a page just opened, nothing applied, shows no count and no X; pressing the X sets the count to 0,
  takes the X away and changes what the page shows - an X that changes nothing is a fake button (the probes of §6).
- **Every filter is cut where the rows are limited:** a list the server sends with a row limit (the newest N rows of a log)
  is filtered by the server's query, BEFORE the limit - each filter (period, app, level, account kind, actions, day range,
  text) goes to the query; cut in the browser over the newest rows, a filter of earlier days or a rare value finds nothing.
- **Every date follows the person's date format:** a date the surface shows or takes (a cell, a filter, a calendar) follows
  the family setting `date_format` (`vn` dd/mm/yyyy, `us` mm/dd/yyyy) and the app's language - the app's own date field and
  calendar (week from Monday), never the browser's date input, which follows the browser's locale. [date-format]
- **A date range offers its relative periods, as Power BI's relative date filter** (v51): beside its two dates every range has
  the quick picks This month · Last month · This year. The value is the TOKEN, not two dead dates: "this month" is the month of
  the last day the data has (today when the page has no such day), this and last month whole calendar months, this year Jan 1
  to Dec 31; the control names it ("Tháng này (11/2026)"); the app keeps the token in the person's settings, so the page opens
  on the newest month the next time; a newer last day moves the period with it. [date-relative] The three quick picks are
  one group of the frame's switch (v56) - grey glass framed at rest, the chosen one in the accent fill with the sheen, as the
  view switch, never the outlined accent button - spanning the row of the two dates in three equal parts. [date-quick-even]
- **A person reads names, never codes:** a pick list, a filter, a badge or an action name shows the name of a value from the
  dictionaries, never its stored code (`data_query`, `login_ok`); a code outside the list reads as "Other action". The action
  codes are the family's closed list (the app contract of the family database): the app keeps that list with a name for each code in every
  language, and a static test checks the list covers the contract when the contract is on the machine. [no-raw-code] (v87, the
  requester 25/11: a Group filter listed `data` and `ops`) a bare lowercase word is a code too, and so is a table column whose every
  cell is one (a column named Mã / Code / ID shows codes on purpose). (v98, Audit 27/11 through the system-manager repo) A
  table of raw evidence - the rows of a log shown exactly as stored, marked `data-raw-evidence` on the table or a box around
  it - keeps its codes in its columns: they are data; a badge, a filter or a pick list is read as before, also inside it. A pick list drawn only while open is opened as a person
  opens it - each filter on the page, on row 2 and in the filter popover - and no option may read as a code. [names-in-lists]
  Any list built from stored values names each value: `optionsOf(values, v => name(v))`, never `optionsOf(values)` alone.
- **The page speaks the language chosen** (v88, the requester 25/11: the two dictionaries were only compared key for key, and no
  check ever looked at a page in English): switched to English by the language buttons of the account menu, no word of the
  frame or of the app shows Vietnamese - buttons, labels, column headers, headings, tabs, dialog titles, box hints, the
  tooltips of controls. Data keeps its own words (table rows, pick-list options, report content, the person's name); a name
  that is data but stands where a word would is marked `translate="no"`. The probe switches the page back as it was, once per
  page and browser. [lang-both]
- **The status dot is whole:** an online avatar's dot sits on its edge, and no box around it - a button or a menu row that
  clips for its ripple - cuts it. A count on a button (the bell's unread, `.badge-notifications` or `data-count-badge`) stands
  whole out of it the same way (v33: the count was cut inside the bell's round button). [dot-whole]
- **An avatar stands inside the box that holds it:** a box never smaller than its avatar - a fixed 100 px box held a 120 px
  profile avatar, which ran over the gap into the name (v35). An avatar stack, overlapping on purpose, is left out.
  [box-holds]
- **A chosen tab is a filled pill, as in Sneat:** a row of tabs (`.nav-pills`, a tablist) shows its chosen tab with its own fill
  or the sliding pill under it - never bare words standing loose on the page (v35). The family frame fills a `.nav-pills` row with no pill of its own. [tab-pill]
- **Every page has its row-2 panel** - the page's own bar (`page-toolbar`) under the top bar: row 2 of the compact frame
  (`#page-bar`), or the page's first card in the classic frame. A page that is not one page card fills it with the frame's
  `PageToolbar({start, tools})` - its tabs or its main action from the left, its seek tools from the right; row 2 is never
  left empty (v36). [page-bar]
- **A row of tabs never stands loose in the page:** it is in the page bar (row 2), in a card or in a dialog (v36:
  the profile settings tabs stood loose under the bar). [tabs-in-panel]
- **Help opens from one place:** the frame's Help page (the menu's Help) of two tabs - General, the frame's own (an AI helper comes
  there later), and the app's own guide, named after the app, given in `config.help` (sections with the pages they explain; the
  section of the page in view is chosen). The page bar carries no help or guide button of its own; a link inside a page may open
  a section with `openHelp` / `sasinShell.openHelp` (v39; shell 1.10.0). [help-in-menu]
- **The controls of one row stand on one line:** every button, field, pick list, tab and search box side by side in one row -
  the page bar, a card or panel head, any row of the page, a dialog - shares its vertical centre (within 3 px); a row is the
  outermost flex row the controls sit in, so a group of fields and a group of buttons in one head are one row (v38, Reconcile
  07/11: the fault sat in a panel head inside the page, outside the bar). An app's own old CSS (a `.card button` rule of a former sign-in card,
  heavier than `.btn`) must not push one down - keep such CSS in a lower `@layer` (v37, Reconcile 07/11: the bar's buttons
  stood 16 px low and the check read green). [bar-aligned]
- **An avatar keeps its square:** in any row - a page, the top bar, the menu, a dropdown - a kit avatar stands `flex-shrink-0`
  beside text that may be long, and the text block shrinks and ends in "…"; a long name never squeezes the avatar. [avatar-square]
- **The look is the person's across the family:** the UI settings that shape the shared surface - theme, language, date
  format, glass and blur, the pointer effects and light, the filter layout and pins, content width and menu - are kept once,
  as the person's settings of the system-manager in the family database, and every app of the family reads and writes them
  there, so a choice made in one app holds in all of them.
- **Every control names itself on hover:** a control that shows no text of its own (an icon button, a switch, an avatar)
  carries its name (`data-tip`, else `aria-label` or `title`); pointing at it or reaching it with the keyboard shows that name
  in one tip on `<body>`, under the control and inside the window - a tip drawn inside the control is clipped by it. A
  shortened text shows its whole text the same way. [control-name]
- **The top bar's menus open whole:** no part of the bar clips its overflow while its menus can open (language, app switcher,
  bell, account); a bar that folds away clips only while folded.
- **A new build is announced:** the app reads the server's version with its health probe; a version other than the one the
  tab loaded shows a banner with a reload button (unsaved changes asked about first), so no one keeps working on an old bundle.
- **An account list shows the account kind** (person · agent) as its own column with its own filter, and the account editor
  sets it; the sessions and the log filter by it too; figures about people count people only. A profile is a person's page:
  it shows no account kind.
- **The person's pages, after the kit:** My profile (the kit's user-profile page: a header card with a banner, the avatar
  rising into it and apart from the name, the name and its facts under the banner, an edit button on one line; an About card
  and an activity timeline at the same height, the apps named, never their codes) and Profile settings (the kit's
  account-settings page: tabs Account and Security; the person edits name and email, the sign-in name is the admin's; the
  password change). The avatar and banner pictures are files kept outside the code, the family database holding only what
  points to them.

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
- **Not panels:** a row of figure cards (`.kpi-grid`, or a report's row `[data-rp-visual="cards"]` of app-report, v138), a gallery of like tiles (`[data-tiles]`), a card inside another card, and
  anything inside a dialog.
- The four rules live in `scripts/panel_check.mjs`. They are spread into `RULES` and run on every page at every screen of the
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
