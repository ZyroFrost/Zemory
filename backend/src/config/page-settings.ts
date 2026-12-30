/**
 * What the page keeps for the person (theme, open screen, widths, order, folds, the wall of talks), one row each in `settings.db`: scope `page` for the
 * windows of this machine, `phone:<name>` for a phone, whose screen is its own. The page is served with all of it inside, so nothing is asked for at
 * its start (frontend/scripts/keep.js). Before this the browser kept it: that is taken in once per scope and left where it lies.
 */
import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { fromPerson, placeOf } from "../auth/person-door.js";
import { daemonLog } from "../logging/daemon-log.js";
import { putSettings, settingsIn, takenIn } from "./settings-store.js";

type Texts = Record<string, string | null>;
const BODY_MAX = 512 * 1024, NAME_MAX = 400;

/** The page with its settings in it, ahead of its scripts. */
export function withSettings(html: string, headers: IncomingHttpHeaders): string {
  const scope = placeOf(headers), kept = { taken: takenIn(scope), values: settingsIn({ scope }) };
  return html.replace("</head>", () => `<script>window.zKept=${JSON.stringify(kept).replace(/</g, "\\u003c")};</script></head>`);
}

/** Only texts under names of a sane length; anything else in the body is not the page's. */
function textsOf(v: unknown): Texts {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([k, x]) => k.length > 0 && k.length <= NAME_MAX && (x === null || typeof x === "string")));
}

/** `POST /page/settings`: `set` = what changed (null takes one away), `take` = what the browser held before. */
export async function pageSettingsRoute(req: IncomingMessage): Promise<{ ok: boolean; error?: string }> {
  if (req.method !== "POST" || !fromPerson(req.headers)) return { ok: false, error: "only the page itself writes its settings" };
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size <= BODY_MAX) parts.push(c as Buffer);
  }
  if (size > BODY_MAX) return { ok: false, error: "too much at once" };
  const scope = placeOf(req.headers);
  try {
    const body = JSON.parse(Buffer.concat(parts).toString("utf8")) as { set?: unknown; take?: unknown };
    const take = textsOf(body.take), set = Object.fromEntries(Object.entries(textsOf(body.set)).map(([k, v]) => [k, v ?? undefined]));
    const old = Object.keys(take).length ? (): Texts => ({ ...take, ...(settingsIn({ scope }) as Texts) }) : undefined; // what was set here since counts
    putSettings({ scope, old }, set);
    return { ok: true };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    daemonLog(`page: settings of ${scope} were not kept: ${error}`);
    return { ok: false, error };
  }
}
