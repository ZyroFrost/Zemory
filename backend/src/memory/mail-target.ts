// Who a letter goes to and who writes it (22/12: the zemory mailbox is the one channel between sessions, on this machine
// too, so the project chat holds every word they say to each other). `zemory msg send --to` takes a repo folder, a
// session title (`Dept-QA_Claude_22-12-2026`) or `<host>/<repo>`; a repo nobody knows is refused, never a letter lost.
import { readdirSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { listKnownProjects } from "../projects.js";
import { parseAddress, repoKey, sameHost, type MailAddress } from "./mail.js";
import { judgeSendPurpose, listPeers, liveNameOf, type PeerSession } from "./send-guard.js";
import { titleNamesRepo } from "./title-repo.js";

export interface Target {
  to: MailAddress;
  /** the open session that takes it, by name; "" when none is open (or on another machine) */
  live: string;
}
export interface Sender {
  repo: string;
  session?: string;
  title?: string;
}

/** The last folder of a path written for either system. */
const folderOf = (root: string): string => root.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";

/** The repo folder a word stands for: the folder itself, the form a title carries, or a whole session title. */
export function repoOfWord(word: string, repos: string[]): string | null {
  const part = /^(.+?)_[A-Za-z]+(?:_.+)?_\d{1,2}-\d{1,2}-\d{4}$/.exec(word)?.[1] ?? word;
  return repos.find((r) => repoKey(r) === repoKey(part)) ?? repos.find((r) => titleNamesRepo(part, r)) ?? null;
}

export function findTarget(
  raw: string,
  here = hostname(),
  peers: PeerSession[] = listPeers(),
  repos: string[] = listKnownProjects().map((p) => folderOf(p.root)),
): Target | { error: string } {
  const word = raw.trim();
  if (/^(uds|bridge):/i.test(word)) return { error: "a Claude Code address is not a mailbox: write --to <repo>" };
  const addr = word.includes("/") ? parseAddress(word) : { host: here, repo: word };
  if (!addr) return { error: "--to takes <repo> or <host>/<repo>" };
  if (!sameHost(addr.host, here) || repoKey(addr.repo) === "user") return { to: addr, live: "" };
  const repo = repoOfWord(addr.repo, [...new Set([...peers.map((p) => p.repo), ...repos])]);
  if (!repo) return { error: `no repo of this machine is called "${addr.repo}" (zemory peers lists the open sessions)` };
  const open = peers.filter((p) => repoKey(p.repo) === repoKey(repo));
  const named = open.find((p) => !!p.title && p.title === (addr.title ?? addr.repo)); // one session of the repo by its title
  const one = named ?? open.find((p) => p.chosen) ?? open[0];
  return { to: { ...addr, host: here, repo, ...(named?.title ? { title: named.title } : {}) }, live: one ? one.title || one.name || "its session" : "" };
}

/** The session this command runs in (Claude Code sets its id for every command it starts). */
export function senderHere(repo: string, env: NodeJS.ProcessEnv = process.env): Sender {
  const session = env.CLAUDE_CODE_SESSION_ID || env.CLAUDE_SESSION_ID || "";
  const title = session ? liveNameOf(session) : null;
  return { repo, ...(session ? { session } : {}), ...(title ? { title } : {}) };
}

function transcriptOf(session: string): string {
  const dir = join(process.env.ZEMORY_CLAUDE_HOME || join(homedir(), ".claude"), "projects");
  try {
    for (const d of readdirSync(dir)) if (readdirSync(join(dir, d)).includes(`${session}.jsonl`)) return join(dir, d, `${session}.jsonl`);
  } catch {
    /* no transcript: nobody has spoken here */
  }
  return "";
}

/** null = the letter goes; otherwise why not (Rule_Gate_89: a letter carries work for the reader, or answers them). */
export function letterRefused(o: { target: Target; body: string; me: Sender; reply: boolean }): string | null {
  const { to } = o.target;
  if (o.reply || !sameHost(to.host, hostname()) || repoKey(to.repo) === "user") return null;
  return judgeSendPurpose(to.repo, o.body, o.me.session ? transcriptOf(o.me.session) : "");
}
