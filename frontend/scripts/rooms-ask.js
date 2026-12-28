// The questions that wait for the person in a room (Chat page): a permission asked through the hook, answered by a yes or a no, and what stands on the
// screen of a live session - its own answers to pick from and Esc, or, on a screen nobody knows, that screen and the keys to press.
var zAsk = (function () {
  'use strict';
  var KEYS = [['up', '↑'], ['down', '↓'], ['left', '←'], ['right', '→'], ['space', 'Space'], ['tab', 'Tab'], ['enter', 'Enter'], ['esc', 'Esc']], last = '', done = function () {};
  function esc(s) { return stdEsc(String(s == null ? '' : s)).replace(/"/g, '&quot;'); }
  function button(attr, text) { return '<button class="btn sm" ' + attr + '>' + text + '</button>'; }
  function field(attr, label) { return '<input class="tin" ' + attr + ' placeholder="' + esc(label) + '" aria-label="' + esc(label) + '">'; }

  /** The answers of one question, each as the terminal lists it; one that wants words has a field of its own. */
  function picks(x) {
    return '<div class="chat-qp">' + x.picks.map(function (p, i) {
      var b = button('data-pick="' + i + '"', (p.tick == null ? '' : p.tick ? '☑ ' : '☐ ') + '<span>' + esc(p.label) + (p.desc ? '<small>' + esc(p.desc) + '</small>' : '') + '</span>');
      return /^type something/i.test(p.label) ? '<div class="chat-qa">' + field('data-say="' + i + '"', t('rm.say')) + b + '</div>' : b;
    }).join('') + '</div>';
  }
  function card(x, name) {
    return '<div class="chat-q" data-q="' + esc(x.id) + '"><div class="chat-qh">⚠ ' + esc(t(x.picks || x.raw ? 'ag.ss_waiting' : 'chat.need')) + ' · ' + esc(name) + (x.tool ? ' · ' + esc(x.tool) : '') + '</div>' +
      (x.summary ? '<pre class="chat-qs">' + esc(x.summary) + '</pre>' : '') +
      (x.picks ? picks(x) : '') + '<div class="chat-qa">' + (x.picks || x.raw ? KEYS.slice(x.raw ? 0 : -1).map(function (k) { return button('data-key="' + k[0] + '"', k[1]); }).join('')
        : field('data-note', t('chat.note')) + button('data-allow="1"', esc(t('chat.allow'))) + button('data-allow="0"', esc(t('chat.deny')))) + '</div></div>';
  }
  function key(i) { return i.closest('[data-q]').dataset.q + '|' + (i.dataset.say || ''); }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#rmAsk [data-allow],#rmAsk [data-pick],#rmAsk [data-key]');
    if (!b) return;
    var c = b.closest('[data-q]'), d = b.dataset, say = c.querySelector(d.pick ? '[data-say="' + d.pick + '"]' : '[data-note]');
    if (d.pick && say && !say.value.trim()) { say.focus(); return; }
    c.classList.add('off');
    zSay(zLive.url(c.dataset.q.split(':')[1], '/approval/answer?id=' + encodeURIComponent(c.dataset.q) + (d.allow ? '&allow=' + d.allow : d.pick ? '&pick=' + d.pick : '&key=' + d.key)), say ? say.value : '')
      .catch(function () { return { ok: false }; }).then(function (r) {
        setTimeout(function () { c.classList.remove('off'); }, r.ok ? 600 : 0); // answered: the card leaves with the question
        if (!r.ok) zToast(t('rm.noAns'), 'warn');
        done();
      });
  });
  return {
    /** `after` runs when an answer was given. */
    start: function (after) { done = after; },
    draw: function (box, list, nameOf) {
      var h = list.map(function (x) { return card(x, nameOf(x)); }).join('');
      if (h === last) return;
      var kept = {}, a = document.activeElement, at = a && a.tagName === 'INPUT' && box.contains(a) ? key(a) : null, caret = at === null ? 0 : a.selectionStart;
      [].forEach.call(box.querySelectorAll('input'), function (i) { kept[key(i)] = i.value; });
      box.innerHTML = last = h;
      [].forEach.call(box.querySelectorAll('input'), function (i) { // words being typed outlive a question that came or a mark that moved
        if (kept[key(i)]) i.value = kept[key(i)];
        if (key(i) === at) { i.focus(); i.setSelectionRange(caret, caret); }
      });
    },
  };
})();
