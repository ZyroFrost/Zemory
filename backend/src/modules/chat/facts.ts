/**
 * plan/45 §4a - what a session runs with, read from the end of its own record: the model and the effort of its newest answer, and how full its
 * context is against the point where that model compacts. The permission mode stands on its screen alone and comes with the events.
 */
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { transcriptOf } from "../../docs/person-word.js";
import { readContextUsage } from "../../memory/context-guard.js";
import type { Answer } from "./core.js";

const TAIL = 512 * 1024;

/** "claude-opus-5-6" as the tables of Claude Code write it: "Opus 5.6". A name of another shape stays as it is. */
export function modelName(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:\[1m\])?$/.exec(id);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : id;
}

/** The newest answer of the session itself (not of an agent it started) in these lines of a record. */
export function lastAnswer(text: string): { model: string; effort: string; at: string } | null {
  for (const line of text.split("\n").reverse()) {
    if (!line.includes('"type":"assistant"')) continue;
    try {
      const o = JSON.parse(line) as { isSidechain?: boolean; timestamp?: string; effort?: string; perTurnEffort?: string; message?: { model?: string } };
      const id = o.message?.model ?? "";
      if (o.isSidechain || !id || id.startsWith("<")) continue; // "<synthetic>": a line the host wrote itself
      return { model: modelName(id), effort: String(o.perTurnEffort ?? o.effort ?? ""), at: o.timestamp ?? "" };
    } catch { /* the first line of the part is cut */ }
  }
  return null;
}

export function sessionFacts(session: string): Answer {
  const file = transcriptOf(session);
  if (!file) return { ok: false, why: "none" };
  const fd = openSync(file, "r");
  let text: string;
  try {
    const size = fstatSync(fd).size, part = Buffer.alloc(Math.min(size, TAIL));
    readSync(fd, part, 0, part.length, size - part.length);
    text = part.toString("utf8");
  } finally { closeSync(fd); }
  const use = readContextUsage(file);
  return { ok: true, ...(lastAnswer(text) ?? {}), tokens: use?.tokens ?? null, full: use?.window ?? null, percent: use?.percent == null ? null : Math.round(use.percent) };
}
