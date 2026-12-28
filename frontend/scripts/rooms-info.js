// The bar above the box of the Chat page (plan/45 §4a): what the one session on screen runs with. Model, effort and permission mode are set by a
// click, for this session only; context and quota are only read. The choices come from Claude Code's own tables, asked for when a list opens.
var zInfo = (function () {
  'use strict';
  var EVERY = 15000, QUOTA = 60000, MODES = ['manual', 'accept edits', 'plan', 'auto'];
  var sid = '', view = null, facts = {}, set = {}, lists = {}, open = '', busy = '', quota = null, readAt = 0, quotaAt = 0, last = '';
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

  function choice(what, name) {
    var dead = busy || view.far || view.state !== 'idle' || (what === 'mode' && window.ZB); // a phone does not loosen what a session may do
    var list = what === 'mode' ? MODES.concat(MODES.indexOf(name) < 0 ? [name] : []).map(function (m) { return { name: m, now: m === name }; }) : lists[sid + what];
    var label = what === 'mode' ? modeName(name) : name, h = '<span class="ri-c"><button class="btn sm" data-ri="' + what + '"' + (dead ? ' disabled' : '') + ' aria-haspopup="listbox" aria-expanded="' + (open === what) + '" title="' + esc(t('ri.' + what)) + '">' +
      esc(busy === what ? t('ri.wait') : label || t('ri.' + what)) + '</button>';
    if (open === what) h += '<span class="zpop ri-pop" role="listbox" aria-label="' + esc(t('ri.' + what)) + '">' + (list ? list.map(function (x) {
      return '<button class="ri-o" role="option" aria-selected="' + !!x.now + '" data-ri-to="' + esc(x.name) + '"><b>' + esc(what === 'mode' ? modeName(x.name) : x.name) + '</b>' + (x.note ? '<span class="muted">' + esc(x.note) + '</span>' : '') + '</button>';
    }).join('') : '<span class="muted">' + esc(t('ri.wait')) + '</span>') + '</span>';
    return h + '</span>';
  }
  function fact(text, tip, hot) { return '<span class="ri-t' + (hot ? ' warn' : '') + '" title="' + esc(tip) + '">' + esc(text) + '</span>'; }
  function draw() {
    var h = '';
    if (sid && view && view.can) {
      h = choice('model', now('model')) + choice('effort', now('effort')) + (view.mode ? choice('mode', view.mode) : '');
      if (facts.tokens) h += fact(t('ri.ctx') + ' ' + (facts.percent == null ? zN(facts.tokens) : facts.percent + '%'), t('ri.ctxTip').replace('{n}', zN(facts.tokens)).replace('{m}', facts.full ? zN(facts.full) : '?'), facts.percent >= 80);
      if (quota) h += '<span class="ri-q">' + fact(t('ri.quota') + ' ' + quota.map(function (w) { return w.name + ' ' + w.pct + '%'; }).join(' · '),
        quota.map(function (w) { return w.name + ': ' + w.pct + '% · ' + t('ri.reset') + ' ' + new Date(w.resetsAt).toLocaleString(); }).join('\n'), quota.some(function (w) { return w.pct >= 90; })) + '</span>';
    }
    if (h !== last) el('rmInfo').innerHTML = last = h; // nothing moved: a list that is open stays under the pointer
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
