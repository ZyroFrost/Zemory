---
id: Cons_119
aka: 01-19
name: no-bloat
version: 2
kind: content
---
# Cons_Core_119_NoBloat NO BLOAT — temporary files, caches and backups CLEAN THEMSELVES; the space CAP has a machine check and CANNOT be passed.

**NO BLOAT — temporary files, caches and backups CLEAN THEMSELVES; the space CAP has a machine check and CANNOT be passed.** A machine holds the cap; a cap one may pass by oneself is a useless law.
    - **Scope:** everything zemory produces that is not original data — Docker's build cache · leftover images · automatic GM backups · a session's scratch folder · temporary channel blocks and files. GM (`global_memory.db`) is original data and is never deleted by itself (article 3).
    - **Automatic backups** (`forget` · `redact` · every command that backs up before writing): only the **2 newest** of each GM are kept; the command that makes one deletes the older ones right after. A copy the person saved to a path of their own is not deleted.
    - **Rebuilding the Docker install: one way only,** `backend/scripts/docker-rebuild.sh` (the first install: the installer `install-docker.*`) — it clears the build cache and leftover images BEFORE and AFTER the build, then measures the cap. A bare build command (`docker compose up --build` · `docker build`) is blocked by the guard.
    - **The cap of the Docker install: 10 GB for everything beside GM** (image + store without the GM folder); the build cache is 0 after a rebuild. Over it ⇒ `docker-rebuild.sh` exits red and names what grew; the first thing to do is clean, not raise the cap.
    - **The WSL virtual disk does not shrink by itself** when files inside are deleted: it runs in sparse mode (`wsl --manage <distro> --set-sparse true`); a disk already grown ⇒ compact it once (export/import the distro).
    - **The check:** the guard branch `docker_prune` (marker `dockerPrune: true`) blocks a bare build · `no-bloat.test` (a bare build is blocked, also after `wsl … bash -lc`; automatic backups keep 2; a named copy is not deleted) · `docker-rebuild.sh` red when the build cache is not 0 or the part beside GM is over the cap · `Rule_Gate_04_ScratchFiles` (a scratch folder holds at most 5 files).

- **Machine check:** the guard branch `docker_prune` (marker `dockerPrune`: a bare Docker build is blocked, only `backend/scripts/docker-rebuild.sh` passes) · `no-bloat.test` · `docker-rebuild.sh` red when the build cache ≠ 0 or the part beside GM > 10 GB · automatic backups keep 2 (`pruneBackups`) · `Rule_Gate_04_ScratchFiles`
