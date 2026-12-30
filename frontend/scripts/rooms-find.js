// A line typed before, found again (plan/45 §4a): the glass in the head of the rooms opens a field, and the lines the person typed that hold those words
// stand in place of the rooms, the newest first, with or without the marks of Vietnamese. One that is pressed opens its talk at that very line.
var zFind = (function () {
  'use strict';
  var WAIT = 250, LEAST = 2, X = null, on = false, hits = null, asked = '', timer = null; // ms after the last key · letters it takes to look
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function words() { return on ? el('rmQ').value.trim() : ''; }
  /** The line as it was found, its words marked: `marks` = where they stand in it, [from, to) each. Pure. */
  function marked(text, marks) {
    var out = '', at = 0;
    (marks || []).forEach(function (m) { out += esc(text.slice(at, m[0])) + '<mark>' + esc(text.slice(m[0], m[1])) + '</mark>'; at = m[1]; });
    return out + esc(text.slice(at));
  }
  /** What stands in place of the rooms while something is looked for; null when nothing is. The last answer stays until the next one is here. */
  function html() {
    if (words().length < LEAST) return null;
    if (!hits) return '<div class="muted">' + esc(t('chat.loading')) + '</div>';
    return hits.map(function (h, i) {
      return '<button class="rf-hit" data-said="' + i + '"><span><b>' + esc(zProjName(h.project)) + '</b><i>' + zThread.when(h.timestamp) + '</i></span><p>' + marked(h.snippet, h.marks) + '</p></button>';
    }).join('') || '<div class="muted">' + esc(t('rm.findNone')) + '</div>';
  }
  function look() {
    var q = words();
    if (q.length < LEAST) { hits = null; asked = ''; X.draw(); return; }
    if (q === asked) return;
    asked = q;
    zGet('/memory-search?typed=1&all=1&q=' + encodeURIComponent(q)).then(function (r) {
      if (q === asked) { hits = Array.isArray(r) ? r : []; X.draw(); }
    }).catch(function () { if (q === asked) { hits = []; asked = ''; X.draw(); } });
    X.draw();
  }
  function turn(yes) {
    if (yes === on) return false;
    on = yes; hits = null; asked = '';
    el('rmQ').hidden = !on; el('rmQ').value = ''; el('rmFind').setAttribute('aria-expanded', on);
    if (on) el('rmQ').focus();
    X.draw();
    return true;
  }
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'rmQ') { clearTimeout(timer); timer = setTimeout(look, WAIT); } });
  document.addEventListener('click', function (e) {
    var q = function (s) { return e.target.closest && e.target.closest(s); };
    if (q('#rmFind')) turn(!on); else if (q('[data-said]')) X.open(hits[Number(q('[data-said]').dataset.said)]);
  });
  return { marked: marked, html: html, /** What the page gives: { draw = the list of rooms again, open(hit) }. */ start: function (x) { X = x; },
    /** Closed again; false when it was not open. */ shut: function () { return turn(false); } };
})();
