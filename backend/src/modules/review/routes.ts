/** plan/46 §7 — GET /reviews: the last law reviews, newest first, as the pages of the app show them; what was measured and the whole verdict stay in the ledger. */
import { basename } from "node:path";
import { listReviews, type LawReview } from "./ledger.js";

const row = (r: LawReview): Record<string, unknown> => ({
  id: r.id, repo: r.repo ?? basename(r.root), status: r.status, round: r.round, parts: r.parts, about: r.about ?? r.what, reason: r.reason, hold: r.hold || undefined, createdAt: r.createdAt, startedAt: r.startedAt, endedAt: r.endedAt,
  words: r.verdict?.asked.answer === "yes" ? r.verdict.asked.quote : undefined, tokens: (r.tokensIn ?? 0) + (r.tokensOut ?? 0), costUsd: r.costUsd,
});

export function reviewsRoute(): unknown {
  try { return { ok: true, reviews: listReviews().slice(-40).reverse().map(row) }; } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}
