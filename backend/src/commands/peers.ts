// `zemory peers [--repo <name>] [--json] [--check] [--all] [--fix [--session <id>] [--apply]]` — which local session to message for each
// repo, and the session-title gate (user rulings 2026-10-07).
// ListAgents prints only MESSAGING names (`dept-gro-b2`); the user's session TITLE (`Dept_GRO_Claude_6-10-2026`) lives
// in the session jsonl. This prints both side by side, ★ = the session the send guard lets a message through to.
//
// `--all` = EVERY session on disk, closed ones too. The first `--check` looked only at LIVE sessions and reported
// "2 wrong" while the user's session list showed four more broken Dept_FIN titles (closed sessions) — the list the user
// reads is the whole history, so the gate must read it too.
// `--fix` prints the retitle plan; `--apply` writes it: one `custom-title` line appended per session — exactly what
// Claude Code writes when the user renames a session. A title that cannot be derived safely is listed, never guessed.
import { appendFileSync, readFileSync } from "node:fs";
import {
  listPeers,
  listStoredSessions,
  nameProblem,
  projectDirName,
  sameSession,
  suggestTitle,
  titleOnStartDay,
  titleDate,
  titleForSession,
  unregisteredPeers,
  type PeerSession,
  type StoredSession,
} from "../memory/send-guard.js";
import { listKnownProjects } from "../projects.js";
import { titleRepo } from "../memory/title-repo.js";

/** The repo folders a project folder can map back to: every linked repo + every live session's cwd. */
const knownRoots = (): string[] => [...listKnownProjects().map((k) => k.root), ...listPeers().map((p) => p.cwd)];

/** The stored sessions of the live sessions' project folders: what a messaging name is compared with (Host_IDE v10). The
 *  folder a live transcript was found in, else the folder name Claude Code builds from the cwd. */
const storedOfLive = (peers: PeerSession[]): StoredSession[] =>
  listStoredSessions(
    knownRoots(),
    peers.flatMap((p) => (p.projectDir ? [p.projectDir] : p.cwd ? [projectDirName(p.cwd)] : [])),
  );

function fixTitles(repo: string, apply: boolean): void {
  const all = listStoredSessions(knownRoots());
  // 21/12: a title still carrying the folder as its repo part (Repo_Check_…) is read as that repo's, so it is no problem for the
  // send guard; --fix still moves it to the one form (Repo-Check_…), so every title matches
  const oldForm = (s: { title: string | null; repo: string }): boolean => Boolean(s.title && s.repo && !s.title.startsWith(titleRepo(s.repo) + "_"));
  const stored = all.filter((s) => s.title && (s.problem || oldForm(s)) && (!repo || s.repo.toLowerCase() === repo));
  if (!stored.length) {
    console.log("zemory peers --fix: ✓ no session title breaks the rule.");
    return;
  }
  let done = 0;
  let left = 0;
  for (const s of stored) {
    // A session the host moved to a new id is one session: a correct title on another id of its chain is its title
    // (Host_IDE). A date that cannot be reconciled with the start day: the title is rebuilt on the start day, its topic kept.
    const next =
      suggestTitle(s.title, s.repo, s.startDay) ??
      all.find((o) => o.sessionId !== s.sessionId && sameSession(o, s) && o.title && !o.problem)?.title ??
      titleOnStartDay(s, all);
    if (!next) {
      left++;
      console.log(`  ? ${s.repo || "(no repo)"}  "${s.title}" — ${s.problem} — no repo or no start day to build a title from, left as it is`);
      continue;
    }
    console.log(`  ${apply ? "✓" : "→"} ${s.repo}  "${s.title}"  →  "${next}"`);
    if (apply) {
      const text = readFileSync(s.file, "utf8");
      appendFileSync(s.file, (text.endsWith("\n") ? "" : "\n") + JSON.stringify({ type: "custom-title", customTitle: next, sessionId: s.sessionId }) + "\n");
      done++;
    }
  }
  console.log(
    apply
      ? `zemory peers --fix --apply: ${done} session(s) retitled, ${left} left as they are (no repo or no start day). A VS Code tab may show the new title only after a reload.`
      : `zemory peers --fix: ${stored.length - left} retitle(s) planned, ${left} left as they are (no repo or no start day) — add --apply to write.`,
  );
}

