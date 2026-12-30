// The sessions of a repo on the Chat page (plan/45 §4a): the older ones to read or go on in, and a new one. A line written into a closed session
// opens it again (rooms-send.js); a run no person sat at is not in the list. And the mark that says whether the last one left its work in the books.
var zPast = (function () {
  'use strict';
  var X = null, at = '', list = null; // at = the talk this was asked from
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function mine() { var d = el('zDlg'); return d && d.classList.contains('on') && d.dataset.dlg === 'rs'; }
  function row(s, i) {
    var v = zLive.view(s.sessionId), st = v ? v.state : 'off', now = s.sessionId === (zTalks.session(at) || {}).sessionId;
    return '<button class="rm-row" data-st="' + st + '" data-past="' + i + '"' + (now ? ' aria-current="true"' : '') + '>' + zMark(zState(st)) + '<span class="rm-name">' + esc(s.title || s.sessionId.slice(0, 8)) + '</span>' +
      '<span class="rm-st">' + esc([s.away && s.host, new Date(s.endedAt).toLocaleString()].filter(Boolean).join(' · ')) + '</span></button>';
  }
  function draw(why) {
    el('rsList').innerHTML = list ? list.map(row).join('') || '<div class="muted">' + esc(t('rm.empty')) + '</div>' : '<div class="muted">' + esc(t(why || 'chat.loading')) + '</div>';
    el('rsNew').disabled = !list; // a new one opens in the folder an older one worked in, the first one in that of the repo
  }
  function ask(m) { return zGet('/chat/sessions?repo=' + encodeURIComponent(zTalks.repo(m))); }
  function open(m) {
    at = m; list = null;
    zDialog({ iconHtml: ZICON.expand, size: 'md', tag: 'rs', title: t('rs.head').replace('{n}', X.nameOf(m)), okLabel: t('act.close'),
      bodyHtml: '<button class="btn sm primary" id="rsNew">' + esc(t('rs.new')) + '</button><div id="rsList"></div>' });
    draw();
    ask(m).then(function (d) {
      if (m !== at || !mine()) return;
      list = (d.sessions || []).filter(function (s) { return !s.run; });
      list.forEach(function (s) { s.away = String(s.host || '').toLowerCase() !== String(d.host || '').toLowerCase(); });
      draw();
    }).catch(function () { if (mine()) draw('rf.no'); });
  }
  /** A new session straight from the page: the list is only asked where it opens. */
  function quick(m) {
    ask(m).then(function (d) {
      at = m; list = (d.sessions || []).filter(function (s) { return !s.run && String(s.host || '').toLowerCase() === String(d.host || '').toLowerCase(); });
      fresh();
    }).catch(function () { zToast(t('rs.fail'), 'warn'); });
  }
  function fresh() {
    var m = at, from = list.filter(function (s) { return !s.away; })[0], busy = zLive.of(zTalks.repo(m))[0];
    function go() {
      zToast(t('rs.opening'));
      zSay('/chat/new?' + (from ? 'session=' + encodeURIComponent(from.sessionId) : 'repo=' + encodeURIComponent(zTalks.repo(m))), '').catch(function () { return { ok: false }; }).then(function (a) {
        if (a.ok) X.opened(m, a.session); else zToast(t({ ram: 'rs.ram', window: 'rm.w_win' }[a.why] || 'rs.fail').replace('{n}', X.nameOf(m)), 'warn');
      });
    }
    zDlgClose();
    if (busy) zConfirm({ title: t('rs.new'), body: t('rs.busy').replace('{n}', X.nameOf(m)).replace('{s}', busy.name || ''), okLabel: t('rs.new'), onOk: go }); else go();
  }
  document.addEventListener('click', function (e) {
    var q = function (s) { return e.target.closest && e.target.closest(s); }, b;
    if (q('#rsNew')) return fresh();
    if ((b = q('[data-past]'))) { zDlgClose(); X.pick(at, list[Number(b.dataset.past)]); }
  });
  /** `b` = what the daemon measured of the last session of a repo (modules/agents/books.ts); no mark while that is not known. */
  function mark(b) {
    return !b ? '' : b.owed ? zMark('rm.unbooked', [b.session, t('rm.owed').replace('{n}', zN(b.owed)), new Date(b.at).toLocaleString()].join(' · ')) : zMark('rm.booked');
  }
  return { mark: mark, /** The sessions of the repo of a talk · a new one, straight away. */ open: open, quick: quick,
    /** What the page gives: { nameOf(m), pick(m, session) = the talk shows this one, opened(m, id) = a new one runs }. */ start: function (x) { X = x; } };
})();
