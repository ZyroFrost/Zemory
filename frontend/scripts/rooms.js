// Multi chat (trial page, 22/12): one page where the person talks to the agents of several repos. A room is a set of repos:
// the steward (Zemory), each repo with a session open or used in the last 7 days, and the rooms the person makes (kept in this browser while on trial).
// The thread is what each member's newest session really says (the same record the project Chat reads), merged by time; a
// line typed here is a letter into the addressed sessions. In a room of several members only a named one (@repo, @all) is
// written to, so no agent is woken by accident; agents never forward to each other from here. The same states feed the company
// view (company.js); a talk is read and drawn only while it is on screen (room-view.js). The room of the reviewer of the laws holds no
// talk but the reviews of the changes of the laws (zReviews, plan/46 §7).
var zRooms = (function () {
  var KEY = 'zemory.rooms', STEWARD = 'zemory', REVIEWER = zCompanyPlan.REVIEWER, TAIL = 60, MORE = 240, SHOWN = 400, TICK = 4000, DAYS = 7;
  var recent = {}, recentAt = 0, tails = {}; // repo -> its name, for the repos used lately · repo -> how many messages are read
  var open = [], cur = null, cache = {}, pending = [], asks = [], timer = null, known = false, looked = false, listed = false, seen = '', grew = false, loading = false, again = false, lastHtml = '', lastRooms = '';
  var ORDER = ['waiting', 'stuck', 'working', 'idle', 'unknown']; // the strongest state first: what needs the person
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function low(s) { return String(s || '').toLowerCase(); }
  function made() { try { var r = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(r) ? r : []; } catch (e) { return []; } }
  function keep(rs) { try { localStorage.setItem(KEY, JSON.stringify(rs)); } catch (e) {} }
  function nameOf(repo) { var s = open.filter(function (x) { return low(x.repo) === repo; })[0]; return repo === REVIEWER ? t('rm.reviewer') : s ? s.repo : repo === STEWARD ? 'Zemory' : recent[repo] || repo; }
  function stateOf(repo) {
    if (repo === REVIEWER) return zReviews.state();
    if (asks.some(function (x) { return low(x.repo) === repo; })) return 'waiting'; // it asks for a permission: seen from every room
    if (!known) return 'unknown'; // the list has not arrived: never called closed
    return strongest(open.filter(function (x) { return low(x.repo) === repo; }).map(function (x) { return x.state; }));
  }
  function strongest(states) { return ORDER.filter(function (s) { return states.indexOf(s) >= 0; })[0] || 'off'; }
  function repos() { var seen = {}; return open.concat(asks).map(function (s) { return low(s.repo); }).concat(Object.keys(recent)).filter(function (r) { return !seen[r] && (seen[r] = 1); }).sort(); }
  /** The repos in the order the person manages them: the ones asking or stuck, the other open ones by name, then the closed ones.
   *  Held back until the open sessions are known, so a repo never jumps from one group to the other while the page loads. */
  function rooms() {
    var rs = !looked ? [] : repos().filter(function (r) { return r !== STEWARD; }).map(function (r) {
      var st = stateOf(r), first = st === 'waiting' || st === 'stuck';
      return { id: 'repo:' + r, name: nameOf(r), members: [r], grp: st === 'off' ? 'off' : 'repo', rank: st === 'off' ? 2 : first ? 0 : 1 };
    }).sort(function (a, b) { return a.rank - b.rank; });
    return [{ id: 'steward', name: t('rm.steward'), members: [STEWARD], grp: 'top' }, { id: 'reviewer', name: t('rm.reviewer'), members: [REVIEWER], grp: 'top' }]
      .concat(made().map(function (r) { return { id: r.id, name: r.name, members: r.members, grp: 'made' }; })).concat(rs);
  }
  // a repo room kept from last time is itself before the lists have arrived, never the steward for a moment
  function room() {
    var rs = rooms(), hit = rs.filter(function (r) { return r.id === cur; })[0], m = /^repo:(.+)$/.exec(cur || '');
    return hit || (m ? { id: cur, name: nameOf(m[1]), members: [m[1]], grp: 'repo' } : rs[0]);
  }
  /** The repos of the talk that is on screen; none when only the company is. */
  function reads() { return zRoomView.reading() ? room().members : []; }
  /** The repos of the agent sessions used in the last DAYS days: { lower name: name }. Not a web chat, a letter thread, a note
   *  of the host, or a scratch folder. */
  function lately(items, now) {
    var out = {};
    (items || []).forEach(function (s) {
      var name = String(s.project || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop();
      if (!name || /^\.|^te?mp$/i.test(name) || /-web$|-memory$|^zemory-mail$/.test(s.source) || !(now - Date.parse(s.endedAt) < DAYS * 864e5)) return;
      if (!out[low(name)]) out[low(name)] = name;
    });
    return out;
  }
  function word(st) { return st === 'unknown' ? '…' : t(st === 'off' ? 'rm.off' : 'ag.ss_' + st); }

  /** One row of the panel: a dot, a name, the state in words (left out where the group's title says it). */
  function entry(attr, name, st, silent) {
    return '<button class="rm-row" data-st="' + st + '" ' + attr + '><span class="rm-dot ' + st + '"></span><span class="rm-name">' + esc(name) + '</span>' +
      (silent ? '' : '<span class="rm-st">' + esc(word(st)) + '</span>') + '</button>';
  }
  /** The one panel of the page: every room with its state; a shared room that is open lists its repos under it, a click writes to one. */
  function drawRooms() {
    var now = zRoomView.reading() ? room().id : '', last = '', h = '';
    rooms().forEach(function (r) {
      if (r.grp !== last && r.grp !== 'top') h += '<div class="sys-grp">' + esc(t('rm.g_' + r.grp)) + '</div>';
      last = r.grp;
      var on = r.id === now;
      h += entry('data-rm="' + esc(r.id) + '"' + (on ? ' aria-current="true"' : ''), r.name, strongest(r.members.map(stateOf)), r.grp === 'off');
      if (on && r.members.length > 1) h += '<div class="rm-in">' + r.members.map(function (m) {
        return entry('data-at="' + esc(m) + '" title="' + esc(t('rm.atTip')) + '"', nameOf(m), stateOf(m));
      }).join('') + '</div>';
    });
    if (h !== lastRooms) el('rmRooms').innerHTML = lastRooms = h;
  }
  function drawHead() {
    var r = room();
    el('rmTitle').textContent = r.name;
    el('rmDel').style.display = r.grp === 'made' ? '' : 'none';
    el('rmPane').classList.toggle('ro', r.id === 'reviewer'); // nobody writes to the reviewer: it takes no orders
    el('rmIn').placeholder = t(r.members.length > 1 ? 'rm.phMany' : stateOf(r.members[0]) === 'off' ? 'rm.phOff' : 'rm.phOne').replace('{n}', nameOf(r.members[0]));
  }

  function lines(repo) {
    var c = cache[repo], out = [];
    if (!c || !c.thread) return out;
    (c.thread.messages || []).forEach(function (m) {
      var w = zRoomText.read(m), has = w && (w.body || (m.atts && m.atts.length));
      if (has) out.push({ repo: repo, role: w.from ? 'peer' : m.role, from: w.from, body: w.body, at: m.timestamp, atts: m.atts });
      if (w && w.steps.length) out.push({ repo: repo, role: 'steps', steps: w.steps, body: '', at: m.timestamp });
    });
    (c.mail || []).forEach(function (l) { var w = zRoomText.letter(l); if (w) out.push({ repo: repo, role: 'peer', from: w.from, to: w.to, id: w.id, body: w.body, at: w.at }); });
    (c.thread.letters || []).forEach(function (l) { out.push({ repo: repo, role: 'user', body: zRoomText.plain(l.body), at: l.timestamp, wait: Date.parse(l.timestamp) > Date.parse(c.session.endedAt) }); }); // newer than the session's last word: not read yet
    return out;
  }
  function when(iso) {
    var d = new Date(iso), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return isNaN(d) ? '' : p(d.getHours()) + ':' + p(d.getMinutes()) + ' ' + p(d.getDate()) + '/' + p(d.getMonth() + 1);
  }
  function drawThread() {
    var r = room(), box = el('rmList'), all = [], got = r.members.filter(function (m) { return cache[m]; }).length;
    r.members.forEach(function (m) { all = all.concat(lines(m)); });
    pending = pending.filter(function (p) { return !all.some(function (x) { return x.repo === p.repo && x.role === 'user' && x.body === p.body && Date.parse(x.at) >= Date.parse(p.at) - 60000; }); });
    all = all.concat(pending.filter(function (p) { return r.members.indexOf(p.repo) >= 0; }));
    all.sort(function (a, b) { return (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0); });
    // one line written to several members is shown once, with everyone it went to
    var rows = [];
    var ids = {};
    all.forEach(function (x) {
      if (x.id) { if (ids[x.id]) return; ids[x.id] = 1; } // a letter between two members of the room is shown once
      var prev = rows[rows.length - 1];
      if (x.role === 'steps' && prev && prev.role === 'steps' && prev.repo === x.repo) { prev.steps = prev.steps.concat(x.steps); return; }
      var twin = x.role === 'user' && rows.slice(-8).filter(function (y) { return y.role === 'user' && y.body === x.body && Math.abs(Date.parse(y.at) - Date.parse(x.at)) < 60000; })[0];
      if (twin) { if (twin.to.indexOf(x.repo) < 0) twin.to.push(x.repo); twin.wait = twin.wait || x.wait; return; }
      rows.push({ role: x.role, from: x.from, toName: x.to, steps: x.steps, body: x.body, at: x.at, atts: x.atts, repo: x.repo, to: [x.repo], wait: x.wait });
    });
    rows = rows.slice(-SHOWN);
    var html = r.id === 'reviewer' ? zReviews.html() : rows.map(function (x) {
      if (x.role === 'steps') return '<details class="rm-steps"><summary>' + (r.members.length > 1 ? esc(nameOf(x.repo)) + ' · ' : '') + esc(t('rm.steps').replace('{n}', x.steps.length)) + '</summary>' + esc(x.steps.join(' · ')) + '</details>';
      var mine = x.role === 'user', who = x.from ? esc(x.from) + ' → ' + esc(x.toName || nameOf(x.repo)) : mine ? esc(t('chat.you')) + (r.members.length > 1 ? ' → ' + x.to.map(nameOf).map(esc).join(', ') : '') : esc(nameOf(x.repo));
      return '<div class="rm-m' + (mine ? ' mine' : '') + '"><div class="rm-who"><b>' + who + '</b> · ' + when(x.at) + (x.wait ? ' · ' + esc(t('chat.waiting')) : '') + '</div><div class="body">' + zRoomText.md(x.body) + attHtml(x.atts) + '</div></div>';
    }).join('') || '<div class="muted">' + esc(t(got < r.members.length ? 'chat.loading' : 'rm.empty')) + '</div>';
    if (r.members.some(function (m) { return !tails[m] && cache[m] && cache[m].session && cache[m].session.messages > TAIL; })) html = '<button class="btn sm rm-more" data-more>' + esc(t('rm.more')) + '</button>' + html;
    if (html === lastHtml) return;
    var fresh = box.dataset.room !== r.id, down = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    var top = box.scrollTop, high = box.scrollHeight;
    var folds = [].map.call(box.querySelectorAll('details'), function (d) { return d.open; });
    box.innerHTML = lastHtml = html;
    if (!fresh) [].forEach.call(box.querySelectorAll('details'), function (d, i) { if (folds[i]) d.open = true; });
    if (fresh || down) box.scrollTop = box.scrollHeight;
    else if (grew) { box.scrollTop = top + box.scrollHeight - high; grew = false; }
    box.dataset.room = r.id;
  }
  function drawAsks() {
    var r = room(), mine = asks.filter(function (x) { return r.members.indexOf(low(x.repo)) >= 0; });
    var ids = mine.map(function (x) { return x.id; }).join('|');
    if (el('rmAsk').dataset.ids === ids) return; // a note being typed is never wiped by the tick
    el('rmAsk').dataset.ids = ids;
    el('rmAsk').innerHTML = mine.map(function (x) {
      return '<div class="chat-q" data-q="' + esc(x.id) + '"><div class="chat-qh">⚠ ' + esc(t('chat.need')) + ' · ' + esc(nameOf(low(x.repo))) + ' · ' + esc(x.tool) + '</div>' +
        '<pre class="chat-qs">' + esc(x.summary) + '</pre><div class="chat-qa"><input class="tin" data-note placeholder="' + esc(t('chat.note')) + '" aria-label="' + esc(t('chat.note')) + '">' +
        '<button class="btn sm" data-allow="1">' + esc(t('chat.allow')) + '</button><button class="btn sm" data-allow="0">' + esc(t('chat.deny')) + '</button></div></div>';
    }).join('');
  }
  /** The company shows the repos and states of the panel, with the question of the one that asks. */
  function drawCompany() {
    if (!zRoomView.co() || !looked || !listed) return;
    zCompany.feed([STEWARD, REVIEWER].concat(repos().filter(function (r) { return r !== STEWARD; })).map(function (r) {
      var q = asks.concat(open).filter(function (x) { return low(x.repo) === r && (x.summary || x.ask); })[0];
      if (r === REVIEWER) return { id: r, name: nameOf(r), st: stateOf(r), note: zReviews.last() };
      return { id: r, name: nameOf(r), st: stateOf(r), q: q ? (q.tool ? q.tool + ' · ' : '') + (q.summary || q.ask) : '' };
    }), STEWARD, reads());
  }
  function draw() { drawRooms(); drawCompany(); if (zRoomView.reading()) { drawHead(); drawAsks(); drawThread(); } }

  /** One member: its newest session on this machine; the messages are read again only when that session moved. */
  function pull(repo) {
    if (repo === REVIEWER) return Promise.resolve();
    return zGet('/chat/sessions?repo=' + encodeURIComponent(repo)).then(function (r) {
      var here = (r.sessions || []).filter(function (s) { return low(s.host) === low(r.host); });
      var live = open.filter(function (x) { return low(x.repo) === repo; }).map(function (x) { return x.name; });
      var s = here.filter(function (x) { return live.indexOf(x.title) >= 0; })[0] || here[0] || (r.sessions || [])[0];
      if (!s) { cache[repo] = { none: true }; return; }
      var sig = [s.sessionId, s.messages, s.endedAt, tails[repo] || 0].join('|'), old = cache[repo];
      var wait = pending.some(function (p) { return p.repo === repo; });
      // the agents' letters of this repo, both ways: read every tick (a local list), kept beside the thread
      var mail = zGet('/mail/thread?repo=' + encodeURIComponent(repo)).then(function (m) { return (m && m.letters) || []; }).catch(function () { return old ? old.mail : []; });
      if (old && old.sig === sig && !wait) return mail.then(function (l) { old.mail = l; });
      return Promise.all([mail, zGet('/memory-session?id=' + encodeURIComponent(s.sessionId) + '&tail=' + (tails[repo] || TAIL) + '&letters=1')]).then(function (r2) {
        cache[repo] = { sig: sig, session: s, thread: r2[1], mail: r2[0] };
      });
    }).catch(function () {}); // no answer: what is on screen stays, the next tick asks again
  }
  /** The letters that landed between agents since the last look, at first in the last day: the company plays them. */
  function news() {
    return zRoomView.co() && zGet('/mail/thread?since=' + encodeURIComponent(seen || new Date(Date.now() - 864e5).toISOString())).then(function (d) {
      var l = (d && d.letters) || [];
      if (l.length) { seen = l[l.length - 1].at; zCompany.mail(l, d.host); }
    }).catch(function () {});
  }
  /** What the reviewer read: its state and its list; what became of a change is walked through the company. */
  function reviews() { return zReviews.load().then(function () { var m = zRoomView.co() ? zReviews.news() : []; if (m.length) zCompany.papers(m); }); }
  function refresh() {
    if (loading) { again = true; return; }
    loading = true;
    // the states go first and are drawn on their own: the cheapest answer, and the daemon serves one request at a time
    var states = zGet('/agents/room?mem=0').then(function (d) { if (d && d.ok) { open = d.sessions || []; known = true; } }).catch(function () {}).then(function () { looked = true; drawRooms(); drawCompany(); });
    // first look at a room: its thread is asked for beside the lists, not after them
    var first = reads().filter(function (m) { return !cache[m]; });
    if (first.length) Promise.all(first.map(pull)).then(draw);
    if (Date.now() - recentAt > 60000) {
      recentAt = Date.now();
      zGet('/sessions?limit=200').then(function (d) { recent = lately(d && d.items, Date.now()); }).catch(function () { recentAt = 0; }).then(function () { listed = true; draw(); });
    }
    Promise.all([
      states, news(), reviews(),
      zGet('/approvals').then(function (d) { asks = (d && d.pending) || []; }).catch(function () {}),
    ]).then(function () { draw(); return Promise.all(reads().map(pull)); }).then(draw).finally(function () {
      loading = false;
      if (again) { again = false; refresh(); }
    });
  }

  /** The members a line is for: the only member, or the ones it names. Pure, given the room's members. */
  function addressed(text, members) {
    if (members.length === 1) return members.slice();
    var at = (low(text).match(/(^|\s)@[^\s@,:;]+/g) || []).map(function (x) { return x.trim().slice(1).replace(/[.!?]+$/, ''); });
    if (at.indexOf('all') >= 0) return members.slice();
    return members.filter(function (m) { return at.some(function (a) { return a === m || a === m.replace(/^_+/, ''); }); });
  }
  var line = zPasteBox('rmIn');
  function send() {
    var text = line.text(), shown = zRoomText.plain(text), r = room();
    if (!text) return;
    var to = addressed(shown, r.members);
    if (!to.length) { zToast(t('rm.noOne'), 'warn'); return; }
    var lost = to.filter(function (m) { return !cache[m] || !cache[m].session; });
    if (lost.length) { zToast(t('rm.noSess').replace('{n}', lost.map(nameOf).join(', ')), 'warn'); return; }
    line.put('');
    to.forEach(function (m) {
      var s = cache[m].session, p = { repo: m, role: 'user', body: shown, at: new Date().toISOString(), wait: true };
      pending.push(p);
      zSay('/mail/send?to=' + encodeURIComponent((s.host || '') + '/' + m) + '&session=' + encodeURIComponent(s.sessionId), text)
        .catch(function () { return { ok: false }; })
        .then(function (x) {
          if (x.ok) { refresh(); return; }
          pending = pending.filter(function (y) { return y !== p; });
          if (!el('rmIn').value) line.put(text); // a line that did not go is given back, not lost
          zToast(t('rm.fail').replace('{n}', nameOf(m)) + (x.error ? ': ' + x.error : ''), 'warn');
          drawThread();
        });
    });
    drawThread();
    el('rmList').scrollTop = el('rmList').scrollHeight;
  }

  function form(on) {
    el('rmForm').style.display = on ? '' : 'none';
    if (!on) return;
    el('rmName').value = '';
    el('rmPick').innerHTML = repos().map(function (r) { return '<label class="rm-row"><input type="checkbox" value="' + esc(r) + '"><span class="rm-name">' + esc(nameOf(r)) + '</span></label>'; }).join('');
    el('rmName').focus();
  }
  function save() {
    var name = el('rmName').value.trim(), ms = [].map.call(el('rmPick').querySelectorAll('input:checked'), function (x) { return x.value; });
    if (!name || ms.length < 2) { zToast(t('rm.need2'), 'warn'); return; }
    var id = 'r' + Date.now();
    keep(made().concat([{ id: id, name: name, members: ms }]));
    form(false); pick(id);
  }
  /** Narrow screens: the panel is a drawer over the thread. */
  function drawer(on) { document.querySelector('.rm-grid').classList.toggle('d-rooms', on); }
  function pick(id) { cur = id; drawer(false); zRoomView.pane(); try { localStorage.setItem(KEY + '.cur', id); } catch (e) {} lastHtml = ''; draw(); refresh(); }
  /** The company whole ('co'), with no talk beside it, or the talk alone ('chat'). */
  function look(v) { zRoomView.set(v); zCompany.show(v === 'co'); zCompany.whole(); lastHtml = ''; draw(); refresh(); }

  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('.screen[data-s="chat"]')) return;
    var q = function (s) { return e.target.closest(s); }, b;
    if ((b = q('[data-rm]'))) return pick(b.dataset.rm);
    if ((b = q('[data-view]'))) return look(b.dataset.view);
    if (q('[data-close]')) return look('co');
    if (q('[data-side]')) return drawer();
    if (q('[data-more]')) { room().members.forEach(function (m) { tails[m] = MORE; }); grew = true; q('[data-more]').disabled = true; return refresh(); }
    if ((b = q('[data-at]'))) { drawer(false); if (room().members.length > 1) line.put('@' + b.dataset.at + ' ' + line.text()); el('rmIn').focus(); return; }
    if (q('#rmGo')) return send();
    if (q('#rmNew')) return form(el('rmForm').style.display === 'none');
    if (q('#rmSave')) return save();
    if (q('#rmDel')) { var r = room(); if (r.grp === 'made') zConfirm({ title: t('rm.del'), body: t('rm.delQ').replace('{n}', r.name), okLabel: t('rm.del'), danger: true,
      onOk: function () { keep(made().filter(function (x) { return x.id !== r.id; })); pick('steward'); } }); return; }
    if ((b = q('#rmAsk [data-allow]'))) {
      var card = b.closest('[data-q]');
      card.style.opacity = '0.5';
      zSay('/approval/answer?id=' + encodeURIComponent(card.dataset.q) + '&allow=' + b.dataset.allow, card.querySelector('[data-note]').value).then(refresh);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.id === 'rmIn' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  });
  // Esc closes the talk beside the company; asked first (capture), so a dialog or a popover above it still closes alone
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.querySelector('.screen.on[data-s="chat"] .rm-mid.co.open') && !document.querySelector('.dlg-back.on,.zpop:not([hidden])')) look('co');
  }, true);
  return {
    addressed: addressed, lately: lately,
    /** The page is on screen: read now, then every tick until the person leaves it. */
    show: function () {
      clearInterval(timer);
      if (!cur) { try { cur = localStorage.getItem(KEY + '.cur'); } catch (e) {} }
      zRoomView.start();
      zCompany.show(zRoomView.co(), function (r) { pick(r === STEWARD ? 'steward' : r === REVIEWER ? 'reviewer' : 'repo:' + r); });
      draw(); // the rooms of last time at once; the lists and the thread fill in as they arrive
      refresh();
      timer = setInterval(function () {
        if (!document.querySelector('.screen.on[data-s="chat"]')) { clearInterval(timer); timer = null; } else if (!document.hidden) refresh();
      }, TICK);
    },
  };
})();
