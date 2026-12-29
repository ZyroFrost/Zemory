// SPLIT FROM app.js 2026-08-06 — global scope (no IIFE), load order declared in app.html.
// A MECHANICAL cut that keeps behaviour; moving functions between files is a later round. See 06_CHANGES.
  // ── GLOBAL MEMORY dashboard: health donut · top sources · vector index · stats.
  //    Everything from Z.mem (/memory-status) — 0 new endpoint, 0 fabricated numbers.
  function renderGmem(){
    var m=Z.mem||{},vec=m.vectors||{},tot=m.totals||{},info=m.info||{},tbl=info.tables||[];
    if(!zid('gmStats'))return;
    var cov=vec.coverage==null?null:vec.coverage;
    // The figures table = the ONLY HOME of these numbers. The "Health" donut + the separate "Vector Index" card
    // were DROPPED (2026-07-26): the donut took a whole card to say one % number, and Vector
    // Index was 4 lines — both became tiles here, one shape, 2 cards fewer.
    function T(nm){var r=tbl.find(function(x){return x.name===nm;});return r?r.rows:0;}
    var digN=T('session_digest'),sessN=T('sessions');
    // NO repeat of Messages/Sessions/Vector-coverage/Storage — the Home page owns those 6
    // at-a-glance tiles (2026-07-26: too many cards, redundant). Here only the numbers the Home page
    // does NOT have; "Waiting to embed" stays because it is work to do, unlike the coverage number.
    var tiles=[['⏳',t('st.waitEmbed'),zN(vec.remaining||0),'hint.pending',vec.remaining?t('gm.pendingHint'):t('gm.pendingNone')],
      ['⬢','Vector dims',stdEsc(vec.dims||'—'),'hint.dims',''],
      ['📝','Digest',zN(digN),'hint.digest',sessN?(digN>=sessN?t('gm.digestFull'):t('gm.digestLeft').replace('{n}',zN(sessN-digN))):''],
      ['≈','Tokens (~)','~'+zN(m.tokensEst),'hint.tok',t('st.estimate')],
      ['§','Section',zN(T('section')),'hint.section',''],
      ['⟳','Changelog',zN(T('changelog')),'hint.changelog',''],
      ['📄','Doc',zN(T('doc')),'hint.doc',''],
      ['🗄','Known stores',zN(T('known_stores')),'hint.stores','']];
    zid('gmStats').innerHTML='<div class="tile-strip">'
      +tiles.map(function(s){return '<div class="tile"><div style="font-size:19px;font-weight:700">'+s[2]+'</div><div class="muted" style="font-size:11.5px">'+s[0]+' '+s[1]+'<span class="qh" data-hint="'+stdEsc(t(s[3]))+'">?</span></div>'+(s[4]?'<div class="muted" style="font-size:10.5px;margin-top:2px">'+stdEsc(s[4])+'</div>':'')+'</div>';}).join('')+'</div>';
    fitTiles();
  }

  // ── COLUMN COUNT FROM THE REAL WIDTH, NOT FROM A HARD BREAKPOINT ─────────────────
  //
  // User decision (raised for the THIRD time, 2026-09-18): at full size it is one row of eight cards; when the screen shrinks, it wraps only when a
  // card gets so small that its own content is covered, and then by halving.
  //
  // Why pure CSS CANNOT do it — both ways fail, both were tried:
  //  · `flex-wrap` packs GREEDILY (as many as fit) ⇒ 8 tiles become 7+1, one tile stranded;
  //  · a hard breakpoint (`max-width:1500px` ⇒ 4 columns) GUESSES the frame width from the WINDOW width. This frame
  //    sits in a panel with a splitter, so the two are not equal: a 1600px window with a frame
  //    of only ~1230px cut down to 4 columns while 8 tiles still fit.
  // ⇒ Measure the REAL width of the frame, then pick the LARGEST DIVISOR of the tile count at which each tile is still wide enough. A divisor, so
  //   every row is always full: 8 → 4 → 2 → 1, never a stranded tile.
  var TILE_MIN=150;   // the minimum width at which a tile's content is not covered (number + label + sub line)
  function fitTiles(){
    var strip=document.querySelector('#gmStats .tile-strip');if(!strip)return;
    var n=strip.children.length;if(!n)return;
    var gap=parseFloat(getComputedStyle(strip).columnGap)||10;
    var w=strip.clientWidth;if(!w)return;
    var cols=1;
    for(var d=n;d>=1;d--){
      if(n%d)continue;                                  // only divisors ⇒ no row is left uneven
      if((w-(d-1)*gap)/d>=TILE_MIN){cols=d;break;}
    }
    strip.style.gridTemplateColumns='repeat('+cols+',minmax(0,1fr))';
  }
  // By the FRAME WIDTH, not `window.resize`: when the user drags the panel splitter the window
  // does not change but the frame does — listening to the wrong event misses exactly the most common action.
  if(window.ResizeObserver){
    var tileRO=new ResizeObserver(function(){fitTiles();});
    var tileHost=zid('gmStats');if(tileHost)tileRO.observe(tileHost);
  }else{window.addEventListener('resize',fitTiles);}
  // ── INSIGHTS: deterministic only — daily activity · agent mix · growth · health.
  //    /insights (time-series COUNT/SUM from DB) + Z.mem (vector coverage). 0 AI, 0 forecast.
  var insData=null;
  function renderInsights(){
    var w=zid('insDaily');if(!w)return;
    zGet('/insights?days=30').then(function(d){insData=d||{};insDraw();}).catch(function(){w.innerHTML='<div class="muted" style="font-size:12px">'+t('ph.err')+'</div>';});
  }
  // Time axis: take ~4 marks spread evenly over the label array. Rendered in HTML (see CSS .xaxis —
  // text inside the SVG is squashed by preserveAspectRatio="none").
  function xAxis(labels,fmt){
    if(!labels.length)return '';
    var n=Math.min(4,labels.length),out=[];
    for(var i=0;i<n;i++){
      var idx=n===1?0:Math.round(i*(labels.length-1)/(n-1));
      out.push('<span>'+stdEsc(fmt?fmt(labels[idx]):labels[idx])+'</span>');
    }
    return '<div class="xaxis">'+out.join('')+'</div>';
  }
  function dayShort(s){var p=String(s||'').split('-');return p.length>=3?(p[2]+'/'+p[1]):String(s||'');}
  // Horizontal bar shared by the 2 category charts (Top Sources · Memory by project)
  function barRows(rows){
    if(!rows.length)return '<div class="muted" style="font-size:12px">'+t('ins.noData')+'</div>';
    var mx=rows.reduce(function(a,x){return Math.max(a,x.v||0);},1);
    return rows.map(function(r){var pc=Math.max(3,Math.round((r.v||0)/mx*100));
      return '<div style="margin-bottom:9px"><div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;margin-bottom:3px"><span class="nm" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="'+stdEsc(r.full||r.k)+'">'+stdEsc(r.k)+'</span><span class="muted" style="flex:0 0 auto">'+r.sub+'</span></div><div style="height:5px;background:var(--surface-3);border-radius:3px;overflow:hidden"><div style="height:100%;width:'+pc+'%;background:var(--primary);border-radius:3px"></div></div></div>';
    }).join('');
  }
  function insDraw(){
    var d=insData||{},daily=d.daily||[],agents=d.agents||[],monthly=d.monthly||[],projects=d.projects||[];
    // ① Activity by day — bar + DAY AXIS
    var mx=daily.reduce(function(a,x){return Math.max(a,x.messages||0);},1),bw=daily.length?100/daily.length:100;
    zid('insDaily').innerHTML=daily.length?('<svg viewBox="0 0 100 40" preserveAspectRatio="none">'+daily.map(function(x,i){var h=Math.max(0.5,(x.messages||0)/mx*38);return '<rect x="'+(i*bw+bw*0.12).toFixed(2)+'" y="'+(40-h).toFixed(2)+'" width="'+(bw*0.76).toFixed(2)+'" height="'+h.toFixed(2)+'" fill="var(--primary)"><title>'+x.day+': '+x.messages+'</title></rect>';}).join('')+'</svg>'
      +xAxis(daily.map(function(x){return x.day;}),dayShort)
      +'<div class="chart-note">'+daily.length+' '+t('ins.days')+' · '+t('ins.peak')+' '+zN(mx)+' msg</div>'):'<div class="muted" style="font-size:12px">'+t('ins.noData')+'</div>';
    // ② Growth (cumulative) — line + MONTH AXIS
    var cum=0,pts=monthly.map(function(x){cum+=(x.messages||0);return cum;}),gmx=cum||1;
    if(pts.length>1){var step=100/(pts.length-1),line=pts.map(function(c,i){return (i*step).toFixed(2)+','+(40-(c/gmx*40)).toFixed(2);}).join(' ');
      zid('insGrowth').innerHTML='<svg viewBox="0 0 100 40" preserveAspectRatio="none"><polyline points="0,40 '+line+' 100,40" fill="var(--wash)" stroke="none"></polyline><polyline points="'+line+'" fill="none" stroke="var(--primary)" stroke-width="1"></polyline></svg>'
        +xAxis(monthly.map(function(x){return x.month;}))
        +'<div class="chart-note">'+pts.length+' '+t('ins.months')+' · '+t('ins.total')+' '+zN(cum)+' msg</div>';
    } else zid('insGrowth').innerHTML='<div class="muted" style="font-size:12px">'+t('ins.noData')+'</div>';
    // ③ Top Sources (which agent) · ④ Memory by project — categories, no time axis
    zid('insAgents').innerHTML=barRows(agents.map(function(a){
      return {k:a.source||'—',v:a.messages,sub:zN(a.messages)+' · '+zN(a.sessions)+' '+t('ins.sess')};}));
    var pj=zid('insProjects');
    if(pj)pj.innerHTML=barRows(projects.map(function(x){
      return {k:zProjName(x.project)||x.project,full:x.project,v:x.messages,sub:zN(x.messages)+' · '+zN(x.sessions)+' '+t('ins.sess')};}));
    // (The 4 "Health" tiles here were removed — Vector coverage/Digest/Sessions/Messages are in
    //  the Overview sub-tab right next door. Trends draws only things OVER TIME.)
  }

  // ── MOVED FROM graph.js 2026-08-07: Global Memory figures, not graph
  function renderMem(m){
    m=m||{};
    // Against the overwrite RACE (2026-08-21, user reported "the switch keeps toggling itself"): a /memory-status
    // FIRED BEFORE the toggle click can ARRIVE AFTER it (a cold run measured >30s on a busy machine) and paint the OLD
    // state over the button just switched on — it looks exactly as if it turned itself off, and the next poll turns it on again. For 90s after
    // the click the LOCAL value wins; after that window the server is the truth (if the POST really failed, after
    // 90s the button returns to the server's real state — the error is never hidden forever).
    try{var fa=Z.flagsAt||{};['hybrid','rerank','scope','pathsWatch','lang'].concat('chatLive','agentOpens').forEach(function(k){
      if(fa[k]&&Date.now()-fa[k]<90000&&Z.mem&&m[k]!==Z.mem[k])m[k]=Z.mem[k];
    });}catch(_){}
    Z.mem=m;
    var tot=m.totals||{},vec=m.vectors||{},cap=m.coverage||{};
    // The Home page = the ONLY 6 "at a glance" tiles. The detailed figures table (Sections/Digest/Changelog/
    // Doc/Known stores/Tokens) lives in Global Memory › Overview — the Load & Sync screen used to
    // have 10 more stat cards repeating the same, removed.
    zset('stMsg',zN(tot.messages));zset('stSess',zN(tot.sessions));
    zset('stVec',vec.coverage==null?'—':vec.coverage+'%');zset('stVecSub',zN(vec.count)+' vec'+(vec.remaining?' · '+zN(vec.remaining)+t('st.pending'):''));
    zset('stStore',zBytes(m.sizeKB));
    var ls=relTime(m.lastSync);zset('stSync',ls.big);zset('stSyncSub',ls.sub);
    if(zid('mScope'))zid('mScope').innerHTML=renderScope(m.scopeTree||[]);
    var rh=zid('rHybrid'),rr=zid('rRerank');if(rh)rh.classList.toggle('on',!!m.hybrid);if(rr)rr.classList.toggle('on',!!m.rerank);
    var d=m.drive||{};zset('driveBundles',d.linked?(d.error?'—':(zN(d.bundles)+' bundle')):t('drv.notLinkedShort'));
    if(zid('driveInput')&&document.activeElement!==zid('driveInput'))zid('driveInput').value=d.path||'';
    // The switch shows whether THE CHANNEL IS ON, not 'whether the path works'. Two different things:
    // the path is still there while the user turns the channel off, which is normal, and then the switch must be off.
    var dtg=zid('driveToggle'); if(dtg)dtg.classList.toggle('on',!!d.on);
    zset('driveState',driveMsg(d));setLvl(d.level||'lean');var la=zid('lvAtt');if(la)la.classList.toggle('on',!!d.atts);
    renderDriveDonut(d);
    applyI18n(m.lang||'vi'); // the VI/EN button is painted in applyI18n; `lang` is shielded by the 90 s flagsAt net from an old payload (above)
    var fa=zid('fAgent');if(fa){var fac=fa.value;fa.innerHTML='<option value="" data-i18n="f.agentAny">'+t('f.agentAny')+'</option>'+((m.agents||[]).map(function(a){return '<option value="'+stdEsc(a.source)+'">'+stdEsc(a.source)+'</option>';}).join(''));fa.value=fac;}
    fillSessFilters(m); // 2 selects of the Sessions tab, the same data source — no new endpoint
    renderHomeProjects(cap);renderProjGrid(cap);renderDiscovered(cap);renderGmem();
    zset('stProjects',zN((Z.status&&Z.status.knownProjects||[]).length));
  }
  // #5: discovered (not yet linked) projects grouped by machine + Add per project.

  // ── MOVED FROM graph.js 2026-08-07: Drive sync (IA: sync goes with Global Memory)
  // `error` BEFORE `exists`: the Drive probe runs in a child capped at 8 s — a busy Drive (re-uploading a large
  // chunk) makes the probe miss and return exists:false + error "not responding". Reading `exists` first turned "no
  // answer" into "✗ folder does not exist · 0 bundle" on a real folder (headless shot 2026-09-07,
  // a direct probe measured 313 ms exists:true right after) — a lying empty shell, exactly what 02_RULES forbids.
  function driveMsg(d){if(!d||!d.linked)return t('drv.notLinked');if(d.error==='probing…')return '… '+t('drv.probing');if(d.error)return '⚠ '+t('drv.probeErr');if(!d.exists)return '✗ '+t('drv.noFolder');if(!d.writable)return '✗ '+t('drv.readOnly');return '✓ '+t('drv.linked').replace('{n}',zN(d.bundles));}
  // Refresh AT ONCE the two things a scan just changed: how much Drive is still missing, and
  // the Sources tree. A separate, cheap path — not through the heavy /memory-status pack.
  function syncPulse(){
    return zGet('/sync-pulse').then(function(d){
      if(!d)return;
      if(d.drive)renderDriveDonut(d.drive);
      var sc=zid('mScope');if(sc&&d.scopeTree)sc.innerHTML=renderScope(d.scopeTree);
    }).catch(function(){});
  }
  // ── SYNC HEALTH LIGHT (2026-08-30: if it breaks at drive it must still report a sync problem, the user only looks at the dashboard) — the backend
  // folds every layer into {level, code, mins, detail};
  //    the FE only translates the code through i18n. Level ok + code 'ok' ⇒ the line is hidden (takes no room when healthy).
  function renderDrvHealth(h){
    var el=zid('drvHealth');if(!el)return;
    if(!h||h.code==='ok'){el.hidden=true;el.className='drv-health';return;}
    var msg=t('drv.h.'+h.code)||h.code;
    msg=msg.replace('{m}',h.mins!=null?zN(h.mins):'?').replace('{d}',h.detail||'').replace('{p}',h.code==='running'&&h.detail?(' · '+h.detail):'');
    el.textContent=msg;el.hidden=false;
    el.className='drv-health'+(h.level==='error'?' err':h.level==='warn'?' warn':'');
  }
  // A MUTE daemon is a state to show too — the dashboard must not become a still picture
  // (measured 2026-08-30: a frozen G: drive froze the daemon for 2 hours, the UI showed old numbers as if all was fine).
  // Reported only after 2 /memory-status failures IN A ROW (a single cold run >30s is normal).
  var memFails=0;
  function gmPollFailed(){if(++memFails>=2)renderDrvHealth({level:'error',code:'noData'});}
  function gmPollOk(){memFails=0;}
  var DONUT_C=2*Math.PI*16;
  function renderDriveDonut(d){
    var arc=zid('driveArc'),lbl=zid('driveDonutPct');if(!arc||!lbl)return;
    // CHANNEL OFF ⇒ FROZEN, not hidden (2026-09-17: an off channel freezes and greys out every panel in here). What is there stays visible, but grey
    // and not clickable — the user
    // knows the feature exists and is off, instead of seeing an unexplained gap.
    //
    // ⚠ Leave EXACTLY two things: the switch (outside the card body) and the "Shared folder" box — that is the ONLY
    // way to reconnect. Greying both out would leave it stuck once off, with no place to turn it back on.
    var on=!!(d&&d.on), body=arc.closest('.card-b'), btn=document.querySelector('[data-act="drivesync"]');
    if(btn){btn.classList.toggle('frozen',!on);btn.disabled=!on;}
    if(body)body.classList.toggle('frozen',!on);
    document.querySelectorAll('[data-needs-drive]').forEach(function(el){el.classList.toggle('frozen',!on);});
    if(!on)return;
    // the first count after a start is still running: say so, never draw its placeholder zeros as "0% · up to date"
    if(d&&d.counting){lbl.textContent='…';var ct=zid('driveSyncedTxt');if(ct)ct.textContent=t('st.loading');zset('drvCount','…');return;}
    var pct=Math.max(0,Math.min(100,(d&&d.syncPercent!=null)?d.syncPercent:0));
    if(pct>=100)arc.removeAttribute('stroke-dasharray'); // solid ring — no dash seam, no track sliver
    else arc.setAttribute('stroke-dasharray',(pct/100*DONUT_C).toFixed(1)+' '+DONUT_C.toFixed(1));
    arc.style.stroke=pct>=100?'var(--success)':(pct<50?'var(--warn)':'var(--primary)');
    lbl.textContent=pct+'%';
    var txt=zid('driveSyncedTxt'),sub=zid('driveSyncedSub'),pend=(d&&d.pendingMessages)||0;
    if(txt)txt.textContent=pend?(t('drv.pendN').replace('{n}',zN(pend))):t('drv.upToDate');
    if(sub)sub.textContent=pend?t('drv.pendSub'):t('drv.upToDateSub');
    renderDrvHealth(d&&d.health);
    // Proof mark: "complete" is trustworthy only when the push is NOT older than the newest message. If older,
    // there are new messages not yet in the DB ⇒ say so plainly, do not let the card report a false safety.
    var nw=d&&d.newestAt,lp=d&&d.lastPushAt;
    // relTime returns an OBJECT {big,sub}, not a string — using it directly prints "[object Object]".
    zset('drvNewest',nw?relTime(nw).big:'—');
    zset('drvLastPush',lp?relTime(lp).big:t('drv.never'));
    zset('drvCount',zN((d&&d.syncedMessages)||0)+' / '+zN((d&&d.totalMessages)||0));
    var stale=!pend&&nw&&lp&&(new Date(nw)>new Date(lp));
    if(stale&&sub)sub.textContent=t('drv.staleSub');
    var fx=document.querySelector('.drv-facts');
    if(fx)fx.classList.toggle('stale',!!stale||pend>0);
  }
  function setLvl(l){var a=zid('lvLean'),b=zid('lvFull');if(a)a.classList.toggle('on',l!=='full');if(b)b.classList.toggle('on',l==='full');}

  // ── THE MACHINE-TO-MACHINE CHANNEL (plan/24 §5) ────────────────────────────────────────
  // The Drive tab above stays AS IT IS — this block only ADDS a pane.
  // 🔴 Two separate notions, and the surface must say so:
  //    the switch = whether to RECEIVE (can be on together with Drive)
  //    the picker = where to SEND, EXACTLY ONE (two writers together broke the store TWICE — constitution article 11).
  /** The status line RIGHT UNDER the button row. `kind`: run (running, with a spinning dot) · hit · err · none. */
  function p2pMsg(s,kind){
    var el=zid('p2pMsg'); if(!el)return;
    el.textContent=s||'';
    el.className='scanmsg'+(kind?' '+kind:'');
  }
  /**
   * Which machine has a *Retry* still running. The button sits INSIDE the card, and the card is rebuilt every 15 s and at every
   * watch step — so the spinning state cannot live on the DOM element (it is replaced right after the click: user
   * 25/09 whether the retry ran), it must live here and the card reads it again when drawn.
   */
  var p2pBusyIds={};
  /** Lock a button + spinning dot while its job runs. Repeated clicks are ignored (`data-busy`). */
  function btnBusy(b,on){
    if(!b)return;
    if(on){b.dataset.busy='1';b.disabled=true;b.classList.add('busy');}
    else{delete b.dataset.busy;b.disabled=false;b.classList.remove('busy');}
  }
  /**
   * Watch a *Sync now* / *Retry* until it is TRULY done — not until the HTTP answer.
   *
   * The endpoint answers at once (kicks a round on the existing link, or wakes the reconnect loop). "Done"
   * means: a sync round closed its books AFTER the click (`lastRound.at >= at`), or the link is `up`. Ask
   * every 2 seconds, AT MOST 20 times and ONLY while someone just clicked — not a background beat. Past the deadline,
   * say honestly it is not done yet, still running in the background; never fake a ✓.
   */
  function kickDone(btn){
    for(var k in p2pBusyIds)delete p2pBusyIds[k];
    btnBusy(btn,false);
    var rb=document.querySelectorAll('[data-act="p2p-retry"].busy');
    for(var i=0;i<rb.length;i++)btnBusy(rb[i],false);
  }
  function watchKick(r,btn){
    var ids=Object.keys(r.actions||{}); var at=r.at||Date.now(); var tries=0;
    var anyKick=ids.some(function(id){return r.actions[id]==='kicked';});
    p2pMsg(anyKick?t('p2p.kickRun'):t('p2p.redialRun'),'run');
    (function step(){
      zGet('/channel-status').then(function(c){
        renderChannel(c);
        var L=(c&&c.links)||{}; var done=[]; var pend=0;
        ids.forEach(function(id){
          var k=L[id]||{};
          if(r.actions[id]==='kicked'){ if(k.lastRound&&k.lastRound.at>=at)done.push(k.lastRound); else pend++; }
          else if(k.state==='up')done.push(null); else pend++;
        });
        if(!pend){
          kickDone(btn);
          var lr=done.filter(Boolean)[0];
          p2pMsg('✓ '+(lr?syncResultText(Object.assign({peerDeviceId:ids[0]},lr)):t('p2p.redialDone')),'hit');
          loadQueue();
          return;
        }
        if(++tries>=20){kickDone(btn);p2pMsg(anyKick?t('p2p.kickSlow'):t('p2p.redialSlow'),'none');return;}
        setTimeout(step,2000);
      }).catch(function(){kickDone(btn);p2pMsg(t('p2p.logErr'),'err');});
    })();
  }
  /** One door for two buttons (*Sync now* · *Retry*): they differ exactly in `host`. */
  function p2pKick(btn,host){
    if(btn&&btn.dataset.busy)return;
    if(host)p2pBusyIds[host]=1;
    btnBusy(btn,true);
    p2pMsg(t('p2p.syncing'),'run');
    zPost('/channel-sync'+(host?'?host='+encodeURIComponent(host):'')).then(function(r){
      if(r&&r.ok&&r.actions){watchKick(r,btn);return;}
      kickDone(btn);
      if(!r||r.ok===false){p2pMsg('✗ '+p2pWhy((r&&r.error)||''),'err');loadChannel();return;}
      if(r.waiting){p2pMsg(t('p2p.waiting').replace('{a}',r.addr||''),'none');loadChannel();return;}
      p2pMsg('✓ '+syncResultText(r),'hit');
      loadChannel();
    }).catch(function(){kickDone(btn);p2pMsg(t('p2p.logErr'),'err');});
  }
  // `ETIMEDOUT` does not say where to look. The three groups below are three DIFFERENT DIAGNOSES; folding them into
  // one word "error" makes the user guess. An unknown code is returned VERBATIM — never swallow what we do not know yet.
  function p2pWhy(e){
    var s=String(e||'');
    if(/ETIMEDOUT|EHOSTUNREACH|ENETUNREACH/.test(s))return t('p2p.errRoute');
    if(/ECONNREFUSED/.test(s))return t('p2p.errRefused');
    return s;
  }
  // The MACHINE NUMBER in groups of three for easier reading/typing. Not a 9-digit number ⇒ returned as is, no invented shape.
  // One label↔value row in the `.drv-facts` frame — THE SAME frame as the three number rows just above
  // (app-design §F0b: one function, one frame, no second way of presenting). Built with the
  // DOM, not a joined HTML string: the value is data the machine returned, joining strings opens the way to escape bugs.
  /**
   * One information ITEM = one block with a top rule, a FOUR-column fixed grid:
   * ① row name · ② note · ③ value · ④ Copy button. The note sits in its own column RIGHT AFTER the row name,
   * not stuck to the end of the value (25/09: the note must be in column 2 after the row name). The row name and
   * the Copy column have a fixed width ⇒ every note in one straight column, every Copy button in one straight column.
   * An item may have several lines (two addresses) — the row name is written ONCE, spanning the whole block.
   * `wide`: a long value (a machine code) goes to the line below the row name, spread across, Copy stays in column ④.
   * rows: [{v, hint, copy}] — copy=false when the value is a status sentence, not a thing to copy.
   */
  function p2pFact(label,rows,wide){
    var box=document.createElement('div');box.className='p2p-fact'+(wide?' wide':'');
    var s=document.createElement('span');s.className='p2p-fact-lbl';s.textContent=label;
    if(!wide&&rows.length>1)s.style.gridRow='1 / span '+rows.length;
    box.appendChild(s);
    rows.forEach(function(r){
      var h=document.createElement('span');h.className='p2p-fact-hint';h.textContent=r.hint||'';
      var b=document.createElement('b');b.textContent=r.v;
      var cell=document.createElement('span');cell.className='p2p-fact-act';
      if(r.act){var ab=document.createElement('button');ab.className='btn xs';ab.textContent=r.act.label;ab.setAttribute('data-act',r.act.act);cell.appendChild(ab);}
      else if(r.copy!==false&&r.v)cell.appendChild(p2pCopyBtn(r.v));
      box.appendChild(h);box.appendChild(b);box.appendChild(cell);
    });
    return box;
  }
  /** The Add machine box opened again: the Connect button back to its first state (drop a pending "Replace key" round). */
  function p2pAddKeyReset(){
    var b=document.querySelector('#addPeerDlg [data-act="p2p-sync-addr"]');
    if(b&&!b.dataset.busy){b.removeAttribute('data-force');b.textContent=t('p2p.pair');}
  }
  function p2pCopyBtn(value){
    var c=document.createElement('button');
    c.className='btn xs';c.textContent=t('p2p.copy');
    c.setAttribute('data-copy',value);c.setAttribute('title',t('p2p.copyHint'));
    return c;
  }
  function renderChannel(c){
    if(!c)return;
    // Name the port LISTENING, not the port declared: on but unable to listen (port busy, not paired
    // with anyone) is a real case, and the surface must tell the two apart.
    zset('p2pPort', c.listening ? String(c.listening) : (c.enabled ? t('p2p.notListening') : String(c.port||'—')));
    // The ADDRESS is a property of the MACHINE, not the product of a click ⇒ it lives here, beside the listening port,
    // always shown. With a "fixed" label for a statically declared address: measured 2026-09-20 the Wi-Fi address
    // changed .90 → .81 within one afternoon, so whoever hands out an address needs to know which one can be reused.
    var ab=zid('p2pAddrs');
    if(ab){
      while(ab.firstChild)ab.removeChild(ab.firstChild);
      var prt=c.listening||c.port;
      var ar=(c.addrs||[]).map(function(a){return {v:a.addr+':'+prt,hint:a.iface+(a.fixed?' · '+t('p2p.fixed'):'')};});
      if(ar.length)ab.appendChild(p2pFact(t('p2p.addrH'),ar));
      // THE PUNCH WAIT — shown ONLY when there is one (§F0: the default of every element is NOT TO BE THERE).
      // It is a background state living for minutes, so a line flashing by in a dialog is
      // not enough: closing the box and opening it again must still show who is awaited, and for how long.
      var w=c.punchWait;
      if(w){
        var sub=w.outcome?t('p2p.waitClosed').replace('{r}',w.outcome.error||''):t('p2p.waitRounds').replace('{n}',zN(w.rounds||0));
        // An empty `addr` = holding the hole open, aimed at no machine. The text comes from i18n, not from the payload.
        if(!(w.outcome&&w.outcome.won))ab.appendChild(p2pFact(t('p2p.waitH'),[{v:w.addr||t('p2p.waitHold'),hint:sub,copy:!!w.addr}]));
      }
    }
    // ONE string to hand to the other machine — fingerprint + relay + address together. The user copies EXACTLY this,
    // never choosing between two addresses (app-design §F0).
    var cb=zid('p2pCodeRow');
    if(cb){
      while(cb.firstChild)cb.removeChild(cb.firstChild);
      // THE CODE SAYS HOW FAR IT WORKS — FOUR states, each leading to a different action:
      // has an address ⇒ usable · measuring ⇒ WAIT before copying · DNS broken ⇒ fix the machine · nobody
      // answers ⇒ the network blocks. A code without an address looks exactly like a full one, just 9 characters shorter, so folding any
      // two states makes the user guess — they hand the code over, the other machine says "cannot see that
      // machine", and nobody traces it to the missing ADDRESS (the user asked exactly this 22/09).
      // `externalAddrWhy` empty and no address yet = **not measured once yet**: the daemon refreshes
      // the address fire-and-forget, so the FIRST ask after the app starts always returns a BARE code.
      var why=c.externalAddr?'p2p.codeWan'
        :c.externalAddrWhy==='dns'?'p2p.codeLanDns'
        :c.externalAddrWhy==='no-answer'?'p2p.codeLanNet'
        :'p2p.codeMeasuring';
      if(c.machineCode)cb.appendChild(p2pFact(t('p2p.codeH'),[{v:c.machineCode,hint:t(why)}],true));
    }
    // THE SHARE KEY — shared by Drive and machine-to-machine. Shows only the FINGERPRINT (plan/16 §4); no Copy.
    var kr=zid('p2pKeyRow');
    if(kr){
      while(kr.firstChild)kr.removeChild(kr.firstChild);
      var sk=c.shareKey||{};
      Z.p2pKey=sk; // the Add machine box reads this same state — one source
      kr.appendChild(p2pFact(t('p2p.keyH'),[{v:sk.found?(sk.fingerprint||''):t('p2p.keyNone'),hint:t('p2p.keyD'),act:{act:'p2p-key-open',label:t(sk.found?'p2p.keyChange':'p2p.keySet')}}]));
    }
    var seen=(c.seen||[]);
    // The 9-digit machine number is the ONLY CODE. The backend hashes it out; the surface only shows it — never two places computing it.
    var tg=zid('p2pToggle');if(tg)tg.classList.toggle('on',!!c.enabled);
    // FREEZE the whole tab when the channel is off (2026-09-17: the machine-to-machine side does the same).
    // The body of ALL THREE cards (this machine · machine cluster · log) — the card header is left out because the switch sits there.
    var p2pOn=!!c.enabled, sub=document.querySelector('.sub[data-sy="p2p"]');
    if(sub)sub.querySelectorAll('.card-b').forEach(function(b){
      if(!b.querySelector('[data-live]')){b.classList.toggle('frozen',!p2pOn);return;}
      b.classList.remove('frozen');
      Array.prototype.forEach.call(b.children,function(ch){ch.classList.toggle('frozen',!p2pOn&&!ch.hasAttribute('data-live'));});
    });
    // The RELAY has no row of its own: it is INFRASTRUCTURE, already inside the machine code. The user does not declare it, does not
    // read it, does not pick it — only copies one code. Declaring a relay is a one-time job of whoever RUNS the relay, in the CLI.
    // THE MACHINE CLUSTER — ONE CARD per machine, this machine first. The old version was a list of bare 52-character strings:
    // it could not say which machine is visible, at which address, last seen when.
    var cl=zid('p2pCluster');
    if(cl){
      var seenBy={};
      seen.forEach(function(sp){ seenBy[sp.deviceId]=sp; });
      var cards=[];
      cards.push({me:true,name:c.hostName||'',id:c.deviceId||'',addr:(c.addrs||[]).map(function(a){return a.addr;}).join(' · '),port:c.listening||c.port,on:!!c.listening,code:c.machineCode||''});
      var pstate=c.peerState||{};
      // The LIVE LINK status. It stands above every other source because it answers exactly the question the user
      // asks — *"connected or not"* — not *"how did the last attempt go"*.
      var plinks=c.links||{};
      (c.peers||[]).forEach(function(id,i){
        var sp=seenBy[id];
        // 🔴 The card reads TWO sources, not one. The previous version read only the LAN discovery layer, so two machines on different
        // networks showed "not discovered" forever — even while carrying files over the relay at that very moment.
        // LAN discovery answers *"visible on the local network or not"*; the latest connection answers *"can it
        // connect"*. Two different questions, and the second is the one the user is asking.
        // Name: LAN if visible, else the backend's name book (old LAN discovery + `hello`) — one source, nothing remembered on the browser side.
        cards.push({me:false,name:sp&&sp.name?sp.name:((c.peerNames||{})[id]||''),code:id,id:id,addr:sp?sp.host:'',port:sp?sp.port:'',at:sp?sp.seenAt:'',st:pstate[id]||null,lk:plinks[id]||null,dir:(c.peerDirection||{})[id]||null,self:c.deviceId||'',lat:(c.peerLatest||{})[id]||''});
      });
      zset('p2pClusterN', t('p2p.clusterN').replace('{n}', String(cards.length)));
      CLUSTER=cards.map(function(m){return {id:m.id,name:m.name||m.id,me:!!m.me};});
      cl.innerHTML='';
      cards.forEach(function(m){
        var d=document.createElement('div');
        // ONE shape for every card (user 25/09): ① name · ② status · ③ IP · ④ button row stuck to the bottom — two cards of equal height.
        d.style.cssText='border:1px solid var(--border);border-radius:10px;padding:10px 12px;background:var(--surface-2);display:flex;flex-direction:column';
        // MACHINE NAME first, status after. Name unknown (an old discovery did not send it) ⇒ '?' — since 2026-09-19
        // the surface has only ONE code, so the 9-digit number is no longer what the user looks at.
        var label=m.name||(m.me?'?':(m.id||'').split('-').slice(0,2).join('-')+'…');
        // THREE states, not two — and this order is the order of how FRESH the evidence is:
        //   visible on the LAN  > connected at some point  > the latest attempt FAILED  > never tried
        // Folding the last three into "not discovered" is exactly the lie the user caught.
        // DRAW from the state the backend computed (`peerCardState`), NOT by joining the two raw sources here —
        // that is how the card and the status line drift apart, and it is where the gate cannot reach.
        var ps=m.st||{kind:'never'};
        var lk=m.lk||null;
        var state, dot;
        // The dot of "this machine" is a STATE (the channel listening or not), not a brand colour.
        // The previous version hard-set `--primary` (yellow) — beside the other machine's green card it read as a warning
        // (25/09: this machine is not always yellow). The same palette as the other machine's card:
        // green = alive, grey = off.
        if(m.me){state=t('p2p.thisMachine');dot=m.on?'var(--success)':'var(--text-faint)';}
        // THE LIVE LINK beats every other source: paired once means connected for good, so the true sentence is the state
        // RIGHT NOW, not the trace of the previous round.
        else if(lk&&lk.state==='up'){state=t('p2p.linkUp').replace('{t}',zAgo(lk.since));dot='var(--success)';}
        else if(lk&&lk.state==='connecting'){state=t('p2p.linkConnecting');dot='var(--warn)';}
        else if(ps.kind==='lan'){state=t('p2p.online');dot='var(--success)';}
        else if(ps.kind==='synced'){state=t('p2p.syncedAgo').replace('{t}',zAgo(ps.at))+(ps.via?' · '+ps.via:'');dot='var(--success)';}
        else if(ps.kind==='failed'){state=t('p2p.lastFail').replace('{t}',zAgo(ps.at));dot='var(--warn)';}
        else {state=t('p2p.never');dot='var(--text-faint)';}
        // Newest message of that machine already in THIS store (plan/24 §12.2 ④) — on the status line, not a new row (§F0).
        if(!m.me&&m.lat)state+=' · '+t('p2p.latestFrom').replace('{t}',zAgo(m.lat));
        // Top line: ONLY the dot + the name, the name gets the full width. The status goes to its own line right below.
        d.innerHTML='<div style="display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700;min-width:0">'
          +'<span style="width:7px;height:7px;border-radius:50%;background:'+dot+';flex:0 0 auto"></span>'
          +'<span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="'+stdEsc(label)+'">'+stdEsc(label)+'</span></div>'
          +'<div class="muted'+(lk&&lk.state==='connecting'?' zspin-lbl':'')+'" style="font-size:10.5px;margin-top:4px">'+stdEsc(state)+'</div>'
          // The line below says the PATH in use, not "visible on the LAN or not": a link alive over the
          // relay printing "no address yet" made the whole card read as waiting (25/09: it is green already yet still says waiting). "No address yet"
          // is right only when there is NO link at all.
          +'<div class="muted" style="font-size:10.5px;margin-top:4px">'+stdEsc(
            m.addr?(m.addr+(m.port?(':'+m.port):''))
            :(lk&&lk.state==='up'?(lk.via==='relay'?t('p2p.viaRelay'):t('p2p.viaDirect').replace(' {a}','').replace('{a}','')):t('p2p.noAddr')))+'</div>';
        var bar=document.createElement('div');
        bar.style.cssText='display:flex;gap:6px;margin-top:auto;padding-top:8px;flex-wrap:wrap';
        if(!m.me){
          // THE SYNC DIRECTION of this pair (plan/24 §9.6). The source is compared by the normalised fingerprint: this machine
          // or the other. Changed through `/set-peer-direction` — where latch ① lives (converge before flipping).
          var nid=function(s){return String(s||'').replace(/-/g,'').toUpperCase();};
          var dv=(m.dir&&m.dir.direction==='one-way')?(nid(m.dir.source)===nid(m.self)?'me':'peer')
            :(m.dir&&m.dir.origin?(nid(m.dir.origin)===nid(m.self)?'two-me':'two-peer'):'two');
          var ds=document.createElement('select');ds.className='rsel xs';
          ds.setAttribute('data-act','p2p-dir');ds.setAttribute('data-id',m.id);ds.setAttribute('data-prev',dv);
          ds.title=t('p2p.dirTitle');ds.setAttribute('aria-label',t('p2p.dirTitle'));
          [['two','p2p.dirTwo'],['two-me','p2p.dirTwoMe'],['two-peer','p2p.dirTwoPeer'],['me','p2p.dirOneMe'],['peer','p2p.dirOnePeer']].forEach(function(o){
            var op=document.createElement('option');op.value=o[0];op.textContent=t(o[1]);if(o[0]===dv)op.selected=true;ds.appendChild(op);
          });
          bar.appendChild(ds);
          // RETRY on that machine's own card: the shared *Sync now* button tries every machine in turn,
          // while here the user asks about ONE particular machine and wants the answer about exactly it.
          var rt=document.createElement('button');rt.className='btn xs';
          rt.textContent=t('p2p.retry');rt.setAttribute('data-act','p2p-retry');rt.setAttribute('data-id',m.id);
          if(p2pBusyIds[m.id])btnBusy(rt,true);
          bar.appendChild(rt);
          var x=document.createElement('button');x.className='btn xs';
          x.textContent=t('p2p.unpair');x.setAttribute('data-act','p2p-unpair');x.setAttribute('data-id',m.id);
          bar.appendChild(x);
        }
        // Machine code: this machine = the code the other machine pastes; the other machine = its fingerprint (pasting it into the connect box is enough).
        if(m.code){
          var cbt=document.createElement('button');cbt.className='btn xs';
          cbt.textContent=t('p2p.codeBtn');cbt.setAttribute('data-act','p2p-code');cbt.setAttribute('data-code',m.code);
          bar.appendChild(cbt);
        }
        d.appendChild(bar);
        cl.appendChild(d);
      });
    }
  }
  // ── THE REVIEW QUEUE of the folder mirror layer (plan/24 §9.6) ────────────────────
  //
  // The user's rule: changes from the other machine are NOT applied by themselves — *"this side must confirm accepting that change
  // and then it goes up by itself"*. This block is the ONLY place on the surface that does that; without it
  // the changes lie still in the store and the user has no way to know something is waiting.
  //
  // Empty ⇒ disappears ENTIRELY, the title included (§F0: the default of every element is NOT TO BE THERE).
  // A file of a carried repo (plan/24 §9.12) is named from the repo's own folder: its whole path below Workspace pushes the file name off the card.
  function mirPath(area,rel){return (area.indexOf('repo/')===0?area.split('/').pop():area)+'/'+rel;}
  function renderQueue(r){
    var box=zid('p2pQueue'), badge=zid('p2pQBadge');
    if(!box)return;
    var rows=(r&&r.rows)||[];
    // TWO groups: waiting FOR A PERSON, and "later". The latter stays in the queue (so the other machine stops
    // sending it again) but is not counted on the label and does not come back to the front — the user said
    // "later", so the front must stay quiet until the other machine has something NEW.
    var active=rows.filter(function(x){return !x.dismissedAt;});
    var later=rows.filter(function(x){return !!x.dismissedAt;});
    if(badge)badge.textContent=active.length?String(active.length):'';
    box.innerHTML='';
    if(!rows.length)return;
    function card(q){
      var blocked=q.verdict==='block';
      var d=document.createElement('div');
      d.style.cssText='border:1px solid var(--border);border-radius:8px;padding:8px 10px;margin-bottom:6px;background:var(--surface-2)';
      var why=blocked?t('mir.block'):(q.verdict==='merge'?t('mir.merge'):t('mir.take'));
      // Say which MACHINE the file came FROM — with two machines or more, "the other machine's copy" does not tell which one.
      if(q.peerName)why=t('mir.from').replace('{m}',q.peerName)+' · '+why;
      d.innerHTML='<div style="display:flex;align-items:center;gap:8px;flex-wrap:nowrap">'
        +'<span style="font-size:11.5px;font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'
        +stdEsc(mirPath(q.area,q.rel))+'</span>'
        +'<span class="muted" style="font-size:10.5px;margin-left:auto;flex:0 0 auto">'+stdEsc(why)+'</span></div>';
      var bar=document.createElement('div');
      bar.style.cssText='display:flex;gap:6px;margin-top:7px;flex-wrap:wrap';
      // The copy of the ORIGIN machine (a two-way pair with an origin set) is the SUGGESTED button — lit, no extra label (§F0).
      var rec=q.origin==='peer'?(q.verdict==='merge'?'merged':'theirs'):(q.origin==='me'?'mine':'');
      function mk(label,choice){
        var b=document.createElement('button');
        b.className='btn xs'+(choice===rec?' primary':'');b.textContent=label;
        if(choice===rec)b.title=t('mir.originTip');
        b.setAttribute('data-act','mir-apply');b.setAttribute('data-id',String(q.id));b.setAttribute('data-choice',choice);
        // The verdict BEING DRAWN goes with the click: a disk that changed after the screen was drawn makes the store refuse, never overwrite.
        b.setAttribute('data-seen',q.verdict);
        return b;
      }
      // "Keep this machine's copy" on EVERY verdict, not only when blocked. The previous `take` had only [Take]/[Later
      // ] — the user had NO way to say "my copy is right, stop asking", and two machines where each side
      // pressed Take on the other's copy swapped files forever (measured for real 25/09: `06_CHANGES` lost an
      // entry to exactly that loop).
      if(blocked){
        bar.appendChild(mk(t('mir.keepMine'),'mine'));
        bar.appendChild(mk(t('mir.useTheirs'),'theirs'));
      }else{
        bar.appendChild(mk(t('mir.accept'),q.verdict==='merge'?'merged':'theirs'));
        bar.appendChild(mk(t('mir.keepMine'),'mine'));
      }
      if(!q.dismissedAt)bar.appendChild(mk(t('mir.later'),'dismiss'));
      var dv=document.createElement('button');
      dv.className='btn xs';dv.textContent=t('mir.diff');
      dv.setAttribute('data-act','mir-diff');dv.setAttribute('data-id',String(q.id));
      bar.appendChild(dv);
      d.appendChild(bar);
      var pre=document.createElement('pre');
      pre.id='mirD'+q.id;
      pre.style.cssText='display:none;max-height:220px;overflow:auto;margin:8px 0 0;background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:7px 9px;font-size:10.5px;line-height:1.5;white-space:pre-wrap;word-break:break-all;color:var(--text-dim)';
      d.appendChild(pre);
      return d;
    }
    if(active.length){
      var mergeable=active.filter(function(x){return x.verdict!=='block';});
      var h=document.createElement('div');
      h.className='section-t';h.style.marginTop='0';
      h.textContent=t('mir.h');
      box.appendChild(h);
      // Review THE WHOLE GROUP only for the group with NO overlapping range. A blocked line deliberately has no automatic button —
      // it must be blocked and ask which machine's copy to use.
      if(mergeable.length>1){
        var all=document.createElement('button');
        all.className='btn sm';all.style.margin='0 0 8px';
        all.textContent=t('mir.acceptAll').replace('{n}',String(mergeable.length));
        all.setAttribute('data-act','mir-all');
        box.appendChild(all);
      }
      // TWO WHOLE-QUEUE BUTTONS, two opposite directions, applied to EVERY waiting line including overlapping ones —
      // whoever presses has chosen the side for all (25/09: keep everything from this machine or drop everything).
      // "Keep this machine's copy" writes no byte ⇒ one click. "Use the other machine's copy" OVERWRITES files ⇒ click twice.
      // KEEP ALL ORIGIN COPIES — at the HEAD of the button row (user 13/10). Only when every waiting line has the same origin machine;
      // if the origin is the other machine it OVERWRITES files ⇒ the same click-twice rule as "Use all of the other machine's copies".
      var og=active.length&&active.every(function(x){return x.origin&&x.origin===active[0].origin;})?active[0].origin:'';
      if(active.length>1||og){
        var bulk=document.createElement('div');
        bulk.style.cssText='display:flex;gap:6px;flex-wrap:wrap;margin:0 0 8px';
        if(og){
          var ob=document.createElement('button');ob.className='btn sm primary';
          var on=og==='me'?t('p2p.thisMachine'):(active[0].peerName||'?');
          ob.textContent=t('mir.allOrigin').replace('{m}',on).replace('{n}',String(active.length));
          ob.setAttribute('data-act',og==='me'?'mir-all-mine':'mir-all-theirs');ob.setAttribute('data-n',String(active.length));
          bulk.appendChild(ob);
        }
      }
      if(active.length>1){
        var km=document.createElement('button');km.className='btn sm';
        km.textContent=t('mir.allMine').replace('{n}',String(active.length));km.setAttribute('data-act','mir-all-mine');
        var ut=document.createElement('button');ut.className='btn sm';
        ut.textContent=t('mir.allTheirs').replace('{n}',String(active.length));ut.setAttribute('data-act','mir-all-theirs');
        bulk.appendChild(km);bulk.appendChild(ut);
      }
      if(bulk)box.appendChild(bulk);
      active.forEach(function(q){box.appendChild(card(q));});
    }
    if(later.length){
      // Folded to one line, not gone entirely: "later" must still be findable.
      var lt=document.createElement('button');
      lt.className='btn xs';lt.style.margin='2px 0 6px';
      lt.textContent=t('mir.laterN').replace('{n}',String(later.length));
      var wrap=document.createElement('div');wrap.style.display='none';
      later.forEach(function(q){wrap.appendChild(card(q));});
      lt.onclick=function(){wrap.style.display=wrap.style.display==='none'?'':'none';};
      box.appendChild(lt);box.appendChild(wrap);
    }
  }
  function loadQueue(){return zGet('/mirror-queue').then(renderQueue).catch(function(){});}
  // ── ⚙ AUTO-ACCEPT CHANGES (plan/24 §9.6b): the machine settles the review queue by a policy instead of asking per item.
  //    The queue stays the only door; saving settles what is already waiting, and what is left is what needs a hand.
  var CLUSTER=[];
  function mirrorAutoDialog(){
    zGet('/mirror-auto').then(function(r){
      var pol=(r&&r.policy)||{mode:'ask'};
      var opt=function(v,label,sub){return '<label style="display:flex;gap:8px;align-items:flex-start;padding:6px 0;cursor:pointer"><input type="radio" name="mirAuto" value="'+v+'"'+(pol.mode===v?' checked':'')+'>'
        +'<span><span style="font-size:12.5px">'+stdEsc(label)+'</span>'+(sub?'<div class="muted" style="font-size:11px;margin-top:2px">'+stdEsc(sub)+'</div>':'')+'</span></label>';};
      var sel='<select class="rsel xs" id="mirAutoMachine" style="margin-left:26px">'+CLUSTER.map(function(m){
        return '<option value="'+stdEsc(m.id)+'"'+(pol.machine&&pol.machine.replace(/-/g,'').toUpperCase()===m.id.replace(/-/g,'').toUpperCase()?' selected':'')+'>'+stdEsc(m.name+(m.me?' · '+t('p2p.thisMachine'):''))+'</option>';}).join('')+'</select>';
      var log=(r&&r.log)||[];
      var logHtml=log.length?'<div class="section-t" style="margin-top:12px">'+stdEsc(t('mir.autoLogH'))+'</div>'+log.map(function(a){
        return '<div class="muted" style="font-size:11px;padding:2px 0">'+stdEsc(mirPath(a.area,a.rel))+' · '+stdEsc(t(a.choice==='mine'?'mir.autoKeptMine':a.choice==='merged'?'mir.autoMerged':'mir.autoTookTheirs'))+(a.stash?' · '+stdEsc(t('mir.autoStashed')):'')+' · '+stdEsc(zAgo(a.at))+'</div>';}).join(''):'';
      var body=opt('ask',t('mir.autoAsk'),'')+opt('author',t('mir.autoAuthor'),t('mir.autoAuthorSub'))+opt('fixed',t('mir.autoFixed'),'')+sel+logHtml;
      zDialog({size:'sm',title:t('mir.autoTitle'),bodyHtml:body,okLabel:t('mir.autoSave'),onOk:function(){
        var ch=document.querySelector('input[name="mirAuto"]:checked');var mode=ch?ch.value:'ask';
        var mid=(zid('mirAutoMachine')||{}).value||'';
        var okb=zid('zDlgOk');if(okb)okb.disabled=true;
        zSave('/set-mirror-auto?mode='+mode+(mode==='fixed'?'&machine='+encodeURIComponent(mid):''),function(){if(okb)okb.disabled=false;}).then(function(j){
          if(okb)okb.disabled=false;
          if(j)zDlgMsg(t('mir.autoDone').replace('{n}',String(j.applied||0)).replace('{m}',String(j.left||0)));
          loadQueue();
        });
        return true;
      }});
    }).catch(function(){});
  }
  document.addEventListener('click',function(e){if(e.target.closest&&e.target.closest('#mirAutoBtn'))mirrorAutoDialog();});
  window.zLoadMirrorQueue=loadQueue;

  // Sync direction of one pair. Saved through zSave: a refused flip (pending items · files still
  // differ · no inventory yet) REVERTS the select and shows the server's reason (save-never-silent).
  document.addEventListener('change',function(e){
    var el=e.target&&e.target.closest?e.target.closest('select[data-act]'):null;
    if(!el)return;
    var act=el.getAttribute('data-act');
    if(!(act==='p2p-dir'))return;
    var id=el.getAttribute('data-id')||'',v=el.value,prev=el.getAttribute('data-prev')||'two';
    var two=v.indexOf('two')===0;
    var q='/set-peer-direction?id='+encodeURIComponent(id)+'&direction='+(two?'two-way':'one-way')+(v==='peer'?'&source=peer':'')
      +(v==='two-me'?'&origin=me':v==='two-peer'?'&origin=peer':'');
    el.disabled=true;
    zSave(q,function(){el.value=prev;}).then(function(j){
      el.disabled=false;
      if(j){el.setAttribute('data-prev',v);loadChannel();}
    });
  });

  document.addEventListener('click',function(e){
    // The selector must list EVERY `act===` branch below. A missing name is a branch that dies silently:
    // Retry · Machine code · the key once sat below while the selector had only the three queue buttons (measured 25/09).
    var el=e.target&&e.target.closest?e.target.closest('[data-act="mir-apply"],[data-act="mir-diff"],[data-act="mir-all"],[data-act="mir-all-mine"],[data-act="mir-all-theirs"],[data-act="p2p-retry"],[data-act="p2p-code"],[data-act="p2p-code-copy"],[data-act="p2p-key-open"],[data-act="p2p-key-save"]'):null;
    if(!el)return;
    var act=el.getAttribute('data-act');
    if(act==='mir-diff'){
      var id=el.getAttribute('data-id'), pre=zid('mirD'+id);
      if(!pre)return;
      if(pre.style.display!=='none'){pre.style.display='none';return;}
      pre.style.display='';
      pre.textContent='…';
      zGet('/mirror-diff?id='+encodeURIComponent(id)).then(function(r){
        if(!r||!r.ok){pre.textContent=(r&&r.error)||t('mir.err');return;}
        // Binary ⇒ SAY PLAINLY it cannot be compared, do not show bytes — the reader cannot decide
        // anything from that, and a wall of strange characters reads as an error.
        var parts=[];
        parts.push(t('mir.colMine')+':\n'+(r.mineBinary?t('mir.binary'):(r.mine===null?t('mir.missing'):r.mine)));
        parts.push(t('mir.colTheirs')+':\n'+(r.theirsBinary?t('mir.binary'):(r.theirs===null?t('mir.binary'):r.theirs)));
        if(r.merged)parts.push(t('mir.colMerged')+':\n'+r.merged);
        pre.textContent=parts.join('\n\n———\n\n');
      }).catch(function(){pre.textContent=t('mir.err');});
      return;
    }
    if(act==='mir-all'){
      if(el.dataset.busy)return;
      btnBusy(el,true);
      // Only the group with NO overlapping range. Fetch the list again from the server instead of trusting the DOM: the DOM can be older
      // than the store if a background sync round just ran.
      zGet('/mirror-queue').then(function(r){
        // Drop the "later" items too: the user pushed them aside, "review the whole group" must not drag them back.
        var rows=((r&&r.rows)||[]).filter(function(x){return x.verdict!=='block'&&!x.dismissedAt;});
        var chain=Promise.resolve();
        rows.forEach(function(q){
          chain=chain.then(function(){
            return zPost('/mirror-apply?id='+q.id+'&choice='+(q.verdict==='merge'?'merged':'theirs'));
          });
        });
        return chain;
      }).then(loadQueue).catch(loadQueue).then(function(){btnBusy(el,false);});
      return;
    }
    if(act==='mir-all-mine'||act==='mir-all-theirs'){
      if(el.dataset.busy)return;
      var mine=act==='mir-all-mine';
      // Overwriting a file with the other machine's copy cannot be undone ⇒ the first click only STATES the price.
      if(!mine&&el.getAttribute('data-armed')!=='1'){
        el.setAttribute('data-armed','1');
        el.textContent=t('mir.allTheirsConfirm').replace('{n}',el.getAttribute('data-n')||el.textContent.replace(/\D+/g,''));
        return;
      }
      btnBusy(el,true);
      // Fetch the list again from the server (the DOM can be older than the store). Drop the "later" items like the whole-group button.
      zGet('/mirror-queue').then(function(r){
        var rows=((r&&r.rows)||[]).filter(function(x){return !x.dismissedAt;});
        var chain=Promise.resolve();
        rows.forEach(function(q){
          chain=chain.then(function(){
            return zPost('/mirror-apply?id='+q.id+'&choice='+(mine?'mine':'theirs')+'&seen='+encodeURIComponent(q.verdict));
          });
        });
        return chain;
      }).then(loadQueue).catch(loadQueue).then(function(){btnBusy(el,false);});
      return;
    }
    // An EXPLICIT branch, no fall-through: a new action slipping into the selector above
    // unnoticed would be sent off as a review round. The repo's `data-act` gate checks exactly
    // the text `act==='…'` for that very reason.
    if(act==='p2p-key-open'){
      var kp=zid('p2pKeyPop');
      if(!kp){
        kp=document.createElement('div');kp.id='p2pKeyPop';kp.className='p2p-pop';
        kp.innerHTML='<input class="tin" type="password" autocomplete="off" spellcheck="false"><div class="p2p-pop-msg muted"></div><button class="btn xs primary" data-act="p2p-key-save"></button>';
        document.body.appendChild(kp);
        kp.querySelector('input').addEventListener('keydown',function(ev){if(ev.key==='Enter')kp.querySelector('[data-act="p2p-key-save"]').click();});
        document.addEventListener('keydown',function(ev){if(ev.key==='Escape')kp.classList.remove('on');});
        document.addEventListener('click',function(ev){if(kp.classList.contains('on')&&!kp.contains(ev.target)&&!(ev.target.closest&&ev.target.closest('[data-act="p2p-key-open"]')))kp.classList.remove('on');});
      }
      var ki=kp.querySelector('input'),kb=kp.querySelector('[data-act="p2p-key-save"]');
      ki.value='';ki.setAttribute('placeholder',t('p2p.keyPh'));ki.setAttribute('aria-label',t('p2p.keyH'));
      kp.querySelector('.p2p-pop-msg').textContent='';
      kb.textContent=t('p2p.keySave');kb.removeAttribute('data-force');
      var r1=el.getBoundingClientRect();
      kp.style.left=Math.max(8,Math.min(r1.left,window.innerWidth-340))+'px';kp.style.top=(r1.bottom+6)+'px';
      kp.classList.add('on');ki.focus();
      return;
    }
    if(act==='p2p-key-save'){
      var pop2=zid('p2pKeyPop'),inp=pop2.querySelector('input'),msg=pop2.querySelector('.p2p-pop-msg');
      var force=el.getAttribute('data-force')==='1';
      btnBusy(el,true);
      fetch('/share-key'+(force?'?force=1':''),{method:'POST',body:inp.value}).then(function(r){return r.json();}).then(function(r){
        btnBusy(el,false);
        if(r.ok){
          inp.value='';msg.textContent=t('p2p.keySaved').replace('{f}',r.fingerprint||'');
          loadChannel();setTimeout(function(){pop2.classList.remove('on');},1500);
          return;
        }
        // A key already there ⇒ state the price plainly before allowing the overwrite, with this very button (a second click).
        if(r.code==='exists'){msg.textContent=t('p2p.keyExists');el.textContent=t('p2p.keyReplace');el.setAttribute('data-force','1');return;}
        msg.textContent=t('p2p.keyBad');
      }).catch(function(){btnBusy(el,false);msg.textContent=t('p2p.keyErr');});
      return;
    }
    if(act==='p2p-code'){
      var pop=zid('p2pCodePop');
      if(!pop){
        pop=document.createElement('div');pop.id='p2pCodePop';pop.className='p2p-pop';
        pop.innerHTML='<div class="p2p-pop-code mono"></div><button class="btn xs" data-act="p2p-code-copy"></button>';
        document.body.appendChild(pop);
        document.addEventListener('keydown',function(ev){if(ev.key==='Escape')pop.classList.remove('on');});
        document.addEventListener('click',function(ev){if(pop.classList.contains('on')&&!pop.contains(ev.target)&&!(ev.target.closest&&ev.target.closest('[data-act="p2p-code"]')))pop.classList.remove('on');});
      }
      var code=el.getAttribute('data-code')||'';
      pop.querySelector('.p2p-pop-code').textContent=code;
      var cp=pop.querySelector('[data-act="p2p-code-copy"]');cp.textContent=t('p2p.copy');cp.setAttribute('data-code',code);
      var r0=el.getBoundingClientRect();
      pop.style.left=Math.max(8,Math.min(r0.left,window.innerWidth-340))+'px';pop.style.top=(r0.bottom+6)+'px';
      pop.classList.add('on');
      return;
    }
    if(act==='p2p-code-copy'){
      var cd=el.getAttribute('data-code')||'';
      (navigator.clipboard?navigator.clipboard.writeText(cd):Promise.reject()).then(function(){el.textContent=t('p2p.copied2');setTimeout(function(){el.textContent=t('p2p.copy');},1200);}).catch(function(){el.textContent='✗';});
      return;
    }
    if(act==='p2p-retry'){
      // Retry with EXACTLY this machine. Pass the ID as `host` — `channelSyncOnce` takes both an ID and an
      // address, and the ID opens both the global discovery cluster and the relay (a bare address does not).
      p2pKick(el,el.getAttribute('data-id')||'');
      return;
    }
    if(act==='mir-apply'){
      if(el.dataset.busy)return;
      btnBusy(el,true);
      zPost('/mirror-apply?id='+encodeURIComponent(el.getAttribute('data-id'))+'&choice='+encodeURIComponent(el.getAttribute('data-choice'))+'&seen='+encodeURIComponent(el.getAttribute('data-seen')||''))
        .then(function(r){
          // REFUSED (the file changed since it was received) must be said — silence then a redraw makes the user
          // think the button did nothing, press again, and the second time may really land on the newest copy.
          if(r&&r.ok===false)p2pMsg('✗ '+(r.error||t('mir.err')),'err');
          return loadQueue();
        }).catch(loadQueue).then(function(){btnBusy(el,false);});
    }
  });

  function loadChannel(){return zGet('/channel-status').then(renderChannel).then(loadQueue).catch(function(){});}
  window.zLoadChannel=loadChannel;
  // Opening ⚙ ⇒ load at once, so the numbers in it are never the old ones of the previous opening.
  document.addEventListener('click',function(e){if(e.target&&e.target.closest&&e.target.closest('#topSettings'))setTimeout(loadChannel,60);});

  // ── THE CHANNEL LOG IN THE APP (`plan/24 §10.2` ③) ─────────────────────────────
  // Required because the daemon's console window is now hidden (`§10.1`): without this frame the
  // question "why can it not connect" loses its only place to be answered.
  var LOG_ONLY_CHANNEL=true, LOG_HOLD=false, logTimer=null;
  function loadLog(){
    var box=zid('p2pLog');
    if(!box)return Promise.resolve();
    return zGet('/daemon-log?tail=300'+(LOG_ONLY_CHANNEL?'&filter=%5Bchannel%5D':'')).then(function(r){
      if(!box)return;
      var lines=(r&&r.lines)||[];
      // Empty ⇒ SAY SO. A blank area looks exactly like loading, and the reader will sit waiting for a thing already done.
      box.textContent=lines.length?lines.join('\n'):t('p2p.logEmpty');
      if(!LOG_HOLD)box.scrollTop=box.scrollHeight;
      // SAY where the log file is, and a click copies it — instead of an open-folder button, which needs
      // one more path running a command outside the app right when the console window was just banned.
      var pe=zid('p2pLogPath');
      if(pe&&r&&r.file){pe.textContent=r.file;pe.setAttribute('data-copy',r.file);pe.setAttribute('title',t('p2p.copyHint'));pe.classList.add('fchip');pe.style.cursor='pointer';}
    }).catch(function(){ if(box)box.textContent=t('p2p.logErr'); });
  }
  // The beat runs only while the p2p tab IS OPEN — asking for the log every 5 seconds while nobody looks burns I/O for nothing.
  function logTick(on){
    if(logTimer){clearInterval(logTimer);logTimer=null;}
    // 15s, NOT shorter: the `no short-interval polling` gate fixes that floor. Nothing real is lost —
    // the LAN discovery beat is 30s a round anyway, so the log has nothing new to show faster than that.
    // 🔴 THE MACHINE CARDS go WITH this beat, not only the log. `loadChannel()` used to run only when the tab opened and
    // after a click — so the cards were a SNAPSHOT: the link came up at 01:59 while the card still said "reconnecting" until
    // the user opened the tab again (measured 25/09, still stuck all the time while the backend was already `up`). One
    // clock, one "tab is open" switch — no second clock.
    if(on){loadLog();loadChannel();logTimer=setInterval(function(){loadLog();loadChannel();},15000);}
  }
  window.zP2pLogTick=logTick;

  /** "just now" / "N minutes" / "N hours" / "N days" — a raw timestamp cannot be read by eye. */
  function zAgo(iso){
    var ms=Date.now()-new Date(iso||0).getTime();
    if(!isFinite(ms)||ms<0)return t('p2p.agoNow');
    var m=Math.floor(ms/60000);
    if(m<1)return t('p2p.agoNow');
    if(m<60)return t('p2p.agoMin').replace('{n}',String(m));
    var h=Math.floor(m/60);
    if(h<24)return t('p2p.agoHour').replace('{n}',String(h));
    return t('p2p.agoDay').replace('{n}',String(Math.floor(h/24)));
  }

  // THE RESULT OF A CONNECT ROUND — must say WHETHER IT CONNECTED, not only count blocks.
  //
  // 🔴 A real case the user reported 2026-09-24: pressing Connect, the screen showed `✓ sent 0 blocks · received 0 blocks`.
  // The endpoint returns `ok:true` only when a session ran to the END without error, so that IS a successful connect —
  // but the surface did not say so, it only showed two zeros. The user read it as "cannot connect", and
  // they read rightly from what they saw. Verbatim: It must say whether it connected or not.
  //
  // So the result line now has three parts, in the order a person needs them: ① connected with WHICH MACHINE, over
  // WHICH PATH · ② blocks · ③ folders. And 0/0 is said plainly as **the two machines are in step**, never leaving
  // a zero to speak for itself — 0 because all is there and 0 because nothing went through look exactly alike.
  function syncResultText(r){
    var who=(r.peerDeviceId||'').slice(0,11);
    var head=t('p2p.okConn').replace('{m}', who?who+'…':t('p2p.unknownPeer'));
    var via=r.via==='relay'?t('p2p.viaRelay'):(r.addr?t('p2p.viaDirect').replace('{a}',r.addr):'');
    var sb=r.sentBlocks||0, rb=r.receivedBlocks||0;
    var sf=r.sentFiles||0, rf=r.receivedFiles||0, af=r.appliedFiles||0, qf=r.queuedFiles||0;
    var parts=[head+(via?' · '+via:'')];
    if(sb||rb)parts.push(t('p2p.resBlocks').replace('{s}',zN(sb)).replace('{r}',zN(rb)));
    if(sf||rf)parts.push(t('p2p.resFiles').replace('{s}',zN(sf)).replace('{r}',zN(rf)).replace('{a}',zN(af)).replace('{q}',zN(qf)));
    if(!sb&&!rb&&!sf&&!rf)parts.push(t('p2p.nothingNew'));
    // What REMAINS must be said: a transfer round has a time budget, so "done" here means
    // "done with this round's share". Silence lets the user see ✓ while the next round still has work.
    if(r.filesLeft)parts.push(t('p2p.filesLeft').replace('{n}',zN(r.filesLeft)));
    return parts.join(' · ');
  }

  document.addEventListener('click',function(e){
    var el=e.target&&e.target.closest?e.target.closest('[data-act],[data-tr],[data-copy],#p2pLogOnly,#p2pLogHold,#driveToggle'):null;
    if(!el)return;
    var tr=el.getAttribute('data-tr');
    if(tr){
      // Through zSave: changing the WRITE TARGET is a save; failing silently makes the user think
      // the channel changed while it still writes to the old place — exactly the empty shell 02_RULES forbids.
      var was=zid('trP2p')&&zid('trP2p').classList.contains('on')?'p2p':'drive';
      zSave('/set-p2p?transport='+encodeURIComponent(tr),function(){
        var a=zid('trDrive'),b=zid('trP2p');
        if(a)a.classList.toggle('on',was!=='p2p');
        if(b)b.classList.toggle('on',was==='p2p');
      }).then(function(j){if(j)loadChannel();});
      return;
    }
    // Copy an address: saves reading the numbers over the phone and mistyping one character.
    var cp=el.getAttribute('data-copy');
    if(cp){
      try{
        navigator.clipboard.writeText(cp);
        // Report AT ONCE ON THE BUTTON just pressed. The old version pushed this sentence down to `p2pMsg` in the LOG CARD
        // below — clicking in the left panel with the text showing in another panel is as good as no report.
        if(el.tagName==='BUTTON'){
          var old=el.textContent;el.textContent=t('p2p.copied2');el.disabled=true;
          setTimeout(function(){el.textContent=old;el.disabled=false;},1200);
        } else p2pMsg(t('p2p.copied2'));
      }catch(_){}
      return;
    }
    var act=el.getAttribute('data-act');
    if(el.id==='p2pLogOnly'){
      LOG_ONLY_CHANNEL=!LOG_ONLY_CHANNEL;
      el.classList.toggle('on',LOG_ONLY_CHANNEL);
      loadLog();
      return;
    }
    if(el.id==='p2pLogHold'){
      LOG_HOLD=!LOG_HOLD;
      el.classList.toggle('on',LOG_HOLD);
      return;
    }
    // The Drive channel switch = CHANNEL ON/OFF, NOT deleting the link.
    //
    // ⚠ The old version used the PATH itself as the switch: flipping it off called `/set-drive?path=` — that is, deleted the path
    // from the config, then tried to save it by keeping the string in the input box. A page reload lost it, and the card
    // showed "not linked" (measured 2026-09-17: `drive` in the config went to an empty string right after one flip).
    // Turning a feature off must not lose its configuration — turning it back on must just carry on, not
    // send the user to find again the folder the app itself just forgot.
    if(el.id==='driveToggle'){
      var linked=!!(Z.mem&&Z.mem.drive&&Z.mem.drive.path);
      if(!el.classList.contains('on')&&linked){
        // A path already there ⇒ turning it back on is only flipping the flag.
        zSave('/set-drive-on?on=1').then(function(){el.classList.add('on');return zGet('/memory-status?fresh=1').then(renderMem);}).catch(function(){});
        return;
      }
      if(!el.classList.contains('on')){
        // TURN BACK ON. The old version only did `focus()` on the input then `return` — not turning on, not reporting, so the click
        // read as "a broken button" (2026-09-16: turning drive back on does not work). The same family as the
        // `.chip` fault and the *Clean now* button: a button that does nothing without saying why reads as broken.
        var di=zid('driveInput'), want=(di&&di.value.trim())||'';
        if(!want){
          if(di)di.focus();
          zset('driveState',t('drv.needPath'));   // SAY the condition still missing
          return;
        }
        zSave('/set-drive?path='+encodeURIComponent(want)).then(function(j){
          if(!j)return;
          el.classList.toggle('on',!!j.linked);
          zset('driveState',driveMsg(j));
          zGet('/memory-status?fresh=1').then(renderMem).catch(function(){});
        });
        return;
      }
      // CHANNEL OFF — the path STAYS in the config.
      zSave('/set-drive-on?on=0').then(function(){
        el.classList.remove('on');
        return zGet('/memory-status?fresh=1').then(renderMem);
      }).catch(function(){});
      return;
    }
    if(act==='p2p-add-open'){
      var ap=zid('addPeerDlg'); if(ap)ap.classList.add('on');
      p2pAddKeyReset();
      loadChannel().then(p2pAddKeyReset);
      return;
    }
    if(act==='p2p-unpair'){
      // 🔴 This branch was ONCE MISSING ENTIRELY: the button carried `data-act="p2p-unpair"` and nobody caught it, so clicking
      // did nothing and the machine card stayed — the user read it as "stuck". The four other p2p actions
      // all had branches; this one fell out when the cluster surface was built.
      var uid=el.getAttribute('data-id')||'';
      if(!uid)return;
      // Lock the button at once: a removal is a network call, and two clicks are two writes to the same book.
      if(el.dataset.busy)return;
      btnBusy(el,true);
      zPost('/channel-pair?drop=1&id='+encodeURIComponent(uid)).then(function(r){
        // On failure RE-ENABLE the button and say so — never leave a button dead in silence (`save-never-silent`).
        if(!r||r.ok===false){btnBusy(el,false);p2pMsg('✗ '+((r&&r.error)||t('q.err')));return;}
        // The machine card is built from the BOOK, so a reload makes it disappear — the node is not removed by hand, so
        // the screen and the book never tell two different stories.
        loadChannel();
      }).catch(function(){btnBusy(el,false);p2pMsg('✗ '+t('q.err'));});
      return;
    }
    if(act==='p2p-toggle'){
      // zSave, NOT zPost: the `save-never-silent` gate (2026-09-12) forbids a switch handling its own save
      // promise. The three failure kinds (call failed · HTTP≠2xx · {ok:false}) must all REVERT + report.
      var wasOn=el.classList.contains('on');
      el.classList.toggle('on',!wasOn); // optimistic, so the button responds at once
      zSave('/set-p2p?on='+(wasOn?'0':'1'),function(){el.classList.toggle('on',wasOn);})
        .then(function(j){if(j)loadChannel();});
    }
    else if(act==='p2p-sync-addr'){
      // Connect by address. The result must show IN the open dialog: the previous version pushed it to `p2pMsg`
      // in the log card behind, so after the click nothing showed and the user read it as "a dead button"
      // (user reported 2026-09-20 — the endpoint then returned ETIMEDOUT steadily).
      var ad=((zid('p2pAddrIn')||{}).value||'').trim();
      if(!ad){zset('addPeerMsg',t('p2p.byAddrNeed'));return;}
      if(el.dataset.busy)return;
      // THE KEY goes with adding a machine: write the key FIRST, connect AFTER — the channel does not listen without a key.
      var kin=zid('p2pAddKey'),kv=((kin||{}).value||'').trim(),kforce=el.getAttribute('data-force')==='1';
      if(!kv&&!(Z.p2pKey&&Z.p2pKey.found)){zset('addPeerMsg',t('p2p.addKeyNeed'));if(kin)kin.focus();return;}
      btnBusy(el,true);
      var keyStep=kv?fetch('/share-key'+(kforce?'?force=1':''),{method:'POST',body:kv}).then(function(r){return r.json();}):Promise.resolve({ok:true,skip:true});
      keyStep.then(function(k){
        if(!k||!k.ok){
          btnBusy(el,false);
          // A key DIFFERENT from the one in place: state the price, then this very button (a second click) replaces it.
          if(k&&k.code==='exists'){zset('addPeerMsg',t('p2p.keyExists'));el.textContent=t('p2p.addReplace');el.setAttribute('data-force','1');return null;}
          zset('addPeerMsg',t('p2p.keyBad'));return null;
        }
        if(!k.skip){if(kin)kin.value='';el.removeAttribute('data-force');el.textContent=t('p2p.pair');}
        zset('addPeerMsg',t('p2p.syncing'));
        return zPost('/channel-sync?host='+encodeURIComponent(ad));
      }).then(function(r){
        if(r===null)return;
        btnBusy(el,false);
        if(!r||r.ok===false){zset('addPeerMsg','✗ '+p2pWhy((r&&r.error)||''));loadChannel();return;}
        // THE WAIT: `ok:true` with 0 blocks is NOT "done". Without this branch the surface printed
        // "✓ sent 0 · received 0" for a thing that had not happened — exactly the lie §F3 forbids.
        if(r.waiting){zset('addPeerMsg',t('p2p.waiting').replace('{a}',r.addr||''));loadChannel();return;}
        zset('addPeerMsg','✓ '+syncResultText(r));
        loadChannel();
      }).catch(function(){btnBusy(el,false);zset('addPeerMsg',t('p2p.logErr'));});
    }
    else if(act==='p2p-sync'){
      p2pKick(el,'');
    }
  });

