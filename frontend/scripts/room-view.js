// The two views of the Chat page's main panel (plan/45 §3): the company - the office of the agents, the talk opens beside it - and
// the talk alone. Which one is on, and whether the talk is open, is kept here; rooms.js asks before it reads or draws a talk.
var zRoomView = (function () {
  'use strict';
  var KEY = 'zemory.rooms.view', view = '', open = false;
  function el(id) { return document.getElementById(id); }
  function co() { return view === 'co'; }
  function draw() {
    el('rmMid').classList.toggle('co', co()); el('rmMid').classList.toggle('open', open);
    // one bar with the room's name and what can be done to it: on top of the talk when that is a pane, else in the head of the card
    if (co()) el('rmPane').prepend(el('rmBar')); else el('rmSeg').before(el('rmBar'));
    [].forEach.call(el('rmSeg').children, function (b) { var on = b.dataset.view === view; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  }
  return {
    co: co,
    /** The talk of the current room is on screen: it is read and drawn; else it is left alone. */
    reading: function () { return open || !co(); },
    /** The view of last time; the first time the company, on a narrow screen the talk. */
    start: function () {
      if (!view) try { view = localStorage.getItem(KEY); } catch (e) {}
      if (view !== 'co' && view !== 'chat') view = matchMedia('(max-width:900px)').matches ? 'chat' : 'co';
      draw();
    },
    /** Turns to a view; the company comes whole, with no talk beside it. */
    set: function (v) { view = v; open = false; try { localStorage.setItem(KEY, v); } catch (e) {} draw(); },
    /** The talk opens beside the company. */
    pane: function () { open = true; draw(); },
  };
})();
