// The drawings of the company view: floor, walls, furniture, people. Each takes the canvas context first and knows nothing of
// agents or letters. A tile is 48 x 24 px and z goes up. What follows the theme comes in as `c` (the --co-* tokens of app.css);
// wood, clothes, skin and paper keep their own colours in both themes, as in any picture.
var zCompanyArt = (function () {
  'use strict';
  var TW = 48, TH = 24, WALL = 66, FONT = '"Segoe UI",system-ui,sans-serif', LIT = { working: ['#0c2a22', '#34d399'], waiting: ['#4a3405', '#fbbf24'], stuck: ['#4a3405', '#fbbf24'] };
  var SHIRT = ['#4f8fe6', '#e2705f', '#46b28a', '#b07ce0', '#e0a03c', '#3fb2c4', '#d9669c', '#7f92b8'], HAIR = ['#2b2320', '#5a3a22', '#1d2233', '#8a5a2e', '#c98f3c'];
  var SKIN = ['#f6cfae', '#edbb93', '#d79f75', '#b77b53'], PANTS = ['#2f3a55', '#3b3f4b', '#4a3b34'];

  /** Where a point of the floor stands in the picture. */
  function P(x, y, z) { return [(x - y) * TW / 2, (x + y) * TH / 2 - (z || 0)]; }
  function parts(hex) { var n = parseInt(hex.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; }
  /** A colour made darker (k < 1) or lighter (k > 1). */
  function shade(hex, k) { return '#' + parts(hex).map(function (v) { return ('0' + Math.min(255, Math.round(v * k)).toString(16)).slice(-2); }).join(''); }
  function clear(hex, a) { return 'rgba(' + parts(hex).join(',') + ',' + a + ')'; }

  function poly(g, pts, fill, stroke, lw) {
    g.beginPath();
    pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); });
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1; g.stroke(); }
  }
  /** A block: its top, its face to the lower left, its face to the lower right (either face may be left out). */
  function box(g, x, y, z, w, d, h, top, left, right) {
    if (left) poly(g, [P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)], left);
    if (right) poly(g, [P(x + w, y, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x + w, y, z)], right);
    poly(g, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], top);
  }
  function oval(g, x, y, rx, ry, fill) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fillStyle = fill; g.fill(); }
  function limb(g, x0, y0, x1, y1, w, c) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineCap = 'round'; g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
  function pill(g, x, y, w, h, r, fill, stroke) {
    g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); }
  }
  function tiles(g, x0, y0, w, d, hex) {
    var dark = shade(hex, .94);
    for (var y = 0; y < d; y++) for (var x = 0; x < w; x++) {
      var x1 = x0 + Math.min(w, x + 1), y1 = y0 + Math.min(d, y + 1);
      poly(g, [P(x0 + x, y0 + y), P(x1, y0 + y), P(x1, y1), P(x0 + x, y1)], (x + y) % 2 ? hex : dark);
    }
  }

  /* ---------- the floor, the back walls and the windows: drawn once, kept as a picture ---------- */
  function pane(g, alongX, a, b, c, day) {
    function at(u, z) { return alongX ? P(u, 0, z) : P(0, u, z); }
    var t = at(a, 52), sky = g.createLinearGradient(0, t[1], 0, t[1] + 46), frame = shade(c.wall, .6), m = (a + b) / 2;
    sky.addColorStop(0, day ? '#8fc7f3' : '#0f1a33'); sky.addColorStop(1, day ? '#d6ecfb' : '#2c4372');
    poly(g, [at(a, 52), at(b, 52), at(b, 22), at(a, 22)], sky, frame, 1.6);
    limb(g, at(m, 52)[0], at(m, 52)[1], at(m, 22)[0], at(m, 22)[1], 1.4, frame);
    if (!day) for (var i = 0; i < 4; i++) { var s = at(a + .25 + (i * .43) % (b - a - .4), 30 + (i * 7) % 19); oval(g, s[0], s[1], .8, .8, i % 2 ? '#ffe9b0' : '#cfe0ff'); }
  }
  function base(g, p, c, day) {
    var W = p.w, D = p.d, o = .35, rug = p.table, rim = parts(c.wall)[0] > 128 ? 1.1 : 1.4; // the top of a wall catches the light; on a light page only a little
    poly(g, [P(-o, D + o), P(W + o, D + o), P(W + o, D + o, -10), P(-o, D + o, -10)], shade(c.slab, .62));
    poly(g, [P(W + o, -o), P(W + o, D + o), P(W + o, D + o, -10), P(W + o, -o, -10)], shade(c.slab, .5));
    poly(g, [P(-o, -o), P(W + o, -o), P(W + o, D + o), P(-o, D + o)], c.slab);
    tiles(g, p.hall[0], 0, p.hall[1] - p.hall[0], D, c.hall);
    p.rooms.forEach(function (r, i) {
      tiles(g, r.x, r.y, r.w, r.d, c.rooms[r.head ? 0 : 1 + (i - 1) % (c.rooms.length - 1)]);
      var t = P(r.x + .35, r.y + r.d - (r.last ? .18 : .62)); // the room's name lies on its floor, in front of the desks of the next room
      g.save(); g.transform(.5, .25, -.5, .25, t[0], t[1]); g.font = '700 26px ' + FONT; g.fillStyle = c.ink; g.fillText(r.name.toUpperCase(), 0, 0, (r.w - .7) * TW); g.restore();
    });
    poly(g, [P(rug.x - .6, rug.y - .7), P(rug.x + rug.w + .6, rug.y - .7), P(rug.x + rug.w + .6, rug.y + rug.d + .7), P(rug.x - .6, rug.y + rug.d + .7)], clear(c.main, .12), clear(c.main, .35));
    poly(g, [P(0, 0, WALL), P(W, 0, WALL), P(W, 0), P(0, 0)], c.wall); poly(g, [P(0, 0, WALL), P(0, D, WALL), P(0, D), P(0, 0)], shade(c.wall, .87));
    poly(g, [P(0, 0, 6), P(W, 0, 6), P(W, 0), P(0, 0)], shade(c.wall, .74)); poly(g, [P(0, 0, 6), P(0, D, 6), P(0, D), P(0, 0)], shade(c.wall, .66));
    poly(g, [P(0, 0, WALL), P(W, 0, WALL), P(W, -o, WALL), P(-o, -o, WALL)], shade(c.wall, rim)); poly(g, [P(0, 0, WALL), P(0, D, WALL), P(-o, D, WALL), P(-o, -o, WALL)], shade(c.wall, rim * .9));
    p.windows.x.forEach(function (q) { pane(g, true, q[0], q[1], c, day); });
    p.windows.y.forEach(function (q) { pane(g, false, q[0], q[1], c, day); });
  }

  /* ---------- furniture ---------- */
  /** A piece of a low glass wall. A long wall is drawn in pieces, each at its own depth; a face between two pieces is left out. */
  function glass(g, q, c) { box(g, q.x, q.y, 0, q.w, q.d, 15, clear(c.glass, .42), q.left && clear(c.glass, .2), q.right && clear(shade(c.glass, .8), .22)); }
  function desk(g, x, y, w, boss) {
    var c = boss ? ['#9a6b3d', '#74502d', '#5f4124'] : ['#b08a5e', '#87683f', '#705634'], m = x + w / 2, cup = P(x + w - .3, y + .5, 18.4);
    poly(g, [P(x + .1, y + .78, 15), P(x + w - .1, y + .78, 15), P(x + w - .1, y + .78, 4), P(x + .1, y + .78, 4)], 'rgba(0,0,0,.2)');
    box(g, x + .05, y + .06, 0, .1, .7, 15, c[1], c[1], c[2]); box(g, x + w - .15, y + .06, 0, .1, .7, 15, c[1], c[1], c[2]);
    box(g, x, y, 15, w, .84, 3.4, c[0], c[1], c[2]);
    box(g, m - .3, y + .54, 18.4, .6, .2, 1, '#dfe3ea', '#b7bdc9', '#a4abb8'); // the keyboard
    oval(g, cup[0], cup[1], 2.8, 1.5, '#cfd5df'); g.fillStyle = '#e9edf3'; g.fillRect(cup[0] - 2.8, cup[1] - 5, 5.6, 5); oval(g, cup[0], cup[1] - 5, 2.8, 1.4, '#6b4428');
    box(g, m - .1, y + .2, 18.4, .2, .14, 3, '#2b2f39', '#23262f', '#1c1f26'); box(g, m - .56, y + .24, 21.4, 1.12, .07, 18, '#3a3f4b', '#1f222a', '#171a20');
  }
  /** What the screen on a desk shows: lines running by while the agent works, a question mark while it asks, "!" when it is stuck, a sleeping dot, nothing. */
  function screen(g, x, y, w, st, t, seed) {
    var m = x + w / 2, x0 = m - .5, x1 = m + .5, yy = y + .315, top = 38, lit = LIT[st];
    poly(g, [P(x0, yy, top), P(x1, yy, top), P(x1, yy, 23), P(x0, yy, 23)], lit ? lit[0] : st === 'idle' ? '#1b2740' : '#0d0e12');
    if (st === 'idle') { var dot = P(m, yy, 30.5); oval(g, dot[0], dot[1], 2, 2, 'rgba(155,170,205,' + (.35 + .25 * Math.sin(t * 1.4 + seed)) + ')'); }
    if (!lit) return;
    if (st === 'working') for (var i = 0; i < 5; i++) {
      var n = Math.floor(t * 4) + i, r = ((n * 7919 + seed) % 97) / 97, z = top - 2.6 - i * 2.7, a = P(x0 + .08 + (r > .6 ? .12 : 0), yy, z), b = P(x0 + .3 + r * .6, yy, z);
      limb(g, a[0], a[1], b[0], b[1], 1.3, ['#34d399', '#ffd166', '#7dd3fc'][n % 3]);
    } else { var q = P(m, yy, 27.4); g.save(); g.transform(1, .5, 0, 1, q[0], q[1]); g.font = '700 12px ' + FONT; g.textAlign = 'center'; g.fillStyle = lit[1]; g.fillText(st === 'stuck' ? '!' : '?', 0, 0); g.restore(); }
    var l = P(m, yy + .3, 24), glow = g.createRadialGradient(l[0], l[1], 2, l[0], l[1], 34);
    glow.addColorStop(0, clear(lit[1], .3)); glow.addColorStop(1, clear(lit[1], 0));
    g.globalCompositeOperation = 'lighter'; oval(g, l[0], l[1], 34, 22, glow); g.globalCompositeOperation = 'source-over';
  }
  function seat(g, x, y) {
    var p = P(x, y); oval(g, p[0], p[1], 8, 4, 'rgba(0,0,0,.25)'); limb(g, p[0], p[1] - 1, p[0], p[1] - 8, 2.4, '#262a33'); box(g, x - .3, y - .3, 8, .6, .6, 2.4, '#4b5263', '#3b4150', '#313643');
  }
  /** The back of the chair: nearer to us when the person looks away, behind them when they face us. */
  function rest(g, x, y, away) { box(g, x - .28, away ? y + .25 : y - .34, 11, .56, .08, away ? 12 : 13, '#4b5263', '#3b4150', '#313643'); }
  function plant(g, x, y, s) {
    var p = P(x, y); oval(g, p[0], p[1], 8 * s, 4 * s, 'rgba(0,0,0,.25)');
    poly(g, [[p[0] - 5.5 * s, p[1] - 9 * s], [p[0] + 5.5 * s, p[1] - 9 * s], [p[0] + 4 * s, p[1]], [p[0] - 4 * s, p[1]]], '#a5643f');
    [[-6, -17, '#2f7d54'], [6, -18, '#2f7d54'], [0, -25, '#3c9a68'], [-3.5, -20, '#46ad76'], [4, -21, '#3c9a68']].forEach(function (q) { oval(g, p[0] + q[0] * s, p[1] + q[1] * s, 5.4 * s, 7.4 * s, q[2]); });
  }
  function table(g, t) {
    box(g, t.x + .4, t.y + .3, 0, t.w - .8, t.d - .6, 13, '#8c6238', '#6b4a2a', '#583c22'); box(g, t.x, t.y, 13, t.w, t.d, 3.4, '#b98a55', '#8d673d', '#755432');
    [[.6, .4], [1.7, 1]].forEach(function (q) { var x = t.x + q[0], y = t.y + q[1]; poly(g, [P(x, y, 16.6), P(x + .4, y, 16.6), P(x + .4, y + .3, 16.6), P(x, y + .3, 16.6)], '#eef0f4'); });
  }
  /** A sofa for the floor no desk stands on, facing the aisle. */
  function sofa(g, x, y) {
    var c = ['#6d7fa6', '#56668a', '#495776'];
    box(g, x, y, 0, 2.4, .9, 8, c[0], c[1], c[2]); box(g, x, y, 8, 2.4, .26, 10, c[0], c[1], c[2]);
    box(g, x, y, 8, .26, .9, 5, c[0], c[1], c[2]); box(g, x + 2.14, y, 8, .26, .9, 5, c[0], c[1], c[2]);
  }
  function letter(g, x, y, k) {
    pill(g, x - 6 * k, y - 4 * k, 12 * k, 8.4 * k, 1.4, '#fbf6e6', '#b58a2c');
    g.beginPath(); g.moveTo(x - 6 * k, y - 3.6 * k); g.lineTo(x, y + .8 * k); g.lineTo(x + 6 * k, y - 3.6 * k); g.strokeStyle = '#b58a2c'; g.lineWidth = 1; g.stroke();
  }

  /* ---------- people ---------- */
  function hash(s) { for (var h = 7, i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  /** How a repo's person looks: always the same for one name. The steward wears gold and a crown, the reviewer of the laws white with a gold tie. */
  function look(id, boss, reviewer) {
    var h = hash(id + 'x'), shirt = boss ? '#e9b949' : reviewer ? '#eef1f7' : SHIRT[h % 8];
    if (reviewer) return { seed: h % 997, shirt: shirt, sleeve: shade(shirt, .84), pants: '#2a2c36', hair: HAIR[1], skin: SKIN[0], bun: true, glasses: true, tie: '#d9a526' };
    return { boss: boss, tie: boss && '#1d1f27', seed: h % 997, shirt: shirt, sleeve: shade(shirt, .84), pants: boss ? '#2a2c36' : PANTS[(h >> 3) % 3], hair: boss ? HAIR[0] : HAIR[(h >> 5) % 5], skin: boss ? SKIN[0] : SKIN[(h >> 8) % 4],
      long: !boss && (h >> 11) % 4 === 0, bun: !boss && (h >> 11) % 4 === 1, glasses: !boss && (h >> 14) % 3 === 0 };
  }
  function face(g, l, hy, blink) {
    oval(g, .4, hy, 8.5, 8.3, l.skin); oval(g, -.6, hy + 3.6, 1.7, 1.1, 'rgba(235,120,105,.35)'); oval(g, 7, hy + 3.4, 1.4, 1.1, 'rgba(235,120,105,.35)');
    if (blink) { limb(g, 1, hy + 1, 2.8, hy + 1, 1, '#23252d'); limb(g, 5, hy + 1, 6.8, hy + 1, 1, '#23252d'); } else { oval(g, 1.9, hy + .8, 1.15, 1.7, '#23252d'); oval(g, 5.9, hy + .8, 1.1, 1.7, '#23252d'); }
    g.beginPath(); g.arc(4, hy + 3.4, 1.7, .3, 2.8); g.strokeStyle = '#8d4a3c'; g.lineWidth = .9; g.stroke();
    if (l.glasses) { g.strokeStyle = '#2a2d36'; g.lineWidth = .8; g.beginPath(); g.arc(1.9, hy + .8, 2.4, 0, 7); g.moveTo(8.2, hy + .8); g.arc(5.9, hy + .8, 2.2, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(-8.6, hy + 3.4); g.bezierCurveTo(-10.4, hy - 11.4, 9.6, hy - 12, 9, hy - 1.2); g.lineTo(7, hy - 3); g.quadraticCurveTo(1.6, hy - 5.4, -2.6, hy - 2); g.quadraticCurveTo(-5, hy, -5.2, hy + 4.4); g.closePath(); g.fillStyle = l.hair; g.fill();
  }
  function nape(g, l, hy) {
    oval(g, 7.4, hy + 1.6, 2, 2.6, l.skin); oval(g, 0, hy + 5.4, 4, 3, l.skin); oval(g, -.2, hy - .4, 8.8, 8.7, l.hair);
    if (l.long) { g.beginPath(); g.roundRect(-8.4, hy - 2, 15, 15, 5); g.fillStyle = l.hair; g.fill(); }
    g.beginPath(); g.arc(-1.6, hy - 2.4, 5, 3.6, 5.2); g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1.6; g.stroke();
  }
  /** One person with the feet at (px, py). o: look · front (we see the face) · flip (turned the other way) · sit · walk (0..1.., the
   *  step) · type (a time while typing) · carry (a letter in hand) · blink. */
  function man(g, px, py, o) {
    var l = o.look, f = o.front, step = o.walk == null ? 0 : Math.sin(o.walk * Math.PI * 2), bob = o.walk == null ? 0 : Math.abs(Math.cos(o.walk * Math.PI * 2)) * 1.6, fy = f ? 1 : -1, typing = o.type != null;
    var hy = -31 + (typing ? Math.sin(o.type * 5) * .5 : 0);
    g.save(); g.translate(px, py); g.scale(1.24, 1.24);
    if (!o.sit) oval(g, 0, 0, 9, 4.4, 'rgba(0,0,0,.3)');
    if (o.flip) g.scale(-1, 1);
    g.translate(0, (o.sit ? -10 : 0) - bob);
    if (!o.sit) [[-2.8, step], [2.8, -step]].forEach(function (q) {
      var x = q[0] + q[1] * 4.4, y = -1 + q[1] * 1.8 * fy + bob; limb(g, q[0], -10, x, y - .6, 5, l.pants); limb(g, x, y, x + 2.2, y, 3.6, '#20222a');
    });
    else if (f) { limb(g, -3, -9, -.5, -5, 5, l.pants); limb(g, 3, -9, 5.5, -4.4, 5, l.pants); }
    function arm(x, k) {
      if (typing) { var up = Math.sin(o.type * 17 + k * 2.4) * 1.3; limb(g, x, -20, x + 5.5, -17.5 + up, 4.2, l.sleeve); oval(g, x + 7.4, -18.6 + up, 2.1, 2.1, l.skin); }
      else if (o.carry && k) { limb(g, x, -20, x + 2.6, -14.5, 4.2, l.sleeve); oval(g, x + 3.6, -14, 2.2, 2.2, l.skin); }
      else { var s = k ? step : -step; limb(g, x, -20, x + s * 3.4, -12.4 - Math.abs(s), 4.2, l.sleeve); oval(g, x + s * 3.8, -11 - Math.abs(s), 2.2, 2.2, l.skin); }
    }
    if (!f && o.carry) letter(g, 11, -16, 1);
    arm(f ? -7 : 7, f ? 0 : 1);
    if (l.long && f) { g.fillStyle = l.hair; g.beginPath(); g.roundRect(-8.8, -33, 15, 15, 5); g.fill(); }
    g.beginPath(); g.moveTo(-6.6, -20.6); g.quadraticCurveTo(-6.4, -23.4, -3, -23.4); g.lineTo(3, -23.4); g.quadraticCurveTo(6.4, -23.4, 6.6, -20.6); g.lineTo(6, -8.6); g.lineTo(-6, -8.6); g.closePath(); g.fillStyle = l.shirt; g.fill();
    g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(2.2, -22.4, 3.4, 13.4);
    if (l.tie && f) limb(g, 1.6, -22, 1.6, -13.5, 2.2, l.tie);
    if (l.boss && !f) { g.save(); if (o.flip) g.scale(-1, 1); g.font = '800 8.5px ' + FONT; g.textAlign = 'center'; g.fillStyle = '#1d1f27'; g.fillText('Z', 0, -12.4); g.restore(); }
    arm(f ? 7 : -7, f ? 1 : 0);
    if (f && o.carry) letter(g, 11, -14.5, 1);
    if (f) face(g, l, hy, o.blink); else nape(g, l, hy);
    if (l.bun) oval(g, -.4, hy - 9.6, 3.6, 3.3, l.hair);
    if (l.boss) poly(g, [[-5, hy - 8], [-5.6, hy - 13.4], [-2.4, hy - 10.6], [.2, hy - 14.6], [2.8, hy - 10.6], [6, hy - 13.4], [5.4, hy - 8]], '#ffd166', '#a8791b', .8);
    g.restore();
  }

  return { P: P, poly: poly, oval: oval, limb: limb, pill: pill, clear: clear, base: base, glass: glass, desk: desk, screen: screen, seat: seat, rest: rest, plant: plant, table: table, sofa: sofa, letter: letter, look: look, man: man };
})();
