---
id: Skill_App_Report
name: app-report
version: 112
type: process
checked: [Skill_App_Base, Skill_App_CrossFilter, Skill_App_SneatGlass, Skill_PBI_White, Skill_PBI_Base]
installs: [scripts/report_layout_check.mjs, scripts/fx_live_check.mjs, scripts/panel_action_check.mjs, scripts/browser_temp.mjs]
description: The report pages of an app - what a page of figures, charts and tables must look like, carried over from the Power BI White standard (skill pbi-white) so a board rebuilt from a report keeps its readers' habits - percentages with their period and up/down colour, card rows, chart colours and labels, one table style, no table for little information, no sideways scroll, even rows, no empty space, short tab names, a glossary per page, and parity with the report it replaces. Use when building, porting or fixing a report page or a dashboard board of an app, or when a Power BI report is rebuilt as an app page. Vietnamese triggers - "trang báo cáo", "bảng dashboard", "dựng lại pbi", "chuẩn pbi white cho app", "card kpi", "bảng ma trận", "bố cục chart", "bảng giải thích".
from: _Store/03_SKILLS/Skill_App_Report @v112 #bda2a98e6c9a
---

# app-report — the report pages of an app

> A FUNCTION skill shared by every app with report pages, whatever its kind (`app-sneat-glass`, `app-glass` …), next to
> `app-cross-filter` (how the visuals filter each other). Its rules are the reading rules of the Power BI White standard
> (`pbi-white` §4–§5r, settled with the owner over many rounds), restated for a web page; the Power BI file mechanics
> (bookmarks, JSON keys, Desktop saves, the 5 px coordinate grid) stay in `pbi-white`. Each rule has its check in
> `scripts/report_layout_check.mjs` (named in brackets), which the repo's browser test runs on every report page; the
> markup the checks read is in §9.

## 0. The first rule: one page is one screen

- **A report page fits one screen and does not scroll** (v85). It comes before every other layout rule here: a reader compares
  only what is in view together. When the content is more than one screen, in this order:
  1. drop what is not essential to the page's question, and visuals that repeat the figures of another;
  2. put visuals side by side: trend charts of up to 12 points stand two a line at least, small charts and donuts three or four;
  3. size the panels again so the rows share the height of the screen (v86): a panel with little in it gives height and width to
     one with more, a long table scrolls inside its own frame. A panel goes down only as far as it still reads: every figure and
     name shown at 12 px at least, none over another, a donut no smaller than its ring (15rem);
  4. split the page last, only when 1-3 together do not fit it: the rest goes to another page of the board, in
     the tabs it already has. The tabs of a board are the person's: an agent shows the page and its measures and waits for their
     word before a page is added, moved or renamed, and never puts tabs, numbered buttons or screens inside a page (v93).
     [rp-one-tab-bar] It is split by the topics of the page: a panel and the cards that speak of it stay together, each part one
     question, never cut where the room runs out (v90).
- **The heights of the panel lines are fixed in code, per screen** (v97, the owner 25/12: worked out once, when the page is drawn or
  fixed; kept as fixed once approved; fixed means for every screen size). When the owner asks for a page to be built or
  fixed, its heights are worked out by the sizing of step 3 on every landscape screen of the list the page fits on (skill
  app-screens), and the builder may adjust them by hand. Once the owner approved them, the share of the screen of every line is
  written for each screen in the app's heights file. A page the owner did not ask to fix is not worked out again. While a page
  with written heights runs, nothing is measured or dealt again: every line stands at its share for the nearest screen. A late
  answer, a filter or a cross-filter click changes no line's height. [rp-heights-fixed]
- **The screens it holds on:** every landscape desktop screen of the list (skill app-screens) at least 1200 px wide with 700 px of
  page area or more. A phone, an upright screen and a smaller window stack the page and scroll.
- **A page scrolls only when the person asked for it**, for that page, and as little as it can: its root carries
  `data-rp-scroll="<why>"`, and the reason is written in the repo's plan. An agent never sets it on its own judgment. In the view
  that lists every page one after the other (a choice of the person), each page still fits one screen.
- Fitting is never done by shrinking the page [rp-no-page-scale], by cutting words [rp-no-cut], or by a scroll box that holds
  several visuals. [rp-one-screen]
- **A page leaves no empty screen** (v95): on a screen it holds on, the lowest visual of the page reaches the foot of the page
  area, within 40 px. The panels grow to fill the height, or another panel of the page's content is added; a band of empty
  screen under the last line is never left. Content standing under the page (a paged list below its charts) counts (v96): the
  lowest visual stands within 40 px of it, and it reaches the foot itself within 40 px. A page the person lets scroll
  (`data-rp-scroll`) is not judged. [rp-page-fill]

## 1. Percentages

- **Every % names what it is compared with** - the period (MoM · WoW · QoQ · YoY · LMTD) or the base (`vs chỉ tiêu` ·
  `của tổng …`) - in its own text, or, for a share, in its visual's title. A bare `55,7%` is wrong. A page on the running month
  compares the month to date with the same days of the month before (LMTD), never half a month with a whole one.
  [rp-pct-period]
