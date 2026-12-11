// The four levels of the graph (plan/13 §0c): which part of the repo payload each level draws, the level bar, opening
// a level from a node or from the folder tree. Split from graph-render.js; loaded right after it, before graph-panel.js.
// `gData` always holds the repo payload; the level decides which part of it is drawn. Level 1 comes from /workspace-graph.
  var gLevel='repo',gLevelSlot='',gLevelFile='',gWs=null;
  var G_STD_ID=/^(set|structure|slot|rule|cons|skill|gate|hook|doc|plan|hp|concern|layer):/;
  function gWithDegree(nodes,edges){var d={};edges.forEach(function(e){(d[e.from]=d[e.from]||{i:0,o:0}).o++;(d[e.to]=d[e.to]||{i:0,o:0}).i++;});
    return nodes.map(function(n){var x=d[n.id]||{i:0,o:0};var c={};for(var k in n)c[k]=n[k];c.fanIn=x.i;c.fanOut=x.o;return c;});}
  function gLevelView(data){
    if(gLevel==='workspace'&&gWs&&gWs.nodes.length){
      var we=gWs.edges.map(function(e){return {from:e.from,to:e.to,kind:e.kind,rel:'declared',label:e.label};});
      return {nodes:gWithDegree(gWs.nodes.map(function(n){return {id:n.id,label:n.label,type:n.type,dir:n.dir,src:n.root,root:n.root,loc:0};}),we),edges:we};}
    var all=(data&&data.nodes)||[],keep={};
    // level 4: the local graph of one file - the file and every code file it touches or is touched by, every edge kind
    if(gLevel==='file'){keep[gLevelFile]=1;
      ((data&&data.edges)||[]).forEach(function(e){if(e.from===gLevelFile&&!G_STD_ID.test(e.to))keep[e.to]=1;if(e.to===gLevelFile&&!G_STD_ID.test(e.from))keep[e.from]=1;});
      var fe=((data&&data.edges)||[]).filter(function(e){return keep[e.from]&&keep[e.to]&&(e.from===gLevelFile||e.to===gLevelFile);});
      return {nodes:gWithDegree(all.filter(function(n){return keep[n.id];}),fe),edges:fe};}
    all.forEach(function(n){var std=G_STD_ID.test(n.id);
      if(gLevel==='slot'?(n.id==='slot:'+gLevelSlot||(!std&&n.slot===gLevelSlot)):std)keep[n.id]=1;});
    var edges=((data&&data.edges)||[]).filter(function(e){return keep[e.from]&&keep[e.to];});
    return {nodes:gWithDegree(all.filter(function(n){return keep[n.id];}),edges),edges:edges};}
  /** The four-level bar: every level always shown, numbered and named - the one standing lit, the ones above it clickable
   *  to go back, the ones below greyed - then one line saying how to go one level down from here. */
  var G_LEVELS=['workspace','repo','slot','file'];
  function gRenderCrumb(){var el=zid('gCrumb');if(!el)return;var at=G_LEVELS.indexOf(gLevel);
    var nm=gLevel==='workspace'?'':((zid('projName')&&zid('projName').textContent)||'');
    var names=['',nm,at>=2?gLevelSlot:'',at>=3?gLevelFile.split('/').pop():''];
    var keys=['graph.lvWorkspace','graph.lvRepo','graph.lvSlot','graph.lvFile'];
    var steps=G_LEVELS.map(function(lv,i){
      var txt=stdEsc('①②③④'.charAt(i)+' '+t(keys[i])+(names[i]?': '+names[i]:''));
      if(i===at)return '<b class="gstep on">'+txt+'</b>';
      // a level above is a way back; the workspace needs its payload, the slot level needs a slot to return to
      var back=i<at&&(i!==0||(gWs&&gWs.nodes.length))&&(i!==2||gLevelSlot);
      return back?'<a class="gstep" data-glevel="'+lv+'"'+(i===2?' data-slot="'+stdEsc(gLevelSlot)+'"':'')+'>'+txt+'</a>'
                 :'<span class="gstep off">'+txt+'</span>';});
    el.innerHTML=steps.join(' › ')+'<span class="ghint">'+stdEsc(t('graph.hint'+['Ws','Repo','Slot','File'][at]))+'</span>';}
  /** A click in the folder tree moves the graph to the level that draws it: a code file not drawn here ⇒ its own local graph
   *  (level 4); a folder ⇒ the slot holding most of its code files (level 3), files outside the folder dimmed. A file drawn
   *  at this level is selected as before; a folder with no code file keeps the old dimming. */
  function gTreeGo(path,isFile){
    var all=(gData&&gData.nodes)||[];
    if(isFile){if(gNodeById(path)){gSelectNode(path);return;}
      var nd=all.filter(function(n){return n.id===path&&!G_STD_ID.test(n.id);})[0];
      if(!nd){gRevealTreeFile(path);return;}
      gLevelSlot=nd.slot||'';gSetLevel('file',gLevelSlot,path);gRevealTreeFile(path);return;}
    var cnt={},best='';
    all.forEach(function(n){if(G_STD_ID.test(n.id)||!n.slot)return;var d=n.dir||'';
      if(d===path||d.indexOf(path+'/')===0)cnt[n.slot]=(cnt[n.slot]||0)+1;});
    Object.keys(cnt).forEach(function(s){if(!best||cnt[s]>cnt[best])best=s;});
    if(best&&!(gLevel==='slot'&&gLevelSlot===best))gSetLevel('slot',best);
    gHiDir(path);}
  /** A node has a level below it: a repo of the workspace, a slot, a code file other than the one already open. */
  function gCanOpen(nd){if(!nd)return false;if(gLevel==='workspace')return !!nd.root;
    if(/^slot:/.test(nd.id))return true;return !G_STD_ID.test(nd.id)&&!(gLevel==='file'&&nd.id===gLevelFile);}
  document.addEventListener('click',function(ev){var b=ev.target.closest?ev.target.closest('#gInspect [data-gopen]'):null;if(b)gOpenNode(b.dataset.gopen);});
  function gSetLevel(level,slot,file){gLevel=level;if(level!=='file')gLevelSlot=slot||'';gLevelFile=file||'';gSelIds=[];if(gData)paintProjGraph(gData);
    if(level==='file'&&gState&&gNodeById(gLevelFile)){gSelIds=[gLevelFile];gPaintSel();}}
  /** Double-click a node = open the level below it: a repo of the workspace → that repo · a slot → its files · a code
   *  file → its local graph. A rule, hook, skill or other standard node has none: it shows its source in the tree. */
  function gOpenNode(id){var nd=gNodeById(id);if(!nd)return;
    if(gLevel==='workspace'){if(!nd.root)return;var nm=zid('projName');if(nm)nm.textContent=nd.label||'';gLevel='repo';
      showProjDetail(/^(app|system-manager)$/.test(nd.type||'')?'app':'non-app',nd.root);return;}
    if(/^slot:/.test(id)){gSetLevel('slot',id.slice(5));return;}
    if(!G_STD_ID.test(id)){if(gLevel==='file'&&id===gLevelFile)return;if(gLevel==='repo')gLevelSlot=nd.slot||'';gSetLevel('file',gLevelSlot,id);return;}
    if(nd.src)gRevealTreeFile(nd.src);}
  function gLoadWorkspace(root){gWs=null;gLoadGates();zGet('/workspace-graph?root='+encodeURIComponent(root)).then(function(d){gWs=d&&d.nodes?d:null;gRenderCrumb();}).catch(function(){gWs=null;});}
  document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('#gCrumb [data-glevel]');if(a)gSetLevel(a.dataset.glevel,a.dataset.slot);});
