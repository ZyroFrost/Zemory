// plan/44 §8 — the management tree on the Projects page: tab "Org chart" draws zemory at the top, each repo under the repo its
// marker names as owner, and the agents of a repo stacked under it in their own colour (so they never widen the tree). A node
// with many children is folded into one "+N" box until it is opened. The Grid tab shows the same agents as a line on each card
// (zAgentRow). One read (/agents-tree) feeds both and the Add agent tab (agents-add.js).
var AG_FOLD_AT=4,AG_OPEN={},AG_SEL='';
window.Z=window.Z||{};
function agA(s){return stdEsc(String(s==null?'':s)).replace(/"/g,'&quot;');} // an attribute value
function agKey(p){return String(p||'').replace(/\\/g,'/').toLowerCase();}
function agRole(r){return r==='root'?t('ag.roleRoot'):/-manager$/.test(r||'')?t('ag.roleMgr'):r==='dept'?t('ag.roleDept'):(r||'');}
/** Every node of the tree, depth first. */
function agNodes(n,out){out=out||[];if(!n)return out;out.push(n);(n.children||[]).forEach(function(c){agNodes(c,out);});return out;}
function agFind(root){var k=agKey(root);return agNodes(Z.agentTree&&Z.agentTree.tree).filter(function(n){return agKey(n.root)===k;})[0];}
/** The agents of one repo as a line on its card in the Grid tab ('' when it has none). */
function zAgentRow(root){var n=agFind(root);if(!n||!n.agents||!n.agents.length)return '';
  return '<div class="pagents">'+n.agents.map(function(a){return '<span class="agc" title="'+agA(a.job)+'">'+stdEsc(a.name)+'</span>';}).join('')+'</div>';}
function agAgents(n){if(!n.agents||!n.agents.length)return '';
  return '<div class="agl">'+n.agents.map(function(a){return '<span class="ag" title="'+agA(a.template+' · '+(a.model||'')+'\n'+(a.job||''))+'">'+stdEsc(a.name)+'</span>';}).join('')+'</div>';}
function agBox(n){var role=agRole(n.role),sel=agKey(n.root)===AG_SEL;
  return '<div class="nd'+(n.role==='root'?' root':'')+(sel?' sel':'')+'" data-ag-node="'+agA(n.root)+'" title="'+agA(n.root)+'"><b>'+stdEsc(n.name)+'</b>'
    +(role&&n.role!=='app'?'<div class="r"><span class="pill dim">'+stdEsc(role)+'</span></div>':'')+'</div>';}
function agLi(n){var kids=n.children||[],open=n.role==='root'||AG_OPEN[agKey(n.root)]||kids.length<=AG_FOLD_AT; // the top level is never folded
  var sub=!kids.length?'':open?'<ul>'+kids.map(agLi).join('')+'</ul>'
    :'<ul><li><div class="nd more" data-ag-open="'+agA(n.root)+'"><b>'+stdEsc(t('ag.more').replace('{n}',kids.length))+' ▸</b></div></li></ul>';
  return '<li>'+agBox(n)+agAgents(n)+sub+'</li>';}
function agDraw(){var box=zid('pjTree');if(!box)return;var d=Z.agentTree;
  if(!d||!d.tree){box.innerHTML='<div class="muted">'+stdEsc(t(d&&d.error?'ag.loadErr':'st.loading'))+'</div>';return;}
  box.innerHTML='<div class="org"><ul>'+agLi(d.tree)+'</ul></div>';}
/** Reads the tree once and redraws everything that shows it. */
function loadAgentTree(){return zGet('/agents-tree').then(function(r){Z.agentTree=r&&r.ok?r:{error:true};})
  .catch(function(){Z.agentTree={error:true};})
  .then(function(){agDraw();if(typeof agFormFill==='function')agFormFill();if(typeof pjRerender==='function')pjRerender();});}
document.addEventListener('click',function(e){var q=function(s){return e.target.closest&&e.target.closest(s);};
  var o=q('[data-ag-open]');if(o){AG_OPEN[agKey(o.dataset.agOpen)]=true;agDraw();return;}
  var nd=q('[data-ag-node]');if(nd){AG_SEL=agKey(nd.dataset.agNode);agDraw();return;} // a click selects, never opens (app-design §F10)
  if(q('.nav a[data-s="projects"]')||q('.tabs button[data-pj="tree"]')||q('.tabs button[data-pj="agent"]'))loadAgentTree();});
document.addEventListener('DOMContentLoaded',function(){loadAgentTree();});
