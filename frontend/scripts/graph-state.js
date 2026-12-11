// What a node's state is, drawn on the graph (plan/13 §0c): a part's copy against HS at the repo level (backend `state`, the
// measure of law-sync), a repo's missing gates at the workspace level (/repo-gates, the same rows as the Repo gates box). The
// state is a node's BORDER; its fill stays its kind (app-design §F11). Also: hover lights a node and its neighbours, labels
// follow the zoom, and the right-hand panels speak of the workspace at level 1. Loaded after graph-levels.js.
var gGates={},G_STATES=['edited','behind','gaps'];
function gRootKey(r){return String(r||'').replace(/\\/g,'/').replace(/\/+$/,'').toLowerCase();}
/** The gate rows of every repo, by root, for level 1 (cached by the server for five minutes). */
function gLoadGates(){zGet('/repo-gates').then(function(r){gGates={};((r&&r.repos)||[]).forEach(function(g){gGates[gRootKey(g.root)]=g;});
  if(gLevel==='workspace'&&gData)paintProjGraph(gData);}).catch(function(){});}
function gNodeState(nd){if(!nd)return '';if(nd.state==='edited'||nd.state==='behind')return nd.state;
  var g=gLevel==='workspace'&&nd.root?gGates[gRootKey(nd.root)]:null;return g&&g.gaps>0?'gaps':'';}
function gStateCls(nd){var s=gNodeState(nd);return s?' st-'+s:'';}
function gStateTip(nd){var s=gNodeState(nd);if(!s)return '';var g=s==='gaps'?gGates[gRootKey(nd.root)]:null;
  return ' · '+t('graph.st_'+s).replace('{n}',g?g.gaps:'');}
/** One chip per state that is present, counted; none when the level has no state to tell. */
function gStateLegend(nodes){var cnt={};(nodes||[]).forEach(function(n){var s=gNodeState(n);if(s)cnt[s]=(cnt[s]||0)+1;});
  return G_STATES.filter(function(s){return cnt[s];}).map(function(s){
    return '<span class="lg st st-'+s+'" title="'+stdEsc(t('graph.stTip_'+s))+'"><span class="dot"></span>'+stdEsc(t('graph.stName_'+s))+' <span class="n">'+cnt[s]+'</span></span>';}).join('');}
/** The inspector's line for a node's state: what it is against HS, or how many gates the repo misses. */
function gStateRow(nd){var s=gNodeState(nd)||(nd.state==='current'?'current':'');if(!s)return '';
  return '<div class="row"><span class="nm">'+stdEsc(t('graph.stRow'))+'</span><b class="st-txt st-'+s+'">'+stdEsc(t('graph.stName_'+s))+'</b></div>';}
// ── after every paint: the level-1 panels, and labels that follow the zoom ──
function gAfterPaint(){gZoomLabels();
  var trend=zid('gTrend'),card=trend&&trend.closest('.card');if(card)card.classList.toggle('frozen',gLevel==='workspace');
  if(gLevel!=='workspace'||!gState)return;
  var nodes=gState.nodes,bad=nodes.filter(function(n){return gNodeState(n)==='gaps';});
  var ins=zid('gInspect');if(ins&&!gSelIds.length)ins.innerHTML='<b style="font-size:13px">'+stdEsc(t('graph.lvWorkspace'))+'</b>'
    +'<div class="row" style="margin-top:6px"><span class="nm">'+stdEsc(t('graph.wsRepos'))+'</span><b>'+nodes.length+'</b></div>'
    +'<div class="row" style="border:0"><span class="nm">'+stdEsc(t('graph.wsGaps'))+'</span><b>'+bad.length+'</b></div>';
  var ck=zid('gChecks');if(ck)ck.innerHTML=bad.length?bad.map(function(n,i){var g=gGates[gRootKey(n.root)];
    return '<div class="row"'+(i===bad.length-1?' style="border:0"':'')+'><div class="l"><span class="pill warn">'+g.gaps+'</span>'
      +'<a class="nm" data-gopen="'+stdEsc(n.id)+'">'+stdEsc(n.label)+'</a></div></div>';}).join('')
    :'<div class="muted" style="font-size:11.5px">'+stdEsc(t('gates.allOk'))+'</div>';}
document.addEventListener('click',function(ev){var a=ev.target.closest?ev.target.closest('#gChecks [data-gopen]'):null;if(a)gOpenNode(a.dataset.gopen);});
/** Zoomed in past half the drawing ⇒ every node's label shows; zoomed out ⇒ only the big ones (Obsidian's text fade). */
function gZoomLabels(){var svg=document.querySelector('#gcanvas svg');if(svg&&gview)svg.classList.toggle('zoomed',gview.w<gview.W*0.5);}
// a repo named in the Repo gates box opens its graph at the repo level (a row of another machine has no link: its root is not here)
document.addEventListener('click',function(ev){var a=ev.target.closest?ev.target.closest('#zDlg [data-gate-open]'):null;if(!a)return;
  var root=a.dataset.gateOpen,card=document.querySelector('[data-open-detail][data-root="'+root.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"]');
  zDlgClose();go('projects');var nm=zid('projName');if(nm)nm.textContent=a.textContent;gLevel='repo';
  showProjDetail(card?card.getAttribute('data-prof')||'app':'app',root);});
// ── hover: the node and its neighbours lit, the rest faded, while nothing is selected ──
function gHover(id){var svg=document.querySelector('#gcanvas svg');if(!svg||gSelIds.length)return;
  if(!id){svg.classList.remove('hov');svg.querySelectorAll('.nb,.hot').forEach(function(x){x.classList.remove('nb','hot');});return;}
  var keep={};keep[id]=1;svg.querySelectorAll('.gedge').forEach(function(ln){var on=ln.dataset.from===id||ln.dataset.to===id;ln.classList.toggle('hot',on);
    if(on){keep[ln.dataset.from]=1;keep[ln.dataset.to]=1;}});
  svg.querySelectorAll('.gnode').forEach(function(g){g.classList.toggle('nb',!!keep[g.dataset.id]);});svg.classList.add('hov');}
document.addEventListener('mouseover',function(ev){var g=ev.target.closest&&ev.target.closest('#gcanvas .gnode');if(g)gHover(g.dataset.id);});
document.addEventListener('mouseout',function(ev){var g=ev.target.closest&&ev.target.closest('#gcanvas .gnode');
  if(g&&!(ev.relatedTarget&&g.contains(ev.relatedTarget)))gHover(null);});
