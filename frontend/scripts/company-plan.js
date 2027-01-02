// The company view of the Chat page (plan/45 §3a): who sits in which room, and the ground that follows from it. Pure, it draws nothing.
// One unit is a metre of the picture; x runs to the right, y to the front. The room of the steward lies in the middle with the round
// gate people come and go by; every team has an island of its own beside it, joined to the middle by a bridge; every other machine is a cluster like it further back. Who sits where is kept by the machines (company-map.js).
// The agents a repo declares sit beside it (the ids with a "#"); the one who reads the changes of the laws is REVIEWER (plan/46 §7).
var zCompanyPlan = (function () {
  'use strict';
  var REVIEWER = '#reviewer';
  function low(s) { return String(s || '').toLowerCase(); }
  /** A node of the management tree and every repo under it. */
  function under(n) { return (n.children || []).reduce(function (all, c) { return all.concat(under(c)); }, [n]); }

  /** What a team is called: departments by a word of the page ('*dept'), any other team by the folder most of its repos live in. */
  function teamName(n) {
    var kids = n.children, count = {}, best = '';
    if (kids.filter(function (c) { return c.role === 'dept'; }).length * 2 > kids.length) return '*dept';
    kids.forEach(function (c) {
      var f = String(c.root || '').split(/[\\/]+/).filter(Boolean).slice(-2, -1)[0];
      if (!f) return;
      count[f] = (count[f] || 0) + 1;
      if (count[f] > (count[best] || 0)) best = f;
    });
    return (best || n.name).replace(/^_+/, '');
  }

  /** The id of an agent among the people of the page. */
  function agent(n, a) { return a.template === 'law-reviewer' ? REVIEWER : '#' + low(n.name) + '/' + low(a.name); }

  /** The rooms and who sits in each: the steward's, one per manager with at least two of its repos on the page (the manager first),
   *  one for the others: [{ key, name, ids }]. Every repo sits in exactly one. */
  function teams(tree, ids, steward) {
    var own = {}, named = [], here = function (id) { return ids.indexOf(id) >= 0; };
    (tree ? [tree].concat(under(tree)) : []).forEach(function (n) { named = named.concat(own[low(n.name)] = (n.agents || []).map(function (a) { return agent(n, a); }).filter(here)); });
    var top = (own[steward] || []).concat(ids.filter(function (id) { return id[0] === '#' && named.indexOf(id) < 0; })), out = [{ key: '*steward', name: '*steward', ids: [steward].concat(top.slice(0, 2)) }]; // two desks beside the steward's; more sit with the others
    var left = ids.filter(function (id) { return id !== steward && id[0] !== '#'; }).concat(top.slice(2));
    ((tree && tree.children) || []).forEach(function (n) {
      if (!(n.children || []).length) return;
      var mine = under(n).map(function (x) { return low(x.name); }).filter(function (id) { return left.indexOf(id) >= 0; });
      if (mine.length < 2) return;
      left = left.filter(function (id) { return mine.indexOf(id) < 0; });
      out.push({ key: low(n.name), name: teamName(n), ids: mine });
    });
    if (left.length) out.push({ key: '*other', name: '*other', ids: left });
    out.slice(1).forEach(function (r) { r.ids = r.ids.reduce(function (l, id) { return l.concat(id, own[id] || []); }, []); });
    return out;
  }

  /* ---------- the ground: islands joined by bridges ---------- */
  var HUB = { w: 12, d: 10 }, BRIDGE = 2.8, WIDE = 1.2, SEAT = 2.7, ROW = 3, SIDE = 1.5, GAP = 1.6, RING = 2.4;
  var GATE = { x: 0, y: 1.4, r: 1.15 }; // the round gate in the floor of a middle room
  function r2(v) { return Math.round(v * 100) / 100; }

  /** The lines people walk on: segments along x or y, cut wherever two of them meet or somebody turns. path(a, b) = the shortest way. */
  function net(lines, stops) {
    var pts = [], at = {}, near = [];
    function on(p, l) { return l[0] === l[2] ? p[0] === l[0] && p[1] >= Math.min(l[1], l[3]) && p[1] <= Math.max(l[1], l[3]) : p[1] === l[1] && p[0] >= Math.min(l[0], l[2]) && p[0] <= Math.max(l[0], l[2]); }
    function add(x, y) { var k = r2(x) + ',' + r2(y); if (at[k] === undefined) { at[k] = pts.push([r2(x), r2(y)]) - 1; near.push([]); } return at[k]; }
    lines = lines.map(function (l) { return l.map(r2); });
    lines.forEach(function (l) { add(l[0], l[1]); add(l[2], l[3]); lines.forEach(function (m) { if ((l[0] === l[2]) === (m[0] === m[2])) return; var p = l[0] === l[2] ? [l[0], m[1]] : [m[0], l[1]]; if (on(p, l) && on(p, m)) add(p[0], p[1]); }); });
    stops.forEach(function (p) { add(p[0], p[1]); });
    lines.forEach(function (l) {
      var here = pts.map(function (p, i) { return i; }).filter(function (i) { return on(pts[i], l); }).sort(function (a, b) { return pts[a][0] + pts[a][1] - pts[b][0] - pts[b][1]; });
      here.forEach(function (i, k) { if (k) { near[i].push(here[k - 1]); near[here[k - 1]].push(i); } });
    });
    return { lines: lines, path: function (a, b) {
      var s = add(a[0], a[1]), e = add(b[0], b[1]), far = {}, from = {}, open = [s], out = [];
      far[s] = 0;
      while (open.length) {
        open.sort(function (i, k) { return far[k] - far[i]; });
        var i = open.pop();
        if (i === e) break;
        near[i].forEach(function (k) { var d = far[i] + Math.abs(pts[i][0] - pts[k][0]) + Math.abs(pts[i][1] - pts[k][1]); if (far[k] === undefined || d < far[k] - 1e-6) { far[k] = d; from[k] = i; open.push(k); } });
      }
      for (var n = e; n !== undefined; n = from[n]) out.unshift(pts[n]);
      return out.filter(function (p, k) { var q = out[k - 1], r = out[k + 1]; return !q || !r || !(q[0] === p[0] && p[0] === r[0] || q[1] === p[1] && p[1] === r[1]); }); // only the turns
    } };
  }
  /** One machine: the first room in the middle, the others in two columns beside it, each with a bridge of its own to the middle - straight
   *  into it where the room lies beside it, else over the walk that goes on from it. An id of '' is an empty seat; `home` = which cluster it is. */
  function cluster(list, x0, y0, home, out) {
    var size = HUB, hw = size.w / 2, hd = size.d / 2, top = -hd, cols = [[], []], deep = [-GAP, -GAP], ring = RING, desk = -4.2, aisle = desk + 2.6, low = 4.2;
    function line(a, b, c, d) { out.lines.push([a + x0, b + y0, c + x0, d + y0]); }
    function seat(id, x, y, w, room, way, head) { if (id) out.desks[id] = { home: home, head: !!head, x: r2(x + x0), y: r2(y + y0), w: w, sx: r2(x + w / 2 + x0), sy: r2(y + 1.34 + y0), aisle: r2(way + y0), room: room }; }
    function bridge(a, b, c, d) { out.bridges.push({ x: Math.min(a, c) + x0, y: Math.min(b, d) + y0, w: Math.abs(c - a), d: Math.abs(d - b), along: Math.abs(d - b) > Math.abs(c - a) }); }
    var hub = { name: list[0].name, ids: list[0].ids, head: true, x: x0 - hw, y: y0 - hd, w: size.w, d: size.d, cut: 1.2 }, reach = hd - 1.2 - WIDE / 2;
    out.rooms.push(hub);
    list[0].ids.forEach(function (id, k) { seat(id, k ? (k % 2 ? -5.3 : 3.5) : -1.2, desk, k ? 1.8 : 2.4, hub, aisle, !k); });
    line(-5.5, aisle, 5.8, aisle); line(-ring, low, ring, low); line(-ring, aisle, -ring, low); line(ring, aisle, ring, low);
    list.slice(1).forEach(function (t) {
      var n = t.ids.length, c = t.cols || (n < 3 ? 2 : n < 7 ? 3 : 4), side = t.side === undefined ? (deep[1] < deep[0] ? 1 : 0) : t.side, r = { name: t.name, ids: t.ids, side: side, cols: c, w: SIDE + c * SEAT + .5, d: Math.max(2, Math.ceil(n / c)) * ROW + 1.4, cut: .5 };
      cols[side].push(r); deep[side] += r.d + GAP;
    });
    var ends = [0, 0]; // how far the walk goes on beyond the middle, up and down
    cols.forEach(function (col, side) {
      // two rooms meet beside the middle, so that both have a bridge straight into it; an odd one out lies level with it
      var mid = (aisle + reach) / 2, half = col.length >> 1, y = col.slice(0, half).reduce(function (n, r) { return n - r.d - GAP; }, mid + (col.length % 2 && col[half] ? -col[half].d / 2 : GAP / 2)), s = side ? 1 : -1, edge = s * (hw + BRIDGE);
      col.forEach(function (r) {
        r.x = side ? edge : edge - r.w; r.y = y; y += r.d + GAP;
        var lane = side ? r.x + .9 : r.x + r.w - .9, from = Math.max(r.y + 1.1, aisle), to = Math.min(r.y + r.d - 1.1, reach), up = r.y + r.d / 2 < 0, gate = from <= to ? Math.max(from, Math.min(to, r.y + r.d / 2)) : up ? Math.min(r.y + r.d - 1.1, -hd - 1) : Math.max(r.y + 1.1, hd + 1);
        if (from <= to) { line(lane, gate, s * ring, gate); bridge(s * hw, gate - WIDE / 2, edge, gate + WIDE / 2); }
        else {
          var spine = up ? ring : 0;
          line(lane, gate, spine, gate); bridge(edge, gate - WIDE / 2, spine, gate + WIDE / 2); ends[up ? 0 : 1] = up ? Math.min(ends[0], gate) : Math.max(ends[1], gate);
        }
        for (var k = 0, first = side ? r.x + SIDE : r.x + .5; k < r.ids.length; k++) seat(r.ids[k], first + (k % r.cols) * SEAT + .45, r.y + .6 + Math.floor(k / r.cols) * ROW, 1.8, r, r.y + 3 + Math.floor(k / r.cols) * ROW);
        var last = r.y + 3 + (Math.ceil(r.ids.length / r.cols) - 1) * ROW, wide = first + r.cols * SEAT;
        for (var a = r.y + 3; a <= last + .01; a += ROW) line(lane, a, side ? wide : first + .3, a);
        line(lane, Math.min(r.y + 3, gate), lane, Math.max(last, gate));
        r.x += x0; r.y += y0; out.rooms.push(r);
      });
    });
    if (ends[0]) { line(ring, aisle, ring, ends[0]); bridge(ring - WIDE / 2, ends[0] - WIDE / 2, ring + WIDE / 2, top); }
    if (ends[1]) { line(0, low, 0, ends[1]); bridge(-WIDE / 2, hd, WIDE / 2, ends[1] + WIDE / 2); }
    line(0, GATE.y, 0, low);
    return { name: '', x: x0, y: y0 + (aisle + low) / 2, top: y0 - hd, gate: { x: x0, y: r2(y0 + GATE.y), r: GATE.r } };
  }

  /** The whole ground from the machines, { name, rooms } each, the first in the middle: islands, bridges, desks, the ways. */
  function plan(machines) {
    var out = { rooms: [], bridges: [], desks: {}, lines: [] }, stops = [];
    out.clusters = [cluster(machines[0].rooms, 0, 0, 0, out)]; out.clusters[0].name = machines[0].name;
    function top() { return Math.min.apply(null, out.rooms.map(function (r) { return r.y; })); }
    machines.slice(1).forEach(function (o, i) {
      var side = { rooms: [], bridges: [], desks: {}, lines: [] }, x = i % 2 ? -8 : 8, y = top() - 8;
      cluster(o.rooms, 0, 0, i + 1, side);
      var low = Math.max.apply(null, side.rooms.map(function (r) { return r.y + r.d; })), c = cluster(o.rooms, x, r2(y - low), i + 1, out);
      c.name = o.name; out.clusters.push(c);
    });
    Object.keys(out.desks).forEach(function (id) { var d = out.desks[id]; stops.push([d.sx, d.aisle], [beside(d, 1)[0], d.aisle], [beside(d, 0)[0], d.aisle]); });
    out.clusters.forEach(function (c) { stops.push([c.gate.x, c.gate.y]); });
    out.net = net(out.lines, stops);
    out.x0 = Math.min.apply(null, out.rooms.map(function (r) { return r.x; })); out.x1 = Math.max.apply(null, out.rooms.map(function (r) { return r.x + r.w; }));
    out.y0 = top(); out.y1 = Math.max.apply(null, out.rooms.map(function (r) { return r.y + r.d; }));
    return out;
  }

  /** Where a visitor stands at a desk: at its left (1) or its right (0). */
  function beside(desk, left) { return left ? [r2(desk.sx - 1), r2(desk.sy + .42)] : [r2(desk.sx + 1.3), r2(desk.sy - .15)]; }
  /** Where the place `at` at the desk `to` leaves the ways: its aisle. */
  function gate(to, at) { return [at[0], to.aisle]; }
  /** From the seat at `desk` to the place `at` of `to`, over the bridges only. */
  function way(p, desk, to, at) { return p.net.path([desk.sx, desk.aisle], gate(to, at)).concat([at]); }
  /** The same way home, into the seat. */
  function back(p, desk, to, at) { return p.net.path(gate(to, at), [desk.sx, desk.aisle]).concat([[desk.sx, desk.sy]]); }
  /** The round gate of the machine the desk `d` belongs to, as a place of the ground. */
  function door(p, d) { var g = p.clusters[d.home].gate; return [g.x, g.y]; }
  /** Whoever comes in or leaves does it by the round gate: to the place `at` of the desk `to`, its own seat too. */
  function enter(p, to, at) { return p.net.path(door(p, to), gate(to, at)).concat([at]); }
  function leave(p, to, at) { return p.net.path(gate(to, at), door(p, to)); }
  /** The lit way from the middle to a seat. */
  function lit(p, desk) { var g = p.clusters[desk.home].gate; return p.net.path([r2(g.x + (desk.sx < g.x ? -RING : RING)), r2(g.y - .75)], [desk.sx, desk.aisle]); }

  return { REVIEWER: REVIEWER, agent: agent, teams: teams, plan: plan, beside: beside, way: way, back: back, door: door, enter: enter, leave: leave, lit: lit };
})();
