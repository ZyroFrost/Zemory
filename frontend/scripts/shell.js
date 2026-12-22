// SPLIT FROM app.js 2026-08-06 — global scope (no IIFE), load order declared in app.html.
// A MECHANICAL cut that keeps behaviour; moving functions between files is a later round. See 06_CHANGES.
  // 6 nav screens (merged 2026-07-25 from 9 — Sessions→Recall›Sessions · Insights→Global Memory›Trends
  // · System→Home›Features). A screen with many jobs splits into SUB-TABS, never a new nav tab.
  // 5 nav screens. Merged 2026-07-25/26 from 9: Sessions→Recall›Sessions · Insights+Load&Sync→Global
  // Memory · System→Home›Features. A screen with many jobs splits into SUB-TABS, NEVER a new nav tab.
  // Title + subtitle of each screen. Kept as KEYS, not fixed text: `go()` calls t() when
  // drawing so changing the language changes it too, no table rebuild.
  var TITLES={home:['Home','ttl.home'],
    system:['nav.system','ttl.system'],
    recall:['Recall','ttl.recall'],
    chat:['nav.chat','ttl.chat'],
    projects:['Projects','ttl.projects'],
    gmem:['Global Memory','ttl.gmem'],
    harness:['Harness','ttl.harness'],
    sync:['nav.sync','ttl.sync'],
    accounts:['nav.accounts','ttl.accounts']};
  // screen → the sub-tab attribute inside that screen (for data-goto="screen:sub")
  var SUBATTR={recall:'data-rc',gmem:'data-gm',harness:'data-ht',projects:'data-pj',sync:'data-sy'};
  var scrollEl=document.getElementById('scroll'); // renamed: window.scroll is a builtin function, de-IIFE keeping the old name overwrote it
  function go(s){
    document.querySelectorAll('.nav a').forEach(function(a){a.classList.toggle('on',a.dataset.s===s);});
    document.querySelectorAll('.screen').forEach(function(el){el.classList.toggle('on',el.dataset.s===s);});
    var ti=TITLES[s]||['',''];
    // t() returns the key itself when there is no translation ⇒ 'Home'/'Recall' stay as they are, safe.
    document.getElementById('topTitle').innerHTML='<h1>'+stdEsc(t(ti[0]))+'</h1><p>'+stdEsc(t(ti[1]))+'</p>';
    if(scrollEl)scrollEl.scrollTop=0;try{localStorage.setItem('zemory.app.screen',s);}catch(e){}
    if(s==='projects')showProjList();
    ensureScreen(s);
  }
  document.getElementById('nav').addEventListener('click',function(e){var a=e.target.closest('a[data-s]');if(a)go(a.dataset.s);});
  // ── SUB-TAB (data-ht harness · data-rc recall · data-gm gmem · data-pj · data-sy)
  //    subApply = only flips the class (used when restoring) · subSet = flips + remembers + loads the data.
  function subApply(attr,v){
    var b=document.querySelector('.tabs button['+attr+'="'+v+'"]');if(!b)return null;
    var scope=b.closest('.screen, #projDetail');if(!scope)return null;
    scope.querySelectorAll('.tabs button['+attr+']').forEach(function(x){x.classList.toggle('on',x===b);});
    scope.querySelectorAll('.sub['+attr+']').forEach(function(x){x.classList.toggle('on',x.getAttribute(attr)===v);});
    return b;
  }
  function subLoad(attr,v){
    if(attr==='data-rc'&&v==='sess')loadSessions();
    else if(attr==='data-gm'&&v==='mem')renderInsights();
    // The Sync & Backup tab: the drives + where the scanned sources live. Loaded RIGHT WHEN ENTERED — asking ahead while
    // nobody opens it is probing drives for nothing, and probing a drive launches a child process.
    else if(attr==='data-gm'&&v==='sync'&&typeof renderMachineInfo==='function')renderMachineInfo();
    // The Sync screen: the log beat runs ONLY while the machine-to-machine tab is open — asking for the log every 15s while
    // nobody looks burns I/O for nothing.
    else if(attr==='data-sy'&&window.zSyncScreen)window.zSyncScreen(v==='p2p');
    // Project detail: Graph · Chat (plan/41 §6b) - the room polls only while its tab is open
    else if(attr==='data-pd'&&typeof zChat==='object')zChat.show(v==='chat');
  }
  function subOf(screen){var a=SUBATTR[screen];if(!a)return null;
    var b=document.querySelector('.screen[data-s="'+screen+'"] .tabs button['+a+'].on');return b?b.getAttribute(a):null;}
  // The data-pt group was removed 2026-09-16 with the "Project documents" block — the project detail now has only Graph.
  var PERSIST={'data-rc':'recall','data-gm':'gmem','data-ht':'harness','data-pj':'projects','data-sy':'sync'};
  function subSet(attr,v){if(!subApply(attr,v))return;
    var k=PERSIST[attr];if(k){try{localStorage.setItem('zemory.sub.'+k,v);}catch(_){}}
    subLoad(attr,v);
  }
  // Entering a screen loads only the sub-tab that is open (no fetch for a hidden sub).
  function ensureScreen(s){
    if(s==='chat'){zRooms.show();return;}
    if(s==='system'){renderSystem();return;}   // a flat screen, no sub-tab
    // The Sync screen is flat too. Loaded RIGHT WHEN ENTERED: old channel/path/log numbers are wrong numbers, and
    // this is the screen people come to in order to FIX things. Leaving it, `zSyncScreen(false)` stops the log beat.
    var a=SUBATTR[s],v=subOf(s);if(a&&v)subLoad(a,v);
  }
  function subtabs(attr){
    document.addEventListener('click',function(e){
      var b=e.target.closest('.tabs button['+attr+']');if(!b)return;
      subSet(attr,b.getAttribute(attr));
    });
  }
  subtabs('data-ht');subtabs('data-rc');subtabs('data-gm');subtabs('data-pj');subtabs('data-sy');subtabs('data-pd'); // data-pj: Projects → Projects | Add project (user 2026-08-29)
  // The Sources tree REFRESHES ITSELF while Global Memory is open: the background beat/watcher clears the cache when done, but the FE
  // used to redraw only on a click ⇒ the user saw ⚠ + old numbers 10 minutes after the store changed (2026-08-29, screenshot
  // "linked already yet still a red dot"). Reads the cached copy (~40 ms) every 60 s, only while that screen shows.
  setInterval(function(){
    if(document.hidden)return;
    if(!document.querySelector('.screen.on[data-s="gmem"]'))return;
    zGet('/memory-status').then(function(m){if(typeof renderMem==='function')renderMem(m);if(typeof gmPollOk==='function')gmPollOk();})
      .catch(function(){if(typeof gmPollFailed==='function')gmPollFailed();}); // two silent polls in a row -> red stale-data light
  },60000);
  // data-goto="screen:sub" — jumps to the screen + opens exactly that sub-tab (instead of breeding a new nav tab)
  document.addEventListener('click',function(e){
    var g=e.target.closest&&e.target.closest('[data-goto]');if(!g)return;
    var p=String(g.dataset.goto).split(':');go(p[0]);if(p[1]&&SUBATTR[p[0]])subSet(SUBATTR[p[0]],p[1]);
  });
  // projects list <-> detail
  function showProjList(){document.getElementById('projList').style.display='flex';document.getElementById('projDetail').style.display='none';}
  function showProjDetail(prof,root){
    curProjRoot=root||'';gLoadedRoot=null;gData=null;
    document.getElementById('projList').style.display='none';
    var d=document.getElementById('projDetail');d.style.display='flex';
    document.getElementById('projProf').textContent=prof==='non-app'?'NON-APP':'APP';
    // Project detail = Graph · Chat (plan/41 §6b); the old "project docs" block stays removed (2026-09-16).
    gApplyLayout();loadProjGraph(curProjRoot);
    // the Chat tab left open on another project now shows THIS project's room
    var ct=document.querySelector('#projDetail .tabs button[data-pd="chat"]');
    if(ct&&ct.classList.contains('on')&&typeof zChat==='object')zChat.show(true);
  }
  // Project-card → detail (works for real cards too; pin/forget + hit-select are
  // handled by the Phase-2 wiring block below, not here, to avoid double firing).
  document.addEventListener('click',function(e){
    var pc=e.target.closest('.proj-card');
    // CLICKING A CARD = SELECTING, NOT opening (user decision 2026-09-16). Opening the detail takes the separate ↗ button.
    // Why: opening on click made the user read it as "thrown onto another screen" — the detail frame
    // looks like the Harness screen, while the action had no intent of leaving the list.
    if(pc&&!e.target.closest('.acts')){
      document.querySelectorAll('.proj-card.sel').forEach(function(x){x.classList.remove('sel');});
      pc.classList.add('sel');
    }
    var od=e.target.closest('[data-open-detail]');
    if(od){
      var card=od.closest('.proj-card');
      if(card)document.getElementById('projName').textContent=card.querySelector('.nm').textContent;
      showProjDetail(od.getAttribute('data-prof')||'app',od.getAttribute('data-root'));
    }
    if(e.target.id==='projBack')showProjList();
    var nv=e.target.closest('[data-nav]');if(nv)go(nv.dataset.nav);
  });
  // theme
  function setTheme(t){document.documentElement.dataset.theme=t;try{localStorage.setItem('zemory.app.theme',t);}catch(e){}
    var d=document.getElementById('setDark'),l=document.getElementById('setLight');if(d&&l){d.classList.toggle('on',t==='dark');l.classList.toggle('on',t==='light');}}
  document.addEventListener('click',function(e){if(e.target.id==='setLight')setTheme('light');if(e.target.id==='setDark')setTheme('dark');});
  // Settings dialog (M) — opened by the ⚙ in the top-right; ESC / backdrop / ✕ close.
  function openSettings(){var d=document.getElementById('settingsDlg');if(d)d.classList.add('on');
    // About: fill from data already fetched (version/host from /ping, DB dir from /memory-status).
    zset('aboutVer',((zid('dlgVer')||{}).textContent||'—'));
  }
  function closeSettings(){var d=document.getElementById('settingsDlg');if(d)d.classList.remove('on');}
  document.addEventListener('click',function(e){
    if(e.target.id==='topSettings'){openSettings();return;}
    if(e.target.id==='settingsClose'||e.target.id==='settingsDlg')closeSettings();
  });
  // ESC closes EXACTLY ONE LAYER — the top one, per `02_RULES §Dialog`.
  //
  // The old version closed EVERY `.dlg-back.on` in one go. It did not show while the app almost never
  // stacked dialogs, but once a second-layer box existed (Data & Sync opened FROM INSIDE ⚙) one ESC key
  // blew away both the child box AND ⚙ — the user meant to step back once and lost the place they stood.
  //
  // "Top" = the largest z-index; on a tie the layer DECLARED LATER in the DOM is on top (the CSS stacking
  // rule). Measured with `getComputedStyle`, not guessed from the opening order, because `.on` is switched on in
  // many places and none records the order.
  document.addEventListener('keydown',function(e){
    if(e.key!=='Escape')return;
    var open=Array.prototype.slice.call(document.querySelectorAll('.dlg-back.on'));
    if(!open.length)return;
    var zi=function(el){var v=parseInt(getComputedStyle(el).zIndex,10);return isNaN(v)?0:v;};
    var top=open[0];
    for(var i=1;i<open.length;i++) if(zi(open[i])>=zi(top)) top=open[i];
    top.classList.remove('on');
  });
  // ---- Native OS folder picker (shared by Add-Project dialog · Drive link · DB relocate) ----
  function gPickFolder(inputId,cb){
    var inp=zid(inputId);
    var start=(inp&&inp.value.trim())||'';
    zPost('/pick-folder?start='+encodeURIComponent(start)).then(function(r){
      if(r&&r.ok&&r.path){if(inp)inp.value=r.path;}
      else if(r&&r.unsupported){zToast(t('addp.noPicker'));}
      if(cb)cb(r);
    }).catch(function(){});
  }
  function gPickFile(inputId,filter){
    var inp=zid(inputId);var start=(inp&&inp.value.trim())||'';
    zPost('/pick-file?filter='+encodeURIComponent(filter||'')+'&start='+encodeURIComponent(start)).then(function(r){
      if(r&&r.ok&&r.path){if(inp)inp.value=r.path;}
      else if(r&&r.unsupported){zDlgMsg(t('addp.noPicker'));}
    }).catch(function(){});
  }
  document.addEventListener('click',function(e){if(e.target&&e.target.closest&&e.target.closest('#rsBrowse')){gPickFile('rsPath','SQLite DB (*.db)|*.db|All files (*.*)|*.*');}});
  // ---- Add Project dialog (S) — real dialog + native folder picker, not prompt() ----
  function openAddProjDlg(){var d=zid('addProjDlg');if(!d)return;d.classList.add('on');zset('addProjMsg','');var i=zid('addProjPath');if(i){i.value='';setTimeout(function(){i.focus();},30);}}
  function closeAddProjDlg(){var d=zid('addProjDlg');if(d)d.classList.remove('on');}
  function confirmAddProj(){
    var p=(zid('addProjPath')&&zid('addProjPath').value.trim())||'';
    if(!p){zset('addProjMsg',t('addp.needPath'));return;}
    zset('addProjMsg',t('addp.adding'));
    zPost('/add-project?check=1&root='+encodeURIComponent(p)).then(function(r){
      if(!r||r.ok===false){zset('addProjMsg','✗ '+(r&&r.error==='nofolder'?t('addp.noFolder'):((r&&r.error)||t('q.err'))));return;}
      if(r.knownProjects&&Z.status)Z.status.knownProjects=r.knownProjects;
      closeAddProjDlg();zToast(t('toast.added').replace('{p}',zProjName(p)),'ok');
      zGet('/memory-status?fresh=1').then(renderMem);
    }).catch(function(){zset('addProjMsg','✗ '+t('q.err'));});
  }
  document.addEventListener('click',function(e){
    if(e.target.id==='addProjClose'||e.target.id==='addProjDlg'||e.target.id==='addProjCancel'){closeAddProjDlg();return;}
    if(e.target.id==='addProjOk'){confirmAddProj();return;}
    if(e.target.closest&&e.target.closest('#addProjBrowse')){gPickFolder('addProjPath');return;}
  });
  document.addEventListener('keydown',function(e){if(e.key==='Enter'&&document.activeElement&&document.activeElement.id==='addProjPath'){confirmAddProj();}});
  // fake graph

  // ── MOVED FROM graph.js 2026-08-07: the Home screen, not graph
  function loadRecentSessions(){
    var box=zid('homeSessions');if(!box)return;
    // 20 = the ceiling `/recent-sessions` enforces, and the query returns at most one session per
    // project (17 linked here), so this asks for everything there is. The card scrolls, so the rows
    // on screen follow the window height instead of a fixed count — same fix as Recent Projects.
    zGet('/recent-sessions?limit=20').then(function(list){
      if(!list||!list.length){box.innerHTML='<div class="muted">'+t('home.noSessions')+'</div>';return;}
      // NO guessing App/Non-app from the project NAME here. The old version used the regex /PBI|powerbi/ —
      // exactly the "wild-guess badge" removed from the project card (changelog 2026-07-25), but
      // still left over on this row. The /recent-sessions payload carries no `profile`, and a
      // GUESSED label is worse than none: the reader takes it for a fact read from .harness.json.
      box.innerHTML=list.map(function(s){var title=(s.title&&String(s.title).trim())||t('sess.untitled');return '<div class="row" data-open-proj="'+stdEsc(s.project||'')+'" style="cursor:pointer"><div class="l"><div class="ico">◆</div><div><div class="nm">'+stdEsc(String(title).slice(0,50))+'</div><div class="meta">'+stdEsc(zProjName(s.project))+' · '+stdEsc(s.source||'')+'</div></div></div><span class="meta">'+relTime(s.endedAt).big+'</span></div>';}).join('');
    }).catch(function(){});
  }
  // Health roll-up — an HONEST count (no invented weights, article 12): 'on'=OK ·
  // 'warn'/'off'=warning · 'dim'=off on purpose, NOT counted as an error.
  // ONE single source = FEATURES + sysStatus() (before 2026-07-25 there was a second check list
  // hardcoded on Home — 2 places to fix in parallel, bound to drift apart).

