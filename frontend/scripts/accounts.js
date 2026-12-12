// The Accounts page (plan/42 §5.3): every account of every agent, a bar per usage window, its web slot, the actions. This is
// It reads /accounts-preview; "Use" switches the Claude Code account of the whole machine (POST /accounts/use, plan/42 phase
// 2); the other buttons do not run yet. Also fills the rail chip: the active Claude Code account and its highest window.
var ACC_WARN=80,ACC_LIMIT=90; // the chip turns amber at 80 %, red at the auto-switch threshold (plan/42 §2.1: 90 %)
function accLeft(iso){if(!iso)return '';var ms=new Date(iso).getTime()-Date.now();if(!(ms>0))return t('acc.resetNow');
  var m=Math.round(ms/60000),d=Math.floor(m/1440),h=Math.floor(m%1440/60),mm=m%60;
  return t('acc.resetIn').replace('{t}',d?d+'d '+h+'h':h?h+'h '+mm+'m':mm+'m');}
function accLevel(p){return p>=ACC_LIMIT?'bad':p>=ACC_WARN?'warn':'ok';}
function accBar(w){var p=Math.max(0,Math.min(100,w.pct));
  return '<div class="acc-win"><span class="nm">'+stdEsc(w.name)+'</span><span class="acc-bar"><i class="'+accLevel(p)+'" style="width:'+p+'%"></i></span>'
    +'<b>'+p+'%</b><span class="muted">'+stdEsc(accLeft(w.resetsAt))+'</span></div>';}
function accRow(a,agent){
  var src=a.source==='none'?t('acc.srcNone'):t('acc.src_'+a.source)+(a.readAt?' · '+relTime(a.readAt).big:'');
  var act=function(k){return '<button class="btn sm" disabled title="'+stdEsc(t('acc.previewBtn'))+'">'+stdEsc(t('acc.act_'+k))+'</button>';};
  var use=agent==='claude-code'&&a.uuid?'<button class="btn sm primary" data-acc-use="'+stdEsc(a.uuid)+'" title="'+stdEsc(t('acc.useTip'))+'">'+stdEsc(t('acc.act_use'))+'</button>':act('use');
  return '<div class="acc-row'+(a.active?' on':'')+'"><div class="acc-id"><b>'+stdEsc(a.label)+'</b>'
    +(a.active?'<span class="pill ok">'+stdEsc(t('acc.active'))+'</span>':'')+(a.saved?' <span class="pill">'+stdEsc(t('acc.saved'))+'</span>':'')
    +(a.org?'<div class="muted">'+stdEsc(a.org)+'</div>':'')+'<div class="muted">'+stdEsc(src)+'</div></div>'
    +'<div class="acc-wins">'+(a.windows.length?a.windows.map(accBar).join(''):'<span class="muted">'+stdEsc(t('acc.noUsage'))+'</span>')+'</div>'
    +'<div class="acc-acts">'+(a.active?'':use)+act('run')+act('off')+'</div></div>';}
function accWeb(w){return '<span class="pill '+(w.connected?'ok':'warn')+'">'+stdEsc(t('acc.web').replace('{s}',w.slot))+' '+(w.connected?'✓':'⚠')+'</span>';}
function accGroup(g){
  return '<div class="card"><div class="card-h"><div class="t">'+stdEsc(t('acc.agent_'+g.agent))+' <span class="muted">· '+stdEsc(t('acc.svc_'+g.service))+'</span></div></div>'
    +'<div class="card-b">'+(g.accounts.length?g.accounts.map(function(a){return accRow(a,g.agent);}).join(''):'<div class="muted">'+stdEsc(t('acc.none'))+'</div>')
    +(g.web.length?'<div class="acc-webs"><span class="muted">'+stdEsc(t('acc.webSlots'))+'</span> '+g.web.map(accWeb).join(' ')+'</div>':'')+'</div></div>';}
function accAuto(){var row=function(k,v){return '<div class="row"><span class="nm">'+stdEsc(t('acc.auto_'+k))+'</span><b>'+stdEsc(v)+'</b></div>';};
  return '<div class="card frozen"><div class="card-h"><div class="t">'+stdEsc(t('acc.autoH'))+'</div></div><div class="card-b">'
    +row('state',t('acc.autoOff'))+row('threshold',ACC_LIMIT+'%')+row('gap','10%')+row('rest','5m')+row('strategy',t('acc.autoBest'))+'</div></div>';}
/** The rail chip: the active Claude Code account's highest window. */
function accChip(groups){var chip=zid('railAcc');if(!chip)return;
  var g=(groups||[]).filter(function(x){return x.agent==='claude-code';})[0],a=g&&g.accounts.filter(function(x){return x.active;})[0];
  if(!a||!a.windows.length){chip.style.display='none';return;}
  var top=a.windows.reduce(function(m,w){return w.pct>m.pct?w:m;},a.windows[0]),lv=accLevel(top.pct);
  chip.style.display='';chip.classList.toggle('warn',lv!=='ok');var d=chip.querySelector('.dot');if(d)d.className=lv==='ok'?'dot':'dot warn';
  zset('railAccN','Claude · '+top.name+' '+top.pct+'%');zset('railAccSub',a.label);}
function loadAccounts(){return zGet('/accounts-preview').then(function(r){var groups=(r&&r.groups)||[];accChip(groups);
  var box=zid('accBody');if(!box)return;
  box.innerHTML='<div class="acc-head"><span class="acc-note muted">'+stdEsc(t('acc.previewNote'))+'</span><button class="btn sm primary" id="accAddBtn">+ '+stdEsc(t('acc.addTitle'))+'</button></div>'
    +groups.map(accGroup).join('')+accAuto();
}).catch(function(){var box=zid('accBody');if(box)box.innerHTML='<div class="muted">'+stdEsc(t('acc.loadErr'))+'</div>';});}
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('.nav a[data-s="accounts"],#railAcc');if(a)loadAccounts();
  var u=e.target.closest&&e.target.closest('[data-acc-use]');if(!u)return;u.disabled=true;
  fetch('/accounts/use',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({agent:'claude-code',id:u.dataset.accUse})})
    .then(function(r){return r.json();}).then(function(r){
      if(r&&r.ok){zToast(t('acc.useDone').replace('{n}',r.label||''));loadAccounts();}else{u.disabled=false;zToast('✗ '+((r&&r.error)||t('acc.useFail')),'err');}})
    .catch(function(){u.disabled=false;zToast('✗ '+t('acc.useFail'),'err');});});
// the chip is filled at start and every five minutes (the cache it reads moves about that often)
loadAccounts();setInterval(loadAccounts,300000);
