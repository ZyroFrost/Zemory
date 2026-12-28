// The words over the company view - names, marks, what is said - written at 12 px whatever the zoom, so they are read on every
// screen. They find their own place: a name that would stand on another moves up, a bubble that would cover another goes over it.
var zCompanyWords = (function () {
  'use strict';
  var A = zCompanyArt, HIGH = 19, LINE = 16, WIDE = 210, cuts = {}, said = [];

  /** The text at most `max` px wide, ended by "…" when it is longer. The font is the one set on `g`. */
  function cut(g, text, max) {
    var k = max + g.font + text, s = text;
    if (cuts[k]) return cuts[k];
    while (s.length > 3 && g.measureText(s === text ? s : s + '…').width > max) s = s.slice(0, -1);
    return (cuts[k] = s === text ? s : s + '…');
  }
  /** The text in at most three lines. */
  function wrap(g, text) {
    var k = '¶' + text, out = [''];
    if (cuts[k]) return cuts[k];
    text.split(/\s+/).some(function (word) {
      var i = out.length - 1, line = out[i] + (out[i] ? ' ' : '') + word;
      if (!out[i] || g.measureText(line).width <= WIDE) { out[i] = cut(g, line, WIDE); return false; }
      if (out.length === 3) { out[i] = cut(g, out[i] + ' ' + word, WIDE); return true; }
      out.push(cut(g, word, WIDE)); return false;
    });
    return (cuts[k] = out);
  }
  /** The first of `list` that `b` would touch. */
  function hit(b, list, gap) { return list.filter(function (o) { return b.x < o.x + o.w + gap && o.x < b.x + b.w + gap && b.y < o.y + o.h + gap && o.y < b.y + b.h + gap; })[0]; }

  /** The names, drawn in the order given: [{ text, x, y, bold, ink, edge, moves }], x · y = the middle; edge = the colour of the plate's
   *  edge and dot, none = plain letters; moves = the person walks and keeps the name right above. Placed from the front to the back;
   *  each one then holds its box (x, y, w, h). */
  function names(g, c, list) {
    var placed = [];
    g.textAlign = 'left'; g.lineJoin = 'round';
    list.slice().sort(function (a, b) { return b.y - a.y; }).forEach(function (n) {
      g.font = (n.bold ? '600 ' : '') + c.font;
      n.w = Math.ceil(g.measureText(n.text).width) + (n.edge ? 24 : 0); n.h = HIGH; n.x -= Math.round(n.w / 2); n.y -= 10;
      if (n.keep) n.x = Math.max(4, Math.min(n.x, n.keep - n.w - 4)); // whole on the screen, wherever its place is
      if (n.moves) return;
      for (var i = 0, o; i < 6 && (o = hit(n, placed, 1)); i++) n.y = o.y - HIGH - 2;
      placed.push(n);
    });
    list.forEach(function (n) {
      g.font = (n.bold ? '600 ' : '') + c.font;
      if (n.edge) { g.globalAlpha = .92; A.pill(g, n.x, n.y, n.w, HIGH, 9.5, c.card, n.edge); g.globalAlpha = 1; A.oval(g, n.x + 10, n.y + 9.5, 3.5, 3.5, n.edge); }
      else { g.strokeStyle = c.night; g.lineWidth = 3; g.strokeText(n.text, n.x, n.y + 14); }
      g.fillStyle = n.ink; g.fillText(n.text, n.x + (n.edge ? 18 : 0), n.y + 14);
    });
  }

  /** One sign over a person: a question, a warning, a letter taken. `at` = the middle of its foot. */
  function mark(g, c, at, sign, paper) {
    A.pill(g, at[0] - 10, at[1] - 24, 20, HIGH, 6, paper); A.poly(g, [[at[0] - 4, at[1] - 5.6], [at[0] + 4, at[1] - 5.6], [at[0], at[1] - 1]], paper);
    g.font = '700 ' + c.font; g.textAlign = 'center'; g.fillStyle = c.ground; g.fillText(sign, at[0], at[1] - 10);
  }

  /** Something is said at the point p; drawn by bubbles(), when everything said is known. */
  function say(p, text, paper, ink) { said.push({ p: p, text: text, paper: paper, ink: ink }); }
  function bubbles(g, c, right) {
    var placed = [];
    g.font = c.font; g.textAlign = 'left';
    said.splice(0).forEach(function (b) {
      b.lines = wrap(g, b.text); b.h = b.lines.length * LINE + 10;
      b.w = Math.ceil(Math.max.apply(null, b.lines.map(function (l) { return g.measureText(l).width; }))) + 20;
      function side(x) { return Math.round(Math.max(6, Math.min(x, right - b.w - 6))); }
      b.x = side(b.p[0] - b.w / 2); b.y = Math.round(Math.max(6, b.p[1] - b.h - 7));
      for (var i = 0, o; i < 8 && (o = hit(b, placed, 4)); i++) { b.y = o.y - b.h - 5; if (b.y < 6) { b.y = 6; b.x = side(o.x + o.w + 6); } }
      placed.push(b);
    });
    placed.forEach(function (b) { var m = Math.max(b.x + 12, Math.min(b.p[0], b.x + b.w - 12)), end = b.y + b.h - 1; A.poly(g, [[m - 5, end], [m + 5, end], [b.p[0], Math.max(end + 6, b.p[1] - 1)]], b.paper); });
    placed.forEach(function (b) { A.pill(g, b.x, b.y, b.w, b.h, 9, b.paper, 'rgba(0,0,0,.25)'); g.fillStyle = b.ink; b.lines.forEach(function (l, i) { g.fillText(l, b.x + 10, b.y + 17 + i * LINE); }); });
  }
  return { cut: cut, names: names, mark: mark, say: say, bubbles: bubbles };
})();
