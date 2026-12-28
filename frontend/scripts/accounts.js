// The Accounts page (plan/42 §5.3 · §5.4): one row per account (accounts-card.js) - usage bars against the account's own limit,
// the limit it may be used up to, Use (the whole machine), on/off, remove, its place in the priority list (dragged), its web slot;
// per agent the auto switch. Reads /accounts-preview; writes through /accounts/use · set · agent · remove and the web /connect.
// Also fills the rail chip: the active Claude Code account and its highest window.
var ACC_WARN_AT=50,ACC_BAD_AT=80; // the colour reads the usage itself (14/12: green under 50, amber to 80, red from 80); the account's own limit is a tick on the bar
function accLeft(iso){if(!iso)return '';var ms=new Date(iso).getTime()-Date.now();if(!(ms>0))return t('acc.resetNow');
  var m=Math.round(ms/60000),d=Math.floor(m/1440),h=Math.floor(m%1440/60),mm=m%60;
  return t('acc.resetIn').replace('{t}',d?d+'d '+h+'h':h?h+'h '+mm+'m':mm+'m');}
function accLevel(p){return p>=ACC_BAD_AT?'bad':p>=ACC_WARN_AT?'warn':'ok';}
/** The account in use at the head of the Chat page: its name and the cells of the Accounts table (accCell), or why there is no figure. */
function accStrip(g,a){var box=zid('topAcc');if(!box)return;var by={};((a&&a.windows)||[]).forEach(function(w){by[w.name]=w;});
  box.innerHTML=!a?'':'<span class="ta-n"><b title="'+stdEsc(a.label||'')+'">'+stdEsc(a.label||a.id)+'</b>'+accStale(a)+'</span>'+(a.windows.length?accWinNames(g).filter(function(n){return by[n];}).map(function(n){return accCell(by[n],a.limitPct);}).join('')
    :'<span class="muted">'+stdEsc(t('acc.noUsage')+accWhy(a.usageProblem))+'</span>');}
/** The rail chip: the active Claude Code account's highest window, coloured against that account's limit. */
function accChip(groups){var chip=zid('railAcc');if(!chip)return;
  var g=(groups||[]).filter(function(x){return x.agent==='claude-code';})[0],a=g&&g.accounts.filter(function(x){return x.active;})[0];accStrip(g,a);
  if(!a||!a.windows.length){chip.style.display='none';return;}
  var top=a.windows.reduce(function(m,w){return w.pct>m.pct?w:m;},a.windows[0]),lv=accLevel(top.pct,a.limitPct);
  chip.style.display='';chip.classList.toggle('warn',lv!=='ok');var d=chip.querySelector('.dot');if(d)d.className=lv==='ok'?'dot':'dot warn';
  zset('railAccN','Claude · '+top.name+' '+top.pct+'%');zset('railAccSub',a.label);}
var ACC_GROUPS=[],ACC_WEB={rows:[],platforms:[]},accDrag=null;
/** The agent tables and the Web chat table, from two reads (the web one costs ~1.6 s server side and is kept 5 min there). */
// usageNow (right after a sign-in): the usage is read again before the answer, so the row's "Sign in again" goes at once (17/12)
function loadAccounts(fresh,usageNow){if(accDrag)return Promise.resolve(); // a read in the middle of a drag would rebuild the rows under it
  return Promise.all([zGet('/accounts-preview'+(usageNow?'?fresh=1':'')),zGet('/accounts-web'+(fresh?'?fresh=1':'')).catch(function(){return ACC_WEB;})]).then(function(rs){
  var groups=(rs[0]&&rs[0].groups)||[];ACC_GROUPS=groups;ACC_WEB=rs[1]||ACC_WEB;accWatchPoll();accRefreshPoll(rs[0]);accRender();
}).catch(function(){var box=zid('accBody');if(box)box.innerHTML='<div class="muted">'+stdEsc(t('acc.loadErr'))+'</div>';});}
/** Draws the page from ACC_GROUPS / ACC_WEB as they stand - after a read, or at once after a switch (accUseNow). */
function accRender(){accChip(ACC_GROUPS);var box=zid('accBody');if(!box)return;
  box.innerHTML='<div class="acc-head" style="justify-content:flex-end"><button class="btn sm primary" id="accAddBtn">+ '+stdEsc(t('acc.addTitle'))+'</button></div>'
    +ACC_GROUPS.filter(function(g){return g.accounts.length;}).map(accGroupCards).join('')+accWebCard(ACC_WEB);}
