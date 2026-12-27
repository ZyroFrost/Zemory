#!/usr/bin/env node
// heartbeat.mjs - Rule_Gate_102_HeartbeatEveryRun: a long or background run reports to the session on a set beat.
//
//   run:   node heartbeat.mjs --every <s> --stall <s> --label <name> --expect <s> --basis "<what they were measured from>" [--red <regex>] [--kill-on-stall] -- <command...>
//          runs the command, passes its output through, and writes to <state>/heartbeat/<label>.beat one line per beat:
//          START · HEARTBEAT (alive, elapsed, cpu, quiet, last line) · STALL ALARM (no output and no cpu for --stall s) · DONE exit=<n>.
//          RED (v18: the first output line that says a failure, told while the run goes on; --red sets the pattern) · OVERDUE (past
//          1.5 times --expect, again at each doubling): a run that is alive but failing or far too slow is news as well.
//          v20: a run a session started ends itself at one hour (DONE exit=over-an-hour) unless --asked "<the person's words>" says they
//          asked for a longer one; a run no session owns (a scheduled task of a repo) is left alone.
//   stop:  node heartbeat.mjs --stop <label>   ends the run with its tree and writes DONE exit=stopped: a stop on purpose is no death.
//   watch: node heartbeat.mjs --watch <label> [--new] [--beats] [--done]   (the Monitor tool, right after the run; --new when armed again)
//          silent (v5/v7, 05/12: notices buried the person's chat): prints only STALL ALARM, once per stall, RED and OVERDUE, and ends on DONE
//          without printing it (the host tells the end; --done prints it); --beats prints every beat as well. A beat file that
//          stops moving for three beats means the run died: says so, code 1.
// <state> is the repo's docs/.harness-state (found upward from the working folder), else the system temp folder.
import {spawn, execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const argv = process.argv.slice(2);
const cut = argv.indexOf('--');
const own = cut < 0 ? argv : argv.slice(0, cut), cmd = cut < 0 ? [] : argv.slice(cut + 1);
const opt = (k, d) => { const i = own.indexOf(k); return i < 0 ? d : own[i + 1]; };
const has = k => own.includes(k);
const die = (msg, code = 2) => { console.error('[heartbeat] ' + msg); process.exit(code); };

function stateDir() {
  for (let d = process.cwd(); ; d = path.dirname(d)) {
    const s = path.join(d, 'docs', '.harness-state');
    if (fs.existsSync(s)) return path.join(s, 'heartbeat');
    if (path.dirname(d) === d) return path.join(os.tmpdir(), 'zemory-heartbeat');
  }
}
const dir = stateDir();
fs.mkdirSync(dir, {recursive: true});
const clean = s => String(s || '').replace(/[^\w.-]/g, '_').slice(0, 60);
const fmt = s => (s >= 3600 ? Math.floor(s / 3600) + 'h' : '') + (s >= 60 ? Math.floor(s % 3600 / 60) + 'm' : '') + Math.floor(s % 60) + 's';

// CPU seconds and I/O bytes of a process and every process under it (Windows: one CIM read; elsewhere: ps + /proc/<pid>/io).
// v8 (05/12): I/O counts as progress - a 185 GB copy barely moves the CPU and prints nothing, yet the disk runs all along.
function treeCpu(root) {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('powershell', ['-NoProfile', '-Command',
        'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $($_.KernelModeTime + $_.UserModeTime) $($_.ReadTransferCount + $_.WriteTransferCount + $_.OtherTransferCount)" }'],
        {encoding: 'utf8', timeout: 20000, windowsHide: true});
      const rows = out.trim().split(/\r?\n/).map(l => l.trim().split(/\s+/).map(Number));
      const kids = new Map();
      for (const [pid, ppid] of rows) kids.set(ppid, [...(kids.get(ppid) || []), pid]);
      const time = new Map(rows.map(([pid, , t, b]) => [pid, [t, b]]));
      let sum = 0, io = 0;
      for (const todo = [root]; todo.length;) { const p = todo.pop(); const [t, b] = time.get(p) || [0, 0]; sum += t || 0; io += b || 0; todo.push(...(kids.get(p) || [])); }
      return {cpu: sum / 1e7, io};
    }
    const out = execFileSync('ps', ['-eo', 'pid=,ppid=,times='], {encoding: 'utf8', timeout: 20000});
    const rows = out.trim().split('\n').map(l => l.trim().split(/\s+/).map(Number));
    const kids = new Map();
    for (const [pid, ppid] of rows) kids.set(ppid, [...(kids.get(ppid) || []), pid]);
    const time = new Map(rows.map(([pid, , t]) => [pid, t]));
    const ioOf = p => { try { const m = fs.readFileSync('/proc/' + p + '/io', 'utf8').match(/^(?:rchar|wchar): (\d+)/gm) || []; return m.reduce((a, l) => a + Number(l.split(': ')[1]), 0); } catch { return 0; } };
    let sum = 0, io = 0;
    for (const todo = [root]; todo.length;) { const p = todo.pop(); sum += time.get(p) || 0; io += ioOf(p); todo.push(...(kids.get(p) || [])); }
    return {cpu: sum, io};
  } catch { return null; }
}
function killTree(pid) {
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {stdio: 'ignore', timeout: 20000});
    else process.kill(-pid, 'SIGKILL');
  } catch { /* gone already */ }
}

