/**
 * plan/45 §3a - the ground plan of the company, kept by each machine in its `settings.db` (scope `company`, one row a machine): which rooms it has and who
 * sits where. Every machine settles its own part and reads the parts of the others over the live link, so all of them draw the same ground: the requester's
 * main machine in the middle, the others behind it by name. A part once read is kept, so the ground stays as it is while that machine is away.
 */
import type { IncomingMessage } from "node:http";
import { hostname } from "node:os";
import { PHONE_HEADER } from "../../auth/person-door.js";
import { getMainMachine } from "../../config/settings.js";
import { putSetting, settingsOf } from "../../config/settings-store.js";
import { askMachine, clusterMachines } from "../../memory/channel/links.js";
import { agentRoom } from "../agents/resources.js";
import { listRuns } from "../agents/runs.js";

/** A room as the page works it out from the management tree: `key` says which one it is when its name changes; whoever manages it comes first. */
export interface Team { key: string; name: string; ids: string[] }
/** A room that stands: a seat for each entry of `ids` ("" = an empty one), `cols` seats a row, at the left (0) or the right (1) of the middle. */
export interface Room extends Team { cols: number; side: 0 | 1 }
/** What one machine tells of itself: its rooms, the names of those who are there now, and which machine it holds for the main one. */
export interface Part { rooms: Room[]; people: Record<string, string>; main: string }
interface Work { repo: string; state: string }

const SCOPE = "company", TEXT_MAX = 200, LIST_MAX = 1000, BODY_MAX = 256 * 1024, EVERY = 4000, FRESH = 15_000, WAIT = 10_000;
const low = (s: string): string => s.trim().toLowerCase();

/** The rooms after a change: a room keeps its place and its width, and whoever sits keeps the seat. A newcomer takes the seat of someone who is gone, else a
 *  new one at the end; one that is gone keeps the seat until then, so a repo missing for a moment comes back to it. */
export function settle(old: Room[], teams: Team[]): Room[] {
  const home = new Map(teams.flatMap((t) => t.ids.map((id) => [id, t.key] as const)));
  const rooms = teams.map((t) => {
    const at = old.findIndex((r) => r.key === t.key), was = old[at];
    const ids = (was?.ids ?? []).map((id) => (home.has(id) && home.get(id) !== t.key ? "" : id));
    for (const id of t.ids) {
      if (ids.includes(id)) continue;
      const free = ids.findIndex((x) => !home.has(x));
      if (free < 0) ids.push(id); else ids[free] = id;
    }
    while (ids.at(-1) === "") ids.pop();
    return { at: at < 0 ? Infinity : at, side: was?.side, room: { key: t.key, name: t.name, ids, cols: was?.cols ?? (ids.length < 3 ? 2 : ids.length < 7 ? 3 : 4) } };
  }).sort((a, b) => (a.at === b.at ? 0 : a.at - b.at));
  const deep = [0, 0]; // how far each side of the middle reaches: a new room goes where there is more space
  return rooms.map(({ room, side }, i) => {
    if (i === 0) return { ...room, side: 0 };
    const s = side ?? (deep[1]! < deep[0]! ? 1 : 0);
    deep[s]! += Math.max(2, Math.ceil(room.ids.length / room.cols)) + 1;
    return { ...room, side: s };
  });
}

const text = (v: unknown): string => (typeof v === "string" ? v.slice(0, TEXT_MAX) : "");
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.slice(0, LIST_MAX).filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : []);
const team = (r: Record<string, unknown>): Team => ({ key: text(r.key), name: text(r.name), ids: Array.isArray(r.ids) ? r.ids.slice(0, LIST_MAX).map(text) : [] });
const names = (v: unknown): Record<string, string> => Object.fromEntries(Object.entries(typeof v === "object" && v !== null ? v : {}).slice(0, LIST_MAX).map(([k, n]) => [text(k), text(n)]));
/** A part as it came from a page, a row or another machine, in the one shape that is drawn. */
function part(v: unknown): Part {
  const p = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const rooms = rows(p.rooms).map((r) => ({ ...team(r), cols: Math.min(4, Math.max(2, Math.trunc(Number(r.cols)) || 2)), side: r.side === 1 ? 1 : 0 } as Room));
  return { rooms, people: names(p.people), main: text(p.main) };
}
const kept = (): Map<string, Part> => new Map(settingsOf(SCOPE).filter((s) => s.scope === SCOPE).map((s) => [s.key, part(s.value)]));
function keep(host: string, now: Part): void {
  const was = kept().get(low(host));
  if (!was || JSON.stringify(was) !== JSON.stringify(now)) putSetting(SCOPE, low(host), now);
}

