// Scoped sync/recall — a provenance TREE over the memory plus an EXCLUDE list so
// the user can leave "shared" lanes out of sync and recall WITHOUT deleting them
// (spec: docs/plan/08_scoped_sync.md). Built on the columns already stamped on
// every session (origin / host / source) — no new store, no migration. The same
// exclude list drives three surfaces: recall (search.ts), and both directions of
// sync (share.ts export + merge). Data stays in the local DB either way.

import { hostname } from "node:os";
import { Worker } from "node:worker_threads";
import { type MemoryDB, currentMemoryDb, openMemory } from "./db.js";
import { allAdapters } from "./adapters/index.js";
import { getScopeExclude, getWebAuth, getWebPull, type ScopeLane } from "../config/settings.js";
import { accountsOf, isEmail, slotOfIdentity, webLaneLinked } from "./webslots.js";
import { findBorrowSource } from "./borrowcookies.js";
import { tr } from "../i18n/index.js";
import { type ConnectionRow } from "./connections.js";

export type { ScopeLane };

/** The running machine — stamped the same way as `host` at ingest (`ingest.ts`), so it can be compared with machine rows. */
const thisHost = hostname() || "unknown";

export interface ScopeSession {
  origin: string;
  host: string | null;
  source: string;
  /** v24 — the account slot; null = an older session with no stamp yet. */
  account?: string | null;
}

/**
 * Stable key for a lane selector — UI toggle identity + dedup.
 *
 * 🔴 NOT GIVEN and EMPTY STRING must yield two DIFFERENT keys. The old version used `?? ""` for both, so
 * the lane `{source:'claude-web'}` (the whole source) and `{source:'claude-web', account:''}` (the
 * "(unknown)" group) produced **the same key** — two different rows on the tree sharing one toggle
 * identity, i.e. clicking one row made `mark()` mark the other too. The same trap was already sitting
 * in `host` (the "(unknown machine)" lane uses `host:''`), just nobody had touched it yet.
 * The `*` mark is the sentinel for "not given": it is not a valid value of origin/host/source/account.
 */
const laneField = (v: string | undefined): string => (v === undefined ? "*" : v);

export function laneKey(l: ScopeLane): string {
  return `o=${laneField(l.origin)}|h=${laneField(l.host)}|s=${laneField(l.source)}|a=${laneField(l.account)}`;
}

/** Does one exclude lane match a given session? An empty lane matches nothing
 *  (guard against an all-wildcard selector silently hiding the whole memory). */
export function laneMatches(lane: ScopeLane, s: ScopeSession): boolean {
  let any = false;
  if (lane.origin !== undefined) {
    if (lane.origin !== s.origin) return false;
    any = true;
  }
  if (lane.host !== undefined) {
    if (lane.host !== (s.host ?? "")) return false;
    any = true;
  }
  if (lane.source !== undefined) {
    if (lane.source !== s.source) return false;
    any = true;
  }
  if (lane.account !== undefined) {
    // The lane account="" is the "(unknown)" group — it matches exactly the sessions NOT yet stamped (NULL). This is a
    // REAL lane, not a wildcard: folding it into 'main' would mislabel old data.
    if (lane.account !== (s.account ?? "")) return false;
    any = true;
  }
  return any;
}

/** Is a session excluded by any lane in the list (default = the saved list)? */
export function isExcluded(s: ScopeSession, lanes: ScopeLane[] = getScopeExclude()): boolean {
  return lanes.some((l) => laneMatches(l, s));
}

/** Does exclude lane `l` cover (is a prefix of) node lane `n`? Used to grey out a
 *  child in the UI when an ancestor lane already excludes it. */
function laneCovers(l: ScopeLane, n: ScopeLane): boolean {
  if (l.origin !== undefined && l.origin !== n.origin) return false;
  if (l.host !== undefined && l.host !== n.host) return false;
  if (l.source !== undefined && l.source !== n.source) return false;
  if (l.account !== undefined && l.account !== n.account) return false;
  return l.origin !== undefined || l.host !== undefined || l.source !== undefined || l.account !== undefined;
}

/**
 * A positive SQL match for the exclude lanes against a sessions-table alias, e.g.
 * `(COALESCE(a.origin,'local')=? AND a.source=?) OR (...)`. Callers use it as-is
 * to DELETE excluded rows (export) or negated (`NOT (...)`) to skip them (merge).
 * Returns an empty match when there is nothing to exclude.
 */
export function laneSqlClause(alias: string, lanes: ScopeLane[]): { match: string; params: unknown[] } {
  const parts: string[] = [];
  const params: unknown[] = [];
  for (const l of lanes) {
    const conds: string[] = [];
    if (l.origin !== undefined) {
      conds.push(`COALESCE(${alias}.origin,'local') = ?`);
      params.push(l.origin);
    }
    if (l.host !== undefined) {
      conds.push(`COALESCE(${alias}.host,'') = ?`);
      params.push(l.host);
    }
    if (l.source !== undefined) {
      conds.push(`${alias}.source = ?`);
      params.push(l.source);
    }
    if (l.account !== undefined) {
      // `COALESCE(...,'')` so the "(unknown)" lane (`account:""`) matches the NULL rows correctly. Without
      // this branch, unticking an account would still stop the PULL but would NOT filter at sync time — i.e.
      // exactly the kind of checkbox lying about itself that the `account` dimension was born to kill.
      conds.push(`COALESCE(${alias}.account,'') = ?`);
      params.push(l.account);
    }
    if (conds.length) parts.push(`(${conds.join(" AND ")})`);
  }
  return { match: parts.join(" OR "), params };
}

