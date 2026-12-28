/**
 * plan/44 §4 — the agent templates on HS (`_Store/04_AGENTS/Agent_<Name>/Agent_<Name>.md`): the shared part of an agent
 * (job · model · tools · write level · budget) and its instructions. A repo's own agent is built from one of them.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { STORE_DIR } from "../../docs/store.js";
import { listDir } from "../../util/list-dir.js";
import { LAW_REVIEWER } from "../review/mould.js";

export type WriteLevel = "none" | "workspace" | "dir";

export interface AgentTemplate {
  name: string;
  title: string;
  version: number;
  job: string;
  model: string;
  tools: string[];
  write: WriteLevel;
  /** 0 = no cap. */
  budgetUsd: number;
  /** the instructions below the front matter */
  body: string;
}

const WRITE_LEVELS: WriteLevel[] = ["none", "workspace", "dir"];

/** The front matter of a template (`key: value`, `key: [a, b]`) and the text below it. */
function parse(text: string): { meta: Record<string, string | string[]>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta: Record<string, string | string[]> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const v = kv[2].trim();
    meta[kv[1]] = v.startsWith("[") && v.endsWith("]") ? v.slice(1, -1).split(",").map((x) => x.trim()).filter(Boolean) : v;
  }
  return { meta, body: m[2].trim() };
}

const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);

/** Every template on HS; a folder whose file is missing or has no name is skipped. */
export function listTemplates(storeDir = STORE_DIR): AgentTemplate[] {
  const shelf = join(storeDir, "04_AGENTS");
  const out: AgentTemplate[] = [];
  for (const { name: dir, abs, isDir } of listDir(shelf) ?? []) {
    if (!isDir || !dir.startsWith("Agent_")) continue;
    const file = join(abs, `${dir}.md`);
    if (!existsSync(file)) continue;
    const { meta, body } = parse(readFileSync(file, "utf8"));
    const name = str(meta.name);
    if (!name) continue;
    const write = str(meta.write, "none") as WriteLevel;
    out.push({
      name, title: str(meta.title, name), version: Number(meta.version) || 1, job: str(meta.job), model: str(meta.model),
      tools: Array.isArray(meta.tools) ? meta.tools : [], write: WRITE_LEVELS.includes(write) ? write : "none",
      budgetUsd: Number(meta.budgetUsd) || 1, body,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** An agent the app runs by itself: what it is and what it is told is code of the app, no part of HS. The marker of the repo names it like
 *  every agent, but no repo adds one, no file of it is built and nobody hands it work. */
export const ownTemplate = (name: string): AgentTemplate | undefined => (name === LAW_REVIEWER.name ? LAW_REVIEWER : undefined);

export const isWriteLevel = (v: unknown): v is WriteLevel => WRITE_LEVELS.includes(v as WriteLevel);
