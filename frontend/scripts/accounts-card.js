// The Accounts page as cards (plan/42 §5.4, person 12/12: "mỗi thẻ là 1 tk, chứa đủ mọi tt"): one card is one person at one
// service, matched by e-mail - the agent login (usage bars, reserve, Use, Run in terminal, tied folder) and the web sign-in slot
// (state, last check, chats pulled, Reconnect) of the same e-mail sit on one card. Cards follow the agent's priority order.
function accKey(s){return String(s||'').trim().toLowerCase();}
/** The cards of one group: its accounts first (priority order), then web slots no account matched. */
function accCards(g){
  var cards=[],byMail={};
  g.accounts.forEach(function(a){var c={acc:a,web:[],mail:accKey(a.label)};cards.push(c);if(c.mail)byMail[c.mail]=c;});
  (g.web||[]).forEach(function(w){var c=w.who&&byMail[accKey(w.who)];if(c)c.web.push(w);else cards.push({acc:null,web:[w],mail:accKey(w.who)});});
  return cards;
}
function accWebBlock(w){
  var st=w.connected?'ok':w.state==='unknown'?'unknown':'lost';
  var when=w.checkedAt?relTime(w.checkedAt).big:'';
  return '<div class="acc-sec"><div class="acc-sec-h">'+stdEsc(t('acc.webH').replace('{s}',w.slot))+'</div>'
    +'<div class="acc-kv"><span class="pill '+(st==='ok'?'ok':'warn')+'">'+stdEsc(t('acc.web_'+st))+'</span>'
    +(w.who?'<span class="muted">'+stdEsc(w.who)+'</span>':'')+(when?'<span class="muted">'+stdEsc(t('acc.checked').replace('{t}',when))+'</span>':'')
    +'<span class="muted">'+stdEsc(t('acc.msgs').replace('{n}',zN(w.messages||0)))+'</span></div>'
    +(w.connected?'':'<div class="acc-acts"><button class="btn sm" data-acc-connect="'+stdEsc(w.platform)+'" data-slot="'+stdEsc(w.slot)+'">'+stdEsc(t(w.canBorrow?'conn.borrow':'acc.reconnect'))+'</button></div>')+'</div>';
}
function accCliBlock(a,g){
  var id=a.uuid||a.id,claude=g.agent==='claude-code'&&a.uuid,dir=(a.dirs&&a.dirs[0])||'';
  var btn=function(attr,k,on,primary,tip){return '<button class="btn sm'+(primary?' primary':'')+'" '+(on?attr+'="'+stdEsc(id)+'" title="'+stdEsc(t(tip))+'"':'disabled title="'+stdEsc(t('acc.previewBtn'))+'"')+'>'+stdEsc(t(k))+'</button>';};
  return '<div class="acc-sec"><div class="acc-sec-h">'+stdEsc(t('acc.cliH').replace('{a}',t('acc.agent_'+g.agent)))+'</div>'
    +'<div class="acc-wins">'+(a.windows.length?a.windows.map(function(w){return accBar(w,a.limitPct);}).join(''):'<span class="muted">'+stdEsc(t('acc.noUsage'))+'</span>')+'</div>'
    +'<div class="acc-kv muted">'+stdEsc(a.source==='none'?t('acc.srcNone'):t('acc.src_'+a.source)+(a.readAt?' · '+relTime(a.readAt).big:''))+'</div>'
    +'<div class="acc-set"><label>'+stdEsc(t('acc.reserve'))+' <input type="number" min="0" max="95" step="5" value="'+(a.reservePct||0)+'" data-acc-reserve="'+stdEsc(id)+'" data-agent="'+stdEsc(g.agent)+'" aria-label="'+stdEsc(t('acc.reserve'))+'">%</label>'
    +'<span class="muted">'+stdEsc(a.reservePct?t('acc.limitIs').replace('{p}',a.limitPct):t('acc.noLimit'))+'</span></div>'
    +(claude?'<div class="acc-set"><input class="acc-dir" value="'+stdEsc(dir)+'" placeholder="'+stdEsc(t('acc.dirPh'))+'" data-acc-dir="'+stdEsc(id)+'" aria-label="'+stdEsc(t('acc.dirPh'))+'"></div>':'')
    +'<div class="acc-acts">'+(a.active?'':btn('data-acc-use','acc.act_use',claude,true,'acc.useTip'))+btn('data-acc-run','acc.act_run',claude,false,'acc.runTip')+'</div></div>';
}
function accCard(c,g,i,n){
  var a=c.acc,id=a&&(a.uuid||a.id);
  var head='<div class="acc-card-h">'+(a?'<span class="acc-rank">#'+a.rank+'</span><span class="acc-mv"><button class="cbtn" data-acc-mv="-1" data-id="'+stdEsc(id)+'" data-agent="'+stdEsc(g.agent)+'"'+(i===0?' disabled':'')+' aria-label="'+stdEsc(t('acc.up'))+'">↑</button>'
      +'<button class="cbtn" data-acc-mv="1" data-id="'+stdEsc(id)+'" data-agent="'+stdEsc(g.agent)+'"'+(i>=n-1?' disabled':'')+' aria-label="'+stdEsc(t('acc.down'))+'">↓</button></span>':'')
    +'<div class="acc-id"><b>'+stdEsc((a&&a.label)||c.mail||t('acc.webOnly'))+'</b>'+(a&&a.org?'<div class="muted">'+stdEsc(a.org)+'</div>':'')+'</div>'
    +(a&&a.active?'<span class="pill ok">'+stdEsc(t('acc.active'))+'</span>':'')+(a&&a.saved?'<span class="pill">'+stdEsc(t('acc.saved'))+'</span>':'')
    +(a?'<label class="acc-off"><input type="checkbox" '+(a.off?'':'checked ')+'data-acc-off="'+stdEsc(id)+'" data-agent="'+stdEsc(g.agent)+'"> '+stdEsc(t('acc.on'))+'</label>':'')+'</div>';
  return '<div class="acc-card'+(a&&a.active?' on':'')+(a&&a.off?' off':'')+'">'+head+(a?accCliBlock(a,g):'')+c.web.map(accWebBlock).join('')+'</div>';
}
function accGroupCards(g){
  var cards=accCards(g),n=g.accounts.length;
  var auto=g.agent==='claude-code'?'<label class="acc-auto"><input type="checkbox" '+(g.auto?'checked ':'')+'data-acc-auto="'+stdEsc(g.agent)+'"> '+stdEsc(t('acc.autoOn'))+'</label>':'';
  // the one door to add a web slot (plan/42 §5.4): the same data-conn / data-addacct buttons the sign-in flow of sources.js serves
  var plat={'claude-code':'claude','codex':'chatgpt'}[g.agent],linked=(g.web||[]).some(function(w){return w.connected;});
  var addWeb=!plat?'':linked?'<button class="btn sm" data-addacct="'+plat+'">'+stdEsc(t('src.addMore'))+'</button>':'<button class="btn sm" data-conn="'+plat+'" data-acct="main">'+stdEsc(t('src.addLogin'))+'</button>';
  return '<div class="card"><div class="card-h"><div class="t">'+stdEsc(t('acc.agent_'+g.agent))+' <span class="muted">· '+stdEsc(t('acc.svc_'+g.service))+'</span></div>'+addWeb+auto+'</div>'
    +'<div class="card-b">'+(cards.length?'<div class="acc-cards">'+cards.map(function(c,i){return accCard(c,g,i,n);}).join('')+'</div>':'<div class="muted">'+stdEsc(t('acc.none'))+'</div>')
    +(g.agent==='claude-code'?'<div class="muted acc-note">'+stdEsc(t('acc.autoNote'))+'</div>':'')+'</div></div>';
}
