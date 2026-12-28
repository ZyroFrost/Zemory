// The people of the company view: who sits, who carries a letter to whom, who comes and who leaves by the round gate. Nobody walks to look
// busy - a walk is a letter that really landed, now or earlier that day, or a session that was opened or closed. No drawing and no clock
// of its own: time moves only through step(dt), so a test plays a whole day in a moment.
function zCompanyLife() {
  'use strict';
  var plans = zCompanyPlan, SPEED = 6.5, STAY = 2.6, CROWD = 4, FLIGHT = 1.3, OVER = 4, FADE = 9, WARP = .7; // metres a second · seconds beside a desk · people out at once · a letter in the air, and one between two machines · a trail · how long the gate takes
  var me = { now: 0, plan: null, men: [], by: {}, fly: [], trail: [], FADE: FADE };
  var laid = '';

  /** Back in the seat, with nothing in hand. Letters that lay on the desk are picked up. */
  function sit(m) {
    m.x = m.desk.sx; m.y = m.desk.sy; m.dir = '-y'; m.gait = 0; m.until = 0; m.say = '';
    m.out = m.carry = false; m.path = m.then = m.busy = m.line = m.warp = null;
    if (m.on) m.mail = 0;
  }
  /** Who works here and how they are: [{ id, name, st, q, far }], far = the machine of someone who works on another one. The ground is
   *  laid again only when the people or their rooms change; then everyone starts from the seat. True when it was. */
  me.set = function (people, tree, steward, words) {
    var here = people.filter(function (x) { return !x.far; }), hosts = people.map(function (x) { return x.far; }).filter(function (h, i, l) { return h && l.indexOf(h) === i; });
    function id(x) { return x.id; }
    var rooms = plans.teams(tree, here.map(id), steward, words), others = hosts.map(function (h) {
      var ids = people.filter(function (x) { return x.far === h; }).map(id), top = h + '/' + steward; // the steward of that machine sits in its middle
      ids.sort(function (a, b) { return (b === top) - (a === top); });
      return { host: h, teams: [{ name: '', ids: ids.slice(0, 1) }].concat(ids.length > 1 ? [{ name: '', ids: ids.slice(1) }] : []) };
    }), key = JSON.stringify([rooms, others]), moved = key !== laid;
    if (moved) { laid = key; me.plan = plans.plan(rooms, others); me.fly = []; me.trail = []; }
    me.men = people.map(function (x) {
      var m = me.by[x.id] || { id: x.id, jobs: [], mail: 0, fresh: true };
      if (m.st === 'unknown') m.fresh = true; // not known yet is not away
      m.name = x.name; m.far = x.far || ''; m.st = x.st; m.q = x.q || ''; m.note = x.note || ''; m.on = x.st !== 'off' && x.st !== 'unknown';
      if (moved) { m.desk = me.plan.desks[x.id]; m.near = [null, null]; m.heard = null; m.got = 0; sit(m); }
      if (moved || m.fresh || m.far) { m.in = m.on; m.fresh = false; } // the page opens on everyone in the seat; from then on whoever comes or leaves is seen to
      if (m.on && !m.out) m.mail = 0;
      return m;
    });
    me.by = {};
    me.men.forEach(function (m) { me.by[m.id] = m; });
    if (moved) me.men.forEach(function (m) { m.jobs = m.jobs.filter(function (j) { return me.by[j.to]; }); });
    return moved;
  };

  function go(m, pts, then) {
    var at = [m.x, m.y];
    m.path = pts.filter(function (p) { var far = Math.abs(p[0] - at[0]) + Math.abs(p[1] - at[1]) > .01; if (far) at = p; return far; });
    m.out = true; m.then = then;
  }
  function next(m) { var f = m.then; m.then = null; if (f) f(); }
  function walk(m, s) {
    while (m.path.length) {
      var p = m.path[0], dx = p[0] - m.x, dy = p[1] - m.y, d = Math.abs(dx) + Math.abs(dy);
      m.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? '+x' : '-x') : dy > 0 ? '+y' : '-y';
      if (d > s) { m.x += Math.sign(dx) * Math.min(s, Math.abs(dx)); m.y += Math.sign(dy) * Math.min(s, Math.abs(dy)); return; }
      m.x = p[0]; m.y = p[1]; m.path.shift(); s -= d;
    }
    m.path = null; next(m);
  }

  /** Out of the gate, or into it: `then` is what comes after. */
  function warp(m, away, then) {
    if (!away) { m.x = me.plan.door[0]; m.y = me.plan.door[1]; m.dir = '+y'; }
    m.out = true; m.warp = { at: me.now, away: away, takes: WARP }; m.until = me.now + WARP;
    m.then = function () { m.warp = null; then(); };
  }
  /** A session was opened: its agent comes out of the gate and walks to the seat. It was closed: it walks to the gate and is gone. */
  function travel(m) {
    var seat = [m.desk.sx, m.desk.sy];
    m.in = m.on; m.busy = {};
    if (m.on) warp(m, false, function () { go(m, plans.enter(me.plan, m.desk, seat), function () { sit(m); }); });
    else go(m, plans.leave(me.plan, m.desk, seat), function () { warp(m, true, function () { sit(m); }); });
  }

  /** The free side of a desk: its right (0), then its left (1); -1 = a visitor stands at both, the next one waits. */
  function side(b) { return b.near.indexOf(null); }
  /** A letter is carried to the other's desk, read out, handed over; then home. A closed repo's letter is brought by its person from
   *  the gate. When the one written to is out, the letter stays on the desk. */
  function carry(m, j) {
    var b = me.by[j.to], left = side(b), at = plans.beside(b.desk, left), pts = m.on ? plans.way(me.plan, m.desk, b.desk, at) : plans.enter(me.plan, b.desk, at);
    m.busy = j; m.carry = true; b.near[left] = m;
    if (m.on) set(); else warp(m, false, set);
    function set() { m.line = [[m.x, m.y]].concat(pts); go(m, pts, said); }
    function said() {
      m.dir = left ? '+x' : '-x'; m.line = null; m.say = j.text; m.until = me.now + STAY;
      m.then = function () {
        m.say = ''; m.carry = false; b.near[left] = null;
        if (b.on && !b.out) b.got = me.now + 1.2; else b.mail++;
        me.trail.push({ a: m.desk, b: b.desk, at: me.now });
        m.in = m.on; // closed meanwhile: it does not go back to the seat first
        if (m.in) go(m, plans.back(me.plan, m.desk, b.desk, at), function () { sit(m); });
        else go(m, plans.leave(me.plan, b.desk, at), function () { warp(m, true, function () { sit(m); }); });
      };
    }
  }
  /** Someone at the desk is speaking: the one who sits there turns to them. */
  me.hosting = function (m) { return m.near.some(function (v) { return v && v.say; }); };

  /** A letter from one repo to another. A sender with two to carry already lets it fly; so does one on another
   *  machine, over the gap between the two; the one of the person comes in by the gate. `who` is named when nobody stands there to say it. */
  me.letter = function (from, to, text, who) {
    var a = me.by[from], b = me.by[to], door = me.plan.door, over = !!(a && b && a.far !== b.far);
    if (a === b) return;
    if (a && b && !a.far && !b.far && a.jobs.length < 2) { a.jobs.push({ to: to, text: text }); return; }
    var before = me.fly.filter(function (e) { return e.to === b; }).length; // one after the other, so each is read
    me.fly.push({ a: a ? [a.x, a.y] : door, b: b ? [b.desk.sx, b.desk.sy] : door, to: b, text: text, who: who, over: over, t: -before * STAY / (over ? OVER : FLIGHT) });
  };
  /** The same paper to everyone at work, all at once: a change of the laws goes out to every repo. The one who sends it says what it is. */
  me.spread = function (from, text, who) {
    var a = me.by[from];
    a.heard = { text: text, who: who, until: me.now + STAY + FLIGHT };
    me.men.forEach(function (b) { if (b !== a && b.on && !b.far) me.fly.push({ a: [a.desk.sx, a.desk.sy], b: [b.desk.sx, b.desk.sy], to: b, all: true, t: -me.fly.length * .06 }); });
  };
  function land(e) {
    if (e.all) { e.to.got = me.now + 1.2; return; }
    if (e.to && e.to.on && !e.to.out) e.to.heard = { text: e.text, who: e.who, until: me.now + STAY }; else if (e.to) e.to.mail++;
  }

  me.step = function (dt) {
    me.now += dt;
    me.men.forEach(function (m) {
      if (m.path) { m.gait += dt * 2.7; walk(m, SPEED * dt); }
      else if (m.until && me.now >= m.until) { m.until = 0; next(m); }
      if (m.heard && me.now >= m.heard.until) m.heard = null;
      if (!m.busy && m.in !== m.on) travel(m);
    });
    var out = me.men.filter(function (m) { return m.busy && m.busy.to; }).length;
    me.men.forEach(function (m) {
      var j = m.jobs[0];
      if (m.busy || !j || out >= CROWD || side(me.by[j.to]) < 0) return;
      m.jobs.shift(); out++;
      carry(m, j);
    });
    me.fly = me.fly.filter(function (e) { e.t += dt / (e.over ? OVER : FLIGHT); if (e.t < 1) return true; land(e); return false; });
    me.trail = me.trail.filter(function (r) { return me.now - r.at < FADE; });
  };
  /** Something is under way: a walk, a letter in the air, someone about to speak or to leave. */
  me.moving = function () { return me.fly.length > 0 || me.men.some(function (m) { return m.path || m.until || m.in !== m.on || (m.jobs.length && !m.busy); }); };
  return me;
}
