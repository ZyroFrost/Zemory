// plan/44 §4 · §8 — the Add agent tab of the Projects page, beside Add project: the repo it works for, a name, a template from HS,
// the work it does, its model, its write level and its budget per run. Creating writes the agent into that repo's marker
// (POST /agents/add); nothing else creates an agent. A wrong value is said at its field (app-base §F22 Forms).
var AG_MODELS=[['claude-sonnet-5-5','Claude Code · Sonnet 5.5'],['claude-opus-5-5','Claude Code · Opus 5.5'],['claude-haiku-5-5','Claude Code · Haiku 5.5']];
var AG_WRITES=['none','workspace','dir'],AG_NAME_RX=/^[a-z0-9][a-z0-9-]{1,39}$/;
function agOpt(v,label,sel){return '<option value="'+agA(v)+'"'+(sel?' selected':'')+'>'+stdEsc(label)+'</option>';}
function agField(id,label,ctl,top){return '<label for="'+id+'"'+(top?' class="top"':'')+'>'+stdEsc(t(label))+'</label><div class="ag-row">'+ctl+'<span class="ag-err" id="'+id+'Err"></span></div>';}
/** Builds the form once; later reads only refresh its two lists, so nothing typed is lost. */
function agFormFill(){var box=zid('pjAgentForm');if(!box)return;var d=Z.agentTree;
  if(!d||!d.tree){box.innerHTML='<div class="muted">'+stdEsc(t(d&&d.error?'ag.loadErr':'st.loading'))+'</div>';return;}
  if(!zid('agRepo')){
    box.innerHTML='<div class="ag-f">'
      +agField('agRepo','ag.repo','<select class="rsel" id="agRepo"></select>')
      +agField('agName','ag.name','<input type="text" id="agName" class="ag-in" placeholder="'+agA(t('ag.namePh'))+'">')
      +agField('agTpl','ag.template','<select class="rsel" id="agTpl"></select>')
      +agField('agJob','ag.job','<textarea id="agJob" placeholder="'+agA(t('ag.jobPh'))+'"></textarea>',true)
      +'<div class="sec"></div>'
      +agField('agModel','ag.model','<select class="rsel" id="agModel">'+AG_MODELS.map(function(m){return agOpt(m[0],m[1]);}).join('')+'</select>')
      +agField('agWrite','ag.write','<span class="seg" id="agWrite">'+AG_WRITES.map(function(w){return '<button type="button" data-ag-w="'+w+'">'+stdEsc(t('ag.w_'+w))+'</button>';}).join('')+'</span>')
      +agField('agBudget','ag.budget','<input type="number" id="agBudget" class="ag-in" min="0.1" max="50" step="0.1" style="flex:0 0 90px"><span class="muted">USD · '+stdEsc(t('ag.account'))+'</span>')
      +'</div><div class="ag-foot"><button class="btn sm primary" id="agCreate">'+stdEsc(t('ag.create'))+'</button></div>';
  }
  var repo=zid('agRepo'),was=repo.value;
  repo.innerHTML=agNodes(d.tree).map(function(n){var up=agNodes(d.tree).filter(function(p){return (p.children||[]).indexOf(n)>=0;})[0];
    return agOpt(n.root,n.name+(up?' — '+t('ag.under').replace('{o}',up.name):''),n.root===was);}).join('');
  var tpl=zid('agTpl'),wasT=tpl.value;
  tpl.innerHTML=(d.templates||[]).map(function(x){return agOpt(x.name,x.name+' · v'+x.version+' — '+x.job,x.name===wasT);}).join('')||agOpt('',t('ag.noTpl'));
  if(!wasT)agTplDefaults();}
/** The template's defaults fill model, write level and budget; the person may change them. */
function agTplDefaults(){var x=((Z.agentTree&&Z.agentTree.templates)||[]).filter(function(y){return y.name===(zid('agTpl')||{}).value;})[0];if(!x)return;
  if(zid('agModel'))zid('agModel').value=x.model;agSetWrite(x.write);if(zid('agBudget'))zid('agBudget').value=x.budgetUsd;}
function agSetWrite(w){document.querySelectorAll('#agWrite [data-ag-w]').forEach(function(b){b.classList.toggle('on',b.dataset.agW===w);});}
function agErr(id,k){var e=zid(id+'Err');if(e)e.textContent=k?t(k):'';return !k;}
function agSubmit(btn){var name=zid('agName').value.trim(),job=zid('agJob').value.trim(),w=document.querySelector('#agWrite .on');
  var ok=agErr('agName',AG_NAME_RX.test(name)?'':'ag.nameBad')&agErr('agJob',job.length>=10?'':'ag.jobBad')&agErr('agTpl',zid('agTpl').value?'':'ag.noTpl');
  if(!ok)return;btn.disabled=true;
  var body={root:zid('agRepo').value,name:name,template:zid('agTpl').value,job:job,model:zid('agModel').value,write:w?w.dataset.agW:'none',budgetUsd:Number(zid('agBudget').value)};
  fetch('/agents/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(function(r){return r.json();})
    .then(function(r){btn.disabled=false;if(!r||!r.ok){zToast('✗ '+((r&&r.error)||t('ag.fail')),'err');return;}
      zToast(t('ag.created').replace('{n}',r.agent.name));zid('agName').value='';zid('agJob').value='';
      loadAgentTree().then(function(){if(typeof subSet==='function')subSet('data-pj','tree');});})
    .catch(function(){btn.disabled=false;zToast('✗ '+t('ag.fail'),'err');});}
document.addEventListener('click',function(e){var q=function(s){return e.target.closest&&e.target.closest(s);};
  var w=q('[data-ag-w]');if(w){agSetWrite(w.dataset.agW);return;}
  var c=q('#agCreate');if(c)agSubmit(c);});
document.addEventListener('change',function(e){if(e.target&&e.target.id==='agTpl')agTplDefaults();});