// ── FILES (plan/25 §5 ①) ───────────────────────────────────────────────────────
// A grid by month, like a chat app's album. ONE source `/attachments`
// shared with the "Session files" panel — no number lives in two places.
(function () {
  var state = { kind: 'all', q: '', loaded: false, items: [] };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function month(at) { return at && at.length >= 7 ? at.slice(0, 7) : t('files.noDate'); }

  function tile(f) {
    // A file of the `picked` lane (added by the person) comes from no conversation ⇒ NO jump button,
    // instead of showing a button that leads nowhere (plan/25 §5).
    // Open the file viewer dialog; jumping to the session is a SEPARATE button in the dialog, not this click —
    // clicking a picture and being thrown to another screen is behaviour the user cannot foresee.
    var jump = ' data-fopen="' + f.idx + '"';
    // A `ref` not yet downloaded does NOT show a fake empty tile pretending to hold a picture — it says plainly there are no bytes yet.
    if (!f.fetched) {
      return '<div class="ftile fmissing" title="' + esc(f.name || f.sha256.slice(0, 8)) + '"' + jump + '>' +
        '<div class="fph">⧗</div><div class="fcap">' + t('files.notFetched') + '</div></div>';
    }
    if (f.category === 'images') {
      return '<div class="ftile" title="' + esc(f.name || '') + ' · ' + kb(f.bytes) + '"' + jump + '>' +
        '<img loading="lazy" src="/attachment?sha=' + f.sha256 + '" alt="' + esc(f.name || t('files.image')) + '">' +
        '</div>';
    }
    var icon = f.category === 'documents' ? '📄' : f.category === 'archives' ? '🗜' : f.category === 'media' ? '🎬' : '📎';
    return '<div class="ftile ffile" title="' + esc(f.name || '') + '"' + jump + '>' +
      '<div class="fph">' + icon + '</div>' +
      '<div class="fcap">' + esc((f.name || f.sha256.slice(0, 8)).slice(0, 22)) + '<br>' + kb(f.bytes) + '</div></div>';
  }

  function render(data) {
    var box = zid('filesGrid'); if (!box) return;
    // KEEP the list as shown so the dialog's back/next follow the exact order the user is looking at,
    // and index every item — `data-fopen` points at that index.
    state.items = data.items || [];
    state.items.forEach(function (f, i) { f.idx = i; });
    zset('filesCount', String(data.total) + ' ' + t('files.unit'));
    if (!data.items.length) { zset('filesMonth', ''); box.innerHTML = '<div class="muted" style="padding:14px">' + t('files.empty') + '</div>'; return; }
    // The month label NO longer takes a row of its own in the grid (2026-09-18: the year goes on the search row, not on a row of its own). A line of
    // text across the whole width
    // just to say "2026-09" trades a grid row for six characters. The month range now sits at the END of the
    // search row — in the order search → filter → information.
    var months = [];
    data.items.forEach(function (f) { var m = month(f.at); if (months.indexOf(m) < 0) months.push(m); });
    var span = months.length ? (months.length === 1 ? months[0] : months[months.length - 1] + ' → ' + months[0]) : '';
    zset('filesMonth', span);
    box.innerHTML = '<div class="fgrid">' + data.items.map(tile).join('') + '</div>';
  }

  function load() {
    var box = zid('filesGrid'); if (!box) return;
    box.innerHTML = '<div class="muted" style="padding:14px">' + t('files.loading') + '</div>';
    var qs = '/attachments?pageSize=300&kind=' + encodeURIComponent(state.kind) +
      (state.q ? '&q=' + encodeURIComponent(state.q) : '');
    zGet(qs).then(render).catch(function () {
      box.innerHTML = '<div class="muted" style="padding:14px">' + t('files.err') + '</div>';
    });
  }

  // LAZY load: only when the user really opens the Files tab. The picture store can be thousands of items so
  // pulling it at app start pays for something nobody has looked at.
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-gm="files"]') : null;
    if (b && b.tagName === 'BUTTON' && !state.loaded) { state.loaded = true; load(); }
    var chip = e.target.closest ? e.target.closest('[data-fkind]') : null;
    if (chip) {
      state.kind = chip.getAttribute('data-fkind');
      var wrap = zid('filesKind');
      if (wrap) Array.prototype.forEach.call(wrap.children, function (c) { c.classList.toggle('on', c === chip); });
      load();
    }
    var act = e.target.closest ? e.target.closest('[data-act="files-reload"]') : null;
    if (act) load();
    var tileEl = e.target.closest ? e.target.closest('#filesGrid [data-fopen]') : null;
    if (tileEl) window.zFileView.open(state.items, Number(tileEl.getAttribute('data-fopen')));
    var add = e.target.closest ? e.target.closest('[data-act="files-add"]') : null;
    if (add) pickAndAdd();
  });

  // ── The `picked` lane (plan/25 §1b): a PERSON puts files into the store ────────────────────────
  // Two paths because the browser deliberately hides the real path of a DROPPED file from the page:
  //  · the button → the SYSTEM dialog returns a path → send the path, no bytes;
  //  · a drop    → only the content → send the bytes.
  function say(msg) {
    var el = zid('filesAddMsg'); if (!el) return;
    el.textContent = msg;
    setTimeout(function () { if (el.textContent === msg) el.textContent = ''; }, 6000);
  }
  function after(r) {
    if (r && r.ok) {
      say(r.added ? t('files.added') : t('files.dupe'));
      state.loaded = true; load();
    } else say((r && r.error) || t('files.addErr'));
  }
  function pickAndAdd() {
    say(t('files.picking'));
    zPost('/pick-file?filter=' + encodeURIComponent('All files (*.*)|*.*')).then(function (r) {
      if (!r || !r.ok || !r.path) { say(''); return; }
      return zPost('/attachments-add?path=' + encodeURIComponent(r.path)).then(after);
    }).catch(function () { say(t('files.addErr')); });
  }
  var grid = zid('filesGrid');
  if (grid) {
    ['dragenter', 'dragover'].forEach(function (ev) {
      grid.addEventListener(ev, function (e) { e.preventDefault(); grid.classList.add('fdrop'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      grid.addEventListener(ev, function (e) { e.preventDefault(); grid.classList.remove('fdrop'); });
    });
    grid.addEventListener('drop', function (e) {
      var files = e.dataTransfer && e.dataTransfer.files ? Array.prototype.slice.call(e.dataTransfer.files) : [];
      if (!files.length) return;
      say(t('files.adding'));
      // Send IN TURN: one permission per file, and a drop of 30 files does not open 30 connections.
      var i = 0, added = 0;
      (function next() {
        if (i >= files.length) { say(added ? t('files.added') : t('files.dupe')); state.loaded = true; load(); return; }
        var f = files[i++];
        fetch('/attachments-add?name=' + encodeURIComponent(f.name), { method: 'POST', body: f })
          .then(function (r) { return r.json(); })
          .then(function (r) { if (r && r.added) added += r.added; next(); })
          .catch(function () { next(); });
      })();
    });
  }
  var q = zid('filesQ');
  if (q) {
    var timer = null;
    q.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { state.q = q.value.trim(); load(); }, 250);
    });
  }
})();

