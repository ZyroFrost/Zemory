// What the box of the Chat page takes besides words (plan/45 §4a): a picture pasted, a file dropped or picked, kept by the machine and named in the
// line as @path (a picture stands above the words, not its path); and what it suggests while a word is typed: the files of the repo after @, its commands and skills after / at the start.
var zBox = (function () {
  'use strict';
  var SHOWN = 50, MAX = 12 * 1024 * 1024, X = null, known = {}, list = [], at = 0, word = null, sending = 0, held = {}, drawn = '', was = '', back = { i: -1, text: '' };
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  /** The one live session a line goes to; only that one can read a file of this machine. */
  function here() { var v = X && X.view(); return v && v.can ? v : null; }
  function sid() { var v = here(); return v ? v.session : ''; }
  /** Files as tiles: a picture shows itself, any other its name; `off` = each can be taken out again. */
  function files(list, off) {
    return list && list.length ? (off ? '' : '<div class="atts">') + list.map(function (f, i) {
      var src = '/attachment?chat=' + encodeURIComponent(f.name), name = f.name.slice(9);
      return '<div class="att' + (f.pic ? '' : ' noimg') + '"' + (f.pic ? ' data-img="chat:' + esc(f.name) + '" data-cap="' + esc(name) + '"' : '') + ' title="' + esc(name) + '">' + (f.pic ? '<img alt="' + esc(name) + '" src="' + src + '">' : '<span>' + esc(name) + '</span>') +
        (off ? '<button class="icb" data-unpic="' + i + '" aria-label="' + esc(t('rx.drop')) + '" title="' + esc(t('rx.drop')) + '">' + ZICON.close + '</button>' : '') + '</div>';
    }).join('') + (off ? '' : '</div>') : '';
  }
  function show() { var h = files(held[sid()] || [], true); if (h !== drawn) el('rmPics').innerHTML = drawn = h; }
  function keep(list, s) { if (list.length) held[s] = (held[s] || []).concat(list.filter(function (f) { return !(held[s] || []).some(function (x) { return x.path === f.path; }); })); show(); }
  /** Text goes in as if typed, so the box keeps its marks of pasted pieces and its undo. */
  function type(text) { el('rmIn').focus(); document.execCommand('insertText', false, text); }

  /** The word under the cursor that asks for names: { mark, text, from }, or null. Pure. */
  function asked(text, cursor) {
    var m = /(^|\s)([@\/])([^\s@]*)$/.exec(text.slice(0, cursor));
    if (!m || (m[2] === '/' && m.index + m[1].length > 0)) return null;
    return { mark: m[2], text: m[3], from: cursor - m[3].length - 1 };
  }
  /** The names that fit best: the ones whose last part starts with the word, then those that hold it. Pure. */
  function fit(names, text) {
    var q = text.toLowerCase(), first = [], rest = [];
    names.forEach(function (n) {
      var s = n.name.toLowerCase(), last = s.slice(s.lastIndexOf('/') + 1);
      if (last.indexOf(q) === 0) first.push(n); else if (s.indexOf(q) >= 0) rest.push(n);
    });
    var short = function (a, b) { return a.name.length - b.name.length; };
    return first.sort(short).concat(rest.sort(short)).slice(0, SHOWN);
  }
  /** What a command of Claude Code itself does; a skill says it of itself. */
  function own(name) { var k = 'rx.c_' + name, s = t(k); return s === k ? '' : s; }
  function draw() {
    var h = list.map(function (n, i) { return '<button class="ri-o" role="option" tabindex="-1" aria-selected="' + (i === at) + '" data-word="' + i + '"><b>' + esc(word.mark + n.name) + '</b>' + (n.note || word.mark === '/' ? '<span class="muted">' + esc(n.note || own(n.name)) + '</span>' : '') + '</button>'; }).join('');
    if (!h && word && (known[sid()] || {}).asking) h = '<span class="muted ri-tip">' + esc(t('chat.loading')) + '</span>';
    el('rmWords').innerHTML = h;
    el('rmWords').hidden = !h;
    var on = el('rmWords').querySelector('[aria-selected="true"]');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function shut() { if (word || list.length) { word = null; list = []; draw(); } }
  /** The names of the repo of the session on screen, asked for at most once a minute; `then` runs when they came. */
  function names(s, then) {
    if (known[s] && Date.now() - known[s].at <= 60000) return;
    var k = known[s] = known[s] || { files: [], commands: [] };
    k.at = Date.now(); k.asking = true;
    zGet(zLive.url(s, '/chat/words?session=' + encodeURIComponent(s))).then(function (r) {
      k.asking = false;
      if (r && r.ok) { k.files = r.files.map(function (f) { return { name: f }; }); k.commands = r.commands; } else k.at = 0; // asked again at the next key
      then();
    }).catch(function () { k.at = 0; k.asking = false; then(); });
  }
  /** What the person sent before, one line further back or forth, while the box is empty or still shows such a line. */
  function recall(by) {
    var b = el('rmIn'), said = X.said(), i = b.value && b.value !== back.text ? null : (b.value ? back.i : -1) + by;
    if (i === null || i >= said.length || i < -1) return false;
    back = { i: i, text: i < 0 ? '' : said[i] };
    b.value = back.text; b.setSelectionRange(b.value.length, b.value.length); zSend.face();
    return true;
  }
  function look() {
    var v = here(), box = el('rmIn'), s = v && v.session;
    word = v ? asked(box.value, box.selectionStart) : null;
    if (!word) return shut();
    names(s, function () { if (document.activeElement === box) look(); else draw(); });
    list = fit(word.mark === '@' ? known[s].files : known[s].commands, word.text); at = 0;
    draw();
  }
  function take(i) {
    var box = el('rmIn'), n = list[i], w = word;
    if (!n || !w) return;
    if (n.act) { shut(); n.act(); return; }
    box.focus(); box.setSelectionRange(w.from, w.from + 1 + w.text.length);
    type(w.mark + (/\s/.test(n.name) ? '"' + n.name + '"' : n.name) + ' ');
    shut();
  }

  /** The + of the box, as the extension of VS Code has it: a file of this computer, or one of the repo named in the line. */
  function mention() { var b = el('rmIn'); b.focus(); type((b.selectionStart && !/\s$/.test(b.value.slice(0, b.selectionStart)) ? ' ' : '') + '@'); look(); }
  function menu() {
    var b = el('rmIn');
    word = { mark: '', text: '', from: 0 }; at = 0;
    list = [{ name: t('rx.attach'), note: t('rx.attachNote'), act: function () { el('rmFile').click(); } },
      { name: t('rx.mention'), note: t('rx.mentionNote'), act: mention }];
    b.focus(); draw();
  }

  function give(files) {
    var v = here();
    if (!v) { zToast(t('rx.noHere'), 'warn'); return; }
    [].forEach.call(files, function (f) {
      if (f.size > MAX) { zToast(t('rx.big').replace('{n}', f.name), 'warn'); return; }
      sending++; el('rmClip').disabled = true;
      zSay('/chat/attach?name=' + encodeURIComponent(f.name || 'image.png'), f).then(function (r) {
        if (!r.ok) throw r;
        keep(zRoomText.sent(at_(r.path)).files, v.session);
        if (sid() === v.session) shut(); else X.moved(); // its talk shows them where the box is not
      }).catch(function () { zToast(t('rx.fail').replace('{n}', f.name), 'warn'); }).finally(function () { if (!--sending) el('rmClip').disabled = false; });
    });
  }
  function at_(path) { return /\s/.test(path) ? '@"' + path + '"' : '@' + path; }
  /** The talk a file is held over; none where nobody writes. */
  function under(e) { return e.target.closest && e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], 'Files') >= 0 && e.target.closest('.rp:not(.ro)'); }
  function mark(p) { [].forEach.call(document.querySelectorAll('.rp'), function (x) { x.classList.toggle('drop', x === p); }); }

  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'rmIn') look(); });
  document.addEventListener('paste', function (e) {
    var f = e.target && e.target.id === 'rmIn' && e.clipboardData && e.clipboardData.files;
    if (f && f.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); give(f); }
  });
  document.addEventListener('dragover', function (e) { var p = under(e); if (p) { e.preventDefault(); mark(p); } });
  document.addEventListener('dragleave', function (e) { if (!e.relatedTarget || !e.relatedTarget.closest || !e.relatedTarget.closest('.rp')) mark(null); });
  document.addEventListener('drop', function (e) { var p = under(e); if (p) { e.preventDefault(); mark(null); X.choose(p.dataset.id); give(e.dataTransfer.files); } });
  document.addEventListener('change', function (e) { if (e.target && e.target.id === 'rmFile') { give(e.target.files); e.target.value = ''; } });
  document.addEventListener('mousedown', function (e) { // before the box loses the cursor
    was = word ? word.mark || '+' : '';
    var b = e.target.closest && e.target.closest('[data-word]');
    if (b) { e.preventDefault(); take(Number(b.dataset.word)); } else if (word) shut();
  });
  document.addEventListener('click', function (e) {
    var q = function (s) { return e.target.closest && e.target.closest(s); }, b = el('rmIn');
    if (q('[data-unpic]')) { held[sid()].splice(Number(q('[data-unpic]').dataset.unpic), 1); show(); b.focus(); return; }
    if (!q('#rmClip')) return;
    if (!here()) { zToast(t('rx.noLive'), 'warn'); return; }
    if (was !== '+') menu(); // a second press closes it
  });
  // asked first (capture): with names on show Enter takes one, it does not send
  document.addEventListener('keydown', function (e) {
    if (!e.target || e.target.id !== 'rmIn' || e.isComposing) return;
    var k = e.key, v;
    if (!list.length) {
      if ((k === 'ArrowUp' || k === 'ArrowDown') && !e.shiftKey && here() && recall(k === 'ArrowUp' ? 1 : -1)) e.preventDefault();
      else if (k === 'Escape' && (v = here()) && v.state === 'working' && !document.querySelector('.zpop:not([hidden]),.dlg-back.on,.rw.max')) { X.stop(v.session); e.preventDefault(); e.stopImmediatePropagation(); } // as at the terminal
      return;
    }
    if (k === 'ArrowDown' || k === 'ArrowUp') { at = (at + (k === 'ArrowDown' ? 1 : list.length - 1)) % list.length; draw(); }
    else if (k === 'Escape') shut();
    else if ((k === 'Tab' && !e.shiftKey) || (k === 'Enter' && !e.shiftKey && !(word.text === list[at].name))) take(at);
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  return { asked: asked, fit: fit, files: files, show: show, here: here, mention: mention, own: own,
    /** The commands and skills known now; `then` runs when more came. */
    commands: function (then) { var s = sid(); if (s) names(s, then); return (known[s] || {}).commands || []; },
    /** Puts words at the start of the line. */
    lead: function (text) { var b = el('rmIn'); b.focus(); b.setSelectionRange(0, 0); type(text); },
    /** The files that go with the next line to this session, as it names them. */
    held: function (s) { return (held[s] || []).map(function (f) { return at_(f.path); }).join(' '); },
    /** The same as pictures, for a talk the box is not in. */
    tiles: function (s) { return files(held[s]); },
    empty: function (s) { delete held[s]; show(); },
    /** A line given back to this session: its files stand above the box again, the words are returned. */
    lift: function (text, s) { var l = zRoomText.sent(text); if (!s) return text; keep(l.files, s); return l.text; },
    /** What the page gives: { view() = the session the box works for, said() = what was sent to it, newest first, stop(id), choose(m) = the box comes to this talk, moved() = something is to be drawn }. */
    start: function (x) { X = x; } };
})();
