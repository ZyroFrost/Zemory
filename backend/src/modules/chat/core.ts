/**
 * plan/45 §6b - the daemon's side of `zemory-chat`, the Rust program that sees and writes to the live Claude Code sessions of this machine:
 * starts it, hands it a key over standard input, asks it. It is started apart from the daemon (a child of Node ends with its parent): the
 * hidden sessions need their keeper while the daemon is away. No program, another system or the switch off ⇒ null, and the page goes on by letters.
 */
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { request } from "node:http";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getChatLive } from "../../config/settings.js";
import { repoRootOf } from "../../core/config.js";
import { daemonLog } from "../../logging/daemon-log.js";
import { currentMemoryDir } from "../../memory/db.js";
import { cliProgram } from "../../platform/cli-program.js";

export type Answer = Record<string, unknown>;
interface Link { port: number; key: string }

const PORT = 4446; // next to 4444 (the page) and 4445 (MCP)
const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
let link: Promise<Link | null> | null = null;
let notBefore = 0;

const home = (): string => join(currentMemoryDir(), "chat");
/** Has it ever run here? Then a new daemon starts it: hidden sessions of the last run may wait for their keeper. */
export const chatUsed = (): boolean => existsSync(join(home(), "chat.db"));

/** The program to run: a copy beside its store, named by its content, so a build or an update never meets a file in use. */
function program(): string | null {
  const built = [join(dist, "zemory-chat.exe"), join(dist, "..", "backend", "target", "release", "zemory-chat.exe")].filter((f) => existsSync(f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  if (!built) return null;
  const dir = home(), name = `zemory-chat-${createHash("sha256").update(readFileSync(built)).digest("hex").slice(0, 10)}.exe`;
  mkdirSync(dir, { recursive: true });
  if (!existsSync(join(dir, name))) copyFileSync(built, join(dir, name));
  for (const old of readdirSync(dir)) if (/^zemory-chat-\w+\.exe$/.test(old) && old !== name) try { rmSync(join(dir, old)); } catch { /* still runs: the next start clears it */ }
  return join(dir, name);
}

/** `ended` = this very program is gone; another may have taken its place by then. */
async function start(ended: () => void): Promise<Link | null> {
  const exe = process.platform === "win32" ? program() : null;
  if (!exe) return null;
  const key = randomBytes(24).toString("hex"), child = spawn(exe, [], { detached: true, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
  const said = await new Promise<string>((done) => {
    const late = setTimeout(() => done(""), 15_000), end = (s: string): void => { clearTimeout(late); done(s); };
    child.once("error", () => end("")).once("exit", () => end(""));
    child.stdout.once("data", (d) => end(String(d)));
    child.stdin.on("error", () => undefined).write(JSON.stringify({
      key, port: Number(process.env.ZEMORY_CHAT_PORT) || PORT, db: join(home(), "chat.db"), home: process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), claude: cliProgram("claude"),
    }) + "\n");
  });
  let hello: Answer = {};
  try { hello = JSON.parse(said) as Answer; } catch { /* it ended without a word */ }
  if (hello.ok !== true) {
    daemonLog(`zemory-chat did not start: ${String(hello.error ?? "no answer")}`);
    child.stdin.end();
    return null;
  }
  child.once("exit", (code) => {
    ended();
    if (code) { daemonLog(`zemory-chat ended with code ${code}: started again`); setTimeout(() => void connect(), 1000).unref(); } // 0 = it had nothing left to do
  });
  for (const x of [child, child.stdin, child.stdout] as unknown as { unref?: () => void }[]) x.unref?.();
  return { port: Number(hello.port), key };
}

/** The running program, started when there is none; one that failed to start is tried again after a minute. */
export function connect(): Promise<Link | null> {
  if (link) return link;
  if (Date.now() < notBefore) return Promise.resolve(null);
  const mine: Promise<Link | null> = start(() => { if (link === mine) link = null; }).catch(() => null).then((l) => { if (!l) { notBefore = Date.now() + 60_000; if (link === mine) link = null; } return l; });
  return (link = mine);
}

function post(l: Link, path: string, body: Answer, ms: number): Promise<Answer | "gone" | null> {
  return new Promise((done) => {
    const b = JSON.stringify(body);
    const req = request({ host: "127.0.0.1", port: l.port, path, method: "POST", timeout: ms, headers: { "x-chat-key": l.key, "content-length": Buffer.byteLength(b) } }, (res) => {
      let s = "";
      res.setEncoding("utf8").on("data", (d: string) => { s += d; }).on("error", () => done("gone")).on("end", () => { try { done(JSON.parse(s) as Answer); } catch { done("gone"); } });
    });
    req.on("timeout", () => { done(null); req.destroy(); }).on("error", () => done("gone")).end(b);
  });
}

/** Is the program still there? A call that broke off does not tell: on a machine at its limit this process stands still between its call and the words of it, and the
 *  other side lets go of the line. Taken for dead (02/01, twice in 20 minutes), a program was replaced in the middle of what its hands did. */
const answers = async (l: Link): Promise<boolean> => { const a = await post(l, "/ping", {}, 5000); return a !== null && a !== "gone" && a.ok === true; };

/** The live sessions in an answer under the name of their repo: the program knows only the folder each one stands in. */
function named(a: Answer): Answer {
  for (const v of Array.isArray(a.views) ? (a.views as Answer[]) : []) if (typeof v.cwd === "string" && v.cwd) v.repo = basename(repoRootOf(v.cwd));
  return a;
}

/** One question. null = nobody answers here. One that ended under the question is started again and asked once more, except where a second
 *  time would press keys twice; a line sent keeps its mark (`client`), so it is never typed twice. */
export async function askChat(path: string, body: Answer = {}, ms = 8000): Promise<Answer | null> {
  if (!getChatLive()) return null;
  for (let turn = 0; turn < 2; turn++) {
    const at = connect(), l = await at;
    if (!l) return turn ? { ok: false, why: "gone" } : null;
    const a = await post(l, path, body, ms);
    if (a !== "gone") return a ? named(a) : { ok: false, why: "late" };
    if (link === at && !(await answers(l)) && link === at) link = null; // several pages ask at once: only the first of them drops it, the others would end the new one
    if (!/^\/(events|send)$/.test(path)) break;
  }
  return { ok: false, why: "gone" };
}

/** The program to ask when it is not one started here (tests). */
export function linkTo(l: Link | null): void { link = l && Promise.resolve(l); }

/** What the running program knows of the live sessions now; [] when it does not run (it is not started for this). */
export async function views(): Promise<Answer[]> {
  const r = link && getChatLive() ? await askChat("/views") : null;
  return Array.isArray(r?.views) ? (r.views as Answer[]) : [];
}