export interface ScopeNode {
  key: string; // laneKey of this node's selector (toggle identity)
  label: string;
  lane: ScopeLane; // the selector to exclude/include when this node is toggled
  sessions: number;
  messages: number;
  excluded: boolean; // this exact lane is in the exclude list
  effectiveExcluded: boolean; // excluded by this lane OR an ancestor lane
  /** true = zemory SUPPORTS this source but has NO data yet. Shown so the user knows it
   *  exists and knows how to ingest it; hiding it creates the vicious circle "to get data you must tick,
   *  to tick you must have data" (user 2026-07-27). */
  empty?: boolean;
  /**
   * The HEALTH of a ticked WEB source — added 2026-08-28.
   *
   * Why it must exist: the Sources table used to draw only **the checkbox + message count**, so a lane that stopped arriving
   * 24 days ago looked exactly like a lane running fine — the number still big, still green. The user caught
   * exactly this (*"I see it always green and it never reports anything"*), and it is the "empty shell" that
   * `02_RULES §Bề mặt CHẾT THEO nền` calls the WORST kind of breakage: it does not report an error, it lies.
   *
   * The accompanying law (user settled the same day): *"any source that is checked and fails to pull must
   * be reported"* ⇒ this field is ONLY absent when the lane is not web, or the lane is unticked.
   */
  /**
   * The LINK STATE of this row itself — web AND local.
   *
   * Renamed from `web` and opened to local on 2026-08-28, because a half merge is no merge: the web sources were removed
   * from the table below, yet `Claude Code` · `Codex` · `Continue` were still there, WHILE the
   * Local tree above already had exactly those lines. The user pointed it out at once: *"if it's merged up then the one below should be gone,
   * why is it still there"*. With this field on every leaf, the table below has nothing left to say and was removed entirely.
   */
  conn?: {
    /** `web` = must log in through the browser · `local` = a store on disk. Decides the action on click. */
    kind: "web" | "local";
    /** Local of ANOTHER MACHINE (synced in): the disk cannot be examined, so it is judged by "is data still arriving"
     *  (`staleDays`). A machine stopped ≥30 days = an archive store, not an error (user settled 2026-08-29). */
    remote?: boolean;
    /** PARENT row (source · machine): number of children currently ⚠ / total children — the parent aggregates its children, it does not measure itself. */
    bad?: number;
    kids?: number;
    /**
     * CONNECTED or not (login session still alive) — `null` = never checked.
     *
     * Different from `state` below, and must stand NEXT to it: *"connected"* answers **can it pull**,
     * *"state"* answers **how did the last pull go**. A source can be CONNECTED without ever having pulled,
     * or have LOST ITS SESSION while its last pull (long ago) is still "ok". Merging the two into one
     * light loses exactly the information the user needs to know whether to CLICK or just WAIT.
     *
     * Before 2026-08-28 this clause lived only in the separate "Links" table below — the user pointed out that was
     * exactly the unmerged spot: *"the link checks must sit right after the source checks"*.
     */
    linked: boolean | null;
    /** Platform + slot so the reconnect button knows whom to call (`platform`, `account`). */
    platform?: string;
    account?: string;
    /** The real account NAME (email at the login check) — shown directly on the row (user settled
     *  2026-08-28). Only present once connected; this is how the user tells apart two
     *  claude lines of two different accounts. */
    who?: string;
    /** There is a session in the real browser ⇒ it can be borrowed, no password typing needed. */
    canBorrow?: boolean;
    /** The latest automatic pull: `ok` completed · `fail` tried and missed · `never` not once yet ·
     *  `loginOnly` a CONNECT-ONLY tier platform (`plan/07 §17`) — logged in, pull path not built yet. The last tier
     *  must be SEPARATE: merging it into `fail` falsely accuses the user of a broken login, merging it into `ok` promises a pull happened. */
    state: "ok" | "fail" | "never" | "loginOnly";
    /** The reason when it missed (`need-login` · `no-browser` · `error`…) — so the surface says the RIGHT thing to do. */
    status?: string;
    /** The latest pull (ISO), success or failure. */
    at?: string;
    /** Days since the lane's NEWEST MESSAGE — what the user really wants to know. */
    staleDays?: number;
    /** The explanation sentence of a LOCAL source (store path, or why it is not connected) — the same content
     *  the old "Links" table gave, now shown in the detail box when the badge is clicked. */
    detail?: string;
    detailCode?: string;
  };
  children?: ScopeNode[];
}

interface LaneRow {
  origin: string;
  host: string;
  source: string;
  /** v24 — account slot; "" = session not yet stamped (the "(unknown)" group). */
  account: string;
  sessions: number;
  messages: number;
}

/**
 * Provenance tree for the UI: Local → machine → agent, and Web → platform, each
 * node carrying session/message counts and its current exclude state. Purely
 * derived — GROUP BY over `sessions`, then assembled in JS.
 */
