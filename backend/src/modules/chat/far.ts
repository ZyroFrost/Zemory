/**
 * plan/45 §7a - a session that lives on another paired machine. Reading it: the page's question goes over the live link to that machine, which
 * answers it as it answers a phone. Writing into it: the person's line travels as a letter (it waits in the outbox while that machine is away) and
 * is typed into the session where it lands; it stays a letter only where it cannot be typed.
 */
import type { IncomingMessage } from "node:http";
import { NOT_THE_PERSON, PHONE_HEADER, PHONE_NAME, fromPerson } from "../../auth/person-door.js";
import type { MailEnvelope } from "../../memory/mail.js";
import type { Answer } from "./core.js";

/** What a page may ask of the other machine, and nothing else: what a session shows and said, a stop, an answer to its question. */
const READS = /^\/(chat\/(events|facts|edits|file|words)|memory-session)\?/, ACTS = /^\/(chat\/stop|approval\/answer)\?/;
const OFF: Answer = { ok: false, off: true };

/** /chat/far?host=<machine>&path=<the call>. `off` = no live link to it now, or it does not know the call; `linked` = it answered. */
export async function far(req: IncomingMessage, q: URLSearchParams): Promise<Answer> {
  const host = q.get("host") ?? "", path = q.get("path") ?? "", acts = req.method === "POST";
  if (!(acts ? ACTS : READS).test(path)) return { ok: false, why: "path" };
  if (acts && !fromPerson(req.headers)) return { ok: false, error: NOT_THE_PERSON };
  let text = "";
  if (acts) for await (const c of req.setEncoding("utf8") as AsyncIterable<string>) if ((text += c).length > 256 * 1024) return { ok: false, why: "size" };
  const phone = req.headers[PHONE_HEADER] === undefined ? "" : String(req.headers[PHONE_NAME] ?? "");
  const { askMachine } = await import("../../memory/channel/links.js");
  const r = await askMachine(host, { method: acts ? "POST" : "GET", path, ...(text ? { body: Buffer.from(text) } : {}), ...(phone ? { phone } : {}) });
  if (!r || r.status >= 500) return OFF;
  try { if (r.status === 200) return { ...(JSON.parse(r.body.toString("utf8")) as Answer), linked: true }; } catch { /* no answer the page can read */ }
  return { ...OFF, linked: true };
}

type Send = (session: string, text: string, q: URLSearchParams, place: string) => Promise<Answer | null>;
/** A line of the person that came from another machine or a phone, for a session of this one. true = it stands in the session; false = it goes on as a
 *  letter. Where nobody can say whether it was typed it throws: the sender offers it again, and its mark keeps it from being typed twice. */
export async function typeLetter(env: MailEnvelope, send: Send): Promise<boolean> {
  if (!env.to.session) return false;
  const phone = /^phone-(.*)$/i.exec(env.from.host);
  const r = await send(env.to.session, env.body, new URLSearchParams({ client: env.id }), phone ? `phone:${phone[1]}` : `page@${env.from.host}`);
  if (r?.ok !== true && /^(late|gone|busy)$/.test(String(r?.why ?? ""))) throw new Error(`the session did not say whether the line was typed (${String(r?.why)})`);
  return r?.ok === true;
}
