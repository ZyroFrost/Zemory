// Start-with-OS integration (plan 14 §6.B). Enables/disables launching the zemory
// daemon (`zemory ui`) at login, per-OS, in USER space (no admin):
//   Windows → a .vbs in the Startup folder (NOT a .cmd — see the process-detaching note below)
//   macOS   → a LaunchAgent plist
//   Linux   → an XDG autostart .desktop
// Everything is best-effort and reversible; failures fail-open with a reason so
// the UI can show "not supported here" instead of crashing.

import { execFile, execFileSync, spawn } from "node:child_process";
import { promisify } from "node:util";

// Every PowerShell call is bounded (2026-10-22: after the machine ran out of RAM, PowerShell/WMI hung for minutes, and an
// unbounded synchronous call at daemon start froze the daemon - no request answered, connections piling in CLOSE_WAIT).
const PS_TIMEOUT_MS = 15_000;
const execFileP = promisify(execFile);
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface AutostartStatus {
  supported: boolean;
  enabled: boolean;
  /** os mechanism used (startup-vbs | launchd | xdg-desktop | none) */
  method: string;
  /** path of the entry file, when applicable */
  path?: string;
  detail?: string;
}

/** Absolute path to the zemory CLI entry (dist/cli.js), resolved from this module. */
function cliEntry(): string {
  // this file compiles to dist/platform/autostart.js; the CLI is dist/cli.js — one
  // level UP (autostart moved into platform/ but this path wasn't updated, so the
  // shortcut/autostart used to target a non-existent dist/platform/cli.js).
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, "..", "cli.js");
}

/**
 * Which runtime the launchers should start.
 *
 * `dist/zemory.exe` (built by `backend/scripts/make-exe.mjs`) is node.exe carrying Zemory's
 * version resource + icon. Task Manager names, icons and GROUPS processes by the .exe, so the
 * daemon started from it — and every child spawned via `process.execPath` — shows as one
 * "Zemory" group instead of "Node.js JavaScript Runtime (6)" (user, 2026-09-07). Pure: the
 * gate feeds it platform + existence. Falls back to the current node.exe when the branded exe
 * is missing (non-Windows, or a build that skipped it) — the app must never fail to start over
 * cosmetics.
 */
export function launcherExe(opts: { platform: string; brandedExe: string; exists: (p: string) => boolean; fallback: string }): string {
  return opts.platform === "win32" && opts.exists(opts.brandedExe) ? opts.brandedExe : opts.fallback;
}

/**
 * Should THIS `zemory ui` process hand over to `dist/zemory.exe`? Measured 2026-10-07: a daemon restarted by typing
 * `zemory ui` went through the npm shim ⇒ `node.exe` ⇒ Task Manager showed "Node.js JavaScript Runtime (4)" with the Node
 * logo and its WebView2 children, instead of Zemory. Autostart and selfupdate already used `launcherExe`; the hand-typed
 * path did not. Now there is ONE way: whoever starts `ui` under a non-branded runtime is relaunched under the branded
 * one. `ZEMORY_BRANDED=1` marks the relaunched child so it can never loop. Pure — the gate feeds it every input.
 */
export function needsBrandedRelaunch(o: {
  platform: string;
  execPath: string;
  brandedExe: string;
  exists: (p: string) => boolean;
  env: Record<string, string | undefined>;
}): boolean {
  if (o.platform !== "win32" || o.env.ZEMORY_BRANDED === "1" || !o.exists(o.brandedExe)) return false;
  const norm = (p: string): string => resolve(p).toLowerCase();
  return norm(o.execPath) !== norm(o.brandedExe);
}

