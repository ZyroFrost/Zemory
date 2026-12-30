---
id: Skill_App_CrossFilter
name: app-cross-filter
version: 24
type: process
checked: [Skill_App_Base, Skill_App_SneatGlass, Skill_PBI_Base]
installs: [scripts/crossfilter_check.mjs, scripts/crossfilter_table_check.mjs]
description: Cross-filtering between the visuals of one report page, as Power BI does it - a click on a data point (a bar, a column, a donut part, a table row) filters every other visual, table and KPI of the page; Ctrl adds points; the clicked visual only dims; chips show what is picked; Escape clears; a period chosen on the bar or picked on a chart filters and greys nothing. Use when building or fixing a report page of an app (charts, KPI tiles, tables over the same facts), when a chart is asked to "filter the others", or when a filter greys what it should filter away. Vietnamese triggers - "lọc chéo", "bấm chart lọc", "chart lọc lẫn nhau", "liên kết chart", "filter như PBI", "cross filter", "bấm vào cột lọc", "filter kỳ", "lọc kỳ bị mờ", "làm mờ".
from: _Store/03_SKILLS/Skill_App_CrossFilter @v24 #d58e2fcdff64
---

# app-cross-filter — the visuals of a report page filter each other

> A FUNCTION skill shared by every app with report pages, whatever its kind (`app-sneat-glass`, `app-glass` ...). It says how a
> click on a chart moves the rest of the page, and the markup contract the machine check reads. Each rule has its check in
> `scripts/crossfilter_check.mjs` (named in brackets), which the repo's browser test runs on every report page.

## 1. One selection per page

- A report page keeps ONE selection: for each field (a "dimension": store, hour, dish, manager ...) the values picked on it. Every
  visual of the page reads it; a new page or a new period starts empty.
- **A click on a data point picks only that point**, replacing the whole selection; a click on the only picked point clears it.
- **Ctrl / Cmd / Shift + click adds or removes** the point and keeps what other visuals picked.
- **Enter or Space** on a focused point does the same as a click; every point is reachable by Tab. [cf-points]
- **Escape** (when no dialog or popover is open) and the page filter's **Clear** remove the whole selection. [cf-interaction]
- **Every part of a visual is a point** (v3), as in Power BI: a stacked part, a line dot, a bar, a column, a slice,
  a key entry, a table row. A visual of measures side by side (`data-rp-free`) has no field and is left out. [cf-every-mark]
- **Every legend entry is a real filter of the page bar** (v4): a legend of the values of a field (a series: a year, a channel, a grade) is a
  set of points on that field (`data-cf-dim`), and that field has its filter on the page bar - one filter: a click on an entry
  sets the filter to that value, the filter button counts it, setting the filter lights the entry and dims the others, Clear
  and a second click take it off. A legend of MEASURES (this year / last year, revenue / target) is the page's "Measure" filter
  (`data-cf-dim="measure"`, the filter `measure`): a click keeps that measure lit on every chart of the page and dims the other
  series, it filters no row; Clear takes it off. (v5) every entry is clickable, a line of the whole series too (it picks on the Measure filter): a click lights that line or
  series and dims the rest. [cf-legend-filter] [cf-legend-click]
- **A legend stands on one line** (v5): its chips share one row and never wrap, nor does the text inside one chip; a legend too long for
  the head of its panel makes the chart take the whole row. The vertical key of a donut is no chip legend. [cf-legend-one-line]
- **The page bar and the picks are one, both ways** (v5): every field a visual of the page can pick (an axis, a column, a legend) has its slicer on
  the bar, and setting that slicer lights the matching points and dims the others, as a click on the chart sets the slicer.
  [filter-one] [cf-filter-to-chart]
- **The filters are the person's settings** (v5): what a person sets on a page (slicers, picks, the period token)
  is saved in their settings of the system (`Config_UserSetting`, `<app>.filters` by page path, the period as its relative token),
  read when the app opens and written after each change - the page opens as they left it, on any machine. The app's own browser
  test proves it (set, reload, still set).

## 2. What follows a selection

- **Every other chart** keeps only the rows that match every picked field it carries. A field a fact does not carry filters
  nothing in that visual (as a missing relationship in a model): it is never forced to empty.
- **A table or matrix dims, it never cuts** (v16, every app): a click on another visual keeps every row of a table, in its
  order, and the table keeps its height; the rows the pick leaves out carry `cf-dim` and keep the figures they had, the rows it
  keeps show their figures under the pick. A table cut to the matching rows jumps and moves every panel under it. The page bar,
  a pick restored from the settings and a clear still filter rows away: those are filters, not a click. [cf-table-keep]
- **The clicked visual is not filtered by its own field**: it keeps all its points, the picked ones lit, the others dimmed.
  [cf-interaction]
- **KPI tiles and tables follow** the selection. A KPI the client cannot recompute (its rows are not sent) shows the server's
  value for the picked member when exactly one is picked (a per-member measure), else the page total - never a wrong sum of rates.
- **The picked values show on the page's ONE filter** (v3): the filter of that field on the page bar holds them and the filter button counts them; setting that filter
  filters the visuals the same way. No second row of chips. [filter-one] [cf-interaction]
- **A filter of the bar filters, it never dims** (v13, every app): a point is dimmed only while a point of a visual is picked. A
  period chosen on the bar filters every visual as a date slicer does - the rows of other periods are gone, not greyed - and only
  a visual that set the period itself keeps the whole window. [cf-dim-picked]
