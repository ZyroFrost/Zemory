/**
 * The one entry `ui.ts` calls for the routes of the modules: each module answers its own prefix (`/accounts…` · `/agents…`)
 * and is loaded only when one of its routes is asked. null = no module owns the path.
 */
import type { IncomingMessage } from "node:http";

export async function moduleRoute(req: IncomingMessage, p: string): Promise<unknown | null> {
  if (p.startsWith("/accounts")) return (await import("./accounts/routes.js")).accountsRoute(req, p);
  if (p.startsWith("/agents")) return (await import("./agents/routes.js")).agentsRoute(req, p);
  return null;
}
