// Who may write as the person over HTTP: the app's own page in a browser they use, and a phone they paired. What comes through here counts as typed in the session
// it is written to (docs/person-letter.ts), and answers a permission question for them, so a script that calls the same address is turned away.
// The guard refuses the shell command that dresses up as either one (modules/guard/guard-src-14.ts).
import { randomUUID } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";

export const PHONE_HEADER = "x-zemory-phone";
/** Known to this process alone: the channel puts it on the call of a phone that has proved its token (memory/channel/index.ts). */
export const PHONE_KEY = randomUUID();
/** Beside the key: which phone it is. */
export const PHONE_NAME = "x-zemory-phone-name";
export const NOT_THE_PERSON = "only the Chat page and a paired phone write as the person - an agent writes with `zemory msg send`";

/** Where the person typed what this call carries, once `fromPerson` let it in: `page`, or `phone:<name>`. */
export const placeOf = (headers: IncomingHttpHeaders): string => (headers[PHONE_HEADER] === undefined ? "page" : `phone:${String(headers[PHONE_NAME] ?? "")}`);

/** A browser writes `sec-fetch-site` itself and no script of a page can; a page that a program drives says so itself (zSay in frontend/scripts/core.js). */
export function fromPerson(headers: IncomingHttpHeaders): boolean {
  if (headers[PHONE_HEADER] !== undefined) return headers[PHONE_HEADER] === PHONE_KEY;
  return headers["sec-fetch-site"] === "same-origin" && headers["x-zemory-driven"] === undefined;
}