/** `zemory ui` started under node.exe ⇒ start it again under dist/zemory.exe (detached) and report the pid. */
export function relaunchBranded(args: string[]): { exe: string; pid: number | undefined } | null {
  const brandedExe = brandedExePath();
  if (!needsBrandedRelaunch({ platform: process.platform, execPath: process.execPath, brandedExe, exists: existsSync, env: process.env })) {
    return null;
  }
  const argv = [cliEntry(), "ui", ...args];
  // Test hook: print what WOULD be started, start nothing.
  if (process.env.ZEMORY_RELAUNCH_DRYRUN === "1") return { exe: `${brandedExe} ${argv.join(" ")}`, pid: undefined };
  const child = spawn(brandedExe, argv, { windowsHide: true,
    cwd: process.cwd(),
    detached: true,
    stdio: "ignore",
    env: { ...process.env, ZEMORY_BRANDED: "1" },
  });
  child.unref();
  return { exe: brandedExe, pid: child.pid };
}

export interface LaunchFacts {
  brandedExe: string;
  /** every running `cli.js ui` process: its executable path */
  uiProcesses: string[];
  /** content of the Startup launcher and of the shortcut launcher (null = not installed) */
  startupVbs: string | null;
  launcherVbs: string | null;
  /** a shortcut exists but the Z icon file it points at does not */
  iconMissing: boolean;
  /** files in the launcher folder that are not the launcher (old copies, backups) */
  strays: string[];
}

/**
 * The install/launch gate (user 2026-10-07: "every install point must install by the rules, logo and name… drop the extra installers").
 * Pure: facts in, one line per breach out. Measured that day: a daemon running as node.exe (shown as "Node.js
 * JavaScript Runtime") and `%APPDATA%\zemory\launch.vbs.bak-move2` still starting node.exe from a folder that no longer
 * existed. Only judged when the branded exe exists — a build without it must not read as broken.
 */
export function judgeLaunch(f: LaunchFacts): string[] {
  const out: string[] = [];
  const same = (a: string, b: string): boolean => resolve(a).toLowerCase() === resolve(b).toLowerCase();
  for (const p of f.uiProcesses) {
    if (!same(p, f.brandedExe)) out.push(`daemon runs as ${p} — Task Manager shows the wrong name and logo (restart it: \`zemory ui\` now hands over to zemory.exe)`);
  }
  if (f.startupVbs !== null && !f.startupVbs.includes(f.brandedExe)) out.push("the Startup launcher does not start dist/zemory.exe");
  if (f.launcherVbs !== null && !f.launcherVbs.includes(f.brandedExe)) out.push("the Start Menu/Desktop launcher does not start dist/zemory.exe");
  if (f.iconMissing) out.push("a Zemory shortcut points at an icon or launcher that is not this install's (the daemon rewrites it on start)");
  for (const s of f.strays) out.push(`leftover launcher file ${s} — not used by Zemory, remove it`);
  return out;
}

/** Gather the real facts for `judgeLaunch` (Windows only; elsewhere nothing to judge). */
export function launchFacts(): LaunchFacts | null {
  const brandedExe = brandedExePath();
  if (platform() !== "win32" || !existsSync(brandedExe)) return null;
  let uiProcesses: string[];
  try {
    const ps =
      "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*cli.js*' -and $_.CommandLine -match '\\sui(\\s|$)' } | " +
      "ForEach-Object { $_.ExecutablePath }";
    uiProcesses = String(execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", windowsHide: true, timeout: PS_TIMEOUT_MS }))
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    uiProcesses = [];
  }
  const startup = autostartStatus().path;
  const vbs = winLauncherVbs();
  let strays: string[];
  try {
    strays = readdirSync(dirname(vbs)).filter((n) => n.toLowerCase() !== "launch.vbs" && /\.(vbs|cmd|bat|lnk)|bak/i.test(n)).map((n) => join(dirname(vbs), n));
  } catch {
    strays = [];
  }
  return {
    brandedExe,
    uiProcesses,
    startupVbs: startup ? readIfExists(startup) : null,
    launcherVbs: readIfExists(vbs),
    // the icon a shortcut REALLY points at, not only whether this install has one: a moved repo leaves the old path behind
    iconMissing: desktopShortcutStatus().exists &&
      (winIconPath() === null || winShortcutFacts().some((f) => shortcutStale(f, winIconPath(), vbs))),
    strays,
  };
}

/** dist/platform/autostart.js → its sibling dist/zemory.exe. */
function brandedExePath(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "zemory.exe");
}

