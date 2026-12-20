---
id: Skill_App_Release
aka: dev-release
name: app-release
replaces: [Skill_Dev_Release]
version: 10
checked: [Rule_Gate_50_Git]
type: process
description: Release a build of an app - pick the version number, read the version that is running, check the tree before pushing, and push with the bump in the same commit. Use whenever a build is about to be pushed or packaged, or a release, publish, bump or deploy is asked for. Vietnamese triggers - "lên version", "phát hành", "đóng gói", "đẩy bản mới", "push bản build".
from: _Store/03_SKILLS/Skill_App_Release @v10 #eb71d3ca1379
---

# app-release — releasing a build

> Applies when the batch being pushed carries a build (touches `backend/` · `frontend/` · the version file). The right to push still follows
> `Rule_Gate_50_Git`: push only when the request carries a push order.

## 1. Checks before pushing

- Run the repo's gate or lint; red ⇒ stop.
- `git status` lets no real data or secret slip in (`Rule_Gate_21_WhatEntersGit`).
- Go through `04_TODO`: items this batch finished are closed by `Rule_Gate_38_TodoDoor`.

## 2. Choosing the number

- Each release carrying a build is a new number; never release again under an old number, two builds on the same day are two numbers. Other
  machines decide whether to update by comparing numbers: two different builds with the same number ⇒ a machine already on that number does not see the new build.
- The new number is greater than the number running at the real release place: read that number before setting it (the shared folder · the release page ·
  the version file of the running build); unreadable ⇒ ask, never add from memory.
- Choose the column by the work requested, not by the amount of code changed:

| Column | When |
|---|---|
| 1 (major) | touches the structure, or adds a very large feature |
| 2 (minor) | adds or extends a feature |
| 3 (patch) | fixes a bug of an existing feature |

- A run of patches pushed back to back in one batch ⇒ one number for all.
- A batch touching only docs ⇒ push without raising the number: docs produce no build, raising the number announces a new build when there is none.
- An app not yet in official use stays below 1.0 (`0.x.y`): a feature added raises the middle number, a fix the last.
- It goes to **1.0.0** only when it runs officially: every feature it needs is in and no known bug is left open (its `04_TODO` holds
  no bug item and its gate is green). The person names that moment; the agent never raises an app to 1.0 on its own.
- An app already at 1.0 or above keeps its numbering.
- A change to the look, or making a button that is already there work, is the last number.

## 3. Pushing

- Raise the number in the version file (`package.json` · `pyproject.toml` · the platform's file) + commit + push at the same point.
- A fix that only needs to take effect on the machine running it ⇒ rebuilding is enough, no push needed.
- An app the person checks on its server: a change done with its checks green is raised and deployed there in the same turn, and
  the reply gives the number and the health the server answers; the person checks the real build, never a screenshot of a local
  one. The push stays a separate order (`Rule_Gate_50_Git`).
- Still ask first: force-push · deleting a tag or branch on the remote.
- Machine check: the guard refuses a `git push` that carries code while the version file still holds the number upstream has -
  the first found of `package.json` · `pyproject.toml` · `Cargo.toml` · `app/build.gradle(.kts)` (`versionName`). A repo whose
  number lives elsewhere names that file in its constitution and adds it to the guard.

## Implements · Thi hành luật
- `Rule_Gate_50_Git` — one batch, one version number; push on command · một đợt một số phiên bản; đẩy khi có lệnh
