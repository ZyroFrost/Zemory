// plan/44 §8 (A3) — the handoffs on the Agents tab: "Waiting for approval" shows only when a handoff waits (its four parts,
// Approve / Reject: the person's decision, Rule_Gate_105 Do 6), and "Handoff runs" lists the runs, newest first (time · from →
// to · goal · status · re-measured · cost; the result head is the row's tooltip). One read of GET /agents/runs feeds both. The reviews
// of the changes of the laws stand in the same list (plan/46 §7, reviews.js).
window.Z=window.Z||{};
function arA(s){return stdEsc(String(s==null?'':s)).replace(/"/g,'&quot;');}
function arWhen(iso){var d=iso?new Date(iso):null;if(!d||isNaN(d))return '—';var p=function(n){return n<10?'0'+n:''+n;};
  return p(d.getHours())+':'+p(d.getMinutes())+' '+p(d.getDate())+'/'+p(d.getMonth()+1);}
function arTo(r){return arA(r.from)+' → '+arA(r.to)+(r.agent?' / <span class="ag">'+stdEsc(r.agent)+'</span>':'');}
var AR_TONE={pending:'warn',waiting:'dim',running:'ok',stalled:'warn',done:'ok',failed:'warn',budget:'warn',stopped:'dim',rejected:'dim'};
function arPending(list){var box=zid('pjPending');if(!box)return;var wait=list.filter(function(r){return r.status==='pending';});
  if(!wait.length){box.innerHTML='';box.style.display='none';return;}
  box.style.display='';
  box.innerHTML='<div class="sys-grp">'+stdEsc(t('ag.pending'))+'</div>'+wait.map(function(r){var b=r.brief||{};
    var line=function(k,v){return '<div style="font-size:12px;margin-top:4px"><span class="muted">'+stdEsc(t(k))+':</span> '+stdEsc(v||'')+'</div>';};
    return '<div class="card ar-pend"><div class="card-b"><div style="display:flex;align-items:center;gap:8px;flex-wrap:nowrap">'
      +'<div style="min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>'+arTo(r)+'</b> <span class="muted">· $'+stdEsc(b.budgetUsd)+' · '+arWhen(r.createdAt)+'</span></div>'
      +'<button class="btn primary sm" data-ar-ok="'+arA(r.id)+'" style="flex:0 0 auto">'+stdEsc(t('ag.approve'))+'</button>'
      +'<button class="btn sm" data-ar-no="'+arA(r.id)+'" style="flex:0 0 auto">'+stdEsc(t('ag.reject'))+'</button></div>'
      +line('ag.goal',b.goal)+line('ag.inputs',b.inputs)+line('ag.done',b.done)+line('ag.ret',b.ret)+'</div></div>';}).join('');}
/** One row of the list: when, who gave it to whom, how it stands, what it cost; what it is about under it, the outcome as the tooltip. */
function arRow(r,who,marks,about,tip){return '<div class="disc-row" title="'+arA(tip||'')+'"><div style="min-width:0;flex:1">'
  +'<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span class="muted" style="font-size:11px">'+arWhen(r.startedAt||r.createdAt)+'</span>'
  +'<span class="nm">'+who+'</span>'+marks+(r.costUsd!=null?'<span class="muted" style="font-size:11px">$'+Number(r.costUsd).toFixed(2)+'</span>':'')+'</div>'
  +'<div class="muted" style="font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+stdEsc(about||'')+'</div></div></div>';}
function arList(list){var box=zid('pjRuns');if(!box)return;
  var at=function(r){return Date.parse(r.startedAt||r.createdAt)||0;};
  var rows=list.filter(function(r){return r.status!=='pending';}).concat(zReviews.all()).sort(function(a,b){return at(b)-at(a);});
  box.innerHTML='<div class="sys-grp">'+stdEsc(t('ag.runs'))+'</div>'+(rows.length?rows.map(arRun).join(''):'<div class="muted">'+stdEsc(t('ag.noRuns'))+'</div>');}
/** The runs of one agent, the newest last, for its room on the Chat page. */
function arOf(n,a){return (Z.agentRuns||[]).filter(function(x){return x.agent===a.name&&agKey(x.toRoot)===agKey(n.root);}).reverse().map(arRun).join('')||'<div class="muted">'+stdEsc(t('ag.noRuns'))+'</div>';}
/** One run or one review as a row. */
function arRun(r){var b=r.brief||{};
    if(!r.brief)return arRow(r,arTo({from:r.repo,to:r.to,agent:r.agent}),zReviews.pill(r),r.about,r.reason);
    var st='<span class="pill '+(AR_TONE[r.status]||'dim')+'">'+stdEsc(t('ag.st_'+r.status))+'</span>';
    var vf=r.verify?'<span class="pill '+(r.verify==='pass'?'ok':'warn')+'">'+stdEsc(t(r.verify==='pass'?'ag.vMatched':'ag.vBack'))+'</span>':'';
    return arRow(r,arTo(r),st+vf,b.goal,r.resultHead||r.error||r.note);}
/** The agent room (§5a ⑤): free RAM, every open agent session with the RAM it holds, the queue. */
function arRoom(d){var box=zid('pjRoom');if(!box)return;if(!d||!d.ok){box.innerHTML='';return;}
  var gb=function(mb){return (mb/1024).toFixed(1)+' GB';};
  var head=t('ag.roomSum').replace('{f}',gb(d.freeMb)).replace('{t}',gb(d.totalMb)).replace('{s}',d.sessions.length).replace('{r}',d.running).replace('{w}',d.waiting)+(d.stalled?' · '+t('ag.st_stalled')+' '+d.stalled:'');
  box.innerHTML='<div class="sys-grp">'+stdEsc(t('ag.room'))+'</div><div class="muted" style="font-size:12px;margin-bottom:4px">'+stdEsc(head)+'</div>'
    +d.sessions.map(function(s){return '<div class="disc-row"><div style="min-width:0;flex:1;display:flex;align-items:center;gap:6px;flex-wrap:wrap">'
      +'<span class="nm">'+stdEsc(s.repo)+'</span><span class="muted" style="font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0">'+stdEsc(s.name)+'</span>'
      +'<span class="pill '+(s.state==='stuck'?'warn':s.state==='working'?'ok':'dim')+'">'+stdEsc(t('ag.ss_'+s.state))+'</span></div>'
      +'<span class="muted" style="font-size:11.5px;flex:0 0 auto">'+(s.mb!=null?zN(s.mb)+' MB':'—')+'</span>'
      +(s.root?'<button class="btn sm" data-open-detail data-chat data-root="'+arA(s.root)+'" data-name="'+arA(s.repo)+'" title="'+arA(t('ag.msgTip'))+'" style="flex:0 0 auto">'+stdEsc(t('ag.msg'))+'</button>':'')+'</div>';}).join('');}
function loadAgentRuns(unseen){ // the RAM of every session holds the server for a second: it is read for the list on screen alone
  if(unseen!==true)zGet('/agents/room').then(arRoom).catch(function(){arRoom(null);});
  return Promise.all([zGet('/agents/runs'),zReviews.load()]).then(function(a){var r=a[0];Z.agentRuns=r&&r.ok?r.runs:[];}).catch(function(){Z.agentRuns=[];})
  .then(function(){arPending(Z.agentRuns);arList(Z.agentRuns);if(typeof agListDraw==='function')agListDraw();});}
function arDecide(id,ok){
  fetch(ok?'/agents/approve':'/agents/reject',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:id})})
    .then(function(r){return r.json();})
    .then(function(r){if(r&&r.ok)zToast(t(ok?'ag.approved':'ag.rejected').replace('{id}',id));else zToast((r&&r.error)||t('ag.decideFail'),'warn');})
    .catch(function(){zToast(t('ag.decideFail'),'warn');})
    .then(loadAgentRuns);}
document.addEventListener('click',function(e){var q=function(s){return e.target.closest&&e.target.closest(s);};
  var ok=q('[data-ar-ok]'),no=q('[data-ar-no]');
  if(ok){arDecide(ok.dataset.arOk,true);return;}
  if(no){arDecide(no.dataset.arNo,false);return;}
  // the room's Message button opens that repo's Chat (the one place a person writes to a session, plan/41 §6b): the shell opens
  // the detail on the same click, then its Chat tab is chosen
  var mc=q('[data-open-detail][data-chat]');
  if(mc){var nm=zid('projName');if(nm)nm.textContent=mc.dataset.name||'';
    setTimeout(function(){var ct=document.querySelector('#projDetail .tabs button[data-pd="chat"]');if(ct&&!ct.classList.contains('on'))ct.click();},0);return;}
  if(q('.nav a[data-s="projects"]')||q('.tabs button[data-pj="agents"]'))loadAgentRuns();});
document.addEventListener('DOMContentLoaded',function(){loadAgentRuns(!document.querySelector('.screen.on[data-s="projects"]'));});
