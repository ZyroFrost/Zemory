// The program behind an agent's command line on this machine (Claude Code, Codex). An npm install puts only `<cmd>.cmd` on the PATH, and a `.cmd` is no
// program: Node starts none without a shell (PC 20/12: `spawn claude ENOENT`), Windows Terminal none, and it holds no hidden console. But it names the
// program it starts, and that one can be started by itself.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/** The full path of the program of `cmd`: in the order of the PATH, then where its own installer puts it, its `.exe` or the one its `.cmd` starts. "" = none
 *  on this machine (a command that is a script of Node, or a system with no `.exe`): the bare name, or a shell, is what is left then. */
export function cliProgram(cmd: string, path = process.env.PATH ?? ""): string {
  for (const d of [...path.split(delimiter).filter(Boolean), join(homedir(), ".local", "bin")]) {
    const own = join(d, `${cmd}.exe`);
    if (existsSync(own)) return own;
    try {
      // npm writes "%dp0%\node_modules\...\claude.exe", others "%~dp0\..."; the one of a Node script names node.exe, which is not the command's own
      const names = [...readFileSync(join(d, `${cmd}.cmd`), "utf8").matchAll(/"%(?:~dp0|dp0%)\\?([^"%]+\.exe)"/gi)].map((m) => join(d, m[1]));
      const at = names.find((f) => !/[\\/]node\.exe$/i.test(f) && existsSync(f));
      if (at) return at;
    } catch {
      // no `.cmd` of it in this folder
    }
  }
  return "";
}