// The "Session files" panel (plan/25 §5 ②) — a second lens on THE SAME `/attachments` endpoint.
// Deliberately NO query of its own: two surfaces of one function must go through one door,
// otherwise their numbers drift and nobody knows which side is right (the `zemory sweep` lesson 12/09).
var sessItems = [];
document.addEventListener('click', function (e) {
  var el = e.target.closest ? e.target.closest('#sessFiles [data-sfopen]') : null;
  if (el) window.zFileView.open(sessItems, Number(el.getAttribute('data-sfopen')));
});
window.zSessionFiles = function (sid) {
  var box = document.getElementById('sessFiles');
  var cnt = document.getElementById('sessFCount');
  if (!box) return;
  if (!sid) { box.innerHTML = '<div class="muted" style="font-size:12px">' + t('files.pickSess') + '</div>'; if (cnt) cnt.textContent = '—'; return; }
  box.innerHTML = '<div class="muted" style="font-size:12px">' + t('files.loading') + '</div>';
  zGet('/attachments?pageSize=200&session=' + encodeURIComponent(sid)).then(function (d) {
    if (cnt) cnt.textContent = String(d.total) + ' ' + t('files.unit');
    if (!d.items.length) { box.innerHTML = '<div class="muted" style="font-size:12px">' + t('files.empty') + '</div>'; return; }
    sessItems = d.items;
    box.innerHTML = '<div class="fgrid">' + d.items.map(function (f, i) {
      if (f.category === 'images' && f.fetched) {
        return '<div class="ftile" data-sfopen="' + i + '" title="' + String(f.bytes) + ' B"><img loading="lazy" src="/attachment?sha=' + f.sha256 + '" alt=""></div>';
      }
      var icon = f.category === 'documents' ? '📄' : f.category === 'archives' ? '🗜' : f.category === 'media' ? '🎬' : '📎';
      var cls = f.fetched ? 'ftile ffile' : 'ftile fmissing';
      var cap = f.fetched ? String(Math.max(1, Math.round(f.bytes / 1024))) + ' KB' : t('files.notFetched');
      return '<div class="' + cls + '" data-sfopen="' + i + '"><div class="fph">' + icon + '</div><div class="fcap">' + cap + '</div></div>';
    }).join('') + '</div>';
  }).catch(function () { box.innerHTML = '<div class="muted" style="font-size:12px">' + t('files.err') + '</div>'; });
};

