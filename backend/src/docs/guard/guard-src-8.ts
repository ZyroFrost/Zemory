// Part 8 of the guard.cjs source (guard-gen.ts joins the parts in order). Top-level functions only (no const: main() runs before a const here is set): they are hoisted, so the
// branches above call them although they come after main().
export const GUARD_SRC_8 = `
// OUTSIDE THE PROJECT 1b (04/12): a tool told to work in another folder by a flag, or run after a \`cd\` there - the line names
// no written path, the tool writes into its folder: \`git -C D:/x commit\` · \`npm --prefix D:/x install\` · \`cd D:/x && sed -i …\`.
// Reading passes (git status / log / diff …, npm ls). Called from checkBash with its folder map and its path judge.
function GIT_READS_RE() { return /^(status|log|show|diff|rev-parse|ls-files|ls-tree|ls-remote|blame|describe|grep|shortlog|cat-file|reflog|whatchanged|help|version|for-each-ref|name-rev|merge-base|count-objects|check-ignore|var)$/; }
function PKG_WRITES_RE() { return /^(install|i|ci|add|remove|rm|uninstall|un|update|up|upgrade|run|run-script|exec|x|dlx|publish|link|unlink|prune|dedupe|rebuild|init|create|set|audit)$/; }
function PKG_DIR_RE() { return /^(--prefix|--cwd|--dir|--directory|-C|--project|--manifest-path|--target|-t)$/; }
function gitReads(sub, rest) {
  if (GIT_READS_RE().test(sub)) return true;
  if (sub === "branch") return !rest.some((t) => /^-(d|D|m|M|c|C|f)$|^--(delete|move|copy|force)$/.test(t));
  if (sub === "remote") return !rest.some((t) => /^(add|remove|rm|rename|set-url|set-head|prune)$/.test(t));
  if (sub === "config") return rest.some((t) => /^--(get|get-all|list|get-regexp)$|^-l$/.test(t));
  if (sub === "stash") return /^(list|show)$/.test(rest[0] || "");
  return false;
}
function outsideByTool(bare, folders, expand) {
  for (const seg of splitSegments(bare)) {
    const base = folders.get(seg) || process.cwd();
    const word = cmdWordOf(seg);
    const toks = shellWords(seg);
    const at = toks.findIndex((t) => (t.replace(/\\\\/g, "/").split("/").pop() || "").toLowerCase() === word);
    const args = at < 0 ? [] : toks.slice(at + 1);
    const here = isOutside(inFolder(".", base, expand), false) ? base : "";
    if (GIT_WORD.test(word)) {
      let dir = "", i = 0;
      for (; i < args.length; i++) {
        const a = args[i];
        const eq = /^--(git-dir|work-tree)=(.+)$/.exec(a);
        if (eq) { dir = eq[2]; continue; }
        if (/^(-C|--git-dir|--work-tree)$/.test(a)) { dir = args[++i] || ""; continue; }
        if (a === "-c") { i++; continue; }
        if (a.startsWith("-")) continue;
        break;
      }
      const sub = (args[i] || "").toLowerCase();
      const target = dir ? inFolder(dir, base, expand) : here;
      if (sub && !gitReads(sub, args.slice(i + 1)) && target && isOutside(target, false)) {
        denyOutside("\`git " + sub + "\` run in \`" + (dir || base) + "\` - that repo is OUTSIDE the project", bare);
      }
    }
    if (/^(npm|pnpm|yarn|pip|pip3|uv|poetry|bun|composer|dotnet|cargo)$/.test(word)) {
      let dir = "";
      args.forEach((a, k) => {
        const eq = /^--(prefix|cwd|dir|directory|project|manifest-path|target)=(.+)$/.exec(a);
        if (eq) dir = eq[2];
        else if (PKG_DIR_RE().test(a)) dir = args[k + 1] || "";
      });
      const verb = (args.find((a, k) => !a.startsWith("-") && !PKG_DIR_RE().test(args[k - 1] || "")) || "").toLowerCase();
      const target = dir ? inFolder(dir, base, expand) : here;
      if (PKG_WRITES_RE().test(verb) && target && isOutside(target, false)) {
        denyOutside("\`" + word + " " + verb + "\` run in \`" + (dir || base) + "\` - it writes into a folder OUTSIDE the project", bare);
      }
    }
    // in-place editors: their file arguments are judged where the segment runs (after a cd)
    const inPlace = /^(sed|perl)$/.test(word) && args.some((t) => /^-[a-zA-Z]*i/.test(t) || t === "--in-place");
    const rewrites = /^(prettier|eslint)$/.test(word) && args.some((t) => /^(--write|-w|--fix)$/.test(t));
    if (inPlace || rewrites) {
      for (const f of args.filter((t) => t && !t.startsWith("-") && !/^s([^\\w\\s]).*\\1[gimsx]*$/.test(t))) {
        const t = inFolder(f, base, expand);
        if (isOutside(t, false)) { layoutDeny(t); denyOutside("editing in place (" + word + ") \`" + f + "\` - that is OUTSIDE the project", bare); }
      }
    }
  }
}
`;