/** `--fix --session <id>`: title ONE session by its repo and start day (skill session-open), whatever title it holds now. */
function titleOne(id: string, apply: boolean): void {
  const all = listStoredSessions(knownRoots());
  const s = all.find((x) => x.sessionId === id);
  if (!s) {
    console.log(`zemory peers --fix --session: no stored session ${id} (a new session is written to disk after its first message).`);
    process.exitCode = 1;
    return;
  }
  if (s.title && !s.problem && titleDate(s.title) === s.startDay) {
    console.log(`zemory peers --fix --session: ✓ "${s.title}" already follows the rule — nothing to do.`);
    return;
  }
  const next = titleForSession(s, all);
  if (!next) {
    console.log(`zemory peers --fix --session: no title to build for ${id} (repo "${s.repo}", no start day yet) — run it again after the first reply.`);
    process.exitCode = 1;
    return;
  }
  console.log(`  ${apply ? "✓" : "→"} ${s.repo}  "${s.title ?? "(untitled)"}"  →  "${next}"`);
  if (!apply) {
    console.log("zemory peers --fix --session: add --apply to write.");
    return;
  }
  const text = readFileSync(s.file, "utf8");
  appendFileSync(s.file, (text.endsWith("\n") ? "" : "\n") + JSON.stringify({ type: "custom-title", customTitle: next, sessionId: s.sessionId }) + "\n");
  console.log("zemory peers --fix --session --apply: titled. A VS Code tab may show the new title only after a reload.");
}

