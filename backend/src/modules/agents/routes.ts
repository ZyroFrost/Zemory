/**
 * plan/44 — the HTTP routes of the management tree, one entry from `ui.ts`: GET /agents-tree (the tree and the templates on
 * HS) · POST /agents/add (a new agent of one repo, written into that repo's marker).
 */
import type { IncomingMessage } from "node:http";
import { listKnownProjects } from "../../projects.js";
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
  return null;
}
