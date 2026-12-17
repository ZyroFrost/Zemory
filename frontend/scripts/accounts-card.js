// The Accounts page (plan/42 §5.4; the person 13/12: the Accounts page manages, the Sources list only shows). Agent logins are
// rows of one table per agent - usage bars, the limit each may be used up to, Use - in the agent's priority order, dragged by
// their grip. Every web chat account (claude.ai and ChatGPT included) is one row of the Web chat table: sign-in state, chats
// pulled, load into memory, Reconnect / Sign in - so a web lane's state and switch live in one place. Kept short on purpose
// (app-design §F0): no section titles, no source line; Run in terminal and the tied folder stay in the CLI (`zemory account run`).
var ACC_WEB_NAME={chatgpt:'ChatGPT',claude:'Claude.ai',gemini:'Gemini',copilot:'GitHub Copilot',mscopilot:'Microsoft Copilot',m365copilot:'Microsoft 365 Copilot',
  grok:'Grok',deepseek:'DeepSeek',perplexity:'Perplexity',mistral:'Le Chat (Mistral)',qwen:'Qwen Chat',kimi:'Kimi'};
function accWebName(r){return (ACC_WEB_NAME[r.platform]||r.platform)+(/-cowork$/.test(r.source||'')?' Cowork':'');}
// One table per group (the person 13/12: one row per account): the header row and every row share the columns the table sets, so the bars,
// figures and switches of all rows line up; a column title is written once, never on each row. On a narrow screen a row wraps
// and each cell shows its own small label instead (.acc-lbl, .acc-cell .nm).
// a title takes the alignment of its cells ([text, class]: `num` right, `acc-sw` centred) - 14/12: the titles sat left over
// right-aligned counts and centred switches, so each read as the title of the next column
function accTh(heads){return '<div class="acc-tr acc-th" aria-hidden="true">'+heads.map(function(h){var x=Array.isArray(h)?h:[h,''];return '<span'+(x[1]?' class="'+x[1]+'"':'')+'>'+stdEsc(x[0])+'</span>';}).join('')+'</div>';}
function accLbl(k){return '<span class="acc-lbl muted">'+stdEsc(t(k))+'</span>';}
var ACC_WEB_COLS='minmax(110px,1fr) minmax(150px,1.6fr) 120px 70px 64px 150px';
/** One web chat account: platform · e-mail · sign-in state · chats pulled · load into memory · Reconnect when lost; Sign in when
 *  the e-mail has chats but no sign-in slot (another e-mail holds the platform's slot). */
function accWebRow(r){
  // chats whose owner is not known yet are no account: no sign-in state and no Sign in (web-owner.ts stamps them at the next pull)
  var st=!r.account?'orphan':r.state==='ok'?'ok':r.state==='none'?'none':r.state==='unknown'?'unknown':'lost';
  var lane=JSON.stringify({origin:'web',source:r.source,account:r.account});
  // chats with no owner: sign in the account they belong to (a new slot); its first pull claims them (web-owner.ts)
  var act=st==='orphan'?'<button class="btn sm" data-acc-signin="'+stdEsc(r.platform)+'" title="'+stdEsc(t('acc.signInOtherTip'))+'">'+stdEsc(t('acc.signInOther'))+'</button>'
    :st==='lost'?'<button class="btn sm" data-acc-connect="'+stdEsc(r.platform)+'" data-slot="'+stdEsc(r.slot)+'">'+stdEsc(t(r.canBorrow?'conn.borrow':'acc.reconnect'))+'</button>'
    :st==='none'?'<button class="btn sm" data-acc-signin="'+stdEsc(r.platform)+'">'+stdEsc(t('acc.signIn'))+'</button>':'';
  return '<div class="acc-tr" data-web-key="'+stdEsc(r.source+'|'+r.account)+'"><b>'+stdEsc(accWebName(r))+'</b>'
    +'<span class="acc-id'+(st==='orphan'?' acc-orphan':'')+'">'+(r.label?'<b title="'+stdEsc(r.label)+'">'+stdEsc(r.label)+'</b>':'<span class="muted">'+stdEsc(t(st==='orphan'?'acc.orphan':'acc.webOnly'))+'</span>'+(r.titles&&r.titles.length?'<span class="acc-titles muted" title="'+stdEsc(r.titles.join('\n'))+'">'+stdEsc(r.titles.join(' · '))+'</span>':''))+'</span>'
    +'<span><span class="pill '+(st==='ok'?'ok':st==='none'||st==='orphan'?'':'warn')+'">'+stdEsc(t('acc.web_'+st))+'</span></span>'
    +'<span class="num">'+accLbl('acc.colMsgs')+' '+zN(r.messages||0)+'</span>'
    +'<span class="acc-sw">'+accLbl('acc.colMem')+'<input type="checkbox" '+(r.included?'checked ':'')+"data-web-lane='"+stdEsc(lane)+"' aria-label=\""+stdEsc(t('acc.loadMem'))+'" title="'+stdEsc(t('acc.loadMem'))+'"></span>'
    +'<span class="acc-act">'+act+'<button class="acc-x" data-acc-web-remove="'+stdEsc(r.source)+'" data-account="'+stdEsc(r.account)+'" data-label="'+stdEsc(r.label||accWebName(r))+'" title="'+stdEsc(t('acc.webRemove'))+'" aria-label="'+stdEsc(t('acc.webRemove'))+'">✕</button></span></div>';
}
function accWebCard(web){var rows=(web&&web.rows)||[];
  return '<div class="card"><div class="card-h"><div class="t">'+stdEsc(t('acc.webChatH'))+'</div></div><div class="card-b">'
    +(rows.length?'<div class="acc-tbl" style="grid-template-columns:'+ACC_WEB_COLS+'">'+accTh(['',t('acc.colAcc'),t('acc.colState'),[t('acc.colMsgs'),'num'],[t('acc.colMem'),'acc-sw'],''])
      +rows.map(accWebRow).join('')+'</div>':'<div class="muted">'+stdEsc(t('acc.none'))+'</div>')+'</div></div>';}
