// The live sessions of this machine on the Chat page (plan/45 §6b): one question that waits, /chat/events, brings what each session's screen shows
// now and what was said in the talks on this page since the last answer. Both carry a number that only grows, so a broken line loses nothing and
// repeats nothing. Where nobody answers it (the switch is off, another system) the page goes on by letters and the record, as before.
/** What is seen of one machine's sessions: this one, or - `far` = its name - another paired one, asked over the live link (plan/45 §7a). */
function zEye(far) {
  'use strict';
  var KEEP = 1000, heard = false, on = false, met = false, knows = false, busy = false, boot = '', at = 0, from = {}, views = {}, said = {}, waits = [], want = [], cut = null, turn = 0, fails = 0, host = '', landed = {}, places = {}, placed = 0, told = function () {};
  function low(s) { return String(s || '').toLowerCase(); }
  function seen() { return !document.hidden && !!document.querySelector('.screen.on[data-s="chat"]'); }
  function all() { return on ? Object.keys(views).map(function (s) { return views[s]; }) : []; } // a broken line: what was seen is no longer true
  /** What the lists of the page depend on: who is there, in which state, asking what. The seconds of a turn are not in it. */
  function who() { return all().map(function (v) { return [v.session, v.state, v.own, v.shown, v.can, v.mode, JSON.stringify(v.ask || v.raw || '')].join(); }).sort().join('|'); }

  /** One answer taken in; what moved: `who` = the sessions, `said` = somebody spoke, `spoke` = whose words these are, `slips` = what is told of lines written on a page. */
  function take(r) {
    var was = who(), first = !on, spoke = Object.keys(r.msgs || {}), held = JSON.stringify(waits), since = placed;
    if (r.boot !== boot) { boot = r.boot; views = {}; } // another run of the program: its numbers start again; what was said stays
    (r.views || []).forEach(function (v) { v.far = far; views[v.session] = v; });
    (r.gone || []).forEach(function (s) { delete views[s]; });
    spoke.forEach(function (s) {
      var has = {}, l = said[s] || [];
      l.forEach(function (m) { has[m.uuid] = 1; });
      said[s] = l.concat(r.msgs[s].filter(function (m) { return !has[m.uuid]; })).slice(-KEEP);
    });
    want.forEach(function (s) { from[s] = r.n; });
    (r.landed || []).forEach(function (l) { // `page@<machine>`: typed on the page of another machine
      var p = /^page@(.+)$/.exec(l.place);
      l.seen = Date.now(); landed[l.client] = l; places[l.uuid] = { from: p ? 'page' : l.place, by: p ? p[1] : r.host || host, on: r.host || host };
    });
    placed = r.placed || placed;
    at = r.n; waits = r.waits || []; host = r.host || host; on = knows = true;
    return { who: first || who() !== was, said: spoke.length > 0, spoke: spoke, slips: (r.landed || []).length > 0 || placed !== since || JSON.stringify(waits) !== held };
  }
  function loop() {
    var mine = ++turn, stop = cut = new AbortController();
    var again = function (ms) { setTimeout(function () { if (mine === turn) { if (seen()) loop(); else busy = false; } }, ms); };
    fetch(url('/chat/events?wait=' + (on ? 20 : 2) + '&boot=' + boot + '&after=' + at + want.map(function (s) { return '&read=' + encodeURIComponent(s + ':' + (from[s] || 0)); }).join('')), { signal: stop.signal })
      .then(function (r) { return r.json(); }).then(function (r) {
        if (mine !== turn) return;
        met = !!r.linked;
        if (!r.ok) throw r;
        var m = take(r);
        fails = 0;
        again(30);
        told(m);
      }).catch(function (r) {
        if (mine !== turn) return;
        if (!(r && r.linked)) met = false;
        if ((r && r.off) || ++fails > 3) { // nobody there; what was seen is kept: the numbers go on from it
          var was = on || heard !== met || !knows;
          heard = met; on = false; knows = true; waits = [];
          if (was) told({ who: true, said: false });
        }
        again(r && r.off ? 15000 : 1500);
      });
  }
  /** A call that is answered where these sessions live. */
  function url(path) { return far ? '/chat/far?host=' + encodeURIComponent(far) + '&path=' + encodeURIComponent(path) : path; }
  function start() { if (!busy && seen() && (!far || want.length)) { busy = true; loop(); } }
  document.addEventListener('visibilitychange', start);
  return {
    take: take, url: url,
    /** Is this talk read here? */
    reads: function (session) { return want.indexOf(session) >= 0; },
    /** Asks while the page is on screen; `cb` hears what moved. */
    start: function (cb) { told = cb; start(); },
    on: function () { return on; },
    /** Is it known whether there are screens to read here, be it that there are none? */
    knows: function () { return knows; },
    /** Does that machine answer, whether or not it can show its screens? */
    met: function () { return met; },
    /** The talks on screen: what is said in them is asked for, from the end of their record on. A change is asked at once. */
    read: function (list) {
      if (list.length === want.length && list.every(function (s) { return want.indexOf(s) >= 0; })) return;
      want.forEach(function (s) { if (list.indexOf(s) < 0) { delete said[s]; delete from[s]; } });
      want = list.slice();
      if (busy) { cut.abort(); if (far && !want.length) { turn++; busy = on = false; } else loop(); } // another machine is asked only while one of its talks is on screen
    },
    view: function (session) { return on ? views[session] : undefined; },
    /** The open sessions of a repo: those that can be written into first, of these the one that moved last. */
    of: function (repo) { return all().filter(function (v) { return low(v.repo) === repo; }).sort(function (a, b) { return b.can - a.can || b.since - a.since; }); },
    /** The name of the machine they run on. */
    host: function () { return host; },
    all: all,
    /** What a talk said that its record in the memory does not hold (yet): `got` = the messages of that record, oldest first. */
    since: function (session, got) {
      var has = {}, first = got.length ? Date.parse(got[0].timestamp) : 0;
      got.forEach(function (m) { has[m.role + m.timestamp] = 1; });
      return (said[session] || []).filter(function (m) { return !has[m.role + m.timestamp] && !(m.at < first); });
    },
    /** The lines on their way: { client, session, text, at, ram }; `ram` = it waits for memory to open its session, else it went and no record holds it yet. */
    waits: function () { return waits; },
    /** The message a line of a page became in its session, by the line's mark: { uuid, at, seen = when this page was told }; nothing until it is found there. */
    landed: function (client) { return landed[client]; },
    /** Where a message was typed, when it was typed on a page: { from, by, on }. */
    place: function (uuid) { return places[uuid]; },
    /** Since when (ms) this machine keeps that: a later message with no place was typed at the terminal. 0 = not known. */
    placed: function () { return placed; },
    /** The questions on the screens: with the answers to pick from, or the whole screen where nobody knows what it asks. */
    asks: function () {
      return all().filter(function (v) { return v.ask || v.raw; }).map(function (v) {
        var a = v.ask || {}, l = a.lines || [];
        return { id: 'screen:' + v.session + ':' + (a.id || 'raw'), repo: v.repo, tool: l[0] || '', picks: a.picks, raw: !v.ask,
          summary: (v.ask ? l.slice(1) : v.raw).join('\n').replace(/\n\s*\n\s*\n+/g, '\n\n').replace(/^\n+|\s+$/g, '') };
      });
    },
  };
}
/** Every session the page knows: those of this machine, and the talks on screen that live on another one. A session's id is its own on every machine. */
var zLive = (function () {
  'use strict';
  var here = zEye(''), fars = {}, told = function () {};
  function low(s) { return String(s || '').toLowerCase(); }
  function eyes() { return [here].concat(Object.keys(fars).map(function (h) { return fars[h]; })); }
  function first(ask) { return eyes().reduce(function (got, e) { return got || ask(e); }, undefined); }
  function away(host) { return !!host && !!here.host() && low(host) !== low(here.host()); }
  function eye(session) { return eyes().filter(function (e) { return e.reads(session); })[0] || here; }
  return Object.assign({}, here, {
    start: function (cb) { told = cb; eyes().forEach(function (e) { e.start(cb); }); },
    /** The talks on screen: [{ sessionId, host }]. */
    read: function (list) {
      function ids(of) { return list.filter(of).map(function (s) { return s.sessionId; }); }
      list.forEach(function (s) { var h = low(s.host); if (away(h) && !fars[h]) fars[h] = zEye(s.host); });
      here.read(ids(function (s) { return !away(s.host); }));
      Object.keys(fars).forEach(function (h) { fars[h].read(ids(function (s) { return low(s.host) === h; })); fars[h].start(told); });
    },
    view: function (session) { return first(function (e) { return e.view(session); }); },
    since: function (session, got) { return eye(session).since(session, got); },
    landed: function (client) { return first(function (e) { return e.landed(client); }); },
    place: function (uuid) { return first(function (e) { return e.place(uuid); }); },
    placed: function (host) { var e = away(host) ? fars[low(host)] : here; return e ? e.placed() : 0; },
    asks: function () { return here.asks().concat(Object.keys(fars).reduce(function (l, h) { return l.concat(fars[h].asks().filter(function (x) { return fars[h].reads(x.id.split(':')[1]); })); }, [])); },
    /** Does this session live on another machine? */
    away: away,
    /** Is that machine answering now? */
    linked: function (host) { var e = fars[low(host)]; return !!e && e.met(); },
    /** A talk that lives on another machine: which one, or, while it is out of reach, how old what the shared memory holds of it is. */
    note: function (s) {
      if (!s || !away(s.host)) return '';
      return ' · ' + t(this.linked(s.host) ? 'rm.farOn' : 'rm.farOff').replace('{n}', s.host).replace('{t}', s.endedAt ? new Date(s.endedAt).toLocaleString() : '…');
    },
    /** Where a call about this session goes. */
    url: function (session, path) { return eye(session).url(path); },
  });
})();
