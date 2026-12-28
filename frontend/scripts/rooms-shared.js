// The rooms the person makes on the Chat page (plan/45 §7a): kept in the Global Memory, so every machine and phone shows the same ones. The browser holds
// the last list it saw, to draw at once, and the rooms it kept alone before they were shared, until the memory has taken them.
var zShared = (function () {
  'use strict';
  var OLD = 'zemory.rooms', SEEN = 'zemory.rooms.seen', turn = 0, sent = false, list = get(SEEN);
  function get(k) { try { var r = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(r) ? r : []; } catch (e) { return []; } }
  function put(k, v) { try { if (v.length) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch (e) {} }
  function took(rooms) { list = rooms; put(SEEN, rooms); }
  function forget(id) { put(OLD, get(OLD).filter(function (x) { return x.id !== id; })); }
  /** One change: true once the memory holds it. An answer asked for before it no longer counts. */
  function write(room, how) {
    var n = ++turn;
    return zSay('/chat/rooms', JSON.stringify(Object.assign({}, room, how))).catch(function () { return { ok: false }; }).then(function (r) {
      if (r.ok && n === turn) took(r.rooms);
      return !!r.ok;
    });
  }
  /** The rooms this browser kept alone go to the memory one after the other, once per load of the page; one it does not take stays here. */
  function move() {
    if (sent) return Promise.resolve();
    sent = true;
    return get(OLD).reduce(function (p, room) {
      return p.then(function () { return write(room, { moved: true }); }).then(function (ok) { if (ok) forget(room.id); });
    }, Promise.resolve());
  }
  return {
    list: function () { return list.concat(get(OLD).filter(function (o) { return !list.some(function (r) { return r.id === o.id; }); })); },
    read: function () {
      return move().then(function () {
        var n = turn;
        return zGet('/chat/rooms').then(function (r) { if (r && r.ok && n === turn) took(r.rooms); });
      }).catch(function () {}); // no answer: the rooms on screen stay
    },
    add: function (room) { return write(room); },
    drop: function (room) { return write(room, { gone: true }).then(function (ok) { if (ok) forget(room.id); return ok; }); },
  };
})();
