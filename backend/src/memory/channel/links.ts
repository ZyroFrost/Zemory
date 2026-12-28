// UI calls between machines (plan/41 §6a, §6f): a phone's call run on this machine's own daemon, and a call one paired machine hands another over
// their live link - for its phone, or for a session its Chat page reads there (plan/45 §7a).
import http from "node:http";
import { hostname } from "node:os";
import { PHONE_HEADER, PHONE_KEY, PHONE_NAME } from "../../auth/person-door.js";
import { getPeerNames } from "../../config/settings.js";
import { uiPort } from "../../core/config.js";

/** One UI call, as a phone makes it and as it is forwarded between machines (plan/41 §6a · §6f). */
export interface UiCall {
  method: string;
  path: string;
  body?: Buffer;
  type?: string;
  /** The phone it came from, when one did. */
  phone?: string;
}
export interface UiReply {
  status: number;
  type: string;
  body: Buffer;
}
export interface ForwardHub {
  /** A live link to `host` can carry calls; returns the unregister. */
  register: (host: string, call: (r: UiCall) => Promise<UiReply>) => () => void;
  /** Run a call another machine forwarded here (its phone asked for THIS machine). */
  serve: (r: UiCall) => Promise<UiReply>;
}

/** UI routes a phone may never call through its link: they run commands or hooks, not the interface (plan/41 §6a). */
// `/approval/ask` too: only the machine's own hook may raise a question - a phone answers questions, never asks them
// `/phone/` too: pairing and revoking phones is done at the machine, never by a phone
const PHONE_DENIED = /^\/(cli|hook|hooks|mcp|approval\/ask|phone)(\/|\?|$)/i;
/** A phone's UI call: bodies and answers are capped - the interface moves JSON and the odd attachment, not bulk data. */
const PHONE_REQ_MAX = 16 * 1024 * 1024;

/** Live machine-to-machine links that carry phone calls, by the other machine's host (plan/41 §6f). */
const forwardLinks = new Map<string, (r: UiCall) => Promise<UiReply>>();
export const forwardHub: ForwardHub = {
  register: (host, call) => {
    const k = host.trim().toLowerCase();
    forwardLinks.set(k, call);
    return () => {
      if (forwardLinks.get(k) === call) forwardLinks.delete(k);
    };
  },
  // a call another machine forwards here runs under the SAME door as a phone's own (deny list, size caps)
  serve: (r) => phoneRequest(r),
};

/** The cluster as a phone linked to this machine sees it: this machine, then every paired machine, and whether a live
 *  link reaches it now (plan/41 §6f). */
export function clusterMachines(): { host: string; self: boolean; linked: boolean }[] {
  const me = hostname();
  const names = Object.values(getPeerNames()).filter((h) => h && h.toLowerCase() !== me.toLowerCase());
  return [
    { host: me, self: true, linked: true },
    ...[...new Set(names)].map((h) => ({ host: h, self: false, linked: forwardLinks.has(h.toLowerCase()) })),
  ];
}

/** One UI call answered by another paired machine over the live link, behind the door a phone's call meets there; null = no link to it now. */
export const askMachine = (host: string, r: UiCall): Promise<UiReply> | null => forwardLinks.get(host.trim().toLowerCase())?.(r) ?? null;

/** Run one UI API call on this machine's own daemon over loopback, exactly as the desktop window would - or, when the phone
 *  names another machine of the cluster, hand it over the live link to that machine. */
export function phoneRequest(r: UiCall & { host?: string; phone?: string }): Promise<UiReply> {
  if (r.host && r.host.trim().toLowerCase() !== hostname().toLowerCase()) {
    const call = forwardLinks.get(r.host.trim().toLowerCase());
    if (!call) return Promise.resolve({ status: 503, type: "text/plain", body: Buffer.from(`${r.host} is not linked to ${hostname()} right now`) });
    if (PHONE_DENIED.test(r.path)) return Promise.resolve({ status: 403, type: "text/plain", body: Buffer.from("not available from a phone") });
    return call({ method: r.method, path: r.path, ...(r.body ? { body: r.body } : {}), ...(r.type ? { type: r.type } : {}), ...(r.phone ? { phone: r.phone } : {}) });
  }
  return new Promise((resolve) => {
    const deny = (status: number, why: string) => resolve({ status, type: "text/plain", body: Buffer.from(why) });
    if (!r.path.startsWith("/") || r.path.startsWith("//") || PHONE_DENIED.test(r.path)) return deny(403, "not available from a phone");
    if (r.method !== "GET" && r.method !== "POST") return deny(405, "GET or POST only");
    if (r.body && r.body.length > PHONE_REQ_MAX) return deny(413, "body too large");
    const req = http.request(
      {
        host: "127.0.0.1",
        port: uiPort(),
        method: r.method,
        path: r.path,
        // the daemon's loopback guard: a loopback Host and no Origin is what its own window sends; the phone has proved its token
        headers: { host: `127.0.0.1:${uiPort()}`, [PHONE_HEADER]: PHONE_KEY, ...(r.phone ? { [PHONE_NAME]: r.phone } : {}), ...(r.type ? { "content-type": r.type } : {}), ...(r.body ? { "content-length": String(r.body.length) } : {}) },
        timeout: 60_000,
      },
      (res) => {
        const parts: Buffer[] = [];
        let size = 0;
        res.on("data", (d: Buffer) => {
          size += d.length;
          if (size > PHONE_REQ_MAX) {
            res.destroy();
            return deny(413, "answer too large for a phone");
          }
          parts.push(d);
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 502, type: String(res.headers["content-type"] ?? "application/octet-stream"), body: Buffer.concat(parts) }));
        res.on("error", (e) => deny(502, e.message));
      },
    );
    req.on("timeout", () => req.destroy(new Error("the daemon took over 60 s")));
    req.on("error", (e) => deny(502, e.message));
    if (r.body) req.write(r.body);
    req.end();
  });
}
