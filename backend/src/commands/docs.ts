// `zemory plan|docs|changelog <ls|search|show>` — read-only search over the
// derived docs index (.md is the source, DB is the index — constitution article 3).
import { join, relative } from "node:path";
import { currentProjectRoot, harnessPathsAt } from "../core/config.js";
import { listDocs, listToc, searchSections, showSection } from "../docs/plan.js";
import { listEntries, searchChangelog } from "../docs/changelog.js";
import { flagValue, positionalArgs } from "./_shared.js";

/** Separates the query from the flags: the VALUE of a flag is taken out too, it must not fall into the query.
 *
 *  A bug that really lived (caught 2026-08-02 while looking up the ledger): `changelog search "x" --limit 3` searched for
 *  the string `"x 3"`. Worse than ignoring the flag, because the result still looks like a normal answer; the same family
 *  as the one fixed for `memory search` that morning, only on another surface. */
function searchArgs(rest: string[]): { q: string; limit?: number } {
  const q = positionalArgs(rest, new Set(["--limit"])).join(" ");
  const raw = Number(flagValue(rest, "--limit"));
  return { q, limit: Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : undefined };
}

export async function cmdPlan(args: string[]): Promise<void> {
  const sub = args[0];
  const root = currentProjectRoot();

  if (sub === "ls") {
    // The default comes from the MARKER (N2): `plan ls` with no argument, on a repo that keeps its harness in `harness/`,
    // looked for `docs/plan/00_overview.md`, a path that does not exist, then printed "the index is empty, run reindex", so
    // it looked like a broken index instead of a look-up in the wrong place.
    // Built with `join` (the separator of the OS) to MATCH the path the index holds. Measured 2026-08-07: the index of this
    // repo holds `docs\plan\…`, so turning it into `/` here made the command print "the index is empty, run reindex" while
    // the index was whole. See `cmdReindex`.
    const docPath = args[1] ? args[1] : join(relative(root, harnessPathsAt(root).plan), "00_overview.md");
    const toc = listToc(docPath, root);
    if (!toc.length) {
      console.log(`zemory plan: no sections for ${docPath} (index is empty — run \`zemory reindex\`, or read the .md file directly).`);
      return;
    }
    console.log(`zemory plan ls — ${docPath}`);
    for (const t of toc) console.log(`  ${"  ".repeat(t.level - 1)}#${t.id} ${t.heading}`);
    return;
  }
  if (sub === "show") {
    const m = showSection(Number(args[1])) as { path: string; level: number; heading: string | null; body: string } | undefined;
    if (!m) {
      console.log(`zemory plan: no section #${args[1]}`);
      return;
    }
    console.log(`#${args[1]} ${m.path} — ${"#".repeat(m.level)} ${m.heading ?? "(preamble)"}`);
    console.log("---");
    console.log(m.body);
    return;
  }
  if (sub === "search") {
    const rest = args.slice(1);
    const all = rest.includes("--all");
    const { q, limit } = searchArgs(rest);
    if (!q) {
      console.log("usage: zemory plan search <query> [--all] [--limit N]");
      return;
    }
    const hits = searchSections(q, { project: all ? undefined : root, limit });
    console.log(`zemory plan search — "${q}" (${all ? "all projects" : "this project"})`);
    if (!hits.length) {
      console.log("  no matches.");
      return;
    }
    for (const h of hits) console.log(`  #${h.id} [${h.path}] ${h.heading ?? ""}\n     ${h.snippet}`);
    return;
  }
  console.log(
    [
      "zemory plan <subcommand>   (.md is the SOURCE; DB = derived index — rebuild with `zemory reindex`)",
      "",
      "  ls [doc]           table of contents (from the search index)",
      "  show <#id>         print a section's body",
      "  search <q> [--all] FTS over sections (heading-weighted)",
    ].join("\n"),
  );
}

export async function cmdDocs(args: string[]): Promise<void> {
  const sub = args[0];
  const root = currentProjectRoot();
  if (sub === "ls") {
    const docs = listDocs(root);
    console.log(`zemory docs — ${docs.length} doc(s) in the search index`);
    for (const d of docs) console.log(`  #${d.id} [${d.kind}] ${d.path} (${d.sections} sections)`);
    return;
  }
  console.log(
    [
      "zemory docs <subcommand>   (.md is the SOURCE, file wins; DB = derived search index)",
      "",
      "  ls       list docs currently in the search index (kind · sections)",
      "  (add/edit/delete docs = edit the .md files directly; `zemory reindex` rebuilds the index)",
    ].join("\n"),
  );
}

export async function cmdChangelog(args: string[]): Promise<void> {
  const sub = args[0];
  const root = currentProjectRoot();
  if (sub === "ls") {
    const rows = listEntries(root);
    console.log(`zemory changelog — ${rows.length} entr(ies)`);
    for (const r of rows) {
      const relation = r.supersedes_id ? ` → supersedes #${r.supersedes_id}` : "";
      console.log(`  #${r.id} [${r.date ?? "—"}] ${r.title}${r.archived ? " (archived)" : ""}${relation}`);
    }
    return;
  }
  if (sub === "search") {
    const rest = args.slice(1);
    const all = rest.includes("--all");
    const { q, limit } = searchArgs(rest);
    if (!q) {
      console.log("usage: zemory changelog search <query> [--all] [--limit N]");
      return;
    }
    const hits = searchChangelog(q, { project: all ? undefined : root, limit });
    console.log(`zemory changelog search — "${q}"`);
    for (const h of hits) {
      // A decision that was reversed must SAY SO on the result line itself. Before 2026-08-02 it was silent: the search gave
      // back the ruling of 29/07 as if it still stood, while 31/07 had reversed it, and a session that met that line went wrong.
      const dead = h.supersededBy
        ? `\n     ⚠ SUPERSEDED by #${h.supersededBy}${h.supersededDate ? ` (${h.supersededDate})` : ""} — read that entry before trusting this one.`
        : "";
      console.log(`  #${h.id} [${h.date ?? "—"}] ${h.title}\n     ${h.snippet}${dead}`);
    }
    if (!hits.length) console.log("  no matches.");
    return;
  }
  console.log(
    [
      "zemory changelog <subcommand>   (.md is the SOURCE; DB = derived search index)",
      "",
      "  ls               list entries in the index (newest first)",
      "  search <q> [--all] FTS over entries",
      "  (add an entry = edit 06_CHANGES.md directly; `zemory reindex` rebuilds the index)",
    ].join("\n"),
  );
}

/** Rebuild the docs search index from the .md files (FILE WINS — read-only,
 *  never writes .md). Indexes docs/plan/*.md sections + 06_CHANGES.md entries. */
