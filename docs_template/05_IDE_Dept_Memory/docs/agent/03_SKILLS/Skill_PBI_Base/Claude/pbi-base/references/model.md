# The Power BI model — structure of measures and tables

> Part of `Skill_PBI_Base`. Applies to every kind of report that reads the DW (`Classic` · `White` · `Red`); `Legacy` is read only. The original template of the cluster:
> key `template_report` in the values of the cluster. Machine check: `pbi_gate.py` — gates `measure-folder` · `measure-dup` · `dw-only-tables` ·
> `field-ref` (skill `pbi-pbip`).

## 1. One table holds every measure — `#Measure`

- Measures are never scattered over data tables. `#Measure` carries no data: only one column `.Dummy` so that the table exists; the prefix `#` pushes it
  to the top of the table list.
- A table copied from the template under another name (e.g. the typo `#Mesure`) ⇒ rename it `#Measure` in the same pass — this is a name of ours, not
  a name from outside.
- Renaming a table changes all four places: `tables/<name>.tmdl` (the lines `table` and `partition`) · `model.tmdl` (`ref table`) ·
  `cultures/*.tmdl` (every key `ConceptualEntity` — the place most often missed) · `<Name>.Report/definition` (every `Entity` · `queryRef` ·
  `metadata`). TMDL writes a name with or without quotes (`table '#Measure'` = `table #Measure`) ⇒ find-and-replace must match both forms, and
  the count is taken again after the change.

## 2. Display folders carry a letter, and the letter follows the page order

```
#Measure
├── .Dummy
├── A. Calculation        shared measures — called by many pages
├── B. <name of page 1>   measures of page 1 alone
├── C. <name of page 2>
└── <letter N+1>. <name of page N>
```

- `A` is shared; from `B` on each belongs to one page, in the order the pages are shown now, and the folder name equals the page name. Letters and
  not numbers: Power BI sorts folder names as text, numbers break the order from the 10th page on.
- The folder of every page must exist, also for a page with no measure of its own yet. Power BI does not show an empty folder ⇒ put in one hidden measure as a placeholder:
  ```
  /// Keeps the folder of page N.
  measure '~Placeholder <PageKey>' = BLANK()
      isHidden
      displayFolder: <Letter>. <Page name>
  ```
- Never close up the letters: a letter is the address of its page. A page deleted ⇒ its measures go to `A. Calculation`. Page order changed ⇒ set
  the letters again in the same pass.
- Done by: `mix_builder.py --measure-folders` of the repo; checked by: the gate `measure-folder`.

## 3. Names of measures

| Prefix | Returns | Example |
|---|---|---|
| `#` | a number to calculate with | `#Total Revenue` · `#AVG Revenue` · `#Units Sold` |
| `%` | a percentage to show | `%MoM Revenue Change` · `%MoM Revenue with symbol` |
| `~` | something that controls the display, not read as a number | `~Red` · `~Sparkline Revenue Area` · `~NoDataCheck` · `~URL_Logo` |

- The line between `%` and `~`: could that value be shown to a reader as it is? No (a colour code, SVG, URL, an empty flag) ⇒ `~`. The prefix tells the
  type returned, not the business meaning; in a mixed case the whole family of names stays side by side and it is written down as a deliberate exception.
- The prefix is attached to the name, no space after it (`% Var LYTD` is wrong: a space sorts before every letter and pulls it out of its family).
- Pattern: `<prefix><Metric> [<variant>]` · `<prefix>MoM <Metric> <variant>`. Words are separated by spaces, each business word starts with a
  capital; abbreviations stay in CAPITALS (`AVG` · `MoM` · `URL` and the business abbreviations in the key `acronyms` of the cluster values). The variant
  stands after the metric and reuses an existing phrase (`Change` · `with symbol` · `Arrow Color` · `with full row` · `of <X>`).
- Only the `~` group may carry a technical suffix with `_` (`~NoDataCheck_Online`); a colour is one word (`~Red`).
- Measure names are in English. The words a reader sees are set by `displayName` in the projection of the visual; the measure name stays English.
- Never: a meaningless trailing number (`… 1`) · `_` between business words · a spelling mistake · a Vietnamese name. A trailing number often means something — read the
  formula before renaming (`#AVG TC1` is computed per store ⇒ `#AVG TC per Store`).
- Checked by machine: the name matches `^[#%~]\S`; after the prefix only letters, digits and spaces; `_` is valid only in the `~` group; ASCII only.

## 4. Tables a report may add by itself — and only these

| Prefix | What it is |
|---|---|
| `#Measure` | the measure table (section 1) |
| `Parameter_<Purpose>` | a loose table feeding a slicer or an axis: no relationship with `Dim_*`/`Fact_*`, a measure reads the choice with `SELECTEDVALUE` (a *disconnected table* — what-if and field parameters included) |
| `@<Name>` | a lookup table of the model's metadata, generated from `INFO.*` — added only when really used |

- `Parameter_*` holds no measures and does not live in `#Measure`. It is not named after the visual it is attached to (`Slicer_*`): the same table can
  feed a slicer, a matrix axis or a filter. Removing them is a change of design, not a clean-up.
- A table built with `DATATABLE`: the real column name is inside the `DATATABLE` string. Renaming a column changes all three: the `DATATABLE` string · the
  `column` line · `sourceColumn`. One place missed and the engine keeps the old name, and a measure pointing at that column fails where the static gate sees nothing.

## 5. The model keeps the exact Kimball structure of the DW

Only two things break the structure:
1. **Making a table of one's own.** Every `Dim_*` · `Fact_*` · `Bridge_*` · `Agg_*` in the model is the very table `dbo.<same name>` of the DW. Wrong: a DAX calculated
   table with those prefixes · a table the DW does not have · a table named outside the allowed groups · a period inside a table name (a period is a COLUMN).
2. **Joining the wrong relationship.** Every relationship between two DW tables equals one foreign key of the DW (the numeric key `…Key`). Joining by a natural code, or fact
   to fact, is a path the source of truth does not have.

- Not faults: filtering columns · filtering rows · a SELECT that fetches data (JOIN/GROUP BY included) for use in `#Measure`/`Parameter_*` · changing the
  display type. A measure is the place where a derived figure is computed.
- A table or column missing in the DW ⇒ write to the steward's session with the need; the steward decides the place and adds it by Kimball.
- Checked by: the gate `dw-only-tables` (part 1 in the static layer, part 2 in the DW layer, which reads `sys.foreign_key_columns`), every kind except `Legacy`. A fault ⇒ the gate is
  red, no hand-over, no commit; opening Desktop is not blocked.

## 6. `Classic`: two layers of names

Applies only to a folder `…_Classic` — the old design rebuilt on the DW. `Red`/`White` follow the standard; `Legacy` is not touched.

- By the new standard: names of tables · columns · measures · measure folders — what only the model builder sees.
- By the old report: row/column labels on visuals · titles · slicer labels — what a reader of the report sees.
- A conflict ⇒ the words the reader sees win: changing a label to be "by the standard" makes the rebuild differ from the old one exactly where users look.

## 7. Renaming inside the model — the gate is the engine, not the file

After every rename of a table/column/measure: open Desktop and ask the engine — `$SYSTEM.TMSCHEMA_MEASURES` must show `State = 1` for all, and run
EACH measure with `EVALUATE ROW("v", [<measure>])`. Reading files proves nothing. A `.pbix` cannot be checked for this (the model is
compressed with XPress9) — one more reason to build new reports as `.pbip`.
