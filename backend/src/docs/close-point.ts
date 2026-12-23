// The close point of a session (skill harness-session-close § A spent session hands over by itself; the person 23/12, item A:
// the threshold taken from where each model really compacts, one threshold for every place): where its model compacts the
// context, and how far the session goes before it closes its books. ONE implementation: zemory's hooks, `zemory next` and the
// app import these functions, and the session-launch latch carries them as text (session-latch-src.ts, as it carries
// workNotClosed). So they import nothing and use only the language: the latch runs them as compiled here.
// Measured 23/12 on this machine's transcripts since 1/12 (automatic compactions): claude-opus-5-6 median 367,508 tokens (85),
// claude-fable-5-2 367,851 (5), both "auto"; claude-opus-5-5 with its window set to 1,000,000 compacted at 967k-980k: the host
// compacts at its window less ~33k. The old measure took 1M as the window of every generation-5 model, so its 80% (and the
// prompt hook's 90-95%) never came before a compaction. The close needs room of its own: the close of 23/12 18:41 grew the
// context by ~137k with other work mixed in; at least CLOSE_ROOM stays free.

/** Where `model` compacts, in tokens: the window the machine set for it (a number) less the host's buffer; else the point
 *  learned from this machine's own compactions of that model; else the window its name implies, less the buffer. */
export function compactPointOf(model: string, setWindow: unknown, learned: unknown): number {
  const BUFFER = 33000;
  if (typeof setWindow === "number" && setWindow > 2 * BUFFER) return setWindow - BUFFER;
  if (typeof learned === "number" && learned > BUFFER) return Math.round(learned);
  const m = String(model || "");
  if (!/claude/i.test(m)) return 0; // a model this rule knows nothing of: 0 = unknown, no denominator is invented (Cons_Core_112)
  if (/\[1m\]/i.test(m)) return 1000000 - BUFFER;
  return /^claude-[a-z]+-5(?:\b|-|$)/i.test(m) ? 400000 - BUFFER : 200000 - BUFFER;
}

/** What a whole transcript says: the context of the last answer and its model, whether it was compacted, and whether
 *  harness-session-close ran since the last compaction (anywhere in it, when it never was). Pure: the caller reads the file. */
export function contextFactsOf(text: string): { used: number; model: string; compacted: boolean; closedSince: boolean } {
  const at = text.lastIndexOf('"compact_boundary"');
  const closedSince = /"skill"\s*:\s*"harness-session-close"/.test(at >= 0 ? text.slice(at) : text);
  let used = 0;
  let model = "";
  let end = text.length;
  while (end > 0 && !used) {
    const start = text.lastIndexOf("\n", end - 1) + 1;
    const line = text.slice(start, end);
    end = start - 1;
    if (line.indexOf('"usage"') < 0) continue;
    try {
      const o = JSON.parse(line);
      const u = o && o.type === "assistant" && o.message && o.message.usage;
      if (u) {
        used = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
        model = String(o.message.model || "");
      }
    } catch {
      // a torn line
    }
  }
  return { used, model, compacted: at >= 0, closedSince };
}

/** The verdict on a session's context. It closes at `pct` (the machine's threshold setting, 50-99) of its compaction point,
 *  never nearer to it than CLOSE_ROOM and never before half of it. `spent` says why the session hands over (`zemory next`):
 *  compacted and closed since, or at its close point; null = it goes on working. */
export function closeVerdictOf(
  f: { used: number; model: string; compacted: boolean; closedSince: boolean },
  setWindow: unknown,
  learned: unknown,
  pct: unknown,
): { point: number; at: number; threshold: number; percent: number; over: boolean; spent: string | null } {
  const CLOSE_ROOM = 80000;
  let point = compactPointOf(f.model, setWindow, learned);
  // The session's own evidence beats a learned or default point: a context held well past it with no compaction means a larger
  // window (a 1M session, a model switched mid-way) - the next tier, 1M less the buffer. Measured 23/12: a claude-fable-5-2
  // session at 715k with a learned point of 368k would have been pushed to close at once.
  if (point && point < 967000 && f.used > point * 1.1) point = 967000;
  // the same reading as getContextWarnPercent (config/settings.ts): clamped to 50-99, 95 when unset
  const p = typeof pct === "number" && Number.isFinite(pct) ? Math.min(99, Math.max(50, Math.round(pct))) : 95;
  const at = point ? Math.max(Math.round(point / 2), Math.min(Math.round((point * p) / 100), point - CLOSE_ROOM)) : 0;
  const percent = point && f.used ? Math.round((f.used * 100) / point) : 0;
  const over = point > 0 && f.used >= at; // an unknown point (0) never says the session is over
  const spent =
    f.compacted && f.closedSince
      ? "it was compacted and has run harness-session-close since"
      : over
        ? "its context is at " + percent + "% of where " + (f.model || "its model") + " compacts (" + f.used + " of about " + point + " tokens; it closes at " + at + ")"
        : null;
  return { point, at, threshold: point ? Math.round((at * 100) / point) : 0, percent, over, spent };
}

/** The verdict from the texts of the transcript, the host's settings.json, the machine's learned points
 *  (`{ "<model>": { "point": n } }`) and zemory's config.json (`contextWarnPercent`); any of the last three may be "". */
export function closeStateOfText(
  text: string,
  settingsText: string,
  learnedText: string,
  configText: string,
): { used: number; model: string; compacted: boolean; closedSince: boolean; point: number; at: number; threshold: number; percent: number; over: boolean; spent: string | null } {
  const f = contextFactsOf(text);
  const key = f.model.replace(/\[1m\]$/i, "");
  const read = (t: string): any => {
    try {
      return JSON.parse(t || "{}") || {};
    } catch {
      return {};
    }
  };
  const ms = read(settingsText).modelSettings;
  const set = ms && ms[key] ? ms[key].autoCompactWindow : undefined;
  const lk = read(learnedText)[key];
  return { ...f, ...closeVerdictOf(f, set, lk ? lk.point : undefined, read(configText).contextWarnPercent) };
}
