// What the person typed in one talk of the Chat page, alone (plan/45 §4a): the newest first, and the talk goes to the line that is pressed. The search of
// the rooms (rooms-find.js) looks for words in every session; this one lists a single session, with nothing to type.
var zSaid = (function () {
  'use strict';
  var X = null, at = '', id = '', list = null; // at = the talk this was asked from · id = the session it shows
  function el(x) { return document.getElementById(x); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function mine() { var d = el('zDlg'); return d && d.classList.contains('on') && d.dataset.dlg === 'rl'; }
  /** The lines as a list, each with its time. Pure. */
  function html(lines) {
    return lines.map(function (l) { return '<button class="rf-hit" data-line="' + l.id + '"><span><i>' + zThread.when(l.timestamp) + '</i></span><p>' + esc(l.text) + '</p></button>'; }).join('') ||
      '<div class="muted">' + esc(t('rl.none')) + '</div>';
  }
  function draw(why) { el('rlList').innerHTML = list ? html(list) : '<div class="muted">' + esc(t(why || 'chat.loading')) + '</div>'; }
  /** The machine a talk lives on knows its lines first; one of an older build gives none, then the shared memory here does. */
  function ask(session) {
    var path = '/memory-session?typed=1&id=' + encodeURIComponent(session), there = zLive.url(session, path);
    return (there === path ? Promise.resolve() : zGet(there).catch(function () {})).then(function (d) { return d && d.lines ? d : zGet(path); });
  }
  function open(m) {
    var s = zTalks.session(m), now;
    if (!s) return;
    at = m; id = now = s.sessionId; list = null;
    zDialog({ iconHtml: ZICON.said, size: 'md', tag: 'rl', title: t('rl.head'), okLabel: t('act.close'), bodyHtml: '<div id="rlList"></div>' });
    draw();
    ask(id).then(function (d) { if (now === id && mine()) { list = (d && d.lines) || []; draw(); } }).catch(function () { if (now === id && mine()) draw('rf.no'); });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-line]');
    if (b) { zDlgClose(); X.go(at, id, Number(b.dataset.line)); }
  });
  return { open: open, html: html, /** What the page gives: { go(m, session, line) = the talk at that line }. */ start: function (x) { X = x; } };
})();
