// The sessions of a repo on the Chat page (plan/45 §4a): the older ones to read or go on in, and a new one. A line written into a closed session
// opens it again (rooms-send.js); a run no person sat at is not in the list. And the mark that says whether the last one left its work in the books.
var zPast = (function () {
  'use strict';
  var X = null, repo = '', list = null;
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function mine() { var d = el('zDlg'); return d && d.classList.contains('on') && d.dataset.dlg === 'rs'; }
  function row(s, i) {
    var v = zLive.view(s.sessionId), st = v ? v.state : 'off', now = s.sessionId === X.now(repo);
    return '<button class="rm-row" data-st="' + st + '" data-past="' + i + '"' + (now ? ' aria-current="true"' : '') + '>' + zMark(zState(st)) + '<span class="rm-name">' + esc(s.title || s.sessionId.slice(0, 8)) + '</span>' +
      '<span class="rm-st">' + esc([s.away && s.host, new Date(s.endedAt).toLocaleString()].filter(Boolean).join(' · ')) + '</span></button>';
  }
  function draw(why) {
    el('rsList').innerHTML = list ? list.map(row).join('') || '<div class="muted">' + esc(t('rm.empty')) + '</div>' : '<div class="muted">' + esc(t(why || 'chat.loading')) + '</div>';
    el('rsNew').disabled = !list; // a new one opens in the folder an older one worked in, the first one in that of the repo
  }
  function open(r) {
    repo = r; list = null;
    zDialog({ iconHtml: ZICON.expand, size: 'md', tag: 'rs', title: t('rs.head').replace('{n}', X.nameOf(r)), okLabel: t('act.close'),
      bodyHtml: '<button class="btn sm primary" id="rsNew">' + esc(t('rs.new')) + '</button><div id="rsList"></div>' });
    draw();
    zGet('/chat/sessions?repo=' + encodeURIComponent(r)).then(function (d) {
      if (r !== repo || !mine()) return;
      list = (d.sessions || []).filter(function (s) { return !s.run; });
      list.forEach(function (s) { s.away = String(s.host || '').toLowerCase() !== String(d.host || '').toLowerCase(); });
      draw();
    }).catch(function () { if (mine()) draw('rf.no'); });
  }
  /** A new session straight from the page: the list is only asked where it opens. */
  function quick(r) {
    zGet('/chat/sessions?repo=' + encodeURIComponent(r)).then(function (d) {
      repo = r; list = (d.sessions || []).filter(function (s) { return !s.run && String(s.host || '').toLowerCase() === String(d.host || '').toLowerCase(); });
      fresh();
    }).catch(function () { zToast(t('rs.fail'), 'warn'); });
  }
  function fresh() {
    var r = repo, from = list.filter(function (s) { return !s.away; })[0], busy = zLive.of(r)[0];
    function go() {
      zToast(t('rs.opening'));
      zSay('/chat/new?' + (from ? 'session=' + encodeURIComponent(from.sessionId) : 'repo=' + encodeURIComponent(r)), '').catch(function () { return { ok: false }; }).then(function (a) {
        if (a.ok) X.opened(r, a.session); else zToast(t({ ram: 'rs.ram', window: 'rm.w_win' }[a.why] || 'rs.fail').replace('{n}', X.nameOf(r)), 'warn');
      });
    }
    zDlgClose();
    if (busy) zConfirm({ title: t('rs.new'), body: t('rs.busy').replace('{n}', X.nameOf(r)).replace('{s}', busy.name || ''), okLabel: t('rs.new'), onOk: go }); else go();
  }
  document.addEventListener('click', function (e) {
    var q = function (s) { return e.target.closest && e.target.closest(s); }, b, r;
    if (q('#rmPast')) { r = X && X.repo(); if (r) open(r); return; }
    if (q('#rmFresh')) { r = X && X.repo(); if (r) quick(r); return; }
    if (q('#rsNew')) return fresh();
    if ((b = q('[data-past]'))) { zDlgClose(); X.pick(repo, list[Number(b.dataset.past)]); }
  });
  /** `b` = what the daemon measured of the last session of a repo (modules/agents/books.ts); no mark while that is not known. */
  function mark(b) {
    return !b ? '' : b.owed ? zMark('rm.unbooked', [b.session, t('rm.owed').replace('{n}', zN(b.owed)), new Date(b.at).toLocaleString()].join(' · ')) : zMark('rm.booked');
  }
  return { mark: mark, /** What the page gives: { repo() = the one repo on screen, now(repo) = its session shown, nameOf, pick(repo, session), opened(repo, id) }. */ start: function (x) { X = x; } };
})();
