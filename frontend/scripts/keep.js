// What the page keeps for the person: theme, open screen, widths, order, folds, the wall of talks. It lies in the settings of the machine
// (backend/src/config/page-settings.ts), which serves the page with all of it inside (`zKept`), so reading one waits for nothing.
// The browser's own storage serves a page that came without it, and a browser a program drives: its clicks are not the person's choices.
var zKeep = (function () {
  'use strict';
  var OURS = /^(zemory\.|ri\.|co\.view$|zProjOrder$)/, K = window.zKept && !navigator.webdriver ? window.zKept : null, V = K && K.values, wait = {}, take = null, timer = 0, busy = false;
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function local(what, k, v) { try { return localStorage[what](k, v); } catch (e) { return null; } } // a browser that keeps nothing: it holds for this visit
  function later(ms) { if (!timer) timer = setTimeout(send, ms); }
  /** Sends what changed since the last time, all of it at once; what did not arrive goes again with the next. */
  function send() {
    clearTimeout(timer); timer = 0;
    if (busy || (!take && !Object.keys(wait).length)) return;
    var set = wait, body = JSON.stringify(take ? { set: set, take: take } : { set: set });
    wait = {}; busy = true;
    // `keepalive`: a page that closes at this moment still gets it out; a browser takes at most 64 KB that way
    fetch('/page/settings', { method: 'POST', body: body, keepalive: body.length < 20000 }).then(function (r) { return r.json(); }).then(function (r) {
      busy = false;
      if (r.ok) take = null; else console.error('zemory: the settings of the page were not kept: ' + r.error);
      if (Object.keys(wait).length) later(200);
    }).catch(function () {
      busy = false;
      for (var k in set) if (!has(wait, k)) wait[k] = set[k];
      later(5000);
    });
  }
  function put(k, v) {
    if (!K) return void (v === null ? local('removeItem', k) : local('setItem', k, v));
    if (v === null ? !has(V, k) : V[k] === v) return;
    if (v === null) delete V[k]; else V[k] = v;
    wait[k] = v; later(200);
  }
  if (K) {
    // The first time: what this browser kept before is taken along, and stays where it lies.
    if (!K.taken) try {
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (OURS.test(k) && !has(V, k)) { take = take || {}; V[k] = take[k] = localStorage.getItem(k); } }
    } catch (e) { /* a browser that kept nothing */ }
    if (take) later(0);
    addEventListener('pagehide', function () { busy = false; send(); });
  }
  return {
    /** The text kept under this name, null when there is none. */
    get: function (k) { return K ? (has(V, k) ? V[k] : null) : local('getItem', k); },
    set: function (k, v) { put(k, String(v)); },
    drop: function (k) { put(k, null); },
  };
})();