- **A period filters and greys nothing, wherever it is chosen** (v24, every app; a Power BI date slicer, a Looker Studio date
  range control, where brushing a time series acts as that control): a period chosen on the bar, or picked as a time point on a
  chart, narrows every visual to its dates, and no row, cell or point greys because of it. Only the chart a time point was
  picked on keeps its whole window, the point picked lit and the others in their colour. A period is no click: a table is cut to
  it, never kept with the rows of other periods greyed, and it keeps its height while a time point picked on a chart stands, so
  no panel under it moves. [cf-period-no-dim] [cf-dim-picked]
- **Greying belongs to a highlight** (v24): the visual clicked greys its points not picked, and a search may light what it finds
  and grey the rest (a highlighter); a slicer of the bar and the period never grey. [cf-dim-picked]

## 3. The markup contract

- A data point carries `data-cf-dim` (the field) · `data-cf-value` (the value) · `aria-pressed` (picked) · `role="button"` ·
  `tabindex="0"` · a readable name (`title` or `aria-label`). A dimmed point carries the class `cf-dim`, a picked one `cf-picked`.
  [cf-points]
- The page's period is the field `period` (v24); a page whose period is a field of its own (the months of a report) names it on
  its root: `data-cf-period="month"`, several fields apart by a space. [cf-period-no-dim]
- Each field a visual filters on is a filter of the page bar: `data-filter-id` = the field (a point on two fields says
  `data-cf-dim="month|grade"` and `data-cf-value="T3|A"`); the filter button `#filter-toggle` counts them in `.filter-count`.
  [filter-one]
- A field another filter of the bar covers (v15) - a grouping folded into a tree filter, as the channel group under the channel
  tree - has no filter of its own: the page declares it with `<span hidden data-filter-for="channel" data-filter-covers="group">`,
  and a pick on it becomes the picks of what it covers (the channels of the group). [filter-one], [cf-legend-filter] and [cf-interaction] (v21)
  count a declared field as filtered while the filter that covers it is on the bar; `COVER_SELF_TEST` proves the click check both ways. A hidden second filter with the same id is never
  the way: [filter-dup] reds it.
- A report page has data points in at least two visuals; one visual alone has nothing to filter. [cf-visuals] A page of one matrix (its only data visual a
  table) has nothing to cross-filter: the rule and both click checks stand aside there; a lone chart still fails (v10).

## 4. Building it

- The selection logic is pure and unit-tested: `pick(selection, field, value, additive)` · `filterRows(rows, selection, fields,
  except)` · `isPicked`. The visuals and the KPIs read the filtered rows; no visual keeps a selection of its own. Whether a point
  greys is one pure function that leaves the page's period fields out (v24); a period chosen on the bar adds no pick at all.
- The KPI formulas stay in ONE home (the server's measures); a client recomputation repeats the same formula, says so in its
  comment, and is changed in the same change.
- Colours of the picked / dimmed states are tokens of the kind (`--g-accent`), and motion stops only by the person's Effects switch (`html.fx-off`), never by the system's reduced motion (skill app-glass).

## 5. Check

- The repo's browser test imports `scripts/crossfilter_check.mjs`, evaluates every `RULES` entry on every report page, then runs
  `INTERACTION` (awaited) once per page: it clicks a point and expects the point lit, its siblings dimmed, the chips shown and
  at least one OTHER visual or KPI changed, the field's page filter present and counted; a second click clears; Escape clears.
  Then `EVERY_CLICK` (awaited): in each visual a click on a point changes another visual or figure card (its text or the shape of its marks, v12; every `[data-rp-visual]` · `.card` · `.kpi-card` that does not hold the point is read, after the figures stop counting, v19; each read waits for the page to stand still - two reads 300 ms apart the same, 5 s at most - since a page may draw again a frame after the click, v20) and a second click brings the page
  back - a point that filters nothing is no point; a point of the Measure filter (`data-cf-dim="measure"`) dims and filters no
  row, so it is left out (v11); each click waits for the page to show its change, 3 s at most (v11). Then `LEGEND_CLICK` (awaited): a click on the first legend entry sets its
  field's filter on the page bar to that entry and the filter button counts one more; a second click takes it off. It runs `SELF_TEST` first: the good page must
  pass and the faulty page must fail every rule, so the check is proven red.
- (v16) `TABLE_KEEP` of `scripts/crossfilter_table_check.mjs` (awaited) clicks a point of a visual that is no table and expects
  every table of the page to keep its row count and its height (2 px), and a table whose rows were replaced by others (a row
  known by its first cell) to dim the rows left out (`cf-dim`) instead. (v17, Dashboard 10/12) A pick that re-reads a whole
  period keeps every row with new figures and dims none (OPS_01 Mix), and two tables of one name are told apart by their rank
  (OPS_01 Hourly): neither is red. `TABLE_SELF_TEST` proves it: the good page dims, the faulty page cuts and goes red, the
  `alike` page (two tables named alike, a time point re-reading the period) stays green. [cf-table-keep]
- (v24) `cf-period-no-dim` reds a point of the page's period that carries `cf-dim`, and `cf-dim-picked` counts no lit point of the
  period as a pick (the period on the bar once lit the point that named it and hid every greyed day row from the rule); the
  faulty self-test page carries a greyed point of the period.
- (v9) The checks click a point by a dispatched click event, not `.click()`: a point may be an svg mark (a donut's slice).
- The repo's unit tests cover `pick` and `filterRows`, each new case proven red by breaking the function it guards.

## Implements
- `Rule_Keys_62_DesignChangeApproval` — the behaviour of a kind of visual is approved before it is ported
