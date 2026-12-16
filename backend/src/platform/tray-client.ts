// OUR OWN TRAY CLIENT — so the tray process carries THE APP'S NAME.
//
// 🔴 Why `systray2` is no longer used directly (user settled 2026-09-16, `app-design` §B1): that library
// **hard-codes the binary name** — `getTrayBinPath()` builds the name `tray_windows_release.exe` then looks in
// `./traybin/` or inside the package itself, with no option to change it. Consequence: on the Windows process
// table (Details tab, a flat list) the app showed up as a line carrying the LIBRARY'S name, while
// `node.exe` had been renamed to `zemory.exe` from the start. Renaming half is worse than renaming none: the
// reader thinks everything is gathered. Measured 2026-09-16: it is NOT orphaned (it is the daemon's child), but the name shows.
//
// What we replace is only **how it is launched**: the Go binary is still `systray2`'s (MIT), just copied to
// `dist/zemory-tray[.exe]` at build time (`scripts/make-exe.mjs`) — the same trick already used for
// `zemory.exe`. Their source code is NOT copied into `backend/` (constitution article 2); what follows is our own
// client, written to the observed protocol:
//   ① launch the binary, no arguments, `windowsHide`;
//   ② read stdout by LINE, each line is one JSON;
//   ③ receive `{type:"ready"}` ⇒ write ONE JSON line describing the menu to stdin;
//   ④ receive `{type:"clicked", __id}` ⇒ look `__id` up to the declared item.
// `__id` is numbered 1..n on our side in walk order (exactly like their `addInternalId`).
//
// Fail-open (constitution article 9): any glitch ⇒ no tray icon, the daemon runs as before.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { platform } from "node:os";
import { fileURLToPath } from "node:url";

export interface TrayMenuItem {
  title: string;
  tooltip?: string;
  enabled?: boolean;
  /** What runs when clicked. Separator items have none. */
  onClick?: () => void;
}

export interface TrayMenu {
  /** Icon image as base64 — ICO for Windows, PNG for macOS/Linux. */
  icon: string;
  title: string;
  tooltip: string;
  isTemplateIcon?: boolean;
  items: TrayMenuItem[];
}

/** Separator item — exactly the string the Go binary understands. */
export const TRAY_SEPARATOR: TrayMenuItem = { title: "<SEPARATOR>", enabled: true };

/**
 * The tray binary, preferring THE RENAMED COPY.
 *
 * Renamed copy missing (tree not rebuilt yet) ⇒ fall back to the original in `node_modules` so the tray still runs —
 * losing the nice name is better than losing the tray. The `node_modules` path is only a fallback, not the
 * main path.
 */
export function trayBinary(): string | null {
  const here = dirname(fileURLToPath(import.meta.url)); // dist/platform
  const dist = join(here, "..");
  const branded = join(dist, platform() === "win32" ? "zemory-tray.exe" : "zemory-tray");
  if (existsSync(branded)) return branded;
  const name =
    platform() === "win32" ? "tray_windows_release.exe" : platform() === "darwin" ? "tray_darwin_release" : "tray_linux_release";
  const vendor = join(dist, "..", "node_modules", "systray2", "traybin", name);
  return existsSync(vendor) ? vendor : null;
}

export interface TrayHandle {
  kill: () => void;
  /** The hover text of the icon, changed while it runs (the helper's `update-menu`, same menu, new tooltip). */
  setTooltip: (text: string) => void;
}

/**
 * Open the tray. Returns `null` if it cannot launch — the caller just carries on.
 *
 * `onGone` fires when the tray process dies (the user closed it, or it errored) so the caller drops the
 * reference — without it the daemon keeps a corpse and the next start thinks the tray is alive.
 */
export function openTray(menu: TrayMenu, onGone?: () => void): TrayHandle | null {
  const bin = trayBinary();
  if (!bin) return null;
  let child: ChildProcess;
  try {
    child = spawn(bin, [], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
  } catch {
    return null;
  }

  // Numbered 1..n in walk order — the same convention as the binary, and what `clicked.__id` points back to.
  const byId = new Map<number, TrayMenuItem>();
  const wire = menu.items.map((it, i) => {
    byId.set(i + 1, it);
    return {
      title: it.title,
      tooltip: it.tooltip ?? "",
      checked: false,
      enabled: it.enabled !== false,
      hidden: false,
      __id: i + 1,
    };
  });
  const payload = JSON.stringify({
    icon: menu.icon,
    title: menu.title,
    tooltip: menu.tooltip,
    isTemplateIcon: menu.isTemplateIcon === true,
    items: wire,
  });

  let done = false;
  const gone = (): void => {
    if (done) return;
    done = true;
    onGone?.();
  };
  child.on("error", gone);
  child.on("exit", gone);

  if (child.stdout) {
    const rl = createInterface({ input: child.stdout });
    rl.on("line", (line) => {
      let msg: { type?: string; __id?: number };
      try {
        msg = JSON.parse(line) as { type?: string; __id?: number };
      } catch {
        return; // junk line — drop it, never throw
      }
      if (msg.type === "ready") {
        try {
          child.stdin?.write(payload + "\n");
        } catch {
          gone();
        }
        return;
      }
      if (msg.type === "clicked" && typeof msg.__id === "number") {
        try {
          byId.get(msg.__id)?.onClick?.();
        } catch {
          /* an error in the caller's handler must not kill the tray */
        }
      }
    });
  }

  return {
    setTooltip: (text: string) => {
      if (done) return;
      const m = JSON.parse(payload) as Record<string, unknown>;
      try {
        child.stdin?.write(JSON.stringify({ type: "update-menu", menu: { ...m, tooltip: text } }) + "\n");
      } catch {
        /* a helper that went away is reported by its exit, not here */
      }
    },
    kill: () => {
      done = true; // closing it ourselves ⇒ do not fire `onGone`
      try {
        child.kill();
      } catch {
        /* already dead */
      }
    },
  };
}
