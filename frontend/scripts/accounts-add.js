// "Add an account" on the Accounts page (plan/42 §4): take the login an agent uses now · paste a token · sign in on the web in
// a new slot (the same /add-account route the Sources panel uses — one function, one door). The token goes to the daemon
// once and is never shown again.
function accAddPost(body){return fetch('/accounts/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(function(r){return r.json();});}
// pre: {agent, email} - "Sign in again" on a row whose login can no longer be renewed opens this same door, filled in
function accAddDialog(pre){
  var opt=function(v,k,on){return '<label class="acc-opt"><input type="radio" name="accAddKind" value="'+v+'"'+(on?' checked':'')+'> '+stdEsc(t(k))+'</label>';};
  zDialog({iconHtml:ZICON.acc,size:'md',tag:'acc-add',title:t('acc.addTitle'),okLabel:t('acc.addOk'),
    bodyHtml:'<div class="acc-add">'
      // one door for a NEW account of any provider: an agent with a CLI opens its own sign-in (login.ts), a web provider its
      // sign-in in a new slot; a CLI not installed on this machine is listed but cannot be picked
      +opt('login','acc.addLogin',true)
      +'<div class="acc-add-tok"><select id="accAddProv" aria-label="'+stdEsc(t('acc.addProv'))+'">'
      +'<option value="cli:claude-code">'+stdEsc(t('acc.provClaude'))+'</option><option value="cli:codex">'+stdEsc(t('acc.provCodex'))+'</option>'
      +((ACC_WEB&&ACC_WEB.platforms)||[]).map(function(p){return '<option value="web:'+stdEsc(p.platform)+'" data-linked="'+(p.linked?1:0)+'">'+stdEsc(accWebName(p)+' '+t('acc.provWeb'))+'</option>';}).join('')+'</select>'
      +'<input id="accAddEmail" type="email" autocomplete="off" placeholder="'+stdEsc(t('acc.addEmailPh'))+'" aria-label="'+stdEsc(t('acc.addEmailPh'))+'"></div>'
      // shown once a sign-in runs. The tab the CLI opens by itself hands the result back to the machine (localhost): nothing to do
      // here. The address the CLI PRINTS is its fallback: that page ends with a code to paste back, never a hand-back - so the
      // fallback page and the code box come together, behind the small link, only when the browser did not open (15/12)
      +'<div class="acc-add-tok" id="accAddCode" hidden>'
      +'<button type="button" class="acc-link" id="accAddCodeShow">'+stdEsc(t('acc.codeAsk'))+'</button>'
      +'<span id="accAddCodeRow" hidden><a id="accAddUrl" class="btn" target="_blank" rel="noopener">'+stdEsc(t('acc.loginOpen'))+'</a>'
      +'<input id="accAddCodeIn" autocomplete="off" placeholder="'+stdEsc(t('acc.codePh'))+'" aria-label="'+stdEsc(t('acc.codePh'))+'">'
      +'<button type="button" class="btn" id="accAddCodeBtn">'+stdEsc(t('acc.codeSend'))+'</button></span></div>'
      +opt('cap-claude','acc.addCapClaude')+opt('cap-codex','acc.addCapCodex')+opt('token','acc.addToken')
      +'<div class="acc-add-tok"><select id="accAddSvc"><option value="anthropic">'+stdEsc(t('acc.svcKey_anthropic'))+'</option><option value="zai">'+stdEsc(t('acc.svcKey_zai'))+'</option></select>'
      +'<input id="accAddLabel" placeholder="'+stdEsc(t('acc.addLabelPh'))+'" aria-label="'+stdEsc(t('acc.addLabelPh'))+'">'
      +'<input id="accAddTok" type="password" autocomplete="off" placeholder="'+stdEsc(t('acc.addTokPh'))+'" aria-label="'+stdEsc(t('acc.addTokPh'))+'"></div>'
      +'</div>',
    onOk:function(){
      var k=(document.querySelector('input[name="accAddKind"]:checked')||{}).value,okb=zid('zDlgOk');
      var done=function(r){if(okb)okb.disabled=false;
        if(r&&r.ok){zToast(t('acc.addDone').replace('{n}',(r.entry&&r.entry.label)||r.account||''));zDlgClose();loadAccounts(false,true);}
        else zDlgMsg('✗ '+((r&&r.error)||t('acc.addFail')));};
      if(okb)okb.disabled=true;zDlgMsg(t('acc.adding'));
      // a new account: the daemon opens Claude Code's own sign-in in the browser (email filled) and saves the account once
      // its login file appears; the dialog asks every 2 s until done, failed or expired (login.ts)
      var poll=function(r){if(!r||!r.ok||!r.id)return r;zDlgMsg(t('acc.loginWait'));
        var box=zid('accAddCode'),btn=zid('accAddCodeBtn'),ask=zid('accAddCodeShow');
        if(ask)ask.onclick=function(){zid('accAddCodeRow').hidden=false;ask.hidden=true;zid('accAddCodeIn').focus();};
        if(btn)btn.onclick=function(){var c=zid('accAddCodeIn');zDlgMsg(t('acc.codeSent'));
          fetch('/accounts/login-code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id,code:c?c.value:''})}).then(function(x){return x.json();})
            .then(function(j){if(!j||!j.ok)zDlgMsg('✗ '+((j&&j.error)||t('acc.addFail')));}).catch(function(){zDlgMsg('✗ '+t('acc.addFail'));});};
        return new Promise(function(res){var tick=function(){fetch('/accounts/login-status?id='+encodeURIComponent(r.id)).then(function(x){return x.json();}).then(function(s){
          if(s.state==='done'){if(box)box.hidden=true;res({ok:true,entry:s.entry});}
          else if(s.state==='failed'||s.state==='unknown'){if(box)box.hidden=true;res({ok:false,error:s.code?t('acc.err_'+s.code.replace(/-/g,'_')):(s.error||t('acc.addFail'))});}
          else{if(box&&s.url){box.hidden=false;zid('accAddUrl').href=s.url;}setTimeout(tick,2000);}
        }).catch(function(){setTimeout(tick,2000);});};tick();});};
      var prov=zid('accAddProv'),pv=(prov&&prov.value)||'',cli=k==='login'&&pv.indexOf('cli:')===0;
      var p=cli?accAddPost({kind:'login',agent:pv.slice(4),email:zid('accAddEmail').value}).then(poll)
        :k==='cap-claude'?accAddPost({kind:'capture',agent:'claude-code'}):k==='cap-codex'?accAddPost({kind:'capture',agent:'codex'})
        :k==='token'?accAddPost({kind:'token',service:zid('accAddSvc').value,label:zid('accAddLabel').value,token:zid('accAddTok').value})
        :(function(){var o=prov.options[prov.selectedIndex],pl=encodeURIComponent(pv.slice(4));
          // a platform already signed in gets a NEW slot; one never signed in uses its main slot (the Sources box did the same)
          return zPost(o&&o.dataset.linked==='1'?'/add-account?platform='+pl:'/connect?platform='+pl+'&account=main').then(function(r){if(r&&r.ok!==false&&typeof openSignInView==='function')openSignInView(r);return r&&r.ok===undefined?Object.assign({ok:true},r):r;});})();
      p.then(done).catch(function(){done(null);});
      return true; // stays open until the daemon answers
    }});
  // a provider whose CLI is not on this machine stays in the list, disabled, so the person sees why it cannot be picked
  fetch('/accounts/login-agents').then(function(r){return r.json();}).then(function(j){var have=(j&&j.agents)||[];
    ['claude-code','codex'].forEach(function(a){var o=document.querySelector('#accAddProv option[value="cli:'+a+'"]');
      if(o&&have.indexOf(a)<0){o.disabled=true;o.textContent+=' '+t('acc.provMissing');}});
    var sel=zid('accAddProv');if(sel&&sel.options[sel.selectedIndex]&&sel.options[sel.selectedIndex].disabled){var ok=[].find.call(sel.options,function(o){return !o.disabled;});if(ok)sel.value=ok.value;}
  }).catch(function(){});
  if(pre&&pre.agent){var s=zid('accAddProv'),m=zid('accAddEmail');if(s)s.value='cli:'+pre.agent;if(m)m.value=pre.email||'';}
}
document.addEventListener('click',function(e){if(!e.target.closest)return;
  if(e.target.closest('#accAddBtn'))return accAddDialog();
  var b=e.target.closest('[data-acc-relogin]');if(b)accAddDialog({agent:b.dataset.accRelogin,email:b.dataset.email});});
