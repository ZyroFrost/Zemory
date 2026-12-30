// The words of a room (Chat page): who a line is from, what of it people read, and its markdown as HTML. Pure functions, no DOM.
// A session's record keeps everything on the `user` side: the person's lines, letters of other sessions, host notices.
var zRoomText = (function () {
  // host and hook notices, in the shapes measured on real sessions 22/12
  // 27/12, over 387 records: what the host writes on the `user` side and the person never typed - the text of a skill or of a slash
  // command, a picture's note, its own notices - stood as 2,554 lines of theirs. One list, for the Chat page and the project chat.
  var SYS = /^\s*(<task-notification>|<system-reminder>|<local-command|<command-|Stop hook feedback:|\[SYSTEM NOTIFICATION|\[Request interrupted|\[Cross-session (idle|delivery) notice\]|\[Your previous response had no visible output|This session is being continued from a previous conversation|Caveat:|Base directory for this skill:|# \/[\w:-]+ — |# (Workflow authoring reference|Update Config Skill)|\((Re-invocation|Reload) of \/[\w:-]+|<!-- |\[Image: (source|original)\b|## Context Usage|Continue from where you left off\.\s*$|\[Usage limit reached|\[Earlier usage-limit notes|Your claude\.ai usage limit has reset|Your response above was (stopped|cut off)|\[\d+ prior \/loop wakeups? found nothing|Skill \/[\w:-]+ (was loaded earlier|is already loaded))/;
  /** Is this text of the `user` side the host's or a hook's, not the person's? */
  function host(c) { return SYS.test(String(c || '')); }
  var PEER = /<cross-session-message\b([^>]*)>\n?([\s\S]*?)(?:<\/cross-session-message>|$)/;
  var CUT = /\n(?=\[tool_use:|\[tool_result\])/;
  /** A message without the marks around what the person pasted (zPasteBox, and the terminal's own): they are for the agent, not for reading. Claude Code
   *  writes those that were typed with a backslash after the "<". */
  function plain(s) { return String(s || '').replace(/<\\?\/?pasted_content[^>]*>/g, ''); }

  /** The files sent with a line (kept by /chat/attach, named in it as @path) apart from its words: { text, files: [{ path, name, pic }] }. */
  function sent(s) {
    var files = [], text = String(s || '').replace(/@(?:"([^"\n]*[\\/])|([^\s"@]*[\\/]))(chat[\\/]files[\\/])([0-9a-f]{8}-[\w-]+(?:\.\w+)?)"? ?/gi, function (all, q, p, dir, name) { files.push({ path: (q || p) + dir + name, name: name, pic: /\.(png|jpe?g|gif|webp)$/i.test(name) }); return ''; });
    return { text: files.length ? text.trim() : text, files: files };
  }

  /** A letter typed into a session (backend memory/mail-text.ts), without the lines round its words: { id, from, body }; `from` is null for one the
   *  person wrote themselves. Null for anything else. */
  function typed(tag, s) {
    var m = /^── mail ([\w-]+)\n[\s\S]*?\n\n((?: {3}[^\n]*(?:\n|$)|\n)*)/m.exec(s), end = (/from="([^"]*)"/.exec(tag) || ['', ''])[1].split('/');
    return m && { id: m[1], from: person({ host: end[0], repo: end[1] }) ? null : end.slice(2).join('/') || end[1] || '?', body: m[2].replace(/^ {3}/gm, '') };
  }

  /** One stored message as { from, body, steps }: `from` = the session that sent it (null = the person or the agent itself),
   *  `steps` = the tools it called, `id` = the number of the letter it is. Null when nothing of it is for people. */
  function read(m) {
    var c = String((m && m.content) || ''), from = null, steps = [], mail = null;
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) return null;
    if (m.role === 'user') {
      if (SYS.test(c)) return null;
      // a tool result is what a command printed: a letter quoted in it (a file, a log) is not a letter
      var p = /^\s*\[tool_result\]/.test(c) ? null : PEER.exec(c);
      mail = p && typed(p[1], p[2]);
      if (mail) { from = mail.from; c = mail.body; }
      else if (p) { from = (/from-name="([^"]*)"/.exec(p[1]) || [])[1] || '?'; c = p[2]; }
    }
    var body = c.split(CUT).filter(function (s) {
      var u = /^\[tool_use:([^\]]*)\]/.exec(s);
      if (u) steps.push(u[1] || '?');
      return !u && !/^\[tool_result\]/.test(s);
    }).join('\n').replace(/<system-reminder>[\s\S]*?(<\/system-reminder>|$)/g, '').replace(/^\[image:[^\]]*\]\s*$/gm, '').trim();
    if (m.role === 'user') body = plain(body);
    // a picture inside a tool result is one the agent opened, not one the person sent
    return body || steps.length || (m.atts && m.atts.length && !/^\s*\[tool_result\]/.test(c)) ? Object.assign({ from: from, body: body, steps: steps }, mail && { id: mail.id }) : null;
  }

  /** What a stored message holds of the tools: { calls: [{ name, what, full }] } from the agent, { out } = what one printed; null for any other. */
  function tools(m) {
    var c = String((m && m.content) || ''), got;
    if (m && m.role === 'user') return /^\s*\[tool_result\]/.test(c) ? { out: c.replace(/^\s*\[tool_result\] ?/, '') } : null;
    got = c.split(CUT).map(function (s) {
      var u = /^\[tool_use:([^\]]*)\]\s*([\s\S]*)$/.exec(s), x = null;
      if (!u) return null;
      try { x = JSON.parse(u[2]); } catch (e) { /* the live line names the tool alone */ }
      return { name: u[1] || '?', what: x ? String(x.description || x.command || x.file_path || x.pattern || x.query || x.url || '').split('\n')[0].slice(0, 160) : '', full: x ? x.command || JSON.stringify(x, null, 2) : '' };
    }).filter(Boolean);
    return got.length ? { calls: got } : null;
  }

  /** A repo by any name it goes by: the case and a leading "_" do not count. */
  function key(r) { return String(r || '').replace(/^_+/, '').toLowerCase(); }
  /** One end of a letter is the person, at this page or on a paired phone; any other end is a repo's agent. */
  function person(end) { return key(end.repo) === 'user' || /^phone-/.test(end.host || ''); }
  /** A letter of the zemory mailbox between the agents of two repos (/mail/thread), as a line of the room: { id, from, to, body, at }.
   *  Null for the person's letters either way (the room shows them from the session's thread) and a repo's letter to itself. The same letter stands in the
   *  talk of the session it was typed into, with the same number (read above). */
  function letter(l) {
    var e = l && l.env, f = e && e.from, t = e && e.to;
    // only two agents of two repos: a letter to or from the person, or a repo to itself (a test, a run's notice), is not one
    if (!f || !t || person(f) || person(t) || key(f.repo) === key(t.repo)) return null;
    return { id: e.id, from: f.title || f.repo, fromRepo: String(f.repo).toLowerCase(), to: t.title || t.repo, body: String(e.body || ''), at: e.sentAt };
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  // escaped first, so nothing a message holds becomes markup; only http(s) links are made clickable
  // code is lifted out and put back last (an escaped text holds no "<", so <0> marks its place): bold words and a link may hold a
  // piece of code, and the stars inside code stay stars
  function inline(s) {
    var code = [];
    return esc(s).replace(/`([^`\n]+)`/g, function (_, c) { return '<' + (code.push(c) - 1) + '>'; })
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)<]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/<(\d+)>/g, function (_, n) { return '<code>' + code[n] + '</code>'; });
  }
  function cells(l) { return l.trim().replace(/^\||\|$/g, '').split('|').map(function (x) { return inline(x.trim()); }); }
  /** Markdown to HTML: headings, lists, quotes, tables, fenced code, bold, inline code, links. */
  function md(text) {
    var L = String(text || '').replace(/\r/g, '').split('\n'), h = '', i = 0, m;
    while (i < L.length) {
      var l = L[i];
      if (/^\s*```/.test(l)) {
        var code = [];
        for (i++; i < L.length && !/^\s*```/.test(L[i]); i++) code.push(L[i]);
        i++; h += '<pre>' + esc(code.join('\n')) + '</pre>';
      } else if (/^\s*\|/.test(l) && /^\s*\|[\s:|-]+$/.test(L[i + 1] || '')) {
        h += '<div class="rm-tb"><table><tr>' + cells(l).map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr>';
        for (i += 2; i < L.length && /^\s*\|/.test(L[i]); i++) h += '<tr>' + cells(L[i]).map(function (x) { return '<td>' + x + '</td>'; }).join('') + '</tr>';
        h += '</table></div>';
      } else if ((m = /^(\s*)([-*]|\d+[.)])\s+(.*)$/.exec(l))) {
        h += '<div class="rm-li" style="margin-left:' + Math.min(4, Math.floor(m[1].length / 2)) * 14 + 'px"><span>' + (/\d/.test(m[2]) ? m[2] : '•') + '</span><div>' + inline(m[3]) + '</div></div>'; i++;
      } else if ((m = /^#{1,6}\s+(.*)$/.exec(l))) { h += '<div class="rm-h">' + inline(m[1]) + '</div>'; i++; }
      else if ((m = /^>\s?(.*)$/.exec(l))) { h += '<div class="rm-q">' + inline(m[1]) + '</div>'; i++; }
      else if (!l.trim()) { h += '<div class="rm-sp"></div>'; i++; }
      else { h += '<div>' + inline(l) + '</div>'; i++; }
    }
    return h;
  }
  return { sent: sent, read: read, tools: tools, md: md, letter: letter, plain: plain, key: key, person: person, host: host };
})();
