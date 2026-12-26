---
id: Struc_Repo_Reference
name: repo-reference
version: 4
profile: non-app
label: REFERENCE
intro: : the shared reference repo — glossary, records of the old systems, original report templates; for looking up only, no work runs in it
ask: ; a repo other repos only look things up in is REFERENCE
index-role: the table of contents of the slots, written by the machine at sync, never edited by hand
trigger: creating · renaming · moving a folder · asked "where does this go" · `conform` reports a mismatch
checked: [Struc_Region_Workspace, Struc_Repo_Dept, Struc_Repo_NonApp]
---
# Struc_Repo_Reference

The structure standard of a reference repo: every slot of `Struc_Repo_NonApp` (declares `extends`).

## Role

- Provides, depending on the repo: `glossary` (the terms table) · `legacy` (old-system records) · `design` (`_Design\`: the report templates of each tool and the interface assets, Design_172).
- Manages no repo and belongs to none.
