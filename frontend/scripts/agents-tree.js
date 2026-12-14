// plan/44 §8 — the management tree on the Projects page: tab "Org chart" puts zemory on top with the totals, then one lane
// per cluster manager listing the repos it manages (nested ones indented), and one lane for the repos directly under the top.
// Every box says its role, its sessions, its last update, a stale harness, and its agents in their own colour. Lanes wrap,
// so the page never scrolls sideways. The Grid tab shows the same agents on each card (zAgentRow); one read feeds all three tabs.
var AG_SEL='';
window.Z=window.Z||{};
function agA(s){return stdEsc(String(s==null?'':s)).replace(/"/g,'&quot;');} // an attribute value
function agKey(p){return String(p||'').replace(/\\/g,'/').toLowerCase();}
var AG_ROLE={'root':'ag.roleRoot','dept':'ag.roleDept','app':'ag.roleApp','app-data':'ag.roleAppData','log-center':'ag.roleLog','non-app':'ag.roleNon'};
function agRole(r){return AG_ROLE[r]?t(AG_ROLE[r]):/-manager$/.test(r||'')?t('ag.roleMgr'):(r||'');}
/** Every node of the tree, depth first. */
function agNodes(n,out){out=out||[];if(!n)return out;out.push(n);(n.children||[]).forEach(function(c){agNodes(c,out);});return out;}
function agFind(root){var k=agKey(root);return agNodes(Z.agentTree&&Z.agentTree.tree).filter(function(n){return agKey(n.root)===k;})[0];}
/** The agents of one repo as a line on its card in the Grid tab ('' when it has none). */
function zAgentRow(root){var n=agFind(root);if(!n||!n.agents||!n.agents.length)return '';
  return '<div class="pagents">'+n.agents.map(function(a){return '<span class="agc" title="'+agA(a.template+' · '+(a.model||'')+'\n'+(a.job||''))+'">'+stdEsc(a.name)+'</span>';}).join('')+'<span class="agi" title="'+agA(t('ag.idleTip'))+'">'+stdEsc(t('ag.idle'))+'</span></div>';}
/** What the memory knows of a repo (sessions, last update) and whether its harness is behind - the same sources as the Grid cards. */
function agInfo(root){var k=agKey(root),cov=(Z.mem&&Z.mem.coverage)||{};
  var p=(cov.projects||[]).filter(function(x){return x.host===cov.localHost&&agKey(x.path)===k;})[0]||{};
  var old=(Z.updStale||[]).concat(Z.updDead||[]).some(function(x){return agKey(x.root)===k;});
  return {sessions:p.sessions||0,last:p.last?String(p.last).slice(0,10):'',old:old};}
function agChips(n){return (n.agents||[]).map(function(a){return '<span class="ag" title="'+agA(a.template+' · '+(a.model||'')+'\n'+(a.job||''))+'">'+stdEsc(a.name)+'</span>';}).join('');}
function agMeta(n,kids,lead){var i=agInfo(n.root),m=lead?[lead]:[];
  if(kids&&!lead)m.push(t('ag.kids').replace('{n}',kids));
  m.push(zN(i.sessions)+' '+t('ag.sess'));m.push(i.last||'—');
  return '<div class="og-m">'+m.map(function(x){return '<span>'+stdEsc(x)+'</span>';}).join('')
    +(i.old?'<span class="og-old">'+stdEsc(t('proj.stdOld'))+'</span>':'')+'</div>';}
function agHead(n,cls,lead){var sel=agKey(n.root)===AG_SEL,ag=agChips(n),rc=/-manager$/.test(n.role||'')?'mgr':String(n.role||'');
  return '<div class="og-n '+cls+(sel?' sel':'')+'" data-ag-node="'+agA(n.root)+'" title="'+agA(n.root)+'">'
    +'<div class="og-t"><b>'+stdEsc(n.name)+'</b><span class="og-r r-'+agA(rc)+'">'+stdEsc(agRole(n.role))+'</span>'
    +'<button class="og-go" data-open-detail data-root="'+agA(n.root)+'" title="'+agA(t('pj.open'))+'">↗</button></div>'
    +agMeta(n,(n.children||[]).length,lead)+(ag?'<div class="og-a">'+ag+'</div>':'')+'</div>';}
/** A repo inside a lane, with what it manages indented under it. */
function agRow(n){var kids=n.children||[];
  return '<li>'+agHead(n,'row')+(kids.length?'<ul>'+kids.map(agRow).join('')+'</ul>':'')+'</li>';}
/** One lane: a cluster manager and the repos it manages; head=null for the repos directly under the top. */
function agLane(head,kids,title){var h=head?agHead(head,'head'):'<div class="og-n head plain"><div class="og-t"><b>'+stdEsc(title)+'</b></div><div class="og-m"><span>'+stdEsc(t('ag.kids').replace('{n}',kids.length))+'</span></div></div>';
  return '<section class="og-lane'+(head?'':' solo')+'">'+h+(kids.length?'<ul>'+kids.map(agRow).join('')+'</ul>':'')+'</section>';}
function agDraw(){var box=zid('pjTree');if(!box)return;var d=Z.agentTree;
  if(!d||!d.tree){box.innerHTML='<div class="muted">'+stdEsc(t(d&&d.error?'ag.loadErr':'st.loading'))+'</div>';return;}
  var top=d.tree,all=agNodes(top),kids=top.children||[];
  var mgr=kids.filter(function(c){return (c.children||[]).length;}),solo=kids.filter(function(c){return !(c.children||[]).length;});
  var nA=all.reduce(function(s,n){return s+(n.agents||[]).length;},0);
  var sum=t('ag.sum').replace('{r}',all.length-1).replace('{m}',mgr.length).replace('{a}',nA);
  box.innerHTML='<div class="og"><div class="og-top">'+agHead(top,'root',sum)+'</div><div class="og-lanes">'
    +mgr.map(function(m){return agLane(m,m.children);}).join('')+(solo.length?agLane(null,solo,t('ag.direct').replace('{r}',top.name)):'')+'</div></div>';}
/** Reads the tree once and redraws everything that shows it. */
function loadAgentTree(){return zGet('/agents-tree').then(function(r){Z.agentTree=r&&r.ok?r:{error:true};})
  .catch(function(){Z.agentTree={error:true};})
  .then(function(){agDraw();if(typeof agFormFill==='function')agFormFill();if(typeof pjRerender==='function')pjRerender();});}
document.addEventListener('click',function(e){var q=function(s){return e.target.closest&&e.target.closest(s);};
  var nd=!q('[data-open-detail]')&&q('[data-ag-node]');if(nd){AG_SEL=agKey(nd.dataset.agNode);agDraw();return;} // a click selects, never opens (app-design §F10)
  if(q('.nav a[data-s="projects"]')||q('.tabs button[data-pj="tree"]')||q('.tabs button[data-pj="agent"]'))loadAgentTree();});
document.addEventListener('DOMContentLoaded',function(){loadAgentTree();});
