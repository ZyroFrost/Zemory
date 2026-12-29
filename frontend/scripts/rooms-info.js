// The bottom row inside the box of the Chat page (plan/45 §4a): what the one session on screen runs with. Model, effort and permission mode are set by a
// click, for this session only, at any time: while it works the machine keeps the pick and sets it when the turn ends. The ring opens what fills the context. The choices come with the facts, so a list opens at once whatever the session does.
var zInfo = (function () {
  'use strict';
  var EVERY = 15000, QUOTA = 60000, NEAR = 95, // the ring shows the figures at any time: only a quota about to run out is said
    MODES = ['manual', 'accept edits', 'plan', 'auto'],
    BASE = { model: ['Opus 5.6', 'Fable 5.2', 'Sonnet 5.6', 'Haiku 5.5'], effort: ['low', 'medium', 'high', 'xhigh', 'max'] }; // until the machine has told its own: a list never opens empty
  var sid = '', view = null, facts = {}, set = {}, open = '', busy = '', quota = null, readAt = 0, quotaAt = 0, last = {}, hushed = kept(), rested = true;
  function kept() { try { return localStorage.getItem('ri.hushed') || ''; } catch (x) { return ''; } }
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function modeName(m) { var k = 'ri.m_' + m.replace(/ /g, '_'), s = t(k); return s === k ? m : s; }
  /** What was set here holds until an answer newer than it says what the session really ran with. */
  function now(what) { var s = set[sid + what]; return s && !(Date.parse(facts.at) > s.at) ? s.name : facts[what] || ''; }

  function read() {
    var s = sid;
    if (!s || Date.now() - readAt < EVERY) return;
    readAt = Date.now();
    zGet(zLive.url(s, '/chat/facts?session=' + encodeURIComponent(s))).then(function (r) { if (s !== sid || !r || !r.ok) return;
      facts = r;
      Object.keys(r.done || {}).forEach(function (k) { if (!set[s + k] || set[s + k].at < r.done[k].at) set[s + k] = r.done[k]; });
      if (r.failed) zToast(t('ri.' + r.failed.what) + ': ' + why(r.failed.why), 'warn');
      draw(); }).catch(function () {});
    if (Date.now() - quotaAt < QUOTA) return;
    quotaAt = Date.now();
    zGet('/accounts-preview').then(function (r) {
      var g = ((r && r.groups) || []).filter(function (x) { return x.agent === 'claude-code'; })[0], a = g && (g.accounts || []).filter(function (x) { return x.active; })[0];
      if (r && r.groups) accChip(r.groups); // the head of the page shows the same reading
      quota = a && a.windows && a.windows.length ? a.windows : null;
      draw();
    }).catch(function () {});
  }

  function why(w) { var k = 'ri.no_' + w, s = t(k); return s === k ? t('ri.no') : s; }
  /** Why a button cannot do its work now, or ''. A phone does not loosen what a session may do. */
  function stop(what) { return view.far ? 'far' : what === 'mode' && window.ZB ? 'phone' : ''; }
  function free(mode) { return String(mode || '').indexOf('bypass') >= 0; }
  function choice(what, name) {
    var next = (facts.later || {})[what];
    var list = what === 'mode' ? MODES.concat(MODES.indexOf(name) < 0 ? [name] : []).map(function (m) { return { name: m, now: m === name }; }) : (facts.choices || BASE)[what].map(function (m) { return { name: m, now: m === name }; });
    var label = what === 'mode' ? modeName(name) : name, open_ = what === 'mode' && free(name), h = '<span class="ri-c"><button class="ri-b ' + what + (open_ ? ' free' : '') + '" data-ri="' + what + '"' + (busy === what ? ' disabled' : '') + ' aria-haspopup="listbox" aria-expanded="' + (open === what) + '" title="' + esc(t('ri.' + what) + (next ? ' · ' + t('ri.next').replace('{n}', what === 'mode' ? modeName(next) : next) : '')) + '"' + (what === 'mode' ? ' aria-label="' + esc(label) + '"' : '') + '>' +
      (what === 'mode' ? ZICON[open_ ? 'shieldOff' : 'shield'] : '') + '<span>' + esc(busy === what ? t('ri.wait') : label || t('ri.' + what)) + '</span>' + (next ? '<span class="ri-next">→ ' + esc(what === 'mode' ? modeName(next) : next) + '</span>' : '') + '</button>';
    if (open === what) h += '<span class="zpop ri-pop" role="listbox" aria-label="' + esc(t('ri.' + what)) + '">' + (view.state !== 'idle' ? '<span class="muted ri-tip">' + esc(t('ri.laterTip')) + '</span>' : '') + list.map(function (x) {
      return '<button class="ri-o" role="option" aria-selected="' + (next ? x.name === next : x.now == null ? x.name === name : !!x.now) + '" data-ri-to="' + esc(x.name) + '"><b>' + esc(what === 'mode' ? modeName(x.name) : x.name) + '</b>' + (x.note ? '<span class="muted">' + esc(x.note) + '</span>' : '') + '</button>';
    }).join('') + '</span>';
    return h + '</span>';
  }
  function until(w) { return t('ri.reset') + ' ' + new Date(w.resetsAt).toLocaleString(); }
  /** How full the context is, as a ring that fills; the figures, and the quotas, are in its tip. */
  function ring() {
    var p = facts.percent, tip = t('ri.ctx') + ' ' + (p == null ? '' : p + '% · ') + t('ri.ctxTip').replace('{n}', zN(facts.tokens)).replace('{m}', facts.full ? zN(facts.full) : '?');
    if (quota) tip += '\n' + mine().map(function (w) { return t('ri.quota') + ' ' + w.name + ': ' + w.pct + '% · ' + until(w); }).join('\n');
    return '<span class="ri-c"><button class="ri-ring' + (p >= 80 ? ' warn' : '') + '" data-ri="ctx" aria-haspopup="dialog" aria-expanded="' + (open === 'ctx') + '" aria-label="' + esc(tip) + '" title="' + esc(tip) + '"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="6" pathLength="100" stroke-dasharray="' + Math.max(2, Math.min(100, p || 0)) + ' 100"/></svg></button>' + (open === 'ctx' ? '<span class="zpop ri-pop" role="dialog" aria-label="' + esc(t('ri.ctx')) + '">' + tip.split('\n').map(function (l) { return '<span class="ri-line">' + esc(l) + '</span>'; }).join('') +
      '<span class="ri-acts"><button class="btn sm" data-ri-compact>' + esc(t('ri.compact')) + '</button><button class="btn sm" data-ri-see>' + esc(t('ri.see')) + '</button></span></span>' : '') + '</span>';
  }
  function put(id, h) { if (h !== last[id]) el(id).innerHTML = last[id] = h; } // nothing moved: a list that is open stays under the pointer
  /** The quotas this session draws on: one of another model ("7d · Fable") is not its own. */
  function mine() { return (quota || []).filter(function (w) { var of_ = w.name.split(' · ')[1]; return !of_ || now('model').toLowerCase().indexOf(of_.toLowerCase()) === 0; }); }
  function draw() {
    var on = !!(sid && view && view.can), top = on && mine().reduce(function (m, w) { return m && m.pct >= w.pct ? m : w; }, null), key = top && top.name + top.resetsAt;
    put('rmInfo', on ? (facts.tokens ? ring() : '') + choice('model', now('model')) + choice('effort', now('effort')) : '');
    put('rmMode', on && view.mode ? choice('mode', view.mode) : '');
    put('rmQuota', top && top.pct >= NEAR && hushed !== key ? ZICON.warn + '<span><b>' + esc(t('ri.used').replace('{p}', top.pct).replace('{n}', top.name)) + '</b><span class="u"> · ' + esc(until(top)) + '</span></span><button class="btn sm" data-ri-see>' + esc(t('ri.see')) + '</button>' +
      '<button class="icb" data-ri-hush="' + esc(key) + '" aria-label="' + esc(t('act.close')) + '" title="' + esc(t('act.close')) + '">' + ZICON.close + '</button>' : '');
    el('rmSend').classList.toggle('free', on && free(view.mode));
  }
  /** Sets one thing. */
  function ask(what, to) {
    return zSay('/chat/set?session=' + encodeURIComponent(sid) + '&what=' + what + '&to=' + encodeURIComponent(to), '').catch(function () { return { ok: false }; }).then(function (r) {
      if (!r.ok) {
        open = '';
        zToast(why(r.why), 'warn');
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
        if (r.ok && r.later) { if (s === sid) (facts.later = facts.later || {})[what] = r.now; }
        else if (r.ok && s === sid && facts.later) delete facts.later[what];
        if (r.ok && !r.later && what !== 'mode') set[s + what] = { name: r.now, at: Date.now() };
        draw();
      });
      return;
    }
    if (q('[data-ri-hush]')) { hushed = q('[data-ri-hush]').dataset.riHush; try { localStorage.setItem('ri.hushed', hushed); } catch (x) { /* said again after a reload */ } draw(); return; }
    if (q('[data-ri-compact]')) { if (view.far) zToast(t('ri.no_far'), 'warn'); else zSend.say('/compact'); shut(); return; }
    if (q('[data-ri-see]')) { shut(); document.querySelector('.nav a[data-s="accounts"]').click(); return; }
    if (!b) { if (!q('.ri-pop')) shut(); return; }
    what = b.dataset.ri;
    if (what !== 'ctx' && stop(what)) { shut(); zToast(t('ri.no_' + stop(what)), 'warn'); return; }
    open = open === what ? '' : what;
    draw();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && open) { e.stopPropagation(); shut(); } }, true);
  return {
    /** The session on screen and what its screen shows; nothing for a room of several repos, an agent or a closed session. */
    show: function (session, v) {
      if (session !== sid) { sid = session; facts = {}; open = busy = ''; readAt = 0; }
      view = v || null;
      if (open && !view) open = '';
      var rest = !!view && view.state === 'idle';
      if (rest && !rested && facts.later && Object.keys(facts.later).length) setTimeout(function () { readAt = 0; read(); }, 7000); // by then the machine has set what waited
      rested = rest;
      read(); draw();
    },
  };
})();
