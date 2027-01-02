// The programs running from a folder (Windows), and stopping them: what holds a folder that is about to be renamed. The query
// and the stop are the updater's own (backend/scripts/update-steps.mjs), which cannot live in dist/ and is loaded from there.
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

interface UpdateSteps {
  underDistScript: (dir: string, skip: number[]) => string;
  stopOthersUnderDist: (root: string, skip: number[], say: (line: string) => void) => Promise<string[]>;
}
const steps = (): Promise<UpdateSteps> =>
  import(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "backend", "scripts", "update-steps.mjs")).href) as Promise<UpdateSteps>;
const SELF = [process.pid, process.ppid];

/** `<pid> <name>` of every program whose file lies under `dir`, this process and its parent left out. */
export async function programsUnder(dir: string): Promise<string[]> {
  if (process.platform !== "win32") return [];
  const { stdout } = await promisify(execFile)("powershell", ["-NoProfile", "-NonInteractive", "-Command", (await steps()).underDistScript(dir, SELF)], { encoding: "utf8", windowsHide: true, timeout: 60_000 });
  return stdout.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\d+ /.test(l));
}

/** Stop every program running from `<root>/dist` (the tray, the window): they hold the folder. */
export async function stopProgramsUnder(dist: string, say: (line: string) => void): Promise<void> {
  await (await steps()).stopOthersUnderDist(dirname(dist), SELF, say);
}