export function scopeTree(dbPath: string = currentMemoryDb(), lanes: ScopeLane[] = getScopeExclude()): ScopeNode[] {
  const db: MemoryDB = openMemory(dbPath);
  let rows: LaneRow[];
  try {
    rows = db
      .prepare(
        `SELECT COALESCE(origin,'local') AS origin,
                COALESCE(host,'')         AS host,
                source,
                COALESCE(account,'')      AS account,
                COUNT(*)                       AS sessions,
                COALESCE(SUM(message_count),0) AS messages
           FROM sessions
          GROUP BY COALESCE(origin,'local'), COALESCE(host,''), source, COALESCE(account,'')`,
      )
      .all() as LaneRow[];
  } finally {
    db.close();
  }
  // The letters between machines are not a source of their own (13/12, the person: a letter is part of the session that sent or
  // got it - and it is: the sessions' transcripts carry it). Their threads (`mail-gm.ts` MAIL_SOURCE) stay in GM only as the net
  // for a letter no session printed; the tree neither shows nor counts them.
  rows = rows.filter((r) => r.source !== "zemory-mail");

  // THE STANDARD SET: every source zemory supports, including sources with NO data yet. Before, the tree was only
  // built from `GROUP BY sessions`, so a new adapter (e.g. claude-web) was invisible until
  // its first capture — and to capture, the user first had to know it existed. A vicious
  // circle. Now empty lanes still show, flagged `empty` so the UI says clearly "no data yet".
  //
  // 🔴 LIMITED 2026-09-11 (user settled after asking twice: *"for this I should have to click add new source
  // for it to appear"*): the clause above only holds for **LOCAL** sources — `memory scan` finds them on its own, so
  // laying them out in advance makes sense. Not for **WEB** sources: a web platform only exists after the USER
  // picks it and logs in. Laying out every platform zemory supports makes the tree look as if already connected to things
  // they have never touched — and the more platforms, the more cramped the tree gets with things nobody uses (declaring two more
  // Microsoft Copilots made it obvious).
  //
  // The vicious circle ("to see you need data, to have data you need to see") does NOT come back: the
  // DISCOVERY place is now the **＋ Add source** box — it builds its list from `WEB_PLATFORMS`, so it shows ALL
  // platforms with their real state. Two surfaces, two roles: the tree = *"what my memory has"*, the Add box =
  // *"what zemory supports"*. A web platform never touched has nothing to tick; laying it out only adds clutter.
  // "In use" is measured by the `webAuth` REGISTER (connected at some point), NOT by the existence of a profile folder:
  // the folder itself is something a probe round can create, so using it as the yardstick dirties the yardstick.
  const usedPlat = new Set(Object.keys(getWebAuth()).map((k) => k.split("#")[0]));
  const seen = new Set(rows.map((r) => `${r.origin}|${r.source}`));
  for (const a of allAdapters()) {
    const origin = a.origin ?? "local";
    if (seen.has(`${origin}|${a.source}`)) continue;
    // A web platform never connected and with no messages ⇒ NO row is built. (Local is laid out as before.)
    if (origin === "web" && !usedPlat.has(a.source.replace(/-(web|cowork)$/u, ""))) continue;
    // empty host: a source with no data yet is not attached to any machine.
    rows.push({ origin, host: "", source: a.source, account: "", sessions: 0, messages: 0 } as LaneRow);
  }

  const mark = (lane: ScopeLane): { excluded: boolean; effectiveExcluded: boolean } => ({
    excluded: lanes.some((l) => laneKey(l) === laneKey(lane)),
    effectiveExcluded: lanes.some((l) => laneCovers(l, lane)),
  });

  const originOrder = ["local", "web"];
  const out: ScopeNode[] = [];
  for (const origin of [...originOrder, ...[...new Set(rows.map((r) => r.origin))].filter((o) => !originOrder.includes(o))]) {
    const orows = rows.filter((r) => r.origin === origin);
    if (!orows.length) continue;
    const originLane: ScopeLane = { origin };
    const originNode: ScopeNode = {
      key: laneKey(originLane),
      label: origin === "local" ? "Local" : origin === "web" ? "Web chat" : origin, // superfluous "(agents)" — user 2026-08-29
      lane: originLane,
      sessions: sum(orows, "sessions"),
      messages: sum(orows, "messages"),
      ...mark(originLane),
      children: [],
    };

    // Read ONCE for the whole local branch (it probes the disk + reads `known_stores`); calling it inside the loop would
    // repeat exactly that probe for every machine × every agent.
    const conns = origin === "local" ? safeConnections(dbPath) : [];
    const newestHost = origin === "local" ? newestPerHostSource(dbPath) : {};
    if (origin === "local") {
      // Local → machine → agent
      for (const host of [...new Set(orows.map((r) => r.host))].sort()) {
        const hrows = orows.filter((r) => r.host === host);
        const hostLane: ScopeLane = { origin, host };
        const hostNode: ScopeNode = {
          key: laneKey(hostLane),
          label: host || "(unknown machine)",
          lane: hostLane,
          sessions: sum(hrows, "sessions"),
          messages: sum(hrows, "messages"),
          ...mark(hostLane),
          children: hrows
            .slice()
            .sort((a, b) => b.sessions - a.sessions)
            .map((r) => {
              const lane: ScopeLane = { origin, host, source: r.source };
              const lm = mark(lane);
              return {
                key: laneKey(lane),
                label: r.source,
                lane,
                sessions: r.sessions,
                messages: r.messages,
                empty: r.sessions === 0, // source supported but nothing ingested yet
                ...lm,
                // LOCAL sources also carry their state right on the row — that is the condition for removing entirely
                // the "Links" table below (it only repeated exactly these lines).
                // ONLY rows of THIS MACHINE can examine the store on disk. Rows of another machine (synced
                // in) having no store here is CORRECT, not broken — the old version put ⚠ "store lost"
                // on DESKTOP's codex/lmstudio/continue (path `C:\Users\Zyro\…`) on machine
                // MAY-A: a false alarm (user 2026-08-29). Another machine ⇒ no `conn` attached.
                ...(lm.effectiveExcluded
                  ? {}
                  : host === thisHost
                    ? { conn: localHealth(r.source, conns) }
                    : { conn: remoteHealth(newestHost[`${host} ${r.source}`]) }),
              };
            }),
        };
        hostNode.conn = aggregateConn(hostNode.children ?? []);
        originNode.children!.push(hostNode);
      }
    } else {
      // Web → platform (source), flat. Aggregate across machines so one platform
      // is ONE node (a bundle merged from another PC stamps its own host, but the
      // lane we exclude is per-platform, not per-machine).
      const bySource = new Map<string, { sessions: number; messages: number }>();
      for (const r of orows) {
        const acc = bySource.get(r.source) ?? { sessions: 0, messages: 0 };
        acc.sessions += r.sessions;
        acc.messages += r.messages;
        bySource.set(r.source, acc);
      }
      const pull = getWebPull();
      const newest = newestPerSource(dbPath);
      for (const [source, acc] of [...bySource.entries()].sort((a, b) => b[1].sessions - a[1].sessions)) {
        const lane: ScopeLane = { origin, source };
        const m = mark(lane);
        // THE FOURTH LEVEL — one row per ACCOUNT SLOT (v24, user settled 2026-08-28: *"what if it pulls from
        // several accounts? … there could be 2 different claude lines with 2 different account names"*).
        //
        // Two sources combined, deliberately:
        //  · slots with DATA in the store (`GROUP BY account`) — what ticking/unticking can filter;
        //  · slots with a browser PROFILE that has not pulled anything yet — if dropped, a just-added account
        //    would be invisible until its first pull, exactly the vicious circle the `empty` flag
        //    was born to break ("to see you need data, to have data you need to see").
        const srows = orows.filter((r) => r.source === source);
        const slots = new Map<string, { sessions: number; messages: number }>();
        for (const r of srows) {
          const a = slots.get(r.account) ?? { sessions: 0, messages: 0 };
          a.sessions += r.sessions;
          a.messages += r.messages;
          slots.set(r.account, a);
        }
        // 🔴 DROP the placeholder row of a source with NO DATA YET (user reported 2026-09-10: after logging into Gemini
        // they saw "a phantom account with no name" appear). The §STANDARD SET block above deliberately pushes a row
        // `{account:"", sessions:0}` for every adapter with no messages yet — so a NEW source is not invisible.
        // Right at the SOURCE level, but it must not drop down to the ACCOUNT level: "(no account attached)"
        // means *there are old sessions not yet stamped with an identity*, and here there are no sessions at all.
        // Measured consequence: `gemini-web` spawned an empty child carrying `linked:false` ⇒ ⚠ forever, and
        // the parent row aggregated `bad:2/kids:2` so it was ⚠ too — reporting "not connected" for an account that IS connected.
        if (slots.get("")?.sessions === 0) slots.delete("");
        // 🔴 ONLY REAL slots may become rows — a REAL slot = **has logged in successfully at least
        // once** (`webAuth[..].ok`), or **currently has data** in the store.
        //
        // Why (user settled 2026-08-28, verbatim: *"if it's not linked it won't show, no damn
        // way it stores junk info for account 2"*): `accountsOf` lists by profile FOLDER,
        // and a folder is created as soon as "＋ add account" is clicked — even when the user
        // closes the window without logging in. Result: an empty shell with 0 messages, never connected, standing
        // on the tree as a row that is ⚠ FOREVER. That is not a warning, it is junk — and junk of this
        // kind makes people ignore real warnings too.
        const auth = getWebAuth();
        const plat = source.replace(/-(web|cowork)$/u, "");
        // ROW KEY = IDENTITY (email) when known, the slot when not yet known (see `webslots.accountKey`).
        // A slot that has logged in but has no data yet: its row carries the logged-in email — and if
        // that email already has a row (old data) then NO second row is spawned. Conversely, the data of
        // an email no slot is logged into any more still keeps its own row, showing "not connected" — that is
        // the "show the accounts side by side" the user asked for on 2026-08-28.
        // Which row keys were spawned by THIS login round itself (a connected slot with no messages yet). It must be
        // remembered, not inferred backwards: a key that is a slot name (`main`) can come from TWO completely different
        // sources — a slot just logged into (KNOWN who), or an old-generation session not yet stamped with an identity (NOT
        // known who). Looking at the string the two cases are identical; only the origin tells them apart.
        // 🔴 AND when the key is a slot name, THAT SLOT IS THE ORIGIN — even when the row already existed from
        // sessions (fix of 2026-09-11, the user spotted it by eye on the Sources tree).
        //
        // The measured bug: a platform whose identity is NOT AN EMAIL (M365 returns the display name *"Nguyễn Đức Huy -
        // CNTT"*, GitHub returns the login name) makes `accountKey` fall back to the SLOT NAME, so pulled sessions get stamped
        // `account='main'`. The loop below meets `slots.has("main")` ⇒ **skips** ⇒ `fromAuth`
        // never contains `main` ⇒ the label falls into *"(no account attached)"* and `known=false` ⇒
        // `linked:false` ⇒ **⚠**. I.e.: PULLING DATA SUCCESSFULLY TURNED THE ROW INTO AN ALARM —
        // measured for real 09-11: `m365copilot-web` 6 sessions · 116 messages carrying ⚠, while the store recorded
        // `webAuth.m365copilot = {ok:true, who:"Nguyễn Đức Huy - CNTT"}`.
        //
        // Why marking an EXISTING row is safe and does not break the law *"do not paste the current owner onto data
        // of unknown owner"* (user settled 2026-08-28): the "unknown owner" row carries an **EMPTY** key (`""`, label
        // *"(no account attached)"*, handled separately above), while a key that is a SLOT NAME only comes from exactly one
        // path — that slot's own pull stamping it through `accountKey(who, slot)`. Its owner is
        // "whoever is logged into this slot", and that is exactly what `webAuth` records.
        const fromAuth = new Set<string>();
        for (const a of webSlotsOf(source)) {
          const rec = auth[a === "main" ? plat : `${plat}#${a}`];
          if (rec?.ok !== true) continue;
          const key = isEmail(rec.who) ? rec.who : a;
          if (!slots.has(key) && !slots.has(a)) {
            slots.set(key, { sessions: 0, messages: 0 });
            fromAuth.add(key);
          } else if (!isEmail(rec.who) && slots.has(a)) {
            // Identity that is NOT an email ⇒ the slot name IS the row's official key (there is no other key
            // for sessions to land on), so the existing row belongs to this slot as well.
            // ⛔ Deliberately NOT applied to platforms that return an EMAIL: there `restampAccount` has already moved every session of the
            // current account to the email row, so what remains under the slot-name key are sessions NOT
            // listed by the platform (deleted, or of a previous account) — pasting the logged-in person's name
            // onto them is exactly the "inventing an identity" the user forbade on 2026-08-28.
            fromAuth.add(a);
          }
        }
        // ONE MOULD for every web source: source row → ACCOUNT rows below, even when there is only
        // one. (The version of the afternoon of 2026-08-28 only expanded at ≥2 ⇒ chatgpt stuck its email onto the source row while
        // claude split rows — user: *"the gpt one is stuck onto one line again"*.) It only does not expand
        // when there is NO real slot at all (never logged in, no data) — then there is nothing to lay out.
        const realSlots = [...slots.keys()].filter((a) => a !== "");
        const onlyUnknown = realSlots.length === 0;
        const kids = onlyUnknown
          ? undefined
          : [...slots.entries()]
              .sort((x, y) => y[1].sessions - x[1].sessions)
              .map(([account, a]) => {
                const kl: ScopeLane = { origin, source, account };
                const km = mark(kl);
                // LABEL = the IDENTITY the web returns at login (email), NOTHING else. User settled 2026-08-28:
                // *"when the web's official info comes back and is stored, use it, damn it, don't take back the old made-up
                // wrong one"* — do not borrow the slot's email, do not infer from the org name, no "main". Like switching accounts
                // on Claude: one row per account; connection lost ⇒ a button. Old-generation sessions with no identity ⇒ ONE
                // "no account attached" row + a link button that opens a NEW slot; after logging in, the web lists the conversations
                // of that account ⇒ `restampAccount` attaches them ⇒ this row disappears on its own. The old owner is not guessed from the register.
                // 🔴 IDENTITY IS NOT ALWAYS AN EMAIL (user reported 2026-09-11: after logging into
                // GitHub Copilot the row was still "(no account attached)" + ⚠). GitHub returns the LOGIN
                // NAME — measured `webAuth.copilot = {ok:true, who:"ZyroFrost"}` and the daemon logged
                // *"copilot: connected (ZyroFrost)"*. The `isEmail` test was written when there were only ChatGPT/Claude,
                // so every non-email identity fell into the "don't know who" branch ⇒ the surface
                // said the opposite of what the store had just recorded.
                //
                // The cure is NOT loosening `isEmail` to accept plain strings: a row key may be a
                // SLOT NAME (`main` · `2`), and `main` looks just like a valid login name ⇒ loosening it would
                // turn a slot into an identity. Instead of GUESSING from the string's shape, ASK the register: what name did the web
                // just return for this slot. For an email the row key is the email; otherwise the key is the slot name
                // and the display name is looked up in `webAuth`.
                // ⚠ ONLY rows spawned by a login round may take their name from `webAuth`. Rows of OLD-GENERATION
                // SESSIONS (whose key is also a slot name) ABSOLUTELY not — user settled 2026-08-28: *"don't
                // take back the old made-up wrong one, damn it"*; assigning the current owner to data of unknown owner is
                // inventing an identity. The first version of this very fix skipped that clause and the `scope-account` gate
                // caught it: the "(no account attached)" row got labelled `new@x.com`.
                const slotWho = isEmail(account)
                  ? account
                  : fromAuth.has(account)
                    ? auth[account === "main" ? plat : `${plat}#${account}`]?.who
                    : undefined;
                const known = isEmail(account) || !!slotWho;
                const h = km.effectiveExcluded
                  ? undefined
                  : known
                    ? webHealth(source, pull, newest[source], account)
                    : ({ kind: "web", linked: false, platform: plat, account: "new", state: "never" } as const);
                // THREE states, THREE sentences — merging the last two is a lie about one of them:
                //  · known who             ⇒ name/email
                //  · CONNECTED but who unknown ⇒ say exactly that (M365 Copilot: `token:true` for certain,
                //    but the account button label renders erratically — measured 2026-09-11: one round saw
                //    "Nguyễn Đức Huy - CNTT, Work account", the next three empty). Pasting
                //    "(no account attached)" here would tell people they are not connected, while they are.
                //  · not connected / old-generation session not stamped ⇒ "(no account attached)"
                const label =
                  slotWho ??
                  (fromAuth.has(account)
                    ? tr("(đã nối · chưa rõ tài khoản)", "(linked · account unknown)")
                    : tr("(chưa gắn tài khoản)", "(no account yet)"));
                return {
                  key: laneKey(kl),
                  label,
                  lane: kl,
                  sessions: a.sessions,
                  messages: a.messages,
                  empty: a.sessions === 0,
                  ...km,
                  ...(h ? { conn: h } : {}),
                } satisfies ScopeNode;
              });
        originNode.children!.push({
          key: laneKey(lane),
          label: source,
          lane,
          sessions: acc.sessions,
          messages: acc.messages,
          empty: acc.sessions === 0, // source supported but nothing ingested yet
          ...m,
          // Health is attached only to TICKED lanes: for a lane the user turned off, "not arriving" is
          // exactly what they want; a warning there is noise (and noise makes people ignore real
          // warnings too — exactly how a gate destroys its own value).
          // The source row sums its account rows (one ⚠ child => ⚠ parent); with no children it measures slot main itself.
          // 14/12: the "(no account yet)" row of old unstamped sessions keeps its own ⚠ and button but does not turn the source
          // ⚠ while a row that knows who it is exists (chatgpt-web read ⚠ for 10 old sessions with zyrofrost linked).
          ...(m.effectiveExcluded ? {} : { conn: kids ? aggregateConn(kids.some((k) => !k.conn || (k.conn as { account?: string }).account !== "new") ? kids.filter((k) => (k.conn as { account?: string } | undefined)?.account !== "new") : kids) : webHealth(source, pull, newest[source], realSlots[0] ?? "main") }),
          ...(kids ? { children: kids } : {}),
        });
      }
    }
    out.push(originNode);
  }
  return out;
}

