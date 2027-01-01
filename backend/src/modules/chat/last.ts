/**
 * plan/45 §4a - the newest answer of a session, read from the end of its own record: its model, its effort, and since when each of the two holds.
 * Loads nothing but `node:fs`: a hook that runs before every writing tool call of every session asks here too (effort-note.ts).
 */
import { statSync } from "node:fs";
import { tailOf } from "../../docs/session-closed.js";

const TAIL = 512 * 1024;

/** "claude-opus-5-6" as the tables of Claude Code write it: "Opus 5.6". A name of another shape stays as it is. */
export function modelName(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:\[1m\])?$/.exec(id);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : id;
}

/**
 * The newest answer of a session itself (not of an agent it started). `asked` = the moment its model and its effort were taken: a call keeps the model it went
 * out with, a whole turn the effort it began with, or the one an answer inside it changed to. An answer says nothing of a pick made after that moment, however
 * late it came. `step`, `turn` = the same for the answer to come: the last thing the session was given, and the last line that began a turn. In ms, 0 = not in
 * what was read.
 */
export interface Last { size: number; id: string; model: string; effort: string; at: string; asked: { model: number; effort: number }; step: number; turn: number }
interface Row {
  type?: string; isSidechain?: boolean; isMeta?: boolean; isCompactSummary?: boolean; timestamp?: string; effort?: string; perTurnEffort?: string;
  attachment?: { type?: string; commandMode?: string }; message?: { id?: string; model?: string; content?: unknown };
  id?: string; querySource?: string; params?: { model?: string; output_config?: { effort?: string } };
}
const none = (): Last => ({ size: 0, id: "", model: "", effort: "", at: "", asked: { model: 0, effort: 0 }, step: 0, turn: 0 });

/** An answer, or the call it comes from: that row says the same of both (17,374 pairs of real sessions, 02/01) and stands in the record seconds before. */
const called = (o: Row): { id?: string; model?: string; effort?: string } | null =>
  o.type === "assistant" ? { id: o.message?.id, model: o.message?.model, effort: o.perTurnEffort ?? o.effort }
    : o.type === "api-request" && /^(?:repl_main_thread|sdk)/.test(o.querySource ?? "") ? { id: o.id, model: o.params?.model, effort: o.params?.output_config?.effort } : null;

/** Does this row begin a turn: a line of the person, of the host or of another session, one that waited while the session worked too? A result, the note of a
 *  hook and the summary of a compaction stand inside one, and a notice that came at work was not seen to change the effort. */
const begins = (o: Row): boolean => {
  const c = o.message?.content;
  return o.attachment ? o.attachment.commandMode === "prompt" : !o.isMeta && !o.isCompactSummary && !(Array.isArray(c) && c.some((x: { type?: string }) => x.type === "tool_result"));
};

/** Reads on through these rows of a record. */
export function follow(text: string, s: Last = none()): Last {
  for (const line of text.split("\n")) {
    if (!/"type":"(?:assistant|api-request|user|queued_command)"/.test(line)) continue;
    let o: Row;
    try { o = JSON.parse(line) as Row; } catch { continue; } // cut: the first row of the part, or one still being written
    if (o.isSidechain) continue;
    const c = called(o), effort = c?.effort ?? "";
    if (c) {
      if (!c.model || c.model.startsWith("<")) continue; // "<synthetic>": a line the host wrote itself
      // one answer stands in several rows, results of its first calls between them: only its first row says when it was asked for
      if (!c.id || c.id !== s.id) s.asked = { model: s.step, effort: s.turn > s.asked.effort ? s.turn : s.effort && s.effort !== effort ? s.step : s.asked.effort };
      Object.assign(s, { id: c.id ?? "", model: modelName(c.model), effort, at: o.timestamp ?? "" });
    } else if (o.type === "user" || o.attachment?.type === "queued_command") {
      const at = Date.parse(o.timestamp ?? "") || 0; // a line that waited is written late, with the time it was typed
      s.step = Math.max(s.step, at);
      if (begins(o)) s.turn = Math.max(s.turn, at);
    }
  }
  return s;
}

/** The newest answer from the end of a record alone: what it runs with is there, when its turn began may not be (`turn` 0). */
export function lately(file: string): Last {
  const size = statSync(file).size;
  return follow(tailOf(file, size, Math.min(TAIL, size)));
}
const known = new Map<string, Last>();
/** The newest answer of a record, read on from where the last look ended. The first look goes back as far as the running turn does: of 7,103 turns of real
 *  sessions 18% are longer than TAIL, the longest 26 MB (02/01). */
export function newest(file: string): Last {
  const size = statSync(file).size, was = known.get(file);
  let text: string, s: Last;
  if (was && was.size <= size) s = follow((text = tailOf(file, size, size - was.size)), was);
  else for (let n = TAIL; ; n *= 8) {
    s = follow((text = tailOf(file, size, Math.min(n, size))));
    if (s.asked.effort || n >= size) break;
  }
  s.size = size - Buffer.byteLength(text.slice(text.lastIndexOf("\n") + 1)); // a row still being written is read whole the next time
  known.set(file, s);
  return s;
}
