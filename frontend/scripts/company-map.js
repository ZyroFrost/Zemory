// The ground plan of the company as the machines keep it (backend/src/modules/chat/company.ts): this page tells which rooms its tree makes, the machine
// seats everyone for good, and the answer holds the rooms of the other machines too, so that every machine draws the same ground.
var zCompanyMap = (function () {
  'use strict';
  var got = null, sent = '', failed = false, ORDER = ['waiting', 'stuck', 'working', 'background', 'idle'];
  function low(s) { return String(s || '').toLowerCase(); }

  /** Tells the rooms of this machine when they changed, and reads those of all. `people` = { id: name }. `unseen` = the company is not on
   *  screen: only a change is told, so that the other machines draw this one right before anybody opened its company here. */
  function load(teams, people, unseen) {
    var body = JSON.stringify({ teams: teams, people: people }), news = body !== sent && !navigator.webdriver; // a browser of a test settles nothing
    if (unseen && !news) return null;
    return fetch('/chat/company', news ? { method: 'POST', body: body } : {}).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) throw new Error('no plan');
      got = d; if (news) sent = body;
    }).catch(function () { failed = true; }); // the machine does not answer: the ground that was read stays, else the one this page works out
  }

  /** What a room is called: three have a word of the page, every other one the folder its repos live in. */
  function name(r, rooms) { return r.name === '*steward' ? t('rm.steward') : r.name === '*dept' ? t('ag.roleDept') : r.name === '*other' ? (rooms.length > 2 ? t('rm.other') : '') : r.name; }
  /** Everyone of another machine that told its rooms: how they are comes over the link, else from the shared memory (`told`, by id).
   *  The agents a repo declares are always there, as on their own page. */
  function there(m, told) {
    return Object.keys(m.people).map(function (id) {
      var k = low(m.host) + '/' + id, old = told[k] || {}, st = m.work && m.work.filter(function (w) { return low(w.repo) === id; }).map(function (w) { return w.state; });
      return { id: k, name: m.people[id], far: m.host, st: st ? ORDER.filter(function (s) { return st.indexOf(s) >= 0; })[0] || (id[0] === '#' ? 'idle' : 'off') : old.st || 'off', note: st ? '' : old.note || '' };
    });
  }

  /** Everyone on the ground and the machines in the order they are drawn: { people, machines: [{ host, name, rooms: [{ name, ids, cols, side }] }] }, an empty
   *  seat = ''. `mine` = the people of this page, `told` = those the shared memory knows on other machines, `teams` = the rooms of this page. null = not known yet. */
  function ground(mine, told, teams, steward) {
    if (!got && !failed) return null;
    var people = mine.slice(), by = {}, list = got ? got.machines : [{ host: '', rooms: [], people: {} }], me = got ? got.host : '';
    told.forEach(function (x) { by[x.id] = x; });
    var machines = list.map(function (m) {
      var own = m.host === me, rooms = m.rooms.length ? m.rooms : own ? teams : [], pre = own ? '' : low(m.host) + '/', here = own ? mine : there(m, by);
      if (!rooms.length) return null; // it told nothing: known from the memory alone, below
      if (!own) people = people.concat(here);
      here = here.map(function (x) { return x.id; });
      told = told.filter(function (x) { return low(x.far) !== low(m.host); });
      return { host: m.host, rooms: rooms.map(function (r) { return { name: name(r, rooms), cols: r.cols, side: r.side, ids: r.ids.map(function (id) { return id && here.indexOf(pre + id) >= 0 ? pre + id : ''; }) }; }) };
    });
    told.forEach(function (x) { // a machine that never told its rooms: the steward in the middle, everyone else in one room beside it
      var i = list.findIndex(function (m) { return low(m.host) === low(x.far); }), m;
      if (i < 0) { i = list.length; list = list.concat({ host: x.far }); }
      m = machines[i] = machines[i] || { host: x.far, rooms: [{ name: '', ids: [] }, { name: '', ids: [] }] };
      people.push(x); m.rooms[x.id === low(x.far) + '/' + steward ? 0 : 1].ids.push(x.id);
    });
    machines = machines.filter(Boolean);
    machines.forEach(function (m) {
      if (!m.rooms[0].ids.length) m.rooms[0].ids.push(m.rooms[1].ids.shift());
      m.rooms = m.rooms.filter(function (r, i) { return !i || r.ids.some(Boolean); });
      m.name = machines.length > 1 ? m.host : '';
    });
    return { people: people, machines: machines };
  }
  return { load: load, ground: ground };
})();
