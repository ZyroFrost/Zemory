// The box of the Chat page: which talk it stands in and what is half written in the others, the way of a line - typed into the session itself, or a letter
// where that cannot be (the server decides, plan/45 §6c) - and what comes back when it did not go: always to the talk it was written in. Each line has a
// mark of its own, so one sent again after a broken link is not taken twice. A repo nobody has worked in yet gets its first session with the first line (§4a).
var zSend = (function () {
  'use strict';
  var X = null, line = zPasteBox('rmIn'), mine = [], sent = {}, given = {}; // given = the marks of the lines a terminal gave back
  var at = null, left = 0; // at = the talk the box stands in · left = when a line last went: a second click on it never stops the turn it began
  // for each talk: what stands in its box while the box is elsewhere, and the words of the terminal's box: with their marks · as they stand here untouched · as the person was shown them after a line was turned back
  var desks = {};
  function el(id) { return document.getElementById(id); }
  function desk(m) { return desks[m] || (desks[m] = { text: '', took: '', shown: '', told: '' }); }
  function words(m) { return m === at ? line.text() : desk(m).text; }
  function write(m, text) { if (m === at) line.put(text); else desk(m).text = text; }
  /** The session the files of a talk are kept for; '' where none can be sent. */
  function files(m) { var v = X.seat(m); return v && v.can ? v.session : ''; }
  /** All that stands in the box of a talk: its words, its files. */
  function whole(m) { return [words(m), zBox.held(files(m))].filter(Boolean).join(' '); }
  function mark() { return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, function (c) { return (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16); }); } // a letter keeps it as its id, which is a uuid
  function letters(s) { return String(s || '').replace(/[^\p{L}\p{N}]+/gu, ''); } // a screen breaks lines where it likes
  function piece(s) { return /\[(Pasted text|Image) #/.test(s || ''); } // a pasted piece stands as a mark at the terminal: it cannot be typed again

  function say(key, m) { return t(key).replace('{n}', X.nameOf(m)); }
  /** A line that did not go is given back to its own talk, not lost; the words left in the terminal's box come before it. */
  function back(m, text, draft) {
    var now = words(m);
    write(m, zBox.lift([draft, text, now === text ? '' : now].filter(Boolean).join(' '), files(m))); // its files stand beside the words again
  }
  function go(m, text, draft, open) {
    var p = { repo: m, role: 'user', body: zRoomText.plain(text), at: new Date().toISOString(), wait: 'chat.waiting', client: mark() }, id = '', lost = 'rm.fail';
    mine.push(p);
    (function start(left) {
      var s = zTalks.session(m), url;
      if (!s && !zTalks.known(m)) { if (left) setTimeout(function () { start(left - 1); }, 250); else done({ ok: false }); return; } // which session it goes to is still being asked
      s = s || {}; id = p.session = s.sessionId || ''; p.letter = !!id && !zLive.view(id);
      if (!id) { open = 'first'; lost = 'rs.fail'; zToast(t('rs.opening')); }
      url = '/mail/send?to=' + encodeURIComponent((s.host || zLive.host() || '-') + '/' + zTalks.repo(m)) + '&session=' + encodeURIComponent(id) + '&client=' + p.client + (draft ? '&draft=' + encodeURIComponent(draft) : '') + (open ? '&open=' + open : '');
      (function ask(left) {
        zSay(url, text).then(done, function () { if (left) setTimeout(function () { ask(left - 1); }, 1500); else done({ ok: false }); });
      })(3);
    })(60);
    function done(x) {
      if (x.ok) {
        p.letter = !x.live; p.went = Date.now();
        if (text[0] === '/' && x.live) { if (x.wait) p.told = true; else p.typed = true; } // a command becomes no message: once typed it is on its way no more
        if (x.session && x.session !== id) { p.session = x.session; X.moved(m, x.session); } // a new session took it
        X.refresh();
        return;
      }
      if (mine.indexOf(p) < 0) return; // the link broke on the way back: it stands in the talk
      mine.splice(mine.indexOf(p), 1);
      if (x.why === 'done') { // closed out: the person says where it goes on, there or in a new session
        back(m, text);
        var on = function (how) { return function () { if (whole(m) === text) { write(m, ''); zBox.empty(files(m)); } go(m, text, '', how); X.draw(m); }; };
        zConfirm({ title: t('rm.doneT'), body: say('rm.doneQ', m), okLabel: t('rm.doneGo'), onOk: on('resume'), altLabel: t('rm.doneOk'), onAlt: on('new') });
      } else {
        var told = desk(m).told = piece(x.draft) || x.more ? '' : x.draft || ''; // of a long text only the part the box shows is known
        back(m, text, told);
        var why = { asking: 'rm.w_ask', window: 'rm.w_win', ram: 'rs.ram' }[x.why] || (told ? 'rm.w_draft' : x.draft ? 'rm.w_paste' : lost);
        zToast(say(why, m) + (/fail$/.test(why) && x.error ? ': ' + x.error : ''), 'warn');
      }
      X.draw(m);
    }
  }
  /** The one button of the box, as VS Code has it: it sends what is written, and stops the turn while nothing is. */
  function face() {
    var v = zTalks.live(at), stop = !!v && v.state === 'working' && !el('rmIn').value.trim() && !zBox.held(files(at)) && Date.now() - left > 900, b = el('rmGo'), key = stop ? 'rm.stop' : 'chat.send';
    if (stop) b.dataset.stop = v.session; else delete b.dataset.stop;
    if (b.dataset.i18nAria === key) return;
    b.dataset.i18nAria = b.dataset.i18nTitle = key; b.innerHTML = ZICON[stop ? 'stop' : 'send']; b.title = t(key); b.setAttribute('aria-label', t(key));
  }
  function send() {
    var m = at, d = desk(m), text = whole(m), draft = d.took || d.told, w = zRoomText.sent(zRoomText.plain(text)).text;
    if (!text) return;
    line.put(''); zBox.empty(files(m)); d.took = d.shown = d.told = '';
    if (w) (sent[m] = sent[m] || []).push(w);
    go(m, text, draft);
    left = Date.now(); face(); setTimeout(face, 1000);
    X.sent(m);
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#rmGo')) send(); });
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'rmIn') face(); });
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.id === 'rmIn' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  });
  return {
    face: face,
    /** The box comes to this talk: what is written in it stays behind where it was written, what was left here is in it again. True when it came. */
    seat: function (m) {
      if (m === at) return false;
      if (at !== null) { desk(at).text = line.text(); line.put(desk(m).text); }
      at = m;
      return true;
    },
    /** What stands half written in a talk where the box is not: the person's own words, else those of the terminal's box. */
    half: function (m, v) { var d = desk(m), t = v && !piece(v.draft) && v.draft; return d.text && d.text !== d.took ? zRoomText.plain(d.text) : t || ''; },
    /** What went to this talk from here, oldest first: a long talk on screen may hold none of it. */
    sent: function (m) { return sent[m] || []; },
    /** What the page gives: { nameOf(m), seat(m) = the session a line goes to, moved(m, session) = a new session took it, sent(m), draw(m), refresh }. */
    start: function (x) { X = x; },
    /** The lines on their way, with those the machine tells of: they wait for the memory to open their session, or went and stand in no record yet. */
    mine: function (repoOf) {
      var held = {};
      zLive.waits().forEach(function (w) {
        held[w.client] = w.ram !== false;
        if (given[w.client] || mine.some(function (p) { return p.client === w.client; }) || !repoOf(w.session)) return;
        mine.push({ repo: repoOf(w.session), role: 'user', body: zRoomText.plain(w.text), at: new Date(w.at).toISOString(), client: w.client, session: w.session, went: w.at, told: true });
      });
      // one the machine told of and tells of no more was given back there, unless it has landed; a typed command goes with its session
      mine = mine.filter(function (p) { return p.typed ? !!repoOf(p.session) : !p.told || !zLive.on() || p.client in held || !!zLive.landed(p.client); });
      // a turn stopped at its start gives the line back to the terminal: nothing is on its way. In the second after it went the screen may be the one it was typed on
      mine = mine.filter(function (p) {
        var v = zLive.view(p.session), stays = !(v && v.draft) || letters(p.body) !== letters(zRoomText.plain(v.draft)) || !(Date.now() - p.went > 1000);
        if (!stays) given[p.client] = 1;
        return stays;
      });
      mine.forEach(function (p) { p.wait = held[p.client] ? 'rm.ram' : 'chat.waiting'; });
      return mine;
    },
    /** How many lines of this talk are on their way. */
    waits: function (m) { return mine.filter(function (p) { return p.repo === m; }).length; },
    /** Does it have a letter that is not read yet? Then its record is read on every tick. */
    owes: function (m) { return mine.some(function (p) { return p.repo === m && p.letter; }); },
    /** Words left unsent in the terminal's box stand in this one while it holds nothing else, and follow it; `v` = the live session that is read, if one is. */
    follow: function (v) {
      var d = v ? v.draft : '', k = desk(at);
      if (d == null) return; // our own hand is typing there
      d = piece(d) ? '' : d.trim();
      if (el('rmIn').value === k.shown && d !== k.took) { line.put(k.took = d); k.shown = el('rmIn').value; }
    },
    /** A command of the page's own buttons goes to the talk the box is in; what is being written stays. */
    say: function (text) { if (zTalks.session(at)) { go(at, text, ''); X.draw(at); } },
  };
})();
