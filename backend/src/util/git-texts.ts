// Many versions of files out of git, by ONE process.
//
// A process for each is what makes a history slow: the 273 versions of the old rule files took 25 s of every move of a repo (measured 2027-01-01),
// nearly all of it spent starting git. `cat-file` also takes the name as it stands, where `git show <commit>:<path>` first looks for a file of that
// name beside it and fails where the checkout stands deep.
import { execFileSync } from "node:child_process";

/** The text of each `<commit>:<path>`, in the order asked; null = git has no such file there. Throws when git itself does not run. */
export function gitTexts(cwd: string, names: string[]): (string | null)[] {
  if (!names.length) return [];
  const out = execFileSync("git", ["cat-file", "--batch"], { cwd, input: names.map((n) => `${n}\n`).join(""), windowsHide: true, maxBuffer: 256 << 20, stdio: ["pipe", "pipe", "ignore"] });
  let at = 0;
  return names.map(() => {
    // one line `<id> <kind> <size>`, the bytes, a newline; a name git does not know gets a line alone
    const end = out.indexOf(10, at);
    const [, kind, size] = /^[0-9a-f]+ (\w+) (\d+)$/.exec(out.toString("utf8", at, Math.max(at, end))) ?? [];
    const from = end < 0 ? out.length : end + 1, to = from + Number(size ?? 0);
    at = size === undefined ? from : to + 1;
    return kind === "blob" ? out.toString("utf8", from, to) : null;
  });
}
