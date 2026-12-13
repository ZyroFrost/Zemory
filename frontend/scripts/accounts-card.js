// The Accounts page (plan/42 §5.4; the person 13/12: the Accounts page manages, the Sources list only shows). Agent logins are
// cards - usage bars, the limit each may be used up to, Use - in the agent's priority order, dragged by their grip. Every web
// chat account (claude.ai and ChatGPT included) is one row of the Web chat card: sign-in state, chats pulled, load into memory,
// Reconnect - so a web lane's state and switch live in one place. Kept short on purpose (app-design §F0, the person 13/12):
// no section titles, no source line, no "saved" badge; Run in terminal and the tied folder stay in the CLI (`zemory account run`).
function accKey(s){return String(s||'').trim().toLowerCase();}
var ACC_WEB_NAME={chatgpt:'ChatGPT',claude:'Claude.ai',gemini:'Gemini',copilot:'GitHub Copilot',mscopilot:'Microsoft Copilot',m365copilot:'Microsoft 365 Copilot',
  grok:'Grok',deepseek:'DeepSeek',perplexity:'Perplexity',mistral:'Le Chat (Mistral)',qwen:'Qwen Chat',kimi:'Kimi'};
function accWebName(r){return (ACC_WEB_NAME[r.platform]||r.platform)+(/-cowork$/.test(r.source||'')?' Cowork':'');}
/** One web chat account: platform · e-mail · sign-in state · chats pulled · load into memory · Reconnect when lost. */
function accWebRow(r){
  var st=r.state==='ok'?'ok':r.state==='none'?'none':r.state==='unknown'?'unknown':'lost';
  var lane=JSON.stringify({origin:'web',source:r.source,account:r.account});
  return '<div class="acc-wrow" data-web-key="'+stdEsc(r.source+'|'+r.account)+'"><b>'+stdEsc(accWebName(r))+'</b><span class="acc-wmail">'+stdEsc(r.label||r.account)+'</span>'
    +'<span class="pill '+(st==='ok'?'ok':st==='none'?'':'warn')+'">'+stdEsc(t('acc.web_'+st))+'</span>'
    +'<span class="muted">'+stdEsc(t('acc.msgs').replace('{n}',zN(r.messages||0)))+'</span>'
    +'<label class="acc-off"><input type="checkbox" '+(r.included?'checked ':'')+"data-web-lane='"+stdEsc(lane)+"'> "+stdEsc(t('acc.loadMem'))+'</label>'
    +(st==='lost'?'<button class="btn sm" data-acc-connect="'+stdEsc(r.platform)+'" data-slot="'+stdEsc(r.slot)+'">'+stdEsc(t(r.canBorrow?'conn.borrow':'acc.reconnect'))+'</button>':'')+'</div>';
}
function accWebCard(web){var rows=(web&&web.rows)||[];
  return '<div class="card"><div class="card-h"><div class="t">'+stdEsc(t('acc.webChatH'))+'</div></div><div class="card-b">'
    +(rows.length?'<div class="acc-wrows">'+rows.map(accWebRow).join('')+'</div>':'<div class="muted">'+stdEsc(t('acc.none'))+'</div>')+'</div></div>';}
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
    +head+body+'</div>';
}
function accGroupCards(g){
  var cards=g.accounts.map(function(a){return {acc:a,mail:accKey(a.label)};});
  var auto=g.agent==='claude-code'?'<label class="acc-auto" title="'+stdEsc(t('acc.autoNote'))+'"><input type="checkbox" '+(g.auto?'checked ':'')+'data-acc-auto="'+stdEsc(g.agent)+'"> '+stdEsc(t('acc.autoOn'))+'</label>':'';
  return '<div class="card"><div class="card-h"><div class="t">'+stdEsc(t('acc.agent_'+g.agent))+'</div>'+auto+'</div>'
    +'<div class="card-b">'+(cards.length?'<div class="acc-cards">'+cards.map(function(c){return accCard(c,g);}).join('')+'</div>':'<div class="muted">'+stdEsc(t('acc.none'))+'</div>')
    +'</div></div>';
}
