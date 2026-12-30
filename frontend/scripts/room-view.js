// The two views of the Chat page (plan/45 §3): the company - the office of the agents, the chosen talk opens beside it - and the wall
// of talks. Which one is on, and whether that talk is open, is kept here; rooms.js asks before it reads or draws a talk.
var zRoomView = (function () {
  'use strict';
  var KEY = 'zemory.rooms.view', view = '', open = false, slim = null; // slim = is the window a phone's?
  function el(id) { return document.getElementById(id); }
  function co() { return view === 'co'; }
  function draw() {
    var m = el('rmMid').classList;
    m.toggle('card', co()); m.toggle('co', co()); m.toggle('open', open); // each talk on the wall is a card itself
    [].forEach.call(el('rmSeg').children, function (b) { var on = b.dataset.view === view; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  }
  /** The switch stands in the top bar; a phone has no room there: it heads the drawer of the rooms. */
  function seat() { if (slim.matches) el('rmHd').append(el('rmSeg')); else el('topSettings').before(el('rmSeg')); }
  return {
    co: co,
    /** Talks are on screen: they are read and drawn; else they are left alone. */
    reading: function () { return open || !co(); },
    /** The view of last time; the first time the company, on a narrow screen the talk. */
    start: function () {
      if (!slim) { slim = matchMedia('(max-width:600px)'); slim.addEventListener('change', seat); seat(); }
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