/** The command that should run at login: <zemory.exe | node> <cli.js> ui. */
function launchParts(): { exe: string; args: string } {
  const exe = launcherExe({ platform: process.platform, brandedExe: brandedExePath(), exists: existsSync, fallback: process.execPath });
  return { exe, args: `"${cliEntry()}" ui` };
}

/** The repo this build runs from — `dist/platform/autostart.js` → up two. The launchers set it as
 *  their WORKING DIRECTORY: Startup otherwise hands the daemon `C:\WINDOWS\System32`, and every
 *  per-project surface then reports on a folder that is not a project (measured 2026-09-09:
 *  `/status` said `C:\WINDOWS\System32`, Features showed "Harness files 0/6" and validate Off).
 *  `ui.ts root()` is the safety net for daemons started some other way; this is the cause. */
function launchCwd(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
}

/** EXACTLY ONE place builds the working-folder line — both launchers WRITE it and `reconcileAutostart` COMPARES
 *  against it. It must be the whole line, not just the path: the exe lives INSIDE the repo (`<repo>\dist\zemory.exe`)
 *  so searching for the bare path in the launcher content always finds it — even in an OLD version without
 *  this line — and the comparison would report "still fresh" forever. The gate caught exactly that case. */
function cwdDirective(): string {
  return `sh.CurrentDirectory = "${launchCwd()}"`;
}

/** Escape a value for a PowerShell single-quoted string (double the quotes) —
 *  a username like `O'Brien` puts a `'` in every path and broke the shortcut PS. */