/** The usage windows a group shows: every window one of its accounts reports, minus a side window (`7d · Fable`) none has used. */
function accWinNames(g){var seen=[],used={};g.accounts.forEach(function(a){(a.windows||[]).forEach(function(w){if(seen.indexOf(w.name)<0)seen.push(w.name);if(w.pct>0)used[w.name]=1;});});
  return seen.filter(function(n){return used[n]||n.indexOf('·')<0;});}
/** The day a window resets, short (`T6 19/12` · `Fri 19/12`); '' when unknown or already past. */
function accResetDay(iso){var d=iso?new Date(iso):null;if(!d||isNaN(d)||d.getTime()<=Date.now())return '';
  return d.toLocaleDateString(LANG==='en'?'en-GB':'vi-VN',{weekday:'short',day:'2-digit',month:'2-digit'});}
/** One usage cell: bar + figure, coloured against the account's own limit; under it the countdown to the reset and its day
 *  (13/12: the table had moved them into the tooltip, and the person reads them at a glance, as cswap showed them). */
function accCell(w,limit){if(!w)return '<span class="acc-cell muted">—</span>';var p=Math.max(0,Math.min(100,w.pct)),day=accResetDay(w.resetsAt);
  return '<span class="acc-cell" title="'+stdEsc(w.name+' · '+accLeft(w.resetsAt))+'"><span class="nm">'+stdEsc(w.name)+'</span><span class="acc-bar"><i class="'+accLevel(p)+'" style="width:'+p+'%"></i>'+(limit&&limit<100?'<s class="acc-tick" style="left:'+limit+'%"></s>':'')+'</span><b>'+p+'%</b>'
    +(w.resetsAt?'<span class="acc-rs muted">'+stdEsc(accLeft(w.resetsAt)+(day?' · '+day:''))+'</span>':'')+'</span>';}
/** Why a row has no figure (usageProblem code from the daemon) as words, or nothing. */
function accWhy(c){if(!c)return '';var m=/-(\d+)$/.exec(c),k=c==='no-refresh-token'?'noRefresh':c==='codex-running'?'codexRunning':/^refresh-/.test(c)?'refresh':c==='usage-unreachable'?'offline':/^usage-http/.test(c)?'usage':'';
  return k?' · '+t('acc.why.'+k).replace('{c}',m?'HTTP '+m[1]:c):' · '+c;}
/** A figure older than 10 minutes says when it was read (and, on hover, why no newer one came); a fresh one says nothing (16/12). */
function accStale(a){if(!a.readAt||!(a.windows||[]).length)return '';var d=new Date(a.readAt);if(Date.now()-d.getTime()<600000)return '';
  var p=function(n){return (n<10?'0':'')+n;},s=p(d.getHours())+':'+p(d.getMinutes())+(new Date().toDateString()===d.toDateString()?'':' '+p(d.getDate())+'/'+p(d.getMonth()+1));
  return '<span class="acc-stale" title="'+stdEsc(t('acc.staleTip')+accWhy(a.usageProblem))+'">'+stdEsc(t('acc.readAt').replace('{t}',s))+'</span>';}
