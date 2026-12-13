// The Accounts page as cards (plan/42 §5.4): one card is one person at one service, matched by e-mail - the agent login (usage
// bars, the limit it may be used up to, Use) and the web sign-in slot of the same e-mail sit on one card. Cards follow the
// agent's priority order and are dragged by their grip to reorder it. Kept short on purpose (app-design §F0, the person 13/12):
// no section titles, no source line, no "saved" badge; Run in terminal and the tied folder stay in the CLI (`zemory account run`).
function accKey(s){return String(s||'').trim().toLowerCase();}
/** The cards of one group: its accounts first (priority order), then web slots no account matched. */
function accCards(g){
  var cards=[],byMail={};
  g.accounts.forEach(function(a){var c={acc:a,web:[],mail:accKey(a.label)};cards.push(c);if(c.mail)byMail[c.mail]=c;});
  (g.web||[]).forEach(function(w){var c=w.who&&byMail[accKey(w.who)];if(c)c.web.push(w);else cards.push({acc:null,web:[w],mail:accKey(w.who)});});
  return cards;
}
/** The web slot in one line: its state, chats pulled, and Reconnect only when the sign-in is lost. */
function accWebLine(w){
  var st=w.connected?'ok':w.state==='unknown'?'unknown':'lost';
  return '<div class="acc-web"><span class="pill '+(st==='ok'?'ok':'warn')+'">'+stdEsc(t('acc.webH').replace('{s}',w.slot))+' · '+stdEsc(t('acc.web_'+st))+'</span>'
    +'<span class="muted">'+stdEsc(t('acc.msgs').replace('{n}',zN(w.messages||0)))+'</span>'
    +(w.connected?'':'<button class="btn sm" data-acc-connect="'+stdEsc(w.platform)+'" data-slot="'+stdEsc(w.slot)+'">'+stdEsc(t(w.canBorrow?'conn.borrow':'acc.reconnect'))+'</button>')+'</div>';
}
function accCard(c,g){
  var a=c.acc,id=a&&(a.uuid||a.id),claude=a&&g.agent==='claude-code'&&a.uuid;
  // row 1 never wraps (app-base §F13): grip · name (the part that shrinks) · in-use badge · on/off · remove, anchored right
  var head='<div class="acc-card-h">'+(a?'<span class="acc-grip" title="'+stdEsc(t('acc.drag'))+'" aria-label="'+stdEsc(t('acc.drag'))+'">⋮⋮</span>':'')
    +'<div class="acc-id"><b>'+stdEsc((a&&a.label)||c.mail||t('acc.webOnly'))+'</b></div>'
    +(a?'<span class="acc-tools">'+(a.active?'<span class="pill ok">'+stdEsc(t('acc.active'))+'</span>':'')
      +'<label class="acc-off"><input type="checkbox" '+(a.off?'':'checked ')+'data-acc-off="'+stdEsc(id)+'" data-agent="'+stdEsc(g.agent)+'"> '+stdEsc(t('acc.on'))+'</label>'
      +(a.active?'':'<button class="cbtn" data-acc-remove="'+stdEsc(id)+'" data-agent="'+stdEsc(g.agent)+'" data-label="'+stdEsc(a.label||'')+'" aria-label="'+stdEsc(t('acc.remove'))+'" title="'+stdEsc(t('acc.remove'))+'">✕</button>')+'</span>':'')+'</div>';
  var body=a?'<div class="acc-wins">'+(a.windows.length?a.windows.map(function(w){return accBar(w,a.limitPct);}).join(''):'<span class="muted">'+stdEsc(t('acc.noUsage'))+'</span>')+'</div>'
    +'<div class="acc-set"><label>'+stdEsc(t('acc.useUpTo'))+' <input type="number" min="5" max="100" step="5" value="'+(a.limitPct||100)+'" data-acc-limit="'+stdEsc(id)+'" data-agent="'+stdEsc(g.agent)+'" aria-label="'+stdEsc(t('acc.useUpTo'))+'">%</label>'
    +(a.active||!claude?'':'<button class="btn sm primary" data-acc-use="'+stdEsc(id)+'" title="'+stdEsc(t('acc.useTip'))+'">'+stdEsc(t('acc.act_use'))+'</button>')+'</div>':'';
  return '<div class="acc-card'+(a&&a.active?' on':'')+(a&&a.off?' off':'')+'"'+(a?' draggable="true" data-acc-card="'+stdEsc(id)+'" data-agent="'+stdEsc(g.agent)+'"':'')+'>'
    +head+body+c.web.map(accWebLine).join('')+'</div>';
}
function accGroupCards(g){
  var cards=accCards(g);
  var auto=g.agent==='claude-code'?'<label class="acc-auto" title="'+stdEsc(t('acc.autoNote'))+'"><input type="checkbox" '+(g.auto?'checked ':'')+'data-acc-auto="'+stdEsc(g.agent)+'"> '+stdEsc(t('acc.autoOn'))+'</label>':'';
  // the one door to add a web slot (plan/42 §5.4): the same data-conn / data-addacct buttons the sign-in flow of sources.js serves
  var plat={'claude-code':'claude','codex':'chatgpt'}[g.agent],linked=(g.web||[]).some(function(w){return w.connected;});
  var addWeb=!plat?'':linked?'<button class="btn sm" data-addacct="'+plat+'">'+stdEsc(t('src.addMore'))+'</button>':'<button class="btn sm" data-conn="'+plat+'" data-acct="main">'+stdEsc(t('src.addLogin'))+'</button>';
  return '<div class="card"><div class="card-h"><div class="t">'+stdEsc(t('acc.agent_'+g.agent))+'</div>'+addWeb+auto+'</div>'
    +'<div class="card-b">'+(cards.length?'<div class="acc-cards">'+cards.map(function(c){return accCard(c,g);}).join('')+'</div>':'<div class="muted">'+stdEsc(t('acc.none'))+'</div>')
    +'</div></div>';
}
