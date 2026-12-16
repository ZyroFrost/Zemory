// "Only serve this machine" guard — shared by EVERY local HTTP server of zemory
// (daemon UI 4444 and MCP-over-HTTP). One single copy: two copies of a security
// rule are two places to miss a patch (`02_RULES` — 1 name/concern).
//
// Two layers, learned the hard way (see the daemon guard item in `06_CHANGES`):
//   (a) `Host` must be a loopback name — a DNS-rebinding page (evil.com pointing at 127.0.0.1)
//       sends its own hostname ⇒ dropped. An unknown `Origin` is dropped too.
//   (b) `Sec-Fetch-Site`: browsers send this header for EVERY request including <img>/<script>,
//       so cross-site is blocked even on the GET path. CLI/curl do not send it ⇒ let through
//       (fail-open in the RIGHT direction: only browsers are the dangerous source here).

import type { IncomingMessage } from "node:http";

export const LOOPBACK = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;

export type LoopbackVerdict = { ok: true } | { ok: false; why: string };

export function checkLoopback(req: IncomingMessage): LoopbackVerdict {
  const host = req.headers.host ?? "";
  const origin = req.headers.origin ?? "";
  const originHost = origin.replace(/^https?:\/\//i, "");
  if (!LOOPBACK.test(host) || (origin && !LOOPBACK.test(originHost))) {
    return { ok: false, why: "not a loopback host/origin" };
  }
  const site = String(req.headers["sec-fetch-site"] ?? "");
  if (site && site !== "same-origin" && site !== "none") {
    return { ok: false, why: "cross-site request" };
  }
  return { ok: true };
}
