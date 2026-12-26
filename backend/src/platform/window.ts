// Native desktop window (§4 native desktop · plan 14 §6.E) — hosts the cockpit UI
// in a webview window that OWNS the Z icon, so the taskbar shows Zemory instead of
// the browser's own icon (msedge --app cannot override its taskbar icon). Uses
// @nativewindow/webview (MIT, wry+tao — WebView2 on Windows) as an OPTIONAL dep.
//
// Standalone entry: the daemon spawns `node dist/platform/window.js <url> <icon>`.
// FAIL-OPEN (constitution article 9): ANY failure exits non-zero and ui.ts falls back to
// `msedge --app`, so a missing prebuilt binary / no WebView2 never breaks "open
// the UI" — it just loses the custom icon.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getWindowBox, setWindowBox } from "../config/settings.js";
import { killedFromOutside, logsDir } from "../logging/daemon-log.js";

/**
 * ONE APP = ONE WINDOW (user settled 2026-09-12: *"I reopen the app and the old app UI is still there, I don't know which one
 * is the right one"*).
 *
 * The registry is ONE file `<store>/cockpit/window.pid`. Before, **only `ui.ts` wrote** it at spawn, so
 * a window opened another way (shortcut, tray, typed by hand) was NOT registered ⇒ the next open did not know to
 * close it. Now THE WINDOW ITSELF registers: it closes the old window still in the registry, then writes its own name in.
 * Whoever opens it, the same happens, without depending on the caller remembering to do it right.
 *
 * Registry path: the 4th argument → env `ZEMORY_WINDOW_PID` → inferred from `WEBVIEW2_USER_DATA_FOLDER`
 * (`ui.ts` points it at `<store>/cockpit/webview`, so the parent folder is exactly `<store>/cockpit`).
 */
function pidFilePath(): string | null {
  const fromArg = process.argv[4];
  if (fromArg) return fromArg;
  const fromEnv = process.env.ZEMORY_WINDOW_PID;
  if (fromEnv) return fromEnv;
  const wv = process.env.WEBVIEW2_USER_DATA_FOLDER;
  return wv ? join(dirname(wv), "window.pid") : null;
}

/** Closes the window currently in the registry (if any), then writes its own name in. Best-effort — never
 *  blocks opening the new window (fail-open, constitution article 9). */
