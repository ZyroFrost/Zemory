---
id: Rule_90
name: app-family-contract
version: 14
kind: judgment
code: 05_Domain
checked: [Rule_Gate_35_OneHome, Rule_Keys_80_SharedChangeImpact, Skill_App_Base, Skill_Db_Base, Skill_Task_VmAutomation, Struc_Repo_SystemManager, Struc_Repo_AppData, Skill_App_SneatGlass, Frontend_173_Shell, Skill_Harness_RuleGate]
from: _Store/01_LAW/_Rule/05_Domain/Rule_Keys_90_AppFamilyContract @v14 #d8c04ecf50a3
---
# Rule_Keys_90_AppFamilyContract — An app of a family uses the family's one database, its one sign-in, its one admin screen and its log codes

## What
Apps that belong to one family (repos with role `app`, managed by a `system-manager`, using an `app-data` repo) share five
things and never build their own copy: the family's one transactional database, the `system-manager`'s one sign-in, its one admin
screen for roles, the operation-log codes kept by the `app-data` repo, and the frame of the surface kept by the `system-manager`.
The `system-manager` holds only what is shared — the frame,
gateway, the sign-in, the admin screen and the links to the apps; every app serves its own pages and its own API.

Why a law of its own: `Rule_Gate_35_OneHome` asks for one home per thing but names no home across the repos of a family;
`Skill_App_Base` and `Skill_Db_Base` teach how, not this duty; the structures `Struc_Repo_SystemManager` and
`Struc_Repo_AppData` declare the roles but give them no duty toward each other.

## When
- Building or changing an app of a family: a table it needs, sign-in, roles, an admin screen, logging, its pages or its API.
- Someone proposes a database of its own for one app, a sign-in page or an admin screen inside one app, or putting an app's pages
  or API inside the `system-manager`.

## Do
1. Data lives in the family's one database, kept by the `app-data` repo. An app gets no database of its own, a large app
   included. A new table or column ⇒ ask the `app-data` repo; the app never changes structure (`Cons_Gate_11_WriteBoundary`).
2. Identity is shared: one account per person for every app. Roles are per app (one role per person per app), granted from the
   `system-manager`'s one admin screen; an app builds no admin screen of its own. The role set of each app is one table of the
   family's database, kept by the `app-data` repo; the admin screen and every app read it from there, neither keeps a copy in its
   code, and a changed set is a change of the `app-data` repo, never code. Every role sits on one fixed frame of four levels that
   means the same in every app; a higher level holds every right of the lower ones; an app takes only the levels it needs, never
   a level outside the frame. A person grants only a level below their own, in an app where they hold it; an app's `admin` is
   granted by the `system-manager`'s `admin`. The `system-manager` keeps this standard and checks it when it writes a role. A job
   title or a department is not a role.
3. Every app writes each event of six groups as one row of the family's operation log: sign-in · end of session · access denied ·
   account and role changes · free-form data queries · settings that affect other users. Codes and levels come from the
   `app-data` repo's contract table; a code not in it ⇒ ask that repo to add it first. Never log passwords, tokens or connection
   strings. Each row names the person AND the repo that acted: an agent acts with the person's own account, and the repo it runs
   in is recorded beside that account. The repo's name is attribution only, never a permission.
4. Sign-in is shared: the `system-manager` has the family's one sign-in page and issues the one session. An app reads that session
   from the family's database on its own backend, checks its own role there, and sends a person without a live session to the
   `system-manager`'s sign-in with the address to come back to. An app has no sign-in page, no session cookie of its own and no
   password screen; signing out and changing a password go through the `system-manager`. A session the app cannot CHECK is not
   "signed out": the app keeps refusing access and never sends the person to the sign-in for it.
5. The `system-manager` holds only the shared parts: the gateway (one address, one path per app), the sign-in, the admin screen
   and the links to the apps. Every app serves its own frontend and its own backend under its own path; the `system-manager` never
   hosts an app's pages or business API, and apps never call each other through it. What two apps share is the family's database.
6. The frame of the surface is ONE package kept by the `system-manager` and published as numbered builds. Every app wears the
   build whose number it pins and builds only the content of its pages; it never draws or patches a part of the frame — a fault of
   the frame is fixed and published by the `system-manager`, a part the app needs is added to the frame.
7. How each duty is done: `Skill_App_Base` § An app of a family (the role frame, the log row, the shared sign-in, the cases),
   `Skill_App_Shell` and `Skill_App_ShellUse` (the frame).

## Example
- Situation: a new reporting app needs its viewers' roles and wants to record who opened which board.
- ✗ Wrong: give the app its own database with a `users` table, an admin page to grant roles, and log codes made up on the spot.
- ✓ Right: add one app row in the family's database, have the roles granted on the `system-manager`'s admin screen, and log
  sign-in, denials and role changes with the `app-data` repo's codes; viewing a board is not logged.

## Check
- Keyword reminder: a request about an app's own database, its own or the shared sign-in, an admin screen, roles, the operation
  log or the shared frame shows this law; the rest is judgment.
- `zemory conform` accepts `frontend/shell/` only in a repo assembled from `Struc_Repo_SystemManager`.
- Do 1-7; judgment: where an app keeps its data, sign-in, roles, log rows and frame is read from its design and code across the family's repos.
- Do 7; no duty: it points at the skills that hold the how.

## Links · Liên kết
- Implements · Thi hành: `Skill_App_Base` — how an app of a family is built · cách dựng một app của hệ
- Implements · Thi hành: `Skill_App_Shell` — the system-manager keeps and publishes the frame · repo quản hệ giữ và phát khung
- Implements · Thi hành: `Skill_App_ShellUse` — an app wears the frame at the number it pins · app mang khung ở bản nó ghim
- Implements · Thi hành: `Skill_App_SneatGlass` — which part of the kind the frame builds, which the app · phần nào của kiểu do khung dựng, phần nào do app
- Repo declares · Repo khai: `Cons_Gate_11_WriteBoundary` — the app writes data only, never structure · app chỉ ghi dữ liệu, không ghi cấu trúc
- Related · Liên quan: `Rule_Gate_35_OneHome` — one thing, one home · một thứ một nhà
