// SPLIT FROM app.js 2026-08-06 — global scope (no IIFE), load order declared in app.html.
// A MECHANICAL cut that keeps behaviour; moving functions between files is a later round. See 06_CHANGES.
  // ── Sources: the DELTA after each scan ────────────────────────────────────────
  // The three panels This machine · Sources · Drive stand side by side because they are RELATED (user
  // 2026-07-27). A new total alone cannot be cross-checked: "+20 new messages" in the scan panel
  // must EQUAL the sum of the +N here, and the number Drive is missing. With +N on every lane
  // the user can cross-check the three panels by eye instead of taking the app's word.
  // The lane key = origin/host/source (not the label — a label can repeat across two machines).
  var zScopeCount={},zScopeDelta={};
  function scopeKey(n){var l=n.lane||{};return [l.origin||'',l.host||'',l.source||''].join('|')||('#'+(n.label||''));}
  function scopeSnapshot(nodes){
    var m={};(function walk(list){(list||[]).forEach(function(n){m[scopeKey(n)]=Number(n.messages)||0;walk(n.children);});})(nodes);
    return m;
  }
  /** Pin the mark BEFORE the scan; the delta is computed when the new tree arrives. */
  function scopeMark(){zScopeDelta={};}
  function scopeDiff(nodes){
    var now=scopeSnapshot(nodes),d={};
    for(var k in now){var was=zScopeCount[k];if(was!=null&&now[k]>was)d[k]=now[k]-was;}
    zScopeCount=now;
    // Keep the old delta when this run changed nothing — so the user still sees the number just scanned.
    if(Object.keys(d).length)zScopeDelta=d;
    return zScopeDelta;
  }
  /** The platform of a web source: `chatgpt-web`→`chatgpt`, `claude-cowork`→`claude`. */
  function webPlat(src){return String(src||'').replace(/-(web|cowork)$/,'');}

  // Rows drawn, looked up by lane key — the detail box needs the data of EXACTLY the row just clicked
  // without asking the server again (one look is not worth a network round trip).
  var NODE_BY_KEY={};

  /** One "label: value" line in the detail box. Skipped when there is no value — an empty line
   *  only makes the box longer and says nothing. */
  function detRow(k,v){return v==null||v===''?'':'<div style="display:flex;gap:8px;padding:3px 0"><span class="muted" style="min-width:120px">'+stdEsc(k)+'</span><span>'+stdEsc(String(v))+'</span></div>';}

  /**
   * LINK DETAIL of a source — opened by clicking the badge.
   *
   * This holds what used to be spread right on the row (and broke the line): status, reason,
   * last check, store path. The actions (reconnect / borrow the session) live HERE, not on the
   * row — clicking a badge is to LOOK, DOING is a separate decision with its context in view.
   */
  function openSrcDetail(key){
    var n=NODE_BY_KEY[key];if(!n||!n.conn)return;
    var c=n.conn,web=c.kind==='web';
    var stateTxt=c.linked===false?t('scope.detNotLinked'):(c.linked===null?t('scope.detUnchecked'):t('scope.detLinked'));
    // `loginOnly` needs its OWN sentence here too. Falling into "never pulled" is the right words but the
    // wrong meaning: the reader takes it as "nobody pressed pull" and presses it, while the real reason is that the PULL PATH
    // IS NOT BUILT — pressing it any number of times changes nothing. The badge and the detail box must say THE SAME thing.
    var pullTxt=c.state==='loginOnly'?t('scope.tipLoginOnly'):(c.state==='ok'?t('scope.detPullOk'):(c.state==='fail'?t('scope.detPullFail').replace('{s}',c.status||''):t('scope.webNever')));
    var body='<div style="font-size:12.5px;line-height:1.6">'
      +detRow(t('scope.detSource'),n.label)
      +detRow(t('scope.detKind'),t(web?'scope.detKindWeb':'scope.detKindLocal'))
      +(web&&c.who?detRow(t('scope.detWho'),c.who):'')
      +(web&&c.account?detRow(t('scope.detAccount'),c.account):'')
      +detRow(t('scope.detState'),stateTxt)
      +(web?detRow(t('scope.detPull'),pullTxt):'')
      +(c.at?detRow(t('scope.detLastPull'),String(c.at).slice(0,16).replace('T',' ')):'')
      +(c.staleDays!=null?detRow(t('scope.detStale'),c.staleDays):'')
      +(c.detail?detRow(t('scope.detWhere'),c.detail):'')
      +detRow(t('scope.detMessages'),zN(n.messages||0))
      +(web&&c.linked===false&&c.kids?'<div class="muted" style="margin-top:6px">'+stdEsc(t('scope.detPickAcct').replace('{n}',c.bad||1))+'</div>':'')
      // The cookie cannot be borrowed BECAUSE THE BROWSER IS OPEN — there is something to do, so say it.
      // 🔴 REPLACE EVERY placeholder, not only the first: this sentence holds {b} TWICE ("but {b} is open …
      // Close {b} then …") and JS `.replace('{b}',…)` replaces only the FIRST ⇒ the reader saw
      // the raw text "Close {b}" on screen (measured 2026-09-02).
      // And pick the RIGHT sentence: while the Borrow button is there (a source with only an SSO session) "cannot borrow" is WRONG —
      // it can borrow, it only gets less; the sentence must say to close that browser to get in DIRECTLY.
      +(c.borrowBlocked?'<div class="muted" style="margin-top:6px">'+stdEsc(t(c.canBorrow?'conn.borrowSsoOnly':'conn.borrowBlocked').replace(/\{b\}/g,c.borrowBlocked))+'</div>':'')
      +'</div>';
    // Only an action when there is work: a source linked well makes this box information only. Signing a web slot in again
    // lives on the Accounts page, one card per account with its Reconnect (plan/42 §5.4: one job, one home), so a slot that
    // lost its sign-in points there; a parent row of several slots (`c.kids`) only reports, the card names the slot.
    var act=web&&c.linked===false&&!c.kids;
    zDialog({icon:c.linked===false?'⚠':'🔗',title:t('scope.detTitle'),bodyHtml:body,
      okLabel:act?t('nav.accounts'):t('scope.detClose'),
      onOk:act?function(){var a=document.querySelector('.nav a[data-s="accounts"]');if(a)a.click();}:null});
  }
  document.addEventListener('click',function(e){
    var b=e.target.closest?e.target.closest('[data-srcdet]'):null;if(!b)return;
    e.preventDefault();e.stopPropagation(); // do not let the click fall through to the row's checkbox
    openSrcDetail(b.getAttribute('data-srcdet'));
  });
  /**
   * ONE single badge per source row — user decision 2026-08-28: *"it only shows a badge,
   * never the full text, the text is a popup on the side… clicking it must open the link detail"*.
   *
   * Three rules drawn from exactly three faults of the previous version:
   *  · **ONE sign, not a sentence.** The previous version spread `⚠ session lost — click to reconnect` +
   *    `never pulled` + `no data yet` on one row ⇒ the label "account 2" was pushed and broke
   *    into two lines. All the text moved into `title` (the tooltip).
   *  · **NO ✓ "for show".** A ✓ beside "never pulled" reads as *"all fine"* while
   *    nothing has come in — the user caught exactly this. Now ✓ shows ONLY when connected AND
   *    pulled at least once; connected-but-not-pulled is a neutral `•`.
   *  · **Clicking is to LOOK, not to DO.** The badge opens the detail box; the actions are inside the box.
   */
  function srcBadge(n){
    var c=n.conn;if(!c)return '';
    // The "(unknown)" row is a BUCKET of old unstamped sessions, NOT a connectable account
    // ⇒ it gets no link status (giving it one would invent an identity it does not have).
    if((n.lane||{}).account==='')return '';
    // TWO SIGN SYSTEMS (user decision 2026-08-29), not one shared scale:
    //  · WEB — binary: ✓ green still linked · ⚠ red link lost (click to reconnect). NO "orange".
    //  · LOCAL this machine: ✓ the store is still on disk · ⚠ the store existed and is gone.
    //  · LOCAL another machine (`remote`): its disk cannot be read, judged by "does data still flow in" —
    //    ✓ green has messages ≤30 days · ✓ GREY the machine stopped/moved (an archive, nothing to do).
    //  · A PARENT row (source · machine) is built from its children: `bad/kids` children at ⚠ ⇒ the parent is ⚠.
    var mark,cls,tip,RETIRED=30;
    if(c.kids&&c.bad){ mark='⚠'; cls='scope-bad'; tip=t('scope.tipAggBad').replace('{n}',c.bad).replace('{m}',c.kids); }
    else if(c.linked===false){ mark='⚠'; cls='scope-bad'; tip=t(c.kind==='web'?'scope.tipNeedLogin':'scope.tipStoreGone'); }
    else if(c.linked===null){ mark='•'; cls='scope-dim'; tip=t('scope.tipNeverChecked'); }
    else if(c.remote){
      if(c.staleDays!=null&&c.staleDays>=RETIRED){ mark='✓'; cls='scope-dim'; tip=t('scope.tipRemoteRetired').replace('{d}',c.staleDays); }
      else { mark='✓'; cls='conn-ok'; tip=t('scope.tipRemoteFresh').replace('{d}',c.staleDays==null?'?':c.staleDays); }
    }
    else if(c.kind==='local'){ mark='✓'; cls='conn-ok'; tip=t(c.kids?'scope.tipAggOk':'scope.tipStoreOk'); }
    // The CONNECT-ONLY platform class (`plan/07 §17`): sign-in DONE, the pull path not built. Connected ⇒ ✓, but
    // the tooltip says plainly that nothing can be pulled yet — a ✓ silent on that half would promise falsely the other way.
    else if(c.state==='loginOnly'){ mark='✓'; cls='conn-ok'; tip=t('scope.tipLoginOnly'); }
    else if(c.state==='fail'){ mark='⚠'; cls='scope-bad'; tip=t('scope.tipPullFailed').replace('{s}',c.status||''); }
    else { mark='✓'; cls='conn-ok'; tip=t(c.kids?'scope.tipAggOk':'scope.tipOk'); }
    return '<button class="zbadge '+cls+'" data-srcdet="'+stdEsc(n.key)+'" title="'+stdEsc(tip)+'">'+mark+'</button> ';
  }
  // The newest /connections rows: the sign-in flow (data-conn / data-addacct) waits on them. Adding and signing in web
  // accounts happens on the Accounts page; the Sources list only shows (the person 13/12).
  var CONN_ROWS=[];

  // the legend popover (? beside the panel title) opens through the app's one popover mechanism (chrome.js, data-zpop)

  // Groups folded: {laneKey:1}. Remembered across sessions; a wrong shape counts as nothing folded.
  var FOLD={};try{FOLD=JSON.parse(localStorage.getItem('zemory.scopeFold')||'{}')||{};}catch(x){FOLD={};}
  function foldSet(key,on){if(on)FOLD[key]=1;else delete FOLD[key];try{localStorage.setItem('zemory.scopeFold',JSON.stringify(FOLD));}catch(x){}}
  document.addEventListener('click',function(e){
    var f=e.target.closest?e.target.closest('[data-fold]'):null;if(!f)return;
    if(e.target.closest('.zscope')||e.target.closest('.zbadge'))return; // the checkbox/badge has its own job
    var key=f.getAttribute('data-fold'),kids=document.querySelector('.scope-kids[data-kids="'+key.replace(/"/g,'\\"')+'"]');if(!kids)return;
    var fold=!kids.hidden;kids.hidden=fold;foldSet(key,fold);
    var btn=document.querySelector('.zcaret[data-fold="'+key.replace(/"/g,'\\"')+'"]');
    if(btn){btn.textContent=fold?'▸':'▾';btn.setAttribute('aria-expanded',fold?'false':'true');btn.title=t(fold?'scope.expand':'scope.collapse');}
  });
  function webLine(n){var k=0;(n.children||[]).forEach(function(s){k+=(s.children||[]).length||1;});return '<div class="set-row" style="padding:5px 0 5px 2px;border:0"><span class="nm" style="font-size:12px"><span class="zcaret zcaret-empty"></span>'+stdEsc(n.label)+' <a data-goto="accounts" style="cursor:pointer;font-size:11px;margin-left:6px">'+stdEsc(t('src.webOnAccounts').replace('{n}',zN(k)))+'</a></span><span class="scope-n"><span class="muted">'+zN(n.messages)+'</span></span></div>';} function renderScope(nodes){ // webLine: the Web chat branch as ONE line - accounts, messages, a link to the Accounts page
    if(!nodes||!nodes.length)return '<div class="muted">none</div>';
    var dl=scopeDiff(nodes);
    function walk(n,dep){
      var web=(n.lane||{}).origin==='web',checked=!n.effectiveExcluded,dis=(n.effectiveExcluded&&!n.excluded)||web; if(web&&dep===0)return webLine(n); // web chat: one line here, its accounts on the Accounts page (the person 13/12)
      var dv=dl[scopeKey(n)],badge=dv?'<span class="scope-d" title="'+stdEsc(t('scope.justScanned'))+'">+'+zN(dv)+'</span>':'';
      // A source zemory SUPPORTS that has loaded nothing yet: still shown, saying plainly there is no data and
      // pointing at the load command. Hiding it is a loop — to have data you must tick it,
      // to tick it you must have data (user 2026-07-27).
      // NO more text badge "no data yet" (user 2026-08-28: *"seeing 0 is enough, why the hell
      // show text"*). The number 0 already says it; the load hint moved into the tooltip
      // of that very number — text is a side layer, shown on hover, taking no room on the row.
      var cntTip=n.empty?' title="'+stdEsc(t('scope.noData')+' — '+t('scope.howTo'))+'"':'';
      // HEALTH of a ticked web source. This row used to have only the checkbox + message count, so a source
      // that stopped coming in 24 days ago looked exactly like a running one — the user caught exactly this ("always green
      // and says nothing"). Rule: ticked but cannot be pulled MUST be reported, and clickable to reconnect.
      if(n.conn)badge=srcBadge(n)+badge;
      NODE_BY_KEY[n.key]=n; // so the detail box looks up the row just clicked without asking the server
      // The NAME OF THE ACCOUNT connected is written RIGHT after the label (user decision 2026-08-28: *"a linked web
      // account shows that account right there"*) — identity is shown, only the STATUS goes into the badge/tooltip.
      // An account row already TAKES its name as the label ⇒ the name is not repeated after the dot.
      var who=(n.conn&&n.conn.who&&n.conn.who!==n.label)?' <span class="muted" style="font-size:10.5px">· '+stdEsc(n.conn.who)+'</span>':'';
      // FOLD BY GROUP (user 2026-08-29): a row with children carries an arrow ▾/▸; clicking the arrow or
      // the row name folds/unfolds; the checkbox stays a checkbox. The state is remembered across sessions (localStorage).
      var hasKids=!!(n.children&&n.children.length),folded=hasKids&&FOLD[n.key]===1;
      var caret=hasKids
        ?'<button type="button" class="zcaret" data-fold="'+stdEsc(n.key)+'" aria-expanded="'+(folded?'false':'true')+'" title="'+stdEsc(t(folded?'scope.expand':'scope.collapse'))+'">'+(folded?'▸':'▾')+'</button>'
        :'<span class="zcaret zcaret-empty"></span>';
      var nameAttr=hasKids?' data-fold="'+stdEsc(n.key)+'" style="cursor:pointer"':'';
      var h='<div class="set-row" style="padding:5px 0 5px '+(dep*14+2)+'px;border:0"><span class="nm" style="font-size:12px">'+caret+'<input type="checkbox" class="zscope"'+(checked?' checked':'')+(dis?' disabled':'')+' data-lane="'+stdEsc(JSON.stringify(n.lane||{}))+'"'+' style="margin-right:7px;vertical-align:-2px"> <span'+nameAttr+'>'+stdEsc(n.label)+'</span>'+who+'</span><span class="scope-n">'+badge+'<span class="muted"'+cntTip+'>'+zN(n.messages)+'</span></span></div>';
      if(hasKids){h+='<div class="scope-kids"'+(folded?' hidden':'')+' data-kids="'+stdEsc(n.key)+'">';(n.children||[]).forEach(function(c){h+=walk(c,dep+1);});h+='</div>';}
      return h;
    }
    return nodes.map(function(n){return walk(n,0);}).join('');
  }
  document.addEventListener('change',function(e){
    var c=e.target.closest?e.target.closest('.zscope'):null;if(!c)return;
    var lane={};try{lane=JSON.parse(c.getAttribute('data-lane')||'{}');}catch(x){}
    var q=new URLSearchParams();if(lane.origin)q.set('origin',lane.origin);if(lane.host)q.set('host',lane.host);if(lane.source)q.set('source',lane.source);q.set('on',c.checked?'0':'1');
    fetch('/set-scope-exclude?'+q.toString(),{method:'POST'}).then(function(){zGet('/memory-status?fresh=1').then(renderMem);});
  });
  // ── TEMPLATE SET BADGE — ONE source for every surface (§F0b: one function, one shape, one CSS set).
  // Each template set has ONE COLOUR (user decision 2026-09-18); the palette has a spot to look at right on the Projects screen, so it
  // never becomes a secret code. `adapt` is an axis APART from `profile` — an ADAPT repo is still app or
  // non-app — but the card names the MOST SPECIFIC class, since that is what changes the way of working.
  function projKind(p){return p&&p.adapt?'adapt':(p&&p.profile==='non-app'?'non':(p&&p.profile?'app':''));}
  // The project's role ↔ the TEMPLATE SET it was poured from. These three lines mirror `templateDir` on the backend —
  // the colour follows the SET NUMBER so the project card and the template Info table never disagree in colour (§F0b).
  var KIND_BUNDLE={app:'05_app',non:'03_nonapp',adapt:'04_adapt'};
  function tplClass(dir){var m=/^(\d+)_/.exec(String(dir||''));return m?'tpl-'+Number(m[1]):'';}
  function projBadge(p,extra){
    var k=projKind(p);if(!k)return '';
    var txt=k==='adapt'?'ADAPT':(k==='non'?'NON-APP':'APP');
    return '<span class="ptype '+(extra||'')+' '+tplClass(KIND_BUNDLE[k])+'" title="'+stdEsc(t('proj.kind.'+k))+'">'+txt+'</span>';
  }
  // The table lists EVERY template set READ FROM DISK (`/standard-bundles`), not three typed lines — the disk has 5 sets and
  // a table listing 3 says too little (user 2026-09-18: *"there are 5 sets"*). Adding a set to
  // `docs_template/` makes it show here at once.
  var tplBundles=null;
  function bundleTag(b){
    // Short label: a set that is the role of a project uses the very word on the project card, the rest the set number.
    for(var k in KIND_BUNDLE)if(KIND_BUNDLE[k]===b.dir)return k==='adapt'?'ADAPT':(k==='non'?'NON-APP':'APP');
    return b.kind==='kit'?t('harness.kKitShort'):b.dir.replace(/^\d+_/,'').toUpperCase();
  }
  function bundleDesc(b){
    for(var k in KIND_BUNDLE)if(KIND_BUNDLE[k]===b.dir)return t('proj.kind.'+k);
    return t(b.kind==='kit'?'proj.kind.kit':'proj.kind.other');
  }
  function projLegendRender(){
    var body=zid('projLegendBody');if(!body)return;
    var list=tplBundles||[];
    if(!list.length){body.innerHTML='<div class="muted">'+t('harness.noBundle')+'</div>';return;}
    body.innerHTML=list.map(function(b){
      return '<div class="lgd-row"><span class="ptype '+tplClass(b.dir)+'">'+stdEsc(bundleTag(b))+'</span>'
        +'<div><div class="lgd-t">'+stdEsc(b.dir)+'</div>'
        +'<div class="muted" style="font-size:11.5px">'+stdEsc(bundleDesc(b))+'</div></div></div>';
    }).join('');
  }
  function projLegendOpen(){
    var d=zid('projLegendDlg');if(!d)return;
    d.classList.add('on');
    projLegendRender();
    if(tplBundles)return;
    zGet('/standard-bundles').then(function(r){tplBundles=(r&&r.bundles)||[];projLegendRender();}).catch(function(){});
  }
  document.addEventListener('click',function(e){
    if(e.target&&e.target.id==='projLegendBtn'){projLegendOpen();return;}
    if(e.target&&e.target.id==='projLegendClose'){var d=zid('projLegendDlg');if(d)d.classList.remove('on');}
  });
  function renderHomeProjects(cap){
    var box=zid('homeProjects');if(!box)return;
    var linked=new Set(((Z.status&&Z.status.knownProjects)||[]).map(function(k){return String(k.root||'').toLowerCase();}));
    // No row cap: `.card-b` is `overflow-y:auto; flex:1` inside a `grow` grid, so the panel height
    // already follows the window. A fixed slice(0,6) left half the card empty when maximised and
    // hid 11 of the 17 linked projects (user 2026-09-07). Render every eligible project and let the
    // panel decide how many are on screen; "See all →" still leads to the full grid.
    var ps=(cap.projects||[]).filter(function(p){return p.host===cap.localHost&&linked.has(String(p.path).toLowerCase());});
    if(!ps.length){box.innerHTML='<div class="muted">'+t('home.noProjects')+'</div>';return;}
    box.innerHTML=ps.map(function(p){var pbi=p.profile==='non-app';return '<div class="row" data-open-proj="'+stdEsc(p.path)+'" style="cursor:pointer"><div class="l"><div class="ico">'+stdEsc((((zProjName(p.path)||'?')+'').charAt(0)||'?').toUpperCase())+'</div><div><div class="nm">'+stdEsc(zProjName(p.path))+'</div><div class="meta">'+(pbi?'Non-app':'App')+' · '+zN(p.sessions)+' sessions · '+zN(p.messages)+' msg</div></div></div><span class="meta">'+(p.last?String(p.last).slice(0,10):'')+'</span></div>';}).join('');
  }
  function renderProjGrid(cap){
    var box=zid('projGrid');if(!box)return;
    var linked=new Set(((Z.status&&Z.status.knownProjects)||[]).map(function(k){return String(k.root||'').toLowerCase();}));
    var pinMap={};((Z.status&&Z.status.knownProjects)||[]).forEach(function(k){pinMap[String(k.root||'').toLowerCase()]=k;});
    var all=(cap.projects||[]).filter(function(p){return p.host===cap.localHost&&linked.has(String(p.path).toLowerCase());});
    var appN=all.filter(function(p){return p.profile!=='non-app';}).length,nonN=all.length-appN;
    // Filter: search text (name OR path) + type (App/Non-app). Sort picker below.
    var q=(zid('pjSearch')&&zid('pjSearch').value.trim().toLowerCase())||'';
    var ty=(zid('pjType')&&zid('pjType').value)||'';
    var so=(zid('pjSort')&&zid('pjSort').value)||'manual';
    var ps=all.filter(function(p){var pbi=p.profile==='non-app';
      if(ty==='app'&&pbi)return false;if(ty==='non'&&!pbi)return false;
      if(q&&zProjName(p.path).toLowerCase().indexOf(q)<0&&String(p.path).toLowerCase().indexOf(q)<0)return false;
      return true;});
    zset('projCount',((q||ty)?(ps.length+'/'+all.length):all.length)+' '+t('proj.count')+' · '+appN+' App · '+nonN+' Non-app ('+t('proj.thisMachine')+')');
    if(!all.length){box.innerHTML='<div class="muted">'+t('proj.noneLinked')+'</div>';return;}
    if(!ps.length){box.innerHTML='<div class="muted">'+t('proj.noMatch')+'</div>';return;}
    // zemory's own home (`locked`) STANDS FIRST ABSOLUTELY, then the pinned group; within a group:
    // 'manual' = drag-and-drop order (localStorage), the rest by the chosen criterion (name · most sessions ·
    // latest update). `locked` comes before `pinned` because a HARD pin is a class of its own, not "pinned
    // earlier": without this half, pinning one more project lets the sort criterion push zemory away
    // (user 2026-09-17: *"pinning another project then clicking again makes it jump order"*). The backend already sorts
    // right in `listKnownProjects`, but this surface SORTS AGAIN — so it must keep the same invariant.
    var ord=[];try{ord=JSON.parse(localStorage.getItem('zProjOrder')||'[]');}catch(_){}
    function oi(p){var i=ord.indexOf(String(p.path).toLowerCase());return i<0?1e9:i;}
    ps.sort(function(a,b){var ka=pinMap[String(a.path).toLowerCase()]||{},kb=pinMap[String(b.path).toLowerCase()]||{};
      var la=!!ka.locked,lb=!!kb.locked;if(la!==lb)return la?-1:1;
      var pa=!!ka.pinned,pb=!!kb.pinned;if(pa!==pb)return pa?-1:1;
      if(so==='name')return zProjName(a.path).localeCompare(zProjName(b.path));
      if(so==='sessions')return (b.sessions||0)-(a.sessions||0);
      if(so==='recent')return String(b.last||'').localeCompare(String(a.last||''));
      return oi(a)-oi(b);});
    box.innerHTML=ps.map(function(p){
      var km=pinMap[String(p.path).toLowerCase()]||{},pinned=!!km.pinned,root=km.root||p.path;
      // zemory's own home: a HARD pin, the pin button LOCKED (user decision 2026-09-17). The backend already blocks it in
      // `pinProject`; the disabled button only tells the user honestly that clicking changes nothing.
      var lock=!!km.locked;
      // The "stale standard" mark on the RIGHT card — the same source as the orange dot on the rail (`/harness-updates`, kept in Z.updStale).
      var us=(Z.updStale||[]).find(function(x){return String(x.root||'').toLowerCase()===String(root).toLowerCase();});
      var old=us?'<span class="ptype is-old" title="'+stdEsc(t('proj.stdOldTip').replace('{m}',us.missing||0).replace('{g}',us.guardStale||0))+'">'+stdEsc(t('proj.stdOld'))+'</span>':'';
      // The "newly dead path" mark on the RIGHT card — the same source as the rail chip (Z.updDead from /harness-updates, plan/21 §2.3).
      var dp=(Z.updDead||[]).find(function(x){return String(x.root||'').toLowerCase()===String(root).toLowerCase();});
      var deadB=dp?'<span class="ptype is-old" title="'+stdEsc(t('proj.deadOldTip').replace('{n}',dp.newlyDead).replace('{s}',(dp.sample||[]).join(' · ')))+'">'+stdEsc(t('proj.deadOld').replace('{n}',dp.newlyDead))+'</span>':'';
      return '<div class="proj-card'+(pinned?' pinned':'')+((us||dp)?' is-old':'')+'" draggable="'+(so==='manual'?'true':'false')+'" data-prof="'+(p.profile||'')+'" data-open-proj="'+stdEsc(p.path)+'">'
        // The first-letter tile is REMOVED (user 2026-09-18: *"the extra thing is that logo taking the first letter of the project
        // name"*) — it cost 34px and said nothing: a `D` in front of four `Dept_*` projects tells
        // none apart. The class badge does NOT take that tile's place (alone beside the name it looks
        // heavy and pushes the name in) but sits AT THE START OF THE SESSION COUNT LINE — on the line with facts of its kind,
        // the usual reading of "name on top, facts below".
        +'<div class="ph">'
        +'<div class="pnm"><div class="nm">'+stdEsc(zProjName(p.path))+'</div><div class="muted" style="font-size:11px">'+projBadge(p,'pinline')+zN(p.sessions)+' sessions</div></div>'
        +'<div class="acts"><button data-open-detail data-root="'+stdEsc(root)+'" data-prof="'+(p.profile||'')+'" title="'+t('pj.open')+'">↗</button><button class="'+(pinned?'on':'')+(lock?' locked':'')+'"'+(lock?' disabled':' data-pin')+' data-root="'+stdEsc(root)+'" data-on="'+(pinned?'0':'1')+'" title="'+stdEsc(lock?t('src.pinLocked'):t('src.pin'))+'">📌</button><button data-forget data-root="'+stdEsc(root)+'" title="'+t('src.remove')+'">✕</button></div></div>'
        // Line 2 gathers ALL the status badges, side by side (user decision 2026-09-17: "things that relate
        // to each other stand next to each other"). Line 1 holds only [icon][name][3 buttons] so the buttons are never
        // pushed down by a badge — they stay in the top right corner however narrow the card gets.
        +'<div class="pbadges">'+old+deadB+'</div>'
        +'<div class="pmeta"><span>'+zN(p.messages)+' msg</span><span title="'+stdEsc(t('proj.aiSrcTip'))+'">'+zN(p.agents)+' '+t('proj.aiSrc')+'</span><span>'+t('src.updated')+(p.last?String(p.last).slice(0,10):'—')+'</span>'+(typeof agCount==='function'&&agCount(root)?'<span class="agn">✦ '+agCount(root)+' '+t('ag.count')+'</span>':'')+'</div></div>'; // the card says how many agents; the Agents tab lists them (16/12)
    }).join('');
  }
  document.addEventListener('click',function(e){
    if(!e.target.closest)return;
    var pin=e.target.closest('[data-pin]'),fg=e.target.closest('[data-forget]');
    if(pin){e.stopPropagation();zPost('/pin-project?root='+encodeURIComponent(pin.dataset.root)+'&on='+pin.dataset.on).then(function(r){if(r&&r.knownProjects&&Z.status)Z.status.knownProjects=r.knownProjects;
      // Redraw the grid AT ONCE from the data just received, DO NOT wait for /memory-status: that call measured 7–74 s
      // cold, so the user pressed pin and sat watching a card that did not change (user 2026-09-17: "there is a pin
      // bar but nothing changes"). The POST already returned the new `knownProjects` — enough to draw it right.
      pjRerender();zGet('/memory-status').then(renderMem);});return;}
    if(fg){e.stopPropagation();var fr=fg.dataset.root;zConfirm({title:t('rm.title'),body:t('rm.body')+'\n'+fr,okLabel:t('rm.ok'),danger:true,onOk:function(){zPost('/forget-project?root='+encodeURIComponent(fr)).then(function(r){if(r&&r.knownProjects&&Z.status)Z.status.knownProjects=r.knownProjects;zGet('/memory-status').then(renderMem);});}});return;}
    var op=e.target.closest('[data-open-proj]');if(op&&!op.closest('.proj-card')){go('projects');}
  });
  // Drag and drop to reorder the project cards (within a group; pinned cards always stand first).
  var zdrag=null;
  function pcard(e){return e.target.closest?e.target.closest('#projGrid .proj-card'):null;}
  document.addEventListener('dragstart',function(e){var c=pcard(e);if(!c)return;zdrag=String(c.dataset.openProj);c.classList.add('dragging');try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',zdrag);}catch(_){}});
  document.addEventListener('dragend',function(){zdrag=null;document.querySelectorAll('#projGrid .proj-card').forEach(function(x){x.classList.remove('dragging','dropzone');});});
  document.addEventListener('dragover',function(e){if(!zdrag)return;var c=pcard(e);if(!c)return;e.preventDefault();});
  document.addEventListener('dragenter',function(e){if(!zdrag)return;var c=pcard(e);if(c&&String(c.dataset.openProj)!==zdrag)c.classList.add('dropzone');});
  document.addEventListener('dragleave',function(e){var c=pcard(e);if(c)c.classList.remove('dropzone');});
  document.addEventListener('drop',function(e){if(!zdrag)return;var c=pcard(e);if(!c)return;e.preventDefault();var tgt=String(c.dataset.openProj),src=zdrag;zdrag=null;if(tgt===src)return;
    var seq=[].slice.call(document.querySelectorAll('#projGrid .proj-card')).map(function(x){return String(x.dataset.openProj);}).filter(function(x){return x!==src;});
    seq.splice(seq.indexOf(tgt),0,src);
    localStorage.setItem('zProjOrder',JSON.stringify(seq.map(function(x){return x.toLowerCase();})));
    renderProjGrid((Z.mem&&Z.mem.coverage)||{});
  });
  // Projects filter/search/sort — re-render the grid live; type+sort persisted.
  function pjRerender(){renderProjGrid((Z.mem&&Z.mem.coverage)||{});if(typeof agDraw==='function')agDraw();} // the Org chart reads the same memory figures
  document.addEventListener('input',function(e){if(e.target&&e.target.id==='pjSearch')pjRerender();});
  document.addEventListener('change',function(e){if(e.target&&(e.target.id==='pjType'||e.target.id==='pjSort')){try{localStorage.setItem('zemory.'+e.target.id,e.target.value);}catch(_){}pjRerender();}});
  (function(){try{var pt=localStorage.getItem('zemory.pjType');if(pt&&zid('pjType'))zid('pjType').value=pt;var pss=localStorage.getItem('zemory.pjSort');if(pss&&zid('pjSort'))zid('pjSort').value=pss;}catch(_){}})();
  /** Turns the RUNNING state (spinning dot) on/off for one status line — shared by
   *  both Scan and Sync, one mechanism, not one kind per place. */
  function zrun(id,on){var e=zid(id);if(e)e.classList.toggle('run',!!on);}
  function renderStatus(s){Z.status=s||{};}
  // ── With web chat: summary + ASKING FOR SIGN-IN ──────────────────────────────────
  // The web scan runs NON-interactively on the server side (holding an HTTP request open to wait for the user
  // to sign in would hang the daemon), so the server only OPENS the sign-in window and returns 'need-login'.
  // A broken platform shows in the LINKS table below Sources, it does NOT pop up a dialog to ask.
  function webTail(rows){
    if(!rows||!rows.length)return '';
    var got=0;
    rows.forEach(function(w){got+=(w.pulled||0);});
    return ' · '+t('scan.web').replace('{n}',zN(got));
  }
  /**
   * The explanation of one Links line, assembled HERE in the language that is on.
   *
   * The backend sends `detailCode`+`detailArgs` (a code + arguments) BESIDE `detail` — since `detail` is
   * a Vietnamese sentence assembled on the server, with `lang=en` this table would still be Vietnamese. With a code
   * use the code; without one (an old server) fall back to `detail` as before, so nothing breaks.
   */
  function connDetail(r){
    if(!r||!r.detailCode)return r&&r.detail||'';
    var a=r.detailArgs||{};
    if(r.detailCode==='neverChecked')return t('conn.unknown');
    if(r.detailCode==='storePath')return a.path||'';
    if(r.detailCode==='storeGone')return t('conn.storeGone').replace('{path}',a.path||'');
    if(r.detailCode==='noStore')return t('conn.noStore');
    // CONNECTION LOST: state the action required. The auto-pull loop has stopped using this slot (the machine may not open a
    // sign-in window by itself — user ruling 2026-09-02), so the only road left is a PERSON clicking.
    if(r.detailCode==='needLogin')return t('conn.needLogin').replace('{ago}',a.at?relTime(a.at).big:'');
    if(r.detailCode==='lastChecked'){
      // Uses the home page's own relTime() ⇒ "7 giờ trước"/"7 h ago" follows the language, and
      // does NOT breed a second way of computing relative time.
      var when=a.at?relTime(a.at).big:'';
      return t('conn.lastChecked').replace('{ago}',when)+(a.who?' · '+a.who:'');
    }
    return r.detail||'';
  }
  /**
   * The "Links" block was REMOVED 2026-08-28 — the status is now a badge on THE source row itself
   * (`srcBadge`), clicking it opens the detail box. This function is NOT deleted because four flows still call it after the
   * status changes (reconnect · borrow a session · add an account · scan done); making it a mute function
   * would leave the badge frozen after every action — exactly the silent failure `02_RULES` forbids.
   *
   * It now REFRESHES THE TREE through `/sync-pulse` — the CHEAP path returning exactly the two things a sign-in changes
   * (`scopeTree` + `drive`). It still takes `d` so `connPoll` uses `d.rows` to judge "who is still waiting".
   *
   * 🔴 Before 2026-09-11 this function called `/memory-status?fresh=1`, and that was three faults stacked:
   *  · **8× as costly** — measured the same day: `/sync-pulse` 7.9–12.5 s · `/connections` 3.3 s ·
   *    `/memory-status?fresh=1` ~60 s (forcing the whole figures table to be recomputed, which a sign-in
   *    never touches);
   *  · **`fresh=1` CLEARS THE CACHE** ⇒ every tree refresh also killed the figures table just computed;
   *  · **`connPoll` called it every 5 SECONDS** for the 15 minutes of watching a sign-in ⇒ dozens of full-table
   *    runs stacked on each other, and the user read it as *"signed in but the app does not notice, needs F5"*.
   *    Plus a waste at app start: `zboot` called `/memory-status` then `loadConn()` fired AT ONCE a
   *    second `fresh=1` — two full runs, the later one clearing the cache of the first.
   */
  function renderConn(){
    return zGet('/sync-pulse').then(function(d){
      if(d&&d.drive)renderDriveDonut(d.drive);
      var sc=zid('mScope');if(sc&&d&&d.scopeTree)sc.innerHTML=renderScope(d.scopeTree); // renderScope updates WEB_TREE itself
    }).catch(function(){});
  }
  // KEEP the `/connections` rows just fetched: since 2026-09-11 the "＋ Add source" box is built from them (the
  // discovery surface = every platform zemory supports). The old version threw `d` away since `renderConn` did not need it — but when
  // the first load is the ONLY path calling `/connections`, throwing it away left the Add box empty.
  function loadConn(){return zGet('/connections').then(function(d){CONN_ROWS=(d&&d.rows)||CONN_ROWS;return renderConn(d);}).catch(function(){});}
  // After Link is clicked, the sign-in window opens — and once the user signs in
  // NOBODY checked again, the table stayed at ⚠. So WAIT here: ask again every 5s (a
  // cheap ask, no extra window) for at most 3 minutes, and pull at once when sign-in works.
  var connWait=null;
  /** Wait on EVERY platform still broken, not only the one just clicked: the user may sign in in the window
   *  of another platform already open — that row used to stay at ⚠ though signed in. */
  function connPoll(left){
    if(left<=0)return;
    connWait=setTimeout(function(){
      zGet('/connections').then(function(d){
        renderConn(d);
        var pend=(d&&d.rows||[]).filter(function(x){return x.kind==='web'&&!x.connected;});
        var fresh=(d&&d.rows||[]).filter(function(x){return x.kind==='web'&&x.connected&&connPending[x.platform];});
        // Signed in: the DAEMON already took it and is pulling (it watches this slot after `need-login`) — the UI only
        // reports + redraws. The previous version had the UI fire `/connect` to pull: it overlapped the daemon's run, and
        // only ran while the app window was open.
        fresh.forEach(function(x){
          delete connPending[x.platform];
          zToast(t('conn.done').replace('{p}',x.platform));
        });
        CONN_ROWS=(d&&d.rows)||CONN_ROWS;
        if(pend.length)connPoll(left-1);
      }).catch(function(){connPoll(left-1);});
    },5000);
  }
  // Docker (plan/30 §3h): the sign-in window opens on the container's virtual display, so the daemon names the page that
  // shows it (`loginView`). A tab opened after a fetch can be blocked as a popup; then a link the user clicks opens it.
  function openSignInView(r){
    if(!r||!r.loginView)return;
    if(window.open(r.loginView,'zemory-signin'))return;
    var box=zid('zToasts');if(!box)return;
    var a=document.createElement('a');a.className='ztoast on';a.href=r.loginView;a.target='zemory-signin';a.rel='noopener';
    a.textContent=t('conn.view');a.addEventListener('click',function(){setTimeout(function(){if(a.parentNode)a.parentNode.removeChild(a);},0);});
    box.appendChild(a);
  }
  var connPending={};
  // Add an ACCOUNT for a platform: open a new profile to sign in another account, NOT touching
  // the account in place. Conversations belong to accounts, so this is the only way to get
  // the second account's conversations without signing out of the first.
  document.addEventListener('click',function(e){
    var a=e.target.closest?e.target.closest('[data-addacct]'):null;if(!a)return;
    var p=a.dataset.addacct,o=a.textContent;
    a.textContent='…';a.disabled=true;
    zPost('/add-account?platform='+encodeURIComponent(p)).then(function(r){
      renderConn(r);
      if(r&&r.ok===false){zToast('✗ '+(r.error||''));return;}
      openSignInView(r);
      zToast(t('conn.acctAdded').replace('{n}',(r&&r.account)||'?'));
      connPending[p]=true;connPoll(36);
    }).catch(function(){a.textContent=o;a.disabled=false;});
  });
  document.addEventListener('click',function(e){
    var c=e.target.closest?e.target.closest('[data-conn]'):null;if(!c)return;
    var p=c.dataset.conn,acct=c.dataset.acct||'main';
    if(connWait)clearTimeout(connWait);
    c.textContent=t('conn.linking');c.disabled=true;
    connPending[p]=true; // so the UI shows a toast once the daemon reports connected — the previous version forgot to set it on this path
    zPost('/connect?platform='+encodeURIComponent(p)+'&account='+encodeURIComponent(acct)).then(function(r){
      CONN_ROWS=(r&&r.rows)||CONN_ROWS;
      renderConn(r);
      if(r&&r.ok===false)zToast('✗ '+(r.error||''));
      openSignInView(r);
      zGet('/memory-status?fresh=1').then(renderMem);
      var row=(r&&r.rows||[]).filter(function(x){return x.platform===p&&(x.account||'main')===acct;})[0];
      if(row&&row.connected)delete connPending[p];
      if(row&&!row.connected){
        // Still not in ⇒ the sign-in window is open, start waiting.
        var b=document.querySelector('[data-conn="'+p+'"]');
        if(b){b.textContent=t('conn.waiting');b.disabled=true;}
        // The previous version called `connPoll(p,36)`: the first argument was a STRING ⇒ `left-1` = NaN ⇒ `NaN<=0`
        // never true ⇒ asked `/connections` every 5 s FOREVER, each one a CDP probe.
        connPoll(180); // 15 minutes — matching how long the daemon watches the slot (LOGIN_WATCH_MS)
      }
    }).catch(function(){loadConn();});
  });
  function setTog(name,on){document.querySelectorAll('[data-auto="'+name+'"]').forEach(function(t){t.classList.toggle('on',!!on);});}
  // `realtime` shows the TRUTH (`realtimeWired` = the hook is in the host's settings), not
  // the config flag: the two can differ (the user edits settings.json by hand, or the machine has no Claude
  // Code), and a switch lit while nothing runs is an empty promise.
  // Summary of the auto-sync schedule beside the switch ("every 30 minutes" · "at 12:00 · 18:00").
  function asFmt(m){return m%60===0?t('as.hour').replace('{n}',m/60):t('as.min').replace('{n}',m);}
  // THE AUTO-SYNC SCHEDULE — drawn RIGHT in place, no dialog (user 2026-09-17: *"the sync schedule… bring it back
  // to this spot, no dialog box any more"*). A dialog makes people open it, read, press Save, close —
  // three steps for a thing with only two choices. Drawn in place, A CHANGE APPLIES, there is no Save button to forget.
  function renderAsInline(){
    var box=zid('asInline'); if(!box)return;
    var s=(Z.auto&&Z.auto.autosyncSchedule)||{mode:'interval',everyMin:30,times:[]};
    var evs=[15,30,60,120,180,360,720],hours=[];for(var h=0;h<24;h++)hours.push((h<10?'0':'')+h+':00');
    var isT=s.mode==='times';
    box.innerHTML='<div style="font-size:12.5px;display:flex;flex-direction:column;gap:8px">'
      +'<label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="radio" name="asMode" value="interval"'+(isT?'':' checked')+'> '+stdEsc(t('as.modeInterval'))
      +' <select id="asEvery" class="rsel">'+evs.map(function(m){return '<option value="'+m+'"'+(Number(s.everyMin)===m?' selected':'')+'>'+stdEsc(asFmt(m))+'</option>';}).join('')+'</select></label>'
      +'<label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="radio" name="asMode" value="times"'+(isT?' checked':'')+'> '+stdEsc(t('as.modeTimes'))+'</label>'
      +'<div id="asTimes" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(62px,1fr));gap:4px 10px;padding-left:24px;font-size:11.5px">'
      +hours.map(function(hh){return '<label style="display:flex;gap:4px;align-items:center;cursor:pointer"><input type="checkbox" class="asT" value="'+hh+'"'+((s.times||[]).indexOf(hh)>=0?' checked':'')+'> '+hh+'</label>';}).join('')
      +'</div>'
      +'</div>';
    asTimesDim();
  }
  // With "every interval" chosen the hour grid means nothing ⇒ dim it, do not let it look as if it works.
  function asTimesDim(){
    var t2=zid('asTimes'); if(!t2)return;
    var isT=(document.querySelector('input[name=asMode]:checked')||{}).value==='times';
    t2.style.opacity=isT?'1':'.45';
    t2.querySelectorAll('input').forEach(function(c){c.disabled=!isT;});
  }
  function asSave(){
    var mode=(document.querySelector('input[name=asMode]:checked')||{}).value||'interval';
    var every=(zid('asEvery')||{}).value||'30';
    var times=Array.prototype.slice.call(document.querySelectorAll('.asT:checked')).map(function(c){return c.value;});
    zPost('/set-autosync-schedule?mode='+mode+'&every='+encodeURIComponent(every)+'&times='+encodeURIComponent(times.join(',')))
      .then(function(){return zGet('/automation');}).then(renderAuto).catch(function(){});
  }
  document.addEventListener('change',function(e){
    if(!e.target.closest||!e.target.closest('#asInline'))return;
    asTimesDim();
    asSave();
  });
  // THE INSTALL INVITATION — shown ONCE, the first time the app window opens (user decision 2026-09-15: "the install must ask right away").
  // Why here and not only in the CLI: the install command is usually run by an agent/CI, nobody types — a prompt waiting on
  // stdin there hangs the session. The app window is the moment a person is SURELY sitting at the machine.
  // Closing the box any way (Create · Skip · ESC) stamps "asked": inviting again at every app start is a nuisance,
  // and the switch stays in ⚙ for anyone who changes their mind.
  var SHORTCUT_ASKED=false;
  function offerShortcut(a){
    if(SHORTCUT_ASKED||!a||a.shortcutPrompted||!a.shortcut||!a.shortcut.supported)return;
    SHORTCUT_ASKED=true;
    // Stamp "asked" at the moment it is SHOWN, not when closed: `zDialog` has no onCancel hook, so
    // closing by X/backdrop/ESC would run nothing ⇒ the box would invite again at every start. The flag means
    // "the invitation was SHOWN", and shown is shown, whatever is pressed.
    zPost('/shortcut-asked').catch(function(){});
    var sm=a.shortcut.startMenu||{},dk=a.shortcut.desktop||{};
    var row=function(id,label,tgt){
      return '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:8px"><input type="checkbox" id="'+id+'" checked style="margin-top:3px">'
        +'<span><b>'+stdEsc(label)+'</b><br><span class="muted" style="font-size:11px">'+stdEsc(tgt.path||'')+(tgt.exists?' · '+stdEsc(t('sc.have')):'')+'</span></span></label>';
    };
    zDialog({icon:'📌',title:t('sc.title'),
      bodyHtml:'<div style="font-size:13px"><div>'+stdEsc(t('sc.intro'))+'</div>'
        +row('scMenu',t('sc.menu'),sm)+row('scDesk',t('sc.desk'),dk)
        +'</div>',
      okLabel:t('sc.create'),cancelLabel:t('sc.skip'),
      onOk:function(){
        var m=(zid('scMenu')||{}).checked?'1':'0',d=(zid('scDesk')||{}).checked?'1':'0';
        // 🔴 NO `return true`: with zDialog, `onOk` returning true means KEEP THE BOX OPEN (for
        // long jobs reporting their own progress, like the update box). Here the job is instant and goes on in the background,
        // so returning true froze the box after the click — the user read it as "the button does not work".
        if(m==='0'&&d==='0')return;   // both unticked = create nothing; the asked flag is stamped when shown
        // Through zSave, NOT zPost + an empty catch: creating a shortcut is an action that CAN FAIL (Desktop
        // redirected, a folder not writable) — swallowing the error here is the empty promise `02_RULES`
        // calls an "empty shell". A target that fails gets `detail` from the server, and the user must be ABLE TO READ it.
        zSave('/set-shortcut?on=1&menu='+m+'&desk='+d).then(function(r){
          if(!r)return;
          if(r.shortcut&&r.shortcut.detail)zToast(r.shortcut.detail,'warn');
          return zGet('/automation').then(renderAuto);
        });
      }});
  }
  function renderAuto(a){Z.auto=a=a||{};renderAsInline();setTog('scheduler',a.scheduler);setTog('realtime',a.realtime&&a.realtimeWired!==false);setTog('autostart',a.autostart);setTog('autosync',a.autosync);setTog('shortcut',a.shortcut&&a.shortcut.exists);
    offerShortcut(a);
    // Self-check (2026-09-09): switch + interval. The interval fills the box EVEN WHEN off — a user choosing
    // first and turning it on after is normal use, and an empty box looks like a feature with no configuration.
    setTog('checks',!!(a.checksAuto&&a.checksAuto.on));
    var ce=zid('ckEvery');if(ce&&a.checksAuto&&document.activeElement!==ce)ce.value=String(a.checksAuto.everyMin||30);
    // Context reminder threshold — fill the value only when the user is NOT in the middle of typing (renderAuto runs again
    // after every toggle of another switch; overwriting a focused box swallows the number being typed).
    var cw=zid('ctxWarnPct');if(cw&&document.activeElement!==cw&&a.contextWarnPercent)cw.value=a.contextWarnPercent;}
  // Threshold change: sent on leaving the box/Enter (change), NOT on every key. The server clamps to [50,99] and
  // returns the clamped value — put it back into the box so the user sees the REAL number saved, not the one typed.
  document.addEventListener('change',function(e){
    if(!e.target||e.target.id!=='ctxWarnPct')return;
    var v=parseInt(e.target.value,10);if(isNaN(v)){zGet('/automation').then(renderAuto);return;}
    // The old version toasted "Saved" whenever the request RESOLVED — even when the server returned `{ok:false}` for an invalid
    // number. Reporting saved for a thing not saved is the worst lie of this family. `zSave` tells them
    // apart, and on failure puts the REAL value back in the box instead of leaving the typed number there as if taken.
    zSave('/set-context-warn?percent='+v,function(){zGet('/automation').then(renderAuto);})
      .then(function(r){if(!r)return;if(r.contextWarnPercent)e.target.value=r.contextWarnPercent;zToast(t('mem.ctxWarnSaved'),'ok');});
  });
  // A TABLE, not a chain of nested ifs: a new switch = one more data line.
  var AUTO_URL={scheduler:'/set-scheduler',realtime:'/set-realtime',autostart:'/set-autostart',autosync:'/set-autosync',shortcut:'/set-shortcut',checks:'/set-checks-auto'};
  // Self-check interval change: sent on leaving the box (change), WITHOUT `on` — on/off is the switch's job, and
  // sending both would let an interval change silently turn on a feature left off.
  document.addEventListener('change',function(e){
    if(!e.target||e.target.id!=='ckEvery')return;
    zPost('/set-checks-auto?every='+encodeURIComponent(e.target.value)).then(function(){return zGet('/automation');}).then(renderAuto).catch(function(){});
  });
  document.addEventListener('click',function(e){
    var t=e.target.closest?e.target.closest('[data-auto]'):null;if(!t)return;
    var name=t.dataset.auto,on=!t.classList.contains('on');
    var url=AUTO_URL[name];
    // Save failed ⇒ flip the switch BACK + report (see `zSave` in core.js). The old version had no `.catch` at all, so
    // `/set-realtime` returning `{ok:false}` because the hook could not be wired into the host also looked saved.
    if(!url)return;setTog(name,on);
    zSave(url+'?on='+(on?1:0),function(){setTog(name,!on);}).then(function(j){if(!j)return;zGet('/automation').then(renderAuto);});
  });
  document.addEventListener('click',function(e){
    var lg=e.target.closest?e.target.closest('[data-lang]'):null;
    if(lg){var L=lg.dataset.lang;applyI18n(L);
      // Stamp the click + keep the local value: a /memory-status payload in flight (the poll fired BEFORE the click, carrying the old lang) must not
      // overwrite it — exactly the case "pressed VN but stuck on EN" (user 2026-09-10). The same net as hybrid/rerank/scope/pathsWatch.
      if(Z.mem)Z.mem.lang=L;Z.flagsAt=Z.flagsAt||{};Z.flagsAt.lang=Date.now();
      // Redraw the widgets rendered with t() from the data AT HAND — NO fetch of /memory-status?fresh=1: the backend says plainly that payload
      // has nothing translated server side, and its cold run is 7–74 s ⇒ exactly the "clicking loads forever".
      if(Z.mem)renderMem(Z.mem);renderSystem();refreshHarnessUpdates();
      // What IS translated server side (tr()): /status + /check — refetch exactly those two, fresh to drop the cache of the old language.
      zPost('/set-lang?lang='+L).then(function(){zGet('/status').then(renderStatus).catch(function(){});refreshChecks(true);}).catch(function(){});return;}
    var lv=e.target.closest?e.target.closest('[data-lvl]'):null;
    if(lv){
      // 'att' is an independent SWITCH (with or without images), not a third level of Compact/Full.
      if(lv.dataset.lvl==='att'){var on=!lv.classList.contains('on');lv.classList.toggle('on',on);
        zSave('/set-sync-attachments?on='+(on?1:0),function(){lv.classList.toggle('on',!on);});return;}
      // The sync level is a SAVED choice too ⇒ the same rule: on failure the chip goes back to the real level.
      var prevLvl=((Z.mem||{}).drive||{}).level==='full'?'full':'lean';
      setLvl(lv.dataset.lvl);zSave('/set-sync-level?level='+lv.dataset.lvl,function(){setLvl(prevLvl);});return;
    }
    var a=e.target.closest?e.target.closest('[data-act]'):null;if(!a)return;
    var act=a.dataset.act;
    if(act==='scan'||act==='deepscan'){
      var sm=zid('scanMsg');if(sm){sm.className='scanmsg run';sm.textContent=t('scan.running');}
      scopeMark();
      zPost('/memory-scan'+(act==='deepscan'?'?deep=1':'')).then(function(r){
        var n=(r&&r.totals&&r.totals.newMessages)||0,f=(r&&r.changedFiles)||0;
        // Colour by RESULT (user 2026-07-27: light grey text could not be read): new messages = stand
        // out, none = stay quiet. A 0 painted bright gets ignored next time.
        if(sm){sm.className='scanmsg '+(n?'hit':'none');
          sm.textContent=(n?t('scan.found').replace('{n}',zN(n)).replace('{f}',zN(f)):t('scan.none'))+webTail(r&&r.web);}
        // THE FAST BEAT first: Drive + Sources must change their numbers AT ONCE when the scan ends (these 3 panels
        // stand side by side because they relate). The /memory-status pack is much heavier so it runs after
        // and only refreshes the rest — the user does not wait for it to see what Drive is missing.
        syncPulse();
        zGet('/memory-status?fresh=1').then(renderMem);
        loadConn(); // the link status changes after every scan — refresh the table, do NOT ask in the middle
      });}
    else if(act==='drivelink'){var p=zid('driveInput').value.trim();zset('driveState','…');zPost('/set-drive?path='+encodeURIComponent(p)).then(function(d){zset('driveState',driveMsg(d));setLvl(d.level||'lean');var la=zid('lvAtt');if(la)la.classList.toggle('on',!!d.atts);});}
    else if(act==='drivesync'){zrun('driveState',true);zset('driveState',t('drv.syncingBg'));zPost('/drive-sync').then(function(r){if(r&&r.ok===false){zrun('driveState',false);zset('driveState','✗ '+(r.error||t('drv.err')));return;}pollSync();});}
    else if(act==='scanproj'||act==='deepscanproj'){zset('scanProjMsg',t('st.scanning'));var sm2=zid('scanMsg');if(sm2){sm2.className='scanmsg run';sm2.textContent=t('scan.running');}zPost('/memory-scan'+(act==='deepscanproj'?'?deep=1':'')).then(function(r){zset('scanProjMsg','+'+zN(r&&r.totals&&r.totals.newMessages)+' msg · '+((r&&r.changedFiles)||0)+t('src.newFiles'));return zGet('/status');}).then(function(s){if(s)Z.status=s;return zGet('/memory-status?fresh=1').then(renderMem);}).catch(function(){zset('scanProjMsg',t('st.scanErr'));});}
    // Session names: the backend IS already right (the custom-title of `/title` wins + locks, a later ai-title
    // does not overwrite — claude.ts / ingest.ts titleLocked). What was missing is the REFRESH: the app only
    // saw the new name after the next scan. This button scans again and reloads the list at once.
    // §F0b — the session search box has a run button LIKE the memory search box. The list already filters itself 250ms after typing,
    // this button only skips that wait; it is there so the two search boxes are ONE shape, not two kinds.
    else if(act==='sesssearch'){loadSessions();}
    else if(act==='sessrescan'){var sb=a,so=sb.textContent;sb.textContent='⏳';sb.disabled=true;
      zPost('/memory-scan').then(function(){return zGet('/memory-status?fresh=1').then(renderMem);})
        .then(function(){loadSessions();zToast(t('sess.rescanned'));})
        .catch(function(){zToast(t('q.err'));})
        .then(function(){sb.textContent=so;sb.disabled=false;});}
    // Clean up projects whose folder no longer exists. REMOVING from the list ⇒ must ask
    // first (02_RULES: deleting/narrowing always needs confirmation). The folder/docs/memory are NOT touched.
    else if(act==='pruneproj'){
      // The confirmation box prints EVERY LINE it will do (dry-run first) — a "clean" button that does not say what it cleans is a silent button.
      zset('scanProjMsg',t('prune.running'));
      zPost('/prune-projects?dry=1').then(function(d){
        d=d||{};var lines=[];
        if(d.removeReg)lines.push(t('prune.reg').replace('{n}',zN(d.removeReg)));
        (d.merges||[]).forEach(function(m){lines.push(t('prune.merge').replace('{from}',m.from).replace('{to}',zProjName(m.to)).replace('{n}',zN(m.n)));});
        (d.gone||[]).forEach(function(g){lines.push(t('prune.group').replace('{root}',g.root).replace('{n}',zN(g.n)));});
        if(!lines.length){zset('scanProjMsg',t('prune.nothing'));return;}
        zset('scanProjMsg','');
        zConfirm({title:t('prune.title'),body:t('prune.dry')+'\n• '+lines.join('\n• '),okLabel:t('prune.ok'),onOk:function(){
          zset('scanProjMsg',t('prune.running'));
          zPost('/prune-projects').then(function(r){
            r=r||{};zset('scanProjMsg',t('prune.done2').replace('{r}',zN(r.removed||0)).replace('{m}',zN(r.mergedRoots||0)).replace('{g}',zN(r.grouped||0)));
            zToast(t('toast.pruned').replace('{r}',zN(r.removed||0)).replace('{m}',zN(r.mergedRoots||0)).replace('{g}',zN(r.grouped||0)),'ok');
            if(r.knownProjects&&Z.status)Z.status.knownProjects=r.knownProjects;
            return zGet('/status').then(function(s){if(s)Z.status=s;return zGet('/memory-status?fresh=1').then(renderMem);});
          }).catch(function(){zset('scanProjMsg','✗ '+t('q.err'));});
        }});
      }).catch(function(){zset('scanProjMsg','✗ '+t('q.err'));});
    }
    else if(act==='addproj'){openAddProjDlg();}
    else if(act==='browse-drive'){gPickFolder('driveInput');}
    /*  REMOVED 2026-09-16 (user decision): 'browse-reloc' + 'relocate'. The store location is now FIXED —
        `<repo>/global-memory/` is what lets .gitignore block the right thing and the sync channel carry the right thing.
        What can still be chosen is the Drive folder ('browse-drive' just above). The `/relocate` endpoint and the CLI
        `zemory memory relocate` STAY — moving the store still works when truly needed, it is just no longer
        a button pressed by mistake. (The old button was already dead: it wrote into a hidden input with no confirm button.)  */
  });
  // STEP → text shown — the code comes from the backend (`share.ts::onProgress`), the FE translates it through i18n (user 2026-08-30:
  // "must show which step the sync is at"). `lock-wait:<who>` carries the name of the machine holding the lock.
  function phaseText(ph){if(!ph)return t('drv.syncing');
    if(ph.indexOf('lock-wait:')===0)return t('drv.phase.lock-wait').replace('{h}',ph.slice(10));
    return t('drv.phase.'+ph)||t('drv.syncing');}
  function pollSync(){zGet('/sync-status').then(function(st){
    if(st&&st.running){zrun('driveState',true);zset('driveState',phaseText(st.phase));setTimeout(pollSync,1500);return;}
    // NO more inferring "no longer running ⇒ finished fine" (user 2026-08-30: "spinning and then sync done with nothing changed
    // is wrong" — the 29/08 run died on a Drive glitch, `ok:false`, while the old UI still said "✓ sync done").
    // An error is REPORTED AS AN ERROR, staying put for the reader to see — not turning itself off after a few seconds into silence.
    if(st&&st.ok===false){zrun('driveState',false);var m=zid('driveState');if(m)m.classList.add('err');
      zset('driveState','✗ '+(st.error||t('drv.err')));zToast(t('toast.syncFail').replace('{e}',st.error||''),'err');return;}
    // SUCCESS: keep SPINNING while the real numbers come in — stopping the spin with the old number still there is the exact fault
    // the user just caught. `syncPulse` (cheap) first, `/memory-status?fresh=1` (the real Drive numbers) after; only when both
    // are done does the spin stop + done is reported.
    zset('driveState',t('drv.finishing'));
    syncPulse();
    zGet('/memory-status?fresh=1').then(function(m){renderMem(m);zrun('driveState',false);var el=zid('driveState');if(el)el.classList.remove('err');zset('driveState','✓ '+t('drv.syncDone'));zToast(t('drv.syncDone'),'ok');});
  }).catch(function(){setTimeout(pollSync,2000);});}

  // ── MOVED FROM graph.js 2026-08-07: discovered sources, not graph
  var discTab=null;
  function renderDiscovered(cap){
    var box=zid('projDiscovered');if(!box)return;cap=cap||{};
    var linked=new Set(((Z.status&&Z.status.knownProjects)||[]).map(function(k){return String(k.root||'').toLowerCase();}));
    var localHost=cap.localHost||'';
    var byHost={};
    (cap.projects||[]).forEach(function(p){
      if(String(p.host||'')===localHost&&linked.has(String(p.path).toLowerCase()))return; // already linked → do not show again
      var h=p.host||t('src.unknownHost');(byHost[h]=byHost[h]||[]).push(p);
    });
    var hosts=Object.keys(byHost).sort(function(a,b){return a===localHost?-1:b===localHost?1:String(a).localeCompare(b);});
    if(!hosts.length){box.innerHTML='';return;}
    if(!discTab||hosts.indexOf(discTab)<0)discTab=hosts[0];
    var tabs='<div class="tabs" style="margin-top:6px;flex-wrap:wrap">'+hosts.map(function(h){return '<button class="'+(h===discTab?'on':'')+'" data-disc-tab="'+stdEsc(h)+'">🖥 '+stdEsc(h===localHost?(h+t('src.thisHost')):h)+' ('+byHost[h].length+')</button>';}).join('')+'</div>';
    var isLocalTab=discTab===localHost;
    // Folder gone (measurable only for this machine): gathered into a folded group at the end of the list — the sessions stay in the store,
    // but are not laid out among living repos (user 2026-08-29).
    // "Ignore" (user decision 2026-08-29): an ignored root LEAVES the living list, down to a folded group "Ignored (N)" with a
    // Restore button — that list is the undo, and the answer to "which repos are not tracked". It is only a filter of the
    // pick list: the sessions stay in the store, still recalled/synced.
    var all0=(byHost[discTab]||[]),ign=all0.filter(function(p){return p.ignored;}),all=all0.filter(function(p){return !p.ignored;});
    // The "Ignored (N)" button anchors RIGHT, on the row of machine tabs (user 2026-08-29) — opens a list box with Restore. Counts every machine.
    IGN_ALL=(cap.projects||[]).filter(function(p){return p.ignored;});
    tabs=tabs.replace(/<\/div>\s*$/,'<span style="flex:1"></span><button type="button" class="btn sm" id="ignList" style="align-self:center;margin:2px 0" title="'+stdEsc(t('src.ignoredTip'))+'">'+stdEsc(t('src.ignoredBtn').replace('{n}',IGN_ALL.length))+'</button></div>');
    var live=all.filter(function(p){return !p.gone;}),gone=all.filter(function(p){return p.gone;});
    var goneHtml=gone.length?'<details class="disc-gone" style="margin-top:10px"><summary class="muted" style="font-size:11.5px;cursor:pointer">'+stdEsc(t('src.goneHdr').replace('{n}',gone.length))+'</summary>'+gone.map(function(p){return '<div class="disc-row muted" style="font-size:11.5px"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">'+stdEsc(p.path)+'</span><span>'+zN(p.sessions)+' sess</span><button class="btn sm" data-ignore-proj="'+stdEsc(p.path)+'" data-on="1" title="'+stdEsc(t('src.ignoreTip'))+'">'+stdEsc(t('src.ignore'))+'</button></div>';}).join('')+'</details>':'';
    var ignHtml='';
    var rows=live.slice(0,80).map(function(p){var pbi=p.profile==='non-app';
      var act=isLocalTab
        ? '<button class="btn sm" data-add-proj="'+stdEsc(p.path)+'" style="flex:0 0 auto">＋ Add</button><button class="btn sm" data-merge-proj="'+stdEsc(p.path)+'" style="flex:0 0 auto" title="'+t('src.mergeTip')+'">'+t('src.merge')+'</button>'
        : '<span class="muted" style="font-size:11px;flex:0 0 auto">'+t('src.from')+stdEsc(discTab)+'</span>';
      // The SOURCE of each root (user 2026-08-29: "show its source so I know whether to add it"): a chip per source that contributes sessions.
      // A root that is not a disk path = a PROJECT NAME on the web (ChatGPT/Claude project) ⇒ no folder to Add — hide the Add button,
      // keep Merge (merging into a linked project still makes sense).
      var srcs=String(p.sources||'').split(',').filter(Boolean);
      var isPath=/^[A-Za-z]:[\\/]|^\//.test(String(p.path));
      var chips=srcs.map(function(s){return '<span class="srcchip'+(/-web$|-cowork$/.test(s)?' is-web':'')+'">'+stdEsc(s)+'</span>';}).join('');
      var rowAct=isPath?act:(isLocalTab?act.replace(/<button class="btn sm" data-add-proj="[^"]*"[^>]*>＋ Add<\/button>/,'<span class="muted" style="font-size:10.5px;flex:0 0 auto" title="'+stdEsc(t('src.webProjTip'))+'">'+stdEsc(t('src.webProj'))+'</span>'):act);
      rowAct+='<button class="btn sm" data-ignore-proj="'+stdEsc(p.path)+'" data-on="1" style="flex:0 0 auto" title="'+stdEsc(t('src.ignoreTip'))+'">'+stdEsc(t('src.ignore'))+'</button>';
      return '<div class="disc-row"><div style="min-width:0;flex:1"><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span class="nm">'+stdEsc(zProjName(p.path))+'</span>'+projBadge(p)+chips+'</div><div class="muted" style="font-size:10.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+stdEsc(p.path)+' · '+zN(p.sessions)+' sess · '+zN(p.messages)+' msg</div></div><div class="sxa">'+rowAct+'</div></div>';
    }).join('');
    box.innerHTML='<div class="sys-grp" style="margin-top:16px;color:var(--warn)">'+t('src.unlinkedHdr')+'</div>'+tabs+'<div style="margin-top:8px">'+rows+'</div>'+goneHtml+ignHtml;
  }
  var IGN_ALL=[];
  function openIgnoredList(){
    var rows=IGN_ALL.length?IGN_ALL.map(function(p){return '<div class="disc-row" style="font-size:12px"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis" title="'+stdEsc(p.path)+'">'+stdEsc(p.path)+'</span><span class="muted" style="flex:0 0 auto">'+stdEsc(p.host||'')+' · '+zN(p.sessions)+' sess</span><button class="btn sm" data-ignore-proj="'+stdEsc(p.path)+'" data-on="0" style="flex:0 0 auto">'+stdEsc(t('src.restore'))+'</button></div>';}).join(''):'<div class="muted">'+stdEsc(t('src.ignoredNone'))+'</div>';
    zDialog({tag:'ignored',icon:'🚫',title:t('src.ignoredTitle').replace('{n}',IGN_ALL.length),bodyHtml:'<div class="muted" style="font-size:11.5px;margin-bottom:8px">'+stdEsc(t('src.ignoreTip'))+'</div>'+rows,okLabel:t('scope.detClose')});
  }
  document.addEventListener('click',function(e){if(e.target&&e.target.id==='ignList')openIgnoredList();});
  document.addEventListener('click',function(e){var b=e.target.closest?e.target.closest('[data-ignore-proj]'):null;if(!b)return;
    e.stopPropagation();b.disabled=true;var on=b.dataset.on!=='0',path=b.dataset.ignoreProj,name=zProjName(path);
    // Report AT ONCE (toast), then redraw: /memory-status can take a few seconds, silence then is "clicked and nothing happened".
    zToast(t(on?'toast.ignoring':'toast.restoring').replace('{p}',name));
    zPost('/set-project-ignore?root='+encodeURIComponent(path)+'&on='+(on?'1':'0')).then(function(){return zGet('/memory-status');}).then(function(m){renderMem(m);zToast(t(on?'toast.ignored':'toast.restored').replace('{p}',name),'ok');
      var d=zid('zDlg');if(d&&d.classList.contains('on')&&d.dataset.dlg==='ignored')openIgnoredList();
    }).catch(function(){b.disabled=false;zToast(t('q.err'),'err');});});
  document.addEventListener('click',function(e){var t=e.target.closest?e.target.closest('[data-disc-tab]'):null;if(t){discTab=t.dataset.discTab;renderDiscovered((Z.mem&&Z.mem.coverage)||{});}});
  document.addEventListener('click',function(e){var mg=e.target.closest?e.target.closest('[data-merge-proj]'):null;if(!mg)return;
    var from=mg.dataset.mergeProj,ks=(Z.status&&Z.status.knownProjects)||[];
    if(!ks.length){zConfirm({title:t('mg.title'),body:t('mg.noTarget'),okLabel:'OK',onOk:function(){}});return;}
    var opts=ks.map(function(k){return '<option value="'+stdEsc(k.root)+'">'+stdEsc(zProjName(k.root))+'</option>';}).join('');
    zDialog({icon:'⇢',title:t('mg.title'),okLabel:t('mg.ok'),focus:'#mgSel',
      bodyHtml:'<div style="font-size:13px;margin-bottom:8px">'+t('mg.from')+' <b>'+stdEsc(zProjName(from))+'</b></div>'
        +'<label style="font-size:12px;color:var(--text-dim)">'+t('mg.into')+'</label><select id="mgSel" class="zdi" style="margin-top:4px">'+opts+'</select>'
        +'',
      onOk:function(){var sel=zid('mgSel');var to=sel&&sel.value;if(!to)return true;
        zDlgMsg(t('mg.merging'));zid('zDlgOk').disabled=true;
        zPost('/merge-project?from='+encodeURIComponent(from)+'&to='+encodeURIComponent(to)).then(function(){zDlgClose();return zGet('/memory-status?fresh=1').then(renderMem);}).catch(function(){zDlgMsg('✗ '+t('q.err'));zid('zDlgOk').disabled=false;});
        return true;}});
  });