- **Every % is declared** a direction or a share: `up` (rising is good) · `down` (rising is bad: voids, costs, refunds) ·
  `share` (a part of a total, no good or bad). Undeclared ⇒ red. [rp-pct-declared]
- **Two colours only, by the declared direction:** good green, bad red (a `down` figure is red when it rises); a target
  ratio takes 1 as its threshold; a share takes neither colour. No third "nearly" band, no fixed grey %. A % in brackets with no sign of its own ("(5,8)%", the person's negatives in brackets) is negative (v23, 16/11). So is any figure in brackets, with or without a minus inside: `(132) lỗi`, `(-43,2) pp` (v24, 18/11). [rp-pct-color]
- **A card whose figure is itself a ratio** (% target, % margin) shows its change in percentage points: `+2,5 pp MoM`,
  never a second %. [rp-pct-pp]

## 2. Cards

- **A card row holds only cards** - no chart, no table in it - every card with its % line. **At least four on the overview**, the
  first page of a board (a board of one page is its overview); any other page
  has as many as its topic needs, or none (v90): a chart or a table may say it instead. A later part of a tab with parts is such
  a page too; the first part is judged as its tab (v105). [rp-cards]
  (v28, 19/11, Dashboard Cons_Gate_102 §18: "mỗi trang có ít nhất 4 card"; since v90 the overview only) An overview short of four tops them up, in this order:
  figures its own charts and tables read, with their filters kept; then figures of the other pages of the same board that
  the board has already loaded. A card that would show only "—" is dropped. Not for an export page (one table, no cards) or a
  board whose owner settled its own cards (the repo declares it). This replaces the rule of v27 that dropped a row of one to
  three new cards.
- **A card says three things on three lines** (v87): its title, its main figure, one line beside it (the change with its base, or
  one other fact) - each on ONE line, never more lines, every card of the app the same. A second comparison, a target, a note go
  to the tooltip. The title is short (two to four words); its icon stands beside the lines and takes none. [rp-card-three]
- **A card is small** (v87): its three lines and the frame's padding, 9rem tall at most; the height it saves goes to the panels
  below. [rp-card-three]
- **The card row stands alone on its line** (v10): no
  chart, donut or table beside it in the same row of the grid - a chart of the same figures goes on the row below. [rp-cards-apart]
- **The card row is the first line of its page** (v76): no chart, donut or table stands above it, wherever the report it rebuilds
  put the visual its cards come from (a report keeping its figure strip under two lines of tables still opens on its cards).
  [rp-cards-first]
- **A card row over a row of as many panels is in line with them** (v15): each card is as wide as the panel under it, edges
  within 2 px, also when a panel takes more room for its table - the cards follow the panels' widths (layout px: a frame that
  zooms scales a rect, not a width it is given). [rp-cards-aligned]
- **A card is as tall as what it holds** (v10): never pulled to the height of a block beside it -
  at most 1.6 times its lines and padding, measured on what the card draws (v11: a Sneat card's `.card-body` stretches
  with the card). [rp-card-fit]
- **Too many cards for one line split top and bottom into even lines** (v11): the cards keep their size and design - never
  squeezed narrower than 140 px to keep one line; the lines are even (8 → 4 + 4, 15 → 8 + 7, 7 → 4 + 3) and no card stands
  alone on a line. [rp-cards-wrap]
- **A figure card wears the frame's plain card fill; its tone lives on its icon** (v65, the person 12/12, replacing the tinted
  fill of v12): the frame paints a figure card as every other card (its glass, or the solid fill); the card carries no
  `data-tone` and the app sets no fill, stripe or tone border on it. The tone colours the icon only
  (`<span class="avatar-initial bg-label-<slot>">`), the figure stands in the text colour, the change line in the colour of what
  it means. Locked by `Rule_Gate_98_FigureCardTone` (its hook blocks a fill on the card). [rp-card-tone]
- **A figure is never rounded to 0 with a unit** (v10: a Group Size of 1,75 read "0 k"): a value below the unit
  shows in a smaller unit or in full; `0 k` · `0 tr` · `0 tỷ` never appear. A true zero (its `data-rp-raw` is 0) stays in the unit the person chose (v24, 18/11). [rp-figure-scale]
- **A figure that fits one line never wraps** (v25, 18/11: "88.76 %" broke in two beside a bar with room to spare): a
  data label, the value of a bar, a card figure and a table number stand on one line; a bar chart gives up bar length so its
  figures fit (the value column as wide as the longest figure, `white-space: nowrap`). Only a name wraps, to two lines at most.
  A name clamped to two lines (`-webkit-line-clamp`, or a box that hides its overflow) counts the lines it shows, not the
  lines the clamp hides (v33, Dashboard 20/11). [rp-figure-one-line]
- **A card title fits its card on one line;** a long one is abbreviated (the qualifying clause dropped, the full meaning in the page's
  glossary), never by shrinking the font of one card - the titles of a row share one size, and so do the figures.
  [rp-card-label]
