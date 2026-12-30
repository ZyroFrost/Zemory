// The words of a talk (Chat page): what its session's record in the memory holds, what the live session said since, the letters between the agents and
// the person's own lines on their way, merged by time. Only the rows that changed are drawn again: a selection, an open fold and the place read stay.
var zThread = (function () {
  'use strict';
  var SHOWN = 400, STEP = 50, steps = {};
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function time(x) { return Date.parse(x) || 0; }
  function flat(s) { return String(s).replace(/\s+/g, ' ').trim(); }
  function when(iso) {
    var d = new Date(iso), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return isNaN(d) ? '' : p(d.getHours()) + ':' + p(d.getMinutes()) + ' ' + p(d.getDate()) + '/' + p(d.getMonth() + 1);
  }
  /** Where a message of the person was typed: { from: 'page' | 'phone:<name>' | 'terminal' | 'letter', by, on }; nothing when that is not known. */
  function placeOf(m, c, slips) {
    var p = zLive.place(m.uuid) || slips[m.uuid], here = zLive.placed(c.session.host);
    if (p || !m.uuid) return p;
    return here && time(m.timestamp) > here ? { from: 'terminal' } : undefined;
  }
  function lines(repo, c) {
    var out = [], open = [], slips = {}, got, end, from, to, own;
    if (!c || !c.session) return out;
    got = (c.thread && c.thread.messages) || [];
    own = ((c.thread && c.thread.letters) || []).reduce(function (o, l) { return o.concat(l.id, flat(zRoomText.plain(l.body))); }, []); // these have their row below, also once they are typed in
    ((c.thread && c.thread.places) || []).forEach(function (p) { slips[p.placed] = p; });
    if (!c.part) got = got.concat(zLive.since(c.session.sessionId, got)); // a part of the talk, round an older line, ends where it was cut
    end = got.reduce(function (n, m) { return Math.max(n, time(m.timestamp)); }, c.part ? 0 : time(c.session.endedAt));
    got.forEach(function (m) {
      var w = zRoomText.read(m);
      if (w && (w.body || (m.atts && m.atts.length)) && !(w.id && !w.from && (own.indexOf(w.id) >= 0 || own.indexOf(flat(w.body)) >= 0))) out.push({ repo: repo, role: w.from ? 'peer' : m.role, from: w.from, id: w.id, body: w.body, at: m.timestamp, atts: m.atts, uuid: m.uuid, mid: m.id, place: m.role !== 'user' || w.from ? undefined : w.id ? { from: 'letter' } : placeOf(m, c, slips) });
      var u = zRoomText.tools(m);
      if (u && u.calls) out.push({ repo: repo, role: 'steps', body: '', at: m.timestamp, steps: u.calls.map(function (s, i) { s.key = repo + m.timestamp + i; steps[s.key] = s; open.push(s); return s; }) });
      else if (u && open.length) open.shift().out = u.out; // the results come in the order of the calls
    });
    // the mailbox gives every letter of the repo: the talk takes those of its own time, from the first row on screen to the session's last word;
    // an open session and the repo's newest one take what landed since as well
    from = got.reduce(function (n, m) { return Math.min(n, time(m.timestamp) || n); }, Infinity);
    if (from === Infinity) from = time(c.session.startedAt) || Infinity;
    to = !c.part && (c.session.newest || zLive.view(c.session.sessionId)) ? Infinity : end;
    (c.mail || []).forEach(function (l) { var w = zRoomText.letter(l), at = w && time(w.at); if (w && at >= from && at <= to) out.push({ repo: repo, role: 'peer', from: w.from, toName: w.to, id: w.id, body: w.body, at: w.at }); });
    // what the person wrote to it by letter, none from before the first row; newer than the session's last word: not read yet
    ((c.thread && c.thread.letters) || []).forEach(function (l) {
      var at = time(l.timestamp);
      if (!got.length || (at >= from && !(c.part && at > end))) out.push({ repo: repo, role: 'user', body: zRoomText.plain(l.body), at: l.timestamp, place: { from: 'letter' }, wait: at > end && waits(c) });
    });
    return out;
  }
  /** What a line on its way waits for: its session, or the machine that session lives on. */
  function waits(c) { var h = c && c.session && c.session.host; return zLive.away(h) && !zLive.linked(h) ? t('rm.waitFar').replace('{n}', h) : t('chat.waiting'); }
  /** Has this line of the page its own row among `all`? One typed into the session is known by the message it became, whatever its words; a letter
   *  has no such mark and is known by its words. */
  function arrived(p, all) {
    var l = zLive.landed(p.client);
    if (l) return Date.now() - l.seen > 60000 || all.some(function (x) { return x.uuid === l.uuid; }); // a long talk may not show its row any more
    return p.letter && all.some(function (x) { return x.repo === p.repo && x.role === 'user' && flat(x.body) === flat(p.body) && time(x.at) >= time(p.at) - 60000; });
  }
  /** The rows of a talk: `cache` = its name -> { session, thread, mail, part }, `mine` = the lines on their way, which leave that list once the record
   *  has them; `whole` = none is left out for their number. */
  function rows(members, cache, mine, whole) {
    var all = [], out = [], ids = {};
    members.forEach(function (m) { all = all.concat(lines(m, cache[m])); });
    for (var i = mine.length - 1; i >= 0; i--) if (arrived(mine[i], all)) mine.splice(i, 1);
    all = all.concat(mine.filter(function (p) { return members.indexOf(p.repo) >= 0; }).map(function (p) { return Object.assign({}, p, { wait: p.typed ? '' : p.wait === 'rm.ram' ? t(p.wait) : waits(cache[p.repo]) }); }));
    all.sort(function (a, b) { return time(a.at) - time(b.at); });
    all.forEach(function (x) {
      if (x.id) { if (ids[x.id]) return; ids[x.id] = 1; } // a letter between two members of the room is shown once
      var prev = out[out.length - 1];
      if (x.role === 'steps' && prev && prev.role === 'steps' && prev.repo === x.repo) { prev.steps = prev.steps.concat(x.steps); return; }
      // one line written to several members is shown once, with everyone it went to
      var twin = x.role === 'user' && out.slice(-8).filter(function (y) { return y.role === 'user' && y.body === x.body && y.to.indexOf(x.repo) < 0 && Math.abs(time(y.at) - time(x.at)) < 60000; })[0];
      if (twin) { twin.to.push(x.repo); twin.wait = twin.wait || x.wait; twin.place = twin.place || x.place; return; }
      out.push({ role: x.role, from: x.from, toName: x.toName, steps: x.steps, body: x.body, at: x.at, atts: x.atts, repo: x.repo, to: [x.repo], wait: x.wait, place: x.place, mid: x.mid });
    });
    return whole ? out : out.slice(Math.ceil(Math.max(0, out.length - SHOWN) / STEP) * STEP); // cut in steps, so the first row stays the same row for a while
  }
  var PLACE = { page: 'web', phone: 'phone', terminal: 'term', letter: 'mail' };
  /** Where a line was typed, as a picture; a device other than this machine by its name too. In the tip the whole of it, with the machine that holds the session. */
  function placed(p) {
    var phone = /^phone:(.*)$/.exec(p.from), key = phone ? 'phone' : p.from, by = (phone ? phone[1] : p.by) || '';
    return zTip(PLACE[key], t('rm.p_' + key).replace('{n}', by).trim() + (p.on && (phone || p.by !== p.on) ? ' → ' + p.on : '')) + (phone || (by && by.toLowerCase() !== String(zLive.host()).toLowerCase()) ? esc(by) : '');
  }
  var FILE = /^(Read|Edit|Write|MultiEdit|NotebookEdit)$/;
  /** What went wrong in a step, in a few words; '' when it went well. Pure. */
  function wrong(out) {
    var m = /^\s*Exit code (\d+)/.exec(out);
    if (m) return m[1] === '0' ? '' : t('rm.exit').replace('{n}', m[1]);
    return /^\s*(<tool_use_error>|Error:|\w+:\S+ hook (error|blocking))/.test(out) ? t('rm.err') : '';
  }
  /** One step on the line of time: a dot that says how it went, the tool, what it did, and at the right that it printed something, or went wrong. */
  function step(s) {
    var end = s.out == null ? '' : s.out.replace(/\s+$/, ''), bad = wrong(end), p = FILE.test(s.name) ? s.what.split(/[\\/]/) : null, last = p && p.pop();
    return '<details class="rm-step ' + (s.out == null ? '' : bad ? 'bad' : 'ok') + '" data-step="' + esc(s.key) + '"><summary><span class="rm-tn">' + esc(s.name.replace(/^mcp__/, '').replace(/__/g, ' · ')) + '</span>' +
      '<span class="rm-tw">' + (p ? '<b class="f">' + esc(last) + '</b> ' + esc(p.slice(-2).join('/')) : '<b>' + esc(s.what) + '</b>') + '</span>' +
      (bad ? zTip('close', bad, 'bad') : end && !p ? '<span class="rm-n" title="' + esc(t('rm.lines').replace('{n}', zN(end.split('\n').length))) + '"></span>' : '') + '</summary></details>';
  }
  function copier() { return '<button class="icb" data-copy aria-label="' + esc(t('rm.copy')) + '" title="' + esc(t('rm.copy')) + '">' + ZICON.copy + '</button>'; }
  function box(code) { return '<div class="rm-code">' + copier() + code + '</div>'; }
  /** `ends` = the last words of a turn: what can be copied and when it was said stand under them. */
  function html(x, many, nameOf, ends) {
    var name = many ? '<div class="rm-who"><b>' + esc(nameOf(x.repo)) + '</b></div>' : '';
    if (x.role === 'steps') return '<div class="rm-steps">' + name + x.steps.map(step).join('') + '</div>';
    var mine = x.role === 'user', s = mine ? zRoomText.sent(x.body) : { text: x.body, files: [] };
    var body = '<div class="body">' + zRoomText.md(s.text).replace(/<pre>[\s\S]*?<\/pre>/g, box) + (x.atts && x.atts.length ? attHtml(x.atts) : zBox.files(s.files)) + '</div>';
    if (x.from) return '<div class="rm-m peer"><div class="rm-who"><b>' + esc(x.from) + ' → ' + esc(x.toName || nameOf(x.repo)) + '</b> · ' + when(x.at) + '</div>' + body + '</div>';
    if (!mine) return '<div class="rm-m">' + name + body + (ends ? '<div class="rm-foot">' + copier() + '<span>' + when(x.at) + '</span></div>' : '') + '</div>';
    return '<div class="rm-mine"' + (x.mid ? ' data-mid="' + x.mid + '"' : '') + '><div class="rm-m mine">' + body + '</div><div class="rm-from">' + [many && x.to.map(nameOf).map(esc).join(', '), when(x.at)].filter(Boolean).join(' · ') + (x.place ? placed(x.place) : '') + (x.wait ? zTip('clock', x.wait) : '') + '</div></div>';
  }
  // what a step ran and printed is drawn when it is opened: a long talk holds hundreds of them
  document.addEventListener('toggle', function (e) {
    var d = e.target, s = d.dataset && steps[d.dataset.step], old;
    if (!s || !d.open) return;
    if ((old = d.querySelector('.rm-io'))) old.remove();
    d.insertAdjacentHTML('beforeend', '<div class="rm-io">' + [s.full, s.out == null ? t('rm.noOut') : s.out].filter(Boolean).map(function (c) { return box('<pre class="code">' + esc(c) + '</pre>'); }).join('') + '</div>');
  }, true);
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-copy]'), of = b && (b.closest('.rm-code') || b.closest('.rm-m')), from = of && of.querySelector('pre,.body');
    if (b && of && !of.matches('.rm-code')) from = of.querySelector('.body');
    if (!from) return;
    (navigator.clipboard ? navigator.clipboard.writeText(from.innerText) : Promise.reject()).then(function () {
      b.innerHTML = ZICON.done; setTimeout(function () { b.innerHTML = ZICON.copy; }, 1200);
    }).catch(function () { zToast(t('rm.noCopy'), 'warn'); });
  });
  function key(d, i) { return d.dataset.step || i; }
  return {
    rows: rows, when: when,
    /** Older messages were asked for: the place read stays when they land above it, and no row leaves for their number. */
    older: function (box) { box.whole = box.grew = true; },
    /** Into `box`: `r` = the talk { id, members, html = what an agent has instead of words }, `none` = what an empty one says, `more` = there are older messages. */
    draw: function (box, r, cache, mine, nameOf, none, more) {
      var fresh = box.talk !== r.id, last = fresh ? [] : box.rows, same = 0, parts, top, down, open = {}, stay, i;
      if (fresh) box.whole = box.grew = false;
      parts = r.html ? [r.html()] : rows(r.members, cache, mine, box.whole).map(function (x, i, l) { return html(x, r.members.length > 1, nameOf, !l[i + 1] || l[i + 1].role === 'user'); });
      if (!parts.length) parts = ['<div class="muted">' + esc(none) + '</div>'];
      if (more) parts.unshift('<button class="icb rm-more" data-more aria-label="' + esc(t('rm.more')) + '" title="' + esc(t('rm.more')) + '">' + ZICON.up + '</button>');
      box.talk = r.id; box.rows = parts;
      while (same < parts.length && parts[same] === last[same]) same++;
      if (same === parts.length && same === last.length) return;
      top = box.scrollTop; down = box.scrollHeight - top - box.clientHeight < 80;
      for (i = 1; box.grew && i < last.length && !stay; i++) if (parts.indexOf(last[i]) >= 0) stay = { row: last[i], y: box.children[i].offsetTop }; // a row that is in both tells how far the rest moved down
      [].forEach.call(box.querySelectorAll('details'), function (d, i) { if (d.open) open[key(d, i)] = 1; });
      if (!same) box.innerHTML = ''; else while (box.children.length > same) box.lastElementChild.remove();
      box.insertAdjacentHTML('beforeend', parts.slice(same).join(''));
      if (!fresh) [].forEach.call(box.querySelectorAll('details'), function (d, i) { if (open[key(d, i)]) d.open = true; });
      if (stay) { box.scrollTop = top + box.children[parts.indexOf(stay.row)].offsetTop - stay.y; box.grew = false; } else if (fresh || down) box.scrollTop = box.scrollHeight;
    },
  };
})();
