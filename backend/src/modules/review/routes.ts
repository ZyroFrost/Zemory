/** plan/46 §7 — GET /reviews: the last law reviews, newest first, as the pages of the app show them; what was measured and the whole verdict stay in the ledger. */
import { basename } from "node:path";
import { repoAgents } from "../agents/tree.js";
import { listReviews, type LawReview } from "./ledger.js";
import { LAW_REVIEWER } from "./mould.js";

/** The name the marker of the repo that holds the laws gives its reviewer. */
const reviewerOf = (root: string): string => repoAgents(root).find((a) => a.template === LAW_REVIEWER.name)?.name ?? LAW_REVIEWER.name;

const row = (r: LawReview): Record<string, unknown> => ({
  id: r.id, repo: r.repo ?? basename(r.root), to: basename(r.root), agent: reviewerOf(r.root), status: r.status, round: r.round, parts: r.parts, about: r.aboutVi ?? r.about ?? r.what, reason: r.status === "asking" ? r.question : r.reasonVi ?? r.reason, hold: r.holdVi || r.hold || undefined, createdAt: r.createdAt, startedAt: r.startedAt, endedAt: r.endedAt,
  words: r.verdict?.asked.answer === "yes" ? r.verdict.asked.quote : undefined, tokens: (r.tokensIn ?? 0) + (r.tokensOut ?? 0), costUsd: r.costUsd,
});

export function reviewsRoute(): unknown {
  try { return { ok: true, reviews: listReviews().slice(-40).reverse().map(row) }; } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}