/** A switch the daemon confirmed shows at once (15/12: the page waited 2-3 s for the usage read and the click looked stuck):
 *  the chosen Claude Code account becomes the one in use on the page, then the real read follows. */
function accUseNow(id){ACC_GROUPS.forEach(function(g){if(g.agent!=='claude-code')return;
  g.accounts.forEach(function(a){var me=(a.uuid||a.id)===id;a.active=me;if(me)a.recent=true;});});accRender();}
function accPost(path,body,okMsg,el,now){if(el)el.disabled=true;
  return fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(function(r){return r.json();})
    // busy (16/12): Claude Code held its login file through the whole wait - a warning to slow down, never a red failure
    .then(function(r){if(r&&r.ok){if(now)now(r);if(okMsg)zToast(okMsg(r));loadAccounts();}else{if(el)el.disabled=false;if(r&&r.busy)zToast('⚠ '+t('acc.useBusy'),'warn');else zToast('✗ '+((r&&r.error)||t('acc.useFail')),'err');}})
    .catch(function(){if(el)el.disabled=false;zToast('✗ '+t('acc.useFail'),'err');});}
/** Puts the dragged account in the place of the one it was dropped on, in its agent's priority list: dragged up it goes before
 *  that row, dragged down after it (14/12: before-only meant a drag downwards never moved anything). */
function accMoveTo(agent,id,onId){var g=ACC_GROUPS.filter(function(x){return x.agent===agent;})[0];if(!g||id===onId)return;
  var all=g.accounts.map(function(a){return a.uuid||a.id;}),from=all.indexOf(id),to=all.indexOf(onId);if(from<0||to<0)return;
  all.splice(from,1);all.splice(to,0,id);accPost('/accounts/agent',{agent:agent,order:all});}
