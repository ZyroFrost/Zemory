// Multi chat (plan/45): one page where the person talks to the agents of several repos. A room is one repo or one agent of the Projects page, the steward
// (Zemory) first; the person makes none. Here: the rooms, their states, which talk is on screen
// and what is read for it. The talk is drawn by rooms-thread.js, the questions by rooms-ask.js, a line goes out through rooms-send.js, and what the live
// sessions show now comes from rooms-live.js. A member's talk is that of its open session (the one whose screen is read), else of its newest one. In a
// room of several members only a named one (@repo, @all) is written to, so no agent is woken by accident; agents never forward to each other from here.
// The same states feed the company view (company.js). The room of the reviewer of the laws holds no talk but its reviews (zReviews, plan/46 §7).
var zRooms = (function () {
  var KEY = 'zemory.rooms', STEWARD = 'zemory', REVIEWER = zCompanyPlan.REVIEWER, TAIL = 60, MORE = 240, HOLD = 1000, TICK = 4000, REREAD = 30000;
  var treeAt = 0, tails = {}, chosen = {}; // when the Projects tree was read · repo -> how many messages are read · repo -> the session the person picked to read
  var open = [], books = {}, cur = null, cache = {}, asks = [], timer = null, known = false, looked = false, seen = '', seats = '', loading = false, again = false, lastRooms = '', tucking = '', ending = '';
  var ORDER = ['waiting', 'stuck', 'working', 'idle', 'unknown']; // the strongest state first: what needs the person
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function low(s) { return String(s || '').toLowerCase(); }
  function mineOf(list, repo) { return list.filter(function (x) { return low(x.repo) === repo; }); }
  /** Who is on this page: the repos of the Projects page, each followed by the agents it declares there. This page shows them, it has no list of its own. */
  function people() {
    return agNodes(window.Z && Z.agentTree && Z.agentTree.tree).reduce(function (l, n) {
      return l.concat({ id: low(n.name), n: n }, (n.agents || []).map(function (a) { return { id: zCompanyPlan.agent(n, a), n: n, a: a }; }));
    }, []);
  }
  function who(id) { return people().filter(function (p) { return p.id === id; })[0]; }
  function repos() { return people().filter(function (p) { return !p.a; }).map(function (p) { return p.id; }); }
  function nameOf(id) { var p = who(id); return p ? (p.a || p.n).name : id; }
  /** What waits for the person: the questions on the screens, and those asked through the hook by a session whose screen is not seen. */
  function questions() { return zLive.asks().concat(asks.filter(function (x) { return !zLive.on() || !/^screen:/.test(x.id); })); }
  function stateOf(repo) {
    var p = who(repo);
    if (p && p.a) return agNow(p.n, p.a).st;
    if (mineOf(questions(), repo).length) return 'waiting'; // it asks for a permission: seen from every room
    var seat = zLive.of(repo), st = strongest(mineOf(open, repo).map(function (x) { return x.state; }));
    if (!seat.length) return known ? st : 'unknown'; // the list has not arrived: never called closed
    // the screen says who works now; that a turn ended with a question to the person, or got stuck, only the list knows
    if (st !== 'stuck' && seat.some(function (v) { return v.state === 'working'; })) return 'working';
    return st === 'waiting' || st === 'stuck' ? st : 'idle';
  }
  function strongest(states) { return ORDER.filter(function (s) { return states.indexOf(s) >= 0; })[0] || 'off'; }
  /** The repos in the order the person manages them: the ones asking or stuck, the other open ones by name, then the closed ones.
   *  Held back until the open sessions are known, so a repo never jumps from one group to the other while the page loads. */
  function rooms() {
    var all = people(), rs = !looked ? [] : repos().filter(function (r) { return r !== STEWARD; }).map(function (r) {
      var st = stateOf(r), first = st === 'waiting' || st === 'stuck';
      return { id: 'repo:' + r, name: nameOf(r), members: [r], grp: st === 'off' ? 'off' : 'repo', rank: st === 'off' ? 2 : first ? 0 : 1 };
    }).sort(function (a, b) { return a.rank - b.rank || (low(a.name) < low(b.name) ? -1 : 1); });
    return [{ id: 'steward', name: nameOf(STEWARD), members: [STEWARD], grp: 'top' }].concat(rs).reduce(function (l, r) {
      return l.concat(r, all.filter(function (p) { return p.a && low(p.n.name) === r.members[0]; }).map(function (p) { // the agents of a repo, right under it
        return { id: 'agent:' + p.id, name: p.a.name, members: [p.id], grp: r.grp, p: p, html: function () { return p.id === REVIEWER ? zReviews.html() : arOf(p.n, p.a); } };
      }));
    }, []);
  }
  // a repo room kept from last time is itself before the lists have arrived, never the steward for a moment
  function room() {
    var rs = rooms(), hit = rs.filter(function (r) { return r.id === cur; })[0], m = /^repo:(.+)$/.exec(cur || '');
    return hit || (m && !looked ? { id: cur, name: nameOf(m[1]), members: [m[1]], grp: 'repo' } : rs[0]);
  }
  /** The repos of the talk that is on screen; none when only the company is. */
  function reads() { return zRoomView.reading() ? room().members : []; }
  function session(repo) { return cache[repo] && cache[repo].session; }
  /** What the screen of the session shows whose talk is read here; nothing for a closed one. */
  function live(repo) { var s = session(repo); return s && zLive.view(s.sessionId); }
  /** A live session on screen, by its own record at once; what the memory holds of it comes after. */
  function seat(repo, id, title) { cache[repo] = { session: { sessionId: id, host: zLive.host(), title: title, messages: 0, endedAt: '' }, thread: {}, mail: (cache[repo] || {}).mail }; }
  /** A repo with an open session shows that one, and stays with it while it is open. */
  function sit(repo) { var v = zLive.of(repo)[0]; if (v && !live(repo) && !chosen[repo]) seat(repo, v.session, v.name); }

  /** One row of the panel: the mark of its state, its name. `key` = the word of the state, where it is not that of a session; `end` = the mark after the name. */
  function entry(attr, name, st, key, end) {
    return '<button class="rm-row" data-st="' + st + '" ' + attr + '>' + zMark(key || zState(st)) + '<span class="rm-name" title="' + esc(name) + '">' + esc(name) + '</span>' + (end || '') + '</button>';
  }
  /** At the end of the row of a repo: is its work in the books, whatever its session does now. */
  function booked(repo) { var p = who(repo); return p && !p.a ? zPast.mark(books[p.n.root]) : ''; }
  /** The one panel of the page: every room with its state. */
  function drawRooms() {
    var now = zRoomView.reading() ? room().id : '', last = '', h = '';
    rooms().forEach(function (r) {
      if (r.grp !== last && r.grp !== 'top') h += '<div class="rm-sep" role="separator"></div>';
      last = r.grp;
      var on = r.id === now;
      var row = entry('data-rm="' + esc(r.id) + '"' + (on ? ' aria-current="true"' : ''), r.name, strongest(r.members.map(stateOf)), r.p && agNow(r.p.n, r.p.a).key, booked(r.members[0]));
      h += r.p ? '<div class="rm-in">' + row + '</div>' : row;
      if (on && r.members.length > 1) h += '<div class="rm-in">' + r.members.map(function (m) {
        return entry('data-at="' + esc(m) + '" title="' + esc(t('rm.atTip')) + '"', nameOf(m), stateOf(m));
      }).join('') + '</div>';
    });
    if (h !== lastRooms) el('rmRooms').innerHTML = lastRooms = h;
  }
  function drawHead() {
    var r = room(), one = r.members[0], v = r.members.length === 1 && live(one);
    var s = !r.p && session(one), pic = v && !v.own ? 'hide' : 'term', say = t(v && !v.own ? 'rm.tuck' : v && v.shown ? 'rm.termOff' : 'rm.term');
    el('rmTitle').textContent = ((v && v.name) || (s && s.title) || r.name) + zLive.note(s);
    el('rmPast').style.display = el('rmFresh').style.display = !r.p && one ? '' : 'none';
    el('rmEdits').style.display = s ? '' : 'none';
    if (s) zFiles.sum(s.sessionId, v);
    el('rmFiles').style.display = v ? '' : 'none';
    el('rmTerm').style.display = v && !v.far && (v.own || v.can) && !window.ZB ? '' : 'none'; // a session this page opened runs in a hidden window of the machine; a phone has none
    el('rmEnd').style.display = v && v.own ? '' : 'none'; // one in a terminal of the person is closed there
    el('rmEnd').disabled = !!v && ending === v.session;
    if (el('rmTerm').dataset.pic !== pic) { el('rmTerm').dataset.pic = pic; el('rmTerm').innerHTML = ZICON[pic]; }
    el('rmTerm').setAttribute('aria-label', say);
    el('rmTerm').disabled = !!v && !v.own && (v.state !== 'idle' || tucking === v.session); // one in a terminal of the person moves out of it at rest only
    el('rmTerm').title = say + (v && !v.own ? '. ' + t('rm.tuckTip') : '');
    el('rmPane').classList.toggle('ro', !!r.p); // nobody writes to an agent here: it takes its work by a handoff, and the reviewer of the laws takes no orders
    el('rmIn').placeholder = t(r.members.length > 1 ? 'rm.phMany' : v && v.state === 'working' ? 'rm.phQueue' : 'rm.phOne').replace('{n}', nameOf(one));
  }

  /** The one session the box works for: the live one, or a closed one of this machine, which the next line opens again. */
  function seat1() {
    var r = room(), m = r.members[0], v = r.members.length === 1 && live(m), s = !r.p && r.members.length === 1 && session(m);
    return v || (s && zLive.on() && !zLive.away(s.host) ? { session: s.sessionId, can: true, state: 'off', asleep: true } : undefined);
  }
  /** What the members do now: how long, how many tokens; in a room of several each has a stop, for one alone the button of the box is it. The row stays while its words change, so a click on it is never lost. */
  function drawNow() {
    var r = room(), box = el('rmNow'), at = r.members.filter(function (m) { var v = live(m); return v && v.state === 'working'; });
    var sig = at.map(function (m) { return session(m).sessionId; }).join();
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      box.innerHTML = at.map(function (m) { return '<div><span class="chat-busy on"></span>' + (r.members.length < 2 ? '' : '<button class="icb" data-stop="' + esc(session(m).sessionId) + '" aria-label="' + esc(t('rm.stop')) + '" title="' + esc(t('rm.stop')) + '">' + ZICON.stop + '</button>') + '</div>'; }).join('');
    }
    at.forEach(function (m, i) {
      var w = live(m).work || {}, s = w.secs, k = w.tokens, e = box.children[i].firstChild;
      e.title = t('ag.ss_working') + (k ? ' · ' + t('rv.tok').replace('{n}', zN(k)) : '');
      e.innerHTML = [r.members.length > 1 && esc(nameOf(m)), s != null && (s < 60 ? '' : Math.floor(s / 60) + 'm ') + s % 60 + 's', k && ZICON.tok + zK(k)].filter(Boolean).map(function (x) { return '<span>' + x + '</span>'; }).join('');
    });
  }
  function drawAsks() { var ms = room().members; zAsk.draw(el('rmAsk'), questions().filter(function (x) { return ms.indexOf(low(x.repo)) >= 0; }), function (x) { return nameOf(low(x.repo)); }); }
  function drawTalk() {
    var r = room(), got = r.members.filter(function (m) { return cache[m] && (cache[m].read || cache[m].none); }).length;
    var mine = zSend.mine(function (sid) { return Object.keys(cache).filter(function (m) { return session(m) && session(m).sessionId === sid; })[0]; });
    zThread.draw(r, cache, mine, nameOf, t(got < r.members.length ? 'chat.loading' : 'rm.empty'), r.members.some(function (m) { return !tails[m] && session(m) && session(m).messages > TAIL; }));
  }
  /** The repos another machine worked on in the last two weeks, one desk each: known from the shared memory, so only when, never what they
   *  do right now. At the desk = active in the last quarter of an hour. The chats of the web come in under the host "web": no machine. */
  function away() {
    var cov = (window.Z && Z.mem && Z.mem.coverage) || {}, got = {}, now = Date.now();
    (cov.projects || []).forEach(function (p) {
      var name = String(p.path || '').split(/[\\/]/).filter(Boolean).pop(), at = Date.parse(p.last), id = low(p.host) + '/' + low(name);
      if (!p.host || low(p.host) === 'web' || !cov.localHost || low(p.host) === low(cov.localHost) || !name || !(now - at < 14 * 864e5) || (got[id] && got[id].at >= at)) return;
      got[id] = { id: id, name: name, far: p.host, at: at, st: now - at < 9e5 ? 'idle' : 'off', note: t('rm.farLast').replace('{h}', p.host).replace('{t}', new Date(at).toLocaleString()) };
    });
    return Object.keys(got).map(function (k) { return got[k]; });
  }
  /** The company shows the repos and states of the panel, with the question of the one that asks. */
  function drawCompany() {
    if (!zRoomView.co() || !looked) return;
    var asked = questions().concat(open);
    zCompany.feed(people().map(function (p) {
      var r = p.id, q = mineOf(asked, r).filter(function (x) { return x.tool || x.summary || x.ask; })[0];
      if (p.a) return { id: r, name: nameOf(r), st: stateOf(r), note: r === REVIEWER ? zReviews.last() : agNow(p.n, p.a).word };
      return { id: r, name: nameOf(r), st: stateOf(r), q: q ? [q.tool, q.summary || q.ask].filter(Boolean).join(' · ') : '' };
    }).concat(away()), STEWARD, reads());
  }
  /** What moves with every word of the talk on screen. */
  function said() { var ms = room().members; return zThread.rows(ms, cache, []).filter(function (x) { return x.role === 'user' && x.body; }).map(function (x) { return zRoomText.sent(x.body).text; }).concat(zSend.sent(ms[0])).reverse().filter(function (x, i, l) { return x && l.indexOf(x) === i; }); }
  function drawLive() { var ms = room().members, v = ms.length === 1 && live(ms[0]); drawNow(); drawTalk(); zSend.follow(v && v.far ? null : v); v = seat1(); zInfo.show(v ? v.session : '', v); zBox.show(); zSend.face(); }
  function draw() {
    reads().forEach(sit);
    zLive.read(reads().map(session).filter(Boolean));
    drawRooms(); drawCompany();
    if (zRoomView.reading()) { drawHead(); drawAsks(); drawLive(); }
  }
  /** The live sessions moved: only what that touches is drawn; when one came or went, the talks are looked up again. */
  function moved(m) {
    var now = zLive.all().map(function (v) { return v.session; }).sort().join();
    if (m.who) draw(); else if (zRoomView.reading()) drawLive();
    if (now !== seats) { seats = now; refresh(); }
  }

  /** One member: its open session, else its newest one on this machine; the messages are read again only when that session moved. */
  function pull(repo) {
    if (repo[0] === '#') return Promise.resolve(); // an agent has its runs, no talk of its own
    var was = cache[repo], old = was || {}, tail = tails[repo] || TAIL;
    // the agents' letters of this repo, both ways: read every tick (a local list), kept beside the thread
    var mail = zGet('/mail/thread?repo=' + encodeURIComponent(repo)).then(function (m) { return (m && m.letters) || []; }).catch(function () { return old.mail || []; });
    // what a live session says comes from its record at once: the memory is read again now and then only
    if (live(repo) && old.tail === tail && !zSend.owes(repo) && Date.now() - old.read < REREAD) return mail.then(function (l) { old.mail = l; });
    return zGet('/chat/sessions?repo=' + encodeURIComponent(repo)).then(function (r) { if (!r.sessions) throw r; // no list is no answer
      var here = (r.sessions || []).filter(function (s) { return low(s.host) === low(r.host) && !s.run; }), names = mineOf(open, repo).map(function (x) { return x.name; });
      var find = function (f) { return here.filter(f)[0]; };
      if (cache[repo] !== was) return; // a session came to be shown meanwhile: the next look is its own
      var s = (r.sessions || []).filter(function (x) { return x.sessionId === chosen[repo]; })[0] || (live(repo) ? find(function (x) { return x.sessionId === old.session.sessionId; }) || old.session : find(function (x) { return names.indexOf(x.title) >= 0; }) || here[0] || (r.sessions || []).filter(function (x) { return !x.run; })[0]);
      if (!s) { cache[repo] = { none: true }; return; }
      s.newest = s.sessionId === (here[0] || s).sessionId; // letters that landed after its last word are shown in it, not in an older one
      var sig = [s.messages, s.endedAt].join('|'), same = old.session && old.session.sessionId === s.sessionId;
      if (same && old.tail === tail && !zSend.owes(repo) && old.sig === sig) return mail.then(function (l) { old.mail = l; old.session = s; old.read = Date.now(); });
      var talk = '/memory-session?id=' + encodeURIComponent(s.sessionId) + '&tail=' + tail + '&letters=1', at = zLive.url(s.sessionId, talk);
      // the machine a talk lives on holds it first; out of reach, what the shared memory brought here is shown
      return Promise.all([mail, zGet(at).then(function (x) { return at === talk || (x && x.messages) ? x : zGet(talk); })]).then(function (r2) {
        var th = r2[1] || {}, got = th.messages || [], had = (same && old.thread && old.thread.messages) || [];
        if (cache[repo] !== was) return;
        if (got.length) th.messages = had.filter(function (m) { return m.id < got[0].id; }).concat(got).slice(-HOLD); // the rows shown above stay
        cache[repo] = { sig: sig, tail: tail, read: Date.now(), session: s, thread: th, mail: r2[0] };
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
  /** What the agents did, the reviewer of the laws among them: the lists of the Projects page; what became of a change is walked through the company. */
  function reviews() { return loadAgentRuns(true).then(function () { var m = zRoomView.co() ? zReviews.news() : []; if (m.length) zCompany.papers(m); }); }
  function refresh() {
    if (loading) { again = true; return; }
    loading = true;
    // the states go first and are drawn on their own: the cheapest answer, and the daemon serves one request at a time
    var tree = Date.now() - treeAt < 60000 && Z.agentTree && Z.agentTree.tree ? null : loadAgentTree().then(function () { treeAt = Date.now(); });
    var states = Promise.all([tree, zGet('/agents/room?mem=0&books=1').then(function (d) { if (d && d.ok) { open = d.sessions || []; books = d.books || books; known = true; } }).catch(function () {})]).then(function () { looked = !!(Z.agentTree && Z.agentTree.tree); drawRooms(); drawCompany(); });
    // first look at a room: its thread is asked for beside the lists, not after them
    var first = reads().filter(function (m) { return !cache[m]; });
    if (first.length) Promise.all(first.map(pull)).then(draw);
    Promise.all([
      states, news(), reviews(),
      zGet('/approvals').then(function (d) { asks = (d && d.pending) || []; }).catch(function () {}),
    ]).then(function () { draw(); return Promise.all(reads().map(pull)); }).then(draw).finally(function () {
      loading = false;
      if (again) { again = false; refresh(); }
    });
  }

  /** Narrow screens: the panel is a drawer over the thread. */
  function drawer(on) { document.querySelector('.rm-grid').classList.toggle('d-rooms', on); }
  function pick(id) { cur = id; drawer(false); zRoomView.pane(); try { localStorage.setItem(KEY + '.cur', id); } catch (e) {} draw(); refresh(); }
  /** The company whole ('co'), with no talk beside it, or the talk alone ('chat'). */
  function look(v) { zRoomView.set(v); zCompany.show(v === 'co'); draw(); refresh(); }
  function tell(id, path) { zSay(zLive.url(id, path), '').catch(function () { return { ok: false }; }).then(function (r) { if (!r.ok && r.why !== 'idle') zToast(t('rm.noAns'), 'warn'); }); }

  /** The session leaves its terminal and goes on, the same talk, in a hidden window. */
  function tuck(v) {
    zConfirm({ title: t('rm.tuck'), body: t('rm.tuckQ').replace('{n}', v.name || v.repo), okLabel: t('rm.tuck'), onOk: function () {
      tucking = v.session; drawHead();
      zSay('/chat/window?session=' + encodeURIComponent(v.session) + '&on=0', '').catch(function () { return { ok: false }; }).then(function (r) {
        tucking = ''; zToast(t(r.ok ? 'rm.tuckOk' : r.why === 'busy' || r.why === 'draft' ? 'rm.tuckBusy' : 'rm.tuckNo'), r.ok ? '' : 'warn'); refresh();
      });
    } });
  }

  /** A session that runs hidden is closed for good; its talk stays and a line written here opens it again. */
  function end(v) {
    zConfirm({ title: t('rm.end'), body: t(v.state === 'working' ? 'rm.endWork' : 'rm.endQ').replace('{n}', v.name || v.repo), okLabel: t('rm.end'), onOk: function () {
      ending = v.session; drawHead();
      zSay(zLive.url(v.session, '/chat/end?session=' + encodeURIComponent(v.session)), '').catch(function () { return { ok: false }; }).then(function (r) {
        ending = ''; zToast(t(r.ok ? 'rm.endOk' : 'rm.endNo'), r.ok ? '' : 'warn'); refresh();
      });
    } });
  }

  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('.screen[data-s="chat"]')) return;
    var q = function (s) { return e.target.closest(s); }, b;
    if ((b = q('[data-rm]'))) return pick(b.dataset.rm);
    if ((b = q('[data-view]'))) return look(b.dataset.view);
    if (q('[data-close]')) return look('co');
    if (q('[data-side]')) return drawer();
    if (q('[data-more]')) { room().members.forEach(function (m) { tails[m] = MORE; }); zThread.older(); q('[data-more]').disabled = true; return refresh(); }
    if ((b = q('[data-at]'))) { drawer(false); if (room().members.length > 1) zSend.to(b.dataset.at); el('rmIn').focus(); return; }
    if ((b = q('[data-stop]'))) return tell(b.dataset.stop, '/chat/stop?session=' + encodeURIComponent(b.dataset.stop));
    if (q('#rmEnd')) { b = live(room().members[0]); return b && end(b); }
    if (q('#rmTerm')) { var v = live(room().members[0]); return v && !v.own ? tuck(v) : v && tell(v.session, '/chat/window?session=' + encodeURIComponent(v.session) + '&on=' + (v.shown ? 0 : 1)); }
  });
  // Esc closes the talk beside the company; asked first (capture), so a dialog or a popover above it still closes alone
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.querySelector('.screen.on[data-s="chat"] .rm-mid.co.open') && !document.querySelector('.dlg-back.on,.zpop:not([hidden])')) look('co');
  }, true);
  zAsk.start(refresh);
  zBox.start({ view: seat1, said: said, stop: function (id) { tell(id, '/chat/stop?session=' + encodeURIComponent(id)); } });
  zFiles.start(function () { var ms = room().members, s = ms.length === 1 && session(ms[0]); return s ? s.sessionId : ''; });
  /** Another session of the repo takes the place on screen: one just opened, or the one the person picked. */
  function took(repo, id) { delete chosen[repo]; delete tails[repo]; seat(repo, id, ''); draw(); refresh(); }
  zPast.start({
    repo: function () { var r = room(); return r.members.length === 1 && !r.p ? r.members[0] : ''; }, nameOf: nameOf, opened: took,
    now: function (repo) { var s = session(repo); return s && s.sessionId; },
    pick: function (repo, s) { chosen[repo] = s.sessionId; delete tails[repo]; cache[repo] = { session: s, thread: {}, mail: (cache[repo] || {}).mail }; draw(); refresh(); },
  });
  zSend.start({
    live: function () { var ms = room().members; return ms.length === 1 && live(ms[0]); }, members: function () { return room().members; }, session: session, known: function (m) { return !!cache[m]; }, nameOf: nameOf, draw: drawTalk, refresh: refresh,
    /** A line opened a new session: its talk takes the place of the closed one's. */
    moved: took,
  });
  return {
    people: people,
    /** The page is on screen: read now, then every tick until the person leaves it. */
    show: function () {
      clearInterval(timer);
      if (!cur) { try { cur = localStorage.getItem(KEY + '.cur'); } catch (e) {} }
      zRoomView.start();
      zCompany.show(zRoomView.co(), function (r) { pick(r === STEWARD ? 'steward' : (r[0] === '#' ? 'agent:' : 'repo:') + r); });
      draw(); // the rooms of last time at once; the lists and the thread fill in as they arrive
      zLive.start(moved);
      refresh();
      timer = setInterval(function () {
        if (!document.querySelector('.screen.on[data-s="chat"]')) { clearInterval(timer); timer = null; } else if (!document.hidden) { zLive.start(moved); refresh(); }
      }, TICK);
    },
  };
})();
