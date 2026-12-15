// SPLIT FROM app.js 2026-08-06 — global scope (no IIFE), load order declared in app.html.
// A MECHANICAL cut that keeps behaviour; moving functions between files is a later round. See 06_CHANGES.
  // ── SESSION VIEWER: full session list (left) + thread + info + export (right).
  //    /sessions (list) + /memory-session (thread). Export = client-side .md download.
  var svList=[],svCur=null,svThread=null;
  // The Sessions tab filter — SYMMETRIC with the Search tab's `recallParams()`, and it also goes down to the
  // SERVER: filtering on the client sees only the 120 sessions just loaded while the DB has 1,206 ⇒ the count shown
  // would be a lying number.
  function sessParams(){
    var p='',f;
    if((f=zid('sessSearch'))&&f.value.trim())p+='&q='+encodeURIComponent(f.value.trim());
    if((f=zid('fSTime'))&&f.value!=='0')p+='&days='+f.value;
    if((f=zid('fSOrigin'))&&f.value)p+='&origin='+encodeURIComponent(f.value);
    if((f=zid('fSAgent'))&&f.value)p+='&agent='+encodeURIComponent(f.value);
    if((f=zid('fSHost'))&&f.value)p+='&host='+encodeURIComponent(f.value);
    if((f=zid('sImg'))&&f.classList.contains('on'))p+='&withAtt=1';
    return p;
  }
  var svTotal=0;
  function loadSessions(){
    var box=zid('sessList');if(!box)return;box.innerHTML='<div class="muted" style="font-size:12px">…</div>';
    // fresh=1 → the backend refreshes the session NAMES from the transcript tail before returning the list, so a session
    // just renamed with `/title` shows the NEW name at once, no waiting for a scan (user 2026-07-26).
    zGet('/sessions?limit=120&fresh=1'+sessParams()).then(function(r){
      svList=(r&&r.items)||[];svTotal=(r&&r.total)||0;renderSessList();
    }).catch(function(){box.innerHTML='<div class="muted" style="font-size:12px">'+t('ph.err')+'</div>';});
  }
  /** Loads the options of the 2 selects only the Sessions tab has, from the /memory-status payload already at hand. */
  function fillSessFilters(m){
    if(!m)return;
    var fa=zid('fSAgent');
    if(fa){var av=fa.value;fa.innerHTML='<option value="">'+t('f.agentAny')+'</option>'+((m.agents||[]).map(function(a){return '<option value="'+stdEsc(a.source)+'">'+stdEsc(a.source)+'</option>';}).join(''));fa.value=av;}
    var fh=zid('fSHost');
    if(fh){var hv=fh.value;fh.innerHTML='<option value="">'+t('f.hostAny')+'</option>'+((m.hosts||[]).map(function(h){return '<option value="'+stdEsc(h.host)+'">'+stdEsc(h.host)+'</option>';}).join(''));fh.value=hv;}
  }
  function renderSessList(){
    var box=zid('sessList');if(!box)return;
    var rows=svList;
    // "N sessions" is the REAL MATCH count over the whole DB; if the list is cut at 120, say plainly
    // how many are shown — better one number too many than letting the reader think they saw everything.
    zset('sCount',rows.length<svTotal?zN(rows.length)+'/'+zN(svTotal)+' '+t('f.sessions'):zN(svTotal)+' '+t('f.sessions'));
    box.innerHTML=rows.length?rows.map(function(s){var ti=(s.title&&String(s.title).trim())||t('sess.untitled');return '<div class="sys-li'+(svCur===s.sessionId?' on':'')+'" data-sess="'+stdEsc(s.sessionId)+'" style="align-items:flex-start"><span class="sxn" style="white-space:normal">'+stdEsc(String(ti).slice(0,64))+'<div class="muted" style="font-size:10.5px;margin-top:1px">'+stdEsc(zProjName(s.project))+' · '+stdEsc(s.source||'')+' · '+zN(s.messages)+' msg'+(s.atts?' · '+zN(s.atts)+' '+stdEsc(t('files.unit')):'')+'</div></span><span style="font-size:10px;color:var(--text-faint);flex:0 0 auto;margin-left:6px;text-align:right">'+relTime(s.endedAt).big+'<span data-livefor="'+stdEsc(s.sessionId)+'" style="display:block;margin-top:2px"></span><span class="ctx-b" data-ctxfor="'+stdEsc(s.sessionId)+'" style="display:block;margin-top:2px"></span></span></div>';}).join(''):'<div class="muted" style="font-size:12px">'+t('sess.none')+'</div>';
    fillCtxBadges(rows);paintLive();
  }
  // Live state of each open session (jobs/session-watch.ts): working · waiting for the person · stuck. Idle shows nothing.
  var svLive={};
  function liveBadge(x){
    if(!x||x.state==='idle')return '';
    var col=x.state==='stuck'?'var(--danger)':x.state==='waiting'?'var(--warn)':'var(--success)';
    var txt=x.state==='stuck'?'⚠ '+t('sess.stuck')+' '+Math.round(x.quietMs/60000)+'′':x.state==='waiting'?'◔ '+t('sess.waiting'):'● '+t('sess.working');
    return '<span style="color:'+col+'" title="'+stdEsc(t('sess.liveT'))+'">'+stdEsc(txt)+'</span>';
  }
  function paintLive(){var els=document.querySelectorAll('[data-livefor]');for(var i=0;i<els.length;i++)els[i].innerHTML=liveBadge(svLive[els[i].getAttribute('data-livefor')]);}
  function pollLive(){if(document.hidden)return;zGet('/session-live').then(function(r){svLive={};((r&&r.sessions)||[]).forEach(function(x){svLive[x.session]=x;});paintLive();}).catch(function(){});}
  setInterval(pollLive,30000);setTimeout(pollLive,1500);
  // ── Badge CONTEXT ─────────────────────────────────
  // Filled in on a SECOND PASS so the render is not blocked: the measured cost is 141 ms for 80 sessions (token
  // estimate) plus about 11.5 ms per session for the part that reads the transcript. Making the user wait 1.4 s before
  // seeing the list just for one secondary number is the wrong trade.
  var svCtx={},svWarnPct=null;
  function ctxBadge(c,warnPct){
    if(!c)return '';
    // TWO KINDS OF NUMBER, NEVER MIXED. A measured one has a denominator declared by the host => report a %; an estimate has only a numerator
    // => report tokens with a "~". Turning an estimate into a % invents the denominator (user ruling 2026-09-02).
    if(c.kind==='estimate')return '<span title="'+stdEsc(t('ctx.estimateT'))+'" style="color:var(--text-faint)">~'+zN(c.tokens)+'</span>';
    if(typeof c.percent!=='number')return '';
    var pct=Math.round(c.percent);
    var w=(typeof warnPct==='number'?warnPct:c.threshold)||90;
    var nc=c.compactions||0;
    var tot=c.totalTokens||c.tokens;
    // A CUMULATIVE % over the window: going PAST 100% is precisely the sign of a compaction (user ruling 2026-09-02 — "the point
    // is how far past 100% it went, so you know it compacted"). One single number, comparable down the column,
    // and it speaks for itself: 136% = compacted once · 352% = compacted three times. In a session that has NOT compacted,
    // totalTokens == tokens, so this number MATCHES the current % — the badge does not change at all.
    var totalPct=c.window?Math.round(100*tot/c.window):pct;
    // The colour follows EXACTLY the threshold the user set — no second threshold, so the badge and the hook always tell
    // the same story. Grey is invisible on a dark background (user ruling) => GREEN for the safe level.
    // 100% AND ABOVE IS ALWAYS RED (user ruling 2026-09-02: "past 100% has to be red to be right"):
    // passing a whole window means the session HAS BEEN COMPACTED at least once — that truth outweighs every
    // threshold, and it must be readable from the COLOUR rather than forcing anyone to read the number.
    var col=(totalPct>=100||pct>=w)?'var(--danger)':(pct>=w-10?'var(--warn)':'var(--success)');
    // A session still writing within the last 15 minutes is RUNNING (solid dot, "it is at this much right now"); older is
    // CLOSED (hollow dot, "it ended at this much"). Two different meanings, and they must not look the same.
    var live=c.at&&(Date.now()-Date.parse(c.at))<15*60*1000;
    var tip=t('ctx.measuredT')+' — '+(live?t('ctx.liveT'):t('ctx.doneT'))+(pct>=w?' '+t('ctx.overT'):'');
    if(nc>0){
      // The tooltip carries the TOTAL plus the compaction count; the badge carries only the cumulative % to stay compact.
      tip=t('ctx.compactT').replace('{n}',nc).replace('{tot}',zN(tot)).replace('{pct}',pct)+' — '+tip;
      return '<span title="'+stdEsc(tip)+'" style="color:'+col+'">'+(live?'●':'◐')+' '+totalPct+'% ⟳'+nc+'</span>';
    }
    return '<span title="'+stdEsc(tip)+'" style="color:'+col+'">'+(live?'●':'◐')+' '+totalPct+'%</span>';
  }
  function paintCtxBadges(warnPct){
    var els=document.querySelectorAll('[data-ctxfor]');
    for(var i=0;i<els.length;i++)els[i].innerHTML=ctxBadge(svCtx[els[i].getAttribute('data-ctxfor')],warnPct);
  }
  function fillCtxBadges(rows){
    if(!rows||!rows.length)return;
    var need=[];
    for(var i=0;i<rows.length;i++){var id=rows[i].sessionId;if(id&&!(id in svCtx))need.push(id);}
    if(!need.length){paintCtxBadges(svWarnPct);return;}
    // BATCHES OF 40, called SEQUENTIALLY. The endpoint reads transcripts with synchronous I/O (~11.5 ms per session) on
    // the daemon event loop; firing 120 ids in parallel locks every other endpoint for seconds — a mistake
    // already paid for 2026-08-23. Sequentially each round is about 460 ms and the badges appear top-down.
    var CHUNK=40;
    function next(from){
      if(from>=need.length)return;
      var lot=need.slice(from,from+CHUNK);
      zGet('/session-context?ids='+encodeURIComponent(lot.join(','))).then(function(r){
        if(r){
          if(typeof r.warnPercent==='number')svWarnPct=r.warnPercent;
          // Record even the cases with NO number (null), so the same id is not asked about forever.
          for(var k=0;k<lot.length;k++)svCtx[lot[k]]=(r.items&&r.items[lot[k]])||null;
          paintCtxBadges(svWarnPct);
          if(svCur)svCtxInfo(svCur);
        }
        next(from+CHUNK);
      }).catch(function(){next(from+CHUNK);});
    }
    next(0);
  }
  // The meta line of the detail panel: context is appended AFTER svInfo has set the base text.
  function svCtxInfo(sid){
    var el=zid('sessVInfo');if(!el)return;
    var c=svCtx[sid];if(!c)return;
    var base=el.getAttribute('data-base');
    if(base===null){base=el.textContent||'';el.setAttribute('data-base',base);}
    var add='';
    if(c.kind==='estimate')add='~'+zN(c.tokens)+' token ('+t('ctx.label')+', est.)';
    else if(typeof c.percent==='number'){
      add=Math.round(c.percent)+'% '+t('ctx.label')+' ('+zN(c.tokens)+' / '+zN(c.window)+')';
      // Compacted => state the TOTAL consumed, because the % above covers only the current cycle.
      if(c.compactions>0)add+=' · '+t('ctx.compactShort').replace('{n}',c.compactions).replace('{tot}',zN(c.totalTokens||c.tokens));
    }
    el.textContent=add?base+' · '+add:base;
  }
  // ── Rendering ONE message in the viewer (user decision 2026-07-26): prose shows the FULL TEXT just as
  //    in the chat (pre-wrap, NO text cut), while CODE BLOCKS and tool_use/tool_result are
  //    FOLDED, opened on click — "do not open everything".
  //    Measured before building (2026-07-26, 167,738 messages): 52.5% of messages have tool_use/tool_result ⇒ that
  //    is what makes the viewer hard to read, NOT THREAD_CAP (0 sessions over 5000 messages).
  // The REAL role label of a message. The Anthropic API returns `tool_result` INSIDE the `user` TURN, so
  // the transcript (and `messages.role`) records 'user' for the machine's output too — true to the source but
  // WRONG for the reader: the viewer showed "USER" and then pasted a whole docs page (user reported 2026-07-26
  // "why does a user session chat up docs?").
  // Measured 2026-07-26: 44,102/69,324 messages with role=user (63.6%) are tool_result, only 36.4% typed by a person;
  // `tool_name` at role=user = 0 so the content must be examined. Every message with a tool_result STARTS
  // with it (44,102 = 44,102) ⇒ a deterministic rule, no guessing.
  function msgRole(m){
    var c=String(m.content||'');
    if(m.role==='user'&&c.indexOf('[tool_result]')===0)return 'tool';
    return m.role||'';
  }
  function foldSize(n){return n>1024?(n/1024).toFixed(1)+' KB':n+' '+t('sess.chars');}
  function fold(label,body){
    return '<details class="fold"><summary>'+stdEsc(label)+'</summary><pre class="code">'+stdEsc(body)+'</pre></details>';
  }
  function attSize(n){n=Number(n||0);return n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';}
  // The attachments of a message. The payload carries only METADATA; the bytes are fetched separately through
  // /attachment?sha= so the JSON does not swell with the picture size.
  function attHtml(atts){
    if(!atts||!atts.length)return '';
    return '<div class="atts">'+atts.map(function(a){
      // With an ORIGINAL NAME show the name (a picture the Read tool read from a file on disk); a pasted/screenshot
      // picture has no name in the transcript ⇒ show the picture kind to keep it short.
      var cap=stdEsc(a.name?String(a.name):String(a.mime||'?').replace('image/',''))+' · '+attSize(a.bytes);
      // kind='ref' = content DELIBERATELY not stored (over the threshold at load) ⇒ say so, do not build
      // an empty picture frame: a broken tile looks like an error while it is designed behaviour.
      if(a.kind!=='blob'||String(a.mime||'').indexOf('image/')!==0)
        return '<div class="att noimg">'+t('att.noBody')+' · '+cap+'</div>';
      return '<div class="att" data-img="'+stdEsc(a.sha256||'')+'" data-cap="'+cap+'" title="'+cap+'"><img loading="lazy" alt="" src="/attachment?sha='+encodeURIComponent(a.sha256||'')+'"><div class="cap">'+cap+'</div></div>';
    }).join('')+'</div>';
  }
  // The one-line label the adapter leaves in the content (`[image:image/png 46KB <sha12>]`) — it
  // exists so FTS can still find it and a plain-text reader still knows there is a picture. Once
  // the thumbnail is drawn the label line goes, never showing the same information twice.
  var IMG_LABEL=/^\[image:[^\]\n]*\]$/;
  function msgHtml(raw,atts){
    var s=String(raw||'');
    // Dropping the `[image:…]` label lives in msgBlock (the ONLY caller), DELIBERATELY not repeated here:
    // it must run BEFORE the string is cut, and here is too late — a label cut in half would leak onto
    // the screen. Repeating it in two places also HIDES faults: a mutation 2026-07-28 broke exactly the other place while the gate
    // stayed green, because the copy here carried the load.
    if(!s)return attHtml(atts);
    // A message can hold both prose and tools (the adapter joins the parts with '\n')
    // → cut at the tool mark at the START OF A LINE, never a regex anchored ^ for the whole message.
    return s.split(/\n(?=\[tool_use:|\[tool_result\])/).map(function(seg){
      var mu=seg.match(/^\[tool_use:([^\]]*)\]\s*([\s\S]*)$/);
      if(mu)return fold('🔧 tool_use: '+(mu[1]||'?')+' · '+foldSize(mu[2].length),mu[2]);
      var mr=seg.match(/^\[tool_result\]\s*([\s\S]*)$/);
      if(mr)return fold('📤 tool_result · '+foldSize(mr[1].length),mr[1]);
      // A file the user dragged into the chat (the adapter loads it as `[file:<name>]\n<content>`)
      var mf=seg.match(/^\[file:([^\]]*)\]\n([\s\S]*)$/);
      if(mf)return fold('📎 '+(mf[1]||'file')+' · '+foldSize(mf[2].length),mf[2]);
      // prose + fenced code: prose kept verbatim, each ``` block folded
      var parts=seg.split('```'),h='';
      for(var i=0;i<parts.length;i++){
        if(i%2===0){if(parts[i])h+='<div class="prose">'+stdEsc(parts[i])+'</div>';}
        else{var b=parts[i],nl=b.indexOf('\n'),lang=nl>0?b.slice(0,nl).trim():'',body=nl>0?b.slice(nl+1):b;
          h+=fold('‹/› '+(lang||'code')+' · '+foldSize(body.length),body);}
      }
      return h;
    }).join('')+attHtml(atts);
  }
  /**
   * ONE message drawer shared by BOTH places: the thread in the Sessions tab and the Preview box
   * of the Search tab. Each used to have its own style (user 2026-07-28: "the session look
   * differs from the search one"): Preview pasted the escaped text directly so it kept the label line
   * `[image:…]` right beside the thumbnail (one piece of information shown twice), did not fold
   * code/tool blocks, and labelled tool output "user". Two drawers = sure to drift apart.
   * `cap` = the maximum characters (Preview cuts to stay light; the Sessions tab passes empty = full).
   */
  function msgBlock(m,cap){
    var rl=msgRole(m),s=String(m.content||'');
    // Drop the label BEFORE cutting, so a label broken in half is never left behind.
    if(m.atts&&m.atts.length)s=s.split('\n').filter(function(l){return !IMG_LABEL.test(l.trim());}).join('\n').trim();
    if(cap&&s.length>cap)s=s.slice(0,cap)+'…';
    return '<div class="msg" data-role="'+stdEsc(rl)+'"><div class="who"><span class="tag '+stdEsc(rl)+'">'+
      stdEsc(rl==='tool'?t('sess.roleTool'):rl)+'</span>'+
      (m.timestamp?' · '+String(m.timestamp).slice(0,16).replace('T',' '):'')+
      (m.id?' · #'+m.id:'')+'</div><div class="body">'+msgHtml(s,m.atts)+'</div></div>';
  }
  // Title + info line. A session opened from Recall (⤢) may NOT be in svList yet → take the
  // meta from the /memory-session response itself; drop empty fields to end the " ·  · " strings.
  var svTitle='';
  function svInfo(meta,s){
    meta=meta||{};s=s||{};
    var ti=(meta.title&&String(meta.title).trim())||(s.title&&String(s.title).trim())||t('sess.untitled');
    svTitle=ti;zset('sessVTitle',String(ti).slice(0,72));
    var el=zid('sessVInfo');if(!el)return;
    var n=meta.messages!=null?meta.messages:(s.messages?s.messages.length:null);
    el.textContent=[zProjName(meta.project||s.project||'')||'',meta.source||s.source||'',meta.origin||'',meta.host||'',
      n==null?'':zN(n)+' messages',String(meta.startedAt||'').slice(0,16).replace('T',' ')].filter(Boolean).join(' · ');
    // data-base must be set AGAIN on every session change, otherwise the previous session's context sticks
    // to the next session's meta line.
    el.removeAttribute('data-base');
    if(svCur)svCtxInfo(svCur);
  }
  function openSess(sid){
    svCur=sid;renderSessList();
    // The session files panel (plan/25 §5 ②) — fail-open: gm.js not loaded yet ⇒ skip,
    // the conversation still opens normally. A side panel must never block the main screen.
    if(window.zSessionFiles)window.zSessionFiles(sid);
    var meta=svList.filter(function(s){return s.sessionId===sid;})[0]||{};
    var body=zid('sessVBody');if(!body)return;
    svInfo(meta,null);body.innerHTML='<div class="muted">…</div>';
    zGet('/memory-session?id='+encodeURIComponent(sid)).then(function(s){
      if(!s||!s.messages){body.innerHTML='<div class="muted">'+t('sess.notFound')+'</div>';svThread=null;return;}
      svInfo(meta,s);
      svThread={title:svTitle,messages:s.messages};
      body.innerHTML='<div class="thread">'+s.messages.map(function(m){return msgBlock(m,0);}).join('')+'</div>';
      body.scrollTop=0;
    }).catch(function(){body.innerHTML='<div class="muted">'+t('ph.err')+'</div>';});
  }
  function svExport(){
    if(!svThread){zToast(t('sess.pickFirst'));return;}
    var md='# '+svThread.title+'\n\n'+svThread.messages.map(function(m){return '## '+(m.role||'')+' · '+String(m.timestamp||'').slice(0,16).replace('T',' ')+'\n\n'+String(m.content||'');}).join('\n\n---\n\n');
    var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([md],{type:'text/markdown'}));a.download='session-'+(svCur||'export')+'.md';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1000);
  }
  // Title every session of the open session's project by the 02-48 rule (display titles - the source title is kept).
  function svRetitle(){
    var meta=svList.filter(function(s){return s.sessionId===svCur;})[0];
    if(!meta||!meta.project){zToast(t('sess.pickFirst'));return;}
    var q='/memory-retitle?root='+encodeURIComponent(meta.project);
    zPost(q+'&apply=0').then(function(r){
      if(!r||!r.ok){zToast(t('ph.err'));return;}
      if(!r.change){zToast(t('sess.retitleNone'));return;}
      zConfirm({title:t('sess.retitle'),body:t('sess.retitleQ').replace('{n}',zN(r.change)).replace('{p}',zProjName(meta.project)),okLabel:t('sess.retitle'),onOk:function(){
        zPost(q+'&apply=1').then(function(w){
          zToast(t('sess.retitleDone').replace('{n}',zN((w&&w.written)||0)));
          loadSessions();if(svCur)openSess(svCur);
        }).catch(function(){zToast(t('ph.err'));});
      }});
    }).catch(function(){zToast(t('ph.err'));});
  }
  // A public seam for other screens to open a session (the Files screen clicking a picture ⇒ back to exactly that conversation).
  // ONE shared function instead of every screen rebuilding the session-open path — the `zemory sweep` lesson
  // 12/09: two surfaces of one function must go through one door.
  window.zOpenSession=function(sid){if(sid)openSess(sid);};
  document.addEventListener('click',function(e){
    if(!e.target.closest)return;
    var li=e.target.closest('#sessList [data-sess]');if(li){openSess(li.dataset.sess);return;}
    if(e.target.id==='sessExport'){svExport();return;}
    if(e.target.id==='sessRetitle'){svRetitle();return;}
  });
  // Typing → asks the SERVER again (filtering over all 1,206 sessions, not the 120 loaded). Waits 250ms
  // so one query is not fired per key.
  var sessQT=null;
  document.addEventListener('input',function(e){
    if(!e.target||e.target.id!=='sessSearch')return;
    clearTimeout(sessQT);sessQT=setTimeout(loadSessions,250);
  });
