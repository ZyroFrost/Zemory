// All windows on one WebView2 data folder share one browser process. The window before is killed just as the new one opens (a restart of the app, a click
// on the tray): the new one joined the browser that was dying and stayed white for good (02/01: 4 of 11 restarts of one day; 5 of 6 in a trial). Waiting
// for the kill is not enough: the ended browser holds the folder for under a second more, now and then for about 10 s (3 of 16), and its `lockfile` is
// there exactly that long.
import { existsSync } from "node:fs";
import { join } from "node:path";

/** Waits until no browser holds the data folder `dir`; false when one still does after `ms` (then the window opens all the same). */
export async function webviewFree(dir: string, ms = 20_000): Promise<boolean> {
  const lock = join(dir, "EBWebView", "lockfile");
  for (const end = Date.now() + ms; existsSync(lock); await new Promise((r) => setTimeout(r, 25))) if (Date.now() > end) return false;
  return true;
}
