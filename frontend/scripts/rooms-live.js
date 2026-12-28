// The live sessions of this machine on the Chat page (plan/45 §6b): one question that waits, /chat/events, brings what each session's screen shows
// now and what was said in the talks on this page since the last answer. Both carry a number that only grows, so a broken line loses nothing and
// repeats nothing. Where nobody answers it (the switch is off, another system) the page goes on by letters and the record, as before.
var zLive = (function () {
  'use strict';
  var KEEP = 1000, on = false, busy = false, boot = '', at = 0, from = {}, views = {}, said = {}, waits = [], want = [], cut = null, turn = 0, fails = 0, host = '', landed = {}, places = {}, placed = 0, told = function () {};
  function low(s) { return String(s || '').toLowerCase(); }
  function seen() { return !document.hidden && !!document.querySelector('.screen.on[data-s="chat"]'); }
  function all() { return on ? Object.keys(views).map(function (s) { return views[s]; }) : []; } // a broken line: what was seen is no longer true
  /** What the lists of the page depend on: who is there, in which state, asking what. The seconds of a turn are not in it. */
  function who() { return all().map(function (v) { return [v.session, v.state, v.own, v.shown, v.can, v.mode, JSON.stringify(v.ask || v.raw || '')].join(); }).sort().join('|'); }

  /** One answer taken in; what moved: `who` = the sessions, `said` = somebody spoke. */
  function take(r) {
    var was = who(), first = !on, spoke = Object.keys(r.msgs || {});
    if (r.boot !== boot) { boot = r.boot; views = {}; } // another run of the program: its numbers start again; what was said stays
    (r.views || []).forEach(function (v) { views[v.session] = v; });
    (r.gone || []).forEach(function (s) { delete views[s]; });
    spoke.forEach(function (s) {
      var has = {}, l = said[s] || [];
      l.forEach(function (m) { has[m.uuid] = 1; });
      said[s] = l.concat(r.msgs[s].filter(function (m) { return !has[m.uuid]; })).slice(-KEEP);
    });
    want.forEach(function (s) { from[s] = r.n; });
    (r.landed || []).forEach(function (l) { landed[l.client] = l; places[l.uuid] = { from: l.place, by: r.host || host, on: r.host || host }; });
    placed = r.placed || placed;
    at = r.n; waits = r.waits || []; host = r.host || host; on = true;
    return { who: first || who() !== was, said: spoke.length > 0 };
  }
  function loop() {
    var mine = ++turn, stop = cut = new AbortController();
    var again = function (ms) { setTimeout(function () { if (mine === turn) { if (seen()) loop(); else busy = false; } }, ms); };
    fetch('/chat/events?wait=' + (on ? 20 : 2) + '&boot=' + boot + '&after=' + at + want.map(function (s) { return '&read=' + encodeURIComponent(s + ':' + (from[s] || 0)); }).join(''), { signal: stop.signal })
      .then(function (r) { return r.json(); }).then(function (r) {
        if (mine !== turn) return;
        if (!r.ok) throw r;
        var m = take(r);
        fails = 0;
        again(30);
        told(m);
      }).catch(function (r) {
        if (mine !== turn) return;
        if ((r && r.off) || ++fails > 3) { // nobody there; what was seen is kept: the numbers go on from it
          var was = on;
          on = false; waits = [];
          if (was) told({ who: true, said: false });
        }
        again(r && r.off ? 15000 : 1500);
      });
  }
  function start() { if (!busy && seen()) { busy = true; loop(); } }
  document.addEventListener('visibilitychange', start);
  return {
    take: take,
    /** Asks while the page is on screen; `cb` hears what moved. */
    start: function (cb) { told = cb; start(); },
    on: function () { return on; },
    /** The talks on screen: what is said in them is asked for, from the end of their record on. A change is asked at once. */
    read: function (list) {
      if (list.length === want.length && list.every(function (s) { return want.indexOf(s) >= 0; })) return;
      want.forEach(function (s) { if (list.indexOf(s) < 0) { delete said[s]; delete from[s]; } });
      want = list.slice();
      if (busy) { cut.abort(); loop(); }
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
    /** The lines that wait for memory to open their session: { client, session, text, at }. */
    waits: function () { return waits; },
    /** The message a line of a page became in its session, by the line's mark: { uuid, at }; nothing until it is found there. */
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
})();
