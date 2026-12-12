/**
 * plan/42 — the HTTP routes of the Accounts page, one entry from `ui.ts`: GET /accounts-preview · POST /accounts/add · POST /accounts/use.
 * Adding an account answers with the listed entry only; a token never travels back.
 */
import type { IncomingMessage } from "node:http";
import { accountsPreview, withLiveUsage, type PreviewAccount, type PreviewGroup } from "./preview.js";
import { addToken, captureCurrent, listAccounts } from "./store.js";
import { useClaudeAccount } from "./switch.js";

const MAX_BODY = 64 * 1024;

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

/** The page's groups with every saved account in them: a row the page already has is marked saved, the others are added. */
function withSaved(groups: PreviewGroup[]): PreviewGroup[] {
  for (const e of listAccounts()) {
    let g = groups.find((x) => x.agent === e.agent);
    if (!g) { g = { agent: e.agent, service: e.service, accounts: [], web: [] }; groups.push(g); }
    const hit = g.accounts.find((a) => a.uuid === e.id || a.id === e.id || a.label === e.label);
    if (hit) { hit.saved = true; continue; }
    const row: PreviewAccount = { id: e.id, label: e.label, org: e.org, uuid: e.id, active: false, windows: [], source: "none", readAt: null, saved: true };
    g.accounts.push(row);
  }
  return groups;
}

/** null = not an accounts route. */
export async function accountsRoute(req: IncomingMessage, p: string): Promise<unknown | null> {
  if (p === "/accounts-preview") {
    const r = accountsPreview();
    return { ...r, groups: await withLiveUsage(withSaved(r.groups)) }; // saved-only rows get their reading too
  }
  if (req.method === "POST" && p === "/accounts/add") {
    try {
      const b = await bodyOf(req);
      const entry = b.kind === "capture" ? captureCurrent(String(b.agent ?? ""))
        : b.kind === "token" ? addToken(String(b.service ?? ""), String(b.token ?? ""), String(b.label ?? ""))
        : null;
      return entry ? { ok: true, entry } : { ok: false, error: "unknown kind" };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  if (req.method === "POST" && p === "/accounts/use") {
    try {
      const b = await bodyOf(req);
      if (b.agent !== "claude-code") return { ok: false, error: "only Claude Code accounts can be switched for now" };
      return useClaudeAccount(String(b.id ?? ""));
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return null;
}
