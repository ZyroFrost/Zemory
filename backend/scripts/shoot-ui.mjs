// Capture the 6 cockpit screens for the README — BY MACHINE, so nobody has to shoot them by hand.
//
// Why this script exists: the README images are DOCUMENTATION, and documentation is only right while it keeps up with the
// interface. Hand-shot images never get retaken after a UI change, and the README starts LYING about the
// product — the same fault family as "the numbers say something different from the code". By machine, refreshing them is one command.
//
//   node backend/scripts/shoot-ui.mjs [--port 4444] [--out docs_visual/ui]
//
// It drives Edge/Chrome headless over CDP (the same path `memory scan-web` already uses), waits for the UI to load,
// then clicks each nav item. The app router keeps the current screen in localStorage rather than in the
// hash, so it must really CLICK - a URL cannot be loaded straight into a screen.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const PORT = Number(arg("port", "4444"));
const OUT = resolve(arg("out", "docs_visual/ui"));
const CDP_PORT = 9333;
const W = 1840;
const H = 1080;

/** Screens to capture: [file name, nav item, sub-tab (if any), extra wait in ms, a confirmation of ITS OWN (optional)]
 *  The confirmation of its own is for a chain whose last element is NOT a tab (it never carries the class `on`), such as a
 *  click on an image tile that opens the file viewer. */
// The LONG waits are deliberate. Measured 2026-08-11: `/memory-status` takes 18.5 s (other endpoints
// run 112-246 ms), so shooting early captures a page still LOADING — dashes in the number tiles, lists still showing
// "...". Such an image is worse than no image: it paints the product as half finished.
// [file name, nav item, [sub-attribute, value] or null, extra wait in ms]
// The attribute names are read FROM THE HTML (`data-rc` recall · `data-ht` harness · `data-gm` global memory) —
// the first build hardcoded "sessions"/"tree" and shot the WRONG tab while the script still reported green, because it only checked the
// clicked the NAV. This build adds a step confirming the sub-tab really is 'on'.
const SHOTS = [
  ["01-home", "home", null, 4000],
  ["02-recall", "recall", ["rc", "sess"], 5000],
  ["03-projects", "projects", null, 4000],

  ["04-global-memory-sync", "gmem", ["gm", "sync"], 9000],
  // The Files screen (plan/25 §5), accepted BY EYE: are the images drawn, are the filter chips there.
  ["04b-global-memory-files", "gmem", ["gm", "files"], 6000],
  // The file viewer (plan/25 §5): open the Files tab, then click the FIRST tile; accepted BY EYE: the image is drawn, the
  // back and next buttons and the counter are there.
  ["04c-file-viewer", "gmem", ["#gmTabFiles", "#filesGrid [data-fopen]"], 7000,
    "document.querySelector('#fileDlg')?.classList.contains('on')"],
  // The same viewer on a TEXT file: look for mojibake and contrast, two things an image does not show.
  ["04d-file-viewer-text", "gmem", ["#gmTabFiles", "[data-fkind=\"documents\"]", "#filesGrid [data-fopen]"], 8000,
    "!!document.querySelector('#fileDlg.on .fpre')"],
  ["05-harness-docs", "harness", ["ht", "docs"], 5000],
  ["06-harness-structure", "harness", ["ht", "struct"], 5000],
  ["07-features", "system", null, 5000],
  // SYNC is a SCREEN OF ITS OWN since 3.2.0 (it outgrew a section of Settings). The two entries below used to open ⚙ and
  // click `#syncTabP2p`; that id left with the move, so a run said "not found" and picture 08 showed the open dialog.
  // Accepted BY EYE here: the line between the two panels runs the whole height, it never stops half way.
  ["08-sync-drive", "sync", ["sy", "drive"], 5000],
  ["09-sync-p2p", "sync", ["sy", "p2p"], 5000],
  // The share-key box: open the popover; accepted BY EYE: the field hides its characters and the Save button is there.
  ["09b-sync-key", "sync", ["#p2pQBadge", "#p2pKeyRow [data-act=\"p2p-key-open\"]"], 6000,
    "document.querySelector('#p2pKeyPop')?.classList.contains('on')"],
  // The repo-standard box: the block that hands work to the agent (the message + two buttons), accepted BY EYE.
  ["10-std-dialog", "system", "#railStd", 4500],
];

