// What is read for the talks of the Chat page (plan/45 §3b). A talk is named by its repo (`zemory`), by repo@session where the repo has one more open,
// or by the id of an agent (`#…`, which has its runs and no talk). It shows one session: the open one, else the newest, or the one the person picked.
// An open one is read from the memory now and then, as its own record says at once what is new; a closed one when it moved. The letters of a repo are
// read again when one landed, which is asked once for all the rooms together.
var zTalks = (function () {
  'use strict';
  var TAIL = 60, TURNS = 3, MORE = 300, HOLD = 1000, REREAD = 30000, LOOK = 12000, MAIL = 300000; // messages read at first · lines of the person read back to · around a line or ahead of the first one · held at most · ms between two reads of an open talk, of a closed one, of the letters
  var X = null, cache = {}, chosen = {}, stands = {}, mail = {}, busy = {}, seen = ''; // busy = what is being read for a talk now · chosen = the session the person picked to read · stands = the one a talk of its own went on in
  function low(s) { return String(s || '').toLowerCase(); }
  function repo(m) { var i = m.indexOf('@'); return i > 0 ? m.slice(0, i) : m; }
  function own(m) { return stands[m] || (m.indexOf('@') > 0 ? m.slice(m.indexOf('@') + 1) : ''); }
  function session(m) { return cache[m] && cache[m].session; }
  /** What the screen of the session shows whose talk this is; nothing for a closed one. */
  function live(m) { var s = session(m); return s && zLive.view(s.sessionId); }
  /** The talk that shows this session, of those on the wall and those that wait for a place. */
  function showing(id) { return id ? X.all().filter(function (m) { var s = session(m); return s ? s.sessionId === id : own(m) === id; })[0] : undefined; }

  /** The talk goes on in this session, by its own record at once; what the memory holds of it comes after. */
  function seat(m, id, title) {
    if (m.indexOf('@') > 0) stands[m] = id;
    delete chosen[m]; cache[m] = { session: { sessionId: id, host: zLive.host(), title: title, messages: 0, endedAt: '' }, thread: {} };
  }
  /** A talk whose session closed goes on in the one its terminal opened after it; that of a repo else takes an open session nobody shows, one that was
   *  put away only where the person asks for the talk (`any`). */
  function sit(m, any) {
    var c = cache[m], v = live(m), free;
    if (v) { c.pid = v.far ? 0 : v.pid; delete chosen[m]; }
    if (v || m[0] === '#' || chosen[m]) return;
    free = zLive.of(repo(m)).filter(function (x) { return (!showing(x.session) && (any || !X.gone(x.session))) || (!c && own(m) === x.session); });
    v = (c && c.pid && free.filter(function (x) { return x.pid === c.pid; })[0]) || (own(m) ? !c && free.filter(function (x) { return x.session === own(m); })[0] : free[0]);
    if (v) seat(m, v.session, v.name);
  }

  /** The messages of the session a talk shows, put together with those it holds: the newest ones, or `from` = a message, those around it. The first time, and
   *  where more came than was read (`back`), as far as the last lines of the person: a turn of many steps else hides what they had asked. */
  function read(m, s, from, ahead, back) {
    var was = cache[m], far = !from && (back || !(was.thread.messages || []).length);
    var path = '/memory-session?id=' + encodeURIComponent(s.sessionId) + '&tail=' + (from ? MORE : TAIL) + '&letters=1' + (from ? '&from=' + from : '') + (far ? '&turns=' + TURNS : ''), at = zLive.url(s.sessionId, path);
    // the machine a talk lives on holds it first; out of reach, what the shared memory brought here is shown
    return zGet(at).then(function (x) { if (at === path) return x; if (x && x.messages) { x.far = true; return x; } return zGet(path); }).then(function (th) {
      var c = was, old = c.thread, got = th && th.messages, had, last, over;
      if (cache[m] !== was) return; // another session, or another part of it, came to be shown meanwhile
      // an answer with no message in it: a session whose first word has not come yet has no record, so it shows as empty, never as loading
      if (!got && th && typeof th === 'object' && !th.error && !from && !(old.messages || []).length) { c.thread = { messages: [], total: 0 }; c.read = Date.now(); return; }
      if (!got) return; // no answer: what is on screen stays
      had = !old.messages || !old.far !== !th.far ? [] : old.messages; last = had.length && had[had.length - 1].id;
      if (from) { th.rest = ahead ? old.rest : th.rest; th.total = ahead ? old.total : th.total; }
      else if (got.length && had.length && th.total - old.total >= got.length) { if (!far) return read(m, s, 0, false, true); had = []; } // more came than was read: the rows between are not here
      th.messages = !got.length ? had : had.filter(function (x) { return x.id < got[0].id; }).concat(got, had.filter(function (x) { return x.id > got[got.length - 1].id && x.id <= last; }));
      over = Math.max(0, th.messages.length - HOLD);
      if (over && ahead) { th.messages.length = HOLD; th.rest = (th.rest || 0) + over; c.part = true; } else th.messages.splice(0, over); // far back in a long talk its end is let go, not what was just asked for
      s = c.session; s.title = s.title || th.title; s.host = s.host || th.host; s.messages = Math.max(s.messages || 0, th.total || 0);
      c.thread = th; c.read = Date.now(); c.part = c.part && !!th.rest;
    });
  }
  /** A closed talk: which session of its repo it shows, and its messages when that one moved. */
  function look(m) {
    var was = cache[m], old = was || {}, want = chosen[m] || own(m);
    return zGet('/chat/sessions?repo=' + encodeURIComponent(repo(m))).then(function (d) {
      if (!d.sessions) throw d; // no list is no answer
      var all = d.sessions, here = all.filter(function (s) { return low(s.host) === low(d.host) && !s.run; }), names = X.names(repo(m)), s, sig;
      var free = here.filter(function (x) { var w = showing(x.sessionId); return !w || w === m; });
      function find(l, f) { return l.filter(f)[0]; }
      if (cache[m] !== was) return undefined; // a session came to be shown meanwhile: the next look is its own
      if (want) s = find(all, function (x) { return x.sessionId === want; }) || (old.session && old.session.sessionId === want ? old.session : { sessionId: want, messages: 0, endedAt: '' });
      else s = find(free, function (x) { return names.indexOf(x.title) >= 0; }) || free[0] || find(all, function (x) { return !x.run; });
      if (!s) { cache[m] = { none: true, asked: Date.now() }; return undefined; }
      s.newest = !here[0] || s.sessionId === here[0].sessionId; // letters that landed after its last word are shown in it, not in an older one
      sig = [s.messages, s.endedAt].join('|');
      if (!old.session || old.session.sessionId !== s.sessionId) cache[m] = old = { session: s, thread: {}, pid: old.pid };
      old.session = s; old.asked = Date.now();
      if (old.read && old.sig === sig && !zSend.owes(m)) return undefined;
      old.sig = sig;
      return read(m, s);
    });
  }
  /** The letters of a repo, both ways: read again once one landed, and now and then in any case. */
  function letters(r) {
    var k = zRoomText.key(r), b = mail[k] || (mail[k] = { at: 0, n: 0, list: [] });
    if (Date.now() - b.at < MAIL) return Promise.resolve();
    b.at = Date.now();
    return zGet('/mail/thread?repo=' + encodeURIComponent(r)).then(function (d) { b.list = (d && d.letters) || b.list; b.n++; X.came(); }).catch(function () { b.at = 0; });
  }
  /** Brings a talk up to date, asking once at a time; one that stands at an old line stays as it is. Its words are drawn when they are here, its letters when
   *  those are. No answer leaves what is on screen, the next tick asks again. */
  function pull(m) {
    var c = cache[m], post, owed, on;
    if (m[0] === '#') return Promise.resolve();
    post = letters(repo(m)); owed = zSend.owes(m); on = live(m);
    if ((c && c.part) || busy[m] === (c || busy)) return post;
    if (on ? c.read && !owed && Date.now() - c.read < REREAD : c && c.asked && !owed && Date.now() - c.asked < LOOK) return post;
    busy[m] = c || busy;
    return Promise.all([post, (on ? read(m, c.session) : look(m)).catch(function () {}).then(function () { delete busy[m]; X.came(); })]);
  }
  /** The letters that landed since the last look, at first those of a day: the repos they name have theirs read again, and the company plays them. */
  function news() {
    return zGet('/mail/thread?since=' + encodeURIComponent(seen || new Date(Date.now() - 864e5).toISOString())).then(function (d) {
      var l = (d && d.letters) || [], first = !seen;
      if (!l.length) return;
      seen = l[l.length - 1].at;
      if (!first) l.forEach(function (x) { [x.from, x.to].forEach(function (e) { var b = mail[zRoomText.key(e.repo)]; if (b) b.at = 0; }); });
      zCompany.mail(l, d.host);
    }).catch(function () {});
  }
  return {
    /** What the page gives: { all() = every talk on the wall or waiting for a place, names(repo) = the open sessions of a repo by name, gone(session) = was it put away?, came = something was read }. */
    start: function (x) { X = x; },
    repo: repo, own: own, session: session, live: live, showing: showing, seat: seat, sit: sit, pull: pull, news: news,
    /** What rooms-thread.js draws a talk from. */
    data: function (m) { var o = {}, c = cache[m]; if (c) c.mail = (mail[zRoomText.key(repo(m))] || {}).list; o[m] = c; return o; },
    /** Is there an answer, a talk or that there is none? */
    known: function (m) { var c = cache[m]; return !!c && !!(c.read || c.none); },
    /** Was its session read and found to hold no message yet? */
    empty: function (m) { var c = cache[m]; return !!(c && c.read && c.thread && !(c.thread.messages || []).length); },
    /** Another one than before: its words may have moved. */
    stamp: function (m) { var c = cache[m] || {}, s = c.session; return [s && s.sessionId, c.read, c.none, !!c.part, !!live(m), zLive.note(s), (mail[zRoomText.key(repo(m))] || {}).n].join('|'); },
    /** Does it stand at an old line, with later words not shown? */
    part: function (m) { return !!(cache[m] && cache[m].part); },
    /** The person picked this session to read. */
    pick: function (m, s) { chosen[m] = s.sessionId; cache[m] = { session: s, thread: {} }; },
    /** This session at one of its lines, with what stands around it; what came later is there again after end(m). */
    at: function (m, id, line) {
      var s = session(m), v = zLive.view(id);
      if (!v) chosen[m] = id;
      if (!s || s.sessionId !== id) s = { sessionId: id, host: v ? zLive.host() : '', title: v ? v.name : '', messages: 0, endedAt: '' };
      cache[m] = { session: s, thread: {}, part: true, pid: (cache[m] || {}).pid };
      return read(m, s, line);
    },
    /** Back at its last line. */
    end: function (m) { cache[m] = { session: session(m), thread: {}, pid: (cache[m] || {}).pid }; return pull(m); },
    /** Messages ahead of the first one held. */
    older: function (m) { var c = cache[m], l = (c && c.thread.messages) || []; if (!l.length) return Promise.resolve(); c.all = c.thread.total == null; return read(m, c.session, l[0].id, true); },
    /** Has the talk messages ahead of the first one shown? A machine of an older build does not count them. */
    more: function (m) {
      var c = cache[m], th = c && c.thread, l = th && th.messages;
      return !!l && l.length > 0 && (th.total == null ? !c.all && c.session.messages > l.length : th.total - (th.rest || 0) > l.length);
    },
  };
})();
