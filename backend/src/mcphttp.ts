// MCP over HTTP — the second surface of the SAME tool set (`tools/index.ts`), for agents that cannot
// spawn a child process: running in a VM/sandbox, or a host that only speaks HTTP.
//
// Why it is needed (compared against engram 2026-08-02): engram has `serve`, zemory only stdio — stdio requires
// the host to be able to start the `zemory` process on the SAME machine. For any agent that cannot, zemory
// might as well not exist.
//
// There is NO new tool here: the same `handleMcpRequest`, only the transport layer changes. Adding a tool
// to one transport that the other lacks is exactly what makes the ledger say something different from the code.
//
// LIMITS, said plainly so nobody expects wrongly: the server binds LOOPBACK (constitution article 7 — data
// does not leave the machine). A Docker container by default does NOT reach the host's `127.0.0.1`: it must run
// `--network host`, or map the port, or have the agent talk through a relay hop on the host.
// Binding beyond loopback opens the memory store to the network — not done by default, and not done on the sly.

import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { handleMcpRequest } from "./mcp.js";
import { checkLoopback } from "./util/loopback.js";

const DEFAULT_MCP_HTTP_PORT = 4445; // 4444 is the UI daemon; next to each other to be easy to remember

const MAX_BODY = 1_000_000; // MCP's JSON-RPC messages are small; capped here so nobody can stuff the RAM

function send(res: ServerResponse, code: number, body: unknown): void {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(code, {
    "content-type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(text),
  });
  res.end(text);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export async function handleHttpMcp(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const guard = checkLoopback(req);
  if (!guard.ok) return send(res, 403, `forbidden (${guard.why})`);

  const path = (req.url ?? "/").split("?")[0];
  if (req.method === "GET" && (path === "/ping" || path === "/")) {
    return send(res, 200, { app: "zemory-mcp", transport: "http", pid: process.pid });
  }
  if (req.method !== "POST") return send(res, 405, "use POST /mcp with a JSON-RPC body");
  if (path !== "/mcp" && path !== "/") return send(res, 404, "not found (POST /mcp)");

  let text: string;
  try {
    text = await readBody(req);
  } catch {
    return send(res, 413, "body too large");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return send(res, 200, {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: err instanceof Error ? err.message : "Parse error." },
    });
  }
  // Batch: MCP allows sending an array. Return an array in the same order, dropping the elements that are notifications
  // (handleMcpRequest returns undefined) — exactly like the stdio path, no semantics of its own.
  if (Array.isArray(parsed)) {
    const out = (await Promise.all(parsed.map((m) => handleMcpRequest(m)))).filter((r) => r !== undefined);
    return out.length ? send(res, 200, out) : send(res, 202, "");
  }
  const response = await handleMcpRequest(parsed as Parameters<typeof handleMcpRequest>[0]);
  // Notifications (`notifications/*`) have no response ⇒ 202, NOT an empty 200 body:
  // a client waiting for JSON that receives an empty string reports a parse error on its side.
  return response ? send(res, 200, response) : send(res, 202, "");
}

export async function runMcpHttp(port = DEFAULT_MCP_HTTP_PORT): Promise<void> {
  const server = createServer((req, res) => {
    void handleHttpMcp(req, res).catch(() => send(res, 500, "internal error"));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  console.error(`zemory mcp — HTTP transport on http://127.0.0.1:${port}/mcp (loopback only)`);
  await new Promise<void>(() => {}); // runs until stopped
}
