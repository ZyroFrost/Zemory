// The files of a session's repo on the Chat page (plan/45 §4a): what changed since the session opened, as a diff for each file, and any file git
// follows, to read. One dialog for both; a file is asked for when its row is opened.
var zFiles = (function () {
  'use strict';
  var SHOWN = 200, X = null, sid = '', diff = false, root = '', list = null, why = '', counts = {}, wanted = [], asking = false;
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

  /** What the button of the changes shows: how much they are. Read when a talk comes on screen and again after each turn, never while one runs, and one
   *  session after the other: each makes git count. */
  function count(session, v) {
    var c = counts[session] || (counts[session] = { html: ZICON.diff, state: '' }), st = v ? v.state : '';
    if (c.state !== st) { c.state = st; if (v && st !== 'working' && wanted.indexOf(session) < 0) { wanted.push(session); next(); } }
    return c.html;
  }
  function next() {
    var s = !asking && wanted.shift();
    if (!s) return;
    asking = true;
    zGet(zLive.url(s, '/chat/edits?session=' + encodeURIComponent(s))).then(function (r) {
      if (!r || !r.ok) return;
      var add = 0, del = 0;
      r.files.forEach(function (f) { add += f.add || 0; del += f.del || 0; });
      counts[s].html = add + del ? '<span class="d-add">+' + zK(add) + '</span><span class="d-del">−' + zK(del) + '</span>' : ZICON.diff;
      X();
    }).catch(function () {}).finally(function () { asking = false; next(); });
  }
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
  return { /** `draw` runs when a count moved. */ start: function (draw) { X = draw; }, count: count, /** The files of this session: those it changed, or any. */ open: open };
})();
