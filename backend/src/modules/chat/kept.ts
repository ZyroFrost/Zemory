/**
 * plan/45 §4a - what a session is opened again with. Claude Code sets a model, an effort or a mode "for this session only" and forgets it when the
 * session ends (30/12), so what the person picked is kept in the settings of the GM and handed to `claude --resume`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { putSetting, settingsOf, type Setting } from "../../config/settings-store.js";
import { daemonLog } from "../../logging/daemon-log.js";
import { sessionFacts } from "./facts.js";

/** `set` = the session has taken it; a pick that still waits counts whatever the session answered with since. */
export interface Pick { to: string; at: number; set: boolean }
export interface Run { model?: string; effort?: string; mode?: string }
export interface Offered { id?: string; name: string; section?: string; thinking?: { effort_options?: Array<{ id: string }> } }
interface Store { read: (scope: string) => Setting[]; write: (scope: string, key: string, value: unknown) => Promise<void> }

const SCOPE = "session:", CATALOG = join(homedir(), ".claude", "cache", "model-catalog");
const MODES: Record<string, string> = { manual: "manual", "accept edits": "acceptEdits", plan: "plan", auto: "auto", "bypass permissions": "bypassPermissions" };
const gm: Store = { read: (s) => settingsOf(s), write: (s, k, v) => putSetting(s, k, v) };
const fresh = new Map<string, Record<string, Pick | undefined>>(); // what this run wrote: a write may wait behind a sync

/** The models Claude Code offers here, off what its server told it last; none when there is no such file. */
export function offered(dir = CATALOG): Offered[] {
  try {
    const at = (f: string): number => statSync(join(dir, f)).mtimeMs;
    const newest = readdirSync(dir).filter((f) => f.endsWith("-cc.json")).sort((a, b) => at(b) - at(a))[0];
    const told = JSON.parse(readFileSync(join(dir, newest), "utf8")) as { catalog?: { config?: { models?: Offered[] } } };
    return (told.catalog?.config?.models ?? []).filter((m) => typeof m.name === "string");
  } catch { return []; }
}

/** Keeps a pick; `null` forgets it. Never waited for: the page gets its answer while the write stands in its turn. */
export function keep(session: string, what: string, pick: Pick | null, store: Store = gm): void {
  fresh.set(session, { ...fresh.get(session), [what]: pick ?? undefined });
  store.write(SCOPE + session, what, pick ?? undefined).catch((e: unknown) => daemonLog(`chat: the ${what} picked for ${session} was not kept: ${e instanceof Error ? e.message : String(e)}`));
}
/** The session was opened with what waited for it: from here on what it answers with counts again. */
export function took(session: string, store: Store = gm): void {
  for (const [what, p] of Object.entries(picksOf(session, store))) if (p && !p.set) keep(session, what, { ...p, at: Date.now(), set: true }, store);
}
const isPick = (v: unknown): v is Pick => typeof (v as Pick | null)?.to === "string" && typeof (v as Pick).at === "number";

function picksOf(session: string, store: Store): Record<string, Pick | undefined> {
  const stored = store.read(SCOPE + session).filter((r) => r.scope === SCOPE + session && isPick(r.value));
  return { ...Object.fromEntries(stored.map((r) => [r.key, r.value as Pick])), ...fresh.get(session) };
}
/** The picks no session has taken yet, for an app that starts anew. */
export const waiting = (since: number, store: Store = gm): { session: string; what: string; pick: Pick }[] =>
  store.read(SCOPE).filter((r) => isPick(r.value) && !r.value.set && r.value.at > since).map((r) => ({ session: r.scope.slice(SCOPE.length), what: r.key, pick: r.value as Pick }));

/** "Opus 4.6" as `--model` takes it. */
function modelId(name: string, all: Offered[]): string | undefined {
  const m = /^([A-Z][a-z]+) (\d+)(?:\.(\d+))?$/.exec(name);
  return all.find((x) => x.name === name)?.id ?? (m ? `claude-${m[1].toLowerCase()}-${m[2]}${m[3] ? `-${m[3]}` : ""}` : /^claude-[\w.-]+$/.test(name) ? name : undefined);
}

/** What the session is opened again with: the pick, or what it answered with last when that is newer (changed at the terminal, or never picked here). */
export function runOf(session: string, by: { store?: Store; facts?: (s: string) => Record<string, unknown>; models?: Offered[] } = {}): Run {
  const picks = picksOf(session, by.store ?? gm), last = (by.facts ?? sessionFacts)(session), all = by.models ?? offered();
  const answered = Date.parse(String(last.at ?? "")) || 0;
  const now = (what: "model" | "effort"): string => {
    const p = picks[what], used = String(last[what] ?? "");
    return p && (!p.set || p.at >= answered || !used) ? p.to : used;
  };
  const name = now("model"), effort = now("effort"), levels = all.find((m) => m.name === name)?.thinking;
  const model = modelId(name, all), mode = MODES[picks.mode?.to ?? ""];
  const fits = /^[a-z]+$/.test(effort) && (!levels || (levels.effort_options ?? []).some((x) => x.id === effort));
  return { ...(model ? { model } : {}), ...(fits ? { effort } : {}), ...(mode ? { mode } : {}) };
}