function sum(rows: LaneRow[], k: "sessions" | "messages"): number {
  return rows.reduce((n, r) => n + Number(r[k] || 0), 0);
}

/**
 * Local of ANOTHER MACHINE: the only measurable thing is "is that machine's data still arriving". ≥30 days with no
 * new message ⇒ the machine is considered stopped/moved — a grey ✓, the tooltip says it is an archive store; never ⚠
 * because there is nothing for the user to click here. No timestamp at all ⇒ unknown.
 */
function remoteHealth(newest: string | undefined, now = Date.now()): NonNullable<ScopeNode["conn"]> {
  if (!newest) return { kind: "local", remote: true, linked: null, state: "never" };
  const staleDays = Math.max(0, Math.floor((now - Date.parse(newest)) / 86_400_000));
  return { kind: "local", remote: true, linked: true, state: "ok", staleDays };
}

/**
 * A PARENT row aggregates its children — pure. One child ⚠ (connection lost / pull broken) ⇒ parent ⚠ with `bad/kids`;
 * no child ⚠ and at least one child ✓ ⇒ ✓; all children unknown ⇒ unknown.
 * The parent does NOT measure itself: a parent saying something different from its children is exactly the "two surfaces, two truths" already paid for.
 */
function aggregateConn(children: ScopeNode[]): NonNullable<ScopeNode["conn"]> | undefined {
  const cs = children.map((c) => c.conn).filter((c): c is NonNullable<ScopeNode["conn"]> => !!c);
  if (!cs.length) return undefined;
  const kind = cs.every((c) => c.kind === "web") ? "web" : "local";
  const bad = cs.filter((c) => c.linked === false || c.state === "fail").length;
  if (bad) return { kind, linked: false, state: "fail", bad, kids: cs.length };
  const ok = cs.filter((c) => c.linked === true);
  if (!ok.length) return { kind, linked: null, state: "never", kids: cs.length };
  const remote = ok.every((c) => c.remote === true);
  const stale = ok.map((c) => c.staleDays).filter((d): d is number => d !== undefined);
  return { kind, linked: true, state: "ok", kids: cs.length, ...(remote ? { remote } : {}), ...(stale.length ? { staleDays: Math.min(...stale) } : {}) };
}

