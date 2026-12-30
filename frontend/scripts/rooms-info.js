// The bottom row inside the box of the Chat page (plan/45 §4a), as the extension of VS Code has it (read off its own code): what the one session on
// screen runs with. Model, effort and permission mode are set by a
// click, for this session only, at any time: while it works the machine keeps the pick and sets it when the turn ends. The ring opens what fills the context. The choices come with the facts, so a list opens at once whatever the session does.
var zInfo = (function () {
  'use strict';
  var EVERY = 15000, QUOTA = 60000, NEAR = 95, // the ring shows the figures at any time: only a quota about to run out is said
    MODES = ['manual', 'accept edits', 'plan', 'auto'], LOOSE = 'bypass permissions', PIC = { manual: 'hand', 'accept edits': 'code', plan: 'plan', auto: 'bolt', 'bypass permissions': 'shieldOff' },
    BASE = { model: ['Opus 5.6', 'Fable 5.2', 'Sonnet 5.6', 'Haiku 5.5'], older: ['Opus 5.5', 'Sonnet 5.5', 'Fable 5.1', 'Haiku 4.5', 'Sonnet 5', 'Opus 5', 'Fable 5', 'Opus 4.8', 'Opus 4.7', 'Opus 4.6', 'Sonnet 4.6'],
      few: { 'Haiku 4.5': [] }, effort: ['low', 'medium', 'high', 'xhigh', 'max'] }; // until the machine has told its own: a list never opens empty
  var sid = '', view = null, facts = {}, set = {}, open = '', quota = null, readAt = 0, quotaAt = 0, last = {}, hushed = kept(), rested = true;
  var going = null, drag = false, aim = '', aimed = 0, modes = {}, all = {}; // what is being set · the slider is held · the mode Shift+Tab stands on · the mode last seen of each session · what each told last: the row is there at once when the box comes back to it
  function kept() { try { return localStorage.getItem('ri.hushed') || ''; } catch (x) { return ''; } }
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function note(k) { var s = t(k); return s === k ? '' : s; }
  function modeName(m) { var k = 'ri.m_' + m.replace(/ /g, '_'), s = t(k); return s === k ? m : s; }
  /** What was set here holds until an answer newer than it says what the session really ran with. */
  function now(what) { var s = set[sid + what]; return s && !(Date.parse(facts.at) > s.at) ? s.name : facts[what] || ''; }

  function read() {
    var s = sid;
    if (!s || Date.now() - readAt < EVERY) return;
    readAt = Date.now();
    zGet(zLive.url(s, '/chat/facts?session=' + encodeURIComponent(s))).then(function (r) { if (s !== sid || !r || !(r.ok || r.choices)) return; // a session with no answer yet has its choices all the same
      facts = all[s] = r;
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
  function later(what) { return (facts.later || {})[what] || ''; }
  /** What the machine of this session offers; one of an older build tells the newest models alone. */
  function offered() { var c = facts.choices || {}; return Object.assign({}, c.model ? { older: [], few: {} } : BASE, c); }
  /** The levels of the model picked, or in use: an older one has fewer, or none. */
  function levels() { var c = offered(); return c.few[later('model') || (going && going.what === 'model' && going.to) || now('model')] || c.effort; }
  /** A level that model lacks runs as the next lower one it has, as Claude Code does it. */
  function fit(level) { var all = offered().effort; return levels().filter(function (x) { return all.indexOf(x) <= all.indexOf(level); }).pop() || ''; }
  /** The modes this session can walk through; the loose one only where it was seen in it, as Claude Code itself offers it. */
  function ring_() {
    var seen = [], m = modes[sid] || '';
    try { seen = JSON.parse(localStorage.getItem('ri.loose') || '[]'); } catch (x) { /* none */ }
    if (m === LOOSE && seen.indexOf(sid) < 0) { seen.push(sid); try { localStorage.setItem('ri.loose', JSON.stringify(seen.slice(-50))); } catch (x) { /* asked again next time */ } }
    var l = MODES.concat(seen.indexOf(sid) >= 0 ? [LOOSE] : []);
    return l.concat(m && l.indexOf(m) < 0 ? [m] : []);
  }
  function row(what, name, on, bare) {
    var mode = what === 'mode', n = bare ? '' : note(mode ? 'ri.d_' + name.replace(/ /g, '_') : 'ri.n_' + name.split(' ')[0].toLowerCase());
    return '<button class="ri-o pick" role="option" aria-selected="' + on + '" data-ri-to="' + esc(name) + '">' + (mode ? ZICON[PIC[name] || 'shield'] : '') + '<span class="ri-w"><b>' + esc(mode ? modeName(name) : name) + '</b>' + (n ? '<span class="muted">' + esc(n) + '</span>' : '') + '</span>' + (on ? ZICON.done : '') + '</button>';
  }
  /** How hard it thinks, on a line to drag or click; nothing for a model that has no levels. */
  function effort() {
    var l = levels(), cur = fit(later('effort') || now('effort'));
    return !l.length ? '' : '<label class="ri-eff"><span>' + esc(t('ri.effort')) + ' <small>' + esc(cur) + '</small></span><input type="range" min="0" max="' + (l.length - 1) + '" step="1" value="' + Math.max(0, l.indexOf(cur)) + '" aria-valuetext="' + esc(cur) + '" data-ri-eff></label>';
  }
  function pop(what, head, key, body) {
    return '<span class="zpop ri-pop ri-pick" role="dialog" aria-label="' + esc(head) + '"><span class="ri-h"><b>' + esc(head) + '</b><span class="muted">' + esc(key) + '</span></span>' + (view.state !== 'idle' ? '<span class="muted ri-tip">' + esc(t(view.asleep ? 'ri.sleepTip' : 'ri.laterTip')) + '</span>' : '') + '<span class="ri-list" role="listbox" aria-label="' + esc(head) + '">' + body + '</span>' + effort() + '</span>';
  }
  function pill(what, text, extra, tip, more) {
    return '<button class="ri-b ' + what + (more || '') + '" data-ri="' + what + '" aria-haspopup="listbox" aria-expanded="' + (open === what) + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '">' + text + (extra ? '<span class="ri-next">→ ' + extra + '</span>' : '') + '</button>';
  }
  /** Model and effort are one button. */
  function model() {
    var to = going && going.what, m = to === 'model' ? going.to : now('model'), e = fit(to === 'effort' ? going.to : now('effort')), next = [later('model'), later('effort')].filter(Boolean).join(' '), on = later('model') || m, c = offered();
    function rows(names, bare) { return names.map(function (n) { return row('model', n, n === on, bare); }).join(''); }
    return '<span class="ri-c">' + pill('model', '<span>' + esc(m || t('ri.model')) + '</span>' + (e ? '<span class="ri-e">' + esc(e) + '</span>' : ''), esc(next), t('ri.pick') + (m ? ' (' + m + (e ? ' · ' + e : '') + ')' : '')) +
      (open === 'model' ? pop('model', t('ri.pick'), '', rows(c.model) + (c.older.length ? '<span class="ri-old" role="group" aria-label="' + esc(t('ri.older')) + '">' + rows(c.older, true) + '</span>' : '')) : '') + '</span>';
  }
  function mode() {
    var m = aim || (going && going.what === 'mode' ? going.to : modes[sid]), next = aim ? '' : later('mode'), on = aim || next || m;
    return '<span class="ri-c">' + pill('mode', ZICON[PIC[m] || 'shield'], next && ZICON[PIC[next] || 'shield'], modeName(m) + (next ? ' · ' + t('ri.next').replace('{n}', modeName(next)) : '') + '. ' + note('ri.d_' + m.replace(/ /g, '_')) + ' · ' + t('ri.key'), free(m) ? ' free' : '') +
      (open === 'mode' ? pop('mode', t('ri.mode'), t('ri.key'), ring_().map(function (n) { return row('mode', n, n === on); }).join('')) : '') + '</span>';
  }
  function until(w) { return t('ri.reset') + ' ' + new Date(w.resetsAt).toLocaleString(); }
  /** How full the context is, as a ring that fills; the figures, and the quotas, are in its tip. */
  function ring() {
    var p = facts.percent, tip = t('ri.ctx') + ' ' + (p == null ? '' : p + '% · ') + t('ri.ctxTip').replace('{n}', zN(facts.tokens)).replace('{m}', facts.full ? zN(facts.full) : '?');
    if (quota) tip += '\n' + mine().map(function (w) { return t('ri.quota') + ' ' + w.name + ': ' + w.pct + '% · ' + until(w); }).join('\n');
    return '<span class="ri-c"><button class="ri-ring' + (p >= 80 ? ' warn' : '') + '" data-ri="ctx" aria-haspopup="dialog" aria-expanded="' + (open === 'ctx') + '" aria-label="' + esc(tip) + '" title="' + esc(tip) + '"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="6" pathLength="100" stroke-dasharray="' + Math.max(2, Math.min(100, p || 0)) + ' 100"/></svg></button>' + (open === 'ctx' ? '<span class="zpop ri-pop" role="dialog" aria-label="' + esc(t('ri.ctx')) + '">' + tip.split('\n').map(function (l) { return '<span class="ri-line">' + esc(l) + '</span>'; }).join('') +
      '<span class="ri-acts"><button class="btn sm" data-ri-compact>' + esc(t('ri.compact')) + '</button><button class="btn sm" data-ri-see>' + esc(t('ri.see')) + '</button></span></span>' : '') + '</span>';
  }
  function put(id, h) { // nothing moved: a list that is open stays under the pointer
    if (h === last[id] || drag) return;
    var a = document.activeElement, box = el(id), list = box.querySelector('.ri-list'), top = list && list.scrollTop, was = a && box.contains(a) ? (a.dataset.riEff != null ? '[data-ri-eff]' : a.dataset.riTo ? '[data-ri-to="' + a.dataset.riTo + '"]' : '[data-ri]') : '';
    box.innerHTML = last[id] = h;
    if ((list = box.querySelector('.ri-list'))) { if (top != null) list.scrollTop = top; else if ((a = list.querySelector('[aria-selected="true"]'))) a.scrollIntoView({ block: 'nearest' }); } // it opens at what is on, and stays where it was scrolled to
    if (was && (a = box.querySelector(was))) a.focus({ preventScroll: true });
  }
  /** The quotas this session draws on: one of another model ("7d · Fable") is not its own. */
  function mine() { return (quota || []).filter(function (w) { var of_ = w.name.split(' · ')[1]; return !of_ || now('model').toLowerCase().indexOf(of_.toLowerCase()) === 0; }); }
  function draw() {
    var on = !!(sid && view && view.can && (!view.asleep || facts.ok)), top = on && mine().reduce(function (m, w) { return m && m.pct >= w.pct ? m : w; }, null), key = top && top.name + top.resetsAt;
    put('rmInfo', on ? (facts.tokens ? ring() : '') + model() : '');
    put('rmMode', on && modes[sid] ? mode() : '');
    put('rmQuota', top && top.pct >= NEAR && hushed !== key ? ZICON.warn + '<span><b>' + esc(t('ri.used').replace('{p}', top.pct).replace('{n}', top.name)) + '</b><span class="u"> · ' + esc(until(top)) + '</span></span><button class="btn sm" data-ri-see>' + esc(t('ri.see')) + '</button>' +
      '<button class="icb" data-ri-hush="' + esc(key) + '" aria-label="' + esc(t('act.close')) + '" title="' + esc(t('act.close')) + '">' + ZICON.close + '</button>' : '');
    el('rmSend').classList.toggle('free', on && free(modes[sid]));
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
  function pick(what, to) {
    var s = sid;
    if (stop(what)) { zToast(t('ri.no_' + stop(what)), 'warn'); return; }
    going = { what: what, to: to }; draw();
    ask(what, to).then(function (r) {
      if (going && going.what === what && going.to === to) going = null;
      if (s !== sid) return;
      if (r.ok && r.later) (facts.later = facts.later || {})[what] = r.now;
      else if (r.ok) { if (facts.later) delete facts.later[what]; if (what === 'mode') modes[s] = r.now; else set[s + what] = { name: r.now, at: Date.now() }; }
      draw();
    });
  }
  /** Shift+Tab in the box: the next mode, set once the person stands on one. */
  function step() {
    if (stop('mode')) { zToast(t('ri.no_' + stop('mode')), 'warn'); return; }
    var l = ring_(), m = later('mode') || modes[sid];
    aim = l[(l.indexOf(aim || m) + 1) % l.length]; draw();
    clearTimeout(aimed);
    aimed = setTimeout(function () { var to = aim; aim = ''; if (to === m) draw(); else pick('mode', to); }, 700);
  }
  function shut() { if (open) { open = ''; draw(); } }

  document.addEventListener('click', function (e) {
    var q = function (x) { return e.target.closest && e.target.closest(x); }, b = q('[data-ri]'), o = q('[data-ri-to]'), what;
    if (o) { what = open; open = ''; draw(); pick(what, o.dataset.riTo); el('rmIn').focus(); return; }
    if (q('[data-ri-hush]')) { hushed = q('[data-ri-hush]').dataset.riHush; try { localStorage.setItem('ri.hushed', hushed); } catch (x) { /* said again after a reload */ } draw(); return; }
    if (q('[data-ri-compact]')) { if (view.far) zToast(t('ri.no_far'), 'warn'); else zSend.say('/compact'); shut(); return; }
    if (q('[data-ri-see]')) { shut(); document.querySelector('.nav a[data-s="accounts"]').click(); return; }
    if (!b) { if (!q('.ri-pop')) shut(); return; }
    what = b.dataset.ri;
    if (what !== 'ctx' && stop(what)) { shut(); zToast(t('ri.no_' + stop(what)), 'warn'); return; }
    open = open === what ? '' : what;
    draw();
  });
  document.addEventListener('keydown', function (e) { 
    if (e.key === 'Escape' && open) { e.preventDefault(); e.stopImmediatePropagation(); shut(); el('rmIn').focus(); return; } // the list alone: the turn goes on
    if (e.key === 'Tab' && e.shiftKey && e.target && e.target.id === 'rmIn' && view && view.can && modes[sid]) { e.preventDefault(); e.stopImmediatePropagation(); step(); return; }
    if (!open || !/^Arrow(Up|Down)$/.test(e.key) || (e.target.dataset && e.target.dataset.riEff != null)) return;
    var l = [].slice.call(document.querySelectorAll('.ri-list .ri-o')), i = l.indexOf(document.activeElement);
    if (!l.length) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (i < 0) i = l.findIndex(function (x) { return x.getAttribute('aria-selected') === 'true'; });
    l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length].focus();
  }, true);
  document.addEventListener('pointerdown', function (e) { if (e.target.dataset && e.target.dataset.riEff != null) drag = true; }, true);
  document.addEventListener('pointerup', function () { drag = false; }, true);
  document.addEventListener('input', function (e) {
    var d = e.target.dataset; if (!d || d.riEff == null) return;
    var n = levels()[e.target.value]; e.target.closest('.ri-eff').querySelector('small').textContent = n; e.target.setAttribute('aria-valuetext', n);
  });
  document.addEventListener('change', function (e) { var d = e.target.dataset; if (d && d.riEff != null) { drag = false; pick('effort', levels()[e.target.value]); } });
  return {
    /** The slider, for the menu of actions too. */
    effort: effort,
    openModel: function () { open = 'model'; draw(); },
    /** The session on screen and what its screen shows; a closed one of this machine too, whose picks wait until it opens; nothing for a room of several repos or an agent. */
    show: function (session, v) {
      if (session !== sid) { sid = session; facts = all[session] || {}; open = aim = ''; going = null; clearTimeout(aimed); readAt = 0; }
      view = v || null;
      if (view && view.mode) modes[session] = view.mode;
      if (open && !view) open = '';
      var rest = !!view && view.state === 'idle';
      if (rest && !rested && facts.later && Object.keys(facts.later).length) setTimeout(function () { readAt = 0; read(); }, 7000); // by then the machine has set what waited
      rested = rest;
      read(); draw();
    },
  };
})();
