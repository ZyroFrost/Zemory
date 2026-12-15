// "Add an account" on the Accounts page (plan/42 §4): take the login an agent uses now · paste a token · sign in on the web in
// a new slot (the same /add-account route the Sources panel uses — one function, one door). The token goes to the daemon
// once and is never shown again.
function accAddPost(body){return fetch('/accounts/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(function(r){return r.json();});}
function accAddDialog(){
  var opt=function(v,k,on){return '<label class="acc-opt"><input type="radio" name="accAddKind" value="'+v+'"'+(on?' checked':'')+'> '+stdEsc(t(k))+'</label>';};
  zDialog({iconHtml:ZICON.acc,size:'md',tag:'acc-add',title:t('acc.addTitle'),okLabel:t('acc.addOk'),
    bodyHtml:'<div class="acc-add">'
      +opt('login','acc.addLogin',true)
      +'<div class="acc-add-tok"><input id="accAddEmail" type="email" autocomplete="off" placeholder="'+stdEsc(t('acc.addEmailPh'))+'" aria-label="'+stdEsc(t('acc.addEmailPh'))+'">'
      +'<label class="acc-opt"><input type="checkbox" id="accAddSso"> '+stdEsc(t('acc.addSso'))+'</label></div>'
      +opt('cap-claude','acc.addCapClaude')+opt('cap-codex','acc.addCapCodex')+opt('token','acc.addToken')
      +'<div class="acc-add-tok"><select id="accAddSvc"><option value="anthropic">'+stdEsc(t('acc.svcKey_anthropic'))+'</option><option value="zai">'+stdEsc(t('acc.svcKey_zai'))+'</option></select>'
      +'<input id="accAddLabel" placeholder="'+stdEsc(t('acc.addLabelPh'))+'" aria-label="'+stdEsc(t('acc.addLabelPh'))+'">'
      +'<input id="accAddTok" type="password" autocomplete="off" placeholder="'+stdEsc(t('acc.addTokPh'))+'" aria-label="'+stdEsc(t('acc.addTokPh'))+'"></div>'
      +opt('web','acc.addWeb')
      +'<div class="acc-add-web"><select id="accAddPlat">'+((ACC_WEB&&ACC_WEB.platforms)||[]).map(function(p){return '<option value="'+stdEsc(p.platform)+'" data-linked="'+(p.linked?1:0)+'">'+stdEsc(accWebName(p))+'</option>';}).join('')+'</select></div>'
      +'</div>',
    onOk:function(){
      var k=(document.querySelector('input[name="accAddKind"]:checked')||{}).value,okb=zid('zDlgOk');
      var done=function(r){if(okb)okb.disabled=false;
        if(r&&r.ok){zToast(t('acc.addDone').replace('{n}',(r.entry&&r.entry.label)||r.account||''));zDlgClose();loadAccounts();}
        else zDlgMsg('✗ '+((r&&r.error)||t('acc.addFail')));};
      if(okb)okb.disabled=true;zDlgMsg(t('acc.adding'));
      // a new account: the daemon opens Claude Code's own sign-in (email filled, SSO when ticked) and saves the account once
      // its login file appears; the dialog asks every 2 s until done, failed or expired (login.ts)
      var poll=function(r){if(!r||!r.ok||!r.id)return r;zDlgMsg(t('acc.loginWait'));
        return new Promise(function(res){var tick=function(){fetch('/accounts/login-status?id='+encodeURIComponent(r.id)).then(function(x){return x.json();}).then(function(s){
          if(s.state==='done')res({ok:true,entry:s.entry});else if(s.state==='failed'||s.state==='unknown')res({ok:false,error:s.error||t('acc.addFail')});else setTimeout(tick,2000);
        }).catch(function(){setTimeout(tick,2000);});};tick();});};
      var p=k==='login'?accAddPost({kind:'login',email:zid('accAddEmail').value,sso:zid('accAddSso').checked}).then(poll)
        :k==='cap-claude'?accAddPost({kind:'capture',agent:'claude-code'}):k==='cap-codex'?accAddPost({kind:'capture',agent:'codex'})
        :k==='token'?accAddPost({kind:'token',service:zid('accAddSvc').value,label:zid('accAddLabel').value,token:zid('accAddTok').value})
        :(function(){var sel=zid('accAddPlat'),o=sel.options[sel.selectedIndex],pl=encodeURIComponent(sel.value);
          // a platform already signed in gets a NEW slot; one never signed in uses its main slot (the Sources box did the same)
          return zPost(o&&o.dataset.linked==='1'?'/add-account?platform='+pl:'/connect?platform='+pl+'&account=main').then(function(r){if(r&&r.ok!==false&&typeof openSignInView==='function')openSignInView(r);return r&&r.ok===undefined?Object.assign({ok:true},r):r;});})();
      p.then(done).catch(function(){done(null);});
      return true; // stays open until the daemon answers
    }});
}
document.addEventListener('click',function(e){if(e.target.closest&&e.target.closest('#accAddBtn'))accAddDialog();});
