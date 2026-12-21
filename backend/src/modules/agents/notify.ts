/**
 * plan/44 §5a · plan/41 — telling the person: a letter to `<this machine>/user` lands in this machine's inbox, where the
 * project chat and the paired phone show it. Used when a run ends, fails, runs out of budget or stalls, and by `zemory ask`
 * when an agent is stuck on a question only the person can answer. Failing to tell never fails the caller.
 */
import { hostname } from "node:os";
import { deliverHere, type MailEnvelope } from "../../memory/mail.js";

/** Sends `body` to the person from `repo`; null when it could not be delivered. */
export function tellPerson(repo: string, body: string, opts: { title?: string; replyTo?: string } = {}): MailEnvelope | null {
  try {
    return deliverHere({
      to: { host: hostname(), repo: "user" },
      body,
      from: { repo, ...(opts.title ? { title: opts.title } : {}) },
      ...(opts.replyTo ? { replyTo: opts.replyTo } : {}),
    });
  } catch {
    return null;
  }
}
