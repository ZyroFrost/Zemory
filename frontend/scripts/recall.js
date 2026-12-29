// SPLIT FROM app.js 2026-08-06 — global scope (no IIFE), load order declared in app.html.
// A MECHANICAL cut that keeps behaviour; moving functions between files is a later round. See 06_CHANGES.
  // ---- Recall: real search + preview ----
  var rHits=[],rSel=null;
  // Real relevance score only — NO fabricated fallback (recent-messages mode has
  // no score, so show nothing rather than an invented number).
  function rScore(h){var n=Number(h.score||h.rank||h.similarity||0);if(n>0&&n<=1)return n.toFixed(2);if(n>1)return Math.min(0.99,n/100).toFixed(2);return '';}
  function recallRow(h,i){var sc=rScore(h),na=h.atts?h.atts.length:0;return '<div class="hit'+(h.id===rSel?' sel':'')+'" data-hit="'+h.id+'" data-sess="'+stdEsc(h.sessionId||'')+'"><div class="top">'+(sc?'<span class="score">'+sc+'</span> ':'')+stdEsc(h.role||'msg')+' · '+stdEsc(zProjName(h.project))+' <span class="tagx">'+stdEsc(h.source||'session')+'</span>'+(na?'<span class="att-n">🖼️'+na+'</span>':'')+'<span class="openfull" data-openfull="'+stdEsc(h.sessionId||'')+'" title="'+t('recall.openFull')+'">⤢</span></div><div class="txt">'+stdEsc(String(h.snippet||'').slice(0,170))+'</div><div class="dt">'+String(h.timestamp||'').slice(0,10)+' · #'+h.id+'</div></div>';}
  // ⤢ "Open the full session" — jumps to the Recall › Sessions sub-tab and opens that session in EXACTLY ONE
  // viewer. It used to open the #sessDlg dialog = a second viewer rendering the same again (removed).
  function openFullSession(sid){
    if(!sid)return;
    subSet('data-rc','sess'); // subLoad() calls loadSessions(); openSess keeps the highlight
    openSess(sid);
  }
  document.addEventListener('click',function(e){
    var of=e.target.closest?e.target.closest('[data-openfull]'):null;
    if(of){e.stopPropagation();openFullSession(of.dataset.openfull);}
  });
  // `deep` is a choice OF EACH SEARCH, deliberately NOT saved and NOT taken from the machine setting: the default
  // of every opening is the cheap layer (FTS + filters, ~0.4s). The semantic layer takes 20–60s so it must be something
  // the user asks for on purpose, not something left on by accident since the day before.
  function deepOn(){var d=zid('rDeep');return !!(d&&d.classList.contains('on'));}
  // The "other wording" box lives and dies with the Deep search chip — `also` only works on the deep path.
  function syncAlsoRow(){var r=zid('rAlsoRow');if(r)r.style.display=deepOn()?'':'none';}
  var _rd=zid('rDeep'); if(_rd)_rd.addEventListener('click',function(){setTimeout(syncAlsoRow,0);});
  syncAlsoRow();
  function recallParams(){
    var p='all='+(zid('rAll').classList.contains('on')?1:0),f;
    if(deepOn())p+='&deep=1';
    if(deepOn()){var av=(zid('rAlso')&&zid('rAlso').value||'').trim();if(av)p+='&also='+encodeURIComponent(av);}
    if((f=zid('fTime'))&&f.value!=='0')p+='&days='+f.value;
    if((f=zid('fType'))&&f.value)p+='&role='+f.value;
    if((f=zid('fOrigin'))&&f.value)p+='&origin='+encodeURIComponent(f.value);
    if((f=zid('fAgent'))&&f.value)p+='&agent='+encodeURIComponent(f.value);
    if((f=zid('rImg'))&&f.classList.contains('on'))p+='&withAtt=1';
    return p;
  }
  function renderHits(hits,label){
    rHits=hits||[];
    if(!zid('hits'))return;
    if(!rHits.length){zset('rCount',t('q.zero'));zid('hits').innerHTML='<div class="muted" style="padding:12px">'+t('q.noResults')+'</div>';return;}
    zset('rCount',(label||'')+rHits.length+' '+t('q.results'));
    zid('hits').innerHTML=rHits.map(function(h,i){return recallRow(h,i);}).join('');
    selRecall(rHits[0].id);
  }
  function doRecall(){
    var q=zid('rq')?zid('rq').value.trim():'';
    if(q.length<2){loadRecent();return;}
    // A deep run takes 20–60s (in a child process, the window stays usable) — it must say plainly it is
    // waiting, otherwise it looks hung.
    zset('rCount',t(deepOn()?'q.searchingDeep':'q.searching'));
    zGet('/memory-search?q='+encodeURIComponent(q)+'&'+recallParams()).then(function(h){
      // The deep path returns `{error,hits}` when the child process fails/times out — say so plainly, do not show
      // "0 results" (0 results and a failed search look exactly alike, the worst kind of lie).
      if(h&&h.error){zset('rCount',t('q.deepErr')+' — '+h.error);renderHits([]);return;}
      renderHits(h);
    }).catch(function(){zset('rCount',t('q.err'));});
  }
  function loadRecent(){
    if(!zid('hits'))return;
    zset('rCount',t('recall.loadingRecent'));
    zGet('/recent-messages?limit=25&'+recallParams()).then(function(h){renderHits(h,t('recall.recentLabel'));}).catch(function(){zset('rCount','—');});
  }
  function selRecall(id){
    rSel=id;document.querySelectorAll('#hits .hit').forEach(function(x){x.classList.toggle('sel',Number(x.dataset.hit)===id);});
    zset('rPreviewTitle',t('recall.preview')+' #'+id);if(zid('rPreview'))zid('rPreview').innerHTML='<div class="muted">'+t('recall.loadingCtx')+'</div>';
    zGet('/memory-context?id='+id).then(function(ctx){
      if(!ctx||!ctx.messages){zid('rPreview').innerHTML='<div class="muted">'+t('recall.noCtx')+'</div>';return;}
      // The "⤢ open the full session" button used to sit HERE, in the panel BODY. Now the open-big action is an ICON in the
      // CORNER of the panel title bar (`data-expand`, user 2026-09-09) — a fixed spot, not drifting with the
      // content, and symmetric with the Sessions panel. The "jump to the Sessions viewer" path is still there: ⤢ on EACH hit.
      zid('rPreview').innerHTML='<div class="thread">'+ctx.messages.map(function(m){return msgBlock(m,m.isHit?1200:390);}).join('')+'</div>';
    }).catch(function(){zid('rPreview').innerHTML='<div class="muted">'+t('recall.ctxErr')+'</div>';});
  }
  // Copy the preview thread text to clipboard (was a dead link before).
  document.addEventListener('click',function(e){if(!e.target||e.target.id!=='rCopy')return;var pv=zid('rPreview');if(!pv)return;
    var txt=(pv.innerText||pv.textContent||'').trim();if(!txt)return;
    var a=e.target,o=a.textContent;
    var done=function(){a.textContent='✓ '+t('recall.copied');setTimeout(function(){a.textContent=o;},1400);};
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(done).catch(function(){done();});
    else done();
  });
  document.addEventListener('click',function(e){
    var hit=e.target.closest?e.target.closest('#hits .hit'):null;if(hit){selRecall(Number(hit.dataset.hit));return;}
    var sf=e.target.closest?e.target.closest('[data-sf]'):null;
    if(sf){sf.classList.toggle('on');loadSessions();return;}
    var rf=e.target.closest?e.target.closest('[data-rf]'):null;
    if(rf){var k=rf.dataset.rf;
      if(k==='all'){rf.classList.toggle('on');doRecall();}
      // `deep` sends no setting to the server — it only changes the layer for this search.
      else if(k==='deep'){rf.classList.toggle('on');doRecall();}
      // A pure query-side filter (`withAtt=1`), NOT a setting saved on the server like
      // hybrid/rerank — so it only toggles in place and runs again.
      else if(k==='img'){rf.classList.toggle('on');doRecall();}
      // These two chips write EXACTLY the same key as the switch on the Features screen ⇒ the same rule: a failed save flips
      // the chip back + reports, and does NOT rerun the query (rerunning would show results of a configuration
      // never written). See `zSave` in core.js.
      else if(k==='hybrid'){var on=!rf.classList.contains('on');rf.classList.toggle('on',on);
        zSave('/set-hybrid?on='+(on?1:0),function(){rf.classList.toggle('on',!on);}).then(function(j){if(!j)return;if(Z.mem)Z.mem.hybrid=on;if(zid('rq').value.trim().length>=2)doRecall();});}
      else if(k==='rerank'){var o2=!rf.classList.contains('on');rf.classList.toggle('on',o2);
        zSave('/set-rerank?on='+(o2?1:0),function(){rf.classList.toggle('on',!o2);}).then(function(j){if(!j)return;if(Z.mem)Z.mem.rerank=o2;if(zid('rq').value.trim().length>=2)doRecall();});}
      return;
    }
    if(e.target.closest('[data-act="recall"]'))doRecall();
  });
  // View the full picture. The picture loads AGAIN from the same content-addressed URL so the browser takes it from
  // the cache (immutable), no second download.
  function openImg(sha,cap){
    var d=zid('imgDlg');if(!d||!sha)return;
    zset('imgDlgTitle',cap||'');
    zid('imgDlgBody').innerHTML='<img alt="" src="/attachment?'+(sha.indexOf('chat:')?'sha='+encodeURIComponent(sha):'chat='+encodeURIComponent(sha.slice(5)))+'">';
    d.classList.add('on');
  }
  document.addEventListener('click',function(e){
    if(e.target.id==='imgDlg'||e.target.id==='imgDlgX'){var d=zid('imgDlg');if(d)d.classList.remove('on');return;}
    var th=e.target.closest?e.target.closest('[data-img]'):null;
    if(th)openImg(th.dataset.img,th.dataset.cap);
  });
  document.addEventListener('keydown',function(e){if(e.key==='Enter'&&e.target&&e.target.id==='rq')doRecall();});
  // `.ssel` = the select of the Sessions tab. It must be kept apart from the shared `.rsel`, otherwise changing a session
  // filter fired a recall run (the wrong surface, and a wasted hybrid query).
  document.addEventListener('change',function(e){
    var el=e.target;if(!el||!el.classList)return;
    if(el.classList.contains('ssel'))loadSessions();
    else if(el.classList.contains('rsel'))doRecall();
  });
