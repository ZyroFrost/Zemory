<!-- L3 — a resource of the skill `structure`. NOT loaded with SKILL.md; opened only to look up a specific convention.
     The 4 laws that fire while writing (LFS · real/sample data · secrets · SQL-DAX-M) are NOT here — they are in docs/agent/01_LAW/_Rule/
     because they must always be loaded. One piece of content, one home. -->
# Conventions in detail — the non-app folder standard

> Open when: naming a new slot · numbering a task/pipeline · unsure between `adhoc` and `task` · unsure between `templates` and `fixtures`.

## Naming

```
LOWER-case names   Slot folders are lower case; several words joined by `_` (docs_visual).
                   NAMES THAT EXIST ALREADY and belong to others STAY: files (TargetAll.xlsx ·
                   ..._REPORT.xlsx) and names a vendor/tool forces (.pbix · .Report/ ·
                   .SemanticModel/ · dbt models/).
1 NAME / concern   sources/ (NOT src|raw) · measures/ (NOT dax|calc).
                   A concern that has a name is given that name again, never a new one.
English names      Slots and skill names: English, lower case, joined by `-`.
                   Content inside the files: Vietnamese with its marks.
```

## `tasks/SCHEDULE.md` — the register of schedules, the counterpart of the register of procedures

The **real** schedule lives in the scheduled tasks of Cowork, not in the repo. But if the repo does not write it down,
**nobody can tell which schedules the project runs** — one has to open the app and look, and the next person does not know
which sentence was pasted. This is what was already solved for procedures: a procedure is a file **and** has a line
in the register on the entry page. Periodic work does the same.

`tasks/SCHEDULE.md` — one line per task, **the task folder name must stand exactly as on disk**
(`check_structure.py` compares both ways: a task without a line ⇒ blocked). The table is for the person, so it is in Vietnamese:

```
| Ngăn việc      | Nhịp                 | Câu đã dán vào lịch Cowork              | Ghi chú |
|----------------|----------------------|-----------------------------------------|---------|
| 01_weekly      | thứ Hai 08:00        | Chạy việc trong tasks/01_weekly/spec.md | |
| 02_monthly     | ngày 1 mỗi tháng     | Chạy việc trong tasks/02_monthly/spec.md| tạm tắt |
```

Rules that keep it from turning into waste paper:

- **A schedule set or changed in Cowork ⇒ its line here is changed AT ONCE** — a difference loses the only value of the file.
- **The pasted sentence is copied VERBATIM**, never reworded. It is what the next person pastes when setting up another machine.
- **A schedule turned off KEEPS its line**, with "tạm tắt" (paused) in the notes — deleting the line deletes the trace that it existed.
- The rhythm here and the section `Nhịp` in `spec.md` must agree; when they differ `spec.md` is the right one (it sits beside the work).

## The `spec.md` template — so that a SCHEDULE only has to point at the file

A schedule (a scheduled task of Cowork) runs **a blank session**: nobody explains the work, there is no
context of the session before. So `spec.md` must **hold everything needed to finish the work**, and the schedule sentence is only
one line that points at it. Four **REQUIRED** sections (checked by machine — `check_structure.py` blocks when one is missing), under these Vietnamese headings:

```
# <Name of the work> — <rhythm>

## Nhịp                 (Rhythm) In words: "mỗi thứ Hai 08:00". The REAL schedule is set in the scheduled
                        tasks of Cowork; this file only states the intent so the next person can read it.
## Câu đặt lịch         (Schedule sentence) EXACTLY one line, ready to paste into the scheduled task. E.g.:
                          > Chạy việc trong tasks/01_weekly/spec.md.
                        Never stuff the how-to into this sentence — it goes into the section below.
## Các bước             (Steps) Numbered, one action per step. Say what is taken from where
                        (sources/ · templates/ · data/<task>/) and which stage runs.
## Sản phẩm giao đi      (Deliverable) The path + real name of the file it will make. Without this section
                        the scheduled session does not know when the work counts as DONE.
```

Good to have (not required): `Đầu vào` (input) listing the sources · `Xong thì` (when done: write the ledger, tell whom) ·
`Hỏng thì` (when it fails: where to stop, who has to know).

Why those four are locked: without `Nhịp` nobody knows how often it deserves to run · without
`Câu đặt lịch` everyone schedules in a way of their own, the how-to is copied into the schedule box and drifts from the file · without
`Các bước` the blank session has to guess · without `Sản phẩm` there is no condition to stop.

## Case names and stage numbers

