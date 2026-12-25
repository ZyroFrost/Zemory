// The company view of the Chat page (plan/45 §3): the office of the agents on a canvas. It shows what the panel shows - the same
// repos, the same states - and plays the letters that really landed: new ones at once, and while someone is at the page and none
// comes, the day's letters again, each with its hour. rooms.js feeds it and is told who was picked; the talk itself stays in the
// page's one thread. Drawing: company-art.js · who goes where: company-life.js · names and speech: company-words.js.
// The system's "less motion" flag is not asked: a Remote Desktop session raises it by itself, and the walk is what this view is for;
// who wants it still has the other view.
var zCompany = (function () {
  'use strict';
  var A = zCompanyArt, P = A.P, REVIEWER = zCompanyPlan.REVIEWER, words = zCompanyWords, key = zRoomText.key, life = zCompanyLife();
  var PLAY = 6, DAY = 864e5, NEAR = .9; // letters played at one time · how far back they are counted · the zoom a small screen opens at
  var REST = 7, AWAY = 300; // seconds of quiet before an old letter is carried again · seconds without a touch of the page: nobody looks any more
  var cv = null, pane = null, g = null, W = 0, H = 0, dpr = 1, cam = { x: 0, y: 0, s: 1 }, goal = null, held = false; // held = the person moved the picture: it stays where they put it
  var c = null, theme = '', floor = null, last = 0, running = 0, shown = false, fed = null, talk = '', picked = '', hot = null, wrote = [], mails = {}, todo = [], soon = 0, past = 0, quiet = 0, touched = 0, chosen = function () {};

  function clamp(v, a, b) { return Math.max(Math.min(a, b), Math.min(Math.max(a, b), v)); }
  function asks(m) { return m.st === 'waiting' || m.st === 'stuck'; }
  function idOf(k) { return life.men.filter(function (m) { return key(m.id) === k; }).map(function (m) { return m.id; })[0]; }

  /* ---------- what the page tells ---------- */
  /** people: [{ id, name, st, q, note }] as the panel lists them; note = what is said when the mouse is on them, a question aside · steward: whose room is the first · talking: the repos of the talk that is open. */
  function feed(people, steward, talking) {
    fed = [people, steward, talking];
    var tree = window.Z && Z.agentTree;
    if (!tree) return; // who works under whom is not here yet: the next frame asks again
    var laid = life.set(people, tree.tree, steward, { steward: t('rm.steward'), dept: t('ag.roleDept'), other: t('rm.other') }), now = talking.join('|'), turn = now !== talk;
    if (laid) floor = null;
    life.men.forEach(function (m) { m.look = m.look || A.look(m.id, m.id === steward, m.id === REVIEWER); });
    life.meet(talking.length > 1 ? talking : []);
    picked = talking.length === 1 ? talking[0] : '';
    mails = partners();
    if (turn) held = false; // someone else is being talked to: the picture turns to them
    if (laid || turn) { talk = now; if (!held) aim(laid); }
    wake();
  }
  /** The letters that landed since the last look, oldest first. All are counted for the lines between two people; the newest are played. */
  function mail(list, host) {
    function end(x) { return x.host !== host || zRoomText.person(x) ? '' : key(x.repo); } // '' = outside this office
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
  function edges() { var p = life.plan; return { x0: -(p.d + .5) * 24, x1: (p.w + .5) * 24, y0: -92, y1: (p.w + p.d + 1) * 12 + 10 }; }
  /** How much of the picture the talk covers, from the right edge. */
  function cover() { return pane.offsetParent ? W - pane.offsetLeft : 0; }
  /** Point the camera: the whole office, or as much as is readable around whoever is talked to, asks or works; never under the thread. */
  function aim(jump) {
    if (!life.plan || cover() >= W) return;
    var b = edges(), s = Math.min(2.2, (W - 20) / (b.x1 - b.x0), (H - 12) / (b.y1 - b.y0)), free = W - cover(), small = s < .5;
    var who = life.by[picked] || (small && life.men.slice().sort(function (x, y) { return (asks(y) * 2 + (y.st === 'working')) - (asks(x) * 2 + (x.st === 'working')); })[0]);
    var p = who ? P(who.desk.sx, who.desk.sy) : talk ? P(life.plan.table.x + 1.2, 2.6) : [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    if (small) s = NEAR;
    goal = { s: s, x: clamp(p[0] + (W - free) / 2 / s, b.x0 + (W / 2 - 10) / s, b.x1 - (free - 10 - W / 2) / s), y: clamp(p[1], b.y0 + (H / 2 - 6) / s, b.y1 - (H / 2 - 6) / s) };
    if (jump) { cam = goal; goal = null; }
  }
  function keepIn() { var b = edges(); cam.x = clamp(cam.x, b.x0, b.x1); cam.y = clamp(cam.y, b.y0, b.y1); held = true; goal = null; }
  function zoom(x, y, k) { var s = clamp(cam.s * k, .35, 2.6); cam.x += (x - W / 2) * (1 / cam.s - 1 / s); cam.y += (y - H / 2) * (1 / cam.s - 1 / s); cam.s = s; }
  function onScreen(p) { return [(p[0] - cam.x) * cam.s + W / 2, (p[1] - cam.y) * cam.s + H / 2]; }
  function size() {
    var r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    dpr = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    if (!held) aim(true);
    draw(); wake();
  }

  /* ---------- drawing ---------- */
  function tones() {
    var cs = getComputedStyle(document.documentElement), v = function (n) { return cs.getPropertyValue('--' + n).trim(); };
    return { slab: v('co-slab'), hall: v('co-hall'), wall: v('co-wall'), glass: v('co-glass'), ink: v('co-ink'), rooms: [v('co-r1'), v('co-r2'), v('co-r3'), v('co-r4')], main: v('primary'), onMain: v('on-primary'),
      card: v('surface'), text: v('text'), dim: v('text-dim'), line: v('border-strong'), ok: v('success'), warn: v('warn'), ground: v('bg'), font: '12px ' + getComputedStyle(document.body).fontFamily };
  }
  /** The floor, the walls and the windows change only with the people, the theme and the daylight: kept as a picture, twice its size so
   *  a closer look stays sharp. */
  function lay() {
    var hour = new Date().getHours(), day = hour >= 6 && hour < 18, b = edges(), q;
    if (floor && floor.day === day) return;
    floor = { day: day, x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0, img: document.createElement('canvas') };
    floor.img.width = Math.ceil(floor.w * 2); floor.img.height = Math.ceil(floor.h * 2);
    q = floor.img.getContext('2d'); q.scale(2, 2); q.translate(-b.x0, -b.y0); A.base(q, life.plan, c, day);
    floor.items = things(life.plan);
  }
  /** What stands on the floor and never moves, each piece with its depth: the sum of x and y, small = far away. */
  function things(p) {
    var out = [{ k: p.table.x + p.table.y + .9, f: function () { A.table(g, p.table); } }];
    p.plants.forEach(function (q) { out.push({ k: q[0] + q[1], f: function () { A.plant(g, q[0], q[1], q[2]); } }); });
    p.rooms.forEach(function (r) { if (r.free >= 2) out.push({ k: r.x + r.w / 2 + r.y + r.d - r.free + 1, f: function () { A.sofa(g, r.x + r.w / 2 - 1.2, r.y + r.d - r.free + .5); } }); });
    p.walls.forEach(function (w) {
      var long = w.w > w.d, n = Math.max(w.w, w.d);
      for (var i = 0; i < n; i++) (function (q) { out.push({ k: q.x + q.w / 2 + q.y + q.d / 2, f: function () { A.glass(g, q, c); } }); })(long
        ? { x: w.x + i, y: w.y, w: Math.min(1, n - i), d: w.d, left: true, right: i + 1 >= n } : { x: w.x, y: w.y + i, w: w.w, d: Math.min(1, n - i), left: i + 1 >= n, right: true });
    });
    return out;
  }
  function track(pts, color, dash) {
    g.beginPath(); pts.forEach(function (q, i) { var p = P(q[0], q[1]); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); });
    g.setLineDash(dash ? [7, 6] : []); g.lineDashOffset = -life.now * 34; g.strokeStyle = color; g.lineWidth = 2.4; g.lineJoin = 'round'; g.stroke(); g.setLineDash([]);
  }
  function person(m, now) {
    var d = m.desk, look = m.look, blink = (now + look.seed) % 4 < .13, out = [];
    out.push({ k: d.x + d.w / 2 + d.y + .4, f: function () {
      A.desk(g, d.x, d.y, d.w, d.head); A.screen(g, d.x, d.y, d.w, m.on ? m.st : 'off', now, look.seed);
      for (var i = 0; i < Math.min(3, m.mail); i++) { var q = P(d.x + .35, d.y + .5, 19 + i * 2.4); A.letter(g, q[0], q[1], .8); }
    } });
    out.push({ k: d.sx + d.sy, f: function () {
      var p = P(d.sx, d.sy), away = !(asks(m) || life.hosting(m) || m.heard);
      if (m.id === picked) { g.beginPath(); g.ellipse(p[0], p[1], 17, 8.5, 0, 0, 7); g.strokeStyle = c.main; g.lineWidth = 2; g.stroke(); }
      if (!m.on || m.out) { A.seat(g, d.sx, d.sy); A.rest(g, d.sx, d.sy, true); return; }
      if (!away) A.rest(g, d.sx, d.sy, false);
      A.seat(g, d.sx, d.sy);
      var reads = m.id === REVIEWER && m.st === 'working'; // the reviewer reads a paper, everyone else types
      A.man(g, p[0], p[1], { look: look, front: !away, flip: !away, sit: true, carry: reads, type: m.st === 'working' && away && !reads ? now + look.seed : null, blink: blink });
      if (away) A.rest(g, d.sx, d.sy, true);
    } });
    if (m.out) out.push({ k: m.x + m.y + .05, f: function () {
      var p = P(m.x, m.y); A.man(g, p[0], p[1], { look: look, front: m.dir[0] === '+', flip: m.dir === '+y' || m.dir === '-x', walk: m.path ? m.gait : null, carry: m.carry, blink: blink });
    } });
    return out;
  }
  /** Who the one talked to wrote to or heard from in the last day, and how often: { repo: letters }. */
  function partners() {
    var k = key(picked), n = {}, since = Date.now() - DAY;
    if (life.by[picked]) wrote.forEach(function (l) { var o = l.at > since && (l.a === k ? idOf(l.b) : l.b === k && idOf(l.a)); if (o) n[o] = (n[o] || 0) + 1; });
    return n;
  }

  /* ---------- names and speech: what is written, and over whom ---------- */
  /** The name over a person: on a plate with the colour of the state, the one talked to in the colour of the panel's row; an empty desk
   *  has its name in plain dim letters. `mails` = the letters with the one talked to. */
  function tag(m, mails) {
    var up = m.look.boss ? 9 : 0, here = m.on || m.out, d = m.desk, strong = m.id === picked || m === hot, tone = !here ? c.line : asks(m) ? c.warn : m.st === 'working' ? c.ok : c.dim;
    var p = onScreen(m.out ? P(m.x, m.y, 60 + up) : here ? P(d.sx, d.sy, 70 + up) : P(d.x + d.w / 2, d.y + .2, 46)), x = Math.round(p[0]), y = Math.round(p[1]);
    m.top = [x, y - 10]; m.box = [x - 24, y - 12, x + 24, y + 62 * cam.s];
    if (cam.s < .6 && !here && !strong && !mails) return null; // from far away an empty desk has no name
    g.font = (here ? '600 ' : '') + c.font;
    return { m: m, x: x, y: y, bold: here, moves: !!m.path, edge: here || strong || mails ? tone : '', ink: m.id === picked ? c.main : here || strong ? c.text : c.dim,
      text: (strong ? m.name : words.cut(g, m.name, Math.max(60, Math.round(14.4 * cam.s) * 10 - 30))) + (mails ? ' · ' + t(m === hot ? 'rm.nMailDay' : 'rm.nMail').replace('{n}', mails) : '') };
  }
  function speech(m, now) {
    if (!m.on && !m.out) return;
    if (m.say) words.say(m.top, m.say, '#fbf6e6', '#23252d');
    else if (m.heard) words.say(m.top, m.heard.who + ' · ' + m.heard.text, c.main, c.onMain);
    else if (now < m.got) words.mark(g, c, m.top, '✓', c.ok);
    else if (asks(m) && !m.out && m === hot && m.q) words.say(m.top, m.q, c.warn, c.ground);
    else if (m === hot && m.note && !m.out) words.say(m.top, m.note, c.card, c.text);
    else if (asks(m) && !m.met) words.mark(g, c, [m.top[0], m.top[1] + Math.sin(now * 3 + m.look.seed) * 1.6], m.st === 'stuck' ? '!' : '?', c.warn);
  }

  function draw() {
    if (!g || !W) return;
    if (theme !== document.documentElement.dataset.theme || !c) { theme = document.documentElement.dataset.theme; c = tones(); floor = null; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    if (!life.plan) { g.font = c.font; g.textAlign = 'center'; g.fillStyle = c.dim; g.fillText(t('chat.loading'), W / 2, H / 2); return; }
    lay();
    var now = life.now, items = floor.items.slice();
    g.save(); g.translate(W / 2, H / 2); g.scale(cam.s, cam.s); g.translate(-cam.x, -cam.y);
    g.drawImage(floor.img, floor.x, floor.y, floor.w, floor.h);
    life.trail.forEach(function (r) { track([[r.a.sx, r.a.sy], [r.b.sx, r.b.sy]], A.clear(c.main, .4 * (1 - (life.now - r.at) / life.FADE))); });
    Object.keys(mails).forEach(function (o) { var a = life.by[picked].desk, b = life.by[o].desk; track([[a.sx, a.sy], [b.sx, b.sy]], A.clear(c.main, .55)); });
    life.men.forEach(function (m) { if (m.line) track(m.line, A.clear(c.main, .85), true); items = items.concat(person(m, now)); });
    items.sort(function (a, b) { return a.k - b.k; }).forEach(function (i) { i.f(); });
    life.fly.forEach(function (e) { if (e.t < 0) return; var a = P(e.a[0], e.a[1]), b = P(e.b[0], e.b[1], 40); A.letter(g, a[0] + (b[0] - a[0]) * e.t, a[1] + (b[1] - a[1]) * e.t - Math.sin(e.t * Math.PI) * 120, 1.3); });
    g.restore();
    var order = life.men.slice().sort(function (a, b) { return ((a.on || a.out) + (a === hot || a.id === picked) * 2) - ((b.on || b.out) + (b === hot || b.id === picked) * 2); });
    var names = order.map(function (m) { return tag(m, mails[m.id]); }).filter(Boolean);
    words.names(g, c, names);
    names.forEach(function (n) { var b = n.m.box; n.m.top[1] = n.y; n.m.box = [Math.min(b[0], n.x), n.y - 2, Math.max(b[2], n.x + n.w), b[3]]; });
    order.forEach(function (m) { speech(m, now); });
    words.bubbles(g, c, W - cover());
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
    var gap = goal || life.moving() || todo.length ? 30 : life.men.some(function (m) { return asks(m) || m.st === 'working'; }) ? (document.hasFocus() ? 110 : 300) : 500;
    if (ts - last < gap) return;
    var dt = Math.min(.5, (ts - last) / 1000); last = ts;
    if (life.plan) {
      if (todo.length || life.moving()) quiet = life.now;
      var l = todo.length ? life.now >= soon && !early(todo[0]) && todo.shift() : again();
      if (l) { soon = life.now + 1.2; if (l.all) life.spread(idOf(l.a), l.text, l.who); else life.letter(idOf(l.a), idOf(l.b), l.text, l.who); } // one sets out after the other
      life.step(dt);
    }
    if (goal) {
      var k = 1 - Math.pow(.004, dt); ['x', 'y', 's'].forEach(function (n) { cam[n] += (goal[n] - cam[n]) * k; });
      if (Math.abs(cam.x - goal.x) + Math.abs(cam.y - goal.y) < .4) { cam = goal; goal = null; }
    }
    draw();
  }

  /* ---------- mouse and fingers ---------- */
  function at(e) {
    return life.men.filter(function (m) { return m.box && e.offsetX > m.box[0] && e.offsetX < m.box[2] && e.offsetY > m.box[1] && e.offsetY < m.box[3]; }).sort(function (a, b) { return b.desk.sx + b.desk.sy - a.desk.sx - a.desk.sy; })[0] || null;
  }
  function wire() {
    var down = {}, far = 0;
    ['pointermove', 'keydown'].forEach(function (n) { document.addEventListener(n, function () { touched = life.now; }, { passive: true }); });
    function grip() { var k = Object.keys(down), a = down[k[0]], b = down[k[1]] || a; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; }
    cv.addEventListener('pointerdown', function (e) { if (!Object.keys(down).length) far = 0; down[e.pointerId] = { x: e.offsetX, y: e.offsetY }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', function (e) {
      if (!down[e.pointerId]) { hot = at(e); cv.classList.toggle('on-man', !!hot); return; }
      var a = grip(), b; down[e.pointerId] = { x: e.offsetX, y: e.offsetY }; b = grip(); far += Math.abs(b.x - a.x) + Math.abs(b.y - a.y) + Math.abs(b.d - a.d);
      if (far < 6 || !life.plan) return;
      cam.x -= (b.x - a.x) / cam.s; cam.y -= (b.y - a.y) / cam.s; if (a.d > 10 && b.d > 10) zoom(b.x, b.y, b.d / a.d); // one finger moves, two bring closer
      keepIn(); draw();
    });
    cv.addEventListener('pointerup', function (e) { var one = Object.keys(down).length === 1, m = one && far < 6 && at(e); delete down[e.pointerId]; if (m) chosen(m.id); });
    cv.addEventListener('pointercancel', function (e) { delete down[e.pointerId]; });
    cv.addEventListener('pointerleave', function () { hot = null; });
    cv.addEventListener('wheel', function (e) { e.preventDefault(); if (!life.plan) return; zoom(e.offsetX, e.offsetY, e.deltaY < 0 ? 1.12 : 1 / 1.12); keepIn(); draw(); }, { passive: false });
    cv.addEventListener('dblclick', function (e) { if (!at(e)) whole(); });
    var sizes = new ResizeObserver(function (list) { if (list.some(function (x) { return x.target === cv; })) size(); else if (!held) aim(); wake(); });
    sizes.observe(cv); sizes.observe(pane); // the window or the seam was dragged, or the talk opened
  }

  /** Back to the picture as it opens, after the person moved it. */
  function whole() { held = false; aim(); }

  return {
    feed: feed, mail: mail, papers: papers, whole: whole,
    /** The view is on screen, or not any more. `onPick(id)` is called with the repo of the person that was clicked. */
    show: function (yes, onPick) {
      shown = yes; chosen = onPick || chosen; touched = life.now;
      if (!yes) return;
      if (!cv) { cv = document.getElementById('rmCo'); pane = document.getElementById('rmPane'); g = cv.getContext('2d'); wire(); }
      size();
    },
  };
})();
