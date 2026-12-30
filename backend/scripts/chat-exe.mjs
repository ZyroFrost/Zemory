#!/usr/bin/env node
// chat-exe.mjs - gets zemory-chat.exe (Rust, plan/45 §11) onto a machine that has no Rust: a step of `npm run build`, the one
// road every install and every update takes.
//
// The program is built on one machine and lies on a GitHub release; `backend/zemory-chat/release.json` (in git) pins which one
// belongs to this tree, by its sha256. A file with another sum never reaches dist/. No program ⇒ the build still passes and the
// Chat page goes by letters.
//
//   node backend/scripts/chat-exe.mjs             the build step: bring the pinned program into dist/
//   node backend/scripts/chat-exe.mjs --pack      build it here and write the pin
//   node backend/scripts/chat-exe.mjs --publish   put the pinned program on its release (outward: only when the person orders it)
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const REPO = "ZyroFrost/Zemory";
const NAME = "zemory-chat.exe";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const read = (f) => { try { return readFileSync(f); } catch { return null; } };
const paths = (root) => ({
  pin: join(root, "backend", "zemory-chat", "release.json"),
  dist: join(root, "dist", NAME),
  own: join(root, "backend", "target", "release", NAME),
});

/** The sum of everything the program is built from. Line ends do not count: git may write them either way. */
export function sourceSum(root = ROOT) {
  const files = ["Cargo.toml", "Cargo.lock"];
  for (const crate of ["chat-core", "zemory-chat"]) {
    files.push(`${crate}/Cargo.toml`, ...readdirSync(join(root, "backend", crate, "src")).filter((f) => f.endsWith(".rs")).sort().map((f) => `${crate}/src/${f}`));
  }
  const h = createHash("sha256");
  for (const f of files) h.update(`${f}\n${readFileSync(join(root, "backend", f), "utf8").replace(/\r\n/g, "\n")}\n`);
  return h.digest("hex");
}

const headers = (more = {}) => ({ "User-Agent": "zemory-build", ...more });
/** Over api.github.com, not the download host: some networks cut that one (see fetch-prebuilds.mjs). */
async function download(api, pin) {
  const ask = async (url, accept) => {
    const r = await fetch(url, { headers: headers({ Accept: accept }), signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
    return r;
  };
  const release = await (await ask(`${api}/repos/${REPO}/releases/tags/${pin.tag}`, "application/vnd.github+json")).json();
  const asset = release.assets?.find((a) => a.name === NAME);
  if (!asset) throw new Error(`release ${pin.tag} holds no ${NAME}`);
  return Buffer.from(await (await ask(`${api}/repos/${REPO}/releases/assets/${asset.id}`, "application/octet-stream")).arrayBuffer());
}

/** The build step. Answers what it did; it never throws, a build does not fail over this program. */
export async function bring({ root = ROOT, api = "https://api.github.com", platform = `${process.platform}-${process.arch}` } = {}) {
  const p = paths(root);
  if (platform !== "win32-x64") return "skipped: Windows x64 only";
  if (existsSync(p.own)) return "skipped: this machine builds its own";
  try {
    const pin = JSON.parse(readFileSync(p.pin, "utf8")), have = read(p.dist);
    if (have && sha(have) === pin.sha256) return `up to date (${pin.tag})`;
    const got = await download(api, pin);
    if (sha(got) !== pin.sha256) throw new Error(`the file of ${pin.tag} is not the pinned one`);
    mkdirSync(dirname(p.dist), { recursive: true });
    writeFileSync(`${p.dist}.part`, got); // beside it, then moved: a half-written program never stands at the final path
    renameSync(`${p.dist}.part`, p.dist);
    return `brought ${pin.tag} (${got.length} bytes)`;
  } catch (e) {
    return `NOT brought: ${e instanceof Error ? e.message : e}. The Chat page goes by letters until the next build`;
  }
}

function pack() {
  const p = paths(ROOT);
  // the linker leaves the time out of the file: the same sources give the same program every time and in every checkout (the GNU linker, as built here)
  const env = { ...process.env, RUSTFLAGS: "-Clink-arg=-Wl,--no-insert-timestamp" };
  const r = spawnSync("cargo", ["build", "--release", "--locked", "-p", "zemory-chat"], { cwd: join(ROOT, "backend"), stdio: "inherit", windowsHide: true, env });
  if (r.status !== 0) throw new Error("cargo build failed: the pin is left as it was");
  const exe = readFileSync(p.own), source = sourceSum();
  if (/[A-Z]:[\\/]Users[\\/]/i.test(exe.toString("latin1"))) throw new Error("the program carries a path of a person's folder: not packed");
  const pin = { tag: `chat-${source.slice(0, 10)}`, sha256: sha(exe), source };
  writeFileSync(p.pin, JSON.stringify(pin, null, 2) + "\n");
  return `packed ${pin.tag} (${exe.length} bytes)`;
}

async function publish() {
  const p = paths(ROOT), pin = JSON.parse(readFileSync(p.pin, "utf8")), exe = read(p.own);
  if (!exe || sha(exe) !== pin.sha256) throw new Error("the program built here is not the pinned one: run --pack first");
  const said = spawnSync("git", ["credential", "fill"], { cwd: ROOT, input: "protocol=https\nhost=github.com\n\n", encoding: "utf8", windowsHide: true }).stdout ?? "";
  const token = /^password=(.+)$/m.exec(said)?.[1];
  if (!token) throw new Error("git holds no sign-in for github.com");
  const send = async (url, body, type) => {
    const r = await fetch(url, { method: "POST", body, headers: headers({ Authorization: `Bearer ${token}`, "Content-Type": type }) });
    if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}: ${(await r.text()).slice(0, 200)}`);
    return r.json();
  };
  // `make_latest: false`: this is a part of a build, the releases page keeps showing the app's own newest one
  const release = await send(`https://api.github.com/repos/${REPO}/releases`,
    JSON.stringify({ tag_name: pin.tag, name: `zemory-chat ${pin.tag.slice(5)}`, body: `sha256 ${pin.sha256}`, prerelease: true, make_latest: "false" }), "application/json");
  await send(`https://uploads.github.com/repos/${REPO}/releases/${release.id}/assets?name=${NAME}`, exe, "application/octet-stream");
  return `published ${pin.tag}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const does = process.argv.includes("--pack") ? pack : process.argv.includes("--publish") ? publish : bring;
    console.log(`chat-exe: ${await does()}`);
  } catch (e) {
    console.error(`chat-exe: ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  }
}