/* ── DECLARING "MAXIMISED OR NOT" FOR THE WINDOW ──────────────────────────────────
 *
 * The native window can measure its own position and size, but does NOT know how wide the screen is
 * so it cannot infer whether it is maximised or just big. The page knows (`screen.availWidth`).
 * So the roles split: the page declares exactly ONE boolean, every coordinate is still measured by the window itself — avoiding the trap
 * content coordinates ≠ window coordinates (taking the wrong one made the window drop one title bar lower at every opening).
 *
 * Runs only under the native window; opened in a browser there is no such channel and no need.
 */
(function(){
  var ch=window.chrome&&window.chrome.webview; if(!ch||!ch.postMessage)return;
  var last=null,timer=null;
  function tell(){
    var max=(outerWidth>=screen.availWidth-24)&&(outerHeight>=screen.availHeight-24);
    if(max===last)return; last=max;
    // Sends the WORK AREA of the screen along: the window needs it to recognise "this size is the maximised size"
    // without guessing from the order of events — that order was measured to be unreliable.
    try{ch.postMessage(JSON.stringify({t:'winmax',v:max,aw:screen.availWidth,ah:screen.availHeight}));}catch(_){}
  }
  addEventListener('resize',function(){clearTimeout(timer);timer=setTimeout(tell,150);});
  tell();
})();
