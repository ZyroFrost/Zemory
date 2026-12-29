---
id: Rule_21
aka: 02-21
name: what-enters-git
version: 24
kind: action
code: 03_Safety
checked: [Rule_Gate_50_Git, Rule_Gate_24_EolKeep, Rule_Gate_01_DoneMeansRun, Workspace_143_Workspace, Skill_Harness_SyncPath]
from: _Store/01_LAW/_Rule/03_Safety/Rule_Gate_21_WhatEntersGit @v24 #6a5785e30b35
---
# Rule_Gate_21_WhatEntersGit — What never enters git

## What
Three things never go into git: real secrets, real data, and heavy binaries without LFS. Tracked files only name where a secret is
read from (an environment variable or a vault entry), never its value. A secret has exactly one home, chosen by whose it is: a
login to a system, and every secret that is a FILE, lives in the machine's `_ConfigVault`; any other text secret of one repo alone lives in
that repo's `.env` — the repo's ONE private home.

## When
- About to stage or commit a file.
- Writing a setting that needs a password, key or connection string.
- Adding data or a heavy binary file to the repo.
- Carrying a repo, or a file of it, to another machine.

## Do
1. Real secrets (password · key · connection string · vault · `.env`) never go into git, encrypted or not.
2. A tracked file (`config/` · `*.example.*` · `.env.example`) names only where the value is read from (an environment variable such
   as `password_env`, or a login's key in the vault such as `DB_MAIN_LOGCENTRAL_READER_PASS` in `_ConfigVault/sql/credentials/logins.env`), never the value.
3. One home per secret, by whose it is:
   a. A login to a system that a program or an agent uses, also when one repo alone uses it — a database login, an ssh key, an
      API account with its API key or token, a VPN profile — lives in
      `_ConfigVault/<tool>/credentials/` (`ConfigVault_151_ConfigVault`), one copy for the whole machine, shared by every repo that
      uses that login. Scripts read it at run time and never print it or copy it into a repo.
   b. A text secret that belongs to one repo alone (the password of one department's workbook, a key only its product uses; never a login
      to a system, which is 3a) lives
      in that repo's `.env` at the root, blocked by `.gitignore` — the ONE private home of a repo; code reads it by name
      (`vault_conn.private(<NAME>)`).
   c. A secret that is a FILE (a certificate, a `.pvk` / `.pem` key, a token file) lives in the machine vault, shared ones in
      `_ConfigVault/tls/`, one repo's own in `_ConfigVault/certs/<repo>/`; `.env` holds nothing about it. Such a file moves only
      as a whole file (`cp` · `scp` · `rsync` · `Copy-Item`, or `cat` sent to a new file with `>`): its contents never show in
      the session, never go through a pipe to another command and are never written into another file.
   d. No other place: no secret folder inside a repo (`data/secrets/` is retired), no per-repo encrypted vault, no copy of a
      vault login inside a repo.
4. To another machine: a repo's `.env` is carried only as the `secrets` of a deploy manifest; `_ConfigVault` is never carried by a sync tool and
   goes by hand over a safe path (a command such as `scp` that the person runs or asks for). Never through git.
   The machine-to-machine channel of zemory, when it carries a repo's folder, never takes `.git` · `.env` or any other secret file · `data/` ·
   `exports/` · `external/` · a database file · the guard's state (`docs/.harness-state`). A repo under `Workspace/Company/`, whatever its
   kit, never travels by it until the person opens that repo by name. Which repo goes which way: `Workspace_143_Workspace` § Sync.
5. Real data (sources · extracts · customer data) never goes into git. The repo keeps only small fake samples, enough to open the
   product. Where: the data and sample slots of `02_STRUCTURE`.
6. Heavy binaries (`.pbix` · `.twb` · `.fig` · `.psd` · model weights) are not committed directly; they follow the LFS lines in
   `.gitattributes`.
7. A secret the person must supply ⇒ open a window of its own where the person pastes it straight into its home (3a-3c); the
   agent never asks for the value, never sees it and never echoes it.

## Example
- Situation: a job in the log repo needs the read-only SQL login that the warehouse server gave it; two other repos use the same
  login.
- ✗ Wrong: write the connection string with the password into a committed config file; or put a copy of the password in the
  `.env` of each of the three repos, so changing it means finding every copy.
- ✓ Right: the password sits once, on the line `DB_MAIN_LOGCENTRAL_READER_PASS=` of `_ConfigVault/sql/credentials/logins.env`; the config of
  each repo names the login and the server; the job reads it at run time.

## Check
- The pre-commit check blocks a file with a secret name (`secretNames`) from being staged, also for commits made by a person (Do 1, 4).
- A hook blocks a write that puts a secret VALUE into a tracked code or setting file (a literal password · a connection string with
  a password · a private key · a cloud access key); the pre-commit check looks for the same patterns in the staged diff. Passed: a
  value read from an environment variable · a placeholder (`<password>` · `changeme`) · `.env` · `.md` text. A committed
  example copy (`.env.example` · `.sample` · `.template`) is judged, an unquoted config value (`password: hunter22x`) counts, and a
  shell command that writes a file (`>` · `Set-Content` · `tee`) is judged like a write.
  Test files: one reminder per file in a session (fake passwords are normal). Secrets have no flag that lets them pass (Do 1, 2).
- The guard blocks a shell command that shows a key file's contents (`cat` to the screen · `head` · `base64` · `xxd` · a pipe ·
  `>>` into another file) and the Read tool on a key file; a whole-file copy passes (Do 3).
- Guard hook `hook_data.cjs`: a `git add` or `git commit <paths>` naming a data file (`.csv` · `.xlsx` · `.parquet` · `.db` ·
  `.sqlite` …) under a real-data folder (`data/` · `exports/` · `raw/`) or over 1 MB is blocked; a sample under `fixtures/` ·
  `samples/` · `test(s)/` passes (Do 5).
- Guard hook `hook_ask.cjs`: a sentence the agent shows, or a call's description, that asks the person to give, paste or type a
  password, API key, access token or connection string into the chat is blocked; a sentence that sends it to its home (a
  window, `.env`, the vault, the app's own sign-in) passes (Do 7).
- Guard hook `hook_lfs.cjs`: a `git add` or `git commit <paths>` naming a heavy binary (`.pbix` · `.twb` · `.fig` · `.psd` ·
  model weights such as `.onnx` `.safetensors` `.gguf`) in a repo whose `.gitattributes` has no `filter=lfs` line for that
  extension is blocked; a quoted commit message is not read (Do 6).
- What the channel of zemory carries is decided by the channel's own code, which must refuse, on sending and on receiving, what Do 4
  keeps back; no hook of this law sees it (Do 4).
- `_ConfigVault` is outside every repo, so git never sees it; writing there is a write outside the project (`Rule_Gate_44_RepoScope`).
- Whether a secret sits in the right one of the two homes (`_ConfigVault` · `.env`) is judgment.

## Links
- Repo declares: `Cons_Gate_14_Access` — the repo declares its secrets and access
- Related: `ConfigVault_151_ConfigVault` — the machine's vault, home of logins
- Implements: `Skill_Harness_SyncPath` — secrets and repos to a second machine
- Related: `Workspace_143_Workspace` — which way each kind of repo goes
