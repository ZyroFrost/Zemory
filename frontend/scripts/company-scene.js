// The company view in three dimensions (plan/45 §3a): the ground of company-build.js at night, the people, their screens, the letters, and
// the camera the mouse turns. It knows where things stand and how they move, nothing of who writes to whom. Everybody is drawn with a few
// instanced meshes, one per part of the body, so forty people cost as much as one. three.js is fetched the first time the view is shown.
var zCompanyScene = (function () {
  'use strict';
  var T = null, ren = null, scene = null, cam = null, ctl = null, ground = null, parts = {}, ring = null, beam = null, drones = [], arcs = [], plan = null, W = 0, H = 0, side = 0, slid = 0, slide = 0, goal = null, stir = 0, last = 0, from = '', later = 0;
  var SHIRT = ['#2f62ff', '#e2705f', '#2fa27c', '#9a6be0', '#d98a3a', '#2f9fb5', '#d05a92', '#6f7fb5'], HAIR = ['#2b2745', '#4a2f22', '#1d2233', '#7a5230', '#b98a4c'], SKIN = ['#f2dfcf', '#edbb93', '#d79f75', '#b77b53'];
  var SCREEN = { working: '#5c8dff', idle: '#2c4483', waiting: '#e0a42b', stuck: '#e05340', off: '#10131f' }, FACE = { '-y': 0, '+y': Math.PI, '+x': -Math.PI / 2, '-x': Math.PI / 2 };
  var TALL = 1.12, NEAR = 26, VIEW = [.56, .62, .56], mats = null; // the size of a person · how close the camera comes to one · where it looks from

  function V(x, y, z) { return new T.Vector3(x, y, z); }
  function hash(s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  /** What someone looks like, the same every day. */
  function look(id, boss) { var h = hash(id); return { seed: h % 97, boss: boss, shirt: boss ? '#e9b949' : SHIRT[h % 8], hair: boss ? '#ffd166' : HAIR[(h >> 3) % 5], skin: SKIN[(h >> 6) % 4] }; }

  /** three.js, once; then(true) when it is here, then(false) when it did not come. */
  function load(then) {
    if (T) return then(true);
    if (window.THREE) { T = window.THREE; return then(true); }
    var s = document.createElement('script');
    s.src = '/public/three.js'; s.onload = function () { T = window.THREE || null; then(!!T); }; s.onerror = function () { then(false); };
    document.head.appendChild(s);
  }
  function many(name, geo, max, mat) {
    var m = new T.InstancedMesh(geo, mat || mats.cloth, max);
    m.frustumCulled = false; m.count = 0; m.setColorAt(0, new T.Color('#ffffff')); scene.add(m); parts[name] = m;
  }
  /** One more of a part: where it stands (the person's place times its own) and its colour. */
  function put(name, matrix, color) { var m = parts[name]; if (m.count >= m.instanceMatrix.count) return; m.setMatrixAt(m.count, matrix); m.setColorAt(m.count, color); m.count++; }

  /* ---------- what it is drawn with, and when the browser takes that away ---------- */
  // The browser's graphics process ends when a Remote Desktop session opens or closes, or its driver starts again. The first time the picture
  // comes back by itself (three.js draws on). Ended again soon after, the browser gives this page nothing for some minutes and never comes back
  // to a canvas it refused: a white sheet stayed there for the evening (01/01). So a new canvas asks in its place, as long as somebody looks.
  var soft = false; // no graphics card in use (Remote Desktop, a virtual machine): the processor draws, about 0.2 s of it for one picture (measured 03/01)
  var sheet = null, gone = false, asked = 0, AGAIN = 5000; // what is drawn on · the browser took it away · when it was asked for last · ms between two times
  /** Draw on a new canvas in the place of this one. False when the browser gives nothing to draw with; the old one stays then, for a canvas
   *  that was refused or lost is painted white. */
  function paint(was) {
    var r, canvas = was.cloneNode(false);
    canvas.style.visibility = '';
    try { r = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'low-power' }); } catch (e) { return false; }
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.18;
    function turn(lost) { if (canvas !== sheet) return; gone = lost; asked = 0; canvas.style.visibility = lost ? 'hidden' : ''; }
    canvas.addEventListener('webglcontextlost', function () { turn(true); });
    canvas.addEventListener('webglcontextrestored', function () { turn(false); });
    was.replaceWith(canvas); ren = r; sheet = canvas; turn(false);
    var gl = r.getContext(), card = gl.getExtension('WEBGL_debug_renderer_info');
    soft = !!card && /swiftshader|basic render|llvmpipe|software/i.test(gl.getParameter(card.UNMASKED_RENDERER_WEBGL));
    return true;
  }
  /** The picture is gone: true when there is one again. The browser gets a moment to bring it back itself, then a new canvas is tried. */
  function mend() {
    var now = performance.now(), old = ren;
    if (!asked) asked = now;
    if (now - asked < AGAIN) return false;
    asked = now;
    if (!paint(sheet)) return false;
    old.dispose(); size(W, H, side);
    return true;
  }

  /** The sky, the light on the people, the parts everything is made of. False when this machine cannot draw it. */
  function start(canvas, input, moved) {
    if (!paint(canvas)) return false;
    scene = new T.Scene(); scene.fog = new T.Fog('#0d1540', 110, 230); cam = new T.PerspectiveCamera(26, 1, 1, 500);
    ctl = new T.OrbitControls(cam, input);
    Object.assign(ctl, { enabled: false, enableDamping: true, dampingFactor: .1, minDistance: 12, maxDistance: 190, minPolarAngle: .2, maxPolarAngle: 1.3 });
    ctl.addEventListener('start', function () { goal = null; stir = performance.now(); if (!later) from = place(); clearTimeout(later); moved(); });
    ctl.addEventListener('change', function () { if (!goal) stir = performance.now(); });
    ctl.addEventListener('end', function () { clearTimeout(later); later = setTimeout(keep, 400); });
    mats = { cloth: new T.MeshLambertMaterial({ flatShading: true }), plain: new T.MeshBasicMaterial({ toneMapped: false }) };
    scene.add(new T.HemisphereLight('#a9b8f5', '#3a2f3a', 1.6), new T.AmbientLight('#ffc9a0', .9));
    var sun = new T.DirectionalLight('#c8d2ff', 1.5); sun.position.set(-10, 26, 14); scene.add(sun);
    many('body', new T.CapsuleGeometry(.17, .32, 2, 8), 120); many('head', new T.IcosahedronGeometry(.18, 1), 120); many('hair', new T.SphereGeometry(.195, 8, 5, 0, 6.3, 0, 1.5), 120);
    many('arm', new T.BoxGeometry(.08, .08, .36), 240); many('leg', new T.BoxGeometry(.11, .5, .12), 240);
    many('paper', new T.BoxGeometry(.32, .22, .03), 160, mats.plain); many('strip', new T.BoxGeometry(1, 1, 1), 400, mats.plain);
    many('screen', new T.PlaneGeometry(.88, .5), 160, new T.MeshBasicMaterial({ map: code(), toneMapped: false }));
    ring = new T.Mesh(new T.RingGeometry(.42, .52, 28), new T.MeshBasicMaterial({ color: '#ffd166', toneMapped: false, transparent: true, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.visible = false; scene.add(ring);
    beam = new T.Mesh(new T.CylinderGeometry(.75, 1, 4, 28, 1, true), new T.MeshBasicMaterial({ color: '#8fd8ff', toneMapped: false, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending })); beam.visible = false; scene.add(beam);
    sky();
    return true;
  }
  /** What stands on a screen: lines of code, white, coloured by the state of who sits there. */
  function code() {
    var c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = 128; c.height = 72; g.fillStyle = '#6b6f7a'; g.fillRect(0, 0, 128, 72); g.fillStyle = '#ffffff';
    for (var i = 0; i < 7; i++) g.fillRect(8 + (i * 5 % 3) * 9, 8 + i * 8.6, 28 + (i * 37) % 62, 3.6);
    return new T.CanvasTexture(c);
  }
  function rnd(n) { var s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); }
  function sky() {
    var at = [], g = new T.BufferGeometry(), puffs = [], i, k;
    for (i = 0; i < 700; i++) { var a = rnd(i) * 6.283, h = rnd(i + 900) * 2.6 - 1.3; at.push(Math.cos(a) * Math.cos(h) * 240, Math.sin(h) * 240, Math.sin(a) * Math.cos(h) * 240); }
    g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
    scene.add(new T.Points(g, new T.PointsMaterial({ color: '#cfdcff', size: 1.5, sizeAttenuation: false, transparent: true, opacity: .8, fog: false })));
    for (i = 0; i < 46; i++) {
      var b = rnd(i + 40) * 6.283, r = 26 + rnd(i + 80) * 44;
      for (k = 0; k < 3; k++) { var p = new T.IcosahedronGeometry(1.5 + rnd(i + k * 5) * 1.9, 1); p.translate(Math.cos(b) * r + (k - 1) * 2.2, -8 - rnd(i + 7) * 7 + (k === 1 ? .5 : 0), Math.sin(b) * r - 6 + rnd(k + i) * 1.6); puffs.push(p); }
    }
    scene.add(new T.Mesh(T.mergeGeometries(puffs), new T.MeshLambertMaterial({ color: '#5a6cb8', flatShading: true, transparent: true, opacity: .3, depthWrite: false })));
  }

  /* ---------- the ground, when the people or their rooms changed ---------- */
  function drop(o) { scene.remove(o); o.traverse(function (x) { if (x.geometry) x.geometry.dispose(); if (x.material) { if (x.material.map) x.material.map.dispose(); x.material.dispose(); } }); }
  function lay(p) {
    if (ground) drop(ground);
    drones.forEach(drop); drones = []; plan = p; ground = zCompanyBuild(T, p);
    ctl.enabled = true; // not before: a click would hold a picture that was never aimed at anything, and it stayed empty
    arcs = p.clusters.slice(1).map(function (c) { // the way through the air to another machine
      var a = p.clusters[0], q = new T.QuadraticBezierCurve3(V(a.x, .6, a.y), V((a.x + c.x) / 2, 15, (a.y + c.y) / 2), V(c.x, .6, c.y));
      var l = new T.Line(new T.BufferGeometry().setFromPoints(q.getPoints(80)), new T.LineDashedMaterial({ color: '#ffb27a', dashSize: .6, gapSize: .4 }));
      l.computeLineDistances(); ground.add(l); return q;
    });
    scene.add(ground);
  }
  function drone(i) {
    if (drones[i]) return drones[i];
    var d = new T.Group(), fans = [];
    function part(w, h, l, color, x, y, z) { var m = new T.Mesh(new T.BoxGeometry(w, h, l), new T.MeshLambertMaterial({ color: color, emissive: color, emissiveIntensity: .25, flatShading: true })); m.position.set(x, y, z); d.add(m); return m; }
    part(.7, .2, .5, '#e9b949', 0, 0, 0); part(.55, .36, .05, '#fff3d6', 0, -.32, 0);
    [-.55, .55].forEach(function (x) { [-.45, .45].forEach(function (z) { fans.push(part(.62, .02, .08, '#f4f6ff', x, .17, z)); }); });
    d.fans = fans; d.scale.setScalar(1.5); scene.add(d); return (drones[i] = d);
  }

  /* ---------- the camera ---------- */
  function size(w, h, cover) {
    W = w; H = h; side = Math.min(cover, w);
    ren.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1)); ren.setSize(w, h, false);
    cam.aspect = w / h; shift(slid);
  }
  /** The picture slid to the left by so many pixels: neither turned nor nearer, so the person's place in it is kept. */
  function shift(px) { slid = px; cam.setViewOffset(W, H, px, 0, W, H); cam.updateProjectionMatrix(); }
  /** Keep a place of the ground, [x, y], out from under the talk; none, or one in sight: the picture stands where it was. */
  function clear(p) { var q = p && side ? at(p[0], p[1], 1) : null; slide = q ? Math.max(0, Math.min(side, q[0] + slid - (W - side) + 80)) : 0; }
  function stand(t, d, dir) { cam.position.copy(t).addScaledVector(dir, d); cam.lookAt(t); cam.updateMatrixWorld(); }
  /** The place the person turned the picture to is there again after a reload, until they ask for the whole of it. A click turns nothing and keeps nothing. */
  function place() { return JSON.stringify(cam.position.toArray().concat(ctl.target.toArray()).map(function (v) { return Math.round(v * 100) / 100; })); }
  function keep() {
    if (performance.now() - stir < 400) { later = setTimeout(keep, 400); return; } // let go of, it glides on for a moment
    later = 0; if (place() !== from) zKeep.set('co.view', place());
  }
  function forget() { zKeep.drop('co.view'); }
  function back() {
    var v = null; try { v = JSON.parse(zKeep.get('co.view')); } catch (x) { /* none */ }
    if (!Array.isArray(v) || v.length !== 6 || !v.every(isFinite)) return false;
    cam.position.fromArray(v); ctl.target.fromArray(v, 3); cam.lookAt(ctl.target); cam.updateMatrixWorld(); goal = null;
    return true;
  }
  /** Where the camera sees every island. */
  function whole() {
    var dir = V(VIEW[0], VIEW[1], VIEW[2]).normalize(), t = V((plan.x0 + plan.x1) / 2, 0, (plan.y0 + plan.y1) / 2), d = 90, pos = cam.position.clone(), turn = cam.quaternion.clone(), pts = [], was = slid;
    shift(0);
    plan.rooms.forEach(function (r) { [r.x, r.x + r.w].forEach(function (x) { [r.y, r.y + r.d].forEach(function (z) { pts.push(V(x, -1.5, z), V(x, 2.6, z)); }); }); });
    for (var i = 0; i < 8; i++) {
      stand(t, d, dir);
      var b = [9, -9, 9, -9], half = d * Math.tan(cam.fov * Math.PI / 360);
      pts.forEach(function (p) { var q = p.clone().project(cam); b = [Math.min(b[0], q.x), Math.max(b[1], q.x), Math.min(b[2], q.y), Math.max(b[3], q.y)]; });
      t.addScaledVector(V(1, 0, 0).applyQuaternion(cam.quaternion), (b[0] + b[1]) / 2 * half * cam.aspect).addScaledVector(V(0, 1, 0).applyQuaternion(cam.quaternion), (b[2] + b[3]) / 2 * half);
      d *= Math.max((b[1] - b[0]) * W / 2 / (W - 24), (b[3] - b[2]) / 2 / .95);
    }
    cam.position.copy(pos); cam.quaternion.copy(turn); shift(was);
    return { t: t, d: Math.min(d, 180), dir: dir };
  }
  /** Turn to a place of the ground, [x, y], or to the whole of it; at once, or gliding there. */
  function aim(at, jump) {
    if (!plan || !W) return;
    clearTimeout(later); later = 0; // from here on it is not the person who moves it
    goal = at ? { t: V(at[0], .6, at[1]), d: Math.max(NEAR, NEAR * 1.1 * H / Math.max(200, W)) } : whole();
    if (jump) { ctl.target.copy(goal.t); stand(goal.t, goal.d, goal.dir || V(VIEW[0], VIEW[1], VIEW[2]).normalize()); goal = null; }
  }
  function glide(dt) {
    var k = 1 - Math.pow(.004, dt);
    if (slid !== slide) shift(Math.abs(slide - slid) < 1 ? slide : slid + (slide - slid) * k);
    if (!goal) return;
    var off = cam.position.clone().sub(ctl.target), d = off.length(), dir = off.divideScalar(d);
    if (goal.dir) dir.lerp(goal.dir, k).normalize();
    ctl.target.lerp(goal.t, k); d += (goal.d - d) * k; stand(ctl.target, d, dir);
    if (ctl.target.distanceTo(goal.t) + Math.abs(d - goal.d) < .1) goal = null;
  }
  /** Where a point stands on the screen: [x, y, how far away]; null when it is behind the camera. */
  function at(x, y, h) { var p = V(x, h || 0, y), far = p.distanceTo(cam.position); p.project(cam); return p.z > 1 ? null : [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H, far]; }
  /** How many pixels a metre is, at the place looked at. */
  function scale() { return H / 2 / Math.tan(cam.fov * Math.PI / 360) / cam.position.distanceTo(ctl.target); }

  /* ---------- people and what they carry ---------- */
  var tint = {};
  function color(hex) { return tint[hex] || (tint[hex] = new T.Color(hex)); }
  function part(name, base, x, y, z, rx, hex) { put(name, base.clone().multiply(new T.Matrix4().makeRotationX(rx || 0).setPosition(x, y, z)), color(hex)); }
  function person(m, now, dt) {
    var l = m.look, sit = !m.out, typing = sit && m.st === 'working' && !m.front, step = m.path ? m.gait * 3.2 : 0, want = sit ? (m.front ? Math.PI * .8 : 0) : FACE[m.dir] || 0;
    var turn = m.turn === undefined ? want : m.turn, gap = Math.atan2(Math.sin(want - turn), Math.cos(want - turn));
    m.turn = turn += gap * Math.min(1, dt * 12);
    // in the gate: thin and drawn out while it takes them, themselves again when they step out
    var gone = m.warp ? Math.min(.98, Math.max(0, m.warp.away ? (now - m.warp.at) / m.warp.takes : 1 - (now - m.warp.at) / m.warp.takes)) : 0;
    if (m.warp) { beam.visible = true; beam.position.set(m.x, 2, m.y); beam.material.opacity = Math.max(beam.material.opacity, .45 * Math.sin(Math.PI * gone)); }
    var base = new T.Matrix4().makeRotationY(turn + gone * 9).scale(V(TALL * (1 - gone), TALL * (1 + gone), TALL * (1 - gone))).setPosition(m.x, sit ? -.03 : Math.abs(Math.sin(step)) * .05, m.y);
    part('body', base, 0, .82, 0, 0, l.shirt); part('head', base, 0, 1.28, 0, 0, l.skin); part('hair', base, 0, 1.31, .01, 0, l.hair);
    [-1, 1].forEach(function (s) {
      part('arm', base, s * .2, typing ? .9 + Math.sin(now * 13 + s + l.seed) * .035 : .92, -.2, m.carry || sit ? 0 : s * Math.sin(step) * .5, l.skin);
      if (sit) part('leg', base, s * .08, .52, -.2, 1.35, '#222845'); else part('leg', base, s * .08, .28, 0, m.path ? s * Math.sin(step) * .65 : 0, '#222845');
    });
    if (m.carry || m.reads) part('paper', base, 0, 1, -.42, m.reads ? -.7 : 0, '#fff3d6');
  }
  function strip(a, b, wide, high, hex, bright) {
    var len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < .01) return;
    var m = new T.Matrix4().makeRotationY(Math.atan2(b[0] - a[0], b[1] - a[1])).scale(V(wide, .02, len)).setPosition((a[0] + b[0]) / 2, high, (a[1] + b[1]) / 2);
    put('strip', m, color(hex).clone().multiplyScalar(bright));
  }
  /** A line along a way over the floors; `run` = lights that move along it. */
  function trace(pts, hex, bright, run) {
    var gone = 0;
    pts.forEach(function (p, i) {
      if (!i) return;
      var q = pts[i - 1], len = Math.hypot(p[0] - q[0], p[1] - q[1]);
      strip(q, p, .13, .085, hex, bright);
      if (run !== undefined) for (var s = (run * 5 - gone) % 2.4; s < len; s += 2.4) if (s > 0) { var k = s / len, x = q[0] + (p[0] - q[0]) * k, y = q[1] + (p[1] - q[1]) * k; strip([x - .1, y], [x + .1, y], .2, .12, '#fff3d6', 1); }
      gone += len;
    });
  }

  /** One picture. men = the people of company-life.js, each with `front` (turned to who looks) and `reads`; lines = [{ pts, bright, run }]
   *  over the floors; fly = the letters in the air; picked = who has the ring at their feet. False: there is nothing to draw on for now. */
  function draw(men, lines, fly, picked, now) {
    var dt = Math.min(.1, Math.max(0, now - last)), over = 0;
    last = now; glide(dt || .03); ctl.update(); // the camera glides on while the clock of the people stands
    Object.keys(parts).forEach(function (k) { parts[k].count = 0; });
    ring.visible = beam.visible = false; beam.material.opacity = 0;
    men.forEach(function (m) {
      var d = m.desk, on = m.on || m.out, st = !m.on ? 'off' : m.st, lit = color(SCREEN[st] || SCREEN.idle);
      if (st === 'working') lit = lit.clone().multiplyScalar(.92 + Math.sin(now * 5 + m.look.seed) * .08);
      put('screen', new T.Matrix4().makeTranslation(d.sx, 1.19, d.y + .268), lit);
      for (var i = 0; i < Math.min(3, m.mail); i++) put('paper', new T.Matrix4().makeRotationX(-Math.PI / 2).setPosition(d.x + .3, .77 + i * .04, d.y + .5), color('#fff3d6'));
      if (on) person(m, now, dt);
      if (m.id === picked) { ring.visible = true; ring.position.set(m.out ? m.x : d.sx, .1, m.out ? m.y : d.sy); }
    });
    lines.forEach(function (l) { trace(l.pts, '#ffd166', l.bright, l.run); });
    fly.forEach(function (e) {
      if (e.t < 0) return;
      var x = e.a[0] + (e.b[0] - e.a[0]) * e.t, y = e.a[1] + (e.b[1] - e.a[1]) * e.t;
      if (!e.over) { put('paper', new T.Matrix4().makeRotationY(e.t * 6).scale(V(1.5, 1.5, 1.5)).setPosition(x, 1.2 + Math.sin(e.t * Math.PI) * 5, y), color('#fff3d6')); return; }
      var d = drone(over++), k = e.t * e.t * (3 - 2 * e.t);
      d.visible = true; d.position.set(e.a[0] + (e.b[0] - e.a[0]) * k, 1.8 + Math.sin(k * Math.PI) * 7.5, e.a[1] + (e.b[1] - e.a[1]) * k); d.rotation.y = Math.atan2(e.a[0] - e.b[0], e.a[1] - e.b[1]);
      d.fans.forEach(function (f) { f.rotation.y = now * 40; });
    });
    drones.forEach(function (d, i) { if (i >= over) d.visible = false; });
    Object.keys(parts).forEach(function (k) { parts[k].instanceMatrix.needsUpdate = true; parts[k].instanceColor.needsUpdate = true; });
    if (gone && !mend()) return false;
    ren.render(scene, cam);
    return true;
  }

  return { back: back, forget: forget, load: load, start: start, look: look, lay: lay, size: size, aim: aim, clear: clear, at: at, scale: scale, draw: draw,
    /** The camera is under way, or was turned a moment ago: the picture is wanted at once, not at the next beat. */
    soft: function () { return soft; },
    busy: function () { return !!goal || slid !== slide || performance.now() - stir < 700; } };
})();
