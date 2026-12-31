// One talk on the wall of the Chat page (plan/45 §3b): its head with what can be done to it, the question that waits, the words, what runs now, and the
// box. The page has one real box: it stands in the talk that is written to; every other talk shows what was left half written in it, and the box comes
// where that is pressed. A part is drawn again only when it changed, so a button under the pointer stays the same button.
var zPane = (function () {
  'use strict';
  var X = null;
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function put(e, h) { if (e.zh !== h) e.innerHTML = e.zh = h; }
  function in_(p, s) { return p.querySelector(s); }

  function make(m) {
    var p = document.createElement('section');
    p.className = 'rp' + (m[0] === '#' ? ' ro' : ''); p.dataset.id = m; // nobody writes to an agent here: it takes its work by a handoff, and the reviewer of the laws takes no orders
    p.innerHTML = '<header class="rp-h"><span class="rp-m"></span><b class="rp-t"></b><span class="rp-b"></span></header><div class="rp-c"><div class="chat-ask"></div><div class="chat-list"></div>' +
      '<button class="btn sm rp-end" data-do="tail" hidden></button><div class="rm-now"></div><div class="rm-send rp-in" data-do="write"></div></div><div class="zpop rp-menu" hidden></div>';
    p.lastElementChild.id = 'rp:' + m; // opened and closed as every popover of the app is (chrome.js)
    return p;
  }

  /** What can be done to a talk now: { what, pic, tip, off = not at this moment, more = what the tip says besides }. */
  function acts(m) {
    var s = zTalks.session(m), v = zTalks.live(m), l = [], out = v && !v.own; // out = it runs in a terminal of the person: it moves out of that at rest only, and is closed there
    function add(what, pic, tip, off, more) { l.push({ what: what, pic: pic, tip: t(tip), off: off, more: more }); }
    if (m[0] === '#') return l;
    if (s) add('edits', m === zWall.at() ? zFiles.count(s.sessionId, v) : ZICON.diff, 'rf.edits'); // git counts for one talk, not for the whole wall
    if (s) add('said', ZICON.said, 'rl.head');
    add('past', ZICON.history, 'rs.past'); add('fresh', ZICON.plus, 'rs.new');
    if (v) add('files', ZICON.folder, 'rf.files');
    // a session this page opened runs in a hidden window of the machine; a phone has none
    if (v && !v.far && (v.own || v.can) && !window.ZB) add('term', ZICON[out ? 'hide' : 'term'], out ? 'rm.tuck' : v.shown ? 'rm.termOff' : 'rm.term', out && (v.state !== 'idle' || X.busy(v.session)), out && t('rm.tuckTip'));
    if (v && v.own) add('end', ZICON.power, 'rm.end', X.busy(v.session));
    return l;
  }
  function icb(what, pic, tip, cls, off, more) {
    return '<button class="icb ' + cls + '" data-do="' + what + '" aria-label="' + esc(tip) + '" title="' + esc(tip + (more ? '. ' + more : '')) + '"' + (off ? ' disabled' : '') + '>' + pic + '</button>';
  }
  /** The session by its name; one named after something else says its repo too. */
  function title(m) {
    var s = zTalks.session(m), v = zTalks.live(m), r = X.nameOf(m), n = (v && v.name) || (s && s.title) || '';
    if (n && zRoomText.key(n.replace(/-/g, '_')).indexOf(zRoomText.key(r)) !== 0) n = r + ' · ' + n;
    return (n || r) + zLive.note(s);
  }
  function head(m, p) {
    var st = X.state(m), n = title(m), l = acts(m), b = in_(p, '.rp-t'), more = esc(t('rm.menu'));
    if (p.dataset.st !== st) p.dataset.st = st;
    put(in_(p, '.rp-m'), X.mark(m, st));
    if (b.textContent !== n) { b.textContent = b.title = n; p.setAttribute('aria-label', n); }
    put(in_(p, '.rp-b'), l.map(function (a) { return icb(a.what, a.pic, a.tip, 'w' + (/^<span/.test(a.pic) ? ' wide' : ''), a.off, a.more); }).join('') + (l.length ? '<button class="icb more" data-zpop="rp:' + esc(m) + '" aria-expanded="false" aria-label="' + more + '" title="' + more + '">' + ZICON.dots + '</button>' : '') +
      icb('big', ZICON.expand, t(zWall.max() ? 'rm.small' : 'rm.big'), 'big') + icb('x', ZICON.close, t(zRoomView.co() ? 'act.close' : 'rm.put'), 'x'));
    put(in_(p, '.rp-menu'), l.map(function (a) { return '<button class="ri-o" data-do="' + a.what + '"' + (a.off ? ' disabled' : '') + (a.more ? ' title="' + esc(a.more) + '"' : '') + '>' + a.pic + '<span>' + esc(a.tip) + '</span></button>'; }).join(''));
  }
  function talk(m, p) {
    var s = zTalks.session(m), part = zTalks.part(m), end = in_(p, '.rp-end');
    zThread.draw(in_(p, '.chat-list'), { id: [m, s && s.sessionId, part].join('|'), members: [m], html: X.html(m) }, zTalks.data(m), zSend.mine(zTalks.showing), X.nameOf, t(zTalks.known(m) ? 'rm.empty' : 'chat.loading'), zTalks.more(m));
    end.hidden = !part; if (end.textContent !== t('rm.toEnd')) end.textContent = t('rm.toEnd');
  }
  /** What it does now in the word of its own terminal, for how long, with how many tokens; its stop is the button of the box. */
  function now(m, p) {
    var v = zTalks.live(m), w = (v && v.work) || {}, k = w.tokens, s = w.secs;
    put(in_(p, '.rm-now'), !v || v.state !== 'working' ? '' : '<div><span class="chat-busy on" title="' + esc(t('ag.ss_working') + (k ? ' · ' + t('rv.tok').replace('{n}', zN(k)) : '')) + '">' +
      [w.word && esc(w.word) + '…', s != null && (s < 60 ? '' : Math.floor(s / 60) + 'm ') + s % 60 + 's', k && ZICON.tok + zK(k)].filter(Boolean).map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</span></div>');
  }
  function hint(m) { var v = zTalks.live(m); return t(v && v.state === 'working' ? 'rm.phQueue' : 'rm.phOne').replace('{n}', X.nameOf(m)); }
  /** Where the box is not: one line with what was left in it, its pictures over it. The box comes where that is pressed. */
  function stand(m, p) {
    var b = in_(p, '.rp-in'), w;
    b.hidden = m === zWall.at() || m[0] === '#';
    if (b.hidden) return;
    w = zSend.half(m, zTalks.live(m));
    put(b, zBox.tiles((X.seat(m) || {}).session) + '<button class="tin' + (w ? '' : ' muted') + '">' + esc(w || hint(m)) + '</button>');
  }
  /** The parts of a talk that is on screen. Its words are counted again only when it was read again, has or had a line on its way, or `spoke`. */
  function draw(m, spoke) {
    var p = zWall.frame(m), at = zTalks.stamp(m);
    if (!p || p.hidden) return;
    head(m, p); zAsk.draw(in_(p, '.chat-ask'), X.asks(m), function (x) { return X.nameOf(String(x.repo).toLowerCase()); });
    if (spoke || m[0] === '#' || p.stamp !== at || p.waits || zSend.waits(m)) { p.stamp = at; talk(m, p); p.waits = zSend.waits(m); }
    now(m, p); stand(m, p);
  }
  /** The box comes to the talk that is written to, with the words that were left in it. */
  function seat(m, focus) {
    var p = zWall.frame(m), b = el('rmSend'), a = document.activeElement, had = a && b.contains(a) && a, from = had && had.selectionStart, to = had && had.selectionEnd, moved = p && b.parentElement !== in_(p, '.rp-c');
    if (!p) return;
    if (moved) in_(p, '.rp-c').append(b);
    if (zSend.seat(m)) from = null;
    if (el('rmIn').placeholder !== hint(m)) el('rmIn').placeholder = hint(m);
    if (focus || had) { a = focus ? el('rmIn') : had; a.focus({ preventScroll: true }); if (moved && a === had && from != null) a.setSelectionRange(from, to); }
  }
  /** One line of the talk stands in the middle and shows for a moment which it is; false when it is not among the rows here. */
  function hit(m, id) {
    var p = zWall.frame(m), l = p && in_(p, '.chat-list'), e = l && in_(l, '[data-mid="' + id + '"]');
    if (!e) return false;
    l.scrollTop += e.getBoundingClientRect().top - l.getBoundingClientRect().top - Math.max(8, (l.clientHeight - e.offsetHeight) / 2);
    e.classList.add('hit'); setTimeout(function () { e.classList.remove('hit'); }, 2500);
    return true;
  }
  // the lists of the box open upwards: they end where the wall does
  function room(e) { var b = e.target.closest && e.target.closest('#rmSend'); if (b) b.style.setProperty('--up', Math.round(b.getBoundingClientRect().top - el('rmPane').getBoundingClientRect().top) + 'px'); }
  ['pointerdown', 'keydown', 'input'].forEach(function (n) { document.addEventListener(n, room, true); });
  return {
    /** What the page gives: { nameOf(m), state(m), mark(m, st), html(m) = what an agent's talk shows instead of words, asks(m), seat(m) = the session a line goes to, busy(session) = it is being moved or closed }. */
    start: function (x) { X = x; },
    make: make, draw: draw, seat: seat, hit: hit,
  };
})();
