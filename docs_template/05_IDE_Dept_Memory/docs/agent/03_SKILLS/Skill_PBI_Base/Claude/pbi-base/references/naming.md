# Names and places of Power BI reports

> Part of `Skill_PBI_Base`. Applies to every report of a department repo; what a kind is exempt from is written at that rule.
> Machine check: `pbi_gate.py` — gates `file-name` · `storage-mode` · `dw-model` (skill `pbi-pbip`).

## 1. Two layers of names — the folder for the machine, the file is the name on the Service

| Layer | Pattern | Example |
|---|---|---|
| Folder | `<CODE>_<number>_<FUNCTION>[-<Level>]_<IP\|DR>_<Kind>` | `ABC_02_STORE-REPORT-AM_DR_White` · `ABC_03_INCOME-STATEMENT-OM_IP_Red` |
| File = name of the item on the Service | `<CODE>_<number>_<FUNCTION>[-<Level>]_<Live\|Scheduled>[_V<n>]` | `ABC_02_STORE-REPORT-AM_Live` · `ABC_03_INCOME-STATEMENT-OM_Scheduled` |
| Workspace | `<CODE> - <department name in the local language>` | `ABC - Kinh Doanh` |

- The order is fixed: owner code → number → function (level at its end) → load mode [→ kind]. ASCII only, no spaces, in both layers.
- Both layers share the function part: `_` separates the parts; the function is in CAPITALS, its words joined by `-`; the level is the
  last word of the function (`STORE-REPORT-AM`). A folder ends with `_<IP|DR>_<Kind>` (the load-mode code stands where the file has its load-mode suffix); a file ends with `_<Live|Scheduled>`.
- `_V<n>` stands only in the file name, and only when two builds with the same number and the same load mode must live side by side on the Service (`_Live_V2`).
- A folder in the old pattern (`ABC_02DR_StoreReportAM_Mix`, before 19/10) is renamed by `scripts/rename_reports.py` of the skill
  `pbi-pbip`: a trial run prints every move and every file to be changed, `--apply` does the `git mv` and fixes every place that names the old one (the keys in
  `config/pbi-gate.json` · `reports/README.md` · task notes). The file names inside do not change.
- Load mode — a closed list, one pair code ↔ suffix:

  | Folder | File | Meaning |
  |---|---|---|
  | `IP` | `Scheduled` | Import — the data lives in the model on the Service and is refreshed on a schedule; with the DW down the last refresh can still be read. A build connected straight to a model on the Service is `IP` too |
  | `DR` | `Live` | DirectQuery — reads the DW directly at viewing time |

- `<Level>` — a closed list, `AM` (area manager) · `OM` (operations manager); left out means the general report. There is no token `All`.
- `<Kind>` — a closed list, `Legacy` · `Classic` · `White` · `Red` (names before 19/10: `Mix` = `White`, `Main` = `Red`); what each means and the
  rules of its own: skill `pbi-pbip` §0. `Legacy` is always `_IP_Legacy` (connected to a model on the Service = Import).
- The design kind stands only in the folder, never in the file name ⇒ variants with the same load mode have the same file name and publishing overwrites exactly one
  item. An important report keeps a `Scheduled` build in reserve: same number, other suffix ⇒ two items on the web.
- Never in a name: spaces · Vietnamese diacritics · en dash · `(%)` · any version suffix other than `_V<n>` (`- Copy` · `_BK<date>` ·
  `_TEST` · `1`). History is git's work.
- Workspace: no word for "department" (`Phòng`) in the name, no English token (the code is already ASCII). The description of a workspace is written by department, not
  by its list of reports; its first sentence, in Vietnamese as the readers see it: *"Phòng <tên bản địa> (<tên tiếng Anh> · <MÃ>) — <phạm vi việc>. Các báo cáo trong workspace này do
  phòng <tên bản địa> làm chủ."* The English name of a department is settled by the department, never guessed.
- The name on the Service can change after publishing and is not the folder name. The old name on the Service goes into the column for the Service name (`Tên trên Service`) of
  `reports/README.md`, so it can be traced back.

## 2. The number identifies one report on the web; it is not an order

