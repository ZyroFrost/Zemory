# app-sneat-glass — 2. The frame stays put (`app-base` F21 in this kind)

> Part of the skill `app-sneat-glass`, moved here whole; it binds like the skill itself.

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
  buttons, then its info where the app declares one - words and figures about the page, in `.page-info` - then the tab cluster when it stands in row 2,
  (v148) **the info zone is not a default**: a page has none unless its app needs many facts beside the page and says so with
  `<html data-page-info>` (a reconciliation app). A report page shows its period in its filter, and the date its data
  runs to in the tip of its figure cards - never in an info zone added for it. A page of one record may name that record there. [info-declared]
  the info zone apart from the buttons by the row's room and a faint divider, the tab cluster by its own frame alone - only the
  row's gap before it, never a divider and room of its own on top (v60: "nó bị cách tới 2 lần"); no words stand loose among the
  buttons. **Row 2 is managed in clusters** (v62, 11/11): the page's buttons stand side by side in ONE framed cluster
  led by a grip, the info in one framed cluster led by a grip with an edge that shortens it (its words end in "…"), the tab
  cluster the third; the person drags a cluster by its grip to another place among the three, or one item within its own cluster
  (never into another), and the layout is theirs, kept per page; Settings > Layout resets it. The frame builds the clusters for
  `PageCard` and `PageToolbar`. **Clusters are even** (v63, 12/11): every cluster - the buttons, the info, the tabs -
  wears the same frame at one height (the controls inside stand shorter, like the tabs), the info framed like the buttons, never
  bare words; two clusters side by side are parted by exactly the row's own padding at its ends, always. [bar-zones] **Short or
  long tabs** (v63, 12/11): a switch beside the cluster's grip folds the tabs to the one on screen and "more (n)" (the
  default for every group, v149, frame 1.80.0) or shows them all; the person's choice, kept per group, is the same choice in
  Settings > Layout. In row 2 the
  cluster never runs over the seek group or its pinned filters: it turns long only when every tab fits the room left, else it
  stays short and offers "move to row 3, every tab" or "keep short in row 2". [tabs-style] **Refresh and glossary head every
  page's buttons** (v63, 12/11: "khung chuẩn của nút riêng phải luôn có nút refresh với chú thích glossary đi kèm"):
  the frame draws both first in the buttons cluster on every page; the app hands its own loading (`onRefresh`) and its words
  (`glossary`), never a refresh or glossary button of its own; with no words the glossary button stands turned off. [page-std-tools]
  **The seek group is the fourth cluster** (v64, 12/11: "khu vực filter search tính là 1 khu vực riêng thứ 4 và dời được"):
  framed and led by a grip like the others; by default (and left automatic) it is anchored at the row's right end ("filter luôn
  neo bên phải như cũ… mặc định nó dính vào đó… khi người dùng kéo thì vẫn dc"); the person drags it elsewhere, and drags one pinned
  filter onto another to reorder them, as tabs ("kéo dc từng khung filter giống tab"). Every person opens row 2 on **tabs, page buttons, page info (where declared), seek group** until they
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
  (20 · 50 · 100 · 200, default 50) are the person's choice per app, in Settings > Layout > This app only and at the pager. One filter per idea (v117, every app): no two filters of a page offer the same choices or split the rows the same way; a group and its members are one tree slicer (shell 1.54.0 `Option.parent`: a group ticks all its members). Two fields of one concept (a short and a full name of the same person, a code and its name, a group and its type) keep one filter (v119). [filter-dup] One kind of filter once a page (v142, every app): no two filters of one name, and ONE filter on the time axis (year, quarter, month, week, day, period) - how the period is cut (month · quarter · week) and any part of it are chosen inside the period filter (frame 1.77.0 `DateRange` `grains`), never a second period filter beside it, and never a switch inside a chart or a table panel (month · quarter · year, whole period · by quarter): every visual reads the one cut (v155); a part of a birth date (a birth month) is a field of a person, not the time axis (v147). [filter-kind] A card that turns over moves nothing else (v119, every app): its faces never decide its size (both stand in one place), a loading state of a face stands inside that face, never inserted above the content, and a 3D turn never makes a scrollbar come or go. [flip-steady] [card-not-empty] A page that shows the frame's load error (`.message.danger[role=alert]`) has no
  list to filter: an empty filter set is not asked of it, and that error box is one part for the even padding (v108, Audit
  with its data down). [filter-set] [bar-works] [pad-even]
- **Every stop of the path is a page** (v53): every node of the menu is a page - a leaf the app's page, a branch (a
  department, a group of reports, a group inside it) the list of what it holds, a row the width of the page per part with its
  pages spread across it. The app gives a branch its own list page (`to` of the row, of a `toggle` group); without one the frame
  draws it at `/~/<keys>`, its crumbs the branches down to it. In the menu the words of a row with sub-rows open its list page,
  its chevron only folds or unfolds, hovering the row unfolds its tree (leaving folds it, the branch of the page on screen
  stays); folded, the icon opens the page. The crumbs, the menu and the list page read one tree. [nav-stops]
- On a phone the window scrolls and the top bar is sticky.