/** Newest message per (machine, source) — key `host\0source`; the yardstick for local rows of other machines. */
function newestPerHostSource(dbPath: string): Record<string, string> {
  const db: MemoryDB = openMemory(dbPath);
  try {
    const rows = db.prepare(`SELECT COALESCE(host,'') AS h, source, MAX(ended_at) AS t FROM sessions GROUP BY h, source`).all() as { h: string; source: string; t: string | null }[];
    return Object.fromEntries(rows.filter((r) => r.t).map((r) => [`${r.h} ${r.source}`, r.t as string]));
  } catch {
    return {}; // fail-open (article 9)
  } finally {
    db.close();
  }
}

/** Newest message of each source — the yardstick "is this lane still arriving" that the total CANNOT tell. */
function newestPerSource(dbPath: string): Record<string, string> {
  const db: MemoryDB = openMemory(dbPath);
  try {
    const rows = db.prepare(`SELECT source, MAX(ended_at) AS t FROM sessions GROUP BY source`).all() as { source: string; t: string | null }[];
    return Object.fromEntries(rows.filter((r) => r.t).map((r) => [r.source, r.t as string]));
  } catch {
    return {}; // fail-open (article 9): if freshness cannot be measured the tree must still be drawable
  } finally {
    db.close();
  }
}

