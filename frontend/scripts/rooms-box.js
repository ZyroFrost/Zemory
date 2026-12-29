// What the box of the Chat page takes besides words (plan/45 §4a): a picture pasted, a file dropped or picked, kept by the machine and named in the
// line as @path (a picture stands above the words, not its path); and what it suggests while a word is typed: the files of the repo after @, its commands and skills after / at the start.
var zBox = (function () {
  'use strict';
  var SHOWN = 50, MAX = 12 * 1024 * 1024, X = null, known = {}, list = [], at = 0, word = null, sending = 0, held = {}, drawn = '', was = '';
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
  function keep(list) { var s = sid(); if (list.length) held[s] = (held[s] || []).concat(list.filter(function (f) { return !(held[s] || []).some(function (x) { return x.path === f.path; }); })); show(); }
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
  function look() {
    var v = here(), box = el('rmIn'), s = v && v.session;
    word = v ? asked(box.value, box.selectionStart) : null;
    if (!word) return shut();
    if (!known[s] || Date.now() - known[s].at > 60000) {
      var k = known[s] = known[s] || { files: [], commands: [] };
      k.at = Date.now(); k.asking = true;
      zGet(zLive.url(s, '/chat/words?session=' + encodeURIComponent(s))).then(function (r) {
        k.asking = false;
        if (!r || !r.ok) { k.at = 0; draw(); return; } // asked again at the next key
        k.files = r.files.map(function (f) { return { name: f }; }); k.commands = r.commands;
        if (document.activeElement === box) look();
      }).catch(function () { k.at = 0; k.asking = false; draw(); });
    }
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
  function menu() {
    var b = el('rmIn');
    word = { mark: '', text: '', from: 0 }; at = 0;
    list = [{ name: t('rx.attach'), note: t('rx.attachNote'), act: function () { el('rmFile').click(); } },
      { name: t('rx.mention'), note: t('rx.mentionNote'), act: function () { b.focus(); type((b.selectionStart && !/\s$/.test(b.value.slice(0, b.selectionStart)) ? ' ' : '') + '@'); look(); } }];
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
        var got = zRoomText.sent(at_(r.path)).files, s = v.session;
        if (sid() === s) { keep(got); shut(); } else held[s] = (held[s] || []).concat(got); // its room is not on screen now
      }).catch(function () { zToast(t('rx.fail').replace('{n}', f.name), 'warn'); }).finally(function () { if (!--sending) el('rmClip').disabled = false; });
    });
  }
  function at_(path) { return /\s/.test(path) ? '@"' + path + '"' : '@' + path; }
  function inside(e) { return e.target.closest && e.target.closest('#rmPane'); }
  function carries(e) { return e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }

  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'rmIn') look(); });
  document.addEventListener('paste', function (e) {
    var f = e.target && e.target.id === 'rmIn' && e.clipboardData && e.clipboardData.files;
    if (f && f.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); give(f); }
  });
  document.addEventListener('dragover', function (e) { if (inside(e) && carries(e)) { e.preventDefault(); el('rmPane').classList.add('drop'); } });
  document.addEventListener('dragleave', function (e) { if (!e.relatedTarget || !el('rmPane').contains(e.relatedTarget)) el('rmPane').classList.remove('drop'); });
  document.addEventListener('drop', function (e) { if (inside(e) && carries(e)) { e.preventDefault(); el('rmPane').classList.remove('drop'); give(e.dataTransfer.files); } });
  document.addEventListener('change', function (e) { if (e.target && e.target.id === 'rmFile') { give(e.target.files); e.target.value = ''; } });
  document.addEventListener('mousedown', function (e) { // before the box loses the cursor
    was = word ? word.mark || '+' : '';
    var b = e.target.closest && e.target.closest('[data-word]');
    if (b) { e.preventDefault(); take(Number(b.dataset.word)); } else if (word) shut();
  });
  document.addEventListener('click', function (e) {
    var q = function (s) { return e.target.closest && e.target.closest(s); }, b = el('rmIn');
    if (q('[data-unpic]')) { held[sid()].splice(Number(q('[data-unpic]').dataset.unpic), 1); show(); b.focus(); return; }
    if (!q('#rmClip,#rmSlash')) return;
    if (!here()) { zToast(t('rx.noLive'), 'warn'); return; }
    if (was === (q('#rmClip') ? '+' : '/')) return; // a second press closes it
    if (q('#rmClip')) menu(); else { b.focus(); if (b.value[0] !== '/') { b.setSelectionRange(0, 0); type('/'); } else look(); } // a command stands at the start of the line
  });
  // asked first (capture): with names on show Enter takes one, it does not send
  document.addEventListener('keydown', function (e) {
    if (!list.length || !e.target || e.target.id !== 'rmIn' || e.isComposing) return;
    var k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') { at = (at + (k === 'ArrowDown' ? 1 : list.length - 1)) % list.length; draw(); }
    else if (k === 'Escape') shut();
    else if (k === 'Tab' || (k === 'Enter' && !e.shiftKey && !(word.text === list[at].name))) take(at);
    else return;
    e.preventDefault(); e.stopPropagation();
  }, true);
  return { asked: asked, fit: fit, files: files, show: show,
    /** The files that go with the next line, as it names them. */
    held: function () { return (held[sid()] || []).map(function (f) { return at_(f.path); }).join(' '); },
    empty: function () { delete held[sid()]; show(); },
    /** A line given back: its files stand above the box again, the words are returned. */
    lift: function (text) { var s = zRoomText.sent(text); if (!here()) return text; keep(s.files); return s.text; },
    /** `x.view()` = the live session on screen, when it is one alone. */ start: function (x) { X = x; } };
})();
