/**
 * plan/45 §4a - what a session runs with, read from the end of its own record: the model and the effort of its newest answer, and how full its
 * context is against the point where that model compacts. The permission mode stands on its screen alone and comes with the events.
 */
import { transcriptOf } from "../../docs/person-word.js";
import { readContextUsage } from "../../memory/context-guard.js";
import type { Answer } from "./core.js";
import { newest } from "./last.js";

export function sessionFacts(session: string): Answer {
  const file = transcriptOf(session);
  if (!file) return { ok: false, why: "none" };
  const { model, effort, at, asked } = newest(file), use = readContextUsage(file);
  return { ok: true, ...(model ? { model, effort, at, asked } : {}), tokens: use?.tokens ?? null, full: use?.window ?? null, percent: use?.percent == null ? null : Math.round(use.percent) };
}
