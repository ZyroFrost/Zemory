---
id: Skill_Task_Upload
aka: upload
name: task-upload
version: 18
type: process
installs: [scripts/smtp_mail.py, scripts/graph_mail.py]
description: Publish a finished deliverable to its destination (BI workspace, Drive, SharePoint, shared folder). Use when the deliverable is complete and needs to go out, or when asked to publish, push, send, or upload the report. Vietnamese triggers - "đẩy lên", "publish", "up báo cáo", "đưa lên workspace", "gửi bản cuối", "đăng lên".
from: _Store/03_SKILLS/Skill_Task_Upload @v18 #cee811226608
---

# upload — push / publish a deliverable to its destination

> Trigger: the deliverable is finished → send it to its destination (BI workspace · Drive · SharePoint · shared folder).
> See `Scripts_128_Scripts` — PULL / FILL / UPLOAD files.
>
> ⚠️ This action is **hard to undo**. Pushing over the copy in use is like `git push` — it needs clear
> approval when the destination is a real/production environment.

## Procedure

1. **CONFIRM THE DESTINATION AND SCOPE BEFORE PUSHING.** State clearly: which file, to where, over what. Wait for a yes.
2. **Keep the current copy in `attic/`** before overwriting — so it can be rolled back (the mirror of an app's
   "two-way deploy backup").
3. Run the publish script in **`scripts/`** (pbi-tools / PowerShell / API). The destination and credentials come from
   **`config/`** or `.env`, **NEVER hardcoded**.
4. **Verify at the destination**: open the copy just pushed, check a few anchor numbers. Pushed but not opened and looked at is not
   done yet.
5. **Record the publish** in `05_CHANGES.md` — once approved.
- Renaming a SharePoint file: Graph `PATCH /drives/{d}/items/{id}` with `{"name": ...}` keeps the id, the links and the version history; never delete and upload again. Moving to another site ⇒ keep the old copy read-only, not deleted.
- A delivery run that prints a data warning (WARN) stops at the dry run: name the figures and ask whether to send or wait.

## One period, one file

- The deliverable of a period overwrites the copy of that period; never a second file beside it. A wrong name made by mistake is
  removed.
- Its name follows the pattern of the original in the same folder (date · kind · period); never a name of the agent's own.
- "Is the file right?" is answered by exactly three checks, each with its number, then stop: the sources are in · everything was
  taken from the database (query it again and compare every cell; a file the pull itself wrote proves nothing) · the formulas hold
  and carry values. Anything else seen on the way is one line in the task's `spec.md`, not a new item.

## Publishing over an item on the Power BI Service

- Before renaming an item or publishing over it, open its *View item lineage*. A thin report bound to a semantic model follows
  the model's ID: publishing over the model drops the tables the thin report uses ("Something's wrong with one or more fields").
  A thin report bound ⇒ never publish over the model; publish the new copy as an item of its own.
- An item configured by another account shows its gateway page read-only and reports no gateway ⇒ *Take over* the semantic model
  first, then map its source to the region's shared gateway.
- Never bind the source through a personal-mode connection: it runs on one person's machine, and refresh fails when that machine
  is off.
- A thin report to repoint at a model republished as a new item: open it in Desktop · Transform data · Data source settings ·
  Change · pick the new model · publish replacing the same name. It needs no refresh.

## Forbidden

- Pushing before the destination is confirmed.
- Overwriting the copy in use without a backup in `attic/`.
- Taking "write the changelog" or "done" as approval to publish. **Recording ≠ publishing.**
