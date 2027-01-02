// What stands still in the company view, as geometry from the ground plan: islands, bridges, rails, desks, lamps, plants, the lit ways.
// Everything goes into two heaps, lit and glowing, so the whole ground is two meshes. The light of the lamps is worked out once into the
// colours of the corners: real lamps, one per room, brought an office GPU down to a frame a second. T = three.js.
function zCompanyBuild(T, plan) {
  'use strict';
  var lit = [], hot = [], lamps = [], LAMP = '#ffe2b8', GOLD = '#ffd166', WAY = '#b98a2c', RAIL = '#8f98b5', BRIDGE = ['#85726c', '#786660'];
  function V(x, y, z) { return new T.Vector3(x, y, z); }
  function rnd(n) { var s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); }
  /** A shape turned, moved, given one colour and put on a heap. */
  function add(geo, color, x, y, z, to) {
    var q = geo.index ? geo.toNonIndexed() : geo, c = new T.Color(color), n, a, i;
    Object.keys(q.attributes).forEach(function (k) { if (k !== 'position') q.deleteAttribute(k); });
    q.translate(x, y, z); q.computeVertexNormals();
    n = q.attributes.position.count; a = new Float32Array(n * 3);
    for (i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    q.setAttribute('color', new T.BufferAttribute(a, 3)); (to || lit).push(q);
  }
  function box(x, y, z, w, h, d, color, to) { add(new T.BoxGeometry(w, h, d), color, x + w / 2, y + h / 2, z + d / 2, to); }
  function cyl(x, y, z, r, h, color, n, top) { add(new T.CylinderGeometry(top === undefined ? r : top, r, h, n || 10), color, x, y + h / 2, z); }
  /** A bar from a to b. */
  function bar(a, b, t, color, to) {
    var v = V(0, 0, 0).subVectors(b, a), g = new T.BoxGeometry(t, t, v.length()), m = a.clone().add(b).multiplyScalar(.5);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0, 0, 1), v.normalize())); add(g, color, m.x, m.y, m.z, to);
  }

  /* ---------- islands and bridges ---------- */
  function ring(r) { var x = r.x, z = r.y, w = r.w, d = r.d, c = r.cut; return [[x + c, z], [x + w - c, z], [x + w, z + c], [x + w, z + d - c], [x + w - c, z + d], [x + c, z + d], [x, z + d - c], [x, z + c]]; }
  function rail(a, b) {
    var len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 1.3));
    if (len < .15) return;
    [.7, .38].forEach(function (y) { bar(V(a[0], y, a[1]), V(b[0], y, b[1]), .045, RAIL); });
    for (var i = 0; i <= n; i++) box(a[0] + (b[0] - a[0]) * i / n - .03, 0, a[1] + (b[1] - a[1]) * i / n - .03, .06, .74, .06, '#737c99');
  }
  /** The rail along one side of an island, open where a bridge lands. */
  function fence(a, b) {
    var ax = Math.abs(a[1] - b[1]) < .01 ? 0 : Math.abs(a[0] - b[0]) < .01 ? 1 : -1, from, end;
    if (ax < 0) return rail(a, b);
    from = a[ax] < b[ax] ? a : b; end = from === a ? b : a;
    plan.bridges.map(function (q) { return ax ? [q.x, q.x + q.w, q.y, q.y + q.d] : [q.y, q.y + q.d, q.x, q.x + q.w]; }) // across: from, to · along: from, to
      .filter(function (q) { return a[1 - ax] > q[0] - .1 && a[1 - ax] < q[1] + .1 && q[2] > from[ax] - .7 && q[3] < end[ax] + .7; })
      .sort(function (p, q) { return p[2] - q[2]; })
      .forEach(function (q) { var e = from.slice(), f = from.slice(); e[ax] = Math.max(from[ax], q[2]); f[ax] = Math.min(end[ax], q[3]); rail(from, e); from = f; });
    rail(from, end);
  }
  function island(r) {
    var k = ring(r), mx = r.x + r.w / 2, mz = r.y + r.d / 2, top = new T.ExtrudeGeometry(new T.Shape(k.map(function (p) { return new T.Vector2(p[0], -p[1]); })), { depth: .3, bevelEnabled: false });
    var under = k.map(function (p) { return [mx + (p[0] - mx) * .62, mz + (p[1] - mz) * .62]; }), pos = [], rock = new T.BufferGeometry();
    var tone = r.head ? ['#8a7564', '#93806d', '#806c5c', '#8d7968'] : ['#77676a', '#806f70', '#6f6064', '#7a6a6c'];
    function glow(p) { return V(mx + (p[0] - mx) * 1.1, -2.05, mz + (p[1] - mz) * 1.1); }
    top.rotateX(-Math.PI / 2); add(top, '#5b5058', 0, -.31, 0);
    k.forEach(function (a, i) {
      var b = k[(i + 1) % 8], c = under[i], d = under[(i + 1) % 8];
      pos.push(a[0], -.3, a[1], c[0], -2.5, c[1], b[0], -.3, b[1], b[0], -.3, b[1], c[0], -2.5, c[1], d[0], -2.5, d[1], c[0], -2.5, c[1], mx, -3.1, mz, d[0], -2.5, d[1]);
      bar(glow(c), glow(d), .11, r.head ? '#e0a53a' : '#2f6bff', hot); fence(a, b);
    });
    rock.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); add(rock, '#2b2d42', 0, 0, 0);
    // the deck: planks cut into short pieces, so that the light of a lamp has corners to fall on
    for (var z = r.y + .04, i = 0; z < r.y + r.d - .2; z += .44, i++) {
      var e = Math.min(z - r.y, r.y + r.d - z - .42), c = e < r.cut ? r.cut - Math.max(0, e) : 0, w = r.w - 2 * c - .1;
      add(new T.BoxGeometry(w, .035, .425, Math.ceil(w / .6), 1, 1), tone[i % 4], r.x + r.w / 2, .0175, z + .2);
    }
  }
  function bridge(q) {
    var len = q.along ? q.d : q.w, n = Math.max(1, Math.round(len / .4)), step = len / n, x1 = q.x + q.w, z1 = q.y + q.d;
    for (var i = 0; i < n; i++) if (q.along) box(q.x, -.06, q.y + step * i, q.w, .1, step - .04, BRIDGE[i % 2]); else box(q.x + step * i, -.06, q.y, step - .04, .1, q.d, BRIDGE[i % 2]);
    if (len > 4) return; // a long walk is crossed by other bridges: it stays open
    if (q.along) { rail([q.x, q.y + .2], [q.x, z1 - .2]); rail([x1, q.y + .2], [x1, z1 - .2]); } else { rail([q.x + .2, q.y], [x1 - .2, q.y]); rail([q.x + .2, z1], [x1 - .2, z1]); }
  }

  /* ---------- what stands on them ---------- */
  function desk(d) {
    var x = d.x, z = d.y, w = d.w, m = d.sx, cloth = d.head ? '#8a5f48' : '#2f58e0';
    box(x, 0, z, .08, .66, .8, '#9a95a3'); box(x + w - .08, 0, z, .08, .66, .8, '#9a95a3'); box(x, .66, z, w, .08, .84, d.head ? '#c99a70' : '#efe2d6');
    box(m - .08, .74, z + .2, .16, .2, .08, '#23273a'); box(m - .48, .9, z + .2, .96, .58, .06, '#23273a'); // the screen; what it shows is drawn as it changes
    cyl(m, 0, d.sy, .04, .42, '#22263a', 6); cyl(m, 0, d.sy, .24, .05, '#22263a', 8);
    box(m - .26, .42, d.sy - .24, .52, .08, .48, cloth); box(m - .26, .5, d.sy + .21, .52, .55, .07, cloth);
  }
  /** A lamp whose arm reaches to the right (1) or to the left (-1). */
  function lamp(x, z, side) {
    cyl(x, 0, z, .05, 2.5, '#22263a', 6); box(side > 0 ? x - .05 : x - .5, 2.45, z - .05, .55, .08, .1, '#22263a'); box(side > 0 ? x + .18 : x - .5, 2.37, z - .08, .32, .07, .16, LAMP, hot);
  }
  function plant(x, z, s) {
    cyl(x, 0, z, .2 * s, .36, '#a08c80', 8, .27 * s);
    ['#2f7a58', '#3c9068', '#286449', '#46a477'].forEach(function (c, i) { add(new T.IcosahedronGeometry((.34 - i * .04) * s, 0), c, x + (rnd(i + x) - .5) * .4 * s, .6 + i * .2 * s, z + (rnd(i + z) - .5) * .4 * s); });
  }
  /** The open roof over the desk of a middle room. */
  function roof(x0, x1, z0, z1, y) {
    [x0, x1].forEach(function (x) { [z0, z1].forEach(function (z) { box(x - .08, 0, z - .08, .16, y, .16, '#a87850'); }); box(x - .1, y, z0 - .3, .2, .18, z1 - z0 + .6, '#b5835a'); });
    for (var i = 0; i < 6; i++) box(x0 - .4, y + .18, z0 + (z1 - z0) * i / 5 - .05, x1 - x0 + .8, .13, .1, i % 2 ? '#b98a60' : '#9d7049');
  }
  function furnish(r) {
    var x = r.x, z = r.y, x1 = x + r.w, z1 = z + r.d, n = Math.max(1, Math.round(r.d / 6)), out = r.side ? x1 - .4 : x + .4, boss = r.head && plan.desks[r.ids[0]];
    for (var i = 0; i < n; i++) [.27, .73].forEach(function (k) { lamps.push([x + r.w * k, z + r.d * (i + .5) / n, 25]); });
    if (!r.head) { plant(out, z1 - .7, 1.1); plant(out, z + .45, .9); lamp(out, z + r.d / 2, r.side ? -1 : 1); lamp(x + r.w / 2, z1 - .3, 1); return; }
    [[x + .5, z1 - 1.5, 1.1], [x1 - .5, z1 - 1.5, 1.1], [x + 1.5, z + .5, .9], [x1 - 1.5, z + .5, .9]].forEach(function (p) { plant(p[0], p[1], p[2]); });
    lamp(x + 1.3, z1 - .5, 1); lamp(x1 - 1.3, z1 - .5, -1);
    if (boss) roof(boss.x - .4, boss.x + boss.w + .4, z + .4, boss.sy + .5, 3.1);
  }
  /** The round gate people come and go by: a dark hole in the floor with a rim of light. */
  function gate(t) {
    cyl(t.x, .02, t.y, t.r, .03, '#140b3a', 36); lamps.push([t.x, t.y, 9]);
    [[1, .07, GOLD], [.72, .035, '#8f7bff'], [.42, .03, '#5fd4ff']].forEach(function (o) {
      for (var i = 0; i < 28; i++) { var a = i / 14 * Math.PI, b = (i + 1) / 14 * Math.PI, r = t.r * o[0]; bar(V(t.x + Math.cos(a) * r, .07, t.y + Math.sin(a) * r), V(t.x + Math.cos(b) * r, .07, t.y + Math.sin(b) * r), o[1], o[2], hot); }
    });
  }

  /** The light that falls on every corner: the sky, the moon, the lamps near it, the shade under a desk. */
  function bake(g) {
    var p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, sky = new T.Color('#7f95e8'), low = new T.Color('#1a1a34'), moon = new T.Color('#aebfff'), warm = new T.Color('#ffb27a'), dir = V(-16, 26, -10).normalize();
    var desks = Object.keys(plan.desks).map(function (k) { return plan.desks[k]; });
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i), h = ny * .5 + .5, s = Math.max(0, nx * dir.x + ny * dir.y + nz * dir.z) * 1.35, near = 1, f = 0, k, l, d;
      if (y < .1 && y > 0) for (k = 0; k < desks.length; k++) { d = desks[k]; l = Math.hypot(Math.max(0, Math.abs(x - d.sx) - .8), Math.max(0, Math.abs(z - d.y - .7) - .45)); if (l < .7) near = Math.min(near, .5 + l * .7); }
      for (k = 0; k < lamps.length; k++) {
        l = lamps[k]; var dx = l[0] - x, dy = 3 - y, dz = l[1] - z, q = dx * dx + dy * dy + dz * dz;
        if (q > 100) continue;
        d = Math.sqrt(q); f += Math.max(0, (dx * nx + dy * ny + dz * nz) / d) * l[2] / Math.pow(Math.max(d, .8), 1.7) * Math.pow(1 - q * q / 1e4, 2);
      }
      f *= near; s *= near;
      c.setXYZ(i, c.getX(i) * light(low.r, sky.r, moon.r, warm.r, h, s, f), c.getY(i) * light(low.g, sky.g, moon.g, warm.g, h, s, f), c.getZ(i) * light(low.b, sky.b, moon.b, warm.b, h, s, f));
    }
  }
  function light(low, sky, moon, warm, h, s, f) { return ((low + (sky - low) * h) * 1.15 + moon * s + warm * f) / Math.PI; }

  plan.rooms.forEach(function (r) { island(r); furnish(r); });
  plan.bridges.forEach(bridge); plan.clusters.forEach(function (c) { gate(c.gate); });
  Object.keys(plan.desks).forEach(function (k) { desk(plan.desks[k]); });
  var seen = {}, group = new T.Group();
  plan.net.lines.forEach(function (l) { var k = l.join(); if (!seen[k]) bar(V(l[0], .055, l[1]), V(l[2], .055, l[3]), .075, WAY, hot); seen[k] = 1; }); // the ways, just as they are walked
  function mesh(list, mat) { var m = new T.Mesh(T.mergeGeometries(list), mat); list.forEach(function (q) { q.dispose(); }); group.add(m); return m; }
  bake(mesh(lit, new T.MeshBasicMaterial({ vertexColors: true })).geometry);
  mesh(hot, new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  return group;
}