document.addEventListener('dragstart',function(e){var c=e.target.closest&&e.target.closest('[data-acc-card]');if(!c)return;
  accDrag={id:c.dataset.accCard,agent:c.dataset.agent};c.classList.add('drag');try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',accDrag.id);}catch(_){}});
document.addEventListener('dragend',function(){accDrag=null;document.querySelectorAll('[data-acc-card].drag,[data-acc-card].drop').forEach(function(c){c.classList.remove('drag','drop');});});
document.addEventListener('dragover',function(e){var c=accDrag&&e.target.closest&&e.target.closest('[data-acc-card]');if(!c||c.dataset.agent!==accDrag.agent)return;
  e.preventDefault();document.querySelectorAll('[data-acc-card].drop').forEach(function(x){if(x!==c)x.classList.remove('drop');});c.classList.add('drop');});
document.addEventListener('drop',function(e){var c=accDrag&&e.target.closest&&e.target.closest('[data-acc-card]');if(!c||c.dataset.agent!==accDrag.agent)return;
  e.preventDefault();accMoveTo(accDrag.agent,accDrag.id,c.dataset.accCard);});
document.addEventListener('click',function(e){var q=function(s){return e.target.closest&&e.target.closest(s);};
  if(q('.nav a[data-s="accounts"],#railAcc'))loadAccounts();
  var u=q('[data-acc-use]');if(u)return accPost('/accounts/use',{agent:'claude-code',id:u.dataset.accUse},function(r){return t('acc.useDone').replace('{n}',r.label||'');},u,function(){accUseNow(u.dataset.accUse);});
  var rm=q('[data-acc-remove]');if(rm)return zConfirm({danger:true,title:t('acc.remove'),body:t(rm.dataset.agent==='codex'?'acc.removeAskCodex':rm.dataset.active?'acc.removeAskActive':'acc.removeAsk').replace('{n}',rm.dataset.label||''),okLabel:t('acc.remove'),
    onOk:function(){accPost('/accounts/remove',{agent:rm.dataset.agent,id:rm.dataset.accRemove},function(){return t('acc.removeDone').replace('{n}',rm.dataset.label||'');},rm);}});
  // ✕ on a web chat account: sign out, keep its chats (the person 14/12)
  var wr=q('[data-acc-web-remove]');if(wr)return zConfirm({danger:true,title:t('acc.webRemove'),body:t('acc.webRemoveAsk').replace('{n}',wr.dataset.label||''),okLabel:t('acc.webRemove'),
    onOk:function(){accPost('/accounts/web-remove',{source:wr.dataset.accWebRemove,account:wr.dataset.account},function(){return t('acc.webRemoveDone').replace('{n}',wr.dataset.label||'');},wr);}});
  // Reconnect / borrow: say what happened (signed in · waiting in the window it opened · why it failed), then read fresh
  // Sign in: an e-mail with chats but no slot of its own gets a NEW slot (the platform's slot holds another e-mail)
  var cn=q('[data-acc-connect],[data-acc-signin]');if(cn){cn.disabled=true;cn.textContent=t('conn.linking');var pf=encodeURIComponent(cn.dataset.accConnect||cn.dataset.accSignin);
    zPost(cn.dataset.accSignin?'/add-account?platform='+pf:'/connect?platform='+pf+'&account='+encodeURIComponent(cn.dataset.slot||'main'))
    .then(function(r){if(typeof openSignInView==='function')openSignInView(r);var w=r&&r.web&&r.web[0];
      if(!r||r.ok===false)zToast('✗ '+((r&&r.error)||t('acc.useFail')),'err');else{zToast(w&&w.status==='done'?t('acc.connDone'):t('conn.waiting'));if(!(w&&w.status==='done')&&typeof connWaitFor==='function')connWaitFor(cn.dataset.accConnect||cn.dataset.accSignin);}
      loadAccounts(true);}).catch(function(){cn.disabled=false;zToast('✗ '+t('acc.useFail'),'err');});}});
document.addEventListener('change',function(e){var el=e.target;if(!el||!el.dataset)return;
  // load a web chat account into memory or leave it out: the same provenance lane switch the Sources list used to carry
  if(el.dataset.webLane){var l={};try{l=JSON.parse(el.dataset.webLane);}catch(_){}var q=new URLSearchParams({origin:l.origin||'web',source:l.source||'',account:l.account||'',on:el.checked?'0':'1'});
    el.disabled=true;fetch('/set-scope-exclude?'+q.toString(),{method:'POST'}).then(function(){return loadAccounts(true);}).catch(function(){el.disabled=false;zToast('✗ '+t('acc.useFail'),'err');});return;}
  if(el.dataset.accOff)accPost('/accounts/set',{agent:el.dataset.agent,id:el.dataset.accOff,off:!el.checked});
  // "used up to N %" is stored as its reserve (100 - N); 100 or empty = no reserve: used up, then switched
  else if(el.dataset.accLimit){var v=Math.round(Number(el.value));accPost('/accounts/set',{agent:el.dataset.agent,id:el.dataset.accLimit,reservePct:v>0&&v<100?100-v:0});}
  else if(el.dataset.accAuto)accPost('/accounts/agent',{agent:el.dataset.accAuto,auto:el.checked},function(){return t(el.checked?'acc.autoOnDone':'acc.autoOffDone');});});
// the chip and the page are filled at start and every minute, so a reading the daemon took (each account every five minutes)
// shows within a minute; a round is skipped while the tab is hidden or a field is being typed in, so no edit is wiped
document.addEventListener('DOMContentLoaded',function(){loadAccounts();}); // after chrome.js (loaded later) defines t()
setInterval(function(){var a=document.activeElement;if(document.hidden||(a&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)))return;loadAccounts();},60000);

/** A sign-in comes back on the page by itself (13/12: "almost every sign-in does not come back as signed in"): while the daemon
 *  watches a sign-in window the page reads again every 6 s, and coming back to the app window reads at once. */
var ACC_POLL=null;
function accShown(){var b=zid('accBody');return !!(b&&b.offsetParent);}
// The page answers from the last usage readings; while a round of fresh reads runs (refreshing) it reads again (16/12, PC: 7-17.6 s)
var ACC_REFRESH=null,ACC_REFRESH_N=0;
function accRefreshPoll(r){if(ACC_REFRESH)return;if(!(r&&r.refreshing)){ACC_REFRESH_N=0;return;}
  if(++ACC_REFRESH_N>8||!accShown())return;ACC_REFRESH=setTimeout(function(){ACC_REFRESH=null;loadAccounts(false);},3000);}
function accWatchPoll(){if(ACC_POLL)return;var w=(ACC_WEB.rows||[]).some(function(r){return r.watching;});
  if(w&&accShown())ACC_POLL=setTimeout(function(){ACC_POLL=null;loadAccounts(true);},6000);}
window.addEventListener('focus',function(){if(accShown())loadAccounts(true);});