- Figures on cards take the theme's colour slots in order (card *i* → slot *i*).

- **A card's figure never runs past its edge** (v13): a figure that is words (a store's name) shrinks with the
  card's width and ends in "…" when still too long; a card of one store shows its short name, the full name in its tip, never
  again on the line below. [rp-card-no-overflow]

## 3. Chart colours and labels

- **Every chart marks its series and takes its colours from the theme sequence,** continuing the sequence within a view;
  **no two charts of one view share the main colour.** Comparison series (LY · LM · LMTD · target) are grey shades.
  A chart stacked by a field it keys in its own legend wears that field's colours; a point of two fields
  (`data-cf-dim="group|method"`) counts when the legend keys either (v20). [rp-chart-colour]
- **Data labels have no box behind them; every % label is bold.** Every chart shows its numbers (`app-sneat-glass`
  [chart-labels]). [rp-label]

- **Every data mark tells what it stands for when pointed at** (a bar, a stacked part, a dot, a slice), with its value, as
  Power BI does - through the frame's tooltip (`data-tip`, several lines with `\n`), never the browser's plain
  `title`. [rp-tooltip]

- **A chart with a legend of a field is stacked by that legend** (v13): its columns or
  bars are cut by the legend's values in the report's colours, every part wide enough (6 % of the length) carries its own
  number, the total at the end of the bar or the top of the column. A legend of measures (Revenue · EBITDA side by side) is no
  field: its columns are grouped, the number over each (v16). [rp-stacked-labels] Charts stacked by the same field wear that field's fixed colours on every chart of the page (one colour per
  value, as a grade A/B/C/D) - two of them sharing a colour is right; a chart of one series still takes its own main colour.
- **The numbers of a chart never cover each other** (v13; every chart of every board, v19 - 14/11: figures never lie
  on each other; where they would, a line points at the place from a little further away, as Power BI does): no two data labels of a visual overlap - a line's figure
  over a combo's columns included; a label that would cover another moves away from its point, up first, down when the top has
  no room, with a thin leader (`data-rp-leader`) from the label to its point, as Power BI does; a label takes its series'
  colour. A label the app hides to keep the others apart (visibility hidden, opacity 0) is not drawn and not counted (v20).
  Two labels are compared by the shape drawn - a slanted figure as turned, never its upright box: two slanted figures side by
  side keep apart when their lines do (v34, Dashboard 20/11). [rp-labels-apart]
- **No text stands upright** (v19, 14/11: never turned on its end): a figure or a name too long for its room slants at 45°,
  never 90° - no `writing-mode: vertical-*`, no rotation of a text near a quarter turn; a column too narrow even for a slanted
  figure keeps it in its tip. [rp-no-upright]
- **The names of an axis never cover each other** (v28, 19/11, Dashboard Cons_Gate_102 §16), on every chart. The ladder,
  the first that fits: one line across → slanted 45° → wrapped across, three lines at most → wrapped and slanted → the chart
  grows wider and scrolls sideways (its width capped, app-base). Once it scrolls a long name slants too; still too close,
  only every k-th name is written and the ones left out are in the tip. A name never makes its column wider.
  No name runs past an edge of its panel, a slanted one at the end of the axis included: with no room left it goes flat on
  several lines, then is cut with "…" at the edge, whole in the tip (v107). Names carry `data-rp-tick`: the check reads no
  other text, so a chart without it is not judged. [rp-axis-labels]
- **Columns never touch** (v28, §17): the columns of one group take 70 % of the group's room; a tight chart makes its
  columns thinner, never closer. [rp-bar-gap]
- **The figures over the columns never stack** (v28, §17): a figure that would cover one already shown is hidden and stays
  in the tip (a hidden label is not counted, rp-labels-apart). The test uses the drawn shape of the text - a slanted figure is
  compared as turned - and runs again when the chart turns to slanted names and when the columns have finished growing.
  [rp-bar-values-apart]
- **A tip says one fact a line, "Field: Value"** (v13): `Tháng: T3` · `Xếp loại: C` · `Số NH: 15` · `Tỷ lệ: 36%`,
  every number in full (244.008.536.989), never cut to `tỷ` / `tr` / `k`; % and points keep their form. The check reads a value that is a figure; a name from the data ("Voucher: HN - Giải khát chỉ 9k") is not judged (v20, Dashboard 15/11). [rp-tip-field-value]
- **A tooltip names every entry of its legend** (v22, 16/11): a chart whose legend names two series or more (a combo, grouped
  or stacked columns, several lines) gives every mark of one axis point the same tip - the point, then each legend entry
  "Name: value" in the legend's order, as a Power BI combo tooltip. A legend of the categories on the axis (one mark each) is
  not judged. [rp-tip-all-legend]
- **One size for words and figures** (v43; was v22): Settings > Numbers > Table text size (`--num-scale` on `<html>`, at the three
  levels, frame 1.49.9) sizes the whole table - its numbers (`data-rp-num`) with its words. A chart's labels (`data-rp-label`)
  never take it: a figure on a chart is the size of the words of that chart, so the table setting never makes a chart's figures
  bigger than its words (the requester 27/11). The figure in the middle of a donut is the chart's own KPI and keeps its size, as
  KPI cards do. [rp-num-size]
