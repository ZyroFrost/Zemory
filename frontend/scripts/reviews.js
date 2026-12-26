// The reviews of the changes of the laws (plan/46 §7), as the reviewer of the laws shows them: one read of GET /reviews for its room on the
// Chat page, what is walked through the company, and the rows beside the handoff runs of the Projects page.
var zReviews = (function () {
  'use strict';
  var DAY = 864e5, list = null, seen = {}, TONE = { waiting: 'dim', running: 'ok', returned: 'warn', noword: 'dim', aside: 'warn', asking: 'warn', passed: 'ok', merged: 'ok', undone: 'dim' };
  function esc(s) { return stdEsc(String(s == null ? '' : s)); }
  function word(r) { return t('rv.' + r.status); }
  /** What was given back is a paper on its way to the one who made the change; a change in force goes to everyone. */
  function ends(r) { return r.status === 'merged' ? '*' : r.status === 'returned' || r.status === 'noword' || r.status === 'aside' || r.status === 'asking' || r.status === 'undone' ? r.repo : ''; }

  /** Reads the ledger; no answer leaves what is known as it is. */
  function load() { return zGet('/reviews').then(function (d) { if (d && d.ok) list = d.reviews; }).catch(function () {}); }
  /** What happened since the last call, at first in the last day, oldest first: [{ from, to, at, text }], for the company to play. */
  function news() {
    var moved = [], reviewer = zCompanyPlan.REVIEWER;
    (list || []).forEach(function (r) {
      var to = ends(r), was = seen[r.id] || {};
      if (!was.in && Date.now() - Date.parse(r.createdAt) < DAY) moved.push({ from: r.repo, to: reviewer, at: r.createdAt, text: r.about });
      if (to && was.end !== r.status && Date.now() - Date.parse(r.endedAt) < DAY) moved.push({ from: reviewer, to: to, at: r.endedAt, text: word(r) + ': ' + (to === '*' ? r.about : r.reason || r.about) });
      seen[r.id] = { in: true, end: r.status };
    });
    return moved.sort(function (a, b) { return Date.parse(a.at) - Date.parse(b.at); });
  }
  function pill(r) { return '<span class="pill ' + (TONE[r.status] || 'dim') + '">' + esc(word(r)) + '</span>'; }
  function cost(r) { return r.tokens ? ' · ' + esc(t('rv.tok').replace('{n}', zN(r.tokens))) : ''; }

  return {
    load: load, news: news,
    all: function () { return list || []; },
    state: function () { return !list ? 'unknown' : list.some(function (r) { return r.status === 'running'; }) ? 'working' : 'idle'; },
    /** What is being read, else the last one that was; for the mouse over the reviewer. */
    last: function () { var r = (list || []).filter(function (x) { return x.status === 'running'; })[0] || (list || [])[0]; return r ? word(r) + ' · ' + r.about : t('rv.none'); },
    pill: pill, cost: cost,
    /** The reviewer's room: every review, the newest at the end like any talk - what changed, the person's words it stands on, the verdict, why. */
    html: function () {
      return (list || []).slice().reverse().map(function (r) {
        return '<div class="rm-m"><div class="rm-who">' + pill(r) + ' ' + arWhen(r.endedAt || r.createdAt) + cost(r) + '</div><div class="body">' + zRoomText.md(r.about) +
          (r.words ? '<div class="rm-q">' + esc(r.words) + '</div>' : '') + (r.reason ? zRoomText.md(r.reason) : '') + (r.hold ? zRoomText.md(r.hold) : '') + '</div></div>';
      }).join('') || '<div class="muted">' + esc(t(list ? 'rv.none' : 'chat.loading')) + '</div>';
    },
  };
})();
