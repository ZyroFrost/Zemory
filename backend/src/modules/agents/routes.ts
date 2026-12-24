/**
 * plan/44 — the HTTP routes of the management tree, one entry from `ui.ts`: GET /agents-tree (the tree and the templates on
 * HS) · POST /agents/add (a new agent of one repo, written into that repo's marker) · GET /agents/runs (the run ledger) ·
 * POST /agents/approve · /agents/reject (the person's button on a pending handoff, Rule_Gate_105 Do 6) · GET /agents/room (§5a; `?mem=0` = without the RAM of each process).
 */
import type { IncomingMessage } from "node:http";
import { listKnownProjects } from "../../projects.js";
import { approve, reject } from "./handoff.js";
import { drain } from "./queue.js";
import { agentRoom } from "./resources.js";
import { listRuns } from "./runs.js";
import { listTemplates } from "./templates.js";
import { addAgent, buildTree } from "./tree.js";

const MAX_BODY = 16 * 1024;

async function bodyOf(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error("request too large");
    chunks.push(c as Buffer);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : String(e) });

/** null = not a route of this module. */
export async function agentsRoute(req: IncomingMessage, p: string): Promise<unknown | null> {
  if (p === "/agents-tree") {
    try {
      return { ok: true, tree: buildTree(), templates: listTemplates().map(({ body: _b, ...t }) => t) };
    } catch (e) { return fail(e); }
  }
  if (req.method === "POST" && p === "/agents/add") {
    try {
      const b = await bodyOf(req);
      // only a repo this machine knows: the page names it by its registered root
      const repo = listKnownProjects().find((k) => k.root.toLowerCase() === String(b.root ?? "").toLowerCase());
      if (!repo) return { ok: false, error: "unknown repo" };
      return { ok: true, agent: addAgent(repo.local, b) };
    } catch (e) { return fail(e); }
  }
  if (p === "/agents/room") {
    try { return { ok: true, ...(await agentRoom(!/[?&]mem=0(&|$)/.test(req.url ?? ""))) }; } catch (e) { return fail(e); }
  }
  if (p === "/agents/runs") {
    try { return { ok: true, runs: listRuns().slice(-100).reverse() }; } catch (e) { return fail(e); }
  }
  if (req.method === "POST" && (p === "/agents/approve" || p === "/agents/reject")) {
    try {
      const b = await bodyOf(req);
      const id = String(b.id ?? "");
      if (p === "/agents/reject") return { ok: true, run: reject(id, String(b.note ?? "")) };
      const run = approve(id);
      return { ok: true, run, started: drain().includes(run.id) };
    } catch (e) { return fail(e); }
  }
  return null;
}
