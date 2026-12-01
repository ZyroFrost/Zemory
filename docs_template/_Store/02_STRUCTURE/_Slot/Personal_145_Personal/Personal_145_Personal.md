---
id: Slot_145
name: personal
version: 8
path: Personal/<PersonalKind>/
values: [StudyProjects, Games, Knowledge, Reports, Apps]
scope: layout
---
# Personal_145_Personal personal — the owner's own repos, by kind

## Role

`Workspace\Personal\` holds the repos the owner OWNS (step 3 of `Workspace_143`). Every repo sits under ONE kind folder, so a look
at `Personal\` tells an exercise from a product, and a set of files from code that runs.

## The question of this level — the first true answer wins

| step | the fact | goes to | inside |
|---|---|---|---|
| 1 | it was made for a subject the owner studies or studied: a folder `Study\X` exists, or — no learning material kept — the subject folder holds `_README.md` naming the course | `StudyProjects\` | mirrors `Study\`: `School\<School>\<Subject>\<repo>\` · `Self\<Field>\<repo>\`; a project kept packed is `<name>.tar.gz` · `.zip` · `.7z` in the same place |
| 2 | a game the owner develops | `Games\` | `<repo>\` |
| 3 | a repo the owner asks questions of, on ONE topic: its work is answering by a skill of that topic (tarot, astrology, law…), no running code it develops | `Knowledge\` | `<repo>\` — one repo per topic |
| 4 | a NON-APP repo: no running code the owner develops; the work is files that are read, filled or exported — a report, data, documents, a design, research notes (`zemory init --non-app`, `Struc_Repo_NonApp`) | `Reports\` | `<repo>\` |
| 5 | everything else: code that runs (UI · server · CLI) | `Apps\` | `[<Project>\]<repo>\` — a project level when one project has two repos or more |

Real examples: `Workspace\Personal\StudyProjects\School\OpenUniversity\Databases\finance-tracker\` (and
`Study\School\OpenUniversity\Databases\` exists) · `Workspace\Personal\Games\PixelRunner\` · `Workspace\Personal\Reports\report_thuong\`
(an internship report: the brief `.txt`, a sample `.jpg`, `report_final.html` and its `.pdf`) · `Workspace\Personal\Apps\BudgetTracker\`.

## Rules

- Exactly five kinds, the level is required: no repo or folder straight under `Personal\`, no sixth kind.
- `Knowledge\` holds a repo the owner consults, one topic per repo, its skill of that topic loaded
  (`Workspace\Personal\Knowledge\Tarot_Study\`). A repo that only keeps notes or documents to read is a `Reports\` repo; one that
  gains running code it develops ⇒ `zemory project move` to `Apps\`.
- `StudyProjects\X` needs `Study\X`, or — when no learning material is kept — a `_README.md` in `StudyProjects\X` naming the
  school and the course. Neither ⇒ the repo is not a study project ⇒ step 2, 3, 4 or 5. An empty `Study\X` is never created to pass
  the check (`Struc_Disk_Data` §Rules: a folder exists only when it holds something). A report made for a course is a study
  project: step 1 wins over step 3.
- `Reports\` is decided by the repo's profile, not by its name or its content: a NON-APP repo (`docs/.harness.json` profile
  `non-app`, or no running code) goes to `Reports\` whether it holds a report, data, documents or research notes; a repo with
  running code goes to `Apps\` even when it produces reports. A NON-APP repo that gains running code it develops ⇒
  `zemory project move` to `Apps\`.
- A study project may be kept PACKED to save space (`<name>.tar.gz` · `.zip` · `.7z`, `.git\` included): it is still the same
  project and stays in its own place, beside the repos of the same subject. Packing is not archiving (Archive_166).
- A folder shared by several repos of one kind sits beside them with a `_` name: `Apps\_Prompt\` holds the prompts two apps of
  one field use. It is not a repo.
- An app keeps the output it produces inside its own repo, in `workspaces/<name>/` (one folder per unit of output, shared items
  with a `_` name, gitignored) — never in a store outside the repo.
- A study project that grows into a product ⇒ `zemory project move` to `Apps\` (keeps its Global Memory history).
- A repo folder is named as on its remote; a folder whose name differs is renamed with `zemory project move <old> <new>` when the
  owner decides; until then the difference is allowed.
- No loose file at the `Personal\` level or at a kind level.

## Not here ⇒ goes to

Work for an organisation, freelance included ⇒ `Company\<Org>\` · code of others ⇒ `External\` · learning material that is read or
watched ⇒ `Study\`.

## Check

`zemory conform --layout <drive>\Workspace` reds (`unknown-value`) any folder straight under `Personal\` that is not one of the five
kinds. From the drive root it also reds (`study-unmatched`) a `StudyProjects\School\<School>\<Subject>\` or `Self\<Field>\` with
neither a matching folder under `Study\` nor a `_README.md` of its own.
