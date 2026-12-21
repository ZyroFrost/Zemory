// pages-cover-menu · pages-only-empty (app-shell-use v15 §6, Rule_Gate_76 v14; the requester 21/12 through the system manager:
// "the check exists, why did it let it through?" - "the check is at the system manager's level, for every app"): an app's own
// browser check that walks a list of pages written by hand never opens a page the menu gained later (Dashboard 21/12: the OPS map
// page and five department pages entered the menu, the list did not, the check stayed green for weeks); `--only` a page not in
// the list checked nothing and read green. Every page the app's own menu links to must be in the list, and every `--only` must
// name at least one page of it. The family's runner (the system manager's frontend/test/live-app.mjs) walks the menu itself.
// Installed into every app by skill app-shell-use; change it on HS, never the repo copy.

/** The pages the menu (#layout-menu) links to, as addresses inside the app (`ops01/all/map`); waits up to 60 s for the menu
 *  (a cold dev server compiles the app first). Read only on the app's own page. */
export const MENU_PAGES = base => `(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms)), root = new URL(${JSON.stringify(base)}).pathname;
  let links = [];
  for (let t = 0; t < 120 && !links.length; t++) { await wait(500); if (location.pathname.startsWith(root)) links = [...document.querySelectorAll('#layout-menu a[href]')]; }
  return [...new Set(links.map(a => new URL(a.href, location.href)).filter(u => u.origin === location.origin && u.pathname.startsWith(root))
    .map(u => u.pathname.slice(root.length).replace(/\\/$/, '')).filter(Boolean))];
})()`;

/** The findings of a menu read against the pages a check walks (pure). */
export function coverFindings(menu, pages) {
  if (!Array.isArray(menu) || !menu.length) return [`pages-cover-menu: the menu (#layout-menu) gave no page link: ${JSON.stringify(menu).slice(0, 120)}`];
  const missing = menu.filter(m => !pages.includes(m));
  return missing.length ? [`pages-cover-menu: ${missing.length} page(s) of the menu are not in the check's pages, never checked: ${missing.join(', ')}`] : [];
}

/** The findings of `--only` prefixes that name no page of the list ("catalog" names the app's home page ''). */
export function onlyFindings(only, pages) {
  return (only ? only.split(',') : []).filter(o => !pages.some(x => o === 'catalog' ? x === '' : x.startsWith(o)))
    .map(o => `pages-only-empty: --only ${o} names no page of the check - nothing would be checked`);
}

/** Read the menu of the app's home page and push both checks' findings: `cmd` (DevTools call), `ev` (evaluate, `ev(expr, true, ms)`
 *  awaits a promise), `base` (the app's address), `pages` (what the check walks), `only` (the --only value), `findings` (array). */
export async function pagesCover({cmd, ev, base, pages, only, findings}) {
  findings.push(...onlyFindings(only, pages));
  // three tries: a navigation that starts while the menu is read destroys the reading's document
  let menu = null;
  for (let i = 0; i < 3 && !(Array.isArray(menu) && menu.length); i++) {
    await cmd('Page.navigate', {url: base});
    await new Promise(r => setTimeout(r, 3000));
    menu = await ev(MENU_PAGES(base), true, 75000);
  }
  findings.push(...coverFindings(menu, pages));
  return Array.isArray(menu) ? menu : [];
}
