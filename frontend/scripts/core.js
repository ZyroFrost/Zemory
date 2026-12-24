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
  // TOAST in the right corner, STACKED, living ~5 s, with a close button — Streamlit's notice card style (user decision 2026-08-29:
  // *"every action has a notice popup appearing on the right"*). The old one: one line at the bottom middle, 2.6 s, not closable,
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
    // THE IDENTITY MARK of a dialog. A caller needing to know "is the open box mine" reads
    // this, NEVER comparing the title text on screen: that text goes through i18n, so changing the language or a
    // label breaks the comparison SILENTLY. One place did that (`/🚫|Đã bỏ qua|Ignored/`), patched in the same round.
    if(o.tag)d.dataset.dlg=o.tag;else delete d.dataset.dlg;
    zDlgOnOk=o.onOk||null;d.classList.add('on');
    if(o.focus){var f=d.querySelector(o.focus);if(f)setTimeout(function(){f.focus();},30);}
  }
  function zConfirm(o){zDialog({icon:o.danger?'⚠':'?',title:o.title,bodyHtml:'<div style="font-size:13px;line-height:1.6;white-space:pre-line">'+stdEsc(o.body||'')+'</div>',okLabel:o.okLabel,danger:o.danger,onOk:o.onOk});}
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
   * 🔴 Why (user reported 2026-09-10: *"I turned it off, you reopen and it is still the same, feature settings never
   * get saved"*): every switch flipped the button FIRST and sent after, and all three flip paths ended with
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
