---
id: Skill_Own_InstallSwitch
name: install-switch
version: 2
type: process
description: Switch a machine between the two zemory installs - native (Windows) and Docker (WSL) - in either direction, carrying the memory store across and leaving NOTHING of the other install behind (shortcuts, autostart, the zemory command, hooks, a container that comes back). Use whenever a machine moves from Docker to native or native to Docker, when reinstalling zemory, or when an old shortcut/command still opens the other install. Vietnamese triggers - "chuyển về cài thẳng", "bỏ docker", "chuyển sang docker", "cài lại zemory", "trả lại cài pc", "startmenu mở bản cũ", "lối tắt mở bản cũ", "cài bên này bên kia sót".
---

# install-switch — changing the kind of zemory install on a machine, with nothing of the old one left

## Used for
A machine runs **exactly one** zemory: native (daemon `dist\zemory.exe` on Windows) or Docker (container `zemory` in the WSL
distro). Changing the kind = moving Global Memory (GM) to the new install + closing every way into the old one. One way in left
open ⇒ a shortcut, a hook or the `zemory` command still opens the old install with the old GM: the person sees "it does not
start", or sees old data.

Laws that apply: GM is source data (constitution article 3) — copy, check, only then switch; never delete the source copy
(`Rule_Gate_10_DestructiveOps`). The GM folder holds only `global_memory.db` (+ `-wal`/`-shm`, constitution article 18). A write
outside the repo (`D:\_ConfigVault`, `%APPDATA%`, the Registry, `.wslconfig`) needs the person's permission in the session
(`Rule_Gate_44_RepoScope`).

## Calculates
No figure: the result is a machine that runs one install, whose GM holds every session and message of the old one, and with
no command, shortcut, autostart, hook or MCP line left that opens the other install (the counts of § How to check).

## Where
- Native: daemon `dist\zemory.exe dist\cli.js ui`, command `NPMGLOBAL\zemory{,.cmd,.ps1}`, shortcut `Zemory.lnk` → `%APPDATA%\zemory\launch.vbs`.
  `NPMGLOBAL` = the folder `npm prefix -g` prints; by the disk standard `Software\Dev\NodeJS\Data\npm-global` on the data drive
  (`Software_149_Program`), never on the system drive.
- Docker: container `zemory` (image `zemory:local`), command `%LOCALAPPDATA%\Microsoft\WindowsApps\zemory.cmd` → `backend\scripts\host-cli.mjs`.
- Installers: `install.ps1` (to native), `install-docker.ps1` (to Docker); the machine's choice in `~/.zemory/install.json`.
- GM and `data`: `~/.zemory/location.json` → `memoryRoot` · `dataDir`.
- The inventory table of § How, step 1, lists every item each kind leaves on the machine.

## How

### 1. Inventory — what each kind of install leaves on the machine

| Item | Native | Docker |
|---|---|---|
| Daemon | `dist\zemory.exe dist\cli.js ui` (a Windows pid) | container `zemory` (`restart: unless-stopped`), image `zemory:local` |
| The `zemory` command | `NPMGLOBAL\zemory{,.cmd,.ps1}` (`npm install -g .`) | `%LOCALAPPDATA%\Microsoft\WindowsApps\zemory.cmd` → `host-cli.mjs` |
| Shortcut | Start Menu + Desktop `Zemory.lnk` → `wscript.exe %APPDATA%\zemory\launch.vbs` | Start Menu `Zemory.lnk` → `msedge.exe --app=http://127.0.0.1:4444` |
| Autostart | Startup `zemory.vbs`/`zemory.cmd` (if turned on) | Run `Zemory (WSL)` = `conhost --headless wsl.exe -d DISTRO --exec sleep infinity` |
| GM | `~/.zemory/location.json` → `memoryRoot` (usually `REPO\global-memory`) | `STORE/global-memory` in the distro (`.env` → `ZEMORY_STORE`, e.g. `/home/USER/zemory`) |
| `data` (keys · channel identity · models · config) | `location.json` → `dataDir` (e.g. `D:\_ConfigVault\zemory\data`) | `STORE/data` |
| The machine's choice | `~/.zemory/install.json` `runtime: native` | `runtime: docker` |
| Hooks of Claude Code/Codex | `~/.claude/settings.json` calls `zemory hook …` (the same string for both — which install answers depends on which `zemory` command comes first in PATH) | same as native |
| Machine-level MCP line of Claude Code | `~/.claude.json` → `mcpServers.zemory` = `node NPMGLOBAL\node_modules\zemory\dist\cli.js mcp` | `node REPO\backend\scripts\host-cli.mjs mcp` (the shim passes `mcp` into the container) |

The Desktop may be inside OneDrive (`ONEDRIVE\Desktop`) — scan both.

### 2. Docker → native

1. **Stop the container and turn its autostart off — do not delete it:** `docker update --restart=no zemory && docker stop -t 60 zemory`.
   Container · image · `STORE` stay as they are (the next Linux trial uses them again).
2. **Rename the Docker command AT ONCE**, before every other step: `WindowsApps\zemory.cmd` → `zemory.cmd.docker-shim`. While the
   old name is there, the hooks of every session on the machine still go through `host-cli.mjs`; its versions ≤ 4.19.2 even start
   a stopped container again.