/**
 * The health of a ticked web lane. Combines TWO different truths, deliberately not merged:
 *  · **pull** — whether the latest automatic round succeeded or failed (from `webPull`); answers *"is the machine trying"*;
 *  · **fresh** — how long ago the newest message was (from the store); answers *"is anything new arriving"*.
 * A lane can pull SUCCESSFULLY and still be old (you no longer chat there) — merging these two
 * into one green/red flag spawns again exactly the kind of lying surface the law is patching.
 */
/**
 * The state of a LOCAL source — read from the VERY `listConnections()` the old "Links" table read.
 *
 * Reuses that source rather than probing the store again: two surfaces measuring separately are two surfaces that will one
 * day say different things, and that is exactly what facet ③ of `audit` names (DUPLICATE SOURCE) — today
 * we already paid once because `browserAccounts` was a copy of `accountsOf`.
 */
/**
 * Local source connections — read from a CACHE, refreshed in a WORKER (`jobs/connworker.ts`).
 *
 * 🔴 Measured 2026-09-25: `listConnections` 2.5 s cold / 0.37 s warm, synchronous, and the source tree comes along with both the stats board
 * and /sync-pulse ⇒ every refresh blocked every endpoint (one recomputation of the stats board blocked /ping for 6.3 s).
 * Expired ⇒ return the OLD copy at once, the worker refreshes behind; only the FIRST time (nothing yet) computes synchronously.
 */
