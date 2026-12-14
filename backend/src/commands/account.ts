/**
 * `zemory account` (plan/42 §4): the agent accounts of this machine from the command line - the same routes as the Accounts
 * page, through `modules/accounts/client.ts`. An account is named by its number in the list, its e-mail (or a unique part of
 * it) or its id; `--agent <name>` picks the list when a number is in several.
 */
import { resolve } from "node:path";
import { accountsCall, accountsStatus, findAccount, keyOf, useAccount, type StatusGroup } from "../modules/accounts/client.js";

const USAGE = [
  "usage: zemory account                      every account, its usage and limit (--json)",
  "       zemory account use|swap [<x>]         switch the machine to <x>; no <x> = the next one on in the list",
  "       zemory account run <x> [<folder>]     a new terminal running Claude Code as <x>; the rest stay as they are",
  "       zemory account add [<agent>]          save the login the agent uses now (default claude-code)",
  "       zemory account add <service> --token - [--label <name>]   save a token read from stdin",
  "       zemory account enable|disable <x>     take <x> in or out of auto switch",
  "       zemory account reserve <x> <pct>      keep <pct>% of <x> unused (0 = the default limit)",
  "       zemory account map <x> [<folder>...]  folders tied to <x> (run opens the first); none = untie",
  "       zemory account move <x> <place>       put <x> at <place> in its agent's priority list",
  "       zemory account auto on|off [<agent>]  switch on its own when the account in use reaches its limit",
  "       zemory account alias <x> [<name>]     show <x> as <name>; no <name> = its e-mail again",
  "       zemory account remove <x>             forget <x>: its saved login and its settings (not the one in use)",
  "       zemory account export <file> --password -   every saved login in one file locked with a password read from stdin",
  "       zemory account import <file> --password -   take in what this machine lacks; a login of its own is kept",
  "       zemory account import --from cswap    take cswap's leftover logins into zemory once",
].join("\n");

const flag = (args: string[], name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
/** The words that are not flags or flag values. */
function words(args: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (["--agent", "--label", "--token", "--password", "--from"].includes(args[i])) { i++; continue; }
    if (!args[i].startsWith("--")) out.push(args[i]);
  }
  return out;
}

const fmtTime = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleString("en-GB", { hour12: false }).slice(0, 17) : "-");

export function formatStatus(groups: StatusGroup[]): string {
  const out: string[] = [];
  for (const g of groups) {
    out.push(`${g.agent} (${g.service})${g.auto ? "  · auto switch on" : ""}`);
    if (!g.accounts.length) out.push("  (no account)");
    for (const a of g.accounts) {
      const wins = a.windows.map((w) => `${w.name} ${Math.round(w.pct)}%`).join(" · ") || "no reading";
      const marks = [a.active ? "in use" : "", a.off ? "off" : "", a.saved ? "" : "not saved"].filter(Boolean).join(", ");
      out.push(`  ${a.active ? "*" : " "} ${String(a.rank ?? "").padStart(2)}. ${a.label}${marks ? `  [${marks}]` : ""}`);
      out.push(`        ${wins}  · limit ${a.limitPct ?? "-"}%${a.reservePct ? "" : " (no reserve: used up, then switched)"}  · read ${fmtTime(a.readAt)} (${a.source})${a.dirs?.length ? `  · folder ${a.dirs[0]}` : ""}`);
    }
  }
  return out.join("\n");
}

const check = (r: { ok?: boolean; error?: string }): void => { if (r?.ok === false) throw new Error(r.error ?? "failed"); };

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8").trim();
}