function claimSingleWindow(file: string): void {
  try {
    if (existsSync(file)) {
      const [pidRaw, image = "", title = ""] = readFileSync(file, "utf8").trim().split("|");
      const prev = Number(pidRaw);
      if (Number.isInteger(prev) && prev > 0 && prev !== process.pid) {
        if (process.platform === "win32") {
          const args = ["/F", "/T", "/FI", `PID eq ${prev}`];
          // Filters by IMAGE NAME so a pid the system has reused becomes harmless instead of being killed by mistake.
          if (image) args.push("/FI", `IMAGENAME eq ${image}`);
          // The daemon runs under the same image (zemory.exe) and has no window: the TITLE makes a pid the system gave
          // to the daemon a no-op instead of a kill of the daemon and its whole tree (closePrevWindow in ui.ts does the same).
          if (title) args.push("/FI", `WINDOWTITLE eq ${title}`);
          try { spawn("taskkill", args, { stdio: "ignore", windowsHide: true }).unref(); } catch { /* already gone */ }
        } else {
          try { process.kill(prev); } catch { /* already gone */ }
        }
      }
    }
  } catch {
    /* registry broken/unreadable — just open the new window */
  }
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${process.pid}|${basename(process.execPath)}|Zemory`);
  } catch {
    /* if the registry cannot be written, the next open cannot close it — still better than failing to open the window */
  }
}

/** Removes its own name from the registry on close — so the next open does not go kill a dead pid (or a pid
 *  the system reused for another process). */
function releaseWindow(file: string | null): void {
  if (!file) return;
  try {
    if (!existsSync(file)) return;
    const [pidRaw] = readFileSync(file, "utf8").trim().split("|");
    if (Number(pidRaw) === process.pid) rmSync(file, { force: true });
  } catch {
    /* ignore */
  }
}

type Box = { x: number; y: number; w: number; h: number; max: boolean };

/**
 * Remembers the window frame when the user DRAGS or RESIZES it, so the next open rebuilds it exactly.
 *
 * The only hard point: **the maximized size is not the size the user chose.** Writing it over the remembered
 * frame means the next un-maximize gives a window as big as the screen — losing the size they once set. And
 * a native window has NO API to ask "are you maximized", nor does it know how wide the screen is.
 * What knows that is the PAGE, so the page sends the screen's WORK AREA over the `postMessage` channel.
 *
 * ⚠ The first version only had the page declare a boolean and then "undo one step" on hearing of a maximize —
 * MEASURED NOT TO WORK: one maximize produces more than one `onResize`, so the step back landed on
 * another screen size. Now it no longer depends on event order: once the work area is known, the window
 * recognizes by itself "this size is the maximized size" and does not let it touch the remembered size.
 */
function rememberBox(win: { onResize: (cb: (w: number, h: number) => void) => void; onMove: (cb: (x: number, y: number) => void) => void; onMessage: (cb: (m: string, src: string) => void) => void }, saved: Box | null): void {
  let box: Box = saved ?? { x: 0, y: 0, w: 1320, h: 920, max: false };
  let area: { w: number; h: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const later = (): void => {
    if (timer) clearTimeout(timer);
    // Batches beats: one drag produces dozens of events, writing each one hammers the disk for nothing.
    timer = setTimeout(() => {
      try {
        setWindowBox(box);
      } catch {
        /* a failed write is fine — losing the window position is not worth killing the window */
      }
    }, 800);
  };
  /** Is this the maximized size? With the screen not known yet, we have to say no. */
  const isMaxSize = (w: number, h: number): boolean => !!area && w >= area.w - 24 && h >= area.h - 24;
  win.onResize((width, height) => {
    // While the screen width is NOT known yet, we CANNOT conclude whether this size was chosen by the user or
    // comes from maximizing ⇒ write nothing. The first open fires `onResize` before the page gets to declare the work area;
    // writing blindly there would carry the maximized size over the size the user once set (measured exactly this case).
    if (!area) return;
    if (isMaxSize(width, height)) {
      // The operating system's size, not the size the user chose ⇒ only record the STATE.
      if (!box.max) { box = { ...box, max: true }; later(); }
      return;
    }
    box = { ...box, w: width, h: height, max: false };
    later();
  });
  win.onMove((x, y) => {
    if (box.max) return;   // the position while maximized belongs to the operating system (usually a few pixels negative)
    box = { ...box, x, y };
    later();
  });
  win.onMessage((m) => {
    try {
      const j = JSON.parse(m) as { t?: string; v?: boolean; aw?: number; ah?: number };
      if (j?.t !== "winmax") return;
      if (typeof j.aw === "number" && typeof j.ah === "number" && j.aw > 0 && j.ah > 0) area = { w: j.aw, h: j.ah };
      const max = !!j.v;
      if (max === box.max) return;
      box = { ...box, max };
      later();
    } catch {
      /* a message that is not ours — skip */
    }
  });
}

async function main(): Promise<void> {
  const url = process.argv[2];
  const icon = process.argv[3];
  if (!url) {
    process.exit(2);
    return;
  }

  // Windows taskbar: without an explicit AppUserModelID the button shows node.exe's
  // icon (a green cube), NOT the window's — setIcon only fixes the title bar. Set one
  // BEFORE any window/COM call so the taskbar uses our Z icon. Best-effort: koffi is
  // an optional dep; if it (or the call) fails the window still opens.
  if (process.platform === "win32") {
    try {
      const koffi = (await import("koffi")).default;
      const shell32 = koffi.load("shell32.dll");
      const setAumid = shell32.func("SetCurrentProcessExplicitAppUserModelID", "long", ["str16"]);
      setAumid("Zemory.Cockpit");
    } catch {
      /* no koffi / call failed — the window still opens, just with the default icon */
    }
  }

  // WebView2's user-data folder defaults NEXT TO node.exe (Program Files →
  // read-only → "Access is denied"). Point it at a writable dir before the native
  // module initializes WebView2.
  if (!process.env.WEBVIEW2_USER_DATA_FOLDER) {
    process.env.WEBVIEW2_USER_DATA_FOLDER = join(
      process.env.LOCALAPPDATA ?? dirname(fileURLToPath(import.meta.url)),
      "zemory",
      "webview",
    );
  }
  try {
    mkdirSync(process.env.WEBVIEW2_USER_DATA_FOLDER, { recursive: true });
  } catch {
    /* WebView2 will create it if the parent is writable */
  }

  const { NativeWindow } = await import("@nativewindow/webview");
  // `new NativeWindow` auto-initializes the native subsystem and pumps events, so
  // the process stays alive until the window closes.
  // ── THE REMEMBERED WINDOW FRAME ───────────────────────────────────────────────────
  //
  // Reopening must come out in EXACTLY the old place: open full and next time it is full, leave it in some corner and next time it is there
  // (user settled 2026-09-17).
  //
  // Why it is WRITTEN HERE rather than letting the web page declare it: in the page, `screenX/screenY` is the origin of the
  // CONTENT area, not the origin of the WINDOW. Rebuilding the window at those exact coordinates makes it, on every open,
  // drop down one more title bar — the window "walks" gradually down to the corner of the screen. The window's own `onMove`/`onResize`
  // return exactly the coordinate system the build function takes, so the save–restore loop closes.
  const saved = getWindowBox();
  const win = new NativeWindow({
    title: "Zemory",
    width: saved ? saved.w : 1320,
    height: saved ? saved.h : 920,
    ...(saved ? { x: saved.x, y: saved.y } : {}),
    minWidth: 900,
    minHeight: 600,
  });
  // Maximized is a separate STATE, not expressible as a size: build with the un-maximized frame
  // and only then maximize, so when the user un-maximizes it returns to exactly the size they once chose.
  if (saved?.max) {
    try {
      win.maximize();
    } catch {
      /* if it cannot maximize there is still a window of the right size — does not block the open */
    }
  }
  rememberBox(win, saved);
  if (icon) {
    try {
      win.setIcon(icon);
    } catch {
      /* icon is best-effort; the window still opens */
    }
  }
  win.loadUrl(url);
  // stderr goes to `<logs>/window.log` (ui.ts openWindow): one line per life of a window, so a window that opens and
  // closes in a loop leaves a trail instead of nothing (2026-10-07).
  console.error(`${new Date().toISOString()} [zemory window] pid ${process.pid} opened ${url}`);
  // Registers AFTER the window was built: a failure before that makes `ui.ts` fall back to `msedge --app`, and a
  // registry pointing at a process that just died would only make the next open kill the wrong thing.
  const pidFile = pidFilePath();
  if (pidFile) claimSingleWindow(pidFile);
  win.onClose(() => {
    console.error(`${new Date().toISOString()} [zemory window] pid ${process.pid} closed by the window (user or OS)`);
    releaseWindow(pidFile);
    process.exit(0);
  });
  const bye = (): void => {
    releaseWindow(pidFile);
    try {
      win.close();
    } catch {
      /* already gone */
    }
    process.exit(0);
  };
  process.on("SIGTERM", bye);
  process.on("SIGINT", bye);

  // HEARTBEAT — the window must NOT outlive the daemon (user settled 2026-08-10).
  //
  // A real case: the daemon died at some unknown moment, the window stayed open and showed the last
  // snapshot. Every button from then on sent requests into the void ⇒ the "syncing…" spinner
  // spun FOREVER. The user read it as "sync is stuck" and waited for hours — while in reality
  // nothing was running at all. An empty shell that looks alive is the WORST kind of failure:
  // it does not report an error, it lies.
  //
  // Deliberate tolerance: only counts AFTER having seen the daemon alive at least once (do not
  // kill the window while the daemon is still starting), and it must miss `MAX_MISS` times IN A ROW
  // before closing — a daemon busy for one beat (scan/embed) is not dead.
  const HEARTBEAT_MS = 5000;
  const MAX_MISS = 3; // ~15 s of the port being CLOSED in a row before it counts as dead
  // 🔴 BUSY ≠ DEAD (2026-08-28). The old version lumped every error into one counter, so a daemon that was alive
  // but congested also counted as dead after 15 s — and right after startup `/ping` was measured
  // congested for **12.3 s** (embed + a cold `/memory-status` lock the event loop), i.e. the window could
  // close itself exactly while the daemon was at its busiest startup. User: *"the app UI keeps hiding itself every so often
  // while I'm not doing anything"*. Now two counters, split by WHAT CAN BE MEASURED:
  //   · port REFUSED (ECONNREFUSED) ⇒ the process is no longer listening ⇒ counts as DEAD, 3 beats;
  //   · TIMEOUT ⇒ the process is still listening but busy ⇒ counts as BUSY, tolerated up to ~3 minutes.
  // 3 minutes is the "really stuck" mark, not "busy": the longest congestion measured is 12 s, while
  // heavy jobs run in a CHILD process so they do not lock the daemon's event loop.
  const MAX_BUSY = 36; // 36 × 5 s = 3 minutes of timeouts in a row
  let seenAlive = false;
  let miss = 0;
  let busy = 0;
  // 🔴 FOLLOWS THE EXACT DAEMON PROCESS, NOT THE PORT (patched 2026-09-12).
  //
  // The old heartbeat only asked *"does port 4444 still answer"* — and a NEW daemon listens on that same port.
  // So when the daemon was shut down and started again (every build is one such time), the OLD window saw ping still
  // OK ⇒ lived on, while the new daemon opened its own window. Result: TWO windows both "working",
  // and the user did not know which one was the new version — the user reported exactly this case 2026-09-12.
  // `/ping` already returns the daemon's `pid`, so it only needs to remember it: pid changed = the backend was replaced ⇒ this window
  // is the shell of a backend that no longer exists ⇒ closes itself. This is also exactly Rule_Keys_22_FailLoud,
  // just measuring the right thing.
  let daemonPid: number | null = null;
  const beat = setInterval(() => {
    void (async () => {
      let alive = false;
      let refused = false;
      try {
        // 20 s rather than 3 s (user 2026-08-30: *"it's syncing, so why does the UI close itself?"*): a daemon carrying
        // sync+embed answers `/ping` in **12–16 s** (measured the same day) — waiting 3 s means EVERY BEAT times
        // out, 36 beats × 5 s = 3 minutes and the window closes itself in the middle of a 40-minute sync, while the daemon
        // is ALIVE and working. BUSY ≠ DEAD (Rule_Keys_22_FailLoud): a truly empty shell (hard
        // hang, not a single byte answered in 20 s × 36 beats) is still killed as before.
        const res = await fetch(new URL("/ping", url), { signal: AbortSignal.timeout(20_000) });
        alive = res.ok;
        if (alive) {
          const body = (await res.json().catch(() => null)) as { pid?: unknown } | null;
          const pid = typeof body?.pid === "number" ? body.pid : null;
          if (pid !== null) {
            if (daemonPid === null) daemonPid = pid;
            else if (pid !== daemonPid) {
              console.error(`[zemory window] the daemon was replaced (pid ${daemonPid} → ${pid}) - this window belongs to the old one and closes`);
              clearInterval(beat);
              bye();
              return;
            }
          }
        }
      } catch (e) {
        // undici wraps socket errors in `cause`; a timeout is a TimeoutError/AbortError with no cause.
        const code = (e as { cause?: { code?: string } })?.cause?.code ?? "";
        refused = code === "ECONNREFUSED" || code === "ECONNRESET";
      }
      if (alive) {
        seenAlive = true;
        miss = 0;
        busy = 0;
        return;
      }
      if (!seenAlive) return; // never seen alive ⇒ still starting, keep waiting
      if (refused) {
        if (++miss < MAX_MISS) return;
        console.error(`[zemory window] the daemon port refused ${MAX_MISS} beats in a row - the daemon is off, closing the window`);
        if (daemonPid !== null) relaunchIfKilled(daemonPid);
      } else {
        if (++busy < MAX_BUSY) return;
        console.error(`[zemory window] the daemon did not answer ${MAX_BUSY} beats in a row (~3 minutes) - taken as stuck, closing the window`);
      }
      clearInterval(beat);
      bye();
    })();
  }, HEARTBEAT_MS);
  beat.unref?.(); // do not keep the process alive just because of this timer
}

/**
 * A daemon killed from outside comes back by itself (user 24/11: "nothing automatically makes sure it runs by itself"). Measured
 * 24/11: three daemons ended with no `process exit` line, no crash report and no Windows event - TerminateProcess from
 * another process (logging/daemon-log.ts), which no handler in the daemon can catch. The window is a process of its
 * own and sees it: the port refuses and the heartbeat has no ` exit` mark. It writes the processes created in the
 * last 3 minutes to window.log (to name the killer next time), then starts the daemon again with the same launcher the
 * Start Menu uses; the new daemon opens its own window. A daemon that left on its own (tray · signal) is not restarted.
 */
function relaunchIfKilled(pid: number): void {
  if (process.platform !== "win32") return;
  try {
    const hbFile = join(logsDir(), "daemon-heartbeat");
    const hb = existsSync(hbFile) ? readFileSync(hbFile, "utf8") : null;
    if (!killedFromOutside(hb, pid)) return;
    const vbs = join(process.env.APPDATA ?? "", "zemory", "launch.vbs");
    if (!existsSync(vbs)) return;
    console.error(`${new Date().toISOString()} [zemory window] daemon pid ${pid} was killed from outside (last heartbeat: ${(hb ?? "").trim()}) - processes created in the 3 minutes before:`);
    try {
      const ps = String.raw`$t=(Get-Date).AddMinutes(-3); Get-CimInstance Win32_Process | Where-Object { $_.CreationDate -gt $t } | ForEach-Object { $c = ("$($_.CommandLine)" -replace '\s+',' '); if ($c.Length -gt 160) { $c = $c.Substring(0,160) }; '  {0} {1} pid {2} <- {3} {4}' -f $_.CreationDate.ToString('HH:mm:ss'), $_.Name, $_.ProcessId, $_.ParentProcessId, $c }`;
      console.error(execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", timeout: 20_000, windowsHide: true }).trimEnd());
    } catch {
      /* the list is a clue, not a condition */
    }
    spawn("wscript.exe", [vbs], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    console.error(`${new Date().toISOString()} [zemory window] daemon started again (${vbs})`);
  } catch {
    /* fail-open: the window closes as before */
  }
}

main().catch((error) => {
  console.error("[zemory window] native webview unavailable:", error instanceof Error ? error.message : error);
  process.exit(3);
});
