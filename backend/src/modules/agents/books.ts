/**
 * plan/45 §3 - is the work of a repo in its books? For every repo of the Chat page the judge of Rule_Gate_106 (docs/session-closed.ts) is asked
 * about the last session a person worked in on this machine. It reads whole records, some over 100 MB (30/12: 38 repos took 7 s), so it runs in a
 * process of its own, never on the daemon's event loop, and a repo is judged again only once its records changed. While a session works its
 * record grows all the time: such a repo is judged now and then, and again as soon as the session rests.
 */
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { unclosedBefore } from "../../docs/session-closed.js";
import { runInWorker, type WorkerResult } from "../../jobs/fnworker.js";
import { daemonLog } from "../../logging/daemon-log.js";

/** `owed` = the changes no close covers, 0 = all of it is in the books; then the session that made them and when it last answered. */
export interface Books { owed: number; session?: string; at?: string }
/** Where the records of a repo lie, and whether a session works in it right now. */
export interface Place { dir: string; working: boolean }
type Judge = (dirs: Record<string, string>) => Promise<WorkerResult<Record<string, Books>>>;

const AGAIN = 20_000, WORKING = 5 * 60_000, FAILED = 5 * 60_000, LIMIT = 120_000, HEAP_MB = 1024;

/** The books of each folder of records. One that cannot be read now is left out: it is judged at the next look. */
export function judgeBooks(dirs: Record<string, string>): Record<string, Books> {
  const got: Record<string, Books> = {};
  for (const [repo, dir] of Object.entries(dirs)) {
    try {
      const u = unclosedBefore(join(dir, "new.jsonl"), "");
      got[repo] = u ? { owed: u.edits, session: u.title || u.id, at: u.at.toISOString() } : { owed: 0 };
    } catch { /* a record being written, or gone meanwhile */ }
  }
  return got;
}

const apart: Judge = (dirs) => runInWorker("modules/agents/books.js", "judgeBooks", [dirs], LIMIT, { isolate: "process", heapMb: HEAP_MB, unref: true });

/** What the records of a folder look like from outside: it changes when one of them does. "" = there is none. */
async function signOf(dir: string): Promise<string> {
  const names = (await readdir(dir).catch((): string[] => [])).filter((f) => /^[0-9a-f-]{36}\.jsonl$/i.test(f)).sort();
  const seen = await Promise.all(names.map((f) => stat(join(dir, f)).then((s) => `${f}:${s.size}:${s.mtimeMs}`, () => "")));
  return seen.filter(Boolean).join("|");
}

export class BookKeeper {
  /** The look under way. */
  looking: Promise<void> | null = null;
  private held = new Map<string, { sign: string; at: number; books: Books | null }>();
  private next = 0;
  constructor(private judge: Judge = apart, private now: () => number = Date.now) {}

  /** What is known now, by repo, without waiting: a look goes on behind it, and only then are the places asked for. Undefined = nothing is known yet. */
  of(places: () => Record<string, Place>): Record<string, Books> | undefined {
    if (!this.looking && this.now() >= this.next) {
      this.looking = this.look(places).catch((e) => this.failed(e instanceof Error ? e.message : String(e))).finally(() => { this.looking = null; });
    }
    if (!this.held.size) return undefined;
    return Object.fromEntries([...this.held].flatMap(([repo, h]) => (h.books ? [[repo, h.books]] : [])));
  }

  /** The marks stay as they were; the next try comes later than usual. */
  private failed(why: string): void {
    this.next = this.now() + FAILED;
    daemonLog(`chat: the books of the repos were not judged: ${why}`);
  }

  private async look(places: () => Record<string, Place>): Promise<void> {
    const due: Record<string, string> = {}, signs: Record<string, string> = {}, here = places();
    for (const repo of this.held.keys()) if (!here[repo]) this.held.delete(repo);
    for (const [repo, { dir, working }] of Object.entries(here)) {
      const had = this.held.get(repo);
      if (had?.books && working && this.now() - had.at < WORKING) continue;
      const sign = await signOf(dir);
      if (had?.sign === sign) continue;
      if (sign) { due[repo] = dir; signs[repo] = sign; } else this.held.set(repo, { sign, at: this.now(), books: null });
    }
    if (Object.keys(due).length) {
      const r = await this.judge(due);
      if (!r.ok) return this.failed(r.error);
      for (const [repo, books] of Object.entries(r.value)) this.held.set(repo, { sign: signs[repo], at: this.now(), books });
    }
    this.next = this.now() + AGAIN;
  }
}

export const bookKeeper = new BookKeeper();
