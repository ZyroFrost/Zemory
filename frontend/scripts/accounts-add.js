// "Add an account" on the Accounts page (plan/42 §4): take the login an agent uses now · paste a token · sign in on the web in
// a new slot (the same /add-account route the Sources panel uses — one function, one door). The token goes to the daemon
// once and is never shown again.
function accAddPost(body){return fetch('/accounts/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(function(r){return r.json();});}
function accAddDialog(){
  var opt=function(v,k,on){return '<label class="acc-opt"><input type="radio" name="accAddKind" value="'+v+'"'+(on?' checked':'')+'> '+stdEsc(t(k))+'</label>';};
  zDialog({iconHtml:ZICON.acc,size:'md',tag:'acc-add',title:t('acc.addTitle'),okLabel:t('acc.addOk'),
    bodyHtml:'<div class="acc-add">'
      +opt('cap-claude','acc.addCapClaude',true)+opt('cap-codex','acc.addCapCodex')+opt('token','acc.addToken')
      +'<div class="acc-add-tok"><select id="accAddSvc"><option value="anthropic">'+stdEsc(t('acc.svcKey_anthropic'))+'</option><option value="zai">'+stdEsc(t('acc.svcKey_zai'))+'</option></select>'
      +'<input id="accAddLabel" placeholder="'+stdEsc(t('acc.addLabelPh'))+'" aria-label="'+stdEsc(t('acc.addLabelPh'))+'">'
      +'<input id="accAddTok" type="password" autocomplete="off" placeholder="'+stdEsc(t('acc.addTokPh'))+'" aria-label="'+stdEsc(t('acc.addTokPh'))+'"></div>'
      +opt('web','acc.addWeb')
      +'<div class="acc-add-web"><select id="accAddPlat"><option value="claude">claude.ai</option><option value="chatgpt">ChatGPT</option></select></div>'
      +'<div class="muted acc-add-note">'+stdEsc(t('acc.addNote'))+'</div></div>',
    onOk:function(){
      var k=(document.querySelector('input[name="accAddKind"]:checked')||{}).value,okb=zid('zDlgOk');
      var done=function(r){if(okb)okb.disabled=false;
        if(r&&r.ok){zToast(t('acc.addDone').replace('{n}',(r.entry&&r.entry.label)||r.account||''));zDlgClose();loadAccounts();}
        else zDlgMsg('✗ '+((r&&r.error)||t('acc.addFail')));};
      if(okb)okb.disabled=true;zDlgMsg(t('acc.adding'));
      var p=k==='cap-claude'?accAddPost({kind:'capture',agent:'claude-code'}):k==='cap-codex'?accAddPost({kind:'capture',agent:'codex'})
        :k==='token'?accAddPost({kind:'token',service:zid('accAddSvc').value,label:zid('accAddLabel').value,token:zid('accAddTok').value})
        :zPost('/add-account?platform='+encodeURIComponent(zid('accAddPlat').value)).then(function(r){if(r&&r.ok&&typeof openSignInView==='function')openSignInView(r);return r;});
      p.then(done).catch(function(){done(null);});
      return true; // stays open until the daemon answers
    }});
}
document.addEventListener('click',function(e){if(e.target.closest&&e.target.closest('#accAddBtn'))accAddDialog();});
