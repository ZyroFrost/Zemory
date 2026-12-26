# HS — the parts of the harness

HS (harness store, `docs_template/_Store/`) holds the parts that the WHOLE working structure comes apart into: from the data disk, `Workspace/`,
each organisation, down to each repo and the laws, skills and folder frames inside it. Any machine that clones zemory can put that same
structure together again from HS, without looking at another machine and without learning from sample data.

- HS holds only what is SHARED, written with generic names. Names of organisations, real repo names, real paths and machine names never stand in HS.
- What belongs to one repo (its written constitution, ledgers, code, data) lives in that repo and travels the repo's own way (git · Syncthing).
- A set (`docs_template/<NN>_<System>_<Name>_<Tier>/`) is a sample repo already assembled from HS for one role.

## 1. Four layers

| Layer | HS frame | Root it applies to | Check |
|---|---|---|---|
| Data disk | `Struc_Disk_Data` | the disk root (`D:\`) or the data folder (`~/data`) | `zemory conform --layout D:\` |
| Workspace | `Struc_Region_Workspace` | `Workspace/` | `zemory conform --layout D:\Workspace` |
| Organisation | `Struc_Region_Company` | `Workspace/Company/<Organisation>/` | `zemory conform --layout D:\Workspace\Company\<Organisation>` |
| Repo | `Struc_Repo_<Role>` | one repo | `zemory conform` (inside the repo) |

```
<data disk>/
├── Workspace/                       every repo
│   ├── Company/<Organisation>/       repos of one organisation
│   │   ├── Dept_<Code>/              department repo              → set Dept
│   │   ├── _DB_<System>/             DW · source system · logs    → sets AppData · LogCenter
│   │   ├── _Glossary/                shared terms (synced)
│   │   ├── _Design/                  report templates + shared interface resources (synced)
│   │   ├── _Legacy/<Source>/         old work, read only
│   │   └── _Project/<Group>/<repo>/  in-house applications · a vendor's → set App
│   ├── Personal/<Kind>/…             repos of the machine's owner: StudyProjects · Games · Reports · Apps
│   └── External/<repo>/              clones from outside, read only, no HS assembled
├── Software/<Group>/[<Vendor>/]<Application>/{App,Data,Setup}
│                                     15 groups: AI · Dev · Game · Office · System · Utility · Drivers · Fonts …
├── Study/ · Memories/ · Documents/  being studied · photos/videos of people · papers people read (Profile · Family)
├── Game/ · Library/ · Media/        game saves/clips/guides · knowledge to look up · collected entertainment
├── Backup/ · Archive/ · Recovery/   copies · retired things · machine recovery images
├── _ConfigVault/<tool>/             shared by the whole machine: settings + keys of every tool
├── _Models/<engine>/                shared by the whole machine: models of every AI app
└── Downloads/                       not sorted yet — the raw layer; sorted by the chain of questions in Struc_Disk_Data
```

- Applying a layer = its dictionary of names + its check. No empty folders are made; no files are written at the disk root or an organisation's root.
- Every slot of a layer describes: role · may hold / may not hold · name pattern · sync (`02_STRUCTURE/_Slot/`, numbers 143–169).

## 2. The shelves

| Shelf | Holds | In a repo | Sync |
|---|---|---|---|
| `01_LAW/_Rule/` | Shared laws: how the agent works, the same words in every repo | `docs/agent/01_LAW/_Rule/` | Overwritten from HS |
| `01_LAW/_Cons/` | Constitution frame laws: make the repo declare one kind of invariant of its product, with a template `Cons.md` | `docs/agent/01_LAW/_Cons/` = the repo's constitution | New frames are added; a written `Cons.md` and the repo's own articles are not touched |
| `02_STRUCTURE/` | Folder frames: `Struc_Disk_*` · `Struc_Region_*` · `Struc_Repo_*` · `_Slot/` · `_Host/<GUI\|IDE\|CLI>` | `docs/agent/02_STRUCTURE/` (the repo's frame) | Overwritten from HS |
| `03_SKILLS/` | How to do one kind of work | `docs/agent/03_SKILLS/` + the host build (`.claude/skills/`) | Overwritten from HS |
| `04_TODO.md` | Frame of the ledger of open work, with the guide for entering / leaving | `docs/agent/04_TODO.md` | Written once when the repo has none; the repo's own from then on |
| `05_CHANGES.md` | Frame of the ledger of finished work, with the entry pattern and how to move to the archive | `docs/agent/05_CHANGES.md` | Written once when the repo has none; the repo's own from then on |
| `Archive/` | Parts merged or retired, numbers kept; `ARCHIVE.md` says where their content went | — | — |

The history of a repo (closed ledger entries, retired copies) is in `docs/archive/`, beside `docs/agent/`, not read every session.

## 3. Names of parts

`<Code>_<Kind>_<NN>_<Name>`

| Element | Value | Meaning |
|---|---|---|
| Code | `Rule` | Shared law, shelf `01_LAW/_Rule` |
| | `Cons` | Constitution frame law, shelf `01_LAW/_Cons`; also the code of an article a repo writes itself |
| | `Skill` | Skill, shelf `03_SKILLS`; `<Kind>` is the skill group: `Dev` · `Doc` · `Harness` · `Task` |
| | `Struc` | Frame, shelf `02_STRUCTURE`, without a number: `Struc_<Layer>_<Role>` with the layers `Disk` · `Region` · `Repo` |
| Kind (law) | `Gate` | Has a machine check that can block a breach as it happens (hook · pre-commit · gate) |
| | `Keys` | A machine reminds by keyword but does not block |
| | `Core` | Judgment only; part of what must be read at the start of a session |
| NN | laws `Rule_` | The number in HS, rising in the order of adding (`01` … `100`, `101` …); never renumbered; retired ⇒ keep the number, move into `Archive/` |
| | frames `Cons_` `01`–`99` | Constitution frames of HS |
| | `Cons_` `101`+ | The repo's own articles in `_Cons/`; HS does not use them for frames. Codes are told apart by prefix + number (`Rule_101` ≠ `Cons_101`) |
| Name | PascalCase, English, ASCII | Says the content; may start with a digit (`01Raw`) |

The kind is decided by `gate.json`, not by whoever names it: it has `hook` · `gate` · `conform` · `read` ⇒ `Gate`; only `prompt` ⇒
`Keys`; nothing ⇒ `Core`. A name that says the wrong kind makes the name check of HS red.

Slot: `_Slot/<Region>_<NNN>_<Name>/` (region = level 1 of the path counted from the root of the frame). Host: `_Host/<GUI|IDE|CLI>/`.

## 4. What a part is made of

```
Rule_Gate_10_DestructiveOps/
├── Rule_Gate_10_DestructiveOps.md   frontmatter (id · name · version · kind) + law + ## Example
├── gate.json                        machine check: hook · gate · read · prompt · trial cases block / pass
└── hook.cjs                         (a law with a hook of its own; a law that took in another one has hook-<name>.cjs too)

Cons_Gate_10_ReadOnlySources/
├── Cons_Gate_10_ReadOnlySources.md  frontmatter with frame: true · the law "the repo must declare …" · the check · a written example
├── Cons.md                          template: the repo rewrites it for its own product
└── gate.json                        gate conform: Cons.md written, or marked status: n/a with a reason

Struc_Disk_Data/
├── Struc_Disk_Data.md              frontmatter (id · name · version · scope) + tree + rules + check
└── structure.json                   { scope, slots: [slot names …] } — a repo frame adds extends · role

_Slot/Software_149_Program/
└── Software_149_Program.md          frontmatter: id · name · version · path · [values] · [match] · [scope]
```

- Frontmatter of a slot:
  - `path` — the path pattern from the root of the frame: `<X>` = any one name · `[<X>/]` = an optional level.
  - `values` — the only names accepted for the last variable of `path`; applies to that same variable in every slot of the frame.
  - `match` — a regular expression for the last name, case-sensitive (`^Dept_[A-Z]{2,4}$`).
  - `scope: layout` — a slot of the disk / workspace / organisation layer.
- The text of a law follows condition → behaviour → check: short sentences, no quotes of a person, no dates.
- A law on how to write has a section **The right way**: the valid way on when blocked. A law that forbids an action has no such section:
  the block only says "not done; ask if you want to do it".
- Every law has one example: Situation · ✗ Wrong · ✓ Right, written in plain business terms, without company or product names.
- The content of a part changes ⇒ raise its `version`.

## 4b. Language — one original in English, translations beside it

- Every part has ONE original file `<part>.md` written in **English**: the only file an agent reads, and the source of truth.
- Translations for people stand beside the original, one file per language, `<part>.<ISO 639-1 code>.md`:

```
Rule_Gate_27_HarnessLanguage/
├── Rule_Gate_27_HarnessLanguage.md      the English original — the agent reads this file
└── Rule_Gate_27_HarnessLanguage.vi.md   the Vietnamese translation — people read this file
```

- Why separate files: with two languages in one file every read by an agent pays tokens for both, and a language with marks costs more tokens
  than English for the same content. Apart, the agent pays only for English, and any number of languages can be added without touching the original.
- **Adding a language:** copy the original to `<part>.<code>.md` (`.ja.md`, `.fr.md` …) and translate; keep the same sections and number of
  steps as the original; write `version:` in the frontmatter equal to that of the original. An agent may be asked to translate all of HS (whoever
  asks pays the tokens).
- **Changing a part:** change the English original first, raise `version`, then bring every translation to that version. A translation
  still at an old version is named (a reminder only, it can still be read).
- **English only:** delete the files `.<code>.md`; nothing depends on them.
- **Kept by machine:**
  - The guard blocks an agent's Read of a translation in HS or in any `docs/agent`, and points at the original. Opening a translation to change it
    needs the one-use flag `.allow-translation`.
  - The HS check is red for an original that still carries a section in another language, and for a translation that lacks a section or has a different number of steps.
  - The Harness screen of the cockpit shows the translation of the interface language; without one it shows the original.
- Law: `Rule_Gate_27_HarnessLanguage`.

## 5. Sets

`docs_template/<NN>_<System>_<Name>_<Tier>/` — system `GUI` · `IDE` · `CLI`; tier `Basic` (needs no zemory) · `Memory` (uses GM).

- A set is its folder: a frame `Struc_Repo_*` + the chosen laws · constitution · skills, copied from HS. There is no other register.
- Building / changing a set: the Harness screen of the cockpit (tab for building sets: drag parts of HS into the set, save) or `zemory store assemble` (assembles every
  set again from HS after HS changed).
- Choose the set by the role of the repo in the organisation layer (full table of roles: `Struc_Region_Workspace`):
  - department → `Dept`;
  - DW (the data warehouse, steward of the departments, provides `data`) → `WorkspaceManager`;
  - the data system of one application (source business) → `AppData`;
  - the repo that manages the applications → `SystemManager`;
  - application → `App`;
  - log centre → `LogCenter`;
  - terms · report templates · old archives → frame `Struc_Repo_Reference` (no ready set yet: build it on the Harness screen);
  - no running code → `NonApp`.
- Own slots: a set or a single repo may ADD slots of HS beside those of the frame (§7.3); it never removes or changes a slot of the frame.

## 6. How to use it

### 6.1 Setting up a new machine
1. Install zemory (`README.md` of the zemory repo › Quickstart / Docker).
2. Arrange the data disk by §1; check: `zemory conform --layout <disk root>` — fix until clean.
3. Bring the repos to their places: clone each into `Workspace/Company/<Organisation>/…`, `Personal/…`; synced folders (`_Glossary` ·
   `_Design`) arrive through Syncthing. Check each organisation: `zemory conform --layout <organisation folder>`.
4. A repo not assembled yet: `zemory init` inside it, choose the set by role (§5). A repo already assembled: `zemory sync --standard` to move to the new HS.
5. Software: run the installers in `Software/<Group>/<Application>/Setup/`; settings and keys in `_ConfigVault/` are carried over by hand.

### 6.2 Taking in an existing repo
- `zemory adapt` / skill `reconcile`: a table proposing which slot each file moves to; nothing is moved by itself.
- Compare the repo's own old laws with HS by §9.

### 6.3 Keeping in step with HS
- `zemory sync --check` — where the repo differs from HS · `zemory sync --standard` — bring in the new HS.
- Changing a part of HS: change it in `docs_template/_Store/` (approved by the requester), raise `version`, `zemory store assemble`, then
  `sync --standard` in every repo that uses it. A law or a constitution frame goes through the review gate and the app does the remaining steps
  (`Skill_Harness_RuleGate` §7).

### 6.4 Checking
- `zemory conform` (repo) · `zemory conform --layout <root>` (disk · workspace · organisation) · `zemory validate` (docs harness).

## 7. How to design

### 7.1 Putting a sentence into its right home

| The sentence is about | Home |
|---|---|
| How the agent works, true in every repo | `01_LAW/_Rule` |
| The product of this very repo (sources · boundaries · architecture · business) | the repo's `Cons.md`, or its own article from 101 |
| How to do one kind of work, or the shared standard of one kind of product | Skill |
| Where a file goes, the pattern of a file — in the repo or on the disk | Slot · `Struc_` |
| A tool mechanism that differs by system (hook · guard · session) | `_Host` |

- The test: carry the sentence to another repo and it is still true word for word ⇒ it is not constitution.
- A sentence that has meaning only for one kind of file is still a law or a skill; declare the paths in `gate.json › read` or in the hook. A repo
  without that kind of file does not trigger the hook.
- Two parts say the same thing ⇒ merge. One part says two things with different homes ⇒ split.

### 7.2 Adding · merging · retiring
- Only when the requester approved it (`Rule_Gate_79_HarnessEdit`). How to build the machine check: `Skill_Harness_RuleGate`.
- Adding a slot: the next number (numbers are never reused), one role per slot, all four sections written; add its name to `structure.json` of the frame.
- Adding a layer or a new role on the disk: a new slot in the frame of that layer; a real folder that existed before and has no slot is reported by
  `conform --layout` as an unknown folder until HS has a slot for it.
- Retiring: keep the number, move into `Archive/` with the place that took the content.

### 7.3 Own slots — HS is the default frame, not a constraint
- HS is the default set of frames. Anyone who uses zemory can add slots of their own, write parts of their own, or
  rebuild HS as they like (they pay the tokens of the agent that does it). Zemory measures each repo by the HS that repo itself uses.
- Registering a slot of one's own: write it like any slot (`_Slot/<Region>_<NNN>_<Name>/`, §4), through the same checks as a new slot
  (`Rule_Gate_85` · `slot-overlap`: declare `checked:` and say how it differs from existing slots). Do NOT add its name to `structure.json`
  of the frame — an own slot does not change the frame.
- Used at two levels:
  1. **A set:** Harness screen › building sets › the shelf of own slots: drop the slot into the set. A slot the frame already has cannot be dropped. Every repo on that set
     receives the slot.
  2. **One repo:** declare it in the repo's `docs/.harness.json`: `"slots": ["<slot name>"]`, then `zemory sync --standard`. Only that
     repo receives it; the set does not change.
- The base logic is not touched: an own slot only ADDS. It never edits, removes or renames a slot of the frame; the same path as an existing slot
  is blocked by `slot-overlap`; a disk-layout slot (`scope: layout`) is not used as an own slot of a repo.

## 8. A repo writes its constitution

1. Every frame law in `01_LAW/_Cons/` has a template `Cons.md` (`status: template`). Rewrite it for the product and set
   `status: written`; not applicable ⇒ `status: n/a` and one line of reason.
2. An invariant that belongs to no frame ⇒ an article of its own `Cons_<Kind>_<101+>_<Name>/Cons_<Kind>_<101+>_<Name>.md`.
3. Several repos share an invariant ⇒ write it once in the central repo; each repo that uses it writes a `Cons.md` pointing at the central
   repo and adds only what is its own.
4. A constitution only tightens the shared laws, never loosens or contradicts them.
5. `conform` is red while a frame is unwritten; read-first demands reading every written `Cons.md` before any work of the session.

## 9. Bringing an existing repo to the standard

Hold the repo's constitution and its own old laws against HS:

- A sentence that repeats a shared law ⇒ dropped from the repo.
- A sentence that is a way of working ⇒ moved into a skill (the repo's or HS's).
- A sentence that is a product invariant ⇒ copied into the `Cons.md` of the matching frame, or made an own article from 101.
- A sentence against a shared law ⇒ corrected by the shared law.

`zemory sync --standard` moves the old layout to the new names (`01_RULES` · `02_CONSTITUTION` → `01_LAW/_Rule` · `_Cons`,
`03_STRUCTURE` → `02_STRUCTURE`, `04_SKILLS` → `03_SKILLS`, `05_TODO` → `04_TODO`, `06_CHANGES` → `05_CHANGES`).

## 10. Syncing parts into a repo

- `01_LAW/_Rule` · `02_STRUCTURE` · `03_SKILLS` are overwritten from HS; a copy the repo edited by hand is merged three ways.
- `01_LAW/_Cons`: frame law files follow HS; a written `Cons.md` and own articles from 101 are never touched; a new frame is
  added together with its template `Cons.md`.

## 11. A complete example — the organisation `Acme` on a new machine

```
D:\
├── Workspace\Company\Acme\Dept_SALES\        zemory init → set Dept      (owner: Acme_Manager · uses.data: _DB_Warehouse)
├── Workspace\Company\Acme\_DB_Warehouse\     zemory init → set AppData   (provides: data)
├── Workspace\Company\Acme\_DB_Log\           zemory init → set LogCenter (provides: log)
├── Workspace\Company\Acme\_Glossary\         Syncthing (provides: glossary)
├── Workspace\Personal\Apps\MyTool\           zemory init → set App
├── Software\Dev\VSCode\{App,Setup}\
└── _ConfigVault\git\ · _ConfigVault\ssh\
```

1. `zemory conform --layout D:\` ⇒ clean.
2. `zemory conform --layout D:\Workspace\Company\Acme` ⇒ clean; a folder `Dept_sales` (lower case) ⇒ unknown folder — rename it
   `Dept_SALES`.
3. In each repo: `zemory init` with the set of its role; `zemory conform` ⇒ clean.
