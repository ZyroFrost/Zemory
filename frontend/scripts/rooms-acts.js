// The menu behind the / button of the Chat page (plan/45 §4a), as the extension of VS Code has it: every action of the box in groups, with a field
// that filters them; the commands and skills of the repo join once something is typed. A table a command opens is shown on the page with the keys to press.
var zActs = (function () {
  'use strict';
  var open = false, at = -1, list = [];
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function press(what) { return function () { document.querySelector(what).click(); }; }
  function run(cmd) { return function () { var v = zBox.here(); if (v && v.far) zToast(t('ri.no_far'), 'warn'); else zSend.say('/' + cmd); }; }
  /** One of Claude Code's own commands. */
  function own(cmd) { return { name: zBox.own(cmd), cmd: cmd, act: run(cmd) }; }
  function groups() {
    return [
      ['ra.g_ctx', [{ name: t('rx.attach'), act: press('#rmFile') }, { name: t('rx.mention'), act: zBox.mention }, own('rewind'), own('export'), own('context'), own('compact'), { name: t('rs.new'), act: press('.rp.at [data-do="fresh"]') }, { name: t('rx.c_resume'), cmd: 'resume', act: press('.rp.at [data-do="past"]') }]],
      ['ri.model', [{ name: t('ra.switch'), act: function () { zInfo.openModel(); } }, { name: t('ri.effort'), slider: true }, own('fast'), { name: t('ra.account'), cmd: 'usage', act: function () { document.querySelector('.nav a[data-s="accounts"]').click(); } }]],
      ['ra.g_custom', ['mcp', 'hooks', 'permissions', 'agents', 'skills', 'memory', 'plugin', 'status', 'config'].map(own)],
    ];
  }
  /** The groups that hold the word, each with the rows that do. Pure. */
  function fit(gs, text) {
    var q = text.toLowerCase().replace(/^\//, '');
    if (!q) return gs;
    return gs.map(function (g) { return [g[0], g[1].filter(function (x) { return (x.name + ' ' + (x.cmd || '')).toLowerCase().indexOf(q) >= 0; })]; }).filter(function (g) { return g[1].length; });
  }
  function draw() {
    if (!open) return;
    var q = el('raFind').value, gs = groups(), have = {};
    gs.forEach(function (g) { g[1].forEach(function (x) { if (x.cmd) have[x.cmd] = 1; }); });
    if (q) gs.push(['ra.g_slash', zBox.commands(draw).filter(function (c) { return !have[c.name]; }).map(function (c) { return { name: '/' + c.name, cmd: c.name, note: c.note || zBox.own(c.name), act: function () { zBox.lead('/' + c.name + ' '); } }; })]);
    gs = fit(gs, q); list = [];
    el('raList').innerHTML = gs.map(function (g) {
      return '<div class="ra-g" role="group" aria-label="' + esc(t(g[0])) + '"><div class="zpop-s">' + esc(t(g[0])) + '</div>' + g[1].map(function (x) {
        if (x.slider) return zInfo.effort();
        list.push(x);
        return '<button class="ri-o" role="option" tabindex="-1" data-ra="' + (list.length - 1) + '"><b>' + esc(x.name) + '</b>' + (x.note ? '<span class="muted">' + esc(x.note) + '</span>' : '') + '</button>';
      }).join('') + '</div>';
    }).join('') || '<div class="muted ri-tip">' + esc(t('ra.none')) + '</div>';
    at = q && list.length ? 0 : -1; mark();
  }
  function mark() {
    [].forEach.call(el('raList').querySelectorAll('[data-ra]'), function (b) { var on = Number(b.dataset.ra) === at; b.setAttribute('aria-selected', on); if (on) b.scrollIntoView({ block: 'nearest' }); });
  }
  function shut(back) { if (!open) return; open = false; el('rmActs').hidden = true; el('rmSlash').setAttribute('aria-expanded', 'false'); if (back) el('rmIn').focus(); }
  function show() {
    if (!zBox.here()) { zToast(t('rx.noLive'), 'warn'); return; }
    open = true; zBox.commands(draw);
    el('rmActs').hidden = false; el('rmSlash').setAttribute('aria-expanded', 'true');
    el('raFind').value = ''; draw(); el('raList').scrollTop = 0; el('raFind').focus();
  }
  function take(i) { var x = list[i]; if (!x) return; shut(true); x.act(); }

  document.addEventListener('mousedown', function (e) { if (open && !(e.target.closest && e.target.closest('#rmActs,#rmSlash'))) shut(); });
  document.addEventListener('click', function (e) {
    var q = function (s) { return e.target.closest && e.target.closest(s); };
    if (q('#rmSlash')) { if (open) shut(true); else show(); } else if (q('[data-ra]')) take(Number(q('[data-ra]').dataset.ra));
  });
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'raFind') draw(); });
  document.addEventListener('keydown', function (e) {
    if (!open || e.isComposing) return;
    if (e.key === 'Escape') shut(true);
    else if (e.target.id !== 'raFind' || !list.length) return;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { at = e.key === 'ArrowDown' ? (at + 1) % list.length : (at < 1 ? list.length : at) - 1; mark(); }
    else if (e.key === 'Enter' && at >= 0) take(at);
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  return { fit: fit };
})();
