// SPLIT FROM app.js 2026-08-06 — global scope (no IIFE), load order declared in app.html.
// A MECHANICAL cut that keeps behaviour; moving functions between files is a later round. See 06_CHANGES.
  // ── SYSTEM screen: full capability inventory + per-feature check/enable ──
  var FEATURES=[
    {k:'memory',grp:'f.grpCore',n:'Memory & recall (FTS5)',kind:'check',feat:'memory',to:'gmem:mem',doc:'f.doc.memory'},
    {k:'vector',grp:'f.grpCore',n:'Vector index (semantic)',kind:'stat',to:'gmem:mem',probe:'vector',doc:'f.doc.vector'},
    {k:'hybrid',grp:'f.grpCore',n:'Hybrid search',kind:'toggle',to:'recall:find',ep:'/set-hybrid',get:function(m){return !!m.hybrid;},doc:'f.doc.hybrid'},
    // `hidden`: the engine stays (CLI/MCP/env ZEMORY_RERANK can still turn it on) but is NOT laid out in the UI — 2026-08-29: rerank is not used, so
    // it is hidden. The entry is kept so the `checks-probes` gate and `/check?feature=rerank` stay whole.
    {k:'rerank',grp:'f.grpCore',n:'Rerank (cross-encoder)',kind:'toggle',ep:'/set-rerank',get:function(m){return !!m.rerank;},probe:'rerank',doc:'f.doc.rerank',hidden:true},
    {k:'digest',grp:'f.grpCore',n:'Session digest',kind:'stat',to:'gmem:mem',doc:'f.doc.digest'},
    {k:'graph',grp:'f.grpCore',n:'Graph (code · docs)',kind:'nav',to:'projects',doc:'f.doc.graph'},
    {k:'drive',grp:'f.grpSync',n:'f.drive',kind:'nav',to:'sync:drive',doc:'f.doc.drive'},
    {k:'scheduler',grp:'f.grpSync',n:'f.sched',kind:'auto',auto:'scheduler',to:'gmem:mem',doc:'f.doc.scheduler'},
    {k:'autostart',grp:'f.grpSync',n:'f.autostart',kind:'auto',auto:'autostart',doc:'f.doc.autostart'},
    {k:'autosync',grp:'f.grpSync',n:'f.autosync',kind:'auto',auto:'autosync',to:'sync:drive',doc:'f.doc.autosync'},
    {k:'storage',grp:'f.grpSync',n:'f.dbloc',kind:'stat',to:'sync:drive',doc:'f.doc.storage'},
    {k:'validate',grp:'f.grpHarness',n:'Docs harness (validate)',kind:'check',feat:'validate',to:'harness:sets',doc:'f.doc.validate'},
    {k:'grill',grp:'f.grpHarness',n:'Grill',kind:'check',feat:'grill',to:'harness:sets',doc:'f.doc.grill'},
    {k:'harness',grp:'f.grpHarness',n:'Harness files',kind:'stat',to:'harness:sets',doc:'f.doc.harness'},
    // The template sets in `docs_template/` — this row WARNS when a set is on disk that the app cannot
    // reach (user 2026-09-17). The check READS the folder at run time, so a set just added shows at once.
    {k:'templates',grp:'f.grpHarness',n:'f.templates',kind:'check',feat:'templates',to:'harness:sets',doc:'f.doc.templates'},
    // plan/21 — an OFFICIAL row since 2026-09-09. The colour follows "NEWLY dead since the baseline", not the total
    // dead count: prose about a rejected design was dead from birth, not a rotten entry. Warning = a path
    // newly dead after the baseline = a folder just moved/renamed while the docs still point at the old name.
    // `watch`: the watch switch (2026-09-10: add a toggle to turn this whole detection feature on and off) — off ⇒ the row is
    // Off, out of Health, the chip/badge quiet, the daemon skips the sweep; a CLI typed by hand still runs. The shared shape for a check row with a switch.
    {k:'paths',grp:'f.grpHarness',n:'f.paths',kind:'check',feat:'paths',to:'__std',watch:{ep:'/set-paths-watch',key:'pathsWatch'},doc:'f.doc.paths'},
    // Leftover processes (the person 2026-09-12): the row only counts; the button or the 6 h sweep closes them.
    {k:'procs',grp:'f.grpSync',n:'f.procs',kind:'check',feat:'procs',act:'sweep',doc:'f.doc.procs'},
    // Background runs (Rule_Gate_102 v9): what the daemon watches now; a stalled run colours the row.
    {k:'runs',grp:'f.grpSync',n:'f.runs',kind:'check',feat:'runs',doc:'f.doc.runs'},
    {k:'chatLive',grp:'f.grpSync',n:'f.chatLive',kind:'toggle',to:'chat',ep:'/set-chat-live',get:function(m){return !!m.chatLive;},doc:'f.doc.chatLive'},
    // plan/45 §6f: one of two, never on or off. Zemory chosen while Chat is off ⇒ a warning: sessions open in a terminal then.
    {k:'agentOpens',grp:'f.grpSync',n:'f.agentOpens',kind:'pick',ep:'/set-agent-opens',picks:['terminal','zemory'],doc:'f.doc.agentOpens'}
  ];
  /** The word on the badge — ONE vocabulary: switch/automatic ⇒ On/Off · the rest ⇒ Healthy/Warning/Off (pillTxt in core). */
  function badgeWord(state,f){
    if(f.kind==='toggle'||f.kind==='auto')return state==='on'?t('sys.on'):t('sys.off');
    if(state==='dim')return t('sys.off');
    return pillTxt(state);
  }
  function sysStatus(f){
    var m=Z.mem||{},a=Z.auto||{},vec=m.vectors||{},drive=m.drive||{},st=m.storage||{},s=Z.status||{};
    if(f.kind==='toggle')return {on:f.get(m)?'on':'dim',txt:f.get(m)?t('sys.on'):t('sys.off')};
    if(f.kind==='pick')return {on:m[f.k]==='zemory'&&m.chatLive===false?'warn':'on',txt:''};
    if(f.kind==='auto')return {on:a[f.auto]?'on':'dim',txt:a[f.auto]?t('sys.on'):t('sys.off')};
    if(f.kind==='check'){if(f.watch&&m[f.watch.key]===false)return {on:'dim',txt:t('sys.off')};var c=(Z.checks||{})[f.feat];return c?{on:c.state,txt:pillTxt(c.state)}:{on:'dim',txt:'…'};}
    // Vector HEALTH = "is anything embedding the backlog", NOT "backlog = 0" (user 2026-08-29: the store takes
    // messages all the time so the backlog never reaches 0 — measuring that is a permanent ⚠ light, and a light always red gets ignored).
    // ⚠ ONLY while messages wait and the scheduler (maintain) is OFF — then nobody will embed them.
    if(f.k==='vector'){var rem=vec.remaining,autoOn=!!a.scheduler;
      return {on:rem===0?'on':(rem>0?(autoOn?'on':'warn'):'dim'),
        txt:rem===0?(t('st.enough')+zN(vec.count)):(zN(rem)+t('st.pending')+(autoOn?t('st.pendingAuto'):t('st.pendingOff')))};}
    if(f.k==='digest'){var d=((m.info&&m.info.tables)||[]).find(function(x){return x.name==='session_digest';});return {on:d&&d.rows>0?'on':'dim',txt:d&&d.rows>0?(zN(d.rows)+t('st.sessions')):t('st.notBuilt')};}
    if(f.k==='graph')return {on:'on',txt:t('st.ready')};
    if(f.k==='drive')return {on:drive.linked?'on':'dim',txt:drive.linked?t('st.linked'):t('st.notLinked')};
    if(f.k==='storage')return {on:st&&st.onCloud?'warn':'on',txt:st&&st.onCloud?'⚠ cloud':'local'};
    if(f.k==='harness'){var docs=s.docs||[],n=docs.filter(function(x){return x.ok;}).length;return {on:docs.length&&n===docs.length?'on':'warn',txt:n+'/'+(docs.length||0)};}
    return {on:'dim',txt:'—'};
  }
  /** The "Go to" button — a `to` means a button, whatever kind the row is (2026-09-17: every feature has a go-to pointing at exactly the settings or
   * information page of that feature).
   *  A row with NO other home — its switch sits right on this row — deliberately has no button:
   *  a button taking people back to exactly where they stand is a lying button. */
  function sysGoto(f){
    return f.to ? '<button class="btn sm" data-sys-nav="'+f.to+'">'+t('sys.goto')+'</button> ' : '';
  }
  function sysAction(f){
    if(f.k==='digest'){var m=Z.mem||{},d=((m.info&&m.info.tables)||[]).find(function(x){return x.name==='session_digest';}),has=d&&d.rows>0;
      return '<button class="btn '+(has?'sm':'primary sm')+'" data-sys-digest="1">'+(has?'↻ '+t('sys.buildMissing'):'⚙ '+t('sys.buildNow'))+'</button>';}
    // The switch is NO longer here (2026-09-10: the switches stand at the right edge of the list panel and replace the button in the detail panel) —
    // see `sysSwitch()`. Two places controlling one state are two places to drift.
    if(f.kind==='toggle'||f.kind==='auto'||f.kind==='pick')return '';
    if(f.kind==='check'){var w=f.watch?((Z.mem||{})[f.watch.key]!==false):null;
      if(w===false)return '';
      var re='<button class="btn sm" data-sys-check="'+f.feat+'">↻ '+t('sys.recheck')+'</button>';
      // A row with something to DO (not only to look at) gets an action button. The clean button stands BEFORE the recheck button
      // since it is the row's main job; recheck is only a way to see fresh numbers.
      return f.act==='sweep'?'<button class="btn primary sm" data-sys-sweep="1">🧹 '+t('sys.sweepNow')+'</button> '+re:re;}
    // `probe`: a feature with a REAL CHECK in the backend while its main action is a toggle/stat.
    // Without this branch `/check?feature=vector|rerank` could only be called with curl —
    // so still an orphan, just moved (self-caught 2026-07-28 right after wiring the backend).
    if(f.probe)return '<button class="btn sm" data-sys-check="'+f.probe+'">↻ '+t('sys.recheck')+'</button>';
    return '';
  }
  /** The switch at the RIGHT EDGE of the row — the same `.toggle` shape as Settings (one look for one job). Only rows with something to switch:
   *  `toggle` (hybrid…) · `auto` (scheduler/autostart/autosync) · `check` with `watch` (dead paths). Core rows (check/number) have none.
   *  Carries exactly the data-attrs the old handler understands (`data-sys-toggle`/`data-sys-auto` + `data-on` = the TARGET state). */
  function sysSwitch(f){
    var on,attr;
    if(f.kind==='pick'){var now=(Z.mem||{})[f.k]||f.picks[0];
      return '<span class="seg sys-sw" role="group" aria-label="'+stdEsc(t(f.n))+'">'+f.picks.map(function(x){return '<button type="button" class="'+(x===now?'on':'')+'" aria-pressed="'+(x===now)+'" data-sys-pick="'+f.k+'" data-to="'+x+'">'+stdEsc(t(f.n+'.'+x))+'</button>';}).join('')+'</span>';}
    if(f.kind==='toggle'){on=!!f.get(Z.mem||{});attr='data-sys-toggle="'+f.ep+'"';}
    else if(f.kind==='auto'){on=!!(Z.auto||{})[f.auto];attr='data-sys-auto="'+f.auto+'"';}
    else if(f.kind==='check'&&f.watch){on=(Z.mem||{})[f.watch.key]!==false;attr='data-sys-toggle="'+f.watch.ep+'"';}
    else return '';
    return '<span class="toggle sys-sw'+(on?' on':'')+'" role="switch" aria-checked="'+(on?'true':'false')+'" aria-label="'+stdEsc(t(f.n))+' · '+(on?t('sys.on'):t('sys.off'))+'" title="'+(on?t('sys.on'):t('sys.off'))+'" '+attr+' data-on="'+(on?'0':'1')+'" style="margin-left:auto;transform:scale(.85)"></span>';
  }
  var sysSel=null;
  function renderSystem(){
    var box=zid('sysList');if(!box)return;
    if(!sysSel)sysSel=FEATURES[0].k;
    var groups={},order=[];
    FEATURES.forEach(function(f){if(f.hidden)return;if(!groups[f.grp]){groups[f.grp]=[];order.push(f.grp);}groups[f.grp].push(f);});
    // `warnNames` gathers the NAMES of the features warning, not only a count. The rail chip used to
    // say only "1 ⚠ · needs attention" — reporting trouble without saying where, so the user still
    // had to come here and scan 14 lines. With names the chip answers "what is failing".
    var okN=0,warnN=0,tot=0,warnNames=[];
    box.innerHTML=order.map(function(g){
      return '<div class="sys-grp">'+stdEsc(t(g))+'</div>'+groups[g].map(function(f){
        var s=sysStatus(f);tot++;if(s.on==='on')okN++;else if(s.on==='warn'||s.on==='off'){warnN++;warnNames.push(t(f.n));}
        // BADGE = ONE status vocabulary (Healthy · On · Off · ⚠), uniform on every row (2026-08-29: on and healthy is enough, the vector or embed
        // numbers are side information). Figures/detail (pending · sessions ·
        // linked · 6/6) became small grey text AFTER the name — side information in a side place.
        var word=badgeWord(s.on,f),info=(s.txt&&s.txt!==word)?'<span class="sxi">'+stdEsc(s.txt)+'</span>':'';
        return '<div class="sys-li'+(f.k===sysSel?' on':'')+'" data-sysfeat="'+f.k+'"><span class="pill '+pillFor(s.on)+'" style="flex:0 0 auto;min-width:56px;text-align:center">'+stdEsc(word)+'</span><span class="sxn">'+stdEsc(t(f.n))+info+'</span>'+sysSwitch(f)+'</div>';
      }).join('');
    }).join('');
    setHealthChip(okN,warnN,tot,warnNames); // the pill on the screen + the chip at the rail foot = THE SAME roll-up
    renderSysDetail();
  }
  /** The result line of a real check: a `probe` row (vector) or any `check` row (its detail, e.g. which runs). */
  function probeLine(f){
    var key=f.probe||(f.kind==='check'&&f.feat);if(!key)return '';
    var c=(Z.checks||{})[key];
    if(!c)return '<div class="muted" style="font-size:11.5px;margin-bottom:12px">'+t('sys.probeHint')+'</div>';
    return '<div style="font-size:11.5px;margin-bottom:12px;display:flex;gap:8px;align-items:center">'
      +'<span class="pill '+pillFor(c.state)+'">'+stdEsc(pillTxt(c.state))+'</span>'
      +'<span class="muted">'+stdEsc(String(c.detail||''))+'</span></div>';
  }
  function renderSysDetail(){
    var box=zid('sysDetail');if(!box)return;
    var f=FEATURES.filter(function(x){return x.k===sysSel;})[0];if(!f){box.innerHTML='';return;}
    var s=sysStatus(f);
    box.innerHTML='<div style="display:flex;align-items:center;gap:10px;margin-bottom:4px"><span class="pill '+pillFor(s.on)+'">'+stdEsc(s.txt)+'</span><b style="font-size:15px">'+stdEsc(t(f.n))+'</b></div>'
      // t(f.grp), NOT f.grp: `grp` is an i18n KEY (normalised 2026-08-13), printing it directly
      // shows the raw text `f.grpCore` on screen.
      +'<div class="muted" style="font-size:10.5px;text-transform:uppercase;letter-spacing:.08em;margin-bottom:10px">'+stdEsc(t(f.grp))+'</div>'
      +'<div class="sxa" style="margin-bottom:14px">'+sysGoto(f)+sysAction(f)+'</div>'
      // The result of the REAL CHECK (probe model). Without this block, after "Check" the result
      // lay still in Z.checks unseen — half done in the true sense. `sysStatus` reads
      // Z.checks only for kind='check', so the stat/toggle feature kinds must show here.
      +probeLine(f)
      +'<div class="mdview">'+stdMd(t(f.doc||f.d||''))+'</div>';
  }
  document.addEventListener('click',function(e){if(e.target.closest&&e.target.closest('.sys-sw'))return;var li=e.target.closest?e.target.closest('#sysList [data-sysfeat]'):null;if(li){sysSel=li.dataset.sysfeat;renderSystem();}});
  document.addEventListener('click',function(e){var b=e.target.closest?e.target.closest('[data-sys-digest]'):null;if(!b)return;var o=b.textContent;b.textContent=t('st.buildingDigest');b.disabled=true;
    zPost('/memory-digest').then(function(r){return zGet('/memory-status?fresh=1').then(function(m){renderMem(m);renderSystem();});}).catch(function(){b.textContent=o;b.disabled=false;});});
  document.addEventListener('click',function(e){var b=e.target.closest?e.target.closest('[data-sys-pick]'):null;if(!b)return;
    var f=FEATURES.filter(function(x){return x.k===b.dataset.sysPick;})[0],prev=(Z.mem=Z.mem||{})[f.k];Z.flagsAt=Z.flagsAt||{};
    Z.mem[f.k]=b.dataset.to;Z.flagsAt[f.k]=Date.now();renderSystem();
    zSave(f.ep+'?to='+b.dataset.to,function(){Z.mem[f.k]=prev;delete Z.flagsAt[f.k];renderSystem();});});
  // 🧹 Clean up spare processes (2026-09-12). The click = permission to CLOSE; the machine decides "busy, then leave it" itself
  // (see `/sweep-procs`), the surface must NOT pass `busy` down — letting the surface decide opens the way for a
  // click to cut into a running web scan. The result is said RIGHT on the button: how many closed, or why not.
  document.addEventListener('click',function(e){var b=e.target.closest?e.target.closest('[data-sys-sweep]'):null;if(!b)return;
    var o=b.textContent;b.textContent=t('sys.sweeping');b.disabled=true;
    zPost('/sweep-procs').then(function(r){
      b.textContent=r&&r.skipped?t('sys.sweepBusy'):(t('sys.sweepDone').replace('{n}',(r&&r.killed)||0));
      return zGet('/check?feature=procs&fresh=1').then(function(c){if(c&&c.feature){Z.checks=Z.checks||{};Z.checks.procs=c;renderSystem();}});
    }).catch(function(){b.textContent=o;}).then(function(){setTimeout(function(){b.textContent=o;b.disabled=false;},2500);});});
  document.addEventListener('click',function(e){var a=e.target.closest?e.target.closest('[data-add-proj]'):null;if(!a)return;var p=a.dataset.addProj;a.textContent='…';a.disabled=true;zPost('/add-project?root='+encodeURIComponent(p)).then(function(r){if(!r||r.ok===false)throw 0;if(r.knownProjects&&Z.status)Z.status.knownProjects=r.knownProjects;zToast(t('toast.added').replace('{p}',zProjName(p)),'ok');return zGet('/memory-status?fresh=1').then(renderMem);}).catch(function(){a.disabled=false;a.textContent='＋ Add';zToast('✗ '+t('q.err'),'err');});}); // 15/12: the click reported nothing, success or failure, and looked dead
  document.addEventListener('click',function(e){
    var tg=e.target.closest?e.target.closest('[data-sys-toggle]'):null;
    var au=e.target.closest?e.target.closest('[data-sys-auto]'):null;
    var ck=e.target.closest?e.target.closest('[data-sys-check]'):null;
    var nv=e.target.closest?e.target.closest('[data-sys-nav]'):null;
    if(tg){var ep=tg.dataset.sysToggle,on=tg.dataset.on==='1';
      // The key in Z.mem of this switch — ONE mapping, used for flipping, stamping and REVERTING.
      // The same `if/else` chain used to be copied in two places; a third copy for reverting invites drift.
      var mk=/hybrid/.test(ep)?'hybrid':/rerank/.test(ep)?'rerank':/scope/.test(ep)?'scope':/paths-watch/.test(ep)?'pathsWatch':/chat-live/.test(ep)?'chatLive':null;
      // Optimistic: flip local state + re-render NOW so the button always toggles
      // back (fixed "turned off and never back on" — was reading a cached /memory-status).
      var prev=mk&&Z.mem?Z.mem[mk]:undefined;
      if(Z.mem&&mk)Z.mem[mk]=on;
      // Stamp the click — renderMem uses this mark so an OLD memory-status payload (fired before the
      // click, arriving after because of a cold run) does not paint the old state over the button just flipped.
      Z.flagsAt=Z.flagsAt||{};if(mk)Z.flagsAt[mk]=Date.now();
      // Save FAILED ⇒ put the button back to the truth + remove the stamp (keeping it would block the real payload for 90 s with a
      // value never written). See `zSave` in core.js for why errors must not be swallowed.
      var undo=function(){if(Z.mem&&mk)Z.mem[mk]=prev;if(mk&&Z.flagsAt)delete Z.flagsAt[mk];renderSystem();
        var h=zid('rHybrid'),k=zid('rRerank');if(h&&Z.mem)h.classList.toggle('on',!!Z.mem.hybrid);if(k&&Z.mem)k.classList.toggle('on',!!Z.mem.rerank);};
      // The path watch switch: the rail chip + card badge read /harness-updates ⇒ ask again right after flipping, do not wait 10′.
      if(/paths-watch/.test(ep)){renderSystem();zSave(ep+'?on='+tg.dataset.on,undo).then(function(j){if(!j)return;return zGet('/harness-updates?fresh=1').then(function(){refreshHarnessUpdates();});}).catch(function(){});return;}
      renderSystem();
      var rh=zid('rHybrid'),rr=zid('rRerank');if(rh&&Z.mem)rh.classList.toggle('on',!!Z.mem.hybrid);if(rr&&Z.mem)rr.classList.toggle('on',!!Z.mem.rerank);
      zSave(ep+'?on='+tg.dataset.on,undo);return;}
    if(au){var nm=au.dataset.sysAuto,ao=au.dataset.on==='1';
      var aprev=!!(Z.auto||{})[nm];
      if(Z.auto)Z.auto[nm]=ao;renderSystem();
      zSave('/set-'+nm+'?on='+au.dataset.on,function(){if(Z.auto)Z.auto[nm]=aprev;renderSystem();})
        .then(function(j){if(!j)return;return zGet('/automation').then(function(a){renderAuto(a);renderSystem();});}).catch(function(){});return;}
    if(ck){var f=ck.dataset.sysCheck;ck.textContent='…';zGet('/check?feature='+f+'&fresh=1').then(function(r){Z.checks[f]=r;renderSystem();}).catch(function(){renderSystem();});return;}
    if(nv){
      var dest=nv.dataset.sysNav;
      // The "Repo standard" box is the home of the dead-path row: it opens from the side bar chip, not a screen.
      if(dest==='__std'){var chip=zid('railStd');if(chip)chip.click();return;}
      var pr=String(dest).split(':');
      // A target that does not exist ⇒ DO NOT GO: `go()` with an unknown name removes every `.on` class and leaves a BLANK
      // PAGE — exactly the `to:'memory'` case that slipped through (user 2026-09-17). Better not to go than to go into nothing.
      if(!document.querySelector('.screen[data-s="'+pr[0]+'"]'))return;
      go(pr[0]);
      if(pr[1]&&typeof subSet==='function'){var at=({recall:'data-rc',gmem:'data-gm',harness:'data-ht',projects:'data-pj',sync:'data-sy'})[pr[0]];if(at)subSet(at,pr[1]);}
      return;
    }
    var rc=e.target.closest&&e.target.closest('[data-act="sysrecheck"]');
    if(rc){
      var ro=rc.innerHTML;rc.disabled=true;rc.innerHTML='⏳ '+t('sys.rechecking');
      sysRecheckAll().then(function(){
        rc.innerHTML='✓ '+t('sys.rechecked');
        setTimeout(function(){rc.disabled=false;rc.innerHTML=ro;},1600);
      });
      return;
    }
  });
  // Resize seams (§5): drag a .seam[data-seam] to size the column BEFORE it (a CSS var on the grid). Persist per key; double-click resets to default.
  // One with [data-seam-tell] sets nothing by itself: it tells its page where it is held, in the event `seam` (rooms-wall.js, where a seam shares the room of two among many).
  function initSeams(){
    document.querySelectorAll('.seam[data-seam],.seam[data-seam-tell]').forEach(function(sm){
      if(sm.__wired)return;sm.__wired=1;
      var key=sm.dataset.seam,cvar='--'+key,cont=sm.parentElement,tell=sm.dataset.seamTell!=null;
      function say(d){sm.dispatchEvent(new CustomEvent('seam',{bubbles:true,detail:d}));}
      if(!tell)try{var v=localStorage.getItem('zemory.seam.'+key);if(v)cont.style.setProperty(cvar,v);}catch(e){}
      sm.addEventListener('mousedown',function(e){e.preventDefault();}); // no text is selected on the way
      sm.addEventListener('pointerdown',function(e){
        // The drag direction is declared as DATA (`data-seam-dir="row"`), not a branch by kind:
        // app-design F1(3) asks for ONE shared engine: a new seam is a new declaration, never new code.
        var row=sm.dataset.seamDir==='row',after=sm.dataset.seamSide==='after',ref=after?sm.nextElementSibling:sm.previousElementSibling;if(e.button||!ref)return;
        var cr=cont.getBoundingClientRect(),rr=ref.getBoundingClientRect();
        var span=row?cr.height:cr.width,start=row?rr.top:rr.left,end=row?cr.bottom:cr.right;
        var min=row?90:180,keep=row?140:240;
        function mv(ev){var at=row?ev.clientY:ev.clientX;if(tell)return say({at:at-(row?cr.top:cr.left)});var px=after?(end-at):(at-start);px=Math.max(min,Math.min(px,span-keep));cont.style.setProperty(cvar,px+'px');}
        function up(){sm.removeEventListener('pointermove',mv);sm.removeEventListener('lostpointercapture',up);sm.classList.remove('drag');if(tell)return say({done:true});try{localStorage.setItem('zemory.seam.'+key,cont.style.getPropertyValue(cvar));}catch(e){}}
        sm.classList.add('drag');sm.setPointerCapture(e.pointerId);sm.addEventListener('pointermove',mv);sm.addEventListener('lostpointercapture',up);
      });
      sm.addEventListener('dblclick',function(){if(tell)return say({reset:true});cont.style.removeProperty(cvar);try{localStorage.removeItem('zemory.seam.'+key);}catch(e){}});
    });
  }

  // ── MOVED FROM graph.js 2026-08-07: health + check, not graph
  function setHealthChip(okN,warnN,tot,warnNames){
    var el=zid('sysSummary');
    if(el){el.className='pill '+(warnN?'warn':'ok');el.textContent=t('sys.health').replace('{ok}',okN).replace('{n}',tot)+(warnN?' · '+warnN+' ⚠':'');}
    var rh=zid('railHealth'),rd=zid('railDot'),rs=zid('railHealthSub');
    if(rh)rh.textContent=warnN?(warnN+' ⚠'):(okN+' OK');
    if(rd)rd.classList.toggle('warn',warnN>0);
    // The sub line names the feature warning instead of the generic "needs attention" — a chip that only
    // reports "something is wrong" still makes the user go search. Several warning at once ⇒ name the first
    // + "+N" so the rail does not grow (the chip is narrow, overflowing text is even harder to read).
    if(rs){
      rs.removeAttribute('data-i18n');
      var names=warnNames||[];
      rs.textContent=warnN
        ? (names.length ? names[0]+(names.length>1?' +'+(names.length-1):'') : t('rail.needAttn'))
        : t('rail.allGreen');
    }
  }
  // ONE list of checks for EVERY refresh path (on load · the "Recheck all" button · the automatic beat).
  // Copying this list to several places drifts sooner or later — one side adds a new check, the other
  // forgets, and the reader has no way to know how fresh the table is.
  // DERIVED FROM THE FEATURES TABLE ITSELF, no second list kept. The old version typed five names by hand, so a new
  // check row was NEVER asked — the row showed but its status stayed empty forever (measured
  // 2026-09-17 with the `templates` row). Two lists for one thing are one list that will forget.
  var SYS_CHECKS=FEATURES.filter(function(f){return f.kind==='check'&&f.feat;}).map(function(f){return f.feat;});
  /** Load the real checks (/check) then redraw the inventory. `fresh` = skip the daemon's 10′ cache —
   *  the true meaning of the ↻ button; the normal load path still uses the cache so opening the window does not measure from scratch. */
  function refreshChecks(fresh){ // ONE at a time (15/12): seven at once held most of the browser's 6 connections for 60+ s on a cold daemon and every click queued
    var q=SYS_CHECKS.slice(),next=function(){var f=q.shift();if(!f)return Promise.resolve();
      return zGet('/check?feature='+f+(fresh?'&fresh=1':'')).then(function(r){Z.checks[f]=r;renderSystem();})
        // Network error/daemon busy: mark only when there is NO result yet. Overwriting a right result with 'off' would turn a passing
        // miss into a false red light (a surface dies with its background); keeping the old number for the next round is more honest.
        .catch(function(){if(!Z.checks[f])Z.checks[f]={state:'off',detail:'err'};}).then(next);};
    return next().then(function(){renderSystem();});
  }

  // ── The UPDATE exclamation on the rail (2026-08-21, user decision): a repo in the registry OLD against the current
  //    standard ⇒ a chip shows right ABOVE the health chip, clicking goes to the Projects screen. Every repo in step ⇒ HIDDEN
  //    ENTIRELY (a permanent green chip only adds noise). Sparse polling: /harness-updates is already cached 5'
  //    on the daemon side, this asks again every 10' + once at app start. Fail-open: an error ⇒ stays hidden.
  // ── Chip ④ REPO GATES (user 2026-10-07): whether a repo RUNS its gates. It follows EVERY refresh path of chip ② (boot · language
  //    change · the 10′ beat) by being called from refreshHarnessUpdates itself — a second list of call sites is a list that will forget.
  var GATES=null,MACHINES=[];
  // Every machine's rows in one list (26/11: merge in the PC's repos too): this machine's as measured here, the other machine's as
  // it last published them (docs/machine-gates.ts), each tagged with its host and the time it measured.
  function allGateRows(){
    var out=(GATES||[]).slice();
    (MACHINES||[]).forEach(function(m){(m.repos||[]).forEach(function(g){out.push(Object.assign({},g,{host:m.host,hostAt:m.at}));});});
    return out;
  }
  function gateName(g){return g.host?g.host+' · '+g.name:g.name;}
  function refreshRepoGates(fresh){
    return zGet('/repo-gates'+(fresh?'?fresh=1':'')).then(function(r){
      var chip=zid('railGates');if(!chip)return;
      GATES=(r&&r.repos)||[];MACHINES=(r&&r.machines)||[];
      var rows=allGateRows();
      var bad=rows.filter(function(g){return g.gaps>0;});
      chip.style.display='';
      // the walk has not finished yet: say so, and ask again shortly (never "all gates run" before it was measured)
      if(r&&r.measuring){chip.classList.remove('warn');zset('railGatesN',t('rail.gatesMeasuring'));zset('railGatesSub','');setTimeout(refreshRepoGates,60000);return r;}
      chip.classList.toggle('warn',!!bad.length);
      var d=chip.querySelector('.dot');if(d)d.className=bad.length?'dot warn':'dot';
      zset('railGatesN',bad.length?t('rail.gatesBad').replace('{n}',bad.length)+' ⚠':t('rail.gatesOk'));
      zset('railGatesSub',bad.length?gateName(bad[0])+(bad.length>1?' +'+(bad.length-1):''):t('rail.gatesOkSub').replace('{n}',rows.length));
      return r;
    // Background refresh stays quiet (fail-open); a refresh the USER asked for (`fresh`) must surface the failure —
    // swallowing it made "Recheck gates" look finished when the check never ran.
    }).catch(function(e){if(fresh)throw e;});
  }
  // One checklist row per repo, four checks (2026-10-07: check it as a checklist per repo). A ✗ cell says in a
  // word what is missing; the full sentence (gateLines) is its tooltip. Repos with gaps first.
  function gateCells(g){
    var ok=function(txt,tip){return {ok:true,txt:txt||'✓',tip:tip};},no=function(txt,tip){return {ok:false,txt:'✗ '+txt,tip:tip};},na={na:true,txt:'—'};
    var guard=g.wiring===null?no(t('gates.cellNo'),t('gates.noGuard')):(g.wiring&&g.wiring.length?no(t('gates.cellTools').replace('{n}',g.wiring.length),t('gates.matcher').replace('{t}',g.wiring.join(' · '))):ok());
    var pre=g.precommit==='guard'?ok():g.precommit==='no-git'?na:g.precommit==='none'?no(t('gates.cellNo'),t('gates.noPrecommit')):no(t('gates.cellOwn'),t('gates.ownPrecommit'));
    // Constitution gates (user 25/11: every repo has a constitution, a column of dashes was nonsense). Folder harness: its
    // article folders counted like the rules (cons); file harness: the gate table of 02_RULES, plus the READ-CAREFULLY block
    // it needs (that file-harness-only column was dropped).
    var cc=g.cons;
    var hp=cc?(cc.missing.length?no(cc.hooked+'/'+cc.gateable,t('gates.consMissing').replace('{l}',cc.missing.map(function(m){return m.id+' — '+m.why;}).join(' · '))):
      ok('✓ '+cc.hooked+'/'+cc.gateable,t('gates.ruleOk').replace('{h}',cc.hooked).replace('{j}',cc.judgement))):
      !g.hp?na:(g.top&&g.top.length)?no(t('gates.cellStale'),t('gates.top')):!g.hp.table?no(t('gates.cellNoTable'),t('gates.noTable').replace('{n}',g.hp.articles)):
      g.hp.missing.length?no((g.hp.articles-g.hp.missing.length)+'/'+g.hp.articles,t('gates.noRow').replace('{a}',g.hp.missing.join(', ')).replace('{n}',g.hp.articles)):ok('✓ '+g.hp.articles+'/'+g.hp.articles);
    // Rule gates (plan/27 §3): rules REGISTERED as gateable vs those whose gate really runs here; judgement rules are not counted.
    var rr=g.rules;
    var rules=!rr?na:rr.noCore?no(t('gates.cellNoCore'),t('gates.noCore')):(g.core&&g.core.length)?no(t('gates.cellMarks'),g.core.join(' · ')):
      rr.missing.length?no(rr.hooked+'/'+rr.gateable,t('gates.ruleMissing').replace('{l}',rr.missing.map(function(m){return m.id+' — '+m.why;}).join(' · '))):
      ok('✓ '+rr.hooked+'/'+rr.gateable,t('gates.ruleOk').replace('{h}',rr.hooked).replace('{j}',rr.judgement));
    // Skill gates (user 24/11): every skill reminds on the words of a request; the cell names the ones that do not.
    var sk=!g.skills?na:g.skills.length?no(g.skills.length+'',t('gates.skillMissing').replace('{l}',g.skills.join(' · '))):ok();
    var rf=g.readFirst===false?no(t('gates.cellNo'),t('gates.noReadFirst')):ok();
    // The daemon's periodic sweep (conform · validate · todo verify); null = not swept yet. Labels via i18n, the finding
    // itself is the check's own text.
    var s=g.sweep,parts=[];
    if(s){
      [['conform','gates.swConform'],['validate','gates.swValidate'],['todo','gates.swTodo']].forEach(function(k){
        var c=s[k[0]];if(c&&c.count)parts.push(t(k[1]).replace('{n}',c.count)+(c.first?' — '+c.first:''));
      });
      (s.failed||[]).forEach(function(f){parts.push(t('gates.swFailed')+' — '+f);});
    }
    var sw=!s?na:(parts.length?no(t('gates.cellFindings').replace('{n}',parts.length),parts.join(' · ')):ok());
    return [guard,pre,rules,hp,sk,rf,sw];
  }
  function gatesDialog(){
    // The dialog opens at once on the rows the chip already holds and says it is re-checking; the fresh pass (~5 s over
    // 20 repos) redraws it when it lands. Waiting for that pass before opening read as a dead button (7.9 s, 2026-10-20).
    var open=function(){var d=zid('zDlg');return !!d&&d.classList.contains('on')&&d.dataset.dlg==='gates';};
    function draw(note){
      var rows=allGateRows().sort(function(a,b){return (b.gaps>0)-(a.gaps>0)||(a.host||'').localeCompare(b.host||'')||a.name.localeCompare(b.name);});
      var when=function(iso){var d=new Date(iso);return ('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2)+' '+('0'+d.getDate()).slice(-2)+'/'+('0'+(d.getMonth()+1)).slice(-2);};
      var cell=function(c){return '<span class="'+(c.na?'na':c.ok?'ok':'no')+'"'+(c.tip?' title="'+stdEsc(c.tip)+'"':'')+'>'+stdEsc(c.txt)+'</span>';};
      var head='<div class="gchk h"><span>'+stdEsc(t('gates.colRepo'))+'</span><span>'+stdEsc(t('gates.colGuard'))+'</span><span>'+stdEsc(t('gates.colPre'))+
        '</span><span>'+stdEsc(t('gates.colRules'))+'</span><span>'+stdEsc(t('gates.colHp'))+'</span><span>'+stdEsc(t('gates.colSkills'))+'</span><span>'+stdEsc(t('gates.colRf'))+'</span><span>'+stdEsc(t('gates.colSweep'))+'</span></div>';
      var body=rows.length?head+rows.map(function(g){
        var tag=g.host?'<small class="muted gchk-host">'+stdEsc(t('gates.otherMachine').replace('{h}',g.host).replace('{t}',when(g.hostAt)))+'</small>':'';
        return '<div class="gchk"><b title="'+stdEsc(g.root||'')+'">'+(g.host?stdEsc(g.name):'<a data-gate-open="'+stdEsc(g.root||'')+'">'+stdEsc(g.name)+'</a>')+tag+'</b>'+gateCells(g).map(cell).join('')+'</div>';
      }).join(''):GATES===null?'':'<div class="muted">'+stdEsc(t('gates.allOk'))+'</div>';
      zDialog({iconHtml:ZICON.gates,size:'lg',tag:'gates',title:t('gates.title'),bodyHtml:'<div style="font-size:12.5px">'+body+'</div>',
        okLabel:t('gates.recheck'),onOk:function(){
          var okb=zid('zDlgOk');if(okb)okb.disabled=true;zDlgMsg(t('upd.rechecking'));
          refreshRepoGates(true).then(function(r){draw(checkedNote(r));})
            .catch(function(){zDlgMsg(t('upd.recheckErr'));if(okb)okb.disabled=false;});
          return true;
        }});
      if(note)zDlgMsg(note);
    }
    // A re-check that changes nothing must still SAY it ran: when, and what it found.
    function checkedNote(r){
      var at=r&&r.checkedAt?new Date(r.checkedAt):new Date();
      var n=allGateRows().filter(function(g){return g.gaps>0;}).length;
      var hh=('0'+at.getHours()).slice(-2)+':'+('0'+at.getMinutes()).slice(-2);
      var note=(n?t('gates.checkedBad').replace('{n}',n):t('gates.checkedOk')).replace('{t}',hh);
      // The sweep column has its own clock: the re-check starts a new sweep in the background (it takes minutes), so the
      // note says when the shown one was measured, and the dialog redraws itself when the new one lands.
      if(r&&r.sweepAt){var sa=new Date(r.sweepAt);note+=t('gates.sweepAt').replace('{t}',('0'+sa.getHours()).slice(-2)+':'+('0'+sa.getMinutes()).slice(-2)+' '+('0'+sa.getDate()).slice(-2)+'/'+('0'+(sa.getMonth()+1)).slice(-2));}
      if(r&&r.sweeping){note+=t('gates.sweeping');setTimeout(function(){if(open())refreshRepoGates().then(function(r2){if(open())draw(checkedNote(r2));});},30000);}
      return note;
    }
    draw(t('upd.rechecking'));
    var okb=zid('zDlgOk');if(okb)okb.disabled=true;
    refreshRepoGates(true).then(function(r){if(open())draw(checkedNote(r));},function(){if(open()){zDlgMsg(t('upd.recheckErr'));if(okb)okb.disabled=false;}});
  }
  document.addEventListener('click',function(e){if(e.target.closest&&e.target.closest('#railGates'))gatesDialog();});
  function refreshHarnessUpdates(){
    refreshRepoGates();
    return zGet('/harness-updates').then(function(r){
      var appChip=zid('railApp'),appN=zid('railAppN'),appSub=zid('railAppSub');
      var stdChip=zid('railStd'),stdN=zid('railStdN'),stdSub=zid('railStdSub');
      if(!appChip||!stdChip)return;
      var stale=(r&&r.stale)||[];
      // Kept so the Projects screen marks the RIGHT card of an off-standard repo — an orange dot on the rail that leads to no
      // card standing out is "jumping in with nothing said" (user 2026-08-29).
      Z.updStale=stale;
      // NEWLY DEAD paths per repo (plan/21 §2.3) — the same source /harness-updates, the same chip (2026-09-10: a badge that checks repos against the
      // standard is there already, so that one is used). The sweep watches 17 repos but the Features row only speaks of
      // the daemon's project — Dept_LOG newly dead while the UI was silent (measured 2026-09-10). Kept for the dialog + Projects cards to share.
      var dead=(r&&r.deadPaths)||[];Z.updDead=dead;
      // "Cannot conclude" goes along, with NO colour change — but it must show (2026-09-17: if it cannot detect, say it cannot detect).
      Z.updUnproven=(r&&r.unprovenPaths)||[];
      var app=r&&r.appUpdate;UPD_APP=app||null;UPD_AHEAD=(r&&r.appAhead)||null;UPD_LAST=(r&&r.appLastUpdate)||null;UPD_CHECK=!(r&&r.repoStdCheck===false);
      // TWO INDEPENDENT FACTS, TWO CHIPS — no early `return` any more. The old version put "new zemory build" first then
      // quit, so with a new build AND an off-standard repo the repo half VANISHED from the rail; the user hit
      // exactly that case on the PC and did not know which update was needed (2026-09-09). Both chips
      // ALWAYS show (2026-08-29: it is green once nothing is wrong any more), orange when there is work.
      function paint(chip,nEl,subEl,warn,title,sub){
        chip.style.display='';
        chip.classList.toggle('warn',!!warn); // the icon changes colour along — a folded rail keeps only the icon
        var d=chip.querySelector('.dot');if(d)d.className=warn?'dot warn':'dot';
        if(nEl)nEl.textContent=title+(warn?' ⚠':'');
        if(subEl)subEl.textContent=sub;
      }
      // ① THE ZEMORY BUILD (machine level) — speaks only of the tool running.
      paint(appChip,appN,appSub,!!app,
        app?t('rail.updApp').replace('{v}',app.latest):t('rail.appOk'),
        app?t('rail.updAppSub').replace('{have}',app.have).replace('{from}',app.from)
           :((zid('topVersion')||{}).textContent||''));
      // ② REPO STANDARD (project level) — speaks of the repos in the registry, with NOTHING to do with the app build.
      // Repo check switch off ⇒ say plainly "not checked", never pretend green for lack of a measure (article 12).
      // The chip is orange when a repo is OFF STANDARD or has NEWLY DEAD paths; the title favours the standard half, the sub line names both.
      var deadSub=dead.length?t('rail.deadSub').replace('{name}',dead[0].name).replace('{n}',dead[0].newlyDead)+(dead.length>1?' +'+(dead.length-1):''):'';
      // the repo walk has not finished yet (minutes through a Docker mount): say so, and ask again shortly
      if(r&&r.measuring&&UPD_CHECK&&!dead.length){paint(stdChip,stdN,stdSub,false,t('rail.stdMeasuring'),'');setTimeout(refreshHarnessUpdates,60000);return;}
      paint(stdChip,stdN,stdSub,!!(stale.length||dead.length),
        stale.length?t('rail.updOld').replace('{n}',stale.length)
          :dead.length?t('rail.deadOld').replace('{n}',dead.length)
          :!UPD_CHECK?t('rail.stdOff'):t('rail.stdOk'),
        stale.length?stale[0].name+(stale.length>1?' +'+(stale.length-1):'')+(deadSub?' · '+deadSub:'')
          :dead.length?deadSub
          :!UPD_CHECK?'':t('rail.stdOkSub').replace('{n}',((Z.status&&Z.status.knownProjects)||[]).length));
    }).catch(function(){});
  }
  // The FIRST round is called by zboot AFTER /ping returns (the real language + version). Calling it here at script load drew the chip
  // in the default LANG 'vi' and read #topVersion while it was still the placeholder "v1.0.0" — headless shot 2026-09-07:
  // "Updated · v1.0.0 · repos on the standard" on the EN screen of build 2.15.0. The 10′ beat stays.
  setInterval(refreshHarnessUpdates,600000);
  /** ONE path rerunning every check of the Features screen — the "Recheck all" button and the automatic beat
   *  both call this function. Split out because two paths copying the same logic drift sooner or later: one side adds
   *  a new source, the other forgets, and the reader has no way to know which table is fresher.
   *  Pull again ALL the sources this list reads — `/status` included (harness files + knownProjects). */
  function sysRecheckAll(){
    return Promise.all([
      zGet('/status').then(renderStatus).catch(function(){}),
      zGet('/memory-status?fresh=1').then(renderMem).catch(function(){}),
      zGet('/automation').then(renderAuto).catch(function(){}),
      refreshChecks(true)
    ]).then(function(){renderSystem();});
  }
  // PERIODIC SELF-CHECK (user 2026-09-09). The watch beat is 60 s, the REAL interval is `checksAuto.everyMin` —
  // changing the interval in ⚙ takes effect at once, no need to reopen the window. Three deliberate latches:
  //  · `document.hidden` ⇒ SKIP, not postpone: a hidden window means nobody reads the table, while every round
  //    is 3 endpoints + 3 `fresh=1` checks (skipping the daemon's 10′ cache) — exactly the kind of quiet background
  //    work `02_RULES` calls adding a failure point on one's own.
  //  · runs only when the SWITCH is on; off by default, on the same reasoning as autostart/autosync.
  //  · a round running means no second round is launched (`ckBusy`) — the daemon has a write-gate, but
  //    stacking measuring rounds only lets the later numbers overwrite the earlier ones.
  var ckAt=0,ckBusy=false;
  setInterval(function(){
    if(document.hidden||ckBusy)return;
    var c=(Z.auto||{}).checksAuto;if(!c||!c.on)return;
    var every=Math.max(5,Number(c.everyMin)||30)*60000;
    if(Date.now()-ckAt<every)return;
    ckBusy=true;ckAt=Date.now();
    sysRecheckAll().then(function(){ckBusy=false;}).catch(function(){ckBusy=false;});
  },60000);
  // Clicking the update dot ⇒ a BOX in place (no screen jump — the original aim of 23/08 was "a new build → click update", VS Code style):
  // top = the zemory build (running / new on the shared channel / Update button); bottom = off-standard repos (listed + how to apply).
  var UPD_APP=null,UPD_AHEAD=null,UPD_CHECK=true,UPD_LAST=null;
  // Recount the button label by the number of ticked boxes.
  document.addEventListener('change',function(e){
    if(e.target&&e.target.classList&&e.target.classList.contains('upd-pick')){var n=document.querySelectorAll('.upd-pick:checked').length,b=zid('updApplySel');if(b){b.textContent=t('upd.applySel').replace('{n}',n);b.disabled=!n;}return;}
    if(e.target&&e.target.id==='updCheckRepos'){var on=e.target.checked,box=e.target;
      // A checkbox is a SAVED setting too ⇒ on failure untick back + report, never leave it standing
      // as if saved (the same rule as every switch — see `zSave` in core.js).
      zSave('/set-repo-std-check?on='+(on?'1':'0'),function(){box.checked=!on;}).then(function(j){if(!j)return;UPD_CHECK=on;return zGet('/harness-updates?fresh=1').then(function(){refreshHarnessUpdates().then(function(){zDlgClose();var c=zid('railStd');if(c&&c.style.display!=='none')c.click();});});});}
  });
  // "Update selected": apply in turn to each ticked repo (every click of the user = permission for EXACTLY those repos).
  // The two buttons of the "hand to the agent" block: copy the message · open the Graph of the first repo in the list.
  document.addEventListener('click',function(e){
    var b=e.target&&e.target.closest?e.target.closest('[data-act="dead-prompt-copy"],[data-act="dead-graph"]'):null;
    if(!b)return;
    if(b.getAttribute('data-act')==='dead-prompt-copy'){
      var pre=zid('deadPrompt');if(!pre)return;
      var txt=pre.textContent||'';
      // The same shape as the p2p Copy button: report RIGHT AT the button, never a silent click.
      var done=function(){var o=b.textContent;b.textContent=t('p2p.copied');setTimeout(function(){b.textContent=o;},1400);};
      if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(done).catch(function(){});
      else{try{var ta=document.createElement('textarea');ta.value=txt;document.body.appendChild(ta);ta.select();document.execCommand('copy');document.body.removeChild(ta);done();}catch(_){}}
      return;
    }
    // Open Graph: close the box then go to the Projects screen. Does NOT open a repo's detail by itself — which repo is
    // the user's choice, and `showProjDetail` needs the `profile` that the dead-path list does not keep.
    var dlg=document.querySelector('.dlg-back.on');if(dlg)dlg.classList.remove('on');
    if(typeof go==='function')go('projects');
  });
  document.addEventListener('click',function(e){
    if(!(e.target&&e.target.id==='updApplySel'))return;
    var picks=Array.prototype.slice.call(document.querySelectorAll('.upd-pick:checked')).map(function(c){return c.getAttribute('data-root');});
    if(!picks.length)return;
    var btn=e.target;btn.disabled=true;btn.textContent='…';
    var i=0,okN=0;
    function next(){
      // Re-measure, then REDRAW the open box from the fresh numbers (2026-10-08: it updates at once after the click) —
      // repainting only the rail chip left the stale list standing in the box.
      if(i>=picks.length){var note=t('upd.applied2').replace('{n}',okN).replace('{m}',picks.length);btn.textContent=note;
        zGet('/harness-updates?fresh=1').then(function(){if(zid('updApplySel'))updDialogStd(note);else refreshHarnessUpdates();});return;}
      // Find the row by comparing the dataset, NOT with a CSS selector: a Windows path holds `\` which breaks a selector ⇒ the first
      // version applied FOR REAL (the log + guard file recorded it) but the row was not redrawn — the user read it as "a fake apply" (2026-08-29).
      var root=picks[i++],row=Array.prototype.slice.call(document.querySelectorAll('.upd-row')).filter(function(x){return x.getAttribute('data-root')===root;})[0],stEl=row&&row.querySelector('.upd-st');
      if(stEl)stEl.textContent='…';
      zPost('/harness-apply?root='+encodeURIComponent(root)).then(function(r){
        r=r||{};
        if(stEl)stEl.textContent=r.ok?t('upd.applied').replace('{n}',(r.added||[]).length+(r.stdWritten||0)).replace('{g}',r.guard?'✓':'—')+(r.stdSkipped?' · '+t('upd.stdSkipped').replace('{k}',r.stdSkipped):''):(t('upd.applyFail')+(r.error?' · '+r.error:''));
        // Done = the write went through AND nothing was left for a hand fix. A skipped file means the repo is STILL
        // off-standard (2026-10-08: "applied 3/3" while 0 bytes were carried — the badge never turned green).
        var cb=row&&row.querySelector('.upd-pick');if(cb){cb.checked=false;}
        if(r.ok&&!r.stdSkipped){okN++;if(cb)cb.disabled=true;if(row){row.innerHTML=row.innerHTML.replace('⚠','✓');}}
        next();
      }).catch(function(){if(stEl)stEl.textContent=t('upd.applyFail');next();});
    }
    next();
  });
  // TWO SEPARATE dialogs for two separate jobs (2026-09-09: the notice that repos are on the standard is a different thing). Merged, one box must
  // tell two stories of different levels in one frame, and the reader
  // does not know what the "Update now" button is updating — the tool or the repos.
  /** ① The zemory build on THIS machine: what runs · what is new on the shared channel · the self-update button. */
  function updDialogApp(){
    var app=UPD_APP;
    // The measuring source is shown RIGHT on the box: 'git' = asking the remote of the tool repo (the main source since 2026-09-15),
    // 'channel' = the stamp on the shared channel (the side source, used only when the machine cannot ask git).
    var fromGit=app&&app.source==='git';
    var body=app
      ?'<div style="display:flex;gap:10px;align-items:baseline;flex-wrap:wrap"><span class="muted">'+stdEsc(t('upd.appHave'))+'</span><b>'+stdEsc(app.have)+'</b><span class="muted">→ '+stdEsc(t(fromGit?'upd.appLatestGit':'upd.appLatest'))+'</span><b>'+stdEsc(app.latest)+'</b></div>'
        +'<div class="muted" style="font-size:11px;margin-top:4px">'+stdEsc(t(fromGit?'upd.appFromGit':'upd.appFrom').replace('{from}',app.from||'?').replace('{at}',String(app.at||'').slice(0,16).replace('T',' ')))+'</div>'
      // 🔴 Three states, not two. The previous version had only *new build* and *already newest*, so when
      // the build on the machine was HIGHER than the repo it printed "already the newest" — wrong, since the machine runs a build
      // that NO LONGER exists on the repo. Hit for real 23/09 after a version roll-back.
      :UPD_AHEAD
      ?'<div>'+stdEsc(t('upd.appAhead').replace('{have}',UPD_AHEAD.have).replace('{latest}',UPD_AHEAD.latest).replace('{from}',UPD_AHEAD.from||'?'))+'</div>'
      :'<div>'+stdEsc(t('upd.appOk').replace('{v}',((zid('topVersion')||{}).textContent||'').replace(/^v/,'')))+'</div>';
    zDialog({iconHtml:ZICON.app,title:t('upd.appTitle'),bodyHtml:'<div style="font-size:13px">'+(UPD_LAST&&UPD_LAST.ok===false?'<div style="color:var(--danger);margin-bottom:8px">'+stdEsc(t('upd.lastFail').replace('{step}',UPD_LAST.step||'?').replace('{e}',String(UPD_LAST.error||'').slice(0,300)))+'</div>':'')+body+'</div>',
      // NO new build ⇒ the button slot becomes "recheck", not a mute Close button. With a new build that slot
      // is "Update now" — then nobody needs to check again.
      okLabel:app?t('upd.btn'):t('upd.recheck'),
      onOk:app?function(){
        var okb=zid('zDlgOk');if(okb)okb.disabled=true;zDlgMsg(t('upd.running'));
        // A second press after the clash list (plan/27 §2f) carries the answer: ticked = keep the local version.
        var boxes=document.querySelectorAll('#updClash input[type=checkbox]'),q='';
        if(boxes.length)q='?keep='+encodeURIComponent(JSON.stringify([].filter.call(boxes,function(b){return b.checked;}).map(function(b){return b.value;})));
        zPost('/selfupdate'+q).then(function(r){
          r=r||{};
          if(r.clash){
            zid('zDlgBody').innerHTML='<div id="updClash" style="font-size:12.5px"><div style="margin-bottom:6px">'+stdEsc(t('upd.clashHead').replace('{n}',r.clash.length))+'</div>'
              +r.clash.map(function(p){return '<label style="display:flex;gap:8px;align-items:center;padding:3px 0"><input type="checkbox" checked value="'+stdEsc(p)+'"><code>'+stdEsc(p)+'</code></label>';}).join('')
              +'<div class="muted" style="font-size:11px;margin-top:6px">'+stdEsc(t('upd.clashKept'))+'</div></div>';
            zDlgMsg('');if(okb)okb.disabled=false;return;
          }
          if(!r.ok){zDlgMsg(t('upd.fail').replace('{e}',r.error||''));if(okb)okb.disabled=false;return;}
          // Handed over ≠ done. The rebuild starts in ANOTHER PROCESS after the daemon exits;
          // saying "updated" right here is a lie, and if the build step fails no surface is left
          // to report it — so this sentence must point straight at where to read the log.
          if(r.handoff){zDlgMsg(t('upd.handoff'));return;}
          zDlgMsg(t('upd.done').replace('{have}',r.have||'').replace('{latest}',r.latest||''));
        }).catch(function(){zDlgMsg(t('upd.done').replace('{have}',app.have).replace('{latest}',app.latest));}); // the daemon exiting mid-response = it went off to rebuild
        return true;
      }:function(){
        var okb=zid('zDlgOk');if(okb)okb.disabled=true;zDlgMsg(t('upd.rechecking'));
        zGet('/harness-updates?fresh=1').then(function(){return refreshHarnessUpdates();})
          .then(function(){zDlgClose();updDialogApp();})
          .catch(function(){zDlgMsg(t('upd.recheckErr'));if(okb)okb.disabled=false;});
        return true;   // keep the box open: closing and reopening loses the reader's place
      }});
  }
  /** ② The harness standard of THE REPOS: which repos are still old, tick to apply, and whether the repo round check is switched on. */
  function updDialogStd(note){
    // TAKE FRESH NUMBERS before drawing (2026-09-17: once it is fixed, the app corrects itself). The old version drew
    // from the `Z.updDead` of the previous poll — the poll beat is 10′, so fixing with the CLI then opening the box still showed old numbers.
    // `/harness-updates` reads `deadPaths` straight from state, no cache ⇒ one call is enough. A network miss ⇒
    // draw with the numbers at hand (fail-open), never an empty box.
    function draw(){
      var st=Z.updStale||[];
      var body=buildRepoBlock(st);
      // Size M (user 2026-09-10): the S box squeezed the "old → new" line of a fix proposal into 3 lines of text stuck together.
      zDialog({iconHtml:ZICON.std,size:'md',title:t('upd.stdTitle'),bodyHtml:'<div style="font-size:13px">'+body+'</div>',
        // This box used to have `onOk:null` ⇒ only a Close button, even when the user had just fixed a repo
        // and wanted the app to count again at once. The button slot is now "recheck repos".
        okLabel:t('upd.recheckStd'),onOk:function(){
          var okb=zid('zDlgOk');if(okb)okb.disabled=true;zDlgMsg(t('upd.rechecking'));
          zGet('/harness-updates?fresh=1').then(function(){return refreshHarnessUpdates();})
            .then(function(){if(okb)okb.disabled=false;zDlgMsg('');draw();})
            .catch(function(){zDlgMsg(t('upd.recheckErr'));if(okb)okb.disabled=false;});
          return true;
        }});
      loadFixProposals();
      if(note){zDlgMsg(note);note='';}
    }
    refreshHarnessUpdates().then(draw,draw);
  }
  // FIX PROPOSALS for dead paths (plan/21 §5.6, 2026-09-10: propose + tick + Apply): each .fixbox asks
  // /paths-fix?root= (running the monitor ~0.5 s/repo, so asked only when the dialog opens, only for repos with newly dead paths). A unique target
  // ⇒ an "old → new" line + a checkbox (ticked by default); none ⇒ say plainly "fix by hand". The Apply click = permission to write.
  function loadFixProposals(){
    Array.prototype.slice.call(document.querySelectorAll('.fixbox[data-fixroot]')).forEach(function(box){
      var root=decodeURIComponent(box.getAttribute('data-fixroot')||'');
      zGet('/paths-fix?root='+encodeURIComponent(root)).then(function(r){
        var ps=(r&&r.ok&&r.proposals)||[];
        if(!ps.length){box.textContent=r&&r.ok?t('fix.noneRows'):t('fix.fail');return;}
        var n=0;
        box.innerHTML=ps.map(function(p){
          var loc=stdEsc(p.file+':'+p.line);
          if(!p.to){return '<div class="fix-row" style="padding:2px 0">· '+loc+' <code>'+stdEsc(p.from)+'</code> — '+stdEsc(t('fix.noCand'))+((p.candidates&&p.candidates.length)?' · '+stdEsc(t('fix.ambiguous').replace('{n}',p.candidates.length)):'')+'</div>';}
          n++;
          // Two paths as TWO clear lines "old:" / "new:" (user 2026-09-10) — an "old → new" line that wraps cannot show what is changing.
          return '<label class="fix-row" style="display:flex;gap:6px;align-items:flex-start;padding:3px 0;cursor:pointer"><input type="checkbox" class="fix-pick" checked style="margin-top:2px" data-fix="'+encodeURIComponent(JSON.stringify({file:p.file,line:p.line,from:p.from,to:p.to}))+'"> <span class="fix-st" style="display:grid;grid-template-columns:auto 1fr;gap:1px 8px;word-break:break-all;min-width:0"><span style="grid-column:1/3">'+loc+'</span><span class="muted">'+stdEsc(t('fix.old'))+'</span><code>'+stdEsc(p.from)+'</code><span class="muted">'+stdEsc(t('fix.new'))+'</span><code>'+stdEsc(p.to)+'</code></span></label>';
        }).join('')+(n?'<div style="display:flex;gap:8px;align-items:center;margin-top:4px"><button class="btn sm primary fix-apply" data-fixroot="'+encodeURIComponent(root)+'">'+stdEsc(t('fix.apply').replace('{n}',n))+'</button><span class="muted">'+stdEsc(t('fix.consent'))+'</span></div>':'');
        box.classList.remove('muted');
      }).catch(function(){box.textContent=t('fix.fail');});
    });
  }
  document.addEventListener('change',function(e){
    if(!(e.target&&e.target.classList&&e.target.classList.contains('fix-pick')))return;
    var box=e.target.closest('.fixbox');if(!box)return;
    var n=box.querySelectorAll('.fix-pick:checked').length,b=box.querySelector('.fix-apply');
    if(b){b.textContent=t('fix.apply').replace('{n}',n);b.disabled=!n;}
  });
  document.addEventListener('click',function(e){
    var btn=e.target&&e.target.closest?e.target.closest('.fix-apply'):null;if(!btn)return;
    var box=btn.closest('.fixbox'),root=decodeURIComponent(btn.getAttribute('data-fixroot')||'');
    var picks=Array.prototype.slice.call(box.querySelectorAll('.fix-pick:checked'));
    var fixes=picks.map(function(c){return JSON.parse(decodeURIComponent(c.getAttribute('data-fix')));});
    if(!fixes.length)return;
    btn.disabled=true;btn.textContent='…';
    zPost('/paths-fix-apply?root='+encodeURIComponent(root)+'&fixes='+encodeURIComponent(JSON.stringify(fixes))).then(function(r){
      r=r||{};var rs=r.results||[];var ok=rs.filter(function(x){return x.ok;}).length;
      picks.forEach(function(c,i){var res=rs[i]||{};var st=c.parentNode.querySelector('.fix-st');c.disabled=true;if(res.ok){c.checked=false;if(st)st.innerHTML='✓ '+st.innerHTML;}else if(st){st.innerHTML=st.innerHTML+' <span class="muted">✗ '+stdEsc(res.error||t('fix.fail'))+'</span>';}});
      btn.textContent=t('fix.applied').replace('{n}',ok).replace('{m}',rs.length);
      zGet('/harness-updates?fresh=1').then(function(){refreshHarnessUpdates();});
    }).catch(function(){btn.textContent=t('fix.fail');btn.disabled=false;});
  });
  document.addEventListener('click',function(e){
    if(!e.target.closest)return;
    if(e.target.closest('#railApp')){updDialogApp();return;}
    if(e.target.closest('#railStd')){updDialogStd();return;}
  });
  /** The body of box ② — speaks only of THE REPOS. Not one word about the zemory build: that is box ①. */
  function buildRepoBlock(st){
    // One "Update repo" button per repo: the user's click IS the permission to write into that repo (02_RULES
    // §Scope forbids writing across WITHOUT PERMISSION). It does exactly what `zemory sync` + `hook guard` do, no more.
    // Off-standard repos: a CHECKBOX per repo (ticked by default) + one "Update selected (n)" button; the switch "Check the other repos
    // on the standard" at the bottom of the box (user 2026-08-29) — off, the chip reports only the zemory build.
    // TWO SEPARATE SECTIONS, each with a title + a status line (user 2026-09-10: the top block had no title, the bottom one had,
    // and a repo row was a bare number ⇒ "the report is unclear"). Section ① the harness standard · section ② newly dead paths; a rule between.
    var known=((Z.status&&Z.status.knownProjects)||[]).length;
    var hdr=function(key,n,first){return '<div class="sys-grp" style="margin-top:'+(first?'0':'14px')+(first?'':';padding-top:10px;border-top:1px solid var(--border)')+'">'+stdEsc(t(key).replace('{n}',n))+'</div>';};
    var line=function(txt,cls){return '<div class="'+(cls||'muted')+'" style="margin-top:2px;font-size:12px">'+stdEsc(txt)+'</div>';};
    // ① THE HARNESS STANDARD
    var repos=hdr('upd.stdHdr',known,true);
    repos+=!UPD_CHECK
      ?line(t('upd.stdOff'))
      :st.length
      ?line(t('upd.repoHdr').replace('{n}',st.length))+'<div style="font-size:12.5px">'+st.map(function(x){var lk=!!x.locked,why=lk?' title="'+stdEsc(t('upd.lockedWhy'))+'"':'';return '<label class="upd-row" data-root="'+stdEsc(x.root)+'"'+why+' style="display:flex;align-items:center;gap:8px;padding:3px 0;cursor:'+(lk?'default':'pointer')+'"><input type="checkbox" class="upd-pick" data-root="'+stdEsc(x.root)+'"'+(lk?' disabled':' checked')+'> ⚠ <b>'+stdEsc(x.name)+'</b> <span class="muted upd-st" style="font-size:11px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">'+stdEsc(lk&&x.manual?t('upd.stdSkipped').replace('{k}',x.manual):x.root)+'</span></label>';}).join('')+'</div>'
        +'<div style="display:flex;gap:8px;align-items:center;margin-top:8px"><button class="btn sm primary" id="updApplySel"'+(st.some(function(x){return !x.locked;})?'':' disabled')+'>'+stdEsc(t('upd.applySel').replace('{n}',st.filter(function(x){return !x.locked;}).length))+'</button></div>'
      :line('✓ '+t('upd.repoNone'));
    // ② NEWLY DEAD PATHS (read from the sweep's state — no scan). Only lists + points to where to see the exact lines; fixing the source is the job
    // of the agent/user of that repo (plan/21 §8). The row says it all: repo name · N newly dead paths · samples · since when.
    //
    /** A message to paste straight to that repo's agent. It gives the REAL MEASURE + the self-check command, and names the two
     *  constraints most easily broken by a bulk fix: keep the EOL, and a path inside a DICTIONARY file
     *  is not a pointer (`plan/21 §2.2` — the biggest source of false reports of this check). */
    function deadPrompt(list,unproven){
      unproven=unproven||[];
      var parts=[];
      if(list.length){
      var head=t('fix.promptBody').replace('{n}',list.length);
      var lines=list.map(function(x){
        var smp=(x.sample||[]).slice(0,3).join(' · ');
        return '- ' + (x.root||'') + '  (' + (x.newlyDead||0) + ')' + (smp?('  ⟵ '+smp):'');
      }).join('\n');
      parts.push(head+'\n'+lines+'\n\n'+t('fix.promptSteps'));
      }
      // CANNOT CONCLUDE (user 2026-09-17): zemory sees only a string it cannot resolve; whether it is a broken pointer, a placeholder
      // or something deleted must be ASKED OF THAT REPO — the prompt names the three classification branches, no guessing the target.
      if(unproven.length){
        var uh=t('fix.promptUnproven').replace('{n}',unproven.length);
        var ul=unproven.map(function(x){var smp=(x.sample||[]).slice(0,3).join(' · ');return '- '+(x.root||'')+'  ('+(x.unproven||0)+')'+(smp?('  ⟵ '+smp):'');}).join('\n');
        parts.push(uh+'\n'+ul+'\n\n'+t('fix.promptUnprovenSteps'));
      }
      return parts.join('\n\n');
    }
    var dd=Z.updDead||[], uu=Z.updUnproven||[];
    repos+=hdr('upd.deadHdr',dd.length,false);
    repos+=dd.length
      ?line(t('upd.deadStatus').replace('{n}',dd.length),'')+'<div style="font-size:12.5px">'+dd.map(function(x){var smp=(x.sample||[]).join(' · ');return '<div class="upd-row" data-root="'+stdEsc(x.root)+'" style="padding:3px 0"><div style="display:flex;align-items:center;gap:8px">⚠ <b>'+stdEsc(x.name)+'</b> <span style="font-size:12px">'+stdEsc(t('upd.deadRow').replace('{n}',x.newlyDead))+(x.since?' · '+stdEsc(t('upd.deadSince').replace('{d}',String(x.since).slice(0,10))):'')+'</span></div><div class="muted" style="font-size:11px;padding-left:22px;word-break:break-all">'+stdEsc(smp)+'</div><div class="fixbox muted" data-fixroot="'+encodeURIComponent(x.root)+'" style="font-size:11px;padding-left:22px;margin-top:3px">'+stdEsc(t('fix.loading'))+'</div></div>';}).join('')+'</div>'
        +'<div class="muted" style="font-size:11px;margin-top:4px">'+stdEsc(t('upd.deadHint'))+'</div>'
      :line('✓ '+t('upd.deadNoneVerified'));
    // ② CANNOT CONCLUDE (plan/21 §2.3b) is a SECTION level with ① ⇒ goes through `hdr` itself to get
    // the rule + the breathing space like every other section (§F9). A home-made bare title sticks to the section above,
    // and the reader merges them into one block (2026-09-17: there must be a separator line before this line).
    if(uu.length)repos+=hdr('upd.unprovenHdr',uu.length,false)
      +'<div style="font-size:12.5px;margin-top:2px">'+uu.map(function(x){var smp=(x.sample||[]).join(' · ');
        return '<div style="padding:3px 0"><div style="display:flex;align-items:center;gap:8px">⚪ <b>'+stdEsc(x.name)+'</b> <span style="font-size:12px">'+stdEsc(t('upd.unprovenRow').replace('{n}',x.unproven))+'</span></div>'
          +'<div class="muted" style="font-size:11px;padding-left:22px;word-break:break-all">'+stdEsc(smp)+'</div></div>';}).join('')+'</div>'
      +'<div class="muted" style="font-size:11px;margin-top:4px">'+stdEsc(t('upd.unprovenHint'))+'</div>';
    // HAND TO THE AGENT — built from THE numbers just measured (which repos · how many paths · which samples), not a generic template.
    // ONE prompt for both sections, and NO separate rule: it is the tail of the section right above, not a third section
    // (2026-09-17: the prompt and this line belong to one block).
    if(dd.length||uu.length)repos+='<div style="margin-top:10px">'
      +'<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">'
      +'<b style="font-size:12px">'+stdEsc(t('fix.promptH'))+'</b>'
      +'<button class="btn sm" data-act="dead-prompt-copy">'+stdEsc(t('p2p.copy'))+'</button>'
      +(dd.length?'<button class="btn sm" data-act="dead-graph">'+stdEsc(t('fix.openGraph'))+'</button>':'')
      +'</div>'
      +'<pre id="deadPrompt" style="margin:0;background:var(--surface-3);border:1px solid var(--border);border-radius:8px;padding:8px 10px;font-size:11px;line-height:1.6;white-space:pre-wrap;color:var(--text)">'+stdEsc(deadPrompt(dd,uu))+'</pre>'
      +''
      +'</div>';
    repos+='<label style="display:flex;align-items:center;gap:8px;margin-top:14px;padding-top:10px;border-top:1px solid var(--border);font-size:12px;cursor:pointer"><input type="checkbox" id="updCheckRepos"'+(UPD_CHECK?' checked':'')+'> '+stdEsc(t('upd.checkRepos'))+'</label>';
    return repos;
  }
