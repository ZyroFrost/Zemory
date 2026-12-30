/** What the chat does when the daemon starts (plan/45). */
import { getChatLive } from "../../config/settings.js";
import { bootLetters } from "../../jobs/mail-type.js";
import { typePersonLines } from "../../memory/mail-hooks.js";
import { chatUsed, connect } from "./core.js";
import { typeLetter } from "./far.js";
import { sendInto } from "./routes.js";
import { takeUp } from "./tune.js";

export function bootChat(): void {
  // §7a: a line the person wrote on another machine or a phone is typed into its session here, not left as a letter for the agent to read
  typePersonLines((env) => typeLetter(env, sendInto));
  // §6g: what an agent writes to another session is typed into it the same way
  bootLetters();
  // §6b: the hidden sessions of the last run get their keeper back
  if (chatUsed() && getChatLive()) void connect().then(() => takeUp());
}