// ── The FILE VIEWER dialog (plan/25 §5) ──────────────────────────────────────────────
// One dialog SHARED by the Files screen and the Session-files panel: two surfaces, one door.
// KEEP the LIST being viewed so back/next follow the exact order the user is looking at —
// asking the server again could change the order and the user "loses their place".
window.zFileView = (function () {
  var list = [];
  var idx = 0;

  function human(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

  function paint() {
    var f = list[idx];
    if (!f) return;
    zset('fileDlgTitle', f.name || f.sha256.slice(0, 12));
    zset('fileDlgMeta', (f.mime || '?') + ' · ' + human(f.bytes) + (f.at ? ' · ' + f.at.slice(0, 10) : ''));
    zset('fileDlgPos', list.length > 1 ? (idx + 1) + '/' + list.length : '');
    var dl = document.getElementById('fileDlgDl');
    var body = document.getElementById('fileDlgBody');
    var nav = list.length > 1;
    var sb = document.getElementById('fileDlgSess');
    if (sb) sb.style.display = f.sessionId ? '' : 'none';
    ['fileDlgPrev', 'fileDlgNext'].forEach(function (id) {
      var b = document.getElementById(id); if (b) b.style.display = nav ? '' : 'none';
    });
    if (!f.fetched) {
      // No bytes yet ⇒ say so plainly, do NOT show an empty image tag and let the browser show a broken icon.
      if (dl) { dl.style.display = 'none'; }
      body.innerHTML = '<div class="muted" style="text-align:center">' + t('files.notFetchedLong') + '</div>';
      return;
    }
    var url = '/attachment?sha=' + f.sha256;
    if (dl) { dl.style.display = ''; dl.href = url; dl.setAttribute('download', f.name || (f.sha256.slice(0, 8) + '.bin')); }
    if (f.category === 'images') {
      body.innerHTML = '<img alt="" src="' + url + '" style="max-width:100%;max-height:100%;object-fit:contain">';
      return;
    }
    // TEXT FILES: read and draw them ourselves, NO iframe.
    //
    // Two measured reasons (2026-09-15): ① an iframe uses the browser's DEFAULT palette —
    // the app's dark background + default black text ⇒ "pitch black, nothing visible"; the app's tokens do not
    // reach inside an iframe. ② our own `fetch` then `response.text()` decodes as
    // UTF-8 by the fetch standard, never depending on the browser guessing the encoding.
    var isText = /^text\/|^application\/(json|sql|xml|javascript|x-sh)\b/.test(f.mime || '');
    if (isText) {
      body.innerHTML = '<div class="muted">' + t('files.loading') + '</div>';
      fetch(url).then(function (r) { return r.text(); }).then(function (txt) {
        if (list[idx] !== f) return; // the user clicked another file while waiting
        body.innerHTML = '<pre class="fpre"></pre>';
        body.firstChild.textContent = txt; // textContent ⇒ HTML in the file is never interpreted
      }).catch(function () {
        body.innerHTML = '<div class="muted">' + t('files.err') + '</div>';
      });
      return;
    }
    if (/^application\/pdf/.test(f.mime || '')) {
      body.innerHTML = '<iframe src="' + url + '" style="width:100%;height:100%;border:0;background:var(--surface-2)"></iframe>';
      return;
    }
    body.innerHTML = '<div style="text-align:center"><div style="font-size:52px;opacity:.7">📎</div><div class="muted" style="margin-top:8px">' +
      t('files.noPreview') + '</div></div>';
  }

  function open(items, at) {
    list = items || [];
    idx = Math.max(0, Math.min(at || 0, list.length - 1));
    var d = document.getElementById('fileDlg');
    if (!d || !list.length) return;
    paint();
    d.classList.add('on');
  }
  function step(n) {
    if (list.length < 2) return;
    idx = (idx + n + list.length) % list.length; // wrap around, never stuck at either end
    paint();
  }
  function close() { var d = document.getElementById('fileDlg'); if (d) d.classList.remove('on'); }

  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.id === 'fileDlg' || e.target.id === 'fileDlgX') { close(); return; }
    if (e.target.closest('#fileDlgPrev')) { step(-1); return; }
    if (e.target.closest('#fileDlgNext')) { step(1); return; }
    if (e.target.closest('#fileDlgSess')) {
      // Jump to the original conversation — a SEPARATE button, not a click on the picture. A file of the self-added lane
      // has no session ⇒ the button is hidden, no dead button shown (plan/25 §5).
      var f = list[idx];
      if (f && f.sessionId) {
        close();
        var nav = document.querySelector('[data-goto="recall:sess"]');
        if (nav) nav.click();
        if (window.zOpenSession) window.zOpenSession(f.sessionId);
      }
      return;
    }
  });
  // The left/right arrows work ONLY while the dialog is open, and never steal keys from an input.
  document.addEventListener('keydown', function (e) {
    var d = document.getElementById('fileDlg');
    if (!d || !d.classList.contains('on')) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
    if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
  });

  return { open: open, step: step, close: close };
})();

  // ── THE SYNC SCREEN ────────────────────────────────────────────────────────────
  // Entering the screen loads + starts the log beat; leaving it STOPS the beat. Asking for the log every 15s while nobody
  // looks burns I/O for nothing, and that is exactly what `no short-interval polling` was built to block.
  // `onP2pTab` = whether the machine-to-machine tab is open. The channel state loads for BOTH tabs (the Drive tab
  // also needs to know whether it is linked); only the log beat runs on the p2p tab.
  // SHARE BY SOURCE — the second chart of the Drive figures table.
  // Uses THE SAME numbers as `/insights` (the source the Trends screen draws), no new endpoint and no
  // second number for the same fact — `plan/15` forbids doubling figures.
  // One SHARED draw function for both share bars — one shape, one tail-merge rule. Two copies
  // are two places to drift apart (§F6), and this is exactly the kind of drift nobody sees: two charts side by side computing
  // percentages two ways.
  function mixBars(box,rows,nameOf){
    if(!rows.length){box.innerHTML='<div class="muted" style="font-size:11.5px">'+stdEsc(t('ins.noData'))+'</div>';return;}
    var tot=rows.reduce(function(a,x){return a+(x.messages||0);},0)||1;
    // Merge the tail into "other": 12 bars 1px long say nothing, and push the buttons below the screen.
    var top=rows.slice(0,5), rest=rows.slice(5);
    if(rest.length)top.push({_other:1,messages:rest.reduce(function(a,x){return a+(x.messages||0);},0)});
    box.innerHTML=top.map(function(r){
      var pc=Math.round((r.messages||0)/tot*1000)/10;
      return '<div class="drvmix-row"><div class="drvmix-top"><span>'+stdEsc(r._other?t('drv.mixOther'):(nameOf(r)||'—'))+'</span>'
        +'<span class="muted">'+pc+'% · '+zN(r.messages)+'</span></div>'
        +'<div class="drvmix-bar"><div class="drvmix-fill" style="width:'+Math.max(1,pc)+'%"></div></div></div>';
    }).join('');
  }
  // ── THIS MACHINE: the drives + where the scanned sources live ─────────────────────────────
  //
  // 2026-09-17: on the this-machine side, the chart panel needs a few bar chart lines showing the space of the drives, and also where the sources
  // scanned from the machine live, which link.
  //
  // Both numbers are FACTS OF THE MACHINE, not of the store: the drive space is read from the operating system (through a child
  // process, since a hung cloud drive leaves the syscall stuck), and the paths are read straight from the `known_stores` book — the very
  // place the scanner records every store root it finds, so no second number drifts from the Sources tree.
  var mInfoTimer=null, mInfoTries=0;
  // Rescan = FORCE A FRESH PROBE. The cache lives 10 minutes, so plugging in a drive and pressing the button still showing the old number
  // reads as a broken button — a button must do exactly what it promises.
  document.addEventListener('click',function(e){
    var b=e.target.closest?e.target.closest('[data-act="rescan-disks"]'):null;if(!b||b.dataset.busy)return;
    b.dataset.busy='1';var old=b.textContent;b.textContent=t('mem.disksScanning');
    renderMachineInfo(true).then(function(){b.textContent=old;delete b.dataset.busy;});
  });
  function renderMachineInfo(fresh){
    var bd=zid('mDisks'), bs=zid('mStores');
    if(!bd&&!bs)return Promise.resolve();
    return zGet('/machine-info'+(fresh?'?fresh=1':'')).then(function(d){
      var disks=(d&&d.disks)||[], stores=(d&&d.stores)||[];
      var gb=function(n){n=Number(n||0);return n>=1073741824?(n/1073741824).toFixed(1)+' GB':Math.round(n/1048576)+' MB';};
      if(bd){
        if(!disks.length){
          // The FIRST probe right after the daemon starts can miss (measured 2026-09-17: the child got "Command failed"
          // once and the next round ran). Say "not read yet" then ASK AGAIN — standing still on an empty tile is
          // a dead surface that looks alive (§F3).
          bd.innerHTML='<div class="muted" style="font-size:11.5px">'+stdEsc(t('mem.disksNone'))+'</div>';
          if(mInfoTries<6){mInfoTries++;if(mInfoTimer)clearTimeout(mInfoTimer);mInfoTimer=setTimeout(renderMachineInfo,4000);}
        } else {
          mInfoTries=0;if(mInfoTimer){clearTimeout(mInfoTimer);mInfoTimer=null;}
          bd.innerHTML=disks.map(function(k){
            var used=Math.max(0,k.total-k.free), pc=k.total?Math.round(used/k.total*1000)/10:0;
            return '<div class="mdisk"><div class="mdisk-top"><b>'+stdEsc(k.root)+'</b>'
              +'<span class="muted">'+stdEsc(t('mem.diskFree').replace('{v}',gb(k.free)))+' · '+gb(used)+' / '+gb(k.total)+'</span></div>'
              +'<div class="drvmix-bar"><div class="drvmix-fill" style="width:'+Math.max(1,pc)+'%"></div></div></div>';
          }).join('');
        }
      }
      if(bs){
        bs.innerHTML=stores.length
          ? stores.map(function(x){
              // The MERGED line of the web cluster says how many platforms it merges — otherwise one "imports" line looks
              // like a single source, and the reader loses the fact that "the web lives in one place".
              var lbl=x.kind==='import'?t('mem.storeImports').replace('{n}',x.platforms||0):(x.source||'—');
              return '<div class="mstore">'
                +'<span class="src">'+stdEsc(lbl)+'</span><span class="pth">'+stdEsc(x.root||'')+'</span>'
                +'<button class="btn xs mstore-cp" data-copypath="'+stdEsc(x.root)+'" title="'+stdEsc(t('mem.storeCopy'))+'" aria-label="'+stdEsc(t('mem.storeCopy'))+'">'+stdEsc(t('p2p.copy'))+'</button></div>';
            }).join('')
          : '<div class="muted" style="font-size:11.5px">'+stdEsc(t('mem.storesNone'))+'</div>';
      }
    }).catch(function(){
      if(bd)bd.innerHTML='<div class="muted" style="font-size:11.5px">'+stdEsc(t('ph.err'))+'</div>';
    });
  }
  // A separate copy BUTTON, reporting its result RIGHT ON THE BUTTON. The first version made the whole row clickable then wrote
  // "copied" over the SOURCE LABEL — swallowing the row's information, and every row clicked stayed
  // that way forever with the wrong text (2026-09-17: a copy must not rename the title). Feedback must
  // land on the very thing clicked, never on the data.
  document.addEventListener('click',function(e){
    var b=e.target.closest?e.target.closest('.mstore-cp[data-copypath]'):null;if(!b)return;
    var p=b.getAttribute('data-copypath')||'';
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(p);
    if(b.dataset.busy)return;                      // repeated clicks must not stack labels on each other
    b.dataset.busy='1';
    var old=b.textContent;
    b.textContent=t('mem.copied');
    setTimeout(function(){b.textContent=old;delete b.dataset.busy;},1200);
  });
  function renderDriveMix(){
    var box=zid('drvMix'), boxP=zid('drvMixProj'); if(!box&&!boxP)return;
    // ONE call for BOTH charts — from one answer the two numbers cannot drift apart,
    // and no second call is spent.
    zGet('/insights?days=30').then(function(d){
      if(box)mixBars(box,((d&&d.agents)||[]).filter(function(a){return (a.messages||0)>0;}),function(r){return r.source;});
      if(boxP){
        // Sort again by message count: /insights promises no order, and a share chart read top to bottom
        // must have the longest bar first. Only the last name of the path, to keep it short.
        var pr=((d&&d.projects)||[]).filter(function(x){return (x.messages||0)>0;})
          .slice().sort(function(a,b){return (b.messages||0)-(a.messages||0);});
        // The field is `project` (the repo root path), NOT `path` — an /insights row has only
        // {project, sessions, messages}. Reading the wrong name made `nameOf` return empty and every bar labelled
        // "—", so the chart still drew but said nothing (measured 2026-09-17, user reported "no names").
        mixBars(boxP,pr,function(r){return String(r.project||'').split(/[\\/]/).filter(Boolean).pop();});
      }
    }).catch(function(){ [box,boxP].forEach(function(b){if(b)b.innerHTML='<div class="muted" style="font-size:11.5px">'+stdEsc(t('ph.err'))+'</div>';}); });
  }
  // DRIVE CAPACITY — and call the thing measured by its RIGHT NAME. Google Drive Desktop mounts a virtual drive and reports the figures
  // of the LOCAL DISK (measured 2026-09-17: G: and C: had the same Size to the byte), so the label must not say
  // "Drive space left" — that would be a lying number. The cloud quota needs the Google API with
  // the signed-in account, and zemory never holds a password/2FA.
  // The drive probe runs in a CHILD PROCESS with its own cache, so the first few rounds after the app opens return
  // `volume:null` ("probing"). Drawing ONCE and stopping leaves it forever at "not measured yet" though the number
  // arrived right after — exactly a dead surface that looks alive (§F3). So: while "probing",
  // schedule another measure, with a CAP on the count so it is no endless asking loop, and cancel it when leaving the tab.
  var spaceTimer=null, spaceTries=0;
  function stopDriveSpace(){ if(spaceTimer){clearTimeout(spaceTimer);spaceTimer=null;} spaceTries=0; }
  function renderDriveSpace(){
    var box=zid('drvSpace'); if(!box)return;
    zGet('/memory-status').then(function(m){
      var dv=(m&&m.drive)||{}, v=dv.volume;
      if(!v||!v.total){
        // Not measured yet ⇒ THE RING MUST BE EMPTY and the number "—". Keeping the old arc (or letting CSS pre-draw a
        // ring) invents a chart for data not there yet — exactly what the user calls a "fake chart".
        var a0=zid('capArc');if(a0)a0.setAttribute('stroke-dasharray','0 '+DONUT_C.toFixed(1));
        zset('capPct','—');zset('capTxt','—');zset('capSub','');
        box.innerHTML='<div class="muted" style="font-size:11.5px">'+stdEsc(dv.linked?t('drv.spaceProbing'):t('drv.spaceNone'))+'</div>';
        // Linked but no number yet ⇒ the probe is running, ask again. Not linked ⇒ do NOT ask again: there is nothing
        // to measure, more asking only knocks on an empty room.
        // ASK FAST at first then SLOW FOREVER — NEVER give up. The old version stopped after 8 rounds (40 s) and stayed
        // forever at "not measured yet", while the first drive probe after the daemon starts often misses
        // once so the real number only comes after (measured 2026-09-17: the endpoint had all the numbers while the panel still said not
        // measured). A surface that gives up and lies still says the wrong thing (§F3).
        if(dv.linked){
          spaceTries++;
          if(spaceTimer)clearTimeout(spaceTimer);
          spaceTimer=setTimeout(renderDriveSpace,spaceTries<8?5000:30000);
        }
        return;
      }
      stopDriveSpace();
      var store=Math.max(0,dv.storeBytes||0), used=Math.max(0,v.total-v.free), other=Math.max(0,used-store);
      var pc=function(n){return Math.max(0,Math.min(100,n/v.total*100));};
      // NO zBytes here: it takes KILOBYTES (core.js), while the probe returns BYTES — one mix-up is
      // off by exactly 1024 while still looking "plausible".
      var gb=function(n){n=Number(n||0);return n>=1073741824?(n/1073741824).toFixed(1)+' GB':n>=1048576?(n/1048576).toFixed(0)+' MB':Math.round(n/1024)+' KB';};
      // THE RING = the FREE part, not the used part: the user's question is "how much room is left to
      // push more". The left ring reads "how many % have been pushed", this ring reads "how many %
      // are free" — two rings of one size in one spot, so each ring must say what it measures.
      var freePct=Math.round(pc(v.free));
      var cArc=zid('capArc'),cLbl=zid('capPct');
      if(cArc){
        if(freePct>=100)cArc.removeAttribute('stroke-dasharray');
        else cArc.setAttribute('stroke-dasharray',(freePct/100*DONUT_C).toFixed(1)+' '+DONUT_C.toFixed(1));
        // Nearly full ⇒ change colour, on the same reading steps as the left ring so the eye learns one kind.
        cArc.style.stroke=freePct<10?'var(--danger)':(freePct<25?'var(--warn)':'var(--success)');
      }
      if(cLbl)cLbl.textContent=freePct+'%';
      zset('capTxt',t('drv.spaceFreeN').replace('{v}',gb(v.free)));
      // The subtitle carries the MEANING of the ring (the old title above the donut made the panel sit 17px off the
      // left panel — the user wants the two rings level). The 'used/total' numbers are in the block below, not repeated.
      zset('capSub',t('drv.spaceH')+' · '+(v.root||''));var cs=zid('capSub');if(cs)cs.title=t('drv.spaceNote');
      var seg=function(w,cls,lbl,val){return '<div class="cap-seg '+cls+'" style="width:'+w+'%" title="'+stdEsc(lbl+': '+val)+'"></div>';};
      box.innerHTML='<div class="cap-bar">'+seg(pc(store),'is-store',t('drv.spaceStore'),gb(store))
        +seg(pc(other),'is-other',t('drv.spaceOther'),gb(other))
        +seg(pc(v.free),'is-free',t('drv.spaceFree'),gb(v.free))+'</div>'
        +'<div class="cap-leg">'
        +'<span><i class="is-store"></i>'+stdEsc(t('drv.spaceStore'))+' <b>'+gb(store)+'</b></span>'
        +'<span><i class="is-other"></i>'+stdEsc(t('drv.spaceOther'))+' <b>'+gb(other)+'</b></span>'
        +'<span><i class="is-free"></i>'+stdEsc(t('drv.spaceFree'))+' <b>'+gb(v.free)+'</b></span>'
        +'</div>'
        +'<div class="muted" style="font-size:11px;margin-top:5px">'+stdEsc(v.root||'')+' · '+stdEsc(t('drv.spaceUsed'))+' '+gb(used)+' / '+gb(v.total)+'</div>'
        +'';
    }).catch(function(){ box.innerHTML='<div class="muted" style="font-size:11.5px">'+stdEsc(t('ph.err'))+'</div>'; });
  }

  function syncScreen(onP2pTab){
    logTick(!!onP2pTab);
    loadChannel();
    if(onP2pTab)stopDriveSpace();   // leaving the Drive tab stops the asking
    else {renderDriveMix();renderDriveSpace();}   // draw only while the Drive tab is open
  }
  window.zSyncScreen=syncScreen;

  // Close the Add machine box: the ✕ button or a backdrop click. ESC is handled by the shared handler (closes the top layer).
  document.addEventListener('click',function(e){
    var t0=e.target; if(!t0||!t0.closest)return;
    if(t0.closest('#addPeerClose')||t0.id==='addPeerDlg'){var d=zid('addPeerDlg');if(d)d.classList.remove('on');}
  });
