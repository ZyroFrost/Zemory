/**
 * plan/42 prototype: the Accounts page drawn from what already sits on this machine — the account list and usage cache of
 * claude-swap, the newest Codex transcript's `rate_limits`, and zemory's own web slots. No network call, no write to any
 * agent's files: the page only shows the layout before the real accounts module is built. Every read fails open (an absent
 * file is an empty group, never an error).
 */
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { listConnections } from "../../memory/connections.js";
import { signedInLogin } from "./logins.js";
import { cachedUsage, refreshAllClaude, usageProblem } from "./usage.js";

export interface PreviewWindow { name: string; pct: number; resetsAt: string | null }
export interface PreviewAccount {
  id: string;
  label: string;
  org?: string;
  active: boolean;
  /** Codex only: whether it ran in the last day (the badge says "in use"; else "signed in"). */
  recent?: boolean;
  windows: PreviewWindow[];
  /** the service's own account id, when it is known (Claude: the uuid claude-swap keeps) */
  uuid?: string;
  /** zemory keeps this account's login in its vault (added on the Accounts page) */
  saved?: boolean;
  /** where the numbers came from, and when they were read there */
  source: "api" | "cache" | "transcript" | "none";
  readAt: string | null;
}
/** A web sign-in slot (plan/07 §16) as the merged account card shows it (plan/42 §5.4): who signed in, its state, the chats pulled. */
export interface PreviewWeb { platform: string; slot: string; connected: boolean; who?: string; state?: string; checkedAt?: string; messages?: number; watching?: boolean; canBorrow?: boolean }
export interface PreviewGroup { agent: string; service: string; accounts: PreviewAccount[]; web: PreviewWeb[] }

// outside files of unknown shape: every field is checked where it is read
type Loose = any;
const readJson = (p: string): Loose => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const isoOfSeconds = (s: unknown): string | null => (typeof s === "number" && s > 0 ? new Date(s * 1000).toISOString() : null);

/** Claude Code: the accounts claude-swap keeps, with the last good usage it cached (read only). */
function claudeAccounts(home: string): PreviewAccount[] {
  const dir = join(home, ".claude-swap-backup");
  const seq = readJson(join(dir, "sequence.json"));
  const usage = readJson(join(dir, "cache", "usage.json"))?.accounts ?? {};
  if (!seq?.accounts) return [];
  const order: number[] = Array.isArray(seq.sequence) ? seq.sequence : Object.keys(seq.accounts).map(Number);
  return order.map((n) => {
    const a = seq.accounts[String(n)] ?? {};
    const u = usage[String(n)] ?? {};
    const g = u.lastGood ?? {};
    const win = (name: string, w: Loose): PreviewWindow[] => (w && typeof w.pct === "number" ? [{ name, pct: w.pct, resetsAt: w.resets_at ?? null }] : []);
    const windows = [...win("5h", g.five_hour), ...win("7d", g.seven_day),
      ...((Array.isArray(g.scoped) ? g.scoped : []) as Loose[]).flatMap((s) => win(`7d · ${s.name}`, s))];
    return { id: String(n), label: String(a.email ?? `#${n}`), org: a.organizationName, uuid: a.uuid, active: seq.activeAccountNumber === n,
      windows, source: windows.length ? "cache" : "none", readAt: isoOfSeconds(u.fetchedAt) };
  });
}

/** The newest Codex transcripts (year/month/day folders, newest first), at most `max`. */
function newestTranscripts(root: string, max: number): string[] {
  const files: string[] = [];
  const walk = (d: string, depth: number): void => {
    let names: string[];
    try { names = readdirSync(d).sort().reverse(); } catch { return; }
    for (const n of names) {
      if (files.length >= max) return;
      if (depth < 3) walk(join(d, n), depth + 1);
      else if (n.endsWith(".jsonl")) files.push(join(d, n));
    }
  };
  walk(root, 0);
  return files;
}

