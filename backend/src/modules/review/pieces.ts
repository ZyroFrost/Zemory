/**
 * plan/46 §5 — what a change of the laws is made of, as a reviewer reads it: every part with its diff, and the pieces a change too long for one
 * reading is read in. Every line is read by someone.
 */
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { partOf, type HsPart } from "../../docs/person-word.js";
import { unreadLaws } from "./door.js";
import type { Change } from "./dossier.js";
import type { LawReview } from "./ledger.js";
import { inScope, isMade, partName } from "./scope.js";
import { gitOn, testsBefore, TESTS, textOf, treeOf } from "./worktree.js";

/** What a reviewer reads whole in one go. A longer change is read in pieces of this size, each by a reviewer of its own; only one file longer than
 *  this is cut, and then the reviewer gets the tools to open the rest in the worktree. */
export const WHOLE = 160_000;

/** What the work changed in one test, as a diff under a header of its own: a tests part too long for one reading is split file by file like any other. */
function testDiff(tree: string, f: string): string {
  const [was, is] = [join(testsBefore(tree), f), join(tree, TESTS, f)].map((p) => (textOf(p) === null ? "/dev/null" : p));
  let out = "";
  try { execFileSync("git", ["diff", "--no-index", "--", was, is], { cwd: tree, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 }); } catch (e) { out = String((e as { stdout?: string }).stdout ?? ""); } // 1 = they differ
  return `diff --git a/${TESTS}/${f} b/${TESTS}/${f}\n--- ${was === "/dev/null" ? was : `a/${TESTS}/${f}`}\n+++ ${is === "/dev/null" ? is : `b/${TESTS}/${f}`}\n${out.slice(Math.max(0, out.indexOf("@@")))}`;
}

/** The change as the reviewer reads it: every part with its diff whole, what goes with it, and the names of what a machine made from it. A law
 *  whose words in the main branch nobody read is shown from the last ones that were. */
export function changesOf(r: LawReview): { parts: HsPart[]; changes: Change[] } {
  const unread = unreadLaws(r.root), tree = treeOf(r.root, r.work), law = r.files.filter(inScope), made = r.files.filter(isMade), rest = r.files.filter((f) => !inScope(f) && !isMade(f));
  const from = (base: string, files: string[]): string => gitOn(r.root, ["diff", base, r.head], files);
  const diff = (files: string[]): string => [from(r.base, files.filter((f) => !unread.has(f))), ...files.filter((f) => unread.has(f)).map((f) => from(unread.get(f)!, [f]))].filter(Boolean).join("\n"), by = new Map<string, string[]>();
  for (const f of law) by.set(partName(f), [...(by.get(partName(f)) ?? []), f]);
  const changes = [...by].map(([part, files]) => ({ part, diff: diff(files) }));
  if (rest.length) changes.push({ part: "What goes with it (no law, no guard code)", diff: diff(rest) });
  if (r.tests?.length) changes.push({ part: "The tests it changes (git does not hold them)", diff: r.tests.map((f) => testDiff(tree, f)).join("\n") });
  if (made.length) changes.push({ part: `Made by a machine from the above, not shown: ${made.length} file(s)`, diff: "" });
  return { parts: [...by].map(([name, files]) => partOf(join(tree, files[0])) ?? { name, dir: dirname(join(tree, files[0])), repo: tree }), changes };
}

/** One piece of a change: what one reviewer reads whole. `cut` = a single file of it was longer than a piece. */
export interface Piece { changes: Change[]; cut: boolean }
const REST = "\n[… the rest of this diff is in the folder you stand in: open its files there]";

/** A change in the pieces it is read in: parts side by side while they fit, a part longer than one piece file by file. Only a single file longer
 *  than a piece is cut (27/12: a change of 3,899 files was cut down to one page, and the reviewer wrote that it had looked at a part of it only).
 *  What has no lines to show stands with the last piece. */
export function piecesOf(changes: Change[], whole = WHOLE): Piece[] {
  const units = changes.filter((c) => c.diff).flatMap((c) => (c.diff.length <= whole ? [c] : c.diff.split(/^(?=diff --git )/m).filter((d) => d.trim()).map((diff) => ({ ...c, diff }))));
  const pieces: Piece[] = [];
  let size = 0;
  for (const u of units) {
    const cut = u.diff.length > whole, diff = cut ? `${u.diff.slice(0, whole)}${REST}` : u.diff;
    if (!pieces.length || size + diff.length > whole) { pieces.push({ changes: [], cut: false }); size = 0; }
    const at = pieces[pieces.length - 1], last = at.changes.at(-1);
    if (last?.part === u.part) last.diff += `\n${diff}`; else at.changes.push({ ...u, diff });
    at.cut ||= cut; size += diff.length;
  }
  if (!pieces.length) pieces.push({ changes: [], cut: false });
  pieces[pieces.length - 1].changes.push(...changes.filter((c) => !c.diff));
  return pieces;
}

/** The parts of HS one piece speaks of; a piece with no law of its own (the code and the tests that go with it) is read with all of them. */
export function partsIn(piece: Piece, parts: HsPart[]): HsPart[] {
  const mine = parts.filter((x) => piece.changes.some((c) => c.part === x.name));
  return mine.length ? mine : parts;
}
