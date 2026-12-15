// SPLIT FROM app.js 2026-08-06 — global scope (no IIFE), load order declared in app.html.
// A MECHANICAL cut that keeps behaviour; moving functions between files is a later round. See 06_CHANGES.
// Runs LAST: every definition is loaded. renderHarness() lives in harness.js (the Harness screen, plan/31).
  renderHarness();
  zboot();
  // ── restore: theme → each screen's sub-tab → the open screen (go() loads exactly that sub)
  try{var st=localStorage.getItem('zemory.app.theme');if(st)setTheme(st);}catch(e){}
  Object.keys(PERSIST).forEach(function(a){try{var v=localStorage.getItem('zemory.sub.'+PERSIST[a]);if(v)subApply(a,v);}catch(_){}});
  // Old screens (Sessions · Insights · System · Settings) were merged → mapped to the new screen+sub-tab,
  // so anyone with an old name still in localStorage does not open onto a blank page.
  var LEGACY={sessions:['recall','sess'],insights:['gmem','mem'],memory:['gmem','sync'],settings:['home',null]};
  try{
    var sc=localStorage.getItem('zemory.app.screen')||'home',lg=LEGACY[sc];
    if(lg){go(lg[0]);if(lg[1])subSet(SUBATTR[lg[0]],lg[1]);}
    else go(TITLES[sc]?sc:'home');
  }catch(e){go('home');}