/** The last `rate_limits` of the newest Codex transcripts that carry one, read from the tail of each file only. */
function codexLimits(home: string): { limits: Loose; at: string } | null {
  for (const f of newestTranscripts(join(home, ".codex", "sessions"), 20)) {
    try {
      const size = statSync(f).size, len = Math.min(size, 256 * 1024), buf = Buffer.alloc(len), fd = openSync(f, "r");
      try { readSync(fd, buf, 0, len, size - len); } finally { closeSync(fd); }
      const lines = buf.toString("utf8").split("\n").filter((l) => l.includes('"rate_limits"'));
      for (let i = lines.length - 1; i >= 0; i--) {
        try { const o = JSON.parse(lines[i]); if (o?.payload?.rate_limits) return { limits: o.payload.rate_limits, at: o.timestamp }; } catch { /* a cut first line */ }
      }
    } catch { /* unreadable file: try the next */ }
  }
  return null;
}

/** Codex: the signed-in identity (the e-mail claim of its id token, nothing else kept) and the transcript's limits. */
function codexAccounts(home: string): PreviewAccount[] {
  const auth = readJson(join(home, ".codex", "auth.json"));
  if (!auth) return [];
  let email = "Codex";
  try { email = JSON.parse(Buffer.from(String(auth.tokens?.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")).email ?? email; } catch { /* no claim */ }
  const rl = codexLimits(home);
  const win = (name: string, w: Loose): PreviewWindow[] => (w && typeof w.used_percent === "number" ? [{ name, pct: w.used_percent, resetsAt: isoOfSeconds(w.resets_at) }] : []);
  const windows = rl ? [...win("5h", rl.limits.primary), ...win("7d", rl.limits.secondary)] : [];
  // "in use" only when Codex ran in the last day; else it is just signed in (14/12, the person: "two in use? I do not use this one")
  const newest = newestTranscripts(join(home, ".codex", "sessions"), 1)[0];
  let recent = false;
  try { recent = !!newest && Date.now() - statSync(newest).mtimeMs < 24 * 3600_000; } catch { /* unreadable: not recent */ }
  return [{ id: "codex", label: email, active: true, recent, windows, source: windows.length ? "transcript" : "none", readAt: rl?.at ?? null }];
}

/** zemory's web slots of one platform, from the same rows as the Sources tree. */
function webSlots(platform: string): PreviewWeb[] {
  try {
    // two sources can sit on one platform's slot (claude.ai chats and Cowork): one slot, linked when either row is
    const by = new Map<string, PreviewWeb>();
    for (const r of listConnections()) {
      if (r.kind !== "web" || r.platform !== platform) continue;
      const slot = r.account ?? "main", had = by.get(slot);
      by.set(slot, { platform, slot, connected: r.connected || (had?.connected ?? false), who: r.detailArgs?.who ?? had?.who,
        state: r.connected || had?.connected ? "ok" : r.unknown ? "unknown" : (r.detailCode ?? had?.state), checkedAt: r.detailArgs?.at ?? had?.checkedAt,
        messages: (had?.messages ?? 0) + (r.messages ?? 0), watching: !!(r.watching || had?.watching), canBorrow: !!(r.canBorrow || had?.canBorrow) });
    }
    return [...by.values()];
  } catch { return []; }
}

/** A window whose reset time has passed since it was read holds nothing of that figure any more: it reads 0 % (its reset
 *  time stays, so the page says "reset"). 13/12: Codex showed 5 % and 1 % read from a transcript of 26/11 as if current. */
export function dropPastWindows(groups: PreviewGroup[], now = Date.now()): PreviewGroup[] {
  for (const g of groups) for (const a of g.accounts) {
    a.windows = (a.windows ?? []).map((w) => (w.resetsAt && Date.parse(w.resetsAt) < now ? { ...w, pct: 0 } : w));
  }
  return groups;
}

// One round of network reads at a time (Claude logins + Codex). 16/12, PC: the page waited for them - 7-17.6 s after Use.
let readsInFlight: Promise<void> | null = null, lastRoundAt = 0;
/** True while a round of usage reads runs in the background: the page asks again shortly for the fresh figures. */
export const usageReadsRunning = (): boolean => readsInFlight !== null;
/** The next withLiveUsage starts a round even within 30 s of the last one (a sign-in just finished: its row must read now). */
export const usageRoundDue = (): void => { lastRoundAt = 0; };

/** Every Claude Code row gets its own API reading (usage.ts), in use or not; the signed-in file decides which row is active.
 *  wait=false (the page): answer at once from the last readings, the round goes on behind (usageReadsRunning). */
export async function withLiveUsage(groups: PreviewGroup[], home = homedir(), wait = true): Promise<PreviewGroup[]> {
  // a round that ended under 30 s ago is not run again: the page's next read must not see refreshing for ever
  const fresh = !readsInFlight && Date.now() - lastRoundAt < 30_000;
  const reads = fresh ? Promise.resolve() : readsInFlight ?? (readsInFlight = Promise.all([refreshAllClaude(home), import("./codex-usage.js").then((m) => m.readCodexUsage(home))])
    .then(() => undefined, () => undefined).finally(() => { readsInFlight = null; lastRoundAt = Date.now(); }));
  if (wait) await reads;
  const claude = groups.find((g) => g.agent === "claude-code");
  const inUse = signedInLogin(home)?.uuid;
  for (const a of claude?.accounts ?? []) {
    if (inUse) a.active = a.uuid === inUse;
    const u = a.uuid ? cachedUsage(a.uuid) : null;
    // the last good reading is always shown (kept on disk, usage.ts); a failed newer read only adds why it is not newer (16/12)
    if (u?.windows.length) Object.assign(a, { windows: u.windows, source: "api", readAt: u.readAt }, usageProblem(a.uuid!) ? { usageProblem: usageProblem(a.uuid!) } : {});
    // why the row has no live figure; a login that is dead (refresh refused, none) drops its old cached figure (14/12: cswap's 0 %
    // of 27/11 stood beside a refused refresh), a passing failure (network, 5xx) keeps it until the read 30 s later
    else if (a.uuid && usageProblem(a.uuid)) Object.assign(a, { usageProblem: usageProblem(a.uuid) }, /^(refresh-|no-refresh)/.test(usageProblem(a.uuid) ?? "") ? { windows: [], source: "none" } : {});
  }
  // Codex is read live the same way (14/12, the person: shown and read like Claude); its transcript stays the fallback
  const codex = groups.find((g) => g.agent === "codex")?.accounts[0];
  if (codex) {
    const { cachedCodexUsage, codexUsageProblem } = await import("./codex-usage.js");
    const u = cachedCodexUsage();
    if (u?.windows.length) Object.assign(codex, { windows: u.windows, source: "api", readAt: u.readAt });
    else if (codexUsageProblem()) Object.assign(codex, { usageProblem: codexUsageProblem() });
  }
  return dropPastWindows(groups);
}

/** plan/42 phase 1 page with the live readings. */
export async function accountsPreviewLive(home = homedir()): Promise<{ groups: PreviewGroup[]; preview: true }> {
  const r = accountsPreview(home);
  return { ...r, groups: await withLiveUsage(r.groups, home) };
}

export function accountsPreview(home = homedir()): { groups: PreviewGroup[]; preview: true } {
  const groups: PreviewGroup[] = [
    { agent: "claude-code", service: "anthropic", accounts: claudeAccounts(home), web: webSlots("claude") },
    { agent: "codex", service: "openai", accounts: codexAccounts(home), web: webSlots("chatgpt") },
  ];
  return { groups: groups.filter((g) => g.accounts.length || g.web.length || existsSync(join(home, g.agent === "codex" ? ".codex" : ".claude"))), preview: true };
}