const CONN_TTL_MS = 60_000;
let connCache: { at: number; dbPath: string; rows: ConnectionRow[] } | null = null;
let connInFlight = false;
/** Connections may have changed (just scanned, just added a source) — mark as STALE, do not delete: deleting forces the next round to compute synchronously. */
export function markConnectionsStale(): void {
  if (connCache) connCache.at = 0;
}
function refreshConnections(dbPath: string): void {
  if (connInFlight) return;
  connInFlight = true;
  try {
    const w = new Worker(new URL("../jobs/connworker.js", import.meta.url), { workerData: { dbPath } });
    w.unref();
    w.once("message", (m: { ok: boolean; rows?: ConnectionRow[] }) => {
      if (m.ok && m.rows) connCache = { at: Date.now(), dbPath, rows: m.rows };
    });
    w.once("error", () => {
      /* fail-open: keep the old copy, the next round tries again */
    });
    w.once("exit", () => {
      connInFlight = false;
    });
  } catch {
    connInFlight = false;
  }
}
function safeConnections(dbPath: string): ConnectionRow[] {
  try {
    if (connCache && connCache.dbPath === dbPath) {
      if (Date.now() - connCache.at > CONN_TTL_MS) refreshConnections(dbPath);
      return connCache.rows;
    }
    // first ask: the worker builds it, the tree is drawn without the connection states this once (the next refresh has
    // them). Built here it held the event loop 2.5-4.8 s (cookie jars, transcript folders; profiled 2026-10-23).
    refreshConnections(dbPath);
    return [];
  } catch {
    return []; // fail-open (article 9): if the store cannot be probed the tree must still be buildable
  }
}

function localHealth(source: string, conns: ConnectionRow[]): NonNullable<ScopeNode["conn"]> {
  const r = conns.find((c) => c.kind === "local" && c.source === source);
  if (!r) return { kind: "local", linked: null, state: "never" };
  // no store of this source on this machine is not a lost link (the data came from another machine): neutral, never a warning;
  // only a store this machine had and lost is one (the rule of the Sources tree)
  return { kind: "local", linked: r.connected ? true : r.detailCode === "noStore" ? null : false, state: "never", detail: r.detail, detailCode: r.detailCode };
}

/** The browser slots CURRENTLY PRESENT for the platform behind a web source (`claude-web` → platform `claude`).
 *  Fail-open: if probing fails, return empty — the tree is still built from the data in the store. */
