/**
 * plan/46 §2 — what goes through the review gate: the laws and frames of HS, this repo's constitution, the code the guard is made of, and
 * the gate itself. Everything else is committed as before. Two files of the memory are guard code: they say what in it the person typed.
 */
const GUARD_DOCS = "act-door-src|claimed-word|close-point|gate-examples|guard-gen|harness-(?:names|words)|held-word|hook-wiring|layout-door-src|person-(?:letter|word)"
  + "|precommit-src|read-first-[\\w-]+|relayed-word|reply-[\\w-]+|rule-(?:core|hooks-src)|session-(?:close-src|closed|kill-src|latch-src)|sql-gate-src|talk-far|turn-[\\w-]+|vi-name-judge";

/** Repo-relative, forward slashes. The pre-commit latch and the guard carry the same pattern as text. */
export const SCOPE = `^(?:docs_template/_Store/01_LAW/|docs/agent/01_LAW/_Cons/(?:[^/]+/)*Cons\\.md$|backend/src/modules/(?:guard|review|rule-hooks)/|backend/src/docs/(?:${GUARD_DOCS})\\.ts$`
  + "|backend/src/memory/(?:typed-lines|store/far-words)\\.ts$)";
const scope = new RegExp(SCOPE);

export const inScope = (rel: string): boolean => scope.test(rel.replace(/\\/g, "/"));

/** The part a file belongs to: its law or frame, else the file itself. */
export const partName = (rel: string): string => /(?:^|\/)((?:Rule|Cons|Skill)_\w+)\//.exec(rel.replace(/\\/g, "/"))?.[1] ?? rel;

/** Made by a machine from other files of the same change: named in the dossier, never shown line by line. */
export const isMade = (rel: string): boolean => !inScope(rel) && /^docs_template\/(?!_Store\/)|^docs\/agent\/01_LAW\/_(?:Rule|Cons)\/(?!.*\/Cons(?:\.[a-z]{2})?\.md$)|^docs\/agent\/0[23]_|^\.claude\/skills\//.test(rel.replace(/\\/g, "/"));
