// SPLIT FROM app.js 2026-08-06 — global scope (no IIFE), load order declared in app.html.
// A MECHANICAL cut that keeps behaviour; moving functions between files is a later round. See 06_CHANGES.
// The toolbox shared by EVERY screen: zid/zset/zGet/zPost · toast/dialog · stdMd · Z state.
// It used to be spread over lines 142-166 + 713-757 IN THE MIDDLE of the graph area — every cluster that seemed to depend on the graph
// turned out to depend only on this box. MUST LOAD FIRST.
  // ---- Reusable dialog (confirm + input) — replaces browser prompt()/confirm() ----
  // o:{icon,title,bodyHtml,okLabel,cancelLabel,danger,onOk,focus}. onOk() runs on
  // OK; return true to KEEP the dialog open (validation error / async in progress),
  // otherwise it closes. Async flows show progress via zDlgMsg() then zDlgClose().
  var zToastT=null;
  // TOAST in the right corner, STACKED, living ~5 s, with a close button — Streamlit's notice card style (2026-08-29: every action shows a notice on
  // the right). The old one: one line at the bottom middle, 2.6 s, not closable,
  // a later notice OVERWROTE the earlier ⇒ slow actions (ignore · prune · scan) looked as if nothing happened.
  // `kind`: '' | 'ok' | 'warn' | 'err' — only changes the border/icon; the text is the content.
  function zToast(x,kind,ms){var box=zid('zToasts');if(!box)return;
    var el=document.createElement('div');el.className='ztoast'+(kind?' '+kind:'');el.setAttribute('role','status');
    el.innerHTML='<span class="zt-msg"></span><button type="button" class="zt-x" aria-label="close" title="×">×</button>';
    el.querySelector('.zt-msg').textContent=x||'';
    var kill=function(){el.classList.add('out');setTimeout(function(){if(el.parentNode)el.parentNode.removeChild(el);},220);};
    el.querySelector('.zt-x').addEventListener('click',kill);
    box.appendChild(el);requestAnimationFrame(function(){el.classList.add('on');});
    var t=setTimeout(kill,ms||5000);el.addEventListener('mouseenter',function(){clearTimeout(t);});el.addEventListener('mouseleave',function(){t=setTimeout(kill,2000);});
    while(box.children.length>5)box.removeChild(box.firstChild); // no waterfall of notices covering the screen
    return el;}
  var zDlgOnOk=null;
  function zDlgMsg(x){zset('zDlgMsg',x||'');}
  function zDlgClose(){var d=zid('zDlg');if(d)d.classList.remove('on');zDlgOnOk=null;}
  // ── Identity icons — ONE source, used for the rail chips and the dialog titles alike ──────────────────
  // Single-colour stroke SVG, NO emoji: an emoji has a FIXED colour (📘 ignores `color`) so a chip cannot be coloured
  // by state, every platform draws it differently, and at small sizes it looks pasted on — the user named it rightly
  // "unprofessional" (2026-09-09). SVG follows `currentColor`, sharp at every size.
  var ZICON={
    app:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.8v7"/><path d="M5.2 5.6 8 2.8l2.8 2.8"/><path d="M3.2 11.2v1.4c0 .5.4.9.9.9h7.8c.5 0 .9-.4.9-.9v-1.4"/></svg>',
    std:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.6h5.2L12 5.4v8H4z"/><path d="M9.2 2.6v2.8H12"/><path d="M6 9.6l1.3 1.3 2.7-2.9"/></svg>',
    gates:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.2 3.2 4v3.7c0 3 2.1 5.2 4.8 6.1 2.7-.9 4.8-3.1 4.8-6.1V4z"/><path d="M6 8.1l1.4 1.4 2.7-2.8"/></svg>',
    health:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="5.9"/><path d="M5.4 8.2l1.9 1.9 3.4-3.9"/></svg>',
    acc:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="5.5" r="2.5"/><path d="M3 13.5c.8-2.4 2.7-3.5 5-3.5s4.2 1.1 5 3.5"/></svg>',
    expand:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.6 2.6h3.8v3.8"/><path d="M13.4 2.6 9.2 6.8"/><path d="M6.4 13.4H2.6V9.6"/><path d="M2.6 13.4l4.2-4.2"/></svg>'
  };
  // The icons of the buttons of the Chat page, in the same stroke.
  (function(p){Object.keys(p).forEach(function(k){ZICON[k]='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p[k]+'</svg>';});})({
    said:'<path d="M12.4 3H3.6c-.6 0-1.1.5-1.1 1.1v5.6c0 .6.5 1.1 1.1 1.1h4.8l2.8 2.5v-2.5h1.2c.6 0 1.1-.5 1.1-1.1V4.1c0-.6-.5-1.1-1.1-1.1z"/><path d="M5.2 5.8h5.6M5.2 8.1h3.4"/>',
    history:'<path d="M2.6 8a5.4 5.4 0 1 0 1.7-3.9L2.6 5.6"/><path d="M2.6 2.6v3h3"/><path d="M8 5.2V8l2 1.3"/>',
    plus:'<path d="M8 3v10M3 8h10"/>',
    menu:'<path d="M2.8 4.4h10.4M2.8 8h10.4M2.8 11.6h10.4"/>',
    folder:'<path d="M2.4 12.4V4.2c0-.4.3-.7.7-.7h3l1.4 1.6h5.4c.4 0 .7.3.7.7v6.6c0 .4-.3.7-.7.7H3.1c-.4 0-.7-.3-.7-.7z"/>',
    diff:'<path d="M8 2.8v6M5 5.8h6M5 12.8h6"/>',
    term:'<rect x="2.2" y="3" width="11.6" height="10" rx="1.4"/><path d="M4.9 6.3 6.8 8l-1.9 1.7M8.4 10H11"/>',
    hide:'<path d="M2 8s2.2-3.9 6-3.9S14 8 14 8s-2.2 3.9-6 3.9S2 8 2 8z"/><path d="M3 13 13 3"/>',
    slash:'<rect x="2.6" y="2.6" width="10.8" height="10.8" rx="2"/><path d="M9.6 5.2 6.4 10.8"/>',
    send:'<path d="M8 13V3.4M4 7.2l4-4 4 4"/>',
    hand:'<path d="M5 8.4V4.2a1 1 0 0 1 2 0V7M7 7V3.2a1 1 0 0 1 2 0V7M9 7V3.9a1 1 0 0 1 2 0v5.3c0 2.6-1.5 4.2-3.6 4.2-1.7 0-2.6-.8-3.4-2.2L2.9 9a.9.9 0 0 1 1.5-1L5 8.8"/>',
    code:'<path d="M5.6 4.6 2.4 8l3.2 3.4M10.4 4.6 13.6 8l-3.2 3.4"/>',
    plan:'<path d="M3 4.4h.1M3 8h.1M3 11.6h.1M5.6 4.4H13M5.6 8H13M5.6 11.6H13"/>',
    bolt:'<path d="M9 2.2 3.8 9H8l-1 4.8L12.2 7H8z"/>',
    stop:'<rect x="4.4" y="4.4" width="7.2" height="7.2" rx="1" fill="currentColor"/>',
    copy:'<rect x="5.6" y="5.6" width="7.6" height="7.6" rx="1.3"/><path d="M10.4 5.6V4c0-.7-.5-1.2-1.2-1.2H4c-.7 0-1.2.5-1.2 1.2v5.2c0 .7.5 1.2 1.2 1.2h1.6"/>',
    done:'<path d="M3.4 8.4l3.2 3 6-6.6"/>',
    warn:'<path d="M8 2.6 14 13H2z"/><path d="M8 6.6v3M8 11.3v.1"/>',
    close:'<path d="M4 4l8 8M12 4l-8 8"/>',
    power:'<path d="M8 2.4v5.4"/><path d="M4.7 4.5a5 5 0 1 0 6.6 0"/>',
    ask:'<circle cx="8" cy="8" r="5.9"/><path d="M6.3 6.5a1.75 1.75 0 1 1 2.5 1.6c-.5.3-.8.6-.8 1.1M8 11.2v.1"/>',
    clock:'<circle cx="8" cy="8" r="5.9"/><path d="M8 4.8V8l2.1 1.4"/>',
    find:'<circle cx="7" cy="7" r="4.3"/><path d="M10.2 10.2l3.2 3.2"/>',dots:'<path d="M3.4 8h.01M8 8h.01M12.6 8h.01" stroke-width="2.4"/>',
    undo:'<path d="M5.4 3.2 2.6 6l2.8 2.8"/><path d="M2.6 6h6.9a3.6 3.6 0 0 1 0 7.2H6.4"/>',
    pause:'<path d="M5.8 4v8M10.2 4v8"/>',
    up:'<path d="M4 9.8l4-4 4 4"/>',
    tok:'<circle cx="8" cy="8" r="5.9"/><path d="M5.7 5.9h4.6M8 5.9v4.7"/>',
    org:'<path d="M3.2 13.4V3.8L9 2.4v11M9 6.2h3.8v7.2M1.8 13.4h12.4"/><path d="M5.4 6h1.2M5.4 8.4h1.2M5.4 10.8h1.2"/>',
    chat:'<path d="M3.6 3h8.8c.6 0 1.1.5 1.1 1.1v5.6c0 .6-.5 1.1-1.1 1.1H7.6L4.8 13.3v-2.5H3.6c-.6 0-1.1-.5-1.1-1.1V4.1c0-.6.5-1.1 1.1-1.1z"/>',
    web:'<rect x="2.2" y="3" width="11.6" height="7.8" rx="1.2"/><path d="M5.6 13.4h4.8M8 10.8v2.6"/>',
    phone:'<rect x="4.6" y="2" width="6.8" height="12" rx="1.4"/><path d="M7.4 11.8h1.2"/>',
    mail:'<rect x="2.2" y="3.6" width="11.6" height="8.8" rx="1.2"/><path d="M2.8 4.8 8 8.8l5.2-4"/>',
    pen:'<path d="M12 7V5.4L9.2 2.6H4v10.8h2.6"/><path d="M9.2 2.6v2.8H12"/><path d="M8.6 13.4l.4-1.9 3.4-3.4 1.5 1.5-3.4 3.4z"/>',
    shield:'<path d="M8 2.2 3.2 4v3.7c0 3 2.1 5.2 4.8 6.1 2.7-.9 4.8-3.1 4.8-6.1V4z"/>',
    shieldOff:'<path d="M8 2.2 3.2 4v3.7c0 3 2.1 5.2 4.8 6.1 2.7-.9 4.8-3.1 4.8-6.1V4z"/><path d="M2.4 2.4l11.2 11.2"/>'
  });
  /** One small picture with its words in the tip alone: no word stands where a picture says it (the person, 29/12). */
  function zTip(icon,tip,tone){var w=stdEsc(tip).replace(/"/g,'&quot;');return '<span class="zst" data-m="'+icon+'" data-c="'+(tone||'')+'" role="img" aria-label="'+w+'" title="'+w+'">'+(ZICON[icon]||'')+'</span>';}
  // The state of a session, a run or a review as ONE mark, the same on every page: the key of its word -> [picture, colour]. `spin` (the flower of an agent at work), `dot` and `ring` are drawn by the style.
  var ZMARK={'ag.ss_working':['spin','ok'],'ag.ss_background':['spin','warn'],'ag.ss_waiting':['ask','warn'],'ag.ss_stuck':['warn','warn'],'ag.ss_idle':['dot'],'rm.off':['ring'],'rm.booked':['std','ok'],'rm.unbooked':['pen','warn'],'chat.loading':['ring'],'chat.need':['ask','warn'],
    'ag.idle':['ring'],'ag.st_waiting':['clock'],'ag.st_running':['spin','ok'],'ag.st_stalled':['warn','warn'],'ag.st_done':['done','ok'],'ag.st_failed':['close','bad'],'ag.st_budget':['warn','warn'],'ag.st_stopped':['stop'],'ag.st_rejected':['close'],
    'ag.vMatched':['gates','ok'],'ag.vBack':['undo','warn'],
    'rv.waiting':['clock'],'rv.running':['spin','ok'],'rv.asking':['ask','warn'],'rv.returned':['undo','warn'],'rv.noword':['ask'],'rv.aside':['pause','warn'],'rv.passed':['done','ok'],'rv.merged':['health','ok'],'rv.undone':['undo']};
  function zMark(key,more){var m=ZMARK[key]||['dot'];return zTip(m[0],t(key)+(more?' · '+more:''),m[1]);}
  /** The key of the word for the state of a session. */
  function zState(st){return st==='unknown'?'chat.loading':st==='off'?'rm.off':'ag.ss_'+st;}
  /** OPEN a panel FULL: move THE content already rendered into a big box — NO API call again, NO second
   *  viewer. The repo once removed `#sessDlg` because it re-rendered exactly the main viewer (recall.js
   *  §file head): two builders for one content drift sooner or later, and the reader does not know which
   *  copy is newer. Here the box is only a BIGGER FRAME for the same DOM. */
  function zExpandPanel(bodyId,title){
    var b=zid(bodyId);if(!b)return;
    var html=b.innerHTML;
    if(!html||!html.trim()){zToast(t('panel.expandEmpty'),'warn');return;}
    zDialog({iconHtml:ZICON.expand,title:title||'',size:'lg',bodyHtml:'<div class="zexpand">'+html+'</div>',
      okLabel:t('scope.detClose'),onOk:null});
  }
  document.addEventListener('click',function(e){
    var b=e.target.closest?e.target.closest('[data-expand]'):null;if(!b)return;
    e.stopPropagation();
    // The box title comes from THE panel title itself (`data-expand-from`) so the two never differ in
    // name; none ⇒ left empty, never invented.
    var src=zid(b.getAttribute('data-expand-from')||'');
    zExpandPanel(b.getAttribute('data-expand'),src?src.textContent:'');
  });
  // Fills every place that DECLARES `data-icon` — the markup only says "which icon here", it holds no drawing.
  document.querySelectorAll('[data-icon]').forEach(function(el){var k=el.getAttribute('data-icon');if(ZICON[k])el.innerHTML=ZICON[k];});
  function zDialog(o){var d=zid('zDlg');if(!d)return;o=o||{};
    // SIZE by exactly the three fixed steps (`03_STRUCTURE §5`: S 40% · M 60% · L 90%, THE SAME ratio
    // 16:9). The default keeps the shared box's S step; `size:'lg'` for long content like a full
    // conversation — S not enough ⇒ PICK A BIGGER STEP, never stretch the frame out of shape.
    var box=d.querySelector('.dlg');
    if(box){box.classList.toggle('lg',o.size==='lg');box.classList.toggle('sm',o.size!=='lg'&&o.size!=='md');} // 'md' = the base .dlg step (60%)
    // `iconHtml` gives the dialog THE SAME icon set as the chips — two places speaking of one thing must have the same
    // picture. None ⇒ still takes a character as before (backward compatible, every old call unchanged).
    var ic=zid('zDlgIcon');if(ic){if(o.iconHtml)ic.innerHTML=o.iconHtml;else ic.textContent=o.icon||'?';}
    zset('zDlgTitle',o.title||'');
    zid('zDlgBody').innerHTML=o.bodyHtml||'';zset('zDlgMsg','');
    var ok=zid('zDlgOk');ok.textContent=o.okLabel||'OK';ok.className='btn sm '+(o.danger?'danger':'primary');ok.disabled=false;
    zset('zDlgCancel',o.cancelLabel||t('addp.cancel'));
    // a second way on beside OK (`altLabel` + `onAlt`); none ⇒ the button is not there
    var alt=zid('zDlgAlt');if(alt)alt.remove();
    if(o.altLabel){alt=document.createElement('button');alt.id='zDlgAlt';alt.className='btn sm';alt.textContent=o.altLabel;alt.addEventListener('click',function(){zDlgClose();o.onAlt();});ok.parentNode.insertBefore(alt,ok);}
    // THE IDENTITY MARK of a dialog. A caller needing to know "is the open box mine" reads
    // this, NEVER comparing the title text on screen: that text goes through i18n, so changing the language or a
    // label breaks the comparison SILENTLY. One place did that (`/🚫|Đã bỏ qua|Ignored/`), patched in the same round.
    if(o.tag)d.dataset.dlg=o.tag;else delete d.dataset.dlg;
    zDlgOnOk=o.onOk||null;d.classList.add('on');
    if(o.focus){var f=d.querySelector(o.focus);if(f)setTimeout(function(){f.focus();},30);}
  }
  function zConfirm(o){zDialog({icon:o.danger?'⚠':'?',title:o.title,bodyHtml:'<div style="font-size:13px;line-height:1.6;white-space:pre-line">'+stdEsc(o.body||'')+'</div>',okLabel:o.okLabel,danger:o.danger,onOk:o.onOk,altLabel:o.altLabel,onAlt:o.onAlt});}
  document.addEventListener('click',function(e){
    if(e.target.id==='zDlgX'||e.target.id==='zDlg'||e.target.id==='zDlgCancel'){zDlgClose();return;}
    if(e.target.id==='zDlgOk'){if(zDlgOnOk){if(zDlgOnOk()!==true)zDlgClose();}else zDlgClose();return;}
  });
  document.addEventListener('keydown',function(e){if(e.key==='Enter'){var d=zid('zDlg');if(d&&d.classList.contains('on')){var tg=e.target&&e.target.tagName;if(tg!=='TEXTAREA'){e.preventDefault();if(zDlgOnOk){if(zDlgOnOk()!==true)zDlgClose();}else zDlgClose();}}}});
  // stdMd/stdEsc below: shared markdown renderer for harness + standard doc viewers (real .md fetched live).
  function stdEsc(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
  function stdMd(txt){return txt.split('\n').map(function(l){
    if(l.slice(0,3)==='## ')return '<div class="h h2">'+stdEsc(l.slice(3))+'</div>';
    if(l.charAt(0)==='#')return '<div class="h h1">'+stdEsc(l.replace(/^#+\s*/,''))+'</div>';
    if(l.charAt(0)==='>')return '<div class="q">'+stdEsc(l.replace(/^>\s?/,''))+'</div>';
    if(l.slice(0,2)==='- ')return '<div class="li">• '+stdEsc(l.slice(2))+'</div>';
    if(l.trim()==='')return '<div class="sp"></div>';
    return '<div>'+stdEsc(l)+'</div>';
  }).join('');}
  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 2 — REAL BACKEND WIRING. Elements marked .demo are MOCK (no real
  // backend) and left in place ON PURPOSE for review. Everything here is live.
  // ══════════════════════════════════════════════════════════════════════════
  function zid(id){return document.getElementById(id);}
  function zset(id,v){var e=zid(id);if(e)e.textContent=v;}
  function zN(n){return Number(n||0).toLocaleString();}
  function zK(n){return n<1000?String(n):n<1e6?(n/1e3).toFixed(1)+'k':(n/1e6).toFixed(1)+'M';}
  function zBytes(kb){var n=Number(kb||0);if(!n)return '0';if(n>1048576)return (n/1048576).toFixed(1)+' GB';if(n>1024)return (n/1024).toFixed(0)+' MB';return n+' KB';}
  function zProjName(p){return String(p||'').split(/[\\/]/).filter(Boolean).pop()||'(unknown)';}
  // Every piece of text here goes through i18n: this tile shows right on the home page so it is where Vietnamese leaks
  // most visibly when `lang=en` is on (measured 2026-08-12 while shooting the README pictures with the English UI).
  function relTime(iso){
    if(!iso)return {big:t('st.notSynced'),sub:'—'};
    var ts=new Date(iso).getTime();if(isNaN(ts))return {big:'—',sub:'—'};
    var s=Math.max(0,Math.floor((Date.now()-ts)/1000));
    var big=s<60?s+' '+t('rel.sec'):s<3600?Math.floor(s/60)+' '+t('rel.min'):s<86400?Math.floor(s/3600)+' '+t('rel.hour'):Math.floor(s/86400)+' '+t('rel.day');
    return {big:t('rel.ago').replace('{v}',big),sub:String(iso).slice(0,16).replace('T',' ')};
  }
  function pillFor(st){return st==='on'?'ok':st==='warn'?'warn':st==='off'?'warn':'dim';}
  function pillTxt(st){return st==='on'?'Healthy':st==='warn'?'Warning':st==='off'?'Off':'—';}
  function zGet(u){return fetch(u).then(function(r){return r.json();});}
  function zPost(u){return fetch(u,{method:'POST'}).then(function(r){return r.json();});}
  /** What the person says from a page: a line into a session, the answer to a permission question. It counts as typed by them, so a page that a
   *  program drives says that it is one, and the server turns it away (backend/src/util/person-door.ts). */
  function zSay(u,body){return fetch(u,{method:'POST',body:body,headers:navigator.webdriver?{'x-zemory-driven':'1'}:{}}).then(function(r){return r.json();});}
  /**
   * The text of a box a session is written from, with the pieces pasted into it marked the way the agent's terminal marks them: a pasted text is
   * somebody's words, and only what the person typed is their own (backend/src/docs/person-word.ts). `text()` gives the text with its marks,
   * `put(marked)` puts such a text back, `put('')` empties the box. A piece of fewer than 35 letters stays unmarked, as in the terminal.
   */
  function zPasteBox(id){
    var was='',spots=[]; // each pasted piece as [from, to), moved along when the text around it changes
    document.addEventListener('input',function(e){
      if(!e.target||e.target.id!==id)return;
      var now=e.target.value,a=0,b=0,least=Math.min(was.length,now.length);
      while(a<least&&was[a]===now[a])a++;
      while(b<least-a&&was[was.length-1-b]===now[now.length-1-b])b++;
      var end=was.length-b,grew=now.length-was.length; // was[a, end) is now[a, end+grew)
      spots=spots.map(function(s){
        if(s[1]<=a)return s;
        if(s[0]>=end)return [s[0]+grew,s[1]+grew];
        return s[0]<a&&s[1]>end?[s[0],s[1]+grew]:s[0]<a?[s[0],a]:s[1]>end?[end+grew,s[1]+grew]:[0,0]; // changed inside · at its end · at its head · gone
      }).filter(function(s){return s[1]>s[0];});
      if(/^insertFrom(Paste|Drop)/.test(e.inputType||'')&&end+grew-a>=35)spots.push([a,end+grew]);
      was=now;
    });
    return {
      text:function(){
        var v=zid(id).value,out='',at=0;
        if(v!==was){spots=[];was=v;} // set by code, not by the person
        spots.sort(function(x,y){return x[0]-y[0];}).forEach(function(s){
          if(s[0]<at)return;
          out+=v.slice(at,s[0])+'<pasted_content>'+v.slice(s[0],s[1]).replace(/<\/?pasted_content[^>]*>/g,'')+'</pasted_content>';at=s[1];
        });
        return (out+v.slice(at)).trim();
      },
      put:function(marked){
        was='';spots=[];
        String(marked).split(/<\/?pasted_content[^>]*>/).forEach(function(p,i){if(i%2)spots.push([was.length,was.length+p.length]);was+=p;});
        zid(id).value=was;
      },
    };
  }
  /**
   * SAVING A SETTING — flipping a switch is a promise "saved"; if it cannot be saved the promise must be WITHDRAWN, never silent.
   *
   * 🔴 Why (2026-09-10: a feature turned off was on again after a reopen, its setting was never saved): every switch flipped the button FIRST and
   * sent after, and all three flip paths ended with
   * `.catch(function(){})` — swallowing everything. The background off/busy ⇒ the button lit, nothing was written, and
   * nobody said so. Reopened, it went back as before ⇒ the user read it as "the app never saves". Exactly what
   * `02_RULES §A surface DIES WITH its background` forbids: **an empty shell that looks alive is the WORST failure, because it
   * raises no error, it LIES.**
   *
   * The three kinds of "could not save" must be caught alike — missing one leaves a path that lies:
   *   ① the call failed / could not be parsed (background dead, connection lost)
   *   ② HTTP outside 2xx
   *   ③ the background returns `{ok:false}` — took the request but REFUSED to write (e.g. `/set-realtime` when the hook could not be
   *      wired into the host). The quietest and oldest kind: the old `zPost` took it as a success.
   *
   * Returns a promise that **always resolves**: the payload when REALLY saved, `null` when not (already reported + reverted).
   * It never throws, so callers need no `catch` wrap — the very habit of an empty `catch` wrap bred this fault.
   */
  function zSave(url,revert){
    return fetch(url,{method:'POST'})
      .then(function(r){return r.json().catch(function(){return null;}).then(function(j){
        if(!r.ok)throw new Error('HTTP '+r.status);
        if(j&&j.ok===false)throw new Error(j.error||'refused');
        return j;
      });})
      .catch(function(e){
        try{if(typeof revert==='function')revert();}catch(_){}
        zToast(t('save.failed')+(e&&e.message?' ('+e.message+')':''),'warn');
        return null;
      });
  }
  var Z={status:null,mem:null,auto:null,checks:{}};
