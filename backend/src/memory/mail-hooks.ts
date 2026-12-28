// The mailbox as the links between machines use it (plan/40): what is owed, what arrived, what was taken. Apart from the store (mail.ts), so the
// channel holds no mail storage. Fail-open: mail never kills a sync.
import { byPerson, inboxLetter, markAcked, outgoingFor, receiveMail, type MailEnvelope } from "./mail.js";

export interface MailHooks {
  outgoing: (peerHost: string) => MailEnvelope[];
  /** A promise = the line is being typed into its session: acked once that settled, offered again when it failed. */
  receive: (env: MailEnvelope, fromHost: string) => void | Promise<void>;
  acked: (id: string) => void;
}

type TypeIn = (env: MailEnvelope) => Promise<boolean>;
let typeIn: TypeIn | null = null;
/** The daemon names who types a line of the person into its session (plan/45 §7a). Once typed it is a line of that session and no letter: the
 *  inbox never holds it, so no waiter wakes the session with it a second time. */
export const typePersonLines = (fn: TypeIn | null): void => { typeIn = fn; };

export function mailHooks(path?: string): MailHooks {
  return {
    outgoing: (h) => outgoingFor(h, path),
    receive: (env, from) => {
      if (!typeIn || !env.to.session || !byPerson(env, from) || inboxLetter(env.id, path)) return void receiveMail(env, from, path);
      return typeIn(env).then((typed) => { if (!typed) receiveMail(env, from, path); });
    },
    acked: (id) => void markAcked(id, path),
  };
}

/** Hands an arrived letter over and says how it ended: `done()` = taken, ack it; `done(why)` = not taken, the sender offers it again. */
export function takeLetter(hooks: MailHooks | undefined, env: MailEnvelope, from: string, done: (why?: string) => void): void {
  const failed = (e: unknown): void => done(e instanceof Error ? e.message : String(e));
  let typing: void | Promise<void>;
  try { typing = hooks?.receive(env, from); } catch (e) { return failed(e); }
  if (typing instanceof Promise) void typing.then(() => done(), failed);
  else done();
}