/** The login of this row can no longer be renewed and its agent signs in through its own CLI (login.ts). */
function accNeedsLogin(a,g){return (g.agent==='claude-code'||g.agent==='codex')&&/^(refresh-|no-refresh-token$)/.test(a.usageProblem||'');}
// the action column is as wide as its widest button ("Đăng nhập lại"), whatever the font: rows are subgrids of the table
// (17/12: a fixed 64px, then 104px, still let the button spill over the switch column in the app window)
function accCols(n){return '36px minmax(150px,1.6fr) repeat('+n+',minmax(90px,1fr)) 82px 52px max-content 24px';}
/** One agent login, one row: grip · e-mail (+ in use) · a cell per window · use up to % · may be switched to · Use · remove. */
function accRow(a,g,names){
  var id=a.uuid||a.id,claude=g.agent==='claude-code'&&a.uuid,ag=' data-agent="'+stdEsc(g.agent)+'"',byName={};
  (a.windows||[]).forEach(function(w){byName[w.name]=w;});
  var cells=a.windows.length?names.map(function(n){return accCell(byName[n],a.limitPct);}).join('')
    :'<span class="acc-cell acc-nouse muted" style="grid-column:span '+Math.max(names.length,1)+'">'+stdEsc(t('acc.noUsage')+accWhy(a.usageProblem))+'</span>';
  return '<div class="acc-tr'+(a.active&&a.recent!==false?' on':'')+(a.off?' off':'')+'" draggable="true" data-acc-card="'+stdEsc(id)+'"'+ag+'>'
    +'<span class="acc-grip" title="'+stdEsc(t('acc.drag'))+'" aria-label="'+stdEsc(t('acc.drag'))+'">⋮⋮<b>'+stdEsc(String(a.rank||''))+'</b></span>'
    +'<span class="acc-id"><b title="'+stdEsc(a.label||'')+'">'+stdEsc(a.label||id)+'</b>'+(a.active?(a.recent===false?'<span class="pill">'+stdEsc(t('acc.signedIn'))+'</span>':'<span class="pill ok">'+stdEsc(t('acc.active'))+'</span>'):'')+accStale(a)+'</span>'
    +cells
    +'<span class="acc-lim">'+accLbl('acc.useUpTo')+'<input type="number" min="5" max="100" step="5" value="'+(a.limitPct||100)+'" data-acc-limit="'+stdEsc(id)+'"'+ag+' aria-label="'+stdEsc(t('acc.useUpTo'))+'">%</span>'
    +'<span class="acc-sw">'+accLbl('acc.colSwitch')+'<input type="checkbox" '+(a.off?'':'checked ')+'data-acc-off="'+stdEsc(id)+'"'+ag+' aria-label="'+stdEsc(t('acc.colSwitch'))+'" title="'+stdEsc(t('acc.switchTip'))+'"></span>'
    // a login that can no longer be renewed (refresh-* · no-refresh-token): the row says "sign in again", so it carries the
    // button that does it - the add dialog with this agent and e-mail filled in (16/12: the words stood with nothing to press)
    +'<span class="acc-act">'+(accNeedsLogin(a,g)?'<button class="btn sm primary" data-acc-relogin="'+stdEsc(g.agent)+'" data-email="'+stdEsc(a.label||'')+'" title="'+stdEsc(t('acc.reloginTip'))+'">'+stdEsc(t('acc.relogin'))+'</button>'
      :a.active||!claude?'':'<button class="btn sm primary" data-acc-use="'+stdEsc(id)+'" title="'+stdEsc(t('acc.useTip'))+'">'+stdEsc(t('acc.act_use'))+'</button>')+'</span>'
    // every row has its ✕; the one in use cannot go (switch first) and says so (14/12: no ✕ read as "cannot be removed")
    +'<span><button class="acc-x"'+(a.active&&g.agent!=='codex'?' disabled title="'+stdEsc(t('acc.removeActive'))+'"':' data-acc-remove="'+stdEsc(id)+'"'+ag+' data-label="'+stdEsc(a.label||'')+'" title="'+stdEsc(t('acc.remove'))+'"')+' aria-label="'+stdEsc(t('acc.remove'))+'">✕</button></span></div>';
}
function accGroupCards(g){
  var names=accWinNames(g),cols=accCols(Math.max(names.length,1));
  var auto=g.agent==='claude-code'?'<label class="acc-auto" title="'+stdEsc(t('acc.autoNote'))+'"><input type="checkbox" '+(g.auto?'checked ':'')+'data-acc-auto="'+stdEsc(g.agent)+'"> '+stdEsc(t('acc.autoOn'))+'</label>':'';
  return '<div class="card"><div class="card-h"><div class="t">'+stdEsc(t('acc.agent_'+g.agent))+'</div>'+auto+'</div>'
    +'<div class="card-b">'+(g.accounts.length?'<div class="acc-tbl" style="grid-template-columns:'+cols+'">'
      +accTh([t('acc.colRank'),t('acc.colAcc')].concat(names.length?names:['']).concat([t('acc.useUpTo'),[t('acc.colSwitch'),'acc-sw'],'','']))
      +g.accounts.map(function(a){return accRow(a,g,names);}).join('')+'</div>':'<div class="muted">'+stdEsc(t('acc.none'))+'</div>')
    +'</div></div>';
}