/** The machines in the order they are drawn, the same on each of them: the main one first, then by name. With none declared here, what another declares counts;
 *  while nobody names one and a machine has told nothing yet, `me` stands first: it may be the main one, and the page shows its own company. */
export function inOrder(hosts: string[], parts: Map<string, Part>, mine: string, me = ""): string[] {
  const named = mine || [...parts].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, p]) => p.main).find(Boolean), main = low(named || (hosts.every((h) => parts.has(low(h))) ? "" : me));
  return [...hosts].sort((a, b) => Number(low(b) === main) - Number(low(a) === main) || (low(a) < low(b) ? -1 : 1));
}

interface Seen { tried: number; at: number; busy: boolean; work: Work[] }
const seen = new Map<string, Seen>();
/** Reads the part of another machine and who works there, beside the answer to the page: a slow link holds no page up. */
function look(host: string): Work[] | null {
  const s = seen.get(low(host)) ?? { tried: 0, at: 0, busy: false, work: [] }, now = Date.now();
  seen.set(low(host), s);
  if (!s.busy && now - s.tried >= EVERY) {
    s.busy = true; s.tried = now;
    void read(host).then((work) => { if (work) { s.work = work; s.at = Date.now(); } }).catch(() => undefined).finally(() => { s.busy = false; });
  }
  return now - s.at < FRESH ? s.work : null;
}
async function read(host: string): Promise<Work[] | null> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), WAIT); });
  const r = await Promise.race([askMachine(host, { method: "GET", path: "/chat/company?own=1" }), late]).finally(() => clearTimeout(timer));
  if (r?.status !== 200) return null;
  const d = JSON.parse(r.body.toString("utf8")) as { ok?: boolean; part?: unknown; work?: unknown } | null;
  if (d?.ok !== true) return null; // a build of before this
  const p = part(d.part);
  if (p.rooms.length) keep(host, p);
  else if (p.main) keep(host, { ...(kept().get(low(host)) ?? p), main: p.main }); // its page told no rooms yet, but it knows the main machine
  return rows(d.work).map((w) => ({ repo: text(w.repo), state: text(w.state) }));
}

/** `GET /chat/company`: every machine with its rooms and, where a link reaches it now, who works there. `POST`: the same, after the page of this machine told
 *  its teams. `?own=1`: this machine alone, for another one that asks. */
export async function company(req: IncomingMessage, q: URLSearchParams): Promise<Record<string, unknown>> {
  const me = hostname();
  if (q.get("own") === "1") {
    const { sessions } = await agentRoom(false), runs = listRuns().filter((r) => r.agent && r.status === "running");
    return { ok: true, part: { ...part(kept().get(low(me))), main: getMainMachine() }, work: [...sessions.map((s) => ({ repo: s.repo, state: s.state })), ...runs.map((r) => ({ repo: `#${r.to}/${r.agent}`, state: "working" }))] };
  }
  if (req.method === "POST" && req.headers[PHONE_HEADER] === undefined) { // a phone may be looking at another machine: it draws, it settles nothing
    let body = "";
    for await (const c of req.setEncoding("utf8") as AsyncIterable<string>) if ((body += c).length > BODY_MAX) return { ok: false, error: "too much at once" };
    const b = JSON.parse(body) as { teams?: unknown; people?: unknown }, teams = rows(b.teams).map(team);
    if (teams.length) keep(me, { rooms: settle(kept().get(low(me))?.rooms ?? [], teams), people: names(b.people), main: getMainMachine() });
  }
  const others = clusterMachines().filter((m) => !m.self).map((m) => m.host), work = new Map(others.map((h) => [h, look(h)])), parts = kept();
  return {
    ok: true, host: me,
    machines: inOrder([me, ...others], parts, getMainMachine(), me).map((h) => ({ host: h, rooms: parts.get(low(h))?.rooms ?? [], people: parts.get(low(h))?.people ?? {}, work: work.get(h) ?? null })),
  };
}