- **A colour on a number says its level, never decoration** (v13, as Power BI's conditional formatting): one scale of levels for the whole app, good to bad -
  green · yellow · orange · red; a grade A/B/C/D takes the same scale; the stripes of a table never paint over a cell coloured by
  its value; no purple or info colour stands for a level. [rp-value-colour]
- **A % against a target is graded on its real value** (v13): < 40 % red · 40 to < 70 % orange · 70 to < 100 % yellow · 100 % and more
  green - four colours, never two. [rp-target-graded]

## 4. Tables

- **One style for every table:** header row bold on its own fill, rows alternating, the total row bold, horizontal lines
  only; a % column coloured by its own measure (§1); heat maps (intensity colour) are kept. Column headers are reader's words,
  never field names (`chi_tieu`, `StoreName2`). [rp-table-style]
- **A table is not for little information:** one row ⇒ a card with several values; one dimension with six values or fewer
  (and no column field) ⇒ a chart, measures of other units in its tooltip (v11), also when it has several measures. A table
  that is a visual of the report it rebuilds (`data-pbi-visual` on it or a parent) stays a table, however few groups - the
  report is read as it is (v35, 20/11, Dashboard Cons_Gate_102 §1; replaces v11's "also when the report drew it as a
  table"); a one-row table is a card all the same. A detail table (one row per record) is exempt; a table of few groups is
  never declared one. [rp-table-few]
- **Nothing scrolls sideways inside its frame, and no table spills out of its panel** (column widths are measured at first draw, so headers may wrap; a phone scrolls a data grid inside its frame, app-base M5). A table spread over periods shows only the latest ones (the window follows
  the page filter); columns are as wide as their longest figure, all fitting the frame; figures that still do not fit switch
  to millions with one decimal. A long table scrolls down inside its own frame (§0). A table's own sideways box (`table-boxed` of app-sneat-glass) is no
  scroll while the table fits it: only a table wider than its panel, or a box whose content runs past it, breaks this rule (v13).
  [rp-no-side-scroll] A page of one matrix (its only data visual a table - a P&L of twelve months, as the report's own page) scrolls
  it sideways inside its own frame, never spilling out of its panel (v16).
- **The numbers of a table follow the person's number format** (v9): Settings > Numbers of the family frame (unit, decimals, rounding, separator, negatives),
  kept on `<html data-num-format>`. Each number cell says what it is (`data-rp-num` = `money` · `count` · `pct`) and its value
  (`data-rp-raw`), and shows exactly that format (the frame's `fmtNum`); a count with a fraction keeps it, two decimals at most (v89: 0,08 read 0), the person's count decimals being the least shown; a negative in red carries `text-danger`. As the frame 1.33.6 writes it (v24, 18/11): an amount under the chosen unit steps down to the unit it fills (275.000 in `tr` reads `275 N`), the bracket form keeps its minus `(-132)`, a count whole by rule (people) carries `data-rp-whole` and shows no decimals, and money in a unit shows exactly the money decimals picked, never rounded in dong (v111, frame 1.85.8). Charts and
  KPI cards keep their own form. [rp-num-format]
- **A table shows ten rows at least** and scrolls the rest inside its own frame, staying on the page beside the other visuals
  (v7); ten rows as drawn - a row of two lines is taller - never a fixed height. [rp-table-rows-cap] The only table of its page takes the page height, in a frame that really scrolls (v16).
  Ten rows is the floor, not the ceiling: a table that still scrolls takes the screen left below its page, down to the screen's
  bottom - rows never scroll above empty screen (v17, 14/11). A visual below the table keeps it at ten rows. Ten rows taller than the room under the top bar (`--table-room`) ⇒ as many
  rows as that room holds (v44, Dashboard 30/11 at D4: rows of two lines, ten need 662 px, the room is 499). A phone is
  told by its width or a height of 500 px or less (v45, skill app-screens v2). One screen comes first (§0): where ten rows would push the
  page past the screen, the table shows as many as the page has room for (v85); the check reads that screen as rp-one-screen does, the zoom given back when the frame's scale is off (v101).
- **A table never shows fewer than five rows** (v110): a table of five rows or more shows at least five whole rows in its frame,
  a row of two lines counting as one; a table of fewer rows shows them all. The one-screen fitting (§0, v85) stops there: a table
  squeezed under five rows takes the height from the panels beside it or the line splits (§0 steps 3-4), never the rows. [rp-table-rows-floor]
- **How a table fits its panel** (v15, the means of rp-no-side-scroll): tight cell padding for a table wider than its panel at
  the kit's; the row measured once, its tables given the width they need only while every panel of the row still fits it (a
  donut or chart keeps 15rem), else the line splits into the fewest even lines in which every panel holds its table whole (five
  panels: 3 + 2) - never the report's shares kept by cutting words; a header wraps between words, never inside one; a matrix whose
  column field has more than 24 values (80 stores as columns) turns over, those values becoming its rows, its colours with them;
  a table stands alone on its line only by what its columns need (rp-panel-alone), whatever width the report gave it (v87).
- **The columns of a table are shared out in this order** (v87, v92):
  1. every header stands on one line while the columns' own words still fit;
  2. a column whose values are of one length or nearly (a code, a date, a count, an amount) is as wide as its longest value or
     its header, and no wider;
  3. the room left goes to the columns of long text (a content, a dish name), shared by the average length of what they hold;
     one such column takes it all; text still too long wraps;
  4. room left that no text needs, 40 % of the line or more ⇒ the table shares its line with another panel (rp-table-slack);
  5. many columns of short figures under long headers ⇒ the figures set the widths and the headers wrap, to two lines at most:
     one header that would need three widens its own column until it needs two. [rp-head-lines]
- **No word of a table is cut** (v76): no "…", no clipped text, no word broken in two across lines, in a header, a name or a
  total. A table that keeps its line by cutting its words is short of room exactly as one that runs past its panel: the line
  splits into even lines. Only a name clamped to two lines (`-webkit-line-clamp`) is cut. On every screen, a phone too (v77):
  a phone's table scrolls sideways inside its frame instead. The rule is the automatic layout's: a column the person narrowed by
  hand under its longest word (frame 1.85.9: `data-tight` on its table names it) is theirs, its words wrap, and its cells are not
  read (v112). [rp-no-cut]
- **Two roomy tables share a line** (v76): a table alone on a line whose words need 60 % of it or less (its first column
  stretched over empty room) shares the line with another such table of the page whose words fit beside it, each panel as wide
  as its words need; the first column is never the one that takes the room left. [rp-table-slack]
- **A table balances its own columns** (v82): a column wider than its longest line by more than 60 px gives its room to a
  header of another column that breaks over two lines, or a cell that is cut - the wrapped headers first, each to one line,
  the rest shared evenly; a column that is itself cut has no room to give. The frame does it for every `table[data-resize-id]`
  (shell 1.79.2): short columns whole on one line, the longest text takes the room left. The app draws no widths of its own there
  and puts no `max-width` on the text of a cell, which would keep the column from using its room (v84). [rp-col-slack]
- **No blank column** (v15): a matrix shows no column whose figures are all blank, as Power BI shows no member without data (as
  no blank row). [rp-blank-cols]
- **A header is never a field name** (v15): CamelCase (`StoreName2`, `ShortName`) or a copy number (`Vị Trí1`) reads the
  page's name of the field. [rp-header-words]
- **A sentence is never a table cell** (v15): a text measure with no field (a conclusion, a commentary) is wrapped text in its
  panel. [rp-sentences] A cell of several short lines, one name a line (a product made of two or three base products), marks
  its list `data-rp-lines` and each line is judged on its own (v68). A text measure that writes a number (a count, a % under a switch) is that number in the person's format.
- **A figure sorts by its value** (v16): a figure written with a unit (`2,8 tỷ`, `15 tr`, `3k`) is no number to a sort that reads
  the text; the cell carries its value (`data-sort-value`, plain digits, no separator). A total row stands outside the body
  that is sorted (`tfoot`): it stays last whatever the order. [rp-sort-value] A click on a header sorts the column and moves no
  panel's width: what widens a panel for its table is only what the table runs past its box, never the table's own width
  stretched to the panel (that grows on every resize, a ratchet). [SORT_PROBE]

## 5. Layout

- **Visuals of the same kind and fields** (differing only by a filter) **sit in one row,** the same height, the width split
  evenly. [rp-same-row] Each one the whole row (a time series per P&L line) stands one under the other (v16).
- **A line too tight splits into even lines of the same content** (v25, 18/11: five line charts at 340 px cut their
  titles and put the legend beside the title on two panels, under it on three): when one line would squeeze a panel under about
  400 px, or its title or legend no longer fits its head line, the visuals take even lines - 5 = 3 + 2, 6 = 3 + 3 - none alone on
  a line, each line split evenly over the same width. [rp-same-row] On one line every panel keeps its whole title, its legend at
  one height and its plot on one top and one bottom (2 px). [rp-row-squeeze]
- **An even split is absolutely even** - two blocks meant to be equal never differ by a few pixels (325 + 330). [rp-even-split]
- **A chart is as wide as its number of groups** (about 60 px a group); short charts stand side by side; a chart with little
  in it (one series, a few points, a donut of a few slices) is small - at most half the view - and a donut sits in one row,
  never stretched into a column. A long chart (28 groups or more) takes the full width and never scrolls by itself.
- **No panel takes a line to itself** (v87): two panels a line at least, three or four when they hold little, each as large as its
  content needs and no larger. Alone on a line stand only: the only panel of its page; a chart of 28 groups or more; a table or
  matrix of many columns whose words need 60 % of the line or more - a long text counts 320 px there, since it wraps: a table of
  few columns is not wide because one of them holds a sentence. [rp-panel-alone]
- **A donut shares its line** (v78): two or three donuts a line, or a donut beside the other visuals - never alone on a line,
  never wider than half the page; a legend too long for its head goes under the title and wraps, it never sends the donut to a
  row of its own, and the donut is never squeezed under its ring (15rem). A treemap of a few parts is drawn as a donut.
  [rp-donut-row] Its legend goes where the panel has room to spare, never in a fixed place (v79). With the
  legend beside the ring, the room left over across is the panel's width less the ring, the gap and the legend, and the room
  left over down is the panel's height less the taller of the two. The width is measured on the box that carries `.donut-fit`
  when the panel has one, the box the frame lays out, not on the panel around it (v99). The legend goes under the ring when it fits there and the
  room left down is the larger (a panel stretched by a taller neighbour); otherwise it stands beside the ring, on its right (a
  wide panel). The legend is as wide as its words (60 % of the panel at most in one column), never the names at one edge and
  the figures at the other with the ring alone in the middle. A legend taller than its ring stands in 2 or 3 columns beside it,
  the fewest that bring it down to the ring's height, when the panel has the room across (v84). The frame's `.donut-fit` (shell
  1.78.0) decides both: the box that holds the ring and the legend carries that class and no flex or column rule of the app. A part whose figure already
  is its share is not written twice. [rp-donut-legend]
- **A chart of few points is small** (v78; a chart by month when one month is chosen): a line or area of two points or fewer is
  drawn as columns; a chart of three points or fewer is never a row of its own, whatever its legend - it joins the line above (a
  fourth panel there, the line split evenly), its title on two lines and its legend wrapped, never cut. [rp-few-points]
- **No column chart leaves more than 30 % of its width empty** once full of data (its columns span 70 % of the plot; a ranked bar list is exempt); a view leaves no hole. Short of content ⇒ propose
  more blocks to the owner, never inflate a chart. [rp-fill]
- **Top / Bottom N shows exactly N** (ties broken), as vertical columns, while it is not enlarged. [rp-topn]
- **A Top / Bottom N stands on the overview only** (v108): the board's overview page, where the list is one panel among many,
  may show its first N; every other page or part shows the whole list in its own frame (rp-table-rows-cap) - no Top N title, no
  see-all or top-only toggle. A part named after the list (Products, Staff) is no overview, whatever page it hangs under. The
  overview is the page root marked `data-rp-overview`, or the page whose current crumb or chosen tab reads `Tổng quan` / `Overview`
  alone. On the overview the Top N carries its enlarge button (rp-focus) and, enlarged, shows the whole list - every item the data
  holds (`data-rp-rows`), never the first N again (v109). [rp-topn-overview-only]
- **A chart with a figure below zero stands on an axis in its middle** (v95, replacing v94's rule that drew a loss as a positive
  figure): a negative bar or column grows from the axis to one side, a positive one to the other, on one scale; the axis line is
  drawn (`data-rp-zero`) and the sign stays in the label. A bar is never cut to nothing because its figure is negative. A % may be
  negative. [rp-negative-axis]
- **The columns of the charts of one row stand on one line** (the same axis-label room). [rp-baseline]

- **A page keeps its size** (v15): never scaled down to fit the screen (no transform scale on the page or a block of it); a
  page taller than the screen is split into pages (§0). One page a tab or every page one after the other are views; neither shrinks. [rp-no-page-scale]

- **A board leaves no hole** (v13): short charts stack in one column beside a tall one, a long list (Top 10) stands
  half a row and two blocks tall; every column of a row reaches the row's foot. (v47) It holds on every page: a row is any
  set of visuals standing side by side, whatever markup lays them out (a page laid out from a report too), and a table the
  row stretches fills its panel with its rows, or scrolls in a box that does (v48; a chart grows its plot, rp-plot-fills; the
  panel's own padding is not empty room; v49 a column is every panel stacked in it). [rp-no-hole]
- **A chart fills its panel to the bottom** (v16): a panel stretched by a taller neighbour of its row (a table) grows its plot -
  the columns stand on the panel's foot, a line spreads over the height; the plot's own height is where it starts, not a
  floor: a page short of height makes it lower, as far as it still reads (§0 step 3).
  [rp-plot-fills]
- **A ranking bar gives its names room** (v13): the name column is 30 to 40 % of the bar's width, two lines at
  most (the full name in the tip), never a long bar beside a name on six lines. [rp-rank-name]
- **Every panel can be enlarged alone** (v13, as Power BI's focus mode; v94: the table panels too): a button
  (`.rp-focus-btn`) on each chart, donut and table panel, a list's table card on a board included. Apart: figure cards, and
  the one list of a table page (it already fills the page). The button is read from what a panel holds, on every page
  (skill app-sneat-glass §5c [panel-enlarge]). It stands as tall as a legend chip and on its line; pressed, the visual takes the place of the board's other visuals -
  the board's width, from under the page bar to the foot of the window - solid, on the focus layer (`--z-focus`, skill app-sneat-glass §2c): above
  the page and the AI chat, under every floating layer - menus, popovers, tips and dialogs stay over it (v40) - and never over the menu or the top bar (v38, the requester 25/11: a first try that covered the whole window was wrong);
  pressed again or Escape, the page comes back as it was. [rp-focus] [rp-focus-cover: FOCUS_PROBE presses each enlarge
  button, measures where the visual stands, what stands over it and its fill, then presses Escape; it enlarges one more on a
  scrolled page and scrolls back to the top] The place is measured again whenever the bars above change height: a visual
  enlarged on a scrolled page, its top bar folded, never slides over the filters or another panel when the bar comes back.
  **Enlarged is never blank** (v28, 19/11, Dashboard
  Cons_Gate_102 §19): every chart, table, card and text panel keeps its whole content in focus. [rp-focus-whole]
  **Enlarged shows the figures** (v80): enlarging is for reading the figures, so an enlarged chart writes them - at least one, and
  four in five of those it writes; none gives way for the larger type. A chart that leaves its figures to the tips on the page
  writes them in focus; a column grows to its slot there and a figure takes the size its mark holds, every digit kept (never
  rounded to fit). [rp-focus-figures: FOCUS_PROBE]
  **Closed from focus, every visual comes back at its size and place** (v54): a visual that is no longer enlarged but stands at
  another size or place than before is its own fault, named with both boxes - the probe never presses its button again (pressing it
  enlarged it once more and left the page enlarged for the next check). [rp-focus-whole: FOCUS_PROBE]
- **A department's list of reports is rows the width of the page** (v13): each
  report card of a catalog page is a row as wide as its page, its pages spread across that width - never a card in a narrow
  column. [rp-catalog-rows]

## 6. Tabs, names, titles

- **A tab is added only for load** - the content does not fit a view without breaking §4–§5; the content is then
  split by topic (§0). Every tab is full; two sparse tabs merge under one short word. A tab label is at most 10 characters and shows in full.
  [rp-tab-label]
- **Page and tab names** carry no department code and no word Report / Dashboard / `Báo cáo`; a board with one page names it
  `Tổng quan` (Overview). [rp-page-name]
- **The overview comes first** (v74): a board with a page `Tổng quan` (Overview) shows it as its first tab in every list of its
  pages (the tab strip, its "more" menu, the catalog card) and opens on it; the other pages follow in the reading order.
  [rp-tab-overview-first]
- **One page for one content, whatever its period** (v75): two pages of a board with the same visuals and the same measures,
  apart only by their period (year · quarter · month · week · day · hour), are ONE page; the period is chosen by one switch on
  the page bar, and the figures, the axes and the comparison with the period before follow the period chosen. A visual that
  exists for one period only (an average by weekday, MTD, by hour) shows when that period is chosen. A page with content of its
  own is not merged. Boards with pages that only share a core are merged after the pages that are the same throughout.
  [rp-period-pages]
- **One content, one home** (v108; app-base F6 with its gate): two pages or parts of one board never show the same table -
  the same title, the same column heads and the same first rows. The table stays on the page that owns its topic (the reps of a
  channel on that channel's page) and the other page drops it; an overview never repeats a channel page's table. A table
  repeated on purpose is marked `data-rp-repeat="<why>"` on it or a box around it. [rp-one-home]
- **Every visual has a title,** aligned left, one size on the page; legends at the top left (a donut's beside it).
  [rp-title]
- **The title and the legend share the head by length** (v28, 19/11, Dashboard Cons_Gate_102 §7), never a fixed half: the
  title takes its own width on one line and the legend the rest. Only when both cannot stand on one line does the legend take a
  line of its own, and then the title may run to two lines at most. The legend is never cut or covered; a wider panel measures
  again from the start, and a panel 0 px wide is not measured. [rp-title-legend]
- **An abbreviation is in capitals or written out** (v28, §9): NQ, EBITDA - never half way ("Nq", "Ebitda"). The app keeps
  one list of its codes, and every label, title and tip reads from it. [rp-abbr-caps]

## 7. Glossary

- **Each report page has its own glossary** (behind a button, never pinned on the page) that names every word the reader
  sees: titles, column and axis names, card titles. An abbreviation is written with its original once (`TC (Transaction
  Count): số hoá đơn`), looked up in the company's terms, then the old system's dictionary, then the DW docs, then the
  measure itself - never invented. One definition per line. Explanations of a figure live there, not in a frame on the page.
  A line starts with its term, written as the reader sees it on the page and with a capital first - never a key of the code
  (`source`, `plan`). Every panel title, card title and column header of the page is named in a line; a header that is a
  value of the data (a month, a store) carries `data-rp-value`, and a name with a figure in it (a date, "Top 5") needs no line.
  [rp-glossary]
- **A report page has one view: no list / grid switch** on its bar - a report is read one way, and a switch
  only takes room. The page declares it (`views={false}` on the family's frame), and the frame then draws no switch.
  [rp-no-view-switch]

## 8. Rebuilding a report

🔴 The whole section is in [`references/rebuild.md`](references/rebuild.md). Read it to the last line before rebuilding a report as an app page.

## 9. The markup contract

| Attribute | On | Meaning |
|---|---|---|
| `data-rp-page` (`data-rp-dept`) | the page root | a report page (its department code, for [rp-page-name]); required on every page with data points, the scope of [rp-marked] (icons under 40 px are not visuals) |
| `data-rp-visual` = `chart` · `donut` · `table` · `cards` | each visual | what the block is; every `.card` holding svg / a table / data points carries it [rp-marked] |
| `data-rp-title` | the visual's title | [rp-title] [rp-glossary] |
| `data-rp-glossary` | the page's glossary, behind its button | [rp-glossary] |
| `data-rp-fields` | a visual | its field set: same kind + same fields ⇒ one row [rp-same-row] |
| `data-rp-axis="column"` · `data-rp-body` | a column chart · its plot | [rp-baseline] [rp-fill] |
| `data-rp-axis="line"` · `data-rp-points` | a line or area chart (v78) · the number of points on a chart's axis | [rp-few-points] |
| `data-rp-mark` (`data-rp-compare`, `data-rp-value`) | each bar / slice / point | a series mark (a comparison series; its value) |
| `data-rp-zero` | the axis line of a chart with a figure below zero (v95) | [rp-negative-axis] |
| `data-rp-fixed` | each panel line of a page whose heights are fixed in code: the height in px it was given (v97) | [rp-heights-fixed] |
| `data-rp-item` · `data-rp-topn` · `data-rp-rows` | items · a Top N visual · the count that exists | [rp-topn] |
| `data-rp-label` | a data label | [rp-label] [rp-bar-values-apart] |
| `data-rp-tick` | each name of an axis (v29) | drawn shapes apart, inside the panel [rp-axis-labels] |
| `data-rp-pct` = `up` · `down` · `share` | each % (card line, label, cell) | [rp-pct-*] |
| `data-rp-target` = the % (as 85) | a % against a target | its band colour [rp-target-graded] |
| `data-rp-cf` = `good` · `ok` · `warn` · `bad` | a value coloured by its level | one colour per level [rp-value-colour] |
| `.rp-focus-btn` · `.bar-name` | a chart's enlarge button · a ranking bar's name | [rp-focus] [rp-rank-name] |
| `aria-pressed="true"` on `.rp-focus-btn` · `data-rp-focused` | the visual in focus (v29) | never blank [rp-focus-whole], its figures shown [rp-focus-figures] |
| `data-rp-cards-own` | the page root (v29) | the owner settled the cards: no top-up to four [rp-cards] |
| `data-rp-overview` | the page root (v108) | the board's overview: the one page a Top / Bottom N may stand on [rp-topn-overview-only] |
| `data-rp-repeat` = why | a table or a box around it (v108) | a table shown on two pages of a board on purpose [rp-one-home] |
| `bg-label-<slot>` on `.avatar-initial` | the icon of each figure card | its tone - the card itself wears the frame's fill [rp-card-tone] |
| `data-rp-dims` · `data-rp-rows` · `data-rp-detail` · `data-rp-total` | a table · its total row | [rp-table-few] [rp-table-style] |
| `data-pbi-visual` (on the visual or a parent) | the visual is one of the report it rebuilds: a table of few groups stays a table (v35) | [rp-table-few] |
| `data-rp-glossary` (`data-rp-common`) · `data-rp-term` · `data-rp-value` | the glossary · each line · a column header that is a value of the data | [rp-glossary] |
| `data-rp-num` = `money` · `count` · `pct` · `data-rp-raw` | a number cell of a table · its raw value | [rp-num-format] |
| `data-rp-id` | a cell or column of codes (an employee's 03163) | not a number [rp-num-format] |
| `data-rp-unit` = `bn` · `m` · `k` | a money cell of a column held in one unit (v33): under the person's `auto` it stands in that unit, never stepping down (-770000 in `m` = -0,8 tr); a unit the person chose wins | [rp-num-format] [num-format-works] |
| `data-rp-name` | a cell holding the name of one thing from the data (a material "Thớt nhựa (…), 25cm, cái") | one fact: its commas are no list [one-fact] (v20) |
| `data-rp-lines` | a cell listing short lines, one child element a line | each line at most 80 characters, not the whole cell [rp-sentences] (v68); each line a number cell of its own, with its `data-rp-num` and `data-rp-raw` [rp-num-format] (v69) |
| `data-rp-log` | a cell showing one stored record word for word (a log line "upn · tid …" as its source wrote it) | one fact: never parted, its " · " is no list [one-fact] (v46, Audit 30/11) |

Cards use the four typography roles of `app-sneat-glass` (`kpi-title` · `kpi-main` · `kpi-percentage` · `kpi-secondary`).

## 10. Check

🔴 The whole section is in [`references/check.md`](references/check.md). Read it to the last line before wiring or changing the browser test of the report pages, or calling a board done.

## Implements
- `Rule_Gate_98_FigureCardTone` — a figure card wears the tinted fill of its tone
- `Rule_Keys_62_DesignChangeApproval` — a report layout is approved before it is built or changed
