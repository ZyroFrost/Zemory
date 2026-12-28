// What the box of the Chat page takes besides words (plan/45 §4a): a picture pasted, a file dropped or picked, kept by the machine and named in the
// line as @path; and what it suggests while a word is typed: the files of the repo after @, its commands and skills after / at the start.
var zBox = (function () {
  'use strict';
  var SHOWN = 8, MAX = 12 * 1024 * 1024, X = null, known = {}, list = [], at = 0, word = null, sending = 0;
  function el(id) { return document.getElementById(id); }
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  /** The one live session a line goes to; only that one can read a file of this machine. */
  function here() { var v = X && X.view(); return v && v.can ? v : null; }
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
  function draw() {
    var h = list.map(function (n, i) { return '<button class="ri-o" role="option" tabindex="-1" aria-selected="' + (i === at) + '" data-word="' + i + '"><b>' + esc(word.mark + n.name) + '</b>' + (n.note ? '<span class="muted">' + esc(n.note) + '</span>' : '') + '</button>'; }).join('');
    el('rmWords').innerHTML = h;
    el('rmWords').hidden = !h;
  }
  function shut() { if (word || list.length) { word = null; list = []; draw(); } }
  function look() {
    var v = here(), box = el('rmIn'), s = v && v.session;
    word = v ? asked(box.value, box.selectionStart) : null;
    if (!word) return shut();
    if (!known[s] || Date.now() - known[s].at > 60000) {
      var k = known[s] = known[s] || { files: [], commands: [] };
      k.at = Date.now();
      zGet(zLive.url(s, '/chat/words?session=' + encodeURIComponent(s))).then(function (r) {
        if (!r || !r.ok) { k.at = 0; return; } // asked again at the next key
        k.files = r.files.map(function (f) { return { name: f }; }); k.commands = r.commands;
        if (document.activeElement === box) look();
      }).catch(function () { k.at = 0; });
    }
    list = fit(word.mark === '@' ? known[s].files : known[s].commands, word.text); at = 0;
    draw();
  }
  function take(i) {
    var box = el('rmIn'), n = list[i], w = word;
    if (!n || !w) return;
    box.focus(); box.setSelectionRange(w.from, w.from + 1 + w.text.length);
    type(w.mark + (/\s/.test(n.name) ? '"' + n.name + '"' : n.name) + ' ');
    shut();
  }

  function give(files) {
    var v = here();
    if (!v) { zToast(t('rx.noHere'), 'warn'); return; }
    [].forEach.call(files, function (f) {
      if (f.size > MAX) { zToast(t('rx.big').replace('{n}', f.name), 'warn'); return; }
      sending++; el('rmClip').disabled = true;
      zSay('/chat/attach?name=' + encodeURIComponent(f.name || 'image.png'), f).then(function (r) {
        if (!r.ok) throw r;
        if (here() && here().session === v.session) { var b = el('rmIn'), p = /\s/.test(r.path) ? '@"' + r.path + '" ' : '@' + r.path + ' '; type((b.selectionStart && !/\s$/.test(b.value.slice(0, b.selectionStart)) ? ' ' : '') + p); shut(); }
      }).catch(function () { zToast(t('rx.fail').replace('{n}', f.name), 'warn'); }).finally(function () { if (!--sending) el('rmClip').disabled = false; });
    });
  }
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
    var b = e.target.closest && e.target.closest('[data-word]');
    if (b) { e.preventDefault(); take(Number(b.dataset.word)); } else if (word) shut();
  });
  document.addEventListener('click', function (e) {
    var q = function (s) { return e.target.closest && e.target.closest(s); }, b = el('rmIn');
    if (q('#rmClip')) el('rmFile').click();
    if (q('#rmSlash')) { b.focus(); if (b.value[0] !== '/') { b.setSelectionRange(0, 0); type('/'); } else look(); } // a command stands at the start of the line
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
  return { asked: asked, fit: fit, /** `x.view()` = the live session on screen, when it is one alone. */ start: function (x) { X = x; } };
})();