export async function cmdAccount(args: string[]): Promise<void> {
  const [verb, ...rest] = words(args);
  const agent = flag(args, "--agent");
  if (!verb || verb === "status" || verb === "ls") {
    const groups = await accountsStatus();
    console.log(args.includes("--json") ? JSON.stringify(groups, null, 2) : formatStatus(groups) || "no agent accounts on this machine");
    return;
  }
  if (verb === "help") { console.log(USAGE); return; }
  if (verb === "use" || verb === "swap") {
    const r = await useAccount(rest[0], agent ?? "claude-code");
    check(r);
    console.log(r.changed ? `now in use: ${r.label} (was ${r.from ?? "another"} login) - running sessions take it at their next token refresh` : `already in use: ${r.label}`);
    return;
  }
  if (verb === "add") {
    if (args.includes("--token")) {
      if (flag(args, "--token") !== "-") throw new Error("a token is read from stdin only: --token -");
      const r = await accountsCall("/accounts/add", { kind: "token", service: rest[0] ?? "", token: await readStdin(), label: flag(args, "--label") ?? "" });
      check(r);
      console.log(`saved: ${r.entry.label} (${r.entry.service})`);
      return;
    }
    const r = await accountsCall("/accounts/add", { kind: "capture", agent: rest[0] ?? "claude-code" });
    check(r);
    console.log(`saved: ${r.entry.label} (${r.entry.agent})`);
    return;
  }
  if (verb === "export" || verb === "import") {
    const t = await import("../modules/accounts/transfer.js");
    if (verb === "import" && flag(args, "--from") === "cswap") {
      const r = t.importFromCswap();
      console.log(r.taken.length ? `taken from cswap: ${r.taken.join(" · ")}` : "nothing to take from cswap", r.had ? `(${r.had} already in zemory)` : "");
      return;
    }
    if (!rest[0] || flag(args, "--password") !== "-") throw new Error(`zemory account ${verb} <file> --password -  (the password is read from stdin)`);
    const file = resolve(rest[0]), pw = await readStdin();
    if (verb === "export") {
      const r = t.exportAccounts(file, pw);
      console.log(`written: ${file} - ${r.accounts} account(s), ${r.files} vault file(s); it holds logins: carry it by hand, never through a synced folder`);
    } else {
      const r = t.importAccounts(file, pw);
      console.log(`imported: ${r.added} file(s) added, ${r.refreshed} login(s) renewed, ${r.kept} kept as they were, ${r.listed} account(s) listed`);
    }
    return;
  }
  if (verb === "auto") {
    const on = rest[0];
    if (on !== "on" && on !== "off") throw new Error("zemory account auto on|off [<agent>]");
    const a = rest[1] ?? agent ?? "claude-code";
    check(await accountsCall("/accounts/agent", { agent: a, auto: on === "on" }));
    console.log(`auto switch ${on} for ${a}`);
    return;
  }

  const groups = await accountsStatus();
  if (!rest[0]) throw new Error(`zemory account ${verb} <x>\n${USAGE}`);
  const { group, account } = findAccount(groups, rest[0], agent);
  const id = keyOf(account);
  if (verb === "run") {
    const r = await accountsCall("/accounts/run", { id, ...(rest[1] ? { dir: resolve(rest[1]) } : {}) });
    check(r);
    console.log(`terminal opened as ${r.label} in ${r.cwd}`);
  } else if (verb === "enable" || verb === "disable") {
    check(await accountsCall("/accounts/set", { agent: group.agent, id, off: verb === "disable" }));
    console.log(`${account.label}: ${verb}d`);
  } else if (verb === "reserve") {
    const pct = Number(rest[1]);
    if (!Number.isFinite(pct) || pct < 0 || pct > 95) throw new Error("reserve takes a percent from 0 to 95");
    check(await accountsCall("/accounts/set", { agent: group.agent, id, reservePct: pct }));
    console.log(`${account.label}: keeps ${pct}% unused${pct ? "" : " (default limit)"}`);
  } else if (verb === "map") {
    const dirs = rest.slice(1).map((d) => resolve(d));
    check(await accountsCall("/accounts/set", { agent: group.agent, id, dirs }));
    console.log(dirs.length ? `${account.label}: tied to ${dirs.join(" · ")}` : `${account.label}: no folder`);
  } else if (verb === "alias") {
    const name = rest.slice(1).join(" ").trim();
    check(await accountsCall("/accounts/set", { agent: group.agent, id, alias: name }));
    console.log(name ? `${account.label}: shown as ${name}` : `${account.label}: shown by its e-mail again`);
  } else if (verb === "remove") {
    check(await accountsCall("/accounts/remove", { agent: group.agent, id }));
    console.log(`${account.label}: removed from this machine`);
  } else if (verb === "move") {
    const place = Number(rest[1]);
    if (!Number.isInteger(place) || place < 1) throw new Error("move takes a place from 1");
    const order = group.accounts.map(keyOf).filter((k) => k !== id);
    order.splice(Math.min(place, order.length + 1) - 1, 0, id);
    check(await accountsCall("/accounts/agent", { agent: group.agent, order }));
    console.log(`${account.label}: place ${order.indexOf(id) + 1} of ${order.length} in ${group.agent}`);
  } else {
    throw new Error(`unknown verb "${verb}"\n${USAGE}`);
  }
}
