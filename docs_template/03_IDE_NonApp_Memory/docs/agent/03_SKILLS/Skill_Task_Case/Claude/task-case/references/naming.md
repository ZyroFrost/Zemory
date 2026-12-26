# Names of cases, of work and of files — department repos

> Part of `Skill_Task_Case`. Applies to repos on the template `Struc_Repo_Dept` and to the steward repo of the cluster. The owner codes (department codes +
> the steward's code) are a CLOSED list kept by the steward: key `dept_codes` in the values of the cluster.

## 1. Case name: `<CODE>_<RHYTHM>_<WorkName>`, not numbered

| Rhythm | Used when |
|---|---|
| `Daily` · `Weekly` · `Monthly` · `Quarterly` · `Yearly` | work on a schedule |
| `Realtime` | a machine job polling by the MINUTE within set hours to chase freshness; `run_at` in the form `every:5m 05:30-23:59` |
| `Every<N>m` · `Every<N>h` | a machine job at a FIXED rhythm chosen by the measured cost of the source; `run_at` in the form `every:15m 05:15-23:59` |
| `Case` | single work that drops in and is over once done, with nothing to run again |
| `OnDemand` | has a procedure built beforehand, runs in batches when somebody asks; no schedule |

- `Case` does not imply that a pipeline will come: most are looking something up, and once the question is answered they are CLOSED. "No pipeline built yet" is not a state of
  a `Case`. Work that really needs a procedure to run again is `OnDemand` from the moment it is opened.
- Classify the rhythm by READING THE SPEC (it declares by itself whether it runs on a schedule or on request), not by counting files. The machine only cross-checks: which launcher
  calls which case (`bin/*.cmd`). The spec says there is a procedure and no launcher calls it ⇒ not finished building; there is a launcher and the spec says not built ⇒
  the spec is old. A difference is a finding. Having a `pipeline/` folder or a launcher is no way to classify: the rhythm asks what KIND of work it is, not
  how far it is built. The name is settled by its nature at opening; building more scripts does not change it.
- Applies to NEW cases. An old case changes only when it is touched and the requester decides so — a rename breaks the thread of searching Global Memory.

## 2. `<WorkName>` describes the WORK, it is not a technical code

- The test: give the name to someone who is not technical — can they guess what the case does? No ⇒ change the name.
- Never use a table name · column name · system code as the name of the work (`SKU` · `Dvcs` · `Ct70` · a material code). Name the work, as short as stays right:
  *quantity conversion* · *bill reconciliation* · *revenue by business unit*. Written in English PascalCase; business abbreviations stay in CAPITALS (`B2B` ·
  `COGS` · `KPI`).
- Not to be confused with the rule "names that belong to others stay as they are": that rule is for names of FILES, tables, vendors from outside; the name of the work is one we
  give.

## 3. Renaming a case = declaring the old name in `spec.md`

At the very top of `spec.md`, the first line of the quote block, in Vietnamese as readers expect it:
```
> **Tên cũ — tra Global Memory PHẢI dùng tên này:** `<tên cũ>` (tới <ngày đổi>). …
```
(old name — a search of Global Memory MUST use this name: `<old name>`, until <day of the change>)
- Renamed several times ⇒ list ALL the names. It goes into `spec.md` because that is the file the agent really opens when it touches the case.
- What breaks in a rename is the case name inside the CONTENT of memory (a search by the new name gives 0 results ⇒ it seems the case was never worked on), not
  `project_root`. Renaming the REPO is what moves `project_root` — done in the steward's session.
- Changing the owner code of a case to the new set of codes is a rename too ⇒ declare the old name.

## 4. Standardised file names

Applies to source files after the renaming stage (`data/<case>/02_processing/`) and to files delivered by department (`03_output/<CODE>/`):
`<CODE>_<WorkName>.<ext>`; a file per unit adds the short name of the unit: `<CODE>_<WorkName>_<ShortName>.<ext>`.

- No rhythm in a file name — the rhythm belongs to the task that pulls or makes it.
- `<WorkName>` follows section 2. `<ShortName>` is the short name readers recognise (house number + street abbreviation of the store, written together), taken from
  the short-name column of the unit dim in the DW; never an internal key code (readers do not recognise the unit). Letters with marks and `-` are valid in this
  part; `/` becomes `-` (Windows forbids `/` in file names).
- The ORIGINAL name of a source file stays in `01_raw/`; renaming is the work of stage 02.
- The map original name → standard name is DATA, not in code: a register people fill in + a script checking the name pattern and the owner code (exit ≠ 0 when
  wrong). The pattern: `^<CODE>_[A-Za-z0-9]+(_[A-Za-z0-9]+)?\.(xlsx|xls)$`, `<CODE>` equal to the owner-code column of the same row.

## 5. Names of deliveries

- A delivery follows the naming of the party that sent the original (they sent `DT T6-2026.xlsx` ⇒ the delivery is `DT T<M>-<YYYY>.xlsx`).
- A full-period delivery keeps the plain name; one for part of a period carries the date range: `DT T8-2026 (01-20.08).xlsx`. Two different deliveries of the same period
  never share a name — with the same name the later one overwrites the one already sent.
- No mark such as "tạm" (temporary) or "không gửi" (not sent) in a name.
- The deliveries of all periods are kept together in `03_output/` — that is the delivery history of the case.