export function cmdPeers(args: string[]): void {
  const known = new Set(["--json", "--repo", "--check", "--all", "--fix", "--apply", "--session"]);
  const unknown = args.filter((a, i) => a.startsWith("-") && !known.has(a) && args[i - 1] !== "--repo" && args[i - 1] !== "--session");
  const sat = args.indexOf("--session");
  const session = sat >= 0 ? (args[sat + 1] ?? "") : null;
  if (unknown.length || (args.includes("--apply") && !args.includes("--fix")) || (session !== null && (!session || session.startsWith("-") || !args.includes("--fix")))) {
    console.log(`zemory peers: ${unknown.length ? `unknown flag: ${unknown.join(" ")}` : args.includes("--apply") && !args.includes("--fix") ? "--apply without --fix" : "--session needs a session id and --fix"}`);
    console.log("  usage: zemory peers [--repo <folder name>] [--json] [--check] [--all] [--fix [--session <id>] [--apply]]");
    process.exitCode = 1;
    return;
  }
  const at = args.indexOf("--repo");
  const repo = at >= 0 ? (args[at + 1] ?? "").toLowerCase() : "";
  if (args.includes("--fix")) {
    if (session) titleOne(session, args.includes("--apply"));
    else fixTitles(repo, args.includes("--apply"));
    return;
  }
  if (args.includes("--all")) {
    // every session on disk: the title gate over the WHOLE session list
    const all = listStoredSessions(knownRoots());
    const stored = all.filter((s) => !repo || s.repo.toLowerCase() === repo);
    const bad = stored.filter((s) => s.title && s.problem);
    // a messaging name is an address only while its session runs: it is judged for the live ones (Host_IDE v10)
    const live = listPeers();
    const named = new Map<string, string>();
    for (const p of live) {
      const why = stored.some((x) => x.sessionId === p.sessionId) ? nameProblem(p, live, all) : null;
      if (why) named.set(p.sessionId, why);
    }
    if (!args.includes("--check")) {
      for (const s of stored) {
        const why = named.get(s.sessionId);
        console.log(`  ${s.problem || why ? "✗" : " "} ${s.repo}  ${s.title ?? "(untitled)"}${s.problem ? "  — " + s.problem : ""}${why ? "  — " + why : ""}`);
      }
    } else {
      for (const s of bad) console.log(`  ✗ ${s.repo}  "${s.title}" — ${s.problem}`);
      for (const s of stored) if (named.has(s.sessionId)) console.log(`  ✗ ${s.repo}  "${s.title}" — ${named.get(s.sessionId)}`);
    }
    console.log(
      bad.length || named.size
        ? `zemory peers --all: ${bad.length} of ${stored.length} stored session title(s) break the rule${bad.length ? " — `zemory peers --fix` shows the retitle plan" : ""}` +
            `; ${named.size} live messaging name(s) break it (the prompt hook renames each at its next message, else the session types the /rename itself).`
        : `zemory peers --all: ✓ every titled session on disk follows the rule (${stored.length} sessions), and every live messaging name.`,
    );
    if ((bad.length || named.size) && args.includes("--check")) process.exitCode = 1;
    return;
  }
  // the sessions Claude Code has not listed yet (opened by another session with --name): live all the same, and a second
  // session must never be opened beside one of them (skill session-launch; 30/11 a second Reconcile was opened that way)
  const registered = listPeers();
  const extra = unregisteredPeers(listKnownProjects().map((k) => k.root));
  for (const u of extra) {
    if (!registered.some((p) => p.chosen && p.cwd && u.cwd && p.cwd.toLowerCase() === u.cwd.toLowerCase())) u.chosen = true;
  }
  const peers = [...registered, ...extra].filter((p) => !repo || p.repo.toLowerCase() === repo);
  // the messaging name is judged beside the title (Host_IDE v10): it is the title, and no other session of the repo has it
  const stored = peers.length ? storedOfLive(peers) : [];
  const named = new Map(peers.map((p) => [p, nameProblem(p, [...registered, ...extra], stored)] as const));
  if (args.includes("--check")) {
    // The session-title gate: exit 1 when a TITLED live session breaks the rule, by its title or its messaging name.
    // Untitled sessions are not a breach (unused is allowed) — they are only listed, because the send guard already
    // refuses to message them.
    const bad = peers.filter((p) => p.title && p.problem);
    const badName = peers.filter((p) => named.get(p));
    for (const p of bad) console.log(`  ✗ ${p.repo}  ${p.name}  "${p.title}" — ${p.problem}`);
    for (const p of badName) console.log(`  ✗ ${p.repo}  ${p.name}  "${p.title}" — ${named.get(p)}`);
    const unused = peers.filter((p) => !p.title).length;
    console.log(
      bad.length || badName.length
        ? `zemory peers --check: ${bad.length} session title(s) break the rule (<Repo>_<Brand>_<d-m-yyyy>) — the prompt hook retitles each at its next message, else the session types /rename itself (skill session-open, step 1)` +
            `; ${badName.length} messaging name(s) break it — the prompt hook renames each at its next message, else the session types the /rename shown into its own input (skill session-open, step 1).`
        : `zemory peers --check: ✓ every titled live session follows the rule, its messaging name too (${unused} untitled = unused).`,
    );
    if (bad.length || badName.length) process.exitCode = 1;
    return;
  }
  if (args.includes("--json")) {
    console.log(JSON.stringify(peers.map((p) => ({ ...p, nameProblem: named.get(p) ?? null })), null, 2));
    return;
  }
  if (!peers.length) {
    console.log(repo ? `zemory peers: no live session in ${repo}.` : "zemory peers: no live local session.");
    return;
  }
  console.log("zemory peers — live local sessions (★ = send here; address = what SendMessage takes)");
  const w = Math.max(...peers.map((p) => p.repo.length), 4);
  const a = Math.max(...peers.map((p) => p.name.length), 7);
  for (const p of peers) {
    const why = named.get(p);
    const title = p.title
      ? p.title + (p.problem ? `   ⚠ ${p.problem}` : "") + (why ? `   ⚠ ${why}` : "")
      : "(no title — unused, do not message)";
    console.log(`  ${p.chosen ? "★" : " "} ${p.repo.padEnd(w)}  ${p.name.padEnd(a)}  ${p.status.padEnd(4)}  ${title}`);
  }
  console.log("  Replying to a message? Use its `from` address (uds:…), not this table.");
  if (peers.some((p) => p.status === "unregistered")) {
    console.log("  unregistered = opened by another session, not in Claude Code's session list (nor in ListAgents) yet: send to its uds: address.");
  }
  if (peers.some((p) => p.problem || named.get(p))) {
    console.log("  ⚠ = the title or the messaging name breaks the session-title rule (02_STRUCTURE/_Host/IDE); the prompt hook fixes it at the session's next message, else the session types /rename itself (skill session-open, step 1).");
  }
}