function webSlotsOf(source: string): string[] {
  try {
    return accountsOf(source.replace(/-(web|cowork)$/u, ""));
  } catch {
    return [];
  }
}

function webHealth(
  source: string,
  pull: Record<string, { at: string; ok: boolean; status: string }>,
  newest: string | undefined,
  account?: string,
): NonNullable<ScopeNode["conn"]> {
  // `webPull` is keyed by PLATFORM (`chatgpt`), while lanes are keyed by SOURCE (`chatgpt-web`); one platform can
  // spawn several sources (claude → `claude-web` + `claude-cowork`), so take the NEWEST pull
  // among that platform's slots.
  const plat = source.replace(/-(web|cowork)$/u, "");
  // `account` may be an IDENTITY (email) — look up the slot holding it in `webAuth`; no slot
  // ⇒ that account is currently NOT logged in anywhere: the row still stands (keeping history), state "not connected".
  const identity = isEmail(account) ? account : undefined;
  const slotName = identity ? slotOfIdentity(getWebAuth(), plat, identity) : account;
  if (identity && slotName === null) {
    const staleDays0 = newest ? Math.floor((Date.now() - Date.parse(newest)) / 86_400_000) : undefined;
    return { kind: "web", linked: false, platform: plat, account: identity, who: identity, state: "never", ...(staleDays0 === undefined ? {} : { staleDays: staleDays0 }) };
  }
  // Key of `webPull`/`webAuth`: `<platform>` for the main slot, `<platform>#<slot>` for secondary slots. Asking for a
  // specific slot ⇒ take EXACTLY that key; asking for the whole source ⇒ take the newest round among all the platform's slots.
  const slot = slotName === undefined ? null : slotName === "main" || slotName === "" ? plat : `${plat}#${slotName}`;
  const mine = slot
    ? Object.entries(pull).filter(([k]) => k === slot)
    : Object.entries(pull).filter(([k]) => k === plat || k.startsWith(plat + "#"));
  const last = mine.map(([, v]) => v).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  const staleDays = newest ? Math.floor((Date.now() - Date.parse(newest)) / 86_400_000) : undefined;

  // CONNECTED or not — through EXACTLY ONE function shared with the "Links" table (`webLaneLinked`), so the two
  // surfaces NEVER say different things. Before 2026-09-02 each side read `webAuth` on its own and they really
  // drifted: the detail box showed `Link: linked` right above `Last pull: need-login`.
  const auth = slot ? getWebAuth()[slot] : undefined;
  const linked = webLaneLinked(auth, slot ? pull[slot] : undefined);
  // `account` returned for the reconnect button: the real slot once looked up, the identity when only the email is known.
  const acct = slotName === "" || slotName === undefined || slotName === null ? "main" : slotName;

  const base = {
    kind: "web" as const,
    linked,
    platform: plat,
    account: acct,
    // The real ACCOUNT NAME (email at the login check) — user settled 2026-08-28: *"whichever links a
    // web account, write that account right there"*. This is an IDENTIFIER, not a state: where it is connected
    // must be readable right on the row, not only after opening a box. Only present once connected.
    ...(auth?.who ? { who: auth.who } : {}),
    // Only offer borrowing when there REALLY is a cookie: offering and then reporting "the browser is logged out too" is worse
    // than not offering. Secondary slots cannot borrow (the real browser's cookie belongs to ONE account).
    ...(linked === false && acct === "main" ? { canBorrow: Boolean(findBorrowSource(plat)) } : {}),
    ...(staleDays === undefined ? {} : { staleDays }),
  };
  // No pull register but the STORE HAS MESSAGES from this source ⇒ it has pulled (the `webPull` register was born 28/08, old
  // pulls did not record). Saying "never pulled" next to 31,803 messages is a surface contradicting the data.
  if (!last && newest) return { ...base, state: "ok" as const };
  if (!last) return { ...base, state: "never" as const };
  // 🔴 `login-only` is NOT a failed pull — it is the BY-DESIGN outcome of a platform of the
  // `loginOnly` tier (`plan/07 §17`): it STOPS after authenticating, because the pull path (`listExpr`/`convExpr`)
  // is not built yet. Scoring it `fail` tells the user *"the login is broken"* right after they have just
  // logged in successfully — measured 2026-09-10: `webAuth.gemini {ok:true, who:tai.khoan@canhan.example}`
  // yet the row was still ⚠. This is exactly the bug `[2026-09-10h]` fixed in the `webAuth` register ("writing false makes the source
  // row falsely report a lost session") but missed in the `webPull` register — the same illness, two registers.
  // A SEPARATE state rather than merged into `ok`: "connected, pull path not opened" differs from "pulled".
  if (!last.ok && last.status === "login-only") return { ...base, state: "loginOnly" as const, status: last.status, at: last.at };
  return { ...base, state: last.ok ? ("ok" as const) : ("fail" as const), status: last.status, at: last.at };
}

/** Toggle a lane in the exclude list; returns the new list. Pure — caller persists. */
export function toggleLane(lanes: ScopeLane[], lane: ScopeLane, exclude: boolean): ScopeLane[] {
  const key = laneKey(lane);
  const without = lanes.filter((l) => laneKey(l) !== key);
  return exclude ? [...without, lane] : without;
}
