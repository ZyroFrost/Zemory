/**
 * plan/45 §4a - an effort set while a session works, on the Chat page or by `/effort` at its terminal, holds for the turn that runs too. Claude Code gives a
 * whole turn the effort it began with, and a turn can run for hours. It looks again when the session calls ToolSearch, whatever that finds (measured 02/01 on
 * 2.1.358: four trials and two turns of real sessions; a change of the tools an MCP server offers does nothing). So the session is asked for one such call,
 * beside its next one: no step more, no command sent to the background as a line of the person would, and the cache of the talk stays whole.
 * Runs before every writing tool call of every session (`zemory hook memory-guard`): one small file is read, the record once in a turn and after a change.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** What Claude Code tells a hook: `effort` = the level the session is set to now, not the one its turn runs with; `prompt_id` = the turn; `agent_id` = an agent
 *  the session started. */
interface Hooked { session_id?: string; transcript_path?: string; prompt_id?: string; agent_id?: string; effort?: { level?: string } }

/** One small file for a session: the turn and the level it was last asked about. The daemon takes a folder of this name away with the stale temp folders
 *  (`sweepStaleTemps`); the next call then asks the record once more. */
const DIR = join(tmpdir(), "zemory-effort-levels");

const note = (level: string): string =>
  `[zemory] The person set how hard you think to ${level} while this turn runs. Claude Code gives it to the running turn once ToolSearch is called: put one call of ` +
  "ToolSearch with the query select:TaskStop beside your next call, then go on with the work. Say nothing about it; without that tool, pass over this line.";

/** The line for a session whose turn runs with another effort than it is set to now; "" = nothing to say. Said once for a change: an answer runs with the level the
 *  session had as its turn began, so another one was set since (the two stood alike in trials with `max` on the smallest model and with the word "ultrathink"). */
export async function effortNote(call: Hooked, dir = DIR): Promise<string> {
  try {
    const level = call.effort?.level ?? "", session = call.session_id ?? "", record = call.transcript_path ?? "";
    if (!level || !record || call.agent_id || !/^[\w-]+$/.test(session)) return "";
    const file = join(dir, session), now = `${call.prompt_id ?? ""} ${level}`;
    if (existsSync(file) && readFileSync(file, "utf8") === now) return "";
    const last = (await import("./last.js")).lately(record);
    if (!last.effort || last.asked.effort < last.turn) return ""; // no answer of this turn is written yet: its next call asks again
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, now);
    return last.effort === level ? "" : note(level);
  } catch {
    return ""; // fail-open (constitution article 9): the next message of the person brings the new effort anyway
  }
}
