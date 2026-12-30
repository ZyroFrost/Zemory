// The wall of the Chat page (plan/45 §3b): which talks stand on it, where, and how large. The frame of a talk is made once and stays in the page, only
// its box moves, so its words, the place read and what is half written outlive every move. rooms.js says who is open; the order, the sizes that were
// dragged and what was put away are kept here. Beside the company, and enlarged, one talk stands alone while the wall waits as it was.
var zWall = (function () {
  'use strict';
  var KEY = 'zemory.rooms', MIN_W = 350, MIN_H = 260, GAP = 10, EDGE = 40, X = null;
  var panes = [], shut = [], back = {}, size = {}; // the talks in order, those past the last place wait · what was put away · whose place a talk took · what was dragged, for each shape
  var at = '', max = false, solo = false, full = 99, made = {}, used = {}, tops = {}, shape = '', drawn = '', cut = null, held = null, sizes = null;
  function box() { return document.getElementById('rmPane'); }
  function has(l, id) { return l.indexOf(id) >= 0; }
  function sum(l) { return l.reduce(function (a, b) { return a + b; }, 0); }

  /** How many talks w x h holds. Pure. */
  function hold(w, h) { return Math.max(1, Math.floor((w + GAP) / (MIN_W + GAP)) * Math.floor((h + GAP) / (MIN_H + GAP))); }
  /** n talks in w x h: how many stand in each row. The shape that brings each nearest to a good page of talk, a little higher than wide, wins. Pure. */
  function tile(n, w, h) {
    var best = [n], bad = Infinity;
    for (var r = 1; r <= n; r++) {
      var rows = [], high = (h - (r - 1) * GAP) / r, off = 0;
      for (var i = 0; i < r; i++) rows.push(Math.floor(n / r) + (i < n % r ? 1 : 0));
      if ((r > 1 && high < MIN_H) || (r < n && (w - (rows[0] - 1) * GAP) / rows[0] < MIN_W)) continue;
      rows.forEach(function (c) { off += c * Math.abs(Math.log((w - (c - 1) * GAP) / c / high / 0.9)); });
      if (off < bad) { bad = off; best = rows; }
    }
    return best;
  }
  /** Where a chosen talk comes to stand among the n places of the list `l`: there already, as it is; room left, behind the last; else in the place of a
   *  closed talk, of the one at rest longest, of the one untouched longest - never of the one written to (`now`). `out` = the talk that gave its place;
   *  an open one waits right behind the wall. `st` and `when` tell a talk's state and when it last moved. Pure. */
  function place(l, n, id, now, st, when) {
    var here = l.slice(0, n), rest = l.slice(n).filter(function (x) { return x !== id; }), old = function (x, y) { return when(x) - when(y); }, others, out;
    if (has(here, id)) return { l: l };
    if (here.length < n) return { l: here.concat(id, rest) };
    others = here.filter(function (x) { return x !== now; });
    out = others.filter(function (x) { return st(x) === 'off'; })[0] || others.filter(function (x) { return st(x) === 'idle'; }).sort(old)[0] || others.sort(old)[0] || now;
    here[here.indexOf(out)] = id;
    return { l: here.concat(st(out) === 'off' ? [] : out, rest), out: out };
  }

  function keep() {
    try { localStorage.setItem(KEY + '.cur', at); localStorage.setItem(KEY + '.wall', JSON.stringify({ panes: panes, shut: shut, back: back, size: size })); } catch (e) { /* it holds for this visit */ }
  }
  function load() {
    var s = null, c = '';
    try { c = localStorage.getItem(KEY + '.cur') || ''; s = JSON.parse(localStorage.getItem(KEY + '.wall')); } catch (e) { /* the wall of a first visit */ }
    if (s) { panes = s.panes || []; shut = s.shut || []; back = s.back || {}; size = s.size || {}; }
    at = (c !== 'steward' && c.replace(/^(repo|agent):/, '')) || X.first; // `steward`, `repo:x`, `agent:#x`: as older builds kept it
  }
  /** Counts how many places the wall has; a phone, upright or on its side, has one. Out of sight, and where one stands alone, the count of before holds. */
  function measure() { var b = box(); if (!solo && b.clientWidth) full = innerWidth <= 600 || innerHeight <= 480 ? 1 : hold(b.clientWidth, b.clientHeight); }
  /** The talks that have a place on the wall now; the one written to always has. */
  function wall() {
    var l = panes.slice(0, full);
    if (at && !has(l, at)) { if (l.length < full) l.push(at); else l[full - 1] = at; }
    return l;
  }
  /** Every talk in order: those on the wall, then those that wait for a larger window. Where one stands alone nothing changes its place. */
  function row() {
    var l = full < 2 ? panes : wall();
    return l.concat(panes.concat(at || []).filter(function (x, i, r) { return !has(l, x) && r.indexOf(x) === i; }));
  }
  function shown() { return solo || max ? [at] : wall(); }

  /** Where the i-th of these shares begins, where the seam ahead of it lies, and how long it is: said in the styles, so a window that is resized needs no new count. */
  function span(l, i) {
    var all = '(100% - ' + (l.length - 1) * GAP + 'px) * ', from = all + sum(l.slice(0, i)) / sum(l) + ' + ';
    return { at: 'calc(' + from + i * GAP + 'px)', gap: 'calc(' + from + (i - 1) * GAP + 'px)', len: 'calc(' + all + l[i] / sum(l) + ')' };
  }
  function seam(b, dir, r, i) { var g = document.createElement('div'); g.className = 'seam'; g.dataset.seamTell = ''; g.dataset.seamDir = dir; g.dataset.r = r; g.dataset.i = i; b.append(g); }
  function seams() { return [].slice.call(box().querySelectorAll('.seam')); }
  /** Every talk on screen gets its box, every two beside each other their seam. */
  function lay() {
    var b = box(), ids = shown(), k = 0, rows, key;
    if (!b.clientWidth || !ids.length) return;
    rows = tile(ids.length, b.clientWidth, b.clientHeight); key = rows.join('-');
    if (key !== shape || !cut) {
      shape = key; cut = size[key] || { rows: rows.map(function () { return 1; }), cols: rows.map(function (n) { return Array(n).fill(1); }) };
      seams().forEach(function (g) { g.remove(); });
      rows.forEach(function (n, r) { if (r) seam(b, 'row', r - 1, 0); for (var i = 1; i < n; i++) seam(b, 'col', r, i - 1); });
      initSeams();
    }
    rows.forEach(function (n, r) {
      var y = span(cut.rows, r);
      for (var i = 0; i < n; i++) { var x = span(cut.cols[r], i), p = made[ids[k++]].style; p.left = x.at; p.width = x.len; p.top = y.at; p.height = y.len; }
    });
    seams().forEach(function (g) {
      var r = Number(g.dataset.r), i = Number(g.dataset.i), y;
      if (g.dataset.seamDir === 'row') { g.style.top = span(cut.rows, r + 1).gap; return; }
      y = span(cut.rows, r); g.style.left = span(cut.cols[r], i + 1).gap; g.style.top = y.at; g.style.height = y.len;
    });
  }
  function list(id) { return made[id].querySelector('.chat-list'); }
  /** A talk is left where the person had it: at its last line, or where they had gone up to. */
  function settle(id) { var l = made[id] && !made[id].hidden && list(id); if (l) l.scrollTop = tops[id] == null ? l.scrollHeight : tops[id]; }
  function draw() {
    var b = box(), ids, all;
    if (!b.clientWidth) return;
    measure(); ids = shown(); all = row(); drawn = ids.join();
    b.classList.toggle('solo', ids.length < 2); b.classList.toggle('max', max);
    Object.keys(made).forEach(function (id) {
      if (has(ids, id)) return;
      made[id].hidden = true;
      if (has(all, id) || made[id].querySelector('#rmSend')) return; // the box leaves first
      sizes.unobserve(list(id)); made[id].remove(); delete made[id]; delete tops[id];
    });
    ids.forEach(function (id, i) {
      var p = made[id];
      if (!p) { p = made[id] = X.make(id); b.append(p); sizes.observe(list(id)); }
      p.hidden = false; p.classList.toggle('at', id === at);
      if (b.children[i] === p) return;
      if (b.moveBefore) b.moveBefore(p, b.children[i]); else b.insertBefore(p, b.children[i]); // the keyboard walks them in the order the eye does
      settle(id);
    });
    lay();
  }

  /** A talk is chosen: it has a place, and what is written goes to it. */
  function go(id) {
    var l = solo ? panes : row(), r = solo ? { l: l } : max || full < 2 ? { l: has(l, id) ? l : l.concat(id) } : place(l, full, id, at, X.state, function (x) { return Math.max(used[x] || 0, X.since(x)); });
    panes = r.l;
    if (r.out) back[id] = has(panes, r.out) ? r.out : back[r.out];
    at = id; used[id] = Date.now(); shut = shut.filter(function (x) { return x !== X.key(id); });
    keep();
  }
  /** Off the wall, its session goes on: the talk whose place it had taken comes back, else the first that waits. The last one stays. */
  function drop(id) {
    var l = wall(), i = l.indexOf(id), rest = row().slice(l.length), b = has(rest, back[id]) ? back[id] : rest[0];
    if (i < 0 || l.length < 2) return;
    if (b) l[i] = b; else l.splice(i, 1);
    panes = l.concat(rest.filter(function (x) { return x !== b; }));
    shut = shut.concat(X.key(id)).slice(-50); delete back[id]; max = false;
    if (at === id) at = l[Math.min(i, l.length - 1)];
    keep();
  }
  function swap(a, b) { var l = row(), i = l.indexOf(a), j = l.indexOf(b); l[i] = b; l[j] = a; panes = l; at = a; keep(); }

  document.addEventListener('scroll', function (e) { // does not bubble: heard on its way down
    var l = e.target, p = l.classList && l.classList.contains('chat-list') && l.closest('.rp');
    if (!p || !l.clientHeight) return;
    if (l.scrollHeight - l.scrollTop - l.clientHeight < EDGE) delete tops[p.dataset.id]; else tops[p.dataset.id] = l.scrollTop;
  }, true);
  /** A seam shares the room of the two beside it; pressed twice, all of its row are even again. */
  document.addEventListener('seam', function (e) {
    var g = e.target, d = e.detail, high = g.dataset.seamDir === 'row', i = Number(high ? g.dataset.r : g.dataset.i), l, whole, two, min, a;
    if (g.parentElement !== box() || !cut) return;
    l = high ? cut.rows : cut.cols[g.dataset.r];
    if (d.reset) l.fill(1);
    else if (d.at != null) {
      whole = (high ? box().clientHeight : box().clientWidth) - (l.length - 1) * GAP; two = l[i] + l[i + 1]; a = whole * two / sum(l); min = Math.min(high ? 150 : 240, a / 2);
      l[i] = two * Math.max(min, Math.min(a - min, d.at - whole * sum(l.slice(0, i)) / sum(l) - (i + 0.5) * GAP)) / a; l[i + 1] = two - l[i];
    }
    if (d.at == null) { size[shape] = cut; keep(); }
    lay();
  });
  document.addEventListener('dblclick', function (e) {
    var h = e.target.closest && e.target.closest('.rp-h');
    if (h && !e.target.closest('button') && !solo && (max || shown().length > 1)) X.big(h.parentElement.dataset.id);
  });
  // The head of a talk dragged onto another changes places with it; on a phone a swipe goes to the next one.
  document.addEventListener('pointerdown', function (e) {
    var q = function (s) { return e.target.closest && e.target.closest(s); }, p = q('.rp');
    if (!p || solo || e.button) return;
    if (innerWidth <= 600) { if (e.pointerType !== 'mouse' && !q('pre,.rm-tb,input,textarea')) held = { swipe: true, x: e.clientX, y: e.clientY }; }
    else if (q('.rp-h') && !q('button,.zpop') && shown().length > 1) held = { pane: p, x: e.clientX, y: e.clientY };
  });
  function over(p) { [].forEach.call(box().querySelectorAll('.rp'), function (x) { x.classList.toggle('over', x === p); }); }
  document.addEventListener('pointermove', function (e) {
    if (!held || held.swipe || (!held.on && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 8)) return;
    var o = document.elementFromPoint(e.clientX, e.clientY), p = o && o.closest('.rp');
    held.on = true; held.pane.classList.add('lift'); held.over = p !== held.pane ? p : null; over(held.over);
  });
  function release(e) {
    var h = held, up = e.type === 'pointerup', dx = h && e.clientX - h.x, l, next;
    held = null;
    if (!h) return;
    if (!h.swipe) { h.pane.classList.remove('lift'); over(null); if (h.over && up) { swap(h.pane.dataset.id, h.over.dataset.id); X.draw(); } return; }
    l = row(); next = l[l.indexOf(at) + (dx < 0 ? 1 : -1)];
    if (up && next && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(e.clientY - h.y)) X.pick(next);
  }
  document.addEventListener('pointerup', release); document.addEventListener('pointercancel', release);

  return {
    hold: hold, tile: tile, place: place, draw: draw, go: go, drop: drop,
    /** What the page gives: { first = the talk of a first visit, make(id) = its frame, state(id), since(id) = when it last moved, key(id) = what it is
     *  remembered by once put away, draw, pick(id), big(id) }. */
    start: function (x) {
      if (X) return;
      X = x; load();
      sizes = new ResizeObserver(function (l) { l.forEach(function (e) { var p = e.target.closest('.rp'); if (p) settle(p.dataset.id); }); });
      new ResizeObserver(function () { if (!box().clientWidth) return; measure(); if (shown().join() !== drawn) X.draw(); else lay(); }).observe(box());
    },
    at: function () { return at; },
    /** The frame of a talk; nothing while it was never on screen. */
    frame: function (id) { return made[id]; },
    /** The talks on screen · every one that has a place or waits for one. */
    shown: shown, all: row,
    max: function () { return max; },
    big: function (id) { max = !max; go(id); },
    /** Beside the company one talk stands alone. */
    alone: function (yes) { if (yes !== solo) { solo = yes; max = false; } },
    /** Was it put away by the person? */
    gone: function (key) { return has(shut, key); },
    /** These talks take a place of their own where there is room, behind the others. */
    join: function (ids) { ids = ids.filter(function (x) { return !has(panes, x) && x !== at; }); if (ids.length) { panes = (solo ? panes : row()).concat(ids); keep(); } },
    /** Only the ones `f` names stay, and the one written to. */
    sift: function (f) { panes = panes.filter(function (x) { return x === at || f(x); }); keep(); },
    /** The talk stands at its last line again. */
    end: function (id) { used[id] = Date.now(); delete tops[id]; settle(id); },
  };
})();
