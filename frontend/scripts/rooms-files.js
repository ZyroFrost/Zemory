// The files of a session's repo on the Chat page (plan/45 §4a): what changed since the session opened, as a diff for each file, and any file git
// follows, to read. One dialog for both; a file is asked for when its row is opened.
var zFiles = (function () {
  'use strict';
  var SHOWN = 200, X = null, sid = '', diff = false, root = '', list = null, why = '';
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function say(w) { var k = 'rf.no_' + w, s = t(k); return s === k ? t('rf.no') : s; }
  function mineOpen() { var d = el('zDlg'); return d && d.classList.contains('on') && d.dataset.dlg === 'rf'; }

  /** A diff with its lines told apart. */
  function lines(text) {
    return text.split('\n').map(function (l) { var k = { '+': 'add', '-': 'del', '@': 'at' }[l[0]]; return '<span' + (k ? ' class="d-' + k + '"' : '') + '>' + esc(l) + '\n</span>'; }).join('');
  }
  function row(f) {
    return '<details class="fold" data-rf="' + esc(f.path) + '"><summary><b>' + esc(f.path) + '</b>' + (diff ? ' <span class="d-add">+' + zN(f.add) + '</span> <span class="d-del">−' + zN(f.del) + '</span>' : '') + '</summary>' +
      (window.ZB || !root || /^.chat.far/.test(zLive.url(sid, '')) ? '' : '<a class="btn sm" href="' + esc('vscode://file/' + encodeURI(root + '/' + f.path).replace(/#/g, '%23').replace(/\?/g, '%3F')) + '">' + esc(t('rf.code')) + '</a>') + '<pre class="code">' + esc(t('chat.loading')) + '</pre></details>';
  }
  function draw() {
    var q = el('rfFind').value.trim().toLowerCase(), hit = (list || []).filter(function (f) { return f.path.toLowerCase().indexOf(q) >= 0; });
    el('rfList').innerHTML = !list ? '<div class="muted">' + esc(why ? say(why) : t('chat.loading')) + '</div>' : hit.slice(0, SHOWN).map(row).join('') +
      (hit.length > SHOWN ? '<div class="muted">' + esc(t('rf.more').replace('{n}', zN(hit.length - SHOWN))) + '</div>' : hit.length ? '' : '<div class="muted">' + esc(t(list.length ? 'rf.miss' : 'rf.empty')) + '</div>');
  }
  function open(session, changed) {
    sid = session; diff = changed; list = null; why = ''; root = '';
    function mine() { return session === sid && diff === changed && mineOpen(); }
    zDialog({ iconHtml: ZICON.expand, size: 'lg', tag: 'rf', title: t(diff ? 'rf.editsT' : 'rf.files'), okLabel: t('act.close'),
      bodyHtml: '<input id="rfFind" class="tin" type="search" placeholder="' + esc(t('rf.find')) + '" aria-label="' + esc(t('rf.find')) + '"><div id="rfList"></div>' });
    draw();
    zGet(zLive.url(session, (diff ? '/chat/edits' : '/chat/words') + '?session=' + encodeURIComponent(session))).then(function (r) {
      if (!mine()) return;
      if (r && r.ok) { root = r.root || ''; list = r.files.map(function (f) { return f.path ? f : { path: f }; }); } else why = (r && r.why) || 'x';
      draw();
    }).catch(function () { if (mine()) { why = 'x'; draw(); } });
  }

  /** The button of the changes says how much they are: read when a talk comes on screen and again after each turn, never while one runs. */
  var shown = '';
  function short(n) { return n < 1000 ? String(n) : (n / 1000).toFixed(1) + 'k'; }
  function sum(session, v) {
    var k = session + '|' + (v ? v.state : ''), b = el('rmEdits');
    if (k === shown || !session) return;
    if (shown.split('|')[0] !== session) { b.innerHTML = ZICON.diff; b.classList.remove('wide'); }
    shown = k;
    if (!v || v.state === 'working') return;
    zGet(zLive.url(session, '/chat/edits?session=' + encodeURIComponent(session))).then(function (r) {
      if (!r || !r.ok || shown.split('|')[0] !== session) return;
      var add = 0, del = 0;
      r.files.forEach(function (f) { add += f.add || 0; del += f.del || 0; });
      b.classList.toggle('wide', add + del > 0);
      b.innerHTML = add + del ? '<span class="d-add">+' + short(add) + '</span><span class="d-del">−' + short(del) + '</span>' : ZICON.diff;
    }).catch(function () {});
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#rmEdits,#rmFiles'), s = b && X && X();
    if (s) open(s, b.id === 'rmEdits');
  });
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'rfFind') draw(); });
  document.addEventListener('toggle', function (e) { // does not bubble: heard on its way down
    var d = e.target, p = d.dataset && d.dataset.rf;
    if (!p || !d.open || d.dataset.got) return;
    d.dataset.got = '1';
    zGet(zLive.url(sid, '/chat/file?session=' + encodeURIComponent(sid) + '&path=' + encodeURIComponent(p) + (diff ? '&diff=1' : ''))).then(function (r) {
      var box = d.querySelector('pre');
      if (!r || !r.ok) { box.textContent = say(r && r.why); return; }
      if (diff) box.innerHTML = lines(r.text); else box.textContent = r.text;
      if (r.cut) box.insertAdjacentHTML('beforeend', '\n' + esc(t('rf.cut')));
    }).catch(function () { delete d.dataset.got; d.querySelector('pre').textContent = t('rf.no'); });
  }, true);
  return { /** `session()` = the one session of the room on screen, '' when there is none on this machine. */ start: function (session) { X = session; }, sum: sum };
})();