if (has('--stop')) {
  const label = clean(opt('--stop'));
  const beat = path.join(dir, label + '.beat');
  let text = '';
  try { text = fs.readFileSync(beat, 'utf8'); } catch { die('no run named ' + label + ' in ' + dir); }
  const ended = text.match(/^DONE .*$/m);
  if (ended) { console.log(ended[0]); process.exit(0); }
  const id = k => Number((text.match(new RegExp('^START .* ' + k + '=(\\d+)', 'm')) || [])[1] || 0);
  // the end is written first: whoever reads the file while the tree dies sees a stop, not a death
  fs.appendFileSync(beat, `DONE ${label} exit=stopped (on purpose, by its session)\n`);
  if (id('pid')) killTree(id('pid'));
  if (id('wrapper')) { try { process.kill(id('wrapper'), 'SIGKILL'); } catch { /* it left with its child */ } }
  console.log('stopped ' + label);
} else if (has('--watch')) {
  const label = clean(opt('--watch'));
  if (!label) die('--watch needs the label of the run');
  const beat = path.join(dir, label + '.beat');
  fs.writeFileSync(path.join(dir, label + '.watched'), new Date().toISOString());
  // --new: a watch armed again starts at the end of the beat file (no replay of the beats already seen)
  let at = 0, every = 120, lastMove = Date.now();
  if (has('--new')) { try { const t = fs.readFileSync(beat, 'utf8'); at = t.length; const m = t.match(/^START .* every=(\d+)/m); if (m) every = Number(m[1]); const done = t.match(/^DONE .*$/m); if (done) { console.log(done[0]); process.exit(0); } } catch { /* not written yet */ } }
  // v7 (the person 05/12, "a session diluted by waits"): a stall is told once until the run moves again, and the end is told
  // by the host's own notice of the background run (--done prints it too, for a host without one)
  let stalled = false;
  const tick = () => {
    let text = '';
    try { text = fs.readFileSync(beat, 'utf8'); } catch { /* not written yet */ }
    if (text.length > at) {
      for (const line of text.slice(at).split(/\r?\n/).filter(Boolean)) {
        const stall = /^STALL /.test(line);
        if (has('--beats') || (stall && !stalled) || /^(RED|OVERDUE) /.test(line) || (/^DONE /.test(line) && has('--done'))) console.log(line);
        if (/^HEARTBEAT /.test(line)) stalled = false; else if (stall) stalled = true;
        const m = line.match(/^START .* every=(\d+)/);
        if (m) every = Number(m[1]);
        if (/^DONE /.test(line)) process.exit(0);
      }
      at = text.length; lastMove = Date.now();
    } else if (Date.now() - lastMove > every * 3000 + 30000) {
      console.log(`STALL ALARM ${label}: no beat for ${fmt((Date.now() - lastMove) / 1000)} - the run or its wrapper is gone`);
      process.exit(1);
    }
  };
  tick();
  setInterval(tick, 5000);
} else {
  const every = Number(opt('--every')), stall = Number(opt('--stall')), expect = Number(opt('--expect', 0)), label = clean(opt('--label')), basis = opt('--basis', '');
  if (!(every >= 15 && every <= 600)) die('--every <seconds> between 15 and 600 is required (measured from the run\'s usual length)');
  if (!(stall >= 2 * every && stall <= 3600)) die('--stall <seconds> is required: at least two beats, at most an hour');
  if (!label) die('--label <name> is required');
  if (String(basis).trim().length < 8) die('--basis "<what every and stall were measured from>" is required');
  if (own.includes('--expect') && !(expect > 0)) die('--expect <seconds> is how long the run usually takes');
  let red;
  try { red = new RegExp(opt('--red', String.raw`^\s*(?:✖|✗|not ok \d|FAIL(?:ED)?\b|Traceback \(most recent)`)); } catch (e) { die('--red is no regular expression: ' + e.message); }
  if (!cmd.length) die('the command goes after --');
  const beat = path.join(dir, label + '.beat');
  let listed = false;
  // the session that started the run owns its news: only that session is told, never another one of the same repo
  const owner = /^[\w-]+$/.test(process.env.CLAUDE_CODE_SESSION_ID ?? "") ? process.env.CLAUDE_CODE_SESSION_ID : "";
  // v8: every run is listed for the zemory daemon, which watches it outside the session (a session that ends kills its watch)
  try { const reg = path.join(os.tmpdir(), 'zemory-heartbeat', 'registry'); fs.mkdirSync(reg, {recursive: true}); fs.writeFileSync(path.join(reg, label + '-' + Buffer.from(beat).toString('base64url').slice(-24) + '.json'), JSON.stringify({beat, label, cwd: process.cwd(), session: owner})); listed = true; } catch { /* the daemon then misses it; the run goes on */ }
  fs.writeFileSync(path.join(dir, label + '.watched'), listed ? 'daemon' : '');   // empty = not watched yet: the guard asks for a Monitor watch   // emptied, never deleted: an empty marker = not watched yet
  const write = line => { fs.appendFileSync(beat, line + '\n'); };
  fs.writeFileSync(beat, '');
  const t0 = Date.now();
  // v10 (07/12): the words after -- were joined with bare spaces, so a path with spaces, a script handed to bash -c, or an
  // argument holding | or & came apart in the shell (cmd.exe ran `node 'D:/x.js'` with the quotes in the name). Each word is
  // quoted for the shell that runs it; a single word is run as written (`-- "a && b"` chains on purpose).
  const quote = a => /^[\w@%+=:,./\\-]+$/.test(a) ? a : process.platform === 'win32' ? '"' + a.replace(/"/g, '\\"') + '"' : "'" + a.replace(/'/g, "'\\''") + "'";
  const line = cmd.length === 1 ? cmd[0] : cmd.map(quote).join(' ');
  const child = spawn(line, {shell: true, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', windowsHide: true});
  write(`START ${label} every=${every} stall=${stall}${expect ? ` expect=${expect}` : ''} pid=${child.pid} wrapper=${process.pid}${owner ? ` session=${owner}` : ""} basis="${basis}" cmd="${line.slice(0, 160)}"`);
  let lastOut = Date.now(), lastLine = '', cpu = 0, io = 0, cpuAt = Date.now(), alarmed = false, reds = 0, over = 1.5;
  const take = s => (d => { s.write(d); const lines = String(d).split(/\r?\n/).filter(x => x.trim()); for (const l of lines) if (red.test(l) && ++reds === 1) write(`RED ${label} ${fmt((Date.now() - t0) / 1000)} first failure: "${l.trim().slice(0, 200)}"`); if (lines.length) { lastLine = lines.at(-1).trim().slice(0, 160); lastOut = Date.now(); } });
  child.stdout.on('data', take(process.stdout));
  child.stderr.on('data', take(process.stderr));
  const HOUR = 3600, capped = Boolean(owner) && String(opt('--asked', '')).trim().length < 6;
  const timer = setInterval(() => {
    if (capped && (Date.now() - t0) / 1000 >= HOUR) {
      clearInterval(timer);
      const said = `DONE ${label} exit=over-an-hour after ${fmt((Date.now() - t0) / 1000)}: no run goes past one hour (Rule_Gate_102)`;
      write(said); console.error('[heartbeat] ' + said);
      child.removeAllListeners('exit');
      killTree(child.pid);
      process.exit(1);
    }
    const now = Date.now(), m = treeCpu(child.pid), c = m ? m.cpu : null;
    // progress = the tree's CPU or I/O moved since the last beat, either way: a step that ends and the next that starts drops the sum
    if (m && (Math.abs(m.cpu - cpu) > 0.5 || Math.abs(m.io - io) > 1048576)) { cpu = m.cpu; io = m.io; cpuAt = now; }
    const quiet = (now - Math.max(lastOut, cpuAt)) / 1000;
    const head = `${label} ${fmt((now - t0) / 1000)} cpu=${c == null ? '?' : c.toFixed(1) + 's'} io=${m ? Math.round(m.io / 1048576) + 'MB' : '?'} quiet=${fmt(quiet)}${reds ? ` red=${reds}` : ''} last="${lastLine}"`;
    if (expect && (now - t0) / 1000 > expect * over) { over *= 2; write(`OVERDUE ${label} running ${fmt((now - t0) / 1000)}, expected ${fmt(expect)}${reds ? `, red=${reds}` : ''}`); }
    if (quiet >= stall) {
      write(`STALL ALARM ${head}${has('--kill-on-stall') ? ' - stopped' : ''}`);
      if (has('--kill-on-stall') && !alarmed) killTree(child.pid);
      alarmed = true;
    } else write(`HEARTBEAT ${head}`);
  }, every * 1000);
  child.on('exit', code => {
    clearInterval(timer);
    write(`DONE ${label} exit=${code ?? 'killed'} after ${fmt((Date.now() - t0) / 1000)}${alarmed ? ' (stalled)' : ''}`);
    process.exit(code ?? 1);
  });
}
