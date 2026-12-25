// The company view of the Chat page (plan/45 §3): who sits in which room, and the floor plan that follows from it. Pure: data
// in, data out, nothing here draws. One tile is 1 x 1; x runs down to the right, y down to the left. Two columns of rooms with a
// corridor between them: the steward's room with the meeting table first on the left, then every team on the side with more room.
// The agents a repo declares sit beside it (the ids with a "#"); the one who reads the changes of the laws is REVIEWER (plan/46 §7).
var zCompanyPlan = (function () {
  'use strict';
  var REVIEWER = '#reviewer', LEFT = 11, HALL = 2, RIGHT = 12, GAP = .5, ROW = 3, HEAD = 6, MID = LEFT + HALL / 2, LANE = .35;
  var TABLE = { x: 7.5, y: 1.6, w: 2.5, d: 1.6 }, AISLE = 4.8; // the meeting table, and the aisle of the steward's room
  // the places around the table: where, facing which way, and the way in when the table itself is in between. Far enough apart for the
  // names over the heads to be read
  var BACK = [[10.75, AISLE], [10.75, 1.15]], SPOTS = [
    { at: [8.2, 3.9], dir: '-y' }, { at: [9.8, 3.9], dir: '-y' }, { at: [6.6, 3.9], dir: '-y' }, { at: [6.95, 2.4], dir: '+x' },
    { at: [10.3, 2.4], dir: '-x' }, { at: [9.2, 1.15], dir: '+y', via: BACK }, { at: [7.6, 1.15], dir: '+y', via: BACK },
  ];
  function low(s) { return String(s || '').toLowerCase(); }
  /** A node of the management tree and every repo under it. */
  function under(n) { return (n.children || []).reduce(function (all, c) { return all.concat(under(c)); }, [n]); }

  /** What a team is called: departments by the word for them, any other team by the folder most of its repos live in. */
  function teamName(n, words) {
    var kids = n.children, count = {}, best = '';
    if (kids.filter(function (c) { return c.role === 'dept'; }).length * 2 > kids.length) return words.dept;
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
   *  one for the others. Every repo sits in exactly one. */
  function teams(tree, ids, steward, words) {
    var own = {}, named = [], here = function (id) { return ids.indexOf(id) >= 0; };
    (tree ? [tree].concat(under(tree)) : []).forEach(function (n) { named = named.concat(own[low(n.name)] = (n.agents || []).map(function (a) { return agent(n, a); }).filter(here)); });
    var top = (own[steward] || []).concat(ids.filter(function (id) { return id[0] === '#' && named.indexOf(id) < 0; })), out = [{ name: words.steward, ids: [steward].concat(top.slice(0, 2)) }]; // two desks beside the steward's; more sit with the others
    var left = ids.filter(function (id) { return id !== steward && id[0] !== '#'; }).concat(top.slice(2));
    ((tree && tree.children) || []).forEach(function (n) {
      if (!(n.children || []).length) return;
      var mine = under(n).map(function (x) { return low(x.name); }).filter(function (id) { return left.indexOf(id) >= 0; });
      if (mine.length < 2) return;
      left = left.filter(function (id) { return mine.indexOf(id) < 0; });
      out.push({ name: teamName(n, words), ids: mine });
    });
    if (left.length) out.push({ name: out.length > 1 ? words.other : '', ids: left });
    out.slice(1).forEach(function (r) { r.ids = r.ids.reduce(function (l, id) { return l.concat(id, own[id] || []); }, []); });
    return out;
  }

  /** The low glass walls: along the corridor (open at every aisle) and between two rooms of one column. */
  function walls(rooms) {
    var out = [];
    rooms.forEach(function (r) {
      var x = r.side ? r.x : r.x + r.w - .05, end = r.y + r.d;
      for (var y = r.y; y < end - .2; y += r.head ? r.d : ROW) out.push({ x: x, y: y, w: .12, d: Math.min(r.head ? AISLE - .7 : 1.9, end - y) });
      if (!r.last) out.push({ x: r.x, y: end + .12, w: r.w, d: .16 });
    });
    return out;
  }
  /** Windows in the two back walls, spread evenly over each room that touches one: [from, to] along the wall. */
  function windows(rooms) {
    function spread(from, len, wide) {
      var n = Math.max(1, Math.floor(len / 4)), out = [];
      for (var i = 0; i < n; i++) { var m = from + (i + .5) * len / n; out.push([m - wide / 2, m + wide / 2]); }
      return out;
    }
    return {
      x: rooms.filter(function (r) { return !r.y; }).reduce(function (a, r) { return a.concat(spread(r.x, r.w, 1.9)); }, []),
      y: rooms.filter(function (r) { return !r.x; }).reduce(function (a, r) { return a.concat(spread(r.y, r.d, 1.6)); }, []),
    };
  }
  /** A plant in the front corner of every room, at its outer wall, and one in the corners of the back wall: nobody walks there. */
  function plants(rooms) {
    return rooms.reduce(function (a, r) {
      var x = r.side ? r.x + r.w - .32 : .32;
      return a.concat([[x, r.y + r.d - .36, 1.1]], r.y ? [] : [[x, .34, 1]]);
    }, []);
  }

  /** The whole floor from the rooms: sizes, desks, seats, aisles. The shorter column's last room is stretched, so no hole is left. */
  function plan(teamList) {
    var deep = [0, 0], desks = {}, rooms = [];
    teamList.forEach(function (t, i) {
      function need(side) { return i ? Math.max(2, Math.ceil(t.ids.length / (side ? 4 : 3))) * ROW : HEAD; }
      var side = i && deep[1] + need(1) <= deep[0] + need(0) ? 1 : 0;
      rooms.push({ name: t.name, ids: t.ids, head: !i, side: side, x: side ? LEFT + HALL : 0, y: deep[side], w: side ? RIGHT : LEFT, d: need(side), cols: side ? 4 : 3 });
      deep[side] += need(side) + GAP;
    });
    var w = LEFT + HALL + (deep[1] ? RIGHT : 0), d = Math.max(deep[0], deep[1]) - GAP;
    [0, 1].forEach(function (side) {
      var r = rooms.filter(function (x) { return x.side === side; }).pop();
      if (r) { r.last = true; r.d = d - r.y; }
    });
    rooms.forEach(function (r) {
      r.ids.forEach(function (id, k) {
        var cell = r.w / r.cols, row = r.y + Math.floor(k / r.cols) * ROW, wide = !r.head ? 2 : k ? 1.75 : 2.4;
        var x = r.head ? (k ? 1.35 + k * 2 : .7) : r.x + (k % r.cols) * cell + (cell - wide) / 2, y = r.head ? 1 : row + .32;
        desks[id] = { head: r.head && !k, side: r.side, x: x, y: y, w: wide, sx: x + wide / 2, sy: y + 1.42, aisle: r.head ? AISLE : row + 2.5 };
      });
      r.free = r.d - (r.head ? HEAD : Math.ceil(r.ids.length / r.cols) * ROW); // floor with no desk, at the front of the room
    });
    return { w: w, d: d, hall: [LEFT, LEFT + HALL], door: d + .2, rooms: rooms, desks: desks, table: TABLE, walls: walls(rooms), windows: windows(rooms), plants: plants(rooms) };
  }

  /** Where a visitor stands at a desk: at its left (1) or its right (0). */
  function beside(desk, left) { return left ? [desk.sx - 1, desk.sy + .42] : [desk.sx + 1.3, desk.sy - .15]; }
  /** Along the corridor from one aisle to another, each way on its own lane, so two people pass each other. */
  function hall(a, b) { var x = MID + (b > a ? LANE : -LANE); return [[x, a], [x, b]]; }
  function near(desk, to) { return desk.aisle === to.aisle && desk.side === to.side; }
  /** From the seat at `desk` to the place `at` on the aisle of `to`, by the aisles and the corridor only. */
  function way(desk, to, at, via) {
    return [[desk.sx, desk.aisle]].concat(near(desk, to) ? [] : hall(desk.aisle, to.aisle), via || [[at[0], to.aisle]], [at]);
  }
  /** The same way home, into the seat. */
  function back(desk, to, at, via) {
    return (via ? via.slice().reverse() : [[at[0], to.aisle]]).concat(near(desk, to) ? [] : hall(to.aisle, desk.aisle), [[desk.sx, desk.aisle], [desk.sx, desk.sy]]);
  }
  /** Someone whose repo is closed comes in by the door at the end of the corridor, and leaves by it. */
  function enter(p, to, at) { return hall(p.door, to.aisle).concat([[at[0], to.aisle], at]); }
  function leave(p, to, at) { return [[at[0], to.aisle]].concat(hall(to.aisle, p.door)); }

  return { REVIEWER: REVIEWER, agent: agent, teams: teams, plan: plan, beside: beside, way: way, back: back, enter: enter, leave: leave, SPOTS: SPOTS, MEET: { aisle: AISLE, side: 0 } };
})();