const BROWSERS = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Stop the browser this run started. On Windows `child.kill()` ends only the launcher: the browser processes live on and
 * keep the CDP port, so the next run talks to the OLD browser and captures its old page. Every process carrying this run's
 * own profile folder is ended instead (the folder is per run, so a user's own browser is never touched).
 */
function stopBrowser(child, profile) {
  if (process.platform !== "win32") { child.kill(); return; }
  const tag = profile.split(/[\\/]/).pop();
  spawnSync("powershell", ["-NoProfile", "-Command",
    `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match '${tag}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
    { stdio: "ignore", windowsHide: true });
}

async function cdpTargets() {
  const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
  return r.json();
}

async function main() {
  const ping = await fetch(`http://127.0.0.1:${PORT}/ping`).catch(() => null);
  if (!ping || !ping.ok) {
    console.error(`The daemon did not answer on port ${PORT} — run \`zemory ui\` first.`);
    process.exit(1);
  }
  const exe = BROWSERS.find((p) => existsSync(p));
  if (!exe) {
    console.error("No Edge or Chrome found — cannot capture.");
    process.exit(1);
  }
  mkdirSync(OUT, { recursive: true });
  const profile = join(tmpdir(), `zemory-shoot-${process.pid}`);

  const child = spawn(
    exe,
    [
      "--headless=new",
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${profile}`,
      `--window-size=${W},${H}`,
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      `http://127.0.0.1:${PORT}/`,
    ],
    { stdio: "ignore", detached: false },
  );

  let ws = null;
  for (let i = 0; i < 40 && !ws; i++) {
    await sleep(500);
    const list = await cdpTargets().catch(() => null);
    // the app's own page: a new profile may open others first (Edge's sign-in / sync confirmation)
    const page = list?.find((t) => t.type === "page" && String(t.url).startsWith(`http://127.0.0.1:${PORT}`));
    if (page) ws = page.webSocketDebuggerUrl;
  }
  if (!ws) {
    stopBrowser(child, profile);
    console.error("The browser did not open the CDP port.");
    process.exit(1);
  }

  const { WebSocket } = await import("node:ws").catch(() => ({ WebSocket: globalThis.WebSocket }));
  const sock = new WebSocket(ws);
  let id = 0;
  const waiting = new Map();
  sock.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && waiting.has(msg.id)) {
      waiting.get(msg.id)(msg);
      waiting.delete(msg.id);
    }
  });
  await new Promise((r) => sock.addEventListener("open", r));
  const send = (method, params) =>
    new Promise((res) => {
      const n = ++id;
      waiting.set(n, res);
      sock.send(JSON.stringify({ id: n, method, params }));
    });

  await send("Page.enable", {});

  // NAVIGATE AGAIN to be sure. Edge on this machine is signed into a corporate account and injects an
  // advertising page ("we've signed you in / syncing your browsing data") OVER the first tab, so the URL passed
  // at launch is not what ends up displayed. Measured 2026-08-12: after 150 seconds it still showed
  // the ad page rather than the app. `Page.navigate` overrides it.
  // FORCE the size over CDP, do not trust `--window-size`: headless sometimes gives a real frame
  // of 500x450 (measured 2026-08-12) => the image is squashed, columns swap places, nothing is readable.
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/` });
  await sleep(2000);

  // WAIT ON A CONDITION, NOT ON THE CLOCK. Two failed capture runs both waited a fixed time then assumed it was
  // done: the first left dashes in the number tiles, the second left the interface in Vietnamese although it had been switched to en.
  // SAME root cause: the client applies both the numbers AND the language from the `/memory-status` payload, and that endpoint
  // takes about 18.5 s — before it lands, the page sits in its default state.
  console.log("  waiting for /memory-status (usually ~20 s, at most 150)…");
  let ready = false;
  for (let i = 0; i < 150 && !ready; i++) {
    await sleep(1000);
    const r = await send("Runtime.evaluate", {
      // A comma in the number means the tile holds real data (e.g. "238,495") rather than a dash.
      expression: `/\\d,\\d{3}/.test(document.body.innerText)`,
      returnByValue: true,
    });
    ready = r?.result?.result?.value === true;
  }
  if (!ready) {
    // Print WHAT IT SAW instead of only "not ready" — one silent failure means one separate
    // script written later just to measure it again from scratch.
    const d = await send("Runtime.evaluate", {
      expression: `JSON.stringify({len:document.body.innerText.length, head:document.body.innerText.slice(0,200).replace(/\\s+/g,' ')})`,
      returnByValue: true,
    });
    console.log("  x the numbers did NOT arrive within 150 s — NOT capturing a loading page.");
    console.log("    the page currently holds:", d?.result?.result?.value ?? "(unreadable)");
    sock.close();
    stopBrowser(child, profile);
    process.exit(1);
  }
  await sleep(1500); // let the rest of the page finish painting

  let bad = 0;
  for (const [name, nav, sub, wait, confirmExpr] of SHOTS) {
    // CLOSE EVERY OPEN DIALOG BEFORE THE NEXT SCREEN. The entries `04c`/`04d` open the file viewer on purpose and do NOT close
    // it, so from there on it covered every picture (measured 2026-09-16: `05` to `09` were the same dialog, and a CSS fix was
    // nearly accepted on pictures that did not show it). No ESC key: there is no real keyboard here, `zDialog` closes by class.
    await send("Runtime.evaluate", {
      expression: "document.querySelectorAll('.dlg-back.on,#fileDlg.on').forEach(d=>d.classList.remove('on'))",
      returnByValue: true,
    });
    // `sub` is either [attribute, value] scoped to the screen, OR a raw selector string for
    // things that live OUTSIDE a screen — the Settings dialog is opened from the top bar,
    // so a screen-scoped lookup can never reach it.
    // `sub` may be: [attribute, value] scoped to the screen · a raw selector string · or an
    // ARRAY of raw selectors clicked IN ORDER (open a dialog, then pick a tab inside it).
    const rawChain = Array.isArray(sub) && typeof sub[0] === "string" && sub[0].startsWith("#") ? sub : null;
    const sel = !sub
      ? null
      : rawChain
        ? rawChain[rawChain.length - 1]
        : typeof sub === "string"
          ? sub
          : `.screen[data-s="${nav}"] [data-${sub[0]}="${sub[1]}"]`;
    const subLabel = !sub ? "" : rawChain ? rawChain.join(" -> ") : typeof sub === "string" ? sub : `${sub[0]}=${sub[1]}`;
    const clickChain = rawChain
      ? rawChain
          .map((s) => `{const b=document.querySelector('${s}');if(!b)return 'not found ${s}';b.click();}`)
          .join("")
      : null;
    const click = `(()=>{const a=document.querySelector('.nav a[data-s="${nav}"]');if(!a)return 'nav item not found';a.click();${
      clickChain
        ? clickChain
        : sub
          ? `const b=document.querySelector('${sel}');if(!b)return 'sub-tab not found ${subLabel}';b.click();`
          : ""
    }return 'ok';})()`;
    let state;
    if (rawChain) {
      // Click STEP BY STEP, waiting between the steps: the old build put the whole chain into ONE evaluate, so when one step
      // opened a grid that loads asynchronously, the next clicked an element that did NOT EXIST YET and missed in silence.
      // Measured 2026-09-15: the chain "open the Files tab, click a tile" always reported that the dialog did not open.
      const nav0 = await send("Runtime.evaluate", {
        expression: `(()=>{const a=document.querySelector('.nav a[data-s="${nav}"]');if(!a)return 'nav item not found';a.click();return 'ok';})()`,
        returnByValue: true,
      });
      state = nav0?.result?.result?.value;
      for (const step of rawChain) {
        if (state !== "ok") break;
        await sleep(1800);
        const one = await send("Runtime.evaluate", {
          expression: `(()=>{const b=document.querySelector('${step}');if(!b)return 'not found ${step}';b.click();return 'ok';})()`,
          returnByValue: true,
        });
        state = one?.result?.result?.value;
      }
    } else {
      const r = await send("Runtime.evaluate", { expression: click, returnByValue: true });
      state = r?.result?.result?.value;
    }
    await sleep(wait);

    // CONFIRM after waiting: is the right screen up, and is the sub-tab really 'on'.
    // Without this step one missed click still produces a WRONG-TAB image while the script reports green.
    if (state === "ok") {
      const check = `(()=>{const s=document.querySelector('.screen[data-s="${nav}"]');if(!s||!s.classList.contains('on'))return 'the screen did not open';${
        // A raw-selector sub opens a DIALOG, and the trigger (the gear) never gets class `on` —
        // checking it would fail a capture that is actually fine. Verify the dialog instead:
        // that is the thing the image is supposed to show.
        sub
          ? rawChain || typeof sub === "string"
            ? `if(!document.querySelector('.dlg-back.on'))return 'the dialog did not open';${
                rawChain && !confirmExpr
                  ? `const c=document.querySelector('${sel}');if(!c||!c.classList.contains('on'))return 'the tab in the dialog is not on';`
                  : ""
              }${confirmExpr ? `if(!(${confirmExpr}))return 'the check of its own did NOT hold';` : ""}`
            : `const b=document.querySelector('${sel}');if(!b||!b.classList.contains('on'))return 'the sub-tab is not on';`
          : ""
      }return 'ok';})()`;
      const v = await send("Runtime.evaluate", { expression: check, returnByValue: true });
      state = v?.result?.result?.value;
    }

    const shot = await send("Page.captureScreenshot", { format: "png" });
    const data = shot?.result?.data;
    if (!data) {
      console.log(`  x ${name}: could not capture`);
      bad++;
      continue;
    }
    if (state !== "ok") {
      console.log(`  x ${name}: ${state} — NOT writing the file (the image would show the wrong tab)`);
      bad++;
      continue;
    }
    writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, "base64"));
    console.log(`  ✓ ${name}.png`);
  }
  if (bad) console.log(`\n⚠ ${bad}/${SHOTS.length} screens could NOT be captured — see the reasons above.`);

  sock.close();
  stopBrowser(child, profile);
  // the browser's child processes hold the profile a few seconds past the stop: one try failed silently and left the
  // throwaway profiles in TEMP (2026-10-29, cockpit-smoke the same way) - retry, and say so when it still fails
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
  } catch (e) {
    console.error(`shoot-ui: could not remove the browser profile ${profile} (${e?.code ?? e}) - delete it by hand`);
  }
  console.log(`\nDone. The images are in: ${OUT}`);
  console.log("Check them BY EYE before committing: any screen still loading should be recaptured with a longer wait.");
}

main();
