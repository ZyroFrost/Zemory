// The box of the Chat page: who a line is for, its way there - typed into the session itself, or a letter where that cannot be (the server decides,
// plan/45 §6c) - and what comes back when it did not go. Each line has a mark of its own, so one sent again after a broken link is not taken twice.
var zSend = (function () {
  'use strict';
  var X = null, line = zPasteBox('rmIn'), mine = [], sent = {};
  var left = 0; // when a line last went: a second click on it never stops the turn it began
  var took = '', told = ''; // the words of the terminal's box: as they stand here untouched · as the person was shown them after a line was turned back
  function el(id) { return document.getElementById(id); }
  function low(s) { return String(s || '').toLowerCase(); }
  function mark() { return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, function (c) { return (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16); }); } // a letter keeps it as its id, which is a uuid
  function letters(s) { return String(s || '').replace(/[^\p{L}\p{N}]+/gu, ''); } // a screen breaks lines where it likes
  function piece(s) { return /\[(Pasted text|Image) #/.test(s || ''); } // a pasted piece stands as a mark at the terminal: it cannot be typed again

  /** The members a line is for: the only member, or the ones it names. Pure, given the room's members. */
  function addressed(text, members) {
    if (members.length === 1) return members.slice();
    var at = (low(text).match(/(^|\s)@[^\s@,:;]+/g) || []).map(function (x) { return x.trim().slice(1).replace(/[.!?]+$/, ''); });
    if (at.indexOf('all') >= 0) return members.slice();
    return members.filter(function (m) { return at.some(function (a) { return a === m || a === m.replace(/^_+/, ''); }); });
  }
  function say(key, m) { return t(key).replace('{n}', X.nameOf(m)); }
  /** A line that did not go is given back, not lost; the words left in the terminal's box come before it. */
  function back(text, draft) {
    var now = line.text();
    line.put(zBox.lift([draft, text, now === text ? '' : now].filter(Boolean).join(' '))); // its files stand beside the words again
  }
  function go(m, text, draft, open) {
    var s = X.session(m), p = { repo: m, role: 'user', body: zRoomText.plain(text), at: new Date().toISOString(), wait: 'chat.waiting', client: mark(), session: s.sessionId, letter: !zLive.view(s.sessionId) };
    var url = '/mail/send?to=' + encodeURIComponent((s.host || '') + '/' + m) + '&session=' + encodeURIComponent(s.sessionId) + '&client=' + p.client + (draft ? '&draft=' + encodeURIComponent(draft) : '') + (open ? '&open=' + open : '');
    mine.push(p);
    (function ask(left) {
      zSay(url, text).then(done, function () { if (left) setTimeout(function () { ask(left - 1); }, 1500); else done({ ok: false }); });
    })(3);
    function done(x) {
      if (x.ok) {
        p.letter = !x.live;
        if (x.session && x.session !== s.sessionId) X.moved(m, x.session); // a new session took it
        X.refresh();
        return;
      }
      mine.splice(mine.indexOf(p), 1);
      if (x.why === 'done') { // closed out: the person says where it goes on, there or in a new session
        back(text);
        var on = function (how) { return function () { if ([line.text(), zBox.held()].filter(Boolean).join(' ') === text) { line.put(''); zBox.empty(); } go(m, text, '', how); X.draw(); }; };
        zConfirm({ title: t('rm.doneT'), body: say('rm.doneQ', m), okLabel: t('rm.doneGo'), onOk: on('resume'), altLabel: t('rm.doneOk'), onAlt: on('new') });
      } else {
        told = piece(x.draft) ? '' : x.draft || '';
        back(text, told);
        zToast(x.why === 'asking' ? say('rm.w_ask', m) : told ? say('rm.w_draft', m) : x.draft ? say('rm.w_paste', m) : say('rm.fail', m) + (x.error ? ': ' + x.error : ''), 'warn');
      }
      X.draw();
    }
  }
  /** The one button of the box, as VS Code has it: it sends what is written, and stops the turn while nothing is. */
  function face() {
    var v = X.live(), stop = !!v && v.state === 'working' && !el('rmIn').value.trim() && !zBox.held() && Date.now() - left > 900, b = el('rmGo'), key = stop ? 'rm.stop' : 'chat.send';
    if (stop) b.dataset.stop = v.session; else delete b.dataset.stop;
    if (b.dataset.i18nAria === key) return;
    b.dataset.i18nAria = b.dataset.i18nTitle = key; b.innerHTML = ZICON[stop ? 'stop' : 'send']; b.title = t(key); b.setAttribute('aria-label', t(key));
  }
  function send() {
    var text = [line.text(), zBox.held()].filter(Boolean).join(' '), members = X.members(), draft = took || told;
    if (!text) return;
    var to = addressed(zRoomText.plain(text), members), lost = to.filter(function (m) { return !X.session(m); });
    if (!to.length) { zToast(t('rm.noOne'), 'warn'); return; }
    if (lost.length) { zToast(t('rm.noSess').replace('{n}', lost.map(X.nameOf).join(', ')), 'warn'); return; }
    line.put(''); zBox.empty(); took = told = '';
    to.forEach(function (m) { var w = zRoomText.sent(zRoomText.plain(text)).text; if (w) (sent[m] = sent[m] || []).push(w); go(m, text, draft); });
    left = Date.now(); face(); setTimeout(face, 1000);
    X.draw();
    el('rmList').scrollTop = el('rmList').scrollHeight;
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#rmGo')) send(); });
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'rmIn') face(); });
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.id === 'rmIn' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  });
  return {
    addressed: addressed,
    face: face,
    /** What went to this repo from here, oldest first: a long talk on screen may hold none of it. */
    sent: function (repo) { return sent[repo] || []; },
    /** What the page gives: { live() = the session on screen, members(), session(repo), nameOf, moved(repo, session), draw, refresh }. */
    start: function (x) { X = x; },
    /** The lines on their way, with those the machine holds until it has the memory to open their session. */
    mine: function (repoOf) {
      var held = {};
      zLive.waits().forEach(function (w) {
        held[w.client] = 1;
        if (mine.some(function (p) { return p.client === w.client; }) || !repoOf(w.session)) return;
        mine.push({ repo: repoOf(w.session), role: 'user', body: zRoomText.plain(w.text), at: new Date(w.at).toISOString(), client: w.client, session: w.session });
      });
      mine.forEach(function (p) { p.wait = held[p.client] ? 'rm.ram' : 'chat.waiting'; });
      return mine;
    },
    /** Does this repo have a letter that is not read yet? Then its record is read on every tick. */
    owes: function (repo) { return mine.some(function (p) { return p.repo === repo && p.letter; }); },
    /** Words left unsent in the terminal's box stand in this one while it holds nothing else, and follow it; `v` = the live session that is read, if one is. */
    follow: function (v) {
      var d = v ? v.draft : '';
      if (d == null) return; // our own hand is typing there
      if (d) mine = mine.filter(function (p) { return p.session !== v.session || letters(p.body) !== letters(d); }); // a turn stopped at its start gives the line back: nothing is on its way
      d = piece(d) ? '' : d.trim();
      if (el('rmIn').value === took && d !== took) line.put(took = d);
    },
    /** A command of the page's own buttons goes to the one session on screen; what is being written stays. */
    say: function (text) { var m = X.members(); if (m.length === 1 && X.session(m[0])) { go(m[0], text, ''); X.draw(); } },
    /** The next line starts with who it is for. */
    to: function (repo) { line.put('@' + repo + ' ' + line.text()); },
  };
})();
