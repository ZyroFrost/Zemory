---
id: Skill_Machine_DownloadsTriage
name: downloads-triage
version: 5
type: process
machine: true
description: Empty the Downloads folder of this machine the safe way - read every item, find whether a copy already lives in its right place (by hash), move what has no home yet to the right repo, case, design folder, vault or personal folder, and delete the Downloads copy only after the copy is proved identical. Machine-level skill, owned by no repo; any session may run it, inside a repo or outside. Use when asked to clean, sort or tidy Downloads. Vietnamese triggers - "dọn download", "dọn dẹp download", "sắp xếp download", "file trong download để đâu", "dời file download vào đúng chỗ".
---

# downloads-triage — every file in Downloads goes home, nothing is lost

Downloads (`%USERPROFILE%\Downloads`) belongs to the whole machine, not to one repo: it holds company work, study
projects, personal papers and secrets side by side. This skill decides where each item lives, proves the copy, then empties
Downloads.

## Rules that never bend
1. **Delete only a proved copy.** A file leaves Downloads only when an identical copy sits at its home (proof below), or when
   the requester calls it junk / says delete. Proof first, delete second, in two separate commands.
2. **Ask when the home is not certain.** Propose a table (file · what it is · proposed home · why) and wait; never guess an
   owner. A correction from the requester (which repo a file belongs to) overrides your reading.
3. **Never print a secret.** Recovery codes, `.env`, `.ovpn`, keys, tokens: check presence by hash or key names only, never
   echo values. Moving a secret = copy + hash compare, without opening it.
4. **Data from someone's personal machine is not kept** (browser caches, disk dumps): extract only what a case needs, then
   delete the rest.
5. **Repo gates still apply.** Run from inside a repo, every write outside it needs that repo's approval flag
   (`docs/.harness-state/.allow-outside`, `.allow-delete`), one per action, created in its own command. A session opened at
   `D:\Workspace` (no harness) avoids this.
6. Writing into another repo: other sessions may be working there (`zemory peers --repo <repo>`). Write only the files you
   create; commit them with `git commit --only <paths>`; leave that repo's own edits alone.

## Steps
1. **List** Downloads with size and date (`Get-ChildItem -Force`), folders included. A folder named like
   `Microsoft.RemoteDesktop_8wekyb3d8bbwe!App` is the Remote Desktop clipboard cache, not an app install.
2. **Read each item** before judging (skill `doc-read-office` for Office/PDF; render a scanned PDF page to an image; open
   images). Check the real type by header bytes: a `.tmp` can be a PNG; Zalo names (`z<digits>_<hash>.jpg`,
   `<digits>_..._g<digits>_<hash>.jpg`) say nothing about content.
3. **Look for an existing copy** — same size first, then hash:
   - plain files: `Get-FileHash` against same-size files under `D:\Workspace` (and the target area).
   - Office files uploaded to SharePoint gain `customXml/*` + `docProps/custom.xml` and edited rels ⇒ compare part by part,
     not the whole file. OLE (`.xls`) gains `MsoDataStore` ⇒ compare streams.
   - archives (`.7z` `.zip` `.rar`): list entries (`7z l -slt`), compare each entry's CRC/size to the extracted copies, or
     extract to scratch and hash. A venv inside an archive needs no copy (rebuildable).
   - a secret: compare key names / counts against the vault file, not values.
   - global memory: `zemory memory search "<file name>" --all` tells which session used the file.
4. **Route** with the table below; propose, get the requester's word, then move: copy → hash equal → delete source.
5. **Report** per file: kept where · deleted why (copy at …) · still waiting on the requester. Clean your scratch.

## Where things go (this machine, measured 2026-11-20)

`<Org>` = the organisation's folder under `D:\Workspace\Company\`.

| What it is | Home |
|---|---|
| input file of a scheduled task (e.g. FA monthly report files) | the task's input on SharePoint `DataInput/<DEPT>/Raw/<Task>` — never left local |
| document / evidence / quote / notice of one department's work | a case in that department's repo: `D:\Workspace\Company\<Org>\Dept_<X>\tasks\<X>_Case_<Topic>\spec.md` + `data\<case>\01_raw\` (received) or `03_output\` (produced); add the INDEX row in `content\README.md`. Check the INDEX first — same topic ⇒ reopen that case |
| design mockup / UI sample image of an app or repo | `<repo>\docs_visual\` (sub-folders allowed: `design\`, `ref\`); name it for what it shows (`mau_sales_dashboard_<date>.png`) |
| architecture / network diagram | `docs_visual\` of the infrastructure app (`_Project\ERP\Infrastructure`) |
| logo | `D:\Workspace\Company\<Org>\_Design\Assets\Logo\` (keep the high-res original beside the small one) |
| HTML / web template, icon pack | `_Design\Web_Template\<Name>\` · `_Design\Assets\Icon\<Group>\` |
| sample clip of an interface effect | `_Design\Assets\Effect\` + its line in the `README.md` there; a clip meant for one app only ⇒ that repo's `docs_visual\ref\` |
| vendor / API / ERP reference doc of an app | `<app repo>\docs\source\` (e.g. `_Project\ERP\CRM\docs\source`, `_DB_ERP\docs\source`) |
| study project material | that project's repo `docs\` / `docs_visual\` (e.g. `D:\Workspace\Personal\StudyProjects\...\OpenRCA_3BoysAI`) |
| installer (`.exe` `.msi` setup) | `D:\Software\<Group>\<App>\Setup\`; a name clash ⇒ add the date, keep both |
| secret of the organisation (SQL, API, mail, VPN, certs) | org vault `D:\Workspace\Company\<Org>\_ConfigVault\<kind>\` |
| secret of a personal account / machine tool | machine vault `D:\_ConfigVault\<tool>\credentials\`; the vault `README.md` row says whose account it is; the file name says account + kind + date, not the word "personal" |
| personal paper, event ticket, CV-like item of the requester | `D:\Documents\Profile\` (events: `Events\<yyyy-mm>_<Event>\`) — not under `Company\` |
| old harness / tool template | that tool's `attic\` |
| Remote Desktop clipboard cache, browser temp, `.tmp`, sync-ignore templates of a retired layout | junk once each item is proved to exist elsewhere or to be obsolete |

Unsure which department owns it? Ask; offer the two likeliest homes and why.

## Check
- Downloads ends holding only items the requester chose to keep.
- Every deleted item has a named copy (path) or the requester's word "junk / delete" in the report.
- No secret value appears in any output.