- Every variant of the same report carries the same number. Once given it is never renumbered, even when the view counts change; a new report takes the next number.
- Numbers follow the real view counts of that workspace, the most viewed is `01`:
  ```
  Workspace -> the REPORT row (not the semantic model row) -> "..." -> View usage metrics report
            -> switch "New usage report" = On -> page "Report list" -> column Views
  ```
  - The old usage report (90 days) covers only one report — not usable for numbering.
  - A row with `0` views and the same name as a real report is a copy the App made — not counted as a report of its own.
  - The 30-day window underrates a report opened only at the end of a month or quarter. Rank by `Views` (server log), not by
    `Report Page Views` (measured in the browser, eaten by ad blockers).
  - Equal views ⇒ split by the number of days somebody opened it; still equal ⇒ the owning department picks, and it is written down as a convention.
  - Needed: a Pro/PPU licence · the role Admin/Member/Contributor (Viewer is not enough) · edit right on that report. `My workspace` has none of this.

## 3. A rename changes six places in the files and two items on the Service

- Renaming the FILE (adding `_V<n>` included) = renaming the item on the Service; renaming the FOLDER changes nothing on the Service.

- In the files: `<Name>.pbip` · `<Name>.Report/` · `<Name>.SemanticModel/` · `<Name>.pbix` · `displayName` in both `.platform` files ·
  `artifacts` in `.pbip` · `byPath` in `definition.pbir`. One place missed ⇒ Desktop opens with an error.
- On the Service: rename the item BEFORE the next publish — both the Report and the Semantic model (two separate items). Desktop matches by name; with another
  name, publishing makes a second item while the app, the refresh schedule and the links still point at the old one. The refresh schedule sits on the Semantic model; publishing
  over it keeps the schedule, the credentials and the dataset id — deleting and publishing anew loses them all.
- Close Power BI Desktop before renaming a folder: it holds the files locked (`git mv` says `Permission denied`).

## 4. One report, one folder — every file of the report is in it

- `reports/<folder name>/` holds the `.pbip` trio (`.pbip` · `.Report/` · `.SemanticModel/`) or the `.pbix` file; never flat in
  `reports/`.
- The measure library to be pasted into the model · the theme · the images of a report live in that report's folder. The repo slot `measures/` is not
  used for Power BI measures.
- Say "report": in Power BI a *Dashboard* is another object (one page of pinned tiles, only on the Service).

| File | Goes to | Sign |
|---|---|---|
| belongs to the report — measures to paste into the model, theme, images | `reports/<name>/` | it is a component of a report being built or maintained |
| belongs to a case — findings, PROPOSED fix scripts (`.dax`/`.sql` included), one-time measurements | `tasks/<case>/` | it is evidence or a proposal of one problem |

- `.sql` · `.dax` are statements to execute ⇒ `tasks/<case>/`, never in `data/`, even when a pipeline generates them each period. The test: is this
  file RUN or SENT OUT? Run ⇒ `tasks/`; sent ⇒ `data/<case>/03_output/`. A generated script that carries personal data ⇒ put it where it belongs in
  `tasks/`, then gitignore that one file; the pipeline can rebuild it at any time.

## 5. File format

- A new build ⇒ `.pbip`: measures live in `.tmdl` plain text and can be edited and diffed. `.pbix` compresses the model part with XPress9 — no standard
  library can unpack it, the agent cannot read the DAX and git sees only one binary block.
- `.SemanticModel/.pbi/cache.abf` is a binary cache ⇒ gitignore. Desktop writes a `.gitignore` when it saves — check it again once the real file exists.

## 6. A kind that reads the DW drops the old system entirely — delete first, build after

Applies to `Classic` · `White` · `Red` (`Legacy` is exempt — it is the build of the old system).

- The sequence: delete every table that reads the old system → only then bring in the DW tables. Never change the source table by table and leave spare tables behind.
- "No visual uses it" is no reason to keep a table of the old system: a report that declares it reads the DW and still has a table pointing at the old source has a name that lies about its
  content. The model still loads and Desktop says nothing — that is why this is a rule and does not wait for a gate.
- Deleting one table is deleting six places: `tables/<Name>.tmdl` · its relationships in `relationships.tmdl` · the orphaned `LocalDateTable` · the measures that use only
  that table · its entries in `cultures/*.tmdl` · its name in `PBI_QueryOrder` of `model.tmdl`. Scan the references of the visuals (`Entity`
  in every `visual.json` + the page filters) before deleting.
- Acceptance before Desktop is opened: scan `tables/*.tmdl` for the source strings of the old system (key `legacy_sources` in the values of the cluster), matched
  on word boundaries ⇒ must be empty.
