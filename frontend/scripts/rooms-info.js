// The bottom row inside the box of the Chat page (plan/45 §4a): what the one session on screen runs with. Model, effort and permission mode are set by a
// click, for this session only; context and quota are only read. The choices come from Claude Code's own tables, asked for when a list opens.
var zInfo = (function () {
  'use strict';
  var EVERY = 15000, QUOTA = 60000, MODES = ['manual', 'accept edits', 'plan', 'auto'];
  var sid = '', view = null, facts = {}, set = {}, lists = {}, open = '', busy = '', quota = null, readAt = 0, quotaAt = 0, last = {}, hushed = '';
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function modeName(m) { var k = 'ri.m_' + m.replace(/ /g, '_'), s = t(k); return s === k ? m : s; }
  /** What was set here holds until an answer newer than it says what the session really ran with. */
  function now(what) { var s = set[sid + what]; return s && !(Date.parse(facts.at) > s.at) ? s.name : facts[what] || ''; }

  function read() {
    var s = sid;
    if (!s || Date.now() - readAt < EVERY) return;
    readAt = Date.now();
    zGet(zLive.url(s, '/chat/facts?session=' + encodeURIComponent(s))).then(function (r) { if (s === sid && r && r.ok) { facts = r; draw(); } }).catch(function () {});
    if (Date.now() - quotaAt < QUOTA) return;
    quotaAt = Date.now();
    zGet('/accounts-preview').then(function (r) {
      var g = ((r && r.groups) || []).filter(function (x) { return x.agent === 'claude-code'; })[0], a = g && (g.accounts || []).filter(function (x) { return x.active; })[0];
      if (r && r.groups) accChip(r.groups); // the head of the page shows the same reading
      quota = a && a.windows && a.windows.length ? a.windows : null;
      draw();
    }).catch(function () {});
  }

  function free(mode) { return String(mode || '').indexOf('bypass') >= 0; }
  function choice(what, name) {
    var dead = busy || view.far || view.state !== 'idle' || (what === 'mode' && window.ZB); // a phone does not loosen what a session may do
    var list = what === 'mode' ? MODES.concat(MODES.indexOf(name) < 0 ? [name] : []).map(function (m) { return { name: m, now: m === name }; }) : lists[sid + what];
    var label = what === 'mode' ? modeName(name) : name, open_ = what === 'mode' && free(name), h = '<span class="ri-c"><button class="ri-b ' + what + (open_ ? ' free' : '') + '" data-ri="' + what + '"' + (dead ? ' disabled' : '') + ' aria-haspopup="listbox" aria-expanded="' + (open === what) + '" title="' + esc(t('ri.' + what)) + '"' + (what === 'mode' ? ' aria-label="' + esc(label) + '"' : '') + '>' +
      (what === 'mode' ? ZICON[open_ ? 'shieldOff' : 'shield'] : '') + '<span>' + esc(busy === what ? t('ri.wait') : label || t('ri.' + what)) + '</span></button>';
    if (open === what) h += '<span class="zpop ri-pop" role="listbox" aria-label="' + esc(t('ri.' + what)) + '">' + (list ? list.map(function (x) {
      return '<button class="ri-o" role="option" aria-selected="' + !!x.now + '" data-ri-to="' + esc(x.name) + '"><b>' + esc(what === 'mode' ? modeName(x.name) : x.name) + '</b>' + (x.note ? '<span class="muted">' + esc(x.note) + '</span>' : '') + '</button>';
    }).join('') : '<span class="muted">' + esc(t('ri.wait')) + '</span>') + '</span>';
    return h + '</span>';
  }
  function until(w) { return t('ri.reset') + ' ' + new Date(w.resetsAt).toLocaleString(); }
  /** How full the context is, as a ring that fills; the figures, and the quotas, are in its tip. */
  function ring() {
    var p = facts.percent, tip = t('ri.ctx') + ' ' + (p == null ? '' : p + '% · ') + t('ri.ctxTip').replace('{n}', zN(facts.tokens)).replace('{m}', facts.full ? zN(facts.full) : '?');
    if (quota) tip += '\n' + quota.map(function (w) { return t('ri.quota') + ' ' + w.name + ': ' + w.pct + '% · ' + until(w); }).join('\n');
    return '<span class="ri-ring' + (p >= 80 ? ' warn' : '') + '" role="img" aria-label="' + esc(tip) + '" title="' + esc(tip) + '"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="6" pathLength="100" stroke-dasharray="' + Math.max(2, Math.min(100, p || 0)) + ' 100"/></svg></span>';
  }
  function put(id, h) { if (h !== last[id]) el(id).innerHTML = last[id] = h; } // nothing moved: a list that is open stays under the pointer
  function draw() {
    var on = !!(sid && view && view.can), top = on && quota && quota.reduce(function (m, w) { return w.pct > m.pct ? w : m; }), key = top && top.name + top.resetsAt;
    put('rmInfo', on ? (facts.tokens ? ring() : '') + choice('model', now('model')) + choice('effort', now('effort')) : '');
    put('rmMode', on && view.mode ? choice('mode', view.mode) : '');
    put('rmQuota', top && top.pct >= 80 && hushed !== key ? ZICON.warn + '<span><b>' + esc(t('ri.used').replace('{p}', top.pct).replace('{n}', top.name)) + '</b><span class="u"> · ' + esc(until(top)) + '</span></span><button class="btn sm" data-ri-see>' + esc(t('ri.see')) + '</button>' +
      '<button class="icb" data-ri-hush="' + esc(key) + '" aria-label="' + esc(t('act.close')) + '" title="' + esc(t('act.close')) + '">' + ZICON.close + '</button>' : '');
    el('rmSend').classList.toggle('free', on && free(view.mode));
  }
  /** Sets one thing, or with no `to` asks for its choices. */
  function ask(what, to) {
    return zSay('/chat/set?session=' + encodeURIComponent(sid) + '&what=' + what + (to == null ? '' : '&to=' + encodeURIComponent(to)), '').catch(function () { return { ok: false }; }).then(function (r) {
      if (!r.ok) {
        var k = 'ri.no_' + r.why, w = t(k);
        open = '';
        zToast(w === k ? t('ri.no') : w, 'warn');
      }
      return r;
    });
  }
  function shut() { if (open) { open = ''; draw(); } }

  document.addEventListener('click', function (e) {
    var q = function (x) { return e.target.closest && e.target.closest(x); }, b = q('[data-ri]'), o = q('[data-ri-to]'), what, s = sid;
    if (o) {
      what = busy = open; open = ''; draw();
      ask(what, o.dataset.riTo).then(function (r) {
        busy = '';
        if (r.ok && what !== 'mode') { set[s + what] = { name: r.now, at: Date.now() }; delete lists[s + what]; if (what === 'model') delete lists[s + 'effort']; }
        draw();
      });
      return;
    }
    if (q('[data-ri-hush]')) { hushed = q('[data-ri-hush]').dataset.riHush; draw(); return; }
    if (q('[data-ri-see]')) { document.querySelector('.nav a[data-s="accounts"]').click(); return; }
    if (!b) { if (!q('.ri-pop')) shut(); return; }
    what = b.dataset.ri;
    open = open === what ? '' : what;
    draw();
    if (open && what !== 'mode' && !lists[s + what]) ask(what).then(function (r) { if (r.ok) lists[s + what] = r.list; draw(); });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open) { e.stopPropagation(); shut(); } }, true);
  return {
    /** The session on screen and what its screen shows; nothing for a room of several repos, an agent or a closed session. */
    show: function (session, v) {
      if (session !== sid) { sid = session; facts = {}; open = busy = ''; readAt = 0; }
      view = v || null;
      if (open && (!view || view.state !== 'idle')) open = '';
      read(); draw();
    },
  };
})();