3. **Copy GM out:** `robocopy \\wsl.localhost\DISTRO\STORE\global-memory TEMPDIR (a folder beside memoryRoot) global_memory.db
   global_memory.db-wal global_memory.db-shm /J` (copy all three — nobody writes any more, so the three agree).
   Check: `sha256` of each source file = its copy. Only then swap: the old native GM → `DATADIR\backups\` (renamed, not deleted) ·
   the new three into `memoryRoot`. Open GM once: count `sessions`/`messages` + `MAX(timestamp)` (= the last message before the
   stop), `wal_checkpoint(TRUNCATE)`, `integrity_check` = `ok`.
4. **Merge `data`:** back up the native `dataDir` (without `models`) into `DATADIR\backups\native-before-DATE` → `robocopy
   STORE\data DATADIR /E /XD backups cockpit cache`. Compare first: `share.key` + `secrets\channel\device.key` have the same hash
   on both sides (different ⇒ stop and ask — with a changed channel identity the other machine sees a stranger). `config.json`: take
   the Docker one, keep the keys that are right only on Windows (paths — e.g. `ignoredRoots`).
5. **Install native:** in the repo `node backend/scripts/fetch-prebuilds.mjs` · `npm ci` · `npm run build` · `npm install -g .` ·
   remove Run `Zemory (WSL)` (write its value down first) · `install.json` `runtime: native` · `zemory setup --shortcut` ·
   `zemory hook install` · start it through the shortcut itself (`wscript launch.vbs`) · `zemory memory scan`.
6. **Declare the machine-level MCP line again:** `zemory setup mcp` — when the row `claude-code … (user scope)` says `⚠ Docker line,
   native PC`, run exactly the repair command it prints (`claude mcp remove zemory -s user`, then `claude mcp add -s user zemory -- …`);
   back up `~/.claude.json` first. When this step is missed, the Docker shim refuses on a native machine and exits at once: every
   session loses the zemory MCP tools and nothing says so.

`install.ps1` does all of §2.1–5 (its step 2c covers 3–4: it copies only when the Docker GM is newer than the native one;
`ZEMORY_MIGRATE=plan` prints the decision and writes nothing, `=0` skips it). By hand when: `location.json` has no
`memoryRoot`/`dataDir`, or `share.key` / `device.key` differ between the two sides (the installer stops and says so — the person
chooses which identity the machine keeps).

### 3. Native → Docker

Run `install-docker.ps1` (its steps 4–6: stop the native daemon · remove it from Startup · `npm uninstall -g zemory` · move the native
GM into `STORE` when the Docker GM is still empty · build the container · Run `Zemory (WSL)` · `install.json` docker · the command
`WindowsApps\zemory.cmd` · the Start Menu shortcut · a Desktop shortcut, the OneDrive Desktop included, that still points at the native
`launch.vbs` ⇒ points where the Start Menu one does). By hand when:
- the Docker GM is NOT empty ⇒ the installer does not move GM: copy it yourself by §2.3 in the other direction, with the same checks;
- `%APPDATA%\zemory\launch.vbs` is still there: harmless when no shortcut points at it (§ How to check point 2);
- the machine-level MCP line still calls `dist\cli.js` of the native install: `zemory setup mcp` says `⚠ native line, Docker PC` (or
  `⚠ wired, file missing` when `npm uninstall -g` has removed that file) ⇒ run the repair command it prints, through the Docker
  `zemory` command, so the new line points at the shim.

## How to check
The check "nothing of the old install is left" — run all of it, write the numbers into `05_CHANGES`:

1. `Get-Command zemory -All` ⇒ one family only (native: `NPMGLOBAL\…` · Docker: `WindowsApps\zemory.cmd`).
2. Every `Zemory.lnk` in Start Menu · Desktop · OneDrive Desktop · Startup ⇒ points at the new install (print `TargetPath` + `Arguments`).
3. Run keys: native ⇒ no `Zemory (WSL)` left; Docker ⇒ it is there, and Startup holds no `zemory.vbs`/`zemory.cmd`.
4. `/ping` ⇒ `runtime` is the new install's; MEASURE AGAIN after 5–10 minutes and after a hook of another session has run (an old
   install that comes back by itself has happened — `docker inspect -f '{{.RestartCount}} {{.State.StartedAt}}' zemory` + `docker
   events --filter container=zemory` say who started it).
5. Native: `docker ps -a` ⇒ `zemory Exited`, `RestartPolicy = no`. Docker: no `zemory.exe` runs on Windows any more.
6. The GM folder of the new install holds only `global_memory.db` (+ `-wal`/`-shm`); sessions/messages ≥ the counts of the GM check.
7. Channel: the daemon log has a session `#n` with the other machine right after the start (the identity was kept).
8. From a phone / a browser: open the shortcut, the Projects screen shows its cards, the Chat tab loads.
9. MCP line: the row `claude-code … (user scope)` of `zemory setup mcp` = `✓ wired` (or `· not wired` when the machine never declared
   it) and `claude mcp get zemory` ⇒ `✔ Connected`. An open session keeps its old connection: `/mcp` to connect again, or open a new
   session.

## Implements
- Constitution article 3 (source data) — GM is copied and checked, the source copy is never deleted (§ How, step 2.3 and 2.1).
- Constitution article 18 — the GM folder holds only `global_memory.db` (+ `-wal`/`-shm`), checked at § How to check point 6.
