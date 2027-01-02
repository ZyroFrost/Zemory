// Multi chat (plan/45): one page where the person talks to the agents of several repos. A room is one repo or one agent of the Projects page, the steward
// (Zemory) first; the person makes none. A talk shows one session: every open one has its own on the wall (§3b), a closed one where its room was pressed.
// Here: the rooms, their states, who has a talk, and what is pressed. Each part of the page is a file of its own: the wall (rooms-wall.js), what is read
// (rooms-read.js), one talk (rooms-pane.js), its words (rooms-thread.js), its questions (rooms-ask.js), the box (rooms-send.js), the search
// (rooms-find.js), what the live sessions show now (rooms-live.js). The same states feed the company view (company.js). The room of the reviewer of the
// laws holds no talk but its reviews (zReviews, plan/46 §7).
var zRooms = (function () {
  var STEWARD = 'zemory', REVIEWER = zCompanyPlan.REVIEWER, TICK = 4000;
  var open = [], books = {}, asks = [], known = false, looked = false, treeAt = 0; // what the lists told: the open sessions, is the work of a repo in its books, what is asked · did the sessions arrive, did the rooms · when the Projects tree was read
  var timer = null, due = 0, loading = false, again = false, filled = false, began = 0, seats = '', asked = {}, lastRooms = '', lastStrip = '', tucking = '', ending = '';
  var ORDER = ['waiting', 'stuck', 'working', 'background', 'idle', 'unknown']; // the strongest state first: what needs the person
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
  function nameOf(m) { var r = zTalks.repo(m), p = who(r); return p ? (p.a || p.n).name : r; }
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
    return ORDER.indexOf(st) < 0 || st === 'working' || st === 'unknown' ? 'idle' : st;
  }
  function strongest(states) { return ORDER.filter(function (s) { return states.indexOf(s) >= 0; })[0] || 'off'; }
  /** The questions of a talk: those of its session. The talk a repo is named by has those too that no talk on screen shows, so none is missed. */
  function asksOf(m) {
    var s = zTalks.session(m), r = zTalks.repo(m);
    return mineOf(questions(), r).filter(function (x) {
      var id = x.session || (/^screen:([^:]+):/.exec(x.id) || [])[1];
      return (s && id === s.sessionId) || (m === r && zWall.shown().indexOf(zTalks.showing(id)) < 0);
    });
  }
  /** The state of one talk: that of its own session; an agent, and a talk that has none yet, has that of its room. */
  function stateIn(m) {
    var s = zTalks.session(m), v = zTalks.live(m), r = zTalks.repo(m), o, st;
    if (m[0] === '#' || !s) return stateOf(r);
    if (asksOf(m).length) return 'waiting';
    o = mineOf(open, r).filter(function (x) { return v && !v.far ? x.pid === v.pid : x.name === s.title; })[0]; st = o ? o.state : '';
    if (!v) return st || (known ? 'off' : 'unknown');
    if (v.state === 'working' && st !== 'stuck') return 'working';
    return ORDER.indexOf(st) < 0 || st === 'working' || st === 'unknown' ? 'idle' : st;
  }
  function markOf(m, st) { var p = m[0] === '#' && who(m); return zMark((p && agNow(p.n, p.a).key) || zState(st)); }
  /** The repos in the order the person manages them: the ones asking or stuck, the other open ones by name, then the closed ones; the agents of a repo right
   *  under it. Held back until the open sessions are known, so a repo never jumps from one group to the other while the page loads. */
  function rooms() {
    var all = people(), rs = !looked ? [] : repos().filter(function (r) { return r !== STEWARD; }).map(function (r) {
      var st = stateOf(r);
      return { id: r, name: low(nameOf(r)), grp: st === 'off' ? 'off' : 'repo', rank: st === 'off' ? 2 : st === 'waiting' || st === 'stuck' ? 0 : 1 };
    }).sort(function (a, b) { return a.rank - b.rank || (a.name < b.name ? -1 : 1); });
    return [{ id: STEWARD, grp: 'top' }].concat(rs).reduce(function (l, r) {
      return l.concat(r, all.filter(function (p) { return p.a && low(p.n.name) === r.id; }).map(function (p) { return { id: p.id, grp: r.grp, a: true }; }));
    }, []);
  }
  /** At the end of the row of a repo: is its work in the books, whatever its session does now. */
  function booked(repo) { var p = who(repo); return p && !p.a ? zPast.mark(books[p.n.root]) : ''; }
  /** The panel: every room with its state, or what was searched for. On a narrow screen the top bar has a mark for each talk. */
  function drawRooms() {
    var on = zRoomView.reading() ? zWall.at() : '', last = 'top', h = zFind.html(), strip;
    if (h === null) h = rooms().map(function (r) {
      var st = stateOf(r.id), n = esc(nameOf(r.id)), sep = r.grp === last ? '' : '<div class="rm-sep" role="separator"></div>';
      var row = '<button class="rm-row" data-st="' + st + '" data-rm="' + esc(r.id) + '"' + (on && zTalks.repo(on) === r.id ? ' aria-current="true"' : '') + '>' + markOf(r.id, st) + '<span class="rm-name" title="' + n + '">' + n + '</span>' + booked(r.id) + '</button>';
      last = r.grp;
      return sep + (r.a ? '<div class="rm-in">' + row + '</div>' : row);
    }).join('');
    if (h !== lastRooms) el('rmRooms').innerHTML = lastRooms = h;
    strip = zWall.all().map(function (m) {
      var n = esc(nameOf(m));
      return '<button class="icb' + (m === on ? ' on' : '') + '" data-talk="' + esc(m) + '"' + (m === on ? ' aria-current="true"' : '') + ' aria-label="' + n + '" title="' + n + '">' + markOf(m, stateIn(m)) + '</button>';
    }).join('');
    if (strip !== lastStrip) el('rmStrip').innerHTML = lastStrip = strip;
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
    var asked = questions().concat(open), now = zCompanyMap.ground(people().map(function (p) {
      var r = p.id, q = mineOf(asked, r).filter(function (x) { return x.tool || x.summary || x.ask; })[0];
      if (p.a) return { id: r, name: nameOf(r), st: stateOf(r), note: r === REVIEWER ? zReviews.last() : agNow(p.n, p.a).word };
      return { id: r, name: nameOf(r), st: stateOf(r), q: q ? [q.tool, q.summary || q.ask].filter(Boolean).join(' · ') : '' };
    }), away(), teams(), STEWARD);
    if (now) zCompany.feed(now.people, now.machines, STEWARD, seen().map(zTalks.repo));
  }
  function teams() { return zCompanyPlan.teams(Z.agentTree.tree, people().map(function (p) { return p.id; }), STEWARD); }
  /** The rooms of the company, told and read; nothing is told before the tree is here. */
  function places() { return zRoomView.co() && looked ? zCompanyMap.load(teams(), people().reduce(function (o, p) { o[p.id] = nameOf(p.id); return o; }, {})) : null; }

  /** The talks that are on screen; none where the company is alone. */
  function seen() { return zRoomView.reading() ? zWall.shown() : []; }
  /** The session a line of this talk goes to: the live one, or a closed one of this machine, which the next line opens again. */
  function seatOf(m) {
    var v = zTalks.live(m), s = zTalks.session(m);
    return v || (m[0] !== '#' && s && zLive.on() && !zLive.away(s.host) ? { session: s.sessionId, can: true, state: 'off', asleep: true } : undefined);
  }
  /** Does this talk still run? One whose screen nobody reads is known by its room. */
  function runs(m) { var r = zTalks.repo(m); return !!zTalks.live(m) || (m === r && !zLive.of(r).length && stateOf(r) !== 'off'); }
  /** Every open session has a talk: the one its repo is named by where that is free, else one named after itself; not one the person put away. At the first
   *  look those that closed since the last visit leave the wall; later none leaves while it is watched. */
  function arrive() {
    var order;
    if (!looked || !known || !zLive.knows()) return;
    if (!filled) {
      began = began || Date.now();
      if (zLive.on() && !zLive.all().length && open.length && Date.now() - began < 8000) return; // a program that just started has seen no screen yet
      filled = true;
      if (!who(zTalks.repo(zWall.at()))) zWall.go(STEWARD);
      zWall.sift(runs);
    }
    order = rooms().map(function (r) { return r.id; });
    function rank(v) { return order.indexOf(low(v.repo)); }
    // of one repo's sessions the one that moved last takes the talk named after the repo: an older one opened beside it, never written to, waits in a talk of its own
    zLive.all().filter(function (v) { return rank(v) >= 0 && !zTalks.showing(v.session) && !zWall.gone(v.session); }).sort(function (a, b) { return rank(a) - rank(b) || (b.since || 0) - (a.since || 0); }).forEach(function (v) {
      var r = low(v.repo), m = zWall.all().indexOf(r) < 0 ? r : r + '@' + v.session;
      zTalks.seat(m, v.session, v.name); zWall.join([m]);
    });
    zWall.join(order.filter(function (r) { return r[0] !== '#' && !zLive.of(r).length && stateOf(r) !== 'off' && !zWall.gone(r); }));
  }
  /** The box stands in the talk that is written to and works for its session; then every talk on screen. `spoke` = the sessions whose words moved, true = any. */
  function panes(spoke, focus) {
    var at = zWall.at(), v = zTalks.live(at), s = seatOf(at);
    if (!zRoomView.reading() || !zWall.frame(at)) return;
    zPane.seat(at, focus); zSend.follow(v && v.far ? null : v); zInfo.show(s ? s.session : '', s); zBox.show(); zSend.face();
    zWall.shown().forEach(function (m) { var x = zTalks.session(m); zPane.draw(m, spoke === true || (!!spoke && !!x && spoke.indexOf(x.sessionId) >= 0)); });
  }
  function draw(spoke, focus) {
    zWall.all().forEach(function (m) { zTalks.sit(m); }); arrive();
    if (zRoomView.reading()) zWall.draw();
    zLive.read(seen().map(zTalks.session).filter(Boolean));
    drawRooms(); drawCompany(); panes(spoke, focus);
    seen().forEach(function (m) { // one that just came on screen is read at once, not at the next tick
      var s = zTalks.session(m), k = s ? s.sessionId : '-';
      if (m[0] !== '#' && !zTalks.known(m) && asked[m] !== k) { asked[m] = k; zTalks.pull(m); }
    });
  }
  function soon() { if (!due) due = setTimeout(function () { due = 0; draw(); }, 0); }
  /** The live sessions moved: only what that touches is drawn; when one came or went, the lists are asked again. */
  function moved(m) {
    var now = zLive.all().map(function (v) { return v.session; }).sort().join();
    (m.who ? draw : panes)(m.slips || m.spoke);
    if (now !== seats) { seats = now; refresh(); }
  }
  /** What the agents did, the reviewer of the laws among them: the lists of the Projects page; what became of a change is walked through the company. */
  function reviews() { return loadAgentRuns(true).then(function () { var m = zRoomView.co() ? zReviews.news() : []; if (m.length) zCompany.papers(m); }); }
  function refresh() {
    if (loading) { again = true; return; }
    loading = true;
    // the states go first and are drawn on their own: the cheapest answer, and the daemon serves one request at a time
    var tree = Date.now() - treeAt < 60000 && Z.agentTree && Z.agentTree.tree ? null : loadAgentTree().then(function () { treeAt = Date.now(); });
    var states = Promise.all([tree, zGet('/agents/room?mem=0&books=1').then(function (d) { if (d && d.ok) { open = d.sessions || []; books = d.books || books; known = true; } }).catch(function () {})]).then(function () { looked = !!(Z.agentTree && Z.agentTree.tree); draw(); return places(); });
    Promise.all([
      states, zTalks.news(), reviews(),
      zGet('/approvals').then(function (d) { asks = (d && d.pending) || []; }).catch(function () {}),
    ]).then(function () { draw(); return Promise.all(seen().map(zTalks.pull)); }).finally(function () {
      loading = false;
      if (again) { again = false; refresh(); }
    });
  }

  /** Narrow screens: the rooms are a drawer over the talks, on a phone with the menu of the app beside them. */
  function drawer(on) {
    var g = document.querySelector('.rm-grid'), yes = on === undefined ? !g.classList.contains('d-rooms') : on;
    g.classList.toggle('d-rooms', yes); document.querySelector('.app').classList.toggle('menu', yes); el('rmSide').setAttribute('aria-expanded', yes);
  }
  /** What is written next goes to this talk. */
  function choose(m, focus) { zWall.go(m); draw(undefined, focus); }
  /** This talk comes on screen and is chosen; the cursor goes with it, but for `quiet`, on a small screen, and where nobody writes. */
  function pick(m, quiet) { drawer(false); zRoomView.pane(); zTalks.sit(m, true); choose(m, !quiet && m[0] !== '#' && innerWidth > 900); refresh(); }
  /** The talk a room opens: the one that asks, else a live one - the one whose session moved last, one read and found empty last of all, the one written to
   *  on a tie; a live session with none gets it; else what stands there. */
  function best(r) {
    var l = zWall.all().filter(function (m) { return zTalks.repo(m) === r; }).sort(function (a, b) { return (b === zWall.at()) - (a === zWall.at()); }), v = zLive.of(r)[0];
    var live = l.filter(zTalks.live).sort(function (a, b) { return zTalks.empty(a) - zTalks.empty(b) || (zTalks.live(b).since || 0) - (zTalks.live(a).since || 0); });
    return l.filter(function (m) { return asksOf(m).length; })[0] || live[0] || (v && l.indexOf(r) >= 0 ? r + '@' + v.session : v ? r : l[0] || r);
  }
  /** The company whole ('co'), with no talk beside it, or the wall of talks ('chat'). */
  function look(v) { drawer(false); zRoomView.set(v); zWall.alone(v === 'co'); zCompany.show(v === 'co'); draw(); refresh(); }
  /** A line that was searched for: its talk, at that line. One of a repo that is not on this page is read in Recall. */
  function found(h) {
    var n = agFind(h.project) || (who(low(zProjName(h.project))) || {}).n, r = n && low(n.name);
    if (!r) { document.querySelector('[data-goto="recall:sess"]').click(); window.zOpenSession(h.sessionId); return; }
    goTo(zTalks.showing(h.sessionId) || (zTalks.live(r) ? r + '@' + h.sessionId : r), h.sessionId, h.id);
  }
  /** The talk at one line of a session. */
  function goTo(m, id, line) {
    var got = zTalks.at(m, id, line); pick(m, true);
    got.catch(function () {}).then(function () { draw(true); zPane.hit(m, line); });
  }
  /** A session just opened from a talk: beside one that still runs it has a talk of its own, else it takes the place of the closed one. */
  function took(m, id) {
    var has = zTalks.showing(id), to = has || (zTalks.live(m) ? zTalks.repo(m) + '@' + id : m);
    if (!has) zTalks.seat(to, id, '');
    pick(to);
  }
  function tell(id, path) { zSay(zLive.url(id, path), '').catch(function () { return { ok: false }; }).then(function (r) { if (!r.ok && r.why !== 'idle') zToast(t('rm.noAns'), 'warn'); }); }
  function stop(id) { tell(id, '/chat/stop?session=' + encodeURIComponent(id)); }
  /** The session leaves its terminal and goes on, the same talk, in a hidden window. */
  function tuck(v) {
    zConfirm({ title: t('rm.tuck'), body: t('rm.tuckQ').replace('{n}', v.name || v.repo), okLabel: t('rm.tuck'), onOk: function () {
      tucking = v.session; panes();
      zSay('/chat/window?session=' + encodeURIComponent(v.session) + '&on=0', '').catch(function () { return { ok: false }; }).then(function (r) {
        tucking = ''; zToast(t(r.ok ? 'rm.tuckOk' : r.why === 'busy' || r.why === 'draft' ? 'rm.tuckBusy' : 'rm.tuckNo'), r.ok ? '' : 'warn'); refresh();
      });
    } });
  }
  /** A session that runs hidden is closed for good; its talk stays and a line written here opens it again. */
  function end(v) {
    zConfirm({ title: t('rm.end'), body: t(v.state === 'working' ? 'rm.endWork' : 'rm.endQ').replace('{n}', v.name || v.repo), okLabel: t('rm.end'), onOk: function () {
      ending = v.session; panes();
      zSay(zLive.url(v.session, '/chat/end?session=' + encodeURIComponent(v.session)), '').catch(function () { return { ok: false }; }).then(function (r) {
        ending = ''; zToast(t(r.ok ? 'rm.endOk' : 'rm.endNo'), r.ok ? '' : 'warn'); refresh();
      });
    } });
  }

  /** What the buttons of a talk do. */
  var DO = {
    edits: function (m) { zFiles.open(zTalks.session(m).sessionId, true); }, files: function (m) { zFiles.open(zTalks.session(m).sessionId, false); }, said: zSaid.open, past: zPast.open, fresh: zPast.quick,
    term: function (m) { var v = zTalks.live(m); if (v && !v.own) tuck(v); else if (v) tell(v.session, '/chat/window?session=' + encodeURIComponent(v.session) + '&on=' + (v.shown ? 0 : 1)); },
    end: function (m) { var v = zTalks.live(m); if (v) end(v); },
    big: function (m) { zWall.big(m); draw(undefined, innerWidth > 900); },
    x: function (m) { if (zRoomView.co()) look('co'); else { zWall.drop(m); draw(); refresh(); } },
    tail: function (m) { zTalks.end(m).then(function () { draw(); zWall.end(m); }); },
  };
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('.screen[data-s="chat"],.topbar')) return;
    var q = function (s) { return e.target.closest(s); }, p = q('.rp'), m = p && p.dataset.id, d = q('[data-do]'), b;
    if ((b = q('[data-rm]'))) return pick(best(b.dataset.rm));
    if ((b = q('[data-talk]'))) return pick(b.dataset.talk, true);
    if ((b = q('[data-view]'))) return look(b.dataset.view);
    if (q('#rmSide')) return drawer();
    if ((b = q('[data-stop]'))) return stop(b.dataset.stop);
    if (!p) return;
    d = d ? d.dataset.do : '';
    if (d === 'write' || (m !== zWall.at() && !/^(x|big)$/.test(d) && !String(getSelection()))) choose(m, d === 'write');
    if ((b = q('.rp-menu'))) { b.hidden = true; p.querySelector('[data-zpop]').setAttribute('aria-expanded', 'false'); }
    if ((b = q('[data-more]'))) { b.disabled = true; zThread.older(p.querySelector('.chat-list')); zTalks.older(m).catch(function () {}).then(function () { b.disabled = false; draw(); }); }
    else if (DO[d]) DO[d](m);
  });
  // Esc: back from one talk to the wall, out of the search, or the talk beside the company closes. Asked first (capture), so a dialog or a popover above closes alone
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !document.querySelector('.screen.on[data-s="chat"]') || document.querySelector('.dlg-back.on,.zpop:not([hidden])')) return;
    if (zWall.max()) DO.big(zWall.at()); else if (!zFind.shut()) { if (zRoomView.co() && zRoomView.reading()) look('co'); else return; }
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  zTalks.start({ all: zWall.all, gone: zWall.gone, came: soon, names: function (r) { return mineOf(open, r).map(function (x) { return x.name; }); } });
  zPane.start({ nameOf: nameOf, state: stateIn, mark: markOf, asks: asksOf, seat: seatOf, busy: function (id) { return id === tucking || id === ending; },
    html: function (m) { var p = m[0] === '#' && who(m); return p ? function () { return m === REVIEWER ? zReviews.html() : arOf(p.n, p.a); } : undefined; } });
  zAsk.start(refresh); zFiles.start(function () { panes(); }); zFind.start({ draw: drawRooms, open: found });
  zSaid.start({ go: function (m, id, line) { if (!zPane.hit(m, line)) goTo(m, id, line); } }); // a line that is on the page is gone to, the talk stays live
  zBox.start({ view: function () { return seatOf(zWall.at()); }, stop: stop, choose: choose, moved: function () { panes(); }, said: function () {
    var m = zWall.at(), l = zThread.rows([m], zTalks.data(m), []).filter(function (x) { return x.role === 'user' && x.body; }).map(function (x) { return zRoomText.sent(x.body).text; });
    return l.concat(zSend.sent(m)).reverse().filter(function (x, i, a) { return x && a.indexOf(x) === i; });
  } });
  zPast.start({ nameOf: nameOf, opened: took, pick: function (m, s) { var has = zTalks.showing(s.sessionId); if (!has) zTalks.pick(m, s); pick(has || m, true); } });
  zSend.start({ nameOf: nameOf, seat: seatOf, moved: took, refresh: refresh, draw: function () { panes(true); },
    sent: function (m) { if (zTalks.part(m)) zTalks.end(m).then(soon); panes(true); zWall.end(m); } });
  return {
    people: people,
    /** The page is on screen: read now, then every tick until the person leaves it. */
    show: function () {
      clearInterval(timer);
      drawer(false); zRoomView.start();
      zWall.start({ first: STEWARD, make: zPane.make, state: stateIn, draw: function () { draw(); }, pick: function (m) { pick(m, true); }, big: DO.big,
        since: function (m) { var v = zTalks.live(m), s = zTalks.session(m); return v ? v.since : Date.parse(s && s.endedAt) || 0; },
        key: function (m) { var v = zTalks.live(m); return v ? v.session : m; } }); // put away: this session alone, or, closed, this talk
      zWall.alone(zRoomView.co());
      zCompany.show(zRoomView.co(), function (r) { if (who(r)) pick(best(r)); });
      draw(); // the talks of last time at once; the lists and the words fill in as they arrive
      zLive.start(moved);
      refresh();
      timer = setInterval(function () {
        if (!document.querySelector('.screen.on[data-s="chat"]')) { clearInterval(timer); timer = null; } else if (!document.hidden) { zLive.start(moved); refresh(); }
      }, TICK);
    },
  };
})();