```
Case name         tasks/<DEPT CODE>_<RHYTHM>_<WorkName>/ — NOT numbered (Skill_Task_Case, the section on opening a case).
MIRROR the name   tasks/<case>/spec.md  ↔  data/<case>/  — one name, no difference.
                  ETL shared by many cases → pipelines/<domain>/.
Flat stages       tasks/<case>/pipeline/NN_description.py
                    00 = gate / readiness check (usually makes NO data)
                    01, 02… = the steps in running order
                  Every stage runs standalone. Shared logic → common.py
                  (only a name WITHOUT a number can be imported).
Output = number   An intermediate file carries the number prefix of the stage that made it:
                    01_pull.py → data/…/01_pull_*.csv
                  ⚠ EXCEPTION — the final DELIVERABLE KEEPS ITS BUSINESS NAME, NO
                  number prefix (e.g. YYYYMMDD_<COMPANY>_WEEKLY_NN_REPORT.xlsx), for it is
                  the file handed over or submitted.
Right-size stages Make only the stages the task REALLY needs — 2–4 is normal. Never split fine
                  to "complete a set". Old domain scripts (one per source system) need NOT
                  be numbered, they can live side by side.
Launcher .cmd     bin/<name>.cmd (slot Bin_082_Bin): `<name> <stage>` dispatches · `<name> auto` = runs
                  gate 00 (exit-code gate), then the chain of stages when the conditions hold.
                  A .cmd file is PURE ASCII — Vietnamese marks break the parsing of cmd.exe.
```

## Three stretches in `data/<task>/` — INPUT · INTERMEDIATE · SENT OUT

```
01_raw/         INPUT from outside: sent by someone · pulled from a source.
                🔴 READ ONLY — never edited, never overwritten. This is the only original;
                overwriting it loses what cannot be rebuilt.
02_processing/  INTERMEDIATE, made by the pipeline: .csv extracts · drafts · _state.json.
                Deleted, it can be rebuilt. A file carries the number prefix of the stage that made it
                (01_pull.py → 01_pull_*.csv), so one look tells who made it.
03_output/      WHAT IS SENT OUT: mail · pushed to SharePoint/BI.
                BUSINESS names (YYYYMMDD_<COMPANY>_..._REPORT.xlsx) — NO number prefix,
                for it is a file submitted to people, not a file of the pipeline.

adhoc/          NOT split in 3 stretches — single files checked once, may be thrown away.
```

**Why three and not one folder for all:** the three have **three different lives**.
Input cannot be rebuilt (lost is lost). Intermediate can be rebuilt (delete freely).
What was sent out has to be kept for later comparison. All in one folder, nobody dares delete anything at clean-up, and
one mistaken overwrite of the input ruins the whole chain of work.

## Easily confused

```
adhoc ≠ task          data/adhoc/ = SINGLE files checked once, may be thrown away (only
                      README.md stays as a marker). What belongs to a PERIODIC DELIVERABLE
                      MUST be under tasks/<task>/ + data/<task>/.
                      NEVER throw a periodic file into adhoc.
templates ≠ fixtures  templates/ = BLANK files waiting to be FILLED (figures poured in make the deliverable).
                      fixtures/  = small SAMPLE data to open a deliverable without the real source.
docs_visual ≠ docs    docs_visual/ is OUTSIDE docs/ — the agent does NOT read it by itself. Every
                      .html/.svg needs an .md owner that points at it + a summary of 1–3 lines.
```

## Source of truth

```
Definitions       constitution frame Cons_Gate_12_SourceOfTruth (section Definitions) — the definition of a metric/column is the
                  source of truth, against every report computing it its own way; how to compute is in the repo's own skill Skill_Own_<Name>.
                  The slot index (02_STRUCTURE/INDEX.md) is generated and holds no definitions.
Publish/refresh   Automation → scripts/ · rendered builds → exports/ (gitignored,
                  can be rebuilt). Keep the build about to be overwritten in attic/ for rollback.
```

## Boundaries

```
NO UI law         A non-app project develops no app ⇒ 0 UI design laws.
                  "There is a dashboard in the deliverable" does NOT make it an app: as long
                  as it only reads/searches/pulls/fills/exports files it is a non-app.
                  Presenting a deliverable (report layout, choice of chart) = a PRESENTATION
                  decision → shown for approval first (Rule_Keys_62_DesignChangeApproval), see
                  the skill dataviz if there is one. NOT an app UI law.
Out of scope      An app with running code (UI/server/CLI) → use the APP standard, not
                  this file. Lib/SDK · mobile · game → conventions of their own.
```
