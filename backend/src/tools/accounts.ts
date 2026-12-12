/**
 * plan/42 §4 — the MCP mirror of `zemory account`: an agent switches the account when the person asks for it. Each tool goes
 * through `modules/accounts/client.ts`, the same door as the CLI and the Accounts page (Cons_Core_117: a mirror, not a second
 * implementation).
 */
// the accounts module is loaded on the first account tool call, so the MCP server starts as lean as before
import { compactResult, errorResult as error, toolResult } from "./results.js";

const text = (value: unknown) => (typeof value === "string" ? toolResult(value) : compactResult(value));
const client = () => import("../modules/accounts/client.js");

type JsonObject = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

const ACCOUNT_ARG = { type: "string", description: "The account: its number in the list, its e-mail (or a unique part of it) or its id." };

export const ACCOUNT_TOOLS = [
  {
    name: "account_status",
    description:
      "The agent accounts of this machine (Claude Code, Codex): which one is in use, the usage of each window (5h, 7d), " +
      "each account's limit, whether it is off, its place in the priority list, and whether auto switch is on. Read only. " +
      "WHEN TO CALL: the person asks about usage, limits or accounts, and before account_use or account_run_command.",
    inputSchema: { type: "object", properties: { agent: { type: "string", description: "Only this agent's list (claude-code · codex)." } }, additionalProperties: false },
  },
  {
    name: "account_use",
    description:
      "Switch the whole machine to another Claude Code account. WHEN TO CALL: only when the person asked for a switch. Running " +
      "sessions take the new login at their next token refresh. The account is always named: read account_status, then pass " +
      "the one the person chose.",
    inputSchema: { type: "object", properties: { account: ACCOUNT_ARG }, required: ["account"], additionalProperties: false },
  },
  {
    name: "account_run_command",
    description:
      "The command that opens a new terminal running Claude Code as one account, leaving the machine's login and every other " +
      "terminal as they are. WHEN TO CALL: the person wants one terminal on another account. Run the returned command yourself.",
    inputSchema: {
      type: "object",
      properties: { account: ACCOUNT_ARG, folder: { type: "string", description: "Folder to open in; default its tied folder." } },
      required: ["account"],
      additionalProperties: false,
    },
  },
] as const;

const quote = (s: string): string => (/^[\w@.:\\/-]+$/.test(s) ? s : `"${s.replace(/"/g, "")}"`);

/** null = not an account tool. */
export async function callAccountTool(name: string, args: JsonObject) {
  if (!ACCOUNT_TOOLS.some((t) => t.name === name)) return null;
  try {
    const { accountsStatus, findAccount, keyOf, useAccount } = await client();
    if (name === "account_status") {
      const agent = str(args.agent);
      const groups = (await accountsStatus()).filter((g) => !agent || g.agent === agent);
      return text(groups.map((g) => ({
        agent: g.agent, auto: !!g.auto,
        accounts: g.accounts.map((a) => ({ place: a.rank, account: a.label, id: keyOf(a), inUse: a.active, off: !!a.off, limitPct: a.limitPct,
          windows: a.windows.map((w) => ({ name: w.name, pct: Math.round(w.pct), resetsAt: w.resetsAt })), readAt: a.readAt, source: a.source })),
      })));
    }
    if (name === "account_use") {
      // never a switch on an empty call: an agent (or a test walking every tool) must not change the machine's login by default
      if (!str(args.account)) return error("account_use needs the account to switch to - nothing was changed");
      const r = await useAccount(str(args.account));
      if (r?.ok === false) return error(String(r.error));
      return text(r.changed ? `In use now: ${r.label}. Running sessions take it at their next token refresh.` : `Already in use: ${r.label}.`);
    }
    const { account } = findAccount(await accountsStatus(), str(args.account), "claude-code");
    const folder = str(args.folder);
    return text({ command: `zemory account run ${quote(keyOf(account))}${folder ? ` ${quote(folder)}` : ""}`, account: account.label });
  } catch (e) {
    return error(e instanceof Error ? e.message : String(e));
  }
}