function psq(s: string): string {
  return s.replace(/'/g, "''");
}

// ── Windows ──────────────────────────────────────────────────────────────────
//
// FULLY DETACH FROM THE CONSOLE — `start /b` is WRONG for a daemon (fixed 2026-08-10).
//
// The old version wrote `start "" /b /min node cli.js ui`. The `/b` flag does NOT detach the process: it runs the
// daemon IN THE SAME console as the .cmd file, it just does not open another window. So the daemon
// was tied to that console's lifetime — when the console closes Windows sends `CTRL_CLOSE_EVENT` then
// `TerminateProcess`, i.e. a HARD KILL: no Node handler gets to run.
//
// That is exactly the fingerprint of the 2026-08-10 death: NO `shutting down`, NO
// `process exit code=`, NO `report.*.json`, and Windows did not log an `Application
// Error` either. Four sources silent because the process was not allowed to say anything. (The "daemon exits
// without a log" bug open since 2026-07-21 — see `05_TODO`.)
//
// The new version uses `wscript` to run a .vbs file: `WshShell.Run(cmd, 0, false)` spawns a process
// INDEPENDENT of the console, hidden (0 = hidden, false = do not wait), then wscript exits by itself.
// The daemon holds its OWN console ⇒ no one closes it on its behalf any more.
//
// ⚠ One death path still CANNOT be fixed here: the user shutting down the machine / ending the process.
// The heartbeat (`daemon-log.ts::daemonHeartbeat`) takes care of pinning the time for those cases.
function winStartupVbs(): string {
  return join(
    process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"),
    "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "zemory.vbs",
  );
}
/** Old-generation name — kept to recognise + clean up when re-enabling (do not let two entries run together). */
function winStartupCmdLegacy(): string {
  return join(dirname(winStartupVbs()), "zemory.cmd");
}
function winStatus(): AutostartStatus {
  const path = winStartupVbs();
  // The old .cmd version still counts as "on" so the UI does not wrongly report off before the user re-enables.
  const enabled = existsSync(path) || existsSync(winStartupCmdLegacy());
  return { supported: true, enabled, method: "startup-vbs", path };
}
function winEnable(): AutostartStatus {
  const path = winStartupVbs();
  const { exe, args } = launchParts();
  mkdirSync(dirname(path), { recursive: true });
  // VBS uses NESTED double quotes ("" inside the string) for paths with spaces.
  const cmd = `""${exe}"" ${args.replace(/"/g, '""')}`;
  writeFileSync(
    path,
    `' zemory — mo daemon nen luc dang nhap, TACH HAN console (xem autostart.ts)\r\n` +
      `Set sh = CreateObject("WScript.Shell")\r\n` +
      `${cwdDirective()}\r\n` +
      `sh.Run "${cmd}", 0, False\r\n`,
    "utf8",
  );
  // Clean up the old-generation .cmd entry, otherwise TWO daemons would spring up at sign-in.
  if (existsSync(winStartupCmdLegacy())) rmSync(winStartupCmdLegacy(), { force: true });
  return { supported: true, enabled: true, method: "startup-vbs", path };
}
function winDisable(): AutostartStatus {
  const path = winStartupVbs();
  for (const p of [path, winStartupCmdLegacy()]) if (existsSync(p)) rmSync(p, { force: true });
  return { supported: true, enabled: false, method: "startup-vbs", path };
}

// ── macOS ────────────────────────────────────────────────────────────────────
function macPlistPath(): string {
  return join(homedir(), "Library", "LaunchAgents", "com.zemory.daemon.plist");
}
function macStatus(): AutostartStatus {
  const path = macPlistPath();
  return { supported: true, enabled: existsSync(path), method: "launchd", path };
}
function macEnable(): AutostartStatus {
  const path = macPlistPath();
  const { exe } = launchParts();
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.zemory.daemon</string>
  <key>ProgramArguments</key><array><string>${exe}</string><string>${cliEntry()}</string><string>ui</string></array>
  <key>RunAtLoad</key><true/>
</dict></plist>
`;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, plist);
  return { supported: true, enabled: true, method: "launchd", path };
}
function macDisable(): AutostartStatus {
  const path = macPlistPath();
  if (existsSync(path)) rmSync(path, { force: true });
  return { supported: true, enabled: false, method: "launchd", path };
}

// ── Linux (XDG autostart) ─────────────────────────────────────────────────────
function xdgDesktopPath(): string {
  const base = process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config");
  return join(base, "autostart", "zemory.desktop");
}
function linuxStatus(): AutostartStatus {
  const path = xdgDesktopPath();
  return { supported: true, enabled: existsSync(path), method: "xdg-desktop", path };
}
function linuxEnable(): AutostartStatus {
  const path = xdgDesktopPath();
  const { exe } = launchParts();
  // Quote exe + script: a node path or install dir with a space would otherwise
  // split the Exec line into bogus args (freedesktop Exec allows double-quoting).
  const desktop = `[Desktop Entry]
Type=Application
Name=zemory
Exec="${exe}" "${cliEntry()}" ui
X-GNOME-Autostart-enabled=true
`;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, desktop);
  return { supported: true, enabled: true, method: "xdg-desktop", path };
}
function linuxDisable(): AutostartStatus {
  const path = xdgDesktopPath();
  if (existsSync(path)) rmSync(path, { force: true });
  return { supported: true, enabled: false, method: "xdg-desktop", path };
}

function unsupported(): AutostartStatus {
  return { supported: false, enabled: false, method: "none", detail: `autostart not supported on ${platform()}` };
}

/** Current autostart state for this OS. */
export function autostartStatus(): AutostartStatus {
  try {
    switch (platform()) {
      case "win32": return winStatus();
      case "darwin": return macStatus();
      case "linux": return linuxStatus();
      default: return unsupported();
    }
  } catch (error) {
    return { supported: false, enabled: false, method: "none", detail: error instanceof Error ? error.message : "status failed" };
  }
}

/** Enable or disable start-with-OS. Returns the resulting status (fail-open). */
export function setAutostart(on: boolean): AutostartStatus {
  try {
    switch (platform()) {
      case "win32": return on ? winEnable() : winDisable();
      case "darwin": return on ? macEnable() : macDisable();
      case "linux": return on ? linuxEnable() : linuxDisable();
      default: return unsupported();
    }
  } catch (error) {
    return { supported: true, enabled: autostartStatus().enabled, method: "none", detail: error instanceof Error ? error.message : "toggle failed" };
  }
}

// ── Desktop shortcut (plan 14 §E packaging) ───────────────────────────────────
// A clickable "zemory" icon that launches the daemon. Together with autostart it
// gives the app-like install the user asked for, with no native dependency.
/** One shortcut TARGET. The two targets are stated SEPARATELY, and that is the whole point of this type. */
export interface ShortcutTarget { path: string; exists: boolean }

/**
 * 🔴 The old `exists` was `desktop || startMenu` while `path` only returned the DESKTOP path — so the
 * surface showed off a Desktop shortcut that DID NOT EXIST. Measured on this machine 15/09: switch ON, claimed
 * `…\OneDrive - <org>\Desktop\Zemory.lnk`, that file did not exist, what really existed was the Start
 * Menu entry (created 01/09). The Desktop here is redirected into OneDrive so the earlier write missed —
 * and the promise "one broken target does not drag the other down" turned that miss into silence.
 * `02_RULES` names this kind of failure exactly: the surface does not report an error, it LIES.
 *
 * Now each target declares its own `exists`; the overall `exists` is only a convenience for "at least one".
 */
export interface ShortcutStatus {
  supported: boolean;
  exists: boolean;
  path?: string;
  detail?: string;
  startMenu?: ShortcutTarget;
  desktop?: ShortcutTarget;
}

/** Which shortcut targets are touched. Not given ⇒ BOTH (the default at install, user settled 15/09). */
export interface ShortcutPick { startMenu?: boolean; desktop?: boolean }

/** Expand `%VAR%` inside a Windows registry REG_EXPAND_SZ value. */
function expandWinEnv(s: string): string {
  return s.replace(/%([^%]+)%/g, (whole, name: string) => process.env[name] ?? whole);
}

/**
 * The Desktop folder — NOT always `<home>\Desktop` on Windows. Company machines
 * commonly REDIRECT it into OneDrive (`<home>\OneDrive - <org>\Desktop`), and then
 * `<home>\Desktop` does not exist at all, so writing a .lnk there throws
 * DirectoryNotFoundException. The registry is the authority; env vars are a cheap
 * fallback for the (rare) case the query fails.
 */
function desktopDir(): string {
  const plain = join(homedir(), "Desktop");
  if (platform() !== "win32" || existsSync(plain)) return plain;
  try {
    const out = execFileSync(
      "reg",
      ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders", "/v", "Desktop"],
      { windowsHide: true, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    const m = /Desktop\s+REG_(?:EXPAND_)?SZ\s+(.+)/.exec(out);
    const p = m ? expandWinEnv(m[1].trim()) : "";
    if (p && existsSync(p)) return p;
  } catch {
    /* fall through to the env fallback */
  }
  for (const key of ["OneDriveCommercial", "OneDrive", "OneDriveConsumer"]) {
    const base = process.env[key];
    if (base && existsSync(join(base, "Desktop"))) return join(base, "Desktop");
  }
  return plain;
}

/** Windows app icon (Start Menu / Desktop shortcut) — the Z logo. Resolved from the
 *  packaged resources beside dist/; null if absent so the shortcut still works. */
function winIconPath(): string | null {
  const here = dirname(fileURLToPath(import.meta.url)); // dist/platform
  const p = join(here, "..", "..", "backend", "resources", "packaging", "zemory.ico");
  return existsSync(p) ? p : null;
}

/** Start Menu entry (the "menubar" the user launches from). */
function winStartMenuLnk(): string {
  return join(
    process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"),
    "Microsoft", "Windows", "Start Menu", "Programs", "Zemory.lnk",
  );
}
function winDesktopLnk(): string {
  return join(desktopDir(), "Zemory.lnk");
}

/** A hidden VBScript launcher: opening from the Start Menu must NOT flash or keep a
 *  console window. It Run()s node with window-style 0 (hidden); the daemon lives in
 *  the background and is stopped from the tray. */
function winLauncherVbs(): string {
  return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "zemory", "launch.vbs");
}
function winWriteLauncher(): string {
  const vbs = winLauncherVbs();
  const { exe } = launchParts();
  mkdirSync(dirname(vbs), { recursive: true });
  writeFileSync(
    vbs,
    `Set sh = CreateObject("WScript.Shell")\r\n` +
      `${cwdDirective()}\r\n` +
      `sh.Run """${exe}"" ""${cliEntry()}"" ui", 0, False\r\n`,
  );
  return vbs;
}

/** Write one .lnk (WScript.Shell — on every Windows) that runs the hidden VBS
 *  launcher, with the Z app icon so the Start Menu / taskbar shows the logo. */
function winWriteShortcut(lnkPath: string, vbs: string): void {
  const icon = winIconPath();
  const ps = [
    "$w = New-Object -ComObject WScript.Shell;",
    `$s = $w.CreateShortcut('${psq(lnkPath)}');`,
    "$s.TargetPath = 'wscript.exe';",
    `$s.Arguments = '"${psq(vbs)}"';`,
    `$s.WorkingDirectory = '${psq(dirname(cliEntry()))}';`,
    `$s.Description = 'Zemory — memory & harness for coding agents';`,
    ...(icon ? [`$s.IconLocation = '${psq(icon)}';`] : []),
    "$s.Save()",
  ].join(" ");
  try {
    execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { stdio: ["ignore", "ignore", "pipe"], timeout: PS_TIMEOUT_MS, windowsHide: true });
  } catch (error) {
    // stdio "ignore" used to swallow the REASON — a redirected Desktop reports
    // DirectoryNotFoundException, but all the UI ever saw was "Command failed".
    const why = String((error as { stderr?: Buffer | string }).stderr ?? "").trim().split("\n")[0];
    throw new Error(why ? `${lnkPath}: ${why}` : `${lnkPath}: shortcut write failed`, { cause: error });
  }
}

export function desktopShortcutStatus(): ShortcutStatus {
  const os = platform();
  if (os === "win32") {
    const desktop: ShortcutTarget = { path: winDesktopLnk(), exists: existsSync(winDesktopLnk()) };
    const startMenu: ShortcutTarget = { path: winStartMenuLnk(), exists: existsSync(winStartMenuLnk()) };
    // `path` keeps the Desktop path for old callers; `exists` = "at least one". The truth per target
    // lives in two separate fields — any surface that says "already there" must say WHICH TARGET.
    return { supported: true, exists: desktop.exists || startMenu.exists, path: desktop.path, startMenu, desktop };
  }
  if (os === "linux") { const p = join(desktopDir(), "zemory.desktop"); return { supported: true, exists: existsSync(p), path: p }; }
  if (os === "darwin") { const p = join(desktopDir(), "zemory.command"); return { supported: true, exists: existsSync(p), path: p }; }
  return { supported: false, exists: false, detail: `no desktop shortcut on ${os}` };
}

/**
 * Install (on=true) or remove (on=false) the clickable "Zemory" shortcuts. On
 * Windows this creates BOTH a Desktop and a Start Menu entry (with the Z icon), so
 * the app opens from the menubar like an installed app. Fail-open.
 *
 * `pick` picks the TARGET — the install dialog has two separate checkboxes. Not given ⇒ both (keeps
 * the behaviour of every old caller, including the switch in ⚙).
 */
export function setDesktopShortcut(on: boolean, pick: ShortcutPick = {}): ShortcutStatus {
  const st = desktopShortcutStatus();
  if (!st.supported || !st.path) return st;
  const wantMenu = pick.startMenu ?? true;
  const wantDesk = pick.desktop ?? true;
  try {
    if (platform() === "win32") {
      const desk = winDesktopLnk();
      const menu = winStartMenuLnk();
      if (!on) {
        const drop = [...(wantMenu ? [menu] : []), ...(wantDesk ? [desk] : [])];
        for (const p of drop) if (existsSync(p)) rmSync(p, { force: true });
        // The .vbs launcher is only deleted when NO shortcut points to it any more — removing one target and deleting the
        // launcher breaks the remaining target, silently.
        if (!existsSync(menu) && !existsSync(desk) && existsSync(winLauncherVbs())) rmSync(winLauncherVbs(), { force: true });
        return { ...desktopShortcutStatus() };
      }
      mkdirSync(dirname(menu), { recursive: true });
      const vbs = winWriteLauncher();
      // INDEPENDENT, Start Menu FIRST: one unwritable target must not cost the other.
      // Before, a redirected Desktop threw and the Start Menu entry — the one the app
      // is actually launched from — was never even attempted.
      const fails: string[] = [];
      for (const target of [...(wantMenu ? [menu] : []), ...(wantDesk ? [desk] : [])]) {
        try {
          winWriteShortcut(target, vbs);
        } catch (error) {
          // `winWriteShortcut` already attaches the target path to the message — do not attach it again.
          fails.push(error instanceof Error ? error.message : String(error));
        }
      }
      return { ...desktopShortcutStatus(), ...(fails.length ? { detail: fails.join(" · ") } : {}) };
    }
    if (!on) { if (existsSync(st.path)) rmSync(st.path, { force: true }); return { ...st, exists: false }; }
    const { exe } = launchParts();
    if (platform() === "linux") {
      writeFileSync(st.path, `[Desktop Entry]\nType=Application\nName=Zemory\nExec="${exe}" "${cliEntry()}" ui\nTerminal=false\n`);
    } else {
      writeFileSync(st.path, `#!/bin/sh\n"${exe}" "${cliEntry()}" ui\n`, { mode: 0o755 });
    }
    return { ...st, exists: true };
  } catch (error) {
    return { ...st, detail: error instanceof Error ? error.message : "shortcut failed" };
  }
}

/** Reconcile the OS hook with the saved config flag (called on daemon start). */
/**
 * A launcher already on disk names a runtime other than the one we would write today — e.g. it
 * still starts node.exe after dist/zemory.exe appeared (2026-09-07). `enabled` alone cannot see
 * this: the file exists, so the on/off reconcile is satisfied and the stale command survives
 * every restart. Pure for the gate: content in, verdict out.
 */
export function launcherStale(content: string | null, exe: string, cwdLine?: string): boolean {
  if (content === null) return false;
  // Two reasons to rewrite. The second exists because of how this check is written: comparing the
  // exe ALONE means a launcher naming today's exe is "fresh" forever, so the working-directory line
  // added 2026-09-09 would never reach a machine that already has one — the fix would ship and
  // change nothing. `cwdLine` is the whole DIRECTIVE, not the bare path: the exe lives inside the
  // repo, so a path substring is already present in launchers that lack the directive entirely.
  return !content.includes(exe) || (cwdLine !== undefined && !content.includes(cwdLine));
}

function readIfExists(p: string): string | null {
  try {
    return existsSync(p) ? readFileSync(p, "utf8") : null;
  } catch {
    return null;
  }
}

/** What one .lnk on disk points at: its icon file (without the ",N" index) and its arguments. */
export interface LnkFacts {
  path: string;
  icon: string;
  args: string;
}

/**
 * A shortcut on disk no longer matches what we would write today: its icon file is not this install's zemory.ico (or is
 * gone), or it does not run this install's launcher. Measured 2026-10-21: the repo moved D:\user\Project\… →
 * D:\Workspace\…, launch.vbs was rewritten by the launcher check but the .lnk kept the old icon path, so the Start Menu
 * showed a blank white icon. Pure: facts in, verdict out.
 */
export function shortcutStale(f: LnkFacts, wantIcon: string | null, vbs: string): boolean {
  const norm = (p: string): string => resolve(p).toLowerCase();
  // wantIcon is only ever an existing file (winIconPath), so an icon equal to it exists too; an empty icon resolves to
  // the working folder, which never equals it
  if (wantIcon !== null && norm(f.icon) !== norm(wantIcon)) return true;
  return !f.args.toLowerCase().includes(vbs.toLowerCase());
}

/** The PowerShell that reads the icon and arguments of the Zemory shortcuts that exist; null = none exists. */
function shortcutFactsScript(): string | null {
  const lnks = [winStartMenuLnk(), winDesktopLnk()].filter((p) => existsSync(p));
  if (!lnks.length) return null;
  return [
    "$w = New-Object -ComObject WScript.Shell;",
    ...lnks.map((p) => `$s = $w.CreateShortcut('${psq(p)}'); '{0}|{1}|{2}' -f '${psq(p)}', $s.IconLocation, $s.Arguments;`),
  ].join(" ");
}

function parseShortcutFacts(out: string): LnkFacts[] {
  return out
    .split(/\r?\n/)
    .filter((l) => l.includes("|"))
    .map((l) => {
      const [path, icon, ...rest] = l.split("|");
      return { path, icon: icon.replace(/,-?\d+$/, "").trim(), args: rest.join("|") };
    });
}

/** Read the Zemory shortcuts (Windows; one bounded PowerShell call). For the launch gate. */
function winShortcutFacts(): LnkFacts[] {
  const ps = shortcutFactsScript();
  if (!ps) return [];
  try {
    return parseShortcutFacts(String(execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", windowsHide: true, timeout: PS_TIMEOUT_MS })));
  } catch {
    return [];
  }
}

/** The same read without blocking: for the daemon, which must keep answering while PowerShell works (or hangs). */
async function winShortcutFactsAsync(): Promise<LnkFacts[]> {
  const ps = shortcutFactsScript();
  if (!ps) return [];
  try {
    const { stdout } = await execFileP("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", windowsHide: true, timeout: PS_TIMEOUT_MS });
    return parseShortcutFacts(String(stdout));
  } catch {
    return [];
  }
}

/** Rewrite every Zemory shortcut that points at another install's icon or launcher (called on daemon start). */
export async function reconcileShortcuts(): Promise<string[]> {
  if (platform() !== "win32") return [];
  const fixed: string[] = [];
  try {
    const vbs = winLauncherVbs();
    const stale = (await winShortcutFactsAsync()).filter((f) => shortcutStale(f, winIconPath(), vbs));
    if (!stale.length) return [];
    const { exe } = launchParts();
    if (launcherStale(readIfExists(vbs), exe, cwdDirective()) || !existsSync(vbs)) winWriteLauncher();
    for (const f of stale) {
      try {
        winWriteShortcut(f.path, vbs);
        fixed.push(f.path);
      } catch {
        /* one unwritable target does not cost the other */
      }
    }
  } catch {
    /* best-effort */
  }
  return fixed;
}

export function reconcileAutostart(wanted: boolean): void {
  try {
    const st = autostartStatus();
    if (st.enabled !== wanted) {
      setAutostart(wanted);
      return;
    }
    if (!wanted || platform() !== "win32") return;
    // On, and wanted on — but is the FILE still pointing at today's runtime? Rewrite both the
    // Startup entry and the shortcut launcher when either names a different exe.
    const { exe } = launchParts();
    const cwd = cwdDirective();
    if (st.path && launcherStale(readIfExists(st.path), exe, cwd)) setAutostart(true);
    if (desktopShortcutStatus().exists && launcherStale(readIfExists(winLauncherVbs()), exe, cwd)) winWriteLauncher();
  } catch {
    /* best-effort */
  }
}
