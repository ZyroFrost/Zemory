// The company view of the Chat page (plan/45 §3): the office of the agents on a canvas. It shows what the panel shows - the same
// repos, the same states - and plays the letters that really landed: new ones at once, and while someone is at the page and none
// comes, the day's letters again, each with its hour. rooms.js feeds it and is told who was picked; the talk itself stays in the
// page's one thread. Drawing: company-scene.js · who goes where: company-life.js · names and speech: company-words.js, on a sheet over the picture.
// The system's "less motion" flag is not asked: a Remote Desktop session raises it by itself, and the walk is what this view is for;
// who wants it still has the other view.
var zCompany = (function () {
  'use strict';
  var view = zCompanyScene, REVIEWER = zCompanyPlan.REVIEWER, words = zCompanyWords, key = zRoomText.key, life = zCompanyLife();
  var PLAY = 6, DAY = 864e5, SMALL = 620; // letters played at one time · how far back they are counted · a screen too narrow for the whole
  var REST = 7, AWAY = 300; // seconds of quiet before an old letter is carried again · seconds without a touch of the page: nobody looks any more
  var cv = null, pane = null, g = null, W = 0, H = 0, dpr = 1, ready = 0, tried = 0, laid = false, ways = {}, held = false; // tried = when a picture was asked for again · held = the person moved the picture: it stays where they put it
  var c = null, theme = '', last = 0, running = 0, shown = false, fed = null, talk = '', picked = '', hot = null, wrote = [], mails = {}, todo = [], soon = 0, past = 0, quiet = 0, touched = 0, chosen = function () {};

  function asks(m) { return m.st === 'waiting' || m.st === 'stuck'; }
  function idOf(k) { return life.men.filter(function (m) { return key(m.id) === k; }).map(function (m) { return m.id; })[0]; }

  /* ---------- what the page tells ---------- */
  /** people: [{ id, name, st, q, note }] as the panel lists them; note = what is said when the mouse is on them, a question aside · far = the machine of a repo that is not here · steward: whose room is the middle · talking: the repos of the talk that is open. */
  function feed(people, steward, talking) {
    fed = [people, steward, talking];
    var tree = window.Z && Z.agentTree;
    if (!tree) return; // who works under whom is not here yet: the next frame asks again
    var moved = life.set(people, tree.tree, steward, { steward: t('rm.steward'), dept: t('ag.roleDept'), other: t('rm.other') }), now = talking.join('|'), turn = now !== talk;
    if (moved) { laid = false; ways = {}; }
    life.men.forEach(function (m) { m.look = m.look || view.look(m.id, m.id === steward || m.id === m.far + '/' + steward); });
    picked = talking.length === 1 ? talking[0] : '';
    mails = partners();
    if (moved || turn) { talk = now; if (!moved) beside(); }
    wake();
  }
  /** The letters that landed since the last look, oldest first. All are counted for the lines between two people; the newest are played. */
  function mail(list, host) {
    function end(x) { return zRoomText.person(x) ? '' : (x.host !== host ? x.host.toLowerCase() + '/' : '') + key(x.repo); } // '' = the person; another machine's names carry its own
    list.forEach(function (l) {
      var a = end(l.from), b = end(l.to);
      if (a === b) return;
      var said = /^\S+\s+(\S+?)\s*:\s*(\S[\s\S]*)$/.exec(l.subject || ''); // the subject opens with whom it is for: said at their desk, that is left out
      keep({ a: a, b: b, at: l.at, text: said && key(said[1]) === b ? said[2] : l.subject || '', who: zRoomText.person(l.from) ? t('chat.you') : l.from.repo });
    });
    todo = todo.slice(-PLAY);
  }
  function keep(l) {
    var at = new Date(l.at), two = function (n) { return (n < 10 ? '0' : '') + n; };
    l.at = at.getTime(); l.text = two(at.getHours()) + ':' + two(at.getMinutes()) + ' · ' + l.text.replace(/[`*]/g, '');
    wrote.push(l); todo.push(l);
  }
  /** What became of the changes of the laws since the last look, oldest first: [{ from, to, at, text }] walked over like a letter - handed in
   *  at the reviewer's desk, or brought back with the reason; to = '*': the change is in force, a copy goes to everyone at work. */
  function papers(list) {
    list.forEach(function (p) { keep({ a: key(p.from), b: key(p.to), at: p.at, text: p.text, who: life.by[REVIEWER] && life.by[REVIEWER].name, all: p.to === '*' }); });
    todo = todo.slice(-PLAY);
  }

  /* ---------- the picture's place on the screen ---------- */
  /** How much of the picture the talk covers, from the right edge. */
  function cover() { return pane.offsetParent ? W - pane.offsetLeft : 0; }
  /** Point the camera, when the page opens or the person asks for it: the whole ground; on a small screen whoever asks or works, near enough to be read.
   *  Picking somebody moves nothing (28/12: it came close and the person lost their place): the arrow over the head says who it is. */
  function aim(jump) {
    if (ready < 1 || !life.plan || !W || cover() >= W) return;
    var who = W < SMALL && life.men.filter(function (m) { return !m.far; }).sort(function (x, y) { return (asks(y) * 2 + (y.st === 'working')) - (asks(x) * 2 + (x.st === 'working')); })[0];
    view.aim(who ? [who.desk.sx, who.desk.sy] : null, jump);
  }
  /** The talk opened, closed or changed its width: whoever is picked stays in sight beside it. */
  function beside() {
    if (ready < 1 || !life.plan || !W || cover() >= W) return;
    var m = life.by[picked]; view.size(W, H, cover()); view.clear(m ? [m.desk.sx, m.desk.sy] : null);
  }
  function size() {
    var r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    dpr = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    if (ready > 0) view.size(W, H, cover());
    if (!held) aim(true);
    draw(); wake();
  }
  /** The library is here, or this machine cannot draw: then the page says so, and the other view still works. */
  function begin(ok) {
    ready = ok && view.start(document.getElementById('rmCo3'), cv, function () { held = true; }) ? 1 : -1;
    if (ready > 0 && view.back()) held = true;
    laid = false; size();
  }

  /* ---------- drawing ---------- */
  function tones() {
    var cs = getComputedStyle(document.documentElement), v = function (n) { return cs.getPropertyValue('--' + n).trim(); };
    return { main: v('primary'), onMain: v('on-primary'), card: v('surface'), text: v('text'), dim: v('text-dim'), line: v('border-strong'), ok: v('success'), warn: v('warn'), ground: v('bg'), soft: v('co-soft'), night: v('co-night'), font: '12px ' + getComputedStyle(document.body).fontFamily };
  }
  /** The way between two desks, over the floors; worked out once. */
  function track(a, b) {
    var k = [a.sx, a.sy, b.sx, b.sy].join();
    return ways[k] || (ways[k] = zCompanyPlan.way(life.plan, a, b, zCompanyPlan.beside(b, 0)));
  }
  /** Who the one talked to wrote to or heard from in the last day, and how often: { repo: letters }. */
  function partners() {
    var k = key(picked), n = {}, since = Date.now() - DAY;
    if (life.by[picked]) wrote.forEach(function (l) { var o = l.at > since && (l.a === k ? idOf(l.b) : l.b === k && idOf(l.a)); if (o) n[o] = (n[o] || 0) + 1; });
    return n;
  }
  /** What is lit on the floors now: a way just walked, those to the ones written to, and the one somebody walks. */
  function lines() {
    var out = life.trail.map(function (r) { return { pts: track(r.a, r.b), bright: .7 * (1 - (life.now - r.at) / life.FADE) }; });
    Object.keys(mails).forEach(function (o) { var b = life.by[o]; if (!b.far && !life.by[picked].far) out.push({ pts: track(life.by[picked].desk, b.desk), bright: .8 }); });
    life.men.forEach(function (m) { if (m.line) out.push({ pts: m.line, bright: .75, run: life.now }); });
    return out;
  }

  /* ---------- names and speech: what is written, and over whom ---------- */
  /** The name over a person: on a plate with the colour of the state, the one talked to in the colour of the panel's row; an empty desk
   *  has its name in plain dim letters. `mails` = the letters with the one talked to: they keep the name in sight, their number is not written (it reads as unread), `zoom` = pixels a metre. */
  function tag(m, mails, zoom) {
    var here = m.on || m.out, d = m.desk, strong = m.id === picked || m === hot, tone = !here ? c.line : asks(m) ? c.warn : m.st === 'working' ? c.ok : c.dim;
    var p = m.out ? view.at(m.x, m.y, 1.95) : here ? view.at(d.sx, d.sy, 1.95) : view.at(d.sx, d.y + .2, 1.55), x, y;
    m.top = m.box = null;
    if (!p) return null;
    x = Math.round(p[0]); y = Math.round(p[1]); m.far2 = p[2];
    m.top = [x, y - 10]; m.box = [x - 24, y - 12, x + 24, y + 1.7 * zoom];
    if (zoom < 24 && !here && !strong && !mails) return null; // from far away an empty desk has no name
    g.font = (here ? '600 ' : '') + c.font;
    return { m: m, x: x, y: y, bold: here, moves: !!m.path, edge: here || strong || mails ? tone : '', ink: m.id === picked ? c.main : here || strong ? c.text : c.soft,
      text: (strong ? m.name : words.cut(g, m.name, Math.max(70, Math.round(zoom * .28) * 10))) };
  }
  /** The arrow over whoever is talked to, as in The Sims, its point at p. Drawn last: no name and no word covers it. */
  function arrow(p, now) {
    var x = p[0], y = p[1] - 4 + Math.sin(now * 3) * 3;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - 15, y - 26); g.lineTo(x, y - 40); g.lineTo(x + 15, y - 26); g.closePath();
    g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = c.night; g.stroke(); g.fillStyle = c.ok; g.fill();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 40); g.lineTo(x + 15, y - 26); g.closePath(); g.fillStyle = 'rgba(255,255,255,.35)'; g.fill();
  }
  function speech(m, now) {
    if (!m.top) return;
    if (!m.on && !m.out) { if (m === hot && m.note) words.say(m.top, m.note, c.card, c.text); return; }
    if (m.say) words.say(m.top, m.say, '#fbf6e6', '#23252d');
    else if (m.heard) words.say(m.top, m.heard.who + ' · ' + m.heard.text, c.main, c.onMain);
    else if (now < m.got) words.mark(g, c, m.top, '✓', c.ok);
    else if (asks(m) && !m.out && m === hot && m.q) words.say(m.top, m.q, c.warn, c.ground);
    else if (m === hot && m.note && !m.out) words.say(m.top, m.note, c.card, c.text);
    else if (asks(m)) words.mark(g, c, [m.top[0], m.top[1] + Math.sin(now * 3 + m.look.seed) * 1.6], m.st === 'stuck' ? '!' : '?', c.warn);
  }

  /** A line about the picture itself: it is on its way, or there is none. */
  function tell(what, y) { g.font = c.font; g.textAlign = 'center'; g.fillStyle = c.soft; g.fillText(t(what), W / 2, y); }
  function draw() {
    if (!g || !W) return;
    if (theme !== document.documentElement.dataset.theme || !c) { theme = document.documentElement.dataset.theme; c = tones(); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    if (ready < 1 || !life.plan) {
      tell(ready < 0 ? 'rm.no3d' : 'chat.loading', H / 2);
      if (ready < 0 && last - tried > 5000) { tried = last; view.load(begin); } // it may be refused for some minutes only (company-scene.js)
      return;
    }
    if (!laid) { laid = true; view.lay(life.plan); if (!held) aim(true); beside(); }
    var now = life.now, zoom;
    life.men.forEach(function (m) { m.front = asks(m) || life.hosting(m) || !!m.heard; m.reads = m.id === REVIEWER && m.st === 'working'; }); // the reviewer reads a paper, everyone else types
    if (!view.draw(life.men, lines(), life.fly, picked, now)) tell('rm.lost3d', 22); // the names stay: who is at work is still seen, and can be picked
    zoom = view.scale();
    var order = life.men.slice().sort(function (a, b) { return ((a.on || a.out) + (a === hot || a.id === picked) * 2) - ((b.on || b.out) + (b === hot || b.id === picked) * 2); });
    var names = order.map(function (m) { return tag(m, mails[m.id], zoom); }).filter(Boolean);
    life.plan.clusters.forEach(function (k) { var p = k.name && view.at(k.x, k.top, 4.6); if (p) names.push({ m: {}, x: Math.round(p[0]), y: Math.round(p[1]), bold: true, edge: c.main, ink: c.text, text: k.name, keep: p[0] > 0 && p[0] < W - cover() ? W - cover() : 0 }); }); // whose machine it is
    life.plan.rooms.forEach(function (r) { var p = r.name && view.at(r.x + r.w / 2, r.y + r.d, -1.2); if (p) names.push({ m: {}, x: Math.round(p[0]), y: Math.round(p[1]), bold: true, edge: '', ink: c.soft, text: r.name[0].toUpperCase() + r.name.slice(1) }); }); // what the room is, under its front edge
    words.names(g, c, names);
    names.forEach(function (n) { var b = n.m.box; if (!b) return; n.m.top[1] = n.y; n.m.box = [Math.min(b[0], n.x), n.y - 2, Math.max(b[2], n.x + n.w), b[3]]; });
    var who = life.by[picked], tip = who && who.top;
    if (tip) who.top = [tip[0], tip[1] - 48]; // what they say stands above the arrow
    order.forEach(function (m) { speech(m, now); });
    words.bubbles(g, c, W - cover());
    if (tip) arrow(tip, now);
  }

  /* ---------- time ---------- */
  /** The next letter of the last day to be carried once more, the oldest first, to someone who is at work. Not with a talk open or the
   *  person gone: then a walk means that something new has come. Gone = no mouse and no key on the page; whether the window has the
   *  focus is not asked, the app's own window may not have it while it is looked at. */
  function again() {
    if (talk || life.now - quiet < REST || life.now - touched > AWAY) return null;
    quiet = life.now;
    for (var i = 0; i < wrote.length; i++) { var l = wrote[past++ % wrote.length], b = life.by[idOf(l.b)]; if ((l.all || b && b.on) && idOf(l.a) && l.at > Date.now() - DAY) return l; }
    return null;
  }
  /** The reviewer's answer to a paper that is still on its way to the desk: it waits until who brought it is back. */
  function early(l) { return l.a === REVIEWER && life.men.some(function (m) { return [m.busy].concat(m.jobs).some(function (j) { return j && j.to === REVIEWER; }); }); }
  function wake() { if (!running && shown && cover() < W) running = requestAnimationFrame(frame); }
  function frame(ts) {
    running = 0;
    if (!shown || !cv.offsetParent || cover() >= W) return; // left, or under the thread: the loop ends here; show() and feed() start it again
    running = requestAnimationFrame(frame);
    if (!life.plan && fed) feed.apply(null, fed);
    // drawn as often as something is seen to move: a walk, else typing and questions, else hardly ever; less when the window is not in use
    var gap = view.busy() || life.moving() || todo.length ? 30 : life.men.some(function (m) { return asks(m) || m.st === 'working' || m.id === picked; }) ? (document.hasFocus() ? 110 : 300) : 500;
    if (ts - last < gap) return;
    var dt = Math.min(.5, (ts - last) / 1000); last = ts;
    if (life.plan) {
      if (todo.length || life.moving()) quiet = life.now;
      var l = todo.length ? life.now >= soon && !early(todo[0]) && todo.shift() : again();
      if (l) { soon = life.now + 1.2; if (l.all) life.spread(idOf(l.a), l.text, l.who); else life.letter(idOf(l.a), idOf(l.b), l.text, l.who); } // one sets out after the other
      life.step(dt);
    }
    draw();
  }

  /* ---------- mouse and fingers: turning and coming closer are the camera's own (company-scene.js) ---------- */
  function at(e) {
    return life.men.filter(function (m) { return m.box && e.offsetX > m.box[0] && e.offsetX < m.box[2] && e.offsetY > m.box[1] && e.offsetY < m.box[3]; }).sort(function (a, b) { return a.far2 - b.far2; })[0] || null;
  }
  function wire() {
    var from = null;
    ['pointermove', 'keydown'].forEach(function (n) { document.addEventListener(n, function () { touched = life.now; }, { passive: true }); });
    cv.addEventListener('pointerdown', function (e) { from = from ? { x: 1e9, y: 0 } : { x: e.offsetX, y: e.offsetY }; wake(); }); // a second finger: no click
    cv.addEventListener('pointermove', function (e) { if (from) return; hot = at(e); cv.classList.toggle('on-man', !!hot); });
    cv.addEventListener('pointerup', function (e) { var m = from && e.button === 0 && Math.abs(e.offsetX - from.x) + Math.abs(e.offsetY - from.y) < 6 && at(e); from = null; if (m && !m.far) chosen(m.id); }); // the talks of another machine are not here
    cv.addEventListener('pointercancel', function () { from = null; });
    cv.addEventListener('pointerleave', function () { hot = null; });
    cv.addEventListener('dblclick', function (e) { if (!at(e)) whole(); });
    var sizes = new ResizeObserver(function (list) { if (list.some(function (x) { return x.target === cv; })) size(); else beside(); wake(); });
    sizes.observe(cv); sizes.observe(pane); // the window or the seam was dragged, or the talk opened
  }

  /** Back to the picture as it opens, after the person moved it. */
  function whole() { held = false; view.forget(); aim(); wake(); }

  return {
    feed: feed, mail: mail, papers: papers, whole: whole,
    /** The view is on screen, or not any more. `onPick(id)` is called with the repo of the person that was clicked. */
    show: function (yes, onPick) {
      shown = yes; chosen = onPick || chosen; touched = life.now;
      if (!yes) return;
      if (!cv) { cv = document.getElementById('rmCo'); pane = document.getElementById('rmPane'); g = cv.getContext('2d'); wire(); view.load(begin); }
      size();
    },
  };
})();
