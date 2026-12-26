// Browser-connector: capture web-chat (ChatGPT today) into the memory WITHOUT
// an OAuth/API that doesn't exist and WITHOUT harvesting cookies. It opens a
// dedicated browser window (persistent profile under ~/.zemory/browser/<platform>)
// with a remote-debugging port; the USER logs in there once (password never
// touches zemory), then this drives that logged-in tab over CDP to read the
// site's own conversation API. Pulled conversations are written to the platform
// import folder and ingested by the normal scan() → chatgptAdapter (origin=web).
//
// Runs the fetches INSIDE the real browser tab (via Runtime.evaluate), so they
// carry the live session and pass Cloudflare — a plain Node fetch is blocked.

import { execFile, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { createServer as createNetServer } from "node:net";
import { hostname } from "node:os";
import { basename, dirname, join } from "node:path";
import { currentMemoryDb, currentMemoryDir, openMemory } from "./db.js";
import { type ScanReport, restampAccount, scan, stampAccount } from "./ingest.js";
import { isExcluded } from "./scope.js";
import { WEB_PLATFORMS, accountKey, accountsOf, isEmail, platformsInUse, pullableAccountsOf } from "./webslots.js";
import { findBorrowSource, jarHasSession } from "./borrowcookies.js";
import { getScopeExclude, getWebAuth, setWebAuth, setWebPull } from "../config/settings.js";
import { daemonLog } from "../logging/daemon-log.js";
import { Q } from "./store/queries.js";
import { RUNTIME, type Runtime } from "../util/runtime.js";

const g = globalThis as unknown as { fetch: (u: string, o?: unknown) => Promise<any>; WebSocket: any };

interface Platform {
  key: string;
  url: string;
  source: string;
  /** JS (run in-page) returning {token, email}. */
  authExpr: string;
  /** JS (run in-page) returns an ARRAY OF ID STRINGS for EVERY conversation (already paginated).
   *  (The old comment said "[{id}]", which was WRONG — it made the claude provider fail 2/2 by trusting it.) */
  listExpr: string;
  /** JS (run in-page) returning {projectId: projectName} so pulled conversations can
   *  be labelled with their Project ("folder"). On ChatGPT it ALSO drives per-project
   *  enumeration (see projectConvsExpr); on claude.ai it is labels only — measured
   *  2026-07-30, its flat list already contains project chats. Optional per platform. */
  projectsExpr?: string;
  /** JS template (run in-page) returning {ids, cursor} for ONE page of a
   *  Project's conversations. Node drives cursor paging. Optional per platform. */
  projectConvsExpr?: (gizmoId: string, cursor: string | null) => string;
  /** JS template (run in-page) returning one full conversation by id. */
  convExpr: (id: string) => string;
  /** Session-id prefix the platform's ADAPTER produces. Resume matches rows already
   *  in the memory against `<sessionPrefix><conversation id>`, so a wrong value
   *  silently disables resume (it re-pulls everything, every run). It was hardcoded
   *  `chatgpt-` here, which is exactly what happened to claude. Kept honest by
   *  scanweb-platforms.test.mjs: it runs each adapter and compares the real ids. */
  sessionPrefix: string;
  /** Which field carries the conversation's Project ("folder") key on this platform
   *  (ChatGPT: `gizmo_id` · claude.ai: `project_uuid`). Used with the projects map to
   *  stamp a readable `project_root`. */
  projectKeyOf?: (conv: unknown) => string | undefined;
  /** Tabs that belong to THIS platform. Must never match another platform's site: the
   *  in-page eval runs against whatever tab we attach to, so a loose pattern fires the
   *  claude API at chatgpt.com — HTTP 404 — which reads as "you are signed out".
   *  Measured 2026-07-30: that is exactly what produced a bogus login prompt (and a
   *  real Google password page) on an account that was signed in the whole time. */
  tabRe: RegExp;
  /** Debug port for this platform's browser window. ONE PORT PER PLATFORM: two windows
   *  cannot bind the same port, so the second one silently comes up with no CDP while
   *  the first one answers — that is how a run ends up driving the wrong site. */
  port: number;
  /** **CONNECT-ONLY** platforms — sign-in/session check works fully, but the conversation PULL path is not open yet.
   *
   *  Why this tier exists (the user pointed out 2026-09-10: *"just connect to the endpoint so it connects, no need to have data"*):
   *  the two jobs are independent. **Connecting** needs exactly three things — a URL, a window, and a check "signed in yet,
   *  as whom" — and that check reads the page's own DOM/meta, no need to know the internal API. **Pulling** needs
   *  real `listExpr`/`convExpr`, and writing them without a signed-in session to probe is only guesswork
   *  (`plan/07 §1` forbids it). So new platforms come in at this tier: sign-in works at once, pulling opens after probing.
   *
   *  A required consequence, so the surface does NOT lie: the scan stops RIGHT after authentication and returns `login-only`
   *  — not `done · 0 conversations` (reading that as "pulled, nothing there" is untrue). Platforms of this tier also
   *  LEAVE the scheduler's auto-pull loop: opening a window every 20 minutes for a platform that cannot be pulled is pointless nuisance. */
  loginOnly?: true;
  /** SECONDARY LANES on the SAME page. claude.ai carries two different things: ordinary chats
   *  (`chat_conversations`) and Cowork sessions (`/v1/code/sessions`). Those are two collections,
   *  NOT two platforms — so they share the window, the port, the sign-in session;
   *  splitting them into a third `PLATFORMS` entry would make `tabRe` collide and open an extra window on the same site. */
  sub?: {
    key: string;
    source: string;
    sessionPrefix: string;
    /** Subfolder in `imports/` — the secondary lane's adapter picks up files there. */
    importKey: string;
    listExpr: string;
    convExpr: (id: string) => string;
  };
}

// Enumerate LOOSE conversation ids (chats not filed under a Project). Defensive:
// always resolves to an ARRAY (never undefined/throws) so a transient blip
// degrades to a short list the caller retries, instead of crashing on `.length`.
// Pages until a short/empty page — the `total` field is unreliable and can
// under-report, stopping enumeration early (the old cause of missing chats).
// Project chats are NOT in this list; they come from a separate, Node-driven
// pass (projectsExpr + projectConvsExpr) so each in-page eval stays short.
const CHATGPT_LIST = `(async()=>{
  try{
    const s=await (await fetch('/api/auth/session')).json(); const t=s&&s.accessToken;
    if(!t) return [];
    const H={Authorization:'Bearer '+t};
    const ids=[]; let off=0;
    for(let p=0;p<300;p++){
      const r=await fetch('/backend-api/conversations?offset='+off+'&limit=100&order=updated',{headers:H});
      if(!r.ok) break;
      const j=await r.json(); const items=(j&&j.items)||[];
      for(const c of items){ if(c&&c.id) ids.push({id:c.id, updated:c.update_time}); }
      off+=items.length;
      if(items.length<100) break;
      await new Promise(res=>setTimeout(res,200));
    }
    return ids;
  }catch(e){ return []; }
})()`;

// One page of a Project's conversation ids, cursor-paged (a `limit` param 422s).
// Node drives the paging (see scanWeb) so each eval is short — a socket blip
// costs one page (reconnect + retry), not the whole enumeration. Always resolves
// to {ids:[], cursor:string|null}.
const chatgptProjectConvs = (gizmoId: string, cursor: string | null): string => {
  const path =
    "/backend-api/gizmos/" + gizmoId + "/conversations" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : "");
  return (
    "(async()=>{try{" +
    "var t=(await (await fetch('/api/auth/session')).json()).accessToken; var H={Authorization:'Bearer '+t};" +
    "var r=await fetch(" + JSON.stringify(path) + ",{headers:H}); if(!r.ok) return {ids:[],cursor:null};" +
    "var j=await r.json(); var items=(j&&j.items)||[];" +
    "return {ids:items.map(function(i){return i&&i.id;}).filter(Boolean), cursor:(j&&j.cursor)||null};" +
    "}catch(e){return {ids:[],cursor:null};}})()"
  );
};

// Map every Project (gizmo) id → its display name, so pulled conversations can be
// labelled with the Project ("folder") they live in. Same cursor paging as the
// enumeration; always resolves to an object (empty on any blip = no labels).
const CHATGPT_PROJECTS = `(async()=>{
  try{
    const s=await (await fetch('/api/auth/session')).json(); const t=s&&s.accessToken;
    if(!t) return {};
    const H={Authorization:'Bearer '+t};
    const map={}; let cur=null;
    for(let p=0;p<100;p++){
      const url='/backend-api/gizmos/snorlax/sidebar?conversations_per_gizmo=1'+(cur?('&cursor='+encodeURIComponent(cur)):'');
      const r=await fetch(url,{headers:H});
      if(!r.ok) break;
      const j=await r.json();
      for(const it of ((j&&j.items)||[])){ const g=it&&it.gizmo&&it.gizmo.gizmo; if(g&&g.id) map[g.id]=(g.display&&g.display.name)||g.id; }
      cur=j&&j.cursor; if(!cur) break;
      await new Promise(res=>setTimeout(res,200));
    }
    return map;
  }catch(e){ return {}; }
})()`;

// ── Claude.ai ────────────────────────────────────────────────────────────────
// Differs from ChatGPT in AUTHENTICATION: claude.ai uses a session COOKIE, no bearer token
// like ChatGPT's /api/auth/session. Running in-page, the cookie goes along by itself — no need
// (and not allowed) to read/store cookies on the Node side. Every call must carry the org id.
//
// THE ORG MUST BE CHOSEN BY CAPABILITY, NOT by array order. Measured 2026-07-30: this account
// has TWO orgs — `fd5ef0f8…` caps ['chat','claude_max'] (where the conversations live) and
// `446e19e3…` caps ['api','api_individual'] (no conversations at all). `o[0]` happened
// to return the right org on this machine; right by luck means wrong on the next machine, and the symptom would
// be "0 conversations" — looking just like not signed in.
// Fallback: only if NO org declares `capabilities` (a different/old API shape) take
// the first element; with `capabilities` present but no org having 'chat', report a CLEAR ERROR, do not
// silently use the wrong org and then blame "not signed in".
// 🔴 ONE ACCOUNT MAY HAVE SEVERAL 'chat' ORGS (measured 2026-08-28 on a company account): `Global`
// (caps chat·raven, **0 conversations**) stands BEFORE `tai.khoan@congty.example's Organization` (where the
// conversations are). The old version took the FIRST chat org ⇒ listing came out empty ⇒ "conversation list not ready ×5"
// ⇒ reported `no-tab` — while the user had just signed in and the tab was open right there. Same family as
// the `o[0]` bug above, just shifted one step: choosing by the right capability, but still choosing ONE.
// Now: `orgs` = EVERY org with 'chat'; `org` = the first one (compatible with places needing just one); the `_bag` ledger
// (globalThis, lives with the tab) records "conversation X belongs to which org" so detail calls go to the right org.
const CLAUDE_ORG_JS =
  "const _r=await fetch('/api/organizations');" +
  "if(!_r.ok) return _no('HTTP '+_r.status);" +
  "const _o=await _r.json(); const _l=Array.isArray(_o)?_o:[];" +
  "const _caps=_l.some(function(x){return x&&Array.isArray(x.capabilities);});" +
  "const _chat=_l.filter(function(x){return x&&x.uuid&&Array.isArray(x.capabilities)&&x.capabilities.indexOf('chat')>=0;});" +
  "const _all=_chat.length?_chat:(_caps?[]:(_l[0]&&_l[0].uuid?[_l[0]]:[]));" +
  "if(!_all.length) return _no(_caps?'no organization with the chat capability':'no organization');" +
  "const orgs=_all.map(function(x){return x.uuid;}); const _org=_all[0]; const org=_org.uuid;" +
  "const _bag=(globalThis.__zmOrgOf=globalThis.__zmOrgOf||{});" +
  "const _cands=function(k){return [_bag[k]].concat(orgs).filter(function(x,i,a){return x&&a.indexOf(x)===i;});};";

const CLAUDE_AUTH = `(async()=>{const _no=function(m){return {token:false,err:m};};
  try{
    ${CLAUDE_ORG_JS}
    // The ACCOUNT (its e-mail), NOT the NAME OF THE ORG. The old build returned _org.name, so the source row read
    // "<e-mail>'s Organization" / "Global"; a source is named by its account. Two account endpoints of claude.ai are
    // tried; when neither answers it falls back to the org name and SAYS it is an org (a prefix), never posing as an e-mail.
    let _who=null;
    for (const _u of ['/api/account','/api/bootstrap','/api/auth/current_account']) {
      try { const _a=await fetch(_u); if(!_a.ok) continue; const _j=await _a.json();
        // A DEEP look: the e-mail sits in another shape per endpoint (email_address ·
        // account.email_address · data.email…). The JSON tree is walked for the key that holds one:
        // cheap (a small payload), and no need to guess the shape of each endpoint.
        // (NO backtick in these comments: the whole block stands INSIDE a template literal,
        //  and one stray backtick ends the string.)
        const _seek=function(o,d){ if(!o||d>4) return null;
          if(typeof o==='string') return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(o)?o:null;
          if(typeof o!=='object') return null;
          for(const _k of Object.keys(o)){ if(!/mail/i.test(_k)) continue; const _v=_seek(o[_k],d+1); if(_v) return _v; }
          for(const _k of Object.keys(o)){ const _v=_seek(o[_k],d+1); if(_v) return _v; }
          return null; };
        _who=_seek(_j,0); if(_who) break; } catch(_e){}
    }
    // The way back: the E-MAIL IS ALREADY IN the org name of a personal account, which Claude calls
    // "<email>'s Organization". Take it out instead of showing that whole sentence on the source row.
    if(!_who && _org.name){ const _m=/^([^\\s@]+@[^\\s@]+\\.[^\\s@]+)/.exec(String(_org.name)); if(_m) _who=_m[1]; }
    return {token:true, email:(_who||(_org.name?('org: '+_org.name):null))};
  }catch(e){ return {token:false, err:String(e)}; }
})()`;

// Lists conversation ids. Paginates by offset/limit; stops on a short page — does NOT trust
// the total field (lesson from ChatGPT: an under-reported total stopped early, losing chats).
//
// MEASURED 2026-07-30 — DIFFERS from ChatGPT at the key point: this list ALSO CARRIES chats sitting
// in a Project. Checked two ways: (a) items have a non-null `project_uuid`/`project:{name}`;
// (b) compared the id SET with `…/projects/<pid>/conversations` → every project id
// is in this list (`projectIdsMissingFromLoose: []`). So claude does NOT need
// `projectConvsExpr` like ChatGPT (in ChatGPT, chats in a Project really sit outside the
// flat list). Do not "patch" it by adding a project enumeration loop — it would only fetch
// exactly the ids already there.
const CLAUDE_LIST = `(async()=>{const _no=function(){return [];};
  try{
    ${CLAUDE_ORG_JS}
    const ids=[];
    for(const _g of orgs){ let off=0;
    for(let p=0;p<300;p++){
      const r = await fetch('/api/organizations/'+_g+'/chat_conversations?limit=100&offset='+off);
      if(!r.ok) break;
      const j = await r.json();
      const items = Array.isArray(j) ? j : ((j && j.data) || []);
      for(const c of items){ if(c && c.uuid){ ids.push({id:c.uuid, updated:c.updated_at}); _bag[c.uuid]=_g; } }
      off += items.length;
      if(items.length < 100) break;
      await new Promise(res=>setTimeout(res,200));
    } }
    // Returns an ARRAY OF STRINGS, not of objects: the REAL contract is an array of strings (see
    // CHATGPT_LIST: ids.push(c.id)), although the comment of the Platform interface says the opposite.
    // The first build trusted that comment: the URL became .../[object Object], HTTP 400, 2 of 2 failed.
    return ids;
  }catch(e){ return []; }
})()`;

// Map project uuid → name, so `project_root` is the NAME rather than the raw uuid. Needed because
// the DETAIL payload of a conversation (`?tree=True…`) only has `project_uuid`, while
// `project` is NULL — measured 2026-07-30; the flat list on the other hand has `project:{name}`.
// The adapter reads from the detail payload, so without this map the label is a uuid.
// Pagination: `?limit=100` checked (200); `offset` NOT checked yet (the measured account only
// has 1 project). The `!fresh` guard handles a server ignoring offset — returning the same page gives
// no new key ⇒ stop, no endless loop.
const CLAUDE_PROJECTS = `(async()=>{const _no=function(){return {};};
  try{
    ${CLAUDE_ORG_JS}
    const map={};
    for(const _g of orgs){ let off=0;
    for(let p=0;p<50;p++){
      const r = await fetch('/api/organizations/'+_g+'/projects?limit=100&offset='+off);
      if(!r.ok) break;
      const j = await r.json();
      const items = Array.isArray(j) ? j : ((j && j.data) || []);
      let fresh=0;
      for(const it of items){ if(it && it.uuid && !(it.uuid in map)){ map[it.uuid]=(it.name||it.uuid); fresh++; } }
      off += items.length;
      if(items.length < 100 || !fresh) break;
      await new Promise(res=>setTimeout(res,200));
    } }
    return map;
  }catch(e){ return {}; }
})()`;

// ── Cowork (claude.ai) ───────────────────────────────────────────────────────
// Cowork sessions are NOT in `chat_conversations`; they live at `/v1/code/sessions` — an entirely
// different namespace. Measured 2026-07-31: six guessed paths under `/api/organizations/…`
// all 404; found by hooking the page's `fetch` and then really opening a session.
//
// THESE FIVE HEADERS ARE REQUIRED — missing any one of them gives **400**, even when the session cookie
// is completely valid. That is why my first bare call failed and nearly led to the wrong conclusion
// "cannot be read".
const COWORK_HEADERS =
  "{'anthropic-version':'2023-06-01','anthropic-beta':'ccr-byoc-2025-07-29'," +
  "'anthropic-client-feature':'ccr','anthropic-client-platform':'web_claude_ai'," +
  "'x-organization-uuid':org}";

// ONE call, NO pagination via `resume_token`. Measured 2026-07-31: that token is NOT a
// page cursor — passing it back to `/v1/code/sessions` switches the endpoint into WAIT mode
// (long-poll, a relative of `/sessions/watch`) and it **never returns**. The first version's "pagination"
// loop hung a whole 25-minute run with only 10 seconds of CPU — hung, not slow.
const COWORK_LIST = `(async()=>{const _no=function(){return [];};
  try{
    ${CLAUDE_ORG_JS}
    const _H=function(org){return ${COWORK_HEADERS};};
    const out=[];
    for(const _g of orgs){
    const r=await fetch('/v1/code/sessions?tags=cowork-remote&limit=100&include_trigger_sessions=true',{headers:_H(_g)});
    if(!r.ok) continue;
    const j=await r.json(); const items=(j&&j.data)||[];
    for(const s of items){ if(s&&s.id){ out.push({id:s.id, updated:(s.last_event_at||s.updated_at||s.created_at), title:(s.title||s.name||null)}); _bag['cw:'+s.id]=_g; } }
    }
    return out;
  }catch(e){ return []; }
})()`;

// One Cowork session = metadata + all events. Merged here so the adapter only has to read
// one single object, in the same "one file → many sessions" mold as the other two web adapters.
const coworkConv = (id: string): string =>
  `(async()=>{const _no=function(m){throw new Error(m);};` +
  CLAUDE_ORG_JS +
  `const _H=function(org){return ${COWORK_HEADERS};};` +
  // The session's right org (the `_bag` ledger written by COWORK_LIST); not in the ledger ⇒ try every chat org in turn.
  `let H=null, r=null; for(const _g of _cands('cw:${id}')){ H=_H(_g); r=await fetch('/v1/code/sessions/${id}/events?limit=500',{headers:H}); if(r.ok) break; }` +
  `if(!r||!r.ok) throw new Error('HTTP '+(r?r.status:0));` +
  `const m=await fetch('/v1/code/sessions/${id}',{headers:H});` +
  `const meta=m.ok?await m.json():{};` +
  // Also ONE call: `resume_cursor` is the cursor of the watch stream, not the next page
  // — using it to paginate falls into the same long-poll trap as the session list.
  `const j=await r.json(); const out=(j&&j.data)||[];` +
  `return {id:'${id}', title:(meta&&(meta.title||meta.name))||null, created_at:(meta&&meta.created_at)||null, last_event_at:(meta&&meta.last_event_at)||null, events:out};})()`;

const claudeConv = (id: string): string =>
  // ONE LINE, like the chatgpt version. My first version was multi-line and pull failed 2/2 — same URL,
  // probed separately through CDP all 4 variants returned 200. The only difference was the line breaks.
  // `_no` THROWS here (unlike the exprs above): fetchConv relies on the exception to retry/back off.
  `(async()=>{const _no=function(m){throw new Error(m);};` +
  CLAUDE_ORG_JS +
  // The org of THIS conversation (the `_bag` ledger written by CLAUDE_LIST) goes first; no ledger entry ⇒ try them in turn.
  `let r=null; for(const _g of _cands('${id}')){ r=await fetch('/api/organizations/'+_g+'/chat_conversations/${id}?tree=True&rendering_mode=messages&render_all_tools=true'); if(r.ok) break; }` +
  `if(!r||!r.ok) throw new Error('HTTP '+(r?r.status:0)); return r.json();})()`;

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);

// ── Gemini (gemini.google.com) ────────────────────────────────────────────────
// Checks sign-in WITHOUT an internal API. Measured 2026-09-10 (300 s probe window): Gemini has no REST for
// history — everything goes through `POST /_/BardChatUi/data/batchexecute`, and its `rpcid` changes with each
// deploy. But the question "signed in yet" the page answers itself: not signed in ⇒ Google redirects to
// `accounts.google.com` (or shows a Sign in button); signed in ⇒ there is a prompt box and an account menu.
// Email: scan `WIZ_global_data` for an email-shaped string (the same "deep probe" approach as CLAUDE_AUTH), without
// pinning a key — the keys in WIZ are numbers that change with the build.
const GEMINI_AUTH = `(async()=>{try{
  if(/accounts\\.google\\.com|ServiceLogin/.test(location.href)) return {token:false};
  // 🔴 SIGNED IN and WHO are TWO questions: never infer one from the other. The first REAL run (2026-09-10)
  // said "connected" on a profile nobody had signed in to, only because the e-mail probe caught a string SHAPED
  // like an e-mail in WIZ_global_data. Now the token rests ONLY on interface evidence of a live session (the
  // Google account menu, or the prompt box), and the e-mail is EXTRA, read AFTER that.
  var EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}$/;
  var acct = document.querySelector('a[href*="SignOutOptions"],a[aria-label*="Google Account"],a[aria-label*="Tài khoản Google"]');
  var box = document.querySelector('rich-textarea,[contenteditable="true"][role="textbox"]');
  var askLogin = /\\b(sign in|log in|đăng nhập)\\b/i.test((document.body.innerText||'').slice(0,3000));
  if(!((!!acct || !!box) && !askLogin)) return {token:false};
  // A STRICT filter: the old class [^\\s@]+ also took quotes, commas, brackets and slashes, which is how an internal
  // URL of Google (default-bard-run-dev.corp.goog) got in and became the identity stamped on the sessions.
  var email=null, w=(window.WIZ_global_data||{});
  for (var k in w) { var v=w[k]; if (typeof v==='string' && v.length<255 && EMAIL.test(v)) { email=v; break; } }
  if(!email){ var el=document.querySelector('a[aria-label*="@"],[data-email]');
    if(el){ var t=(el.getAttribute('data-email')||el.getAttribute('aria-label')||'');
      var mm=/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}/.exec(t); if(mm) email=mm[0]; } }
  return {token:true, email: email};
}catch(e){ return {token:false, err:String(e)}; }})()`;

// ── Gemini (gemini.google.com) — THE PULL PATH, measured 2026-09-11 on a signed-in session ────────────
//
// `plan/07 §17.2` already measured the hard part: Gemini has NO REST for history, everything goes through an internal
// RPC `POST /_/BardChatUi/data/batchexecute`, and **`rpcid` changes with each deploy**, so pinning it means
// building a parser that will break SILENTLY. This round probed both ends on a real session:
//   · list    `MaZiqc`  args `[<limit>,null,[0,null,1]]` → 101 conversations (id `c_…` · title · epoch)
//   · detail  `hNvQHb`  args `[<id>,100,null,1,[0],[4],null,1]` → the TURNS, each turn:
//        `t[0][1]`          = the turn's durable id (`r_…`) — the dedup key
//        `t[2][0][0]`       = the PERSON's text
//        `t[3][0][0][1][0]` = Gemini's FULL answer
//        (`t[3][12]…` is only a rebuild of that same answer by blocks — do NOT take it, it would duplicate)
//     Confirmed 8/8 turns over 3 conversations have both ends.
//
// Three side measurements, written down so the next session need not probe again: the first parameter of `MaZiqc` is a **limit**, not
// a page number (`29→30` · `100→101` · `500→101` ⇒ the store ends at 101) · `hNvQHb` with limit 10 and 100 gives
// **the same 6 turns** ⇒ 100 is wide enough · **29/30** items in the list have an epoch mark (missing ⇒ `at=0`,
// falling back to the old behavior "already there, skip").
//
// 🔴 TURNS COME BACK NEWEST FIRST (epoch descending) and the adapter must reverse them. This is why
// the dedup key must NOT use the ordinal index: adding a new turn shifts every index by one ⇒ reloading
// the whole conversation as duplicate messages. Use the platform's own `r_…`.
const GEMINI_CALL = `const _zc=async function(rpc,args){
    const w=window.WIZ_global_data||{};
    const b=new URLSearchParams();
    b.set('f.req', JSON.stringify([[[rpc, JSON.stringify(args), null, 'generic']]]));
    if(w.SNlM0e) b.set('at', w.SNlM0e);
    const u='/_/BardChatUi/data/batchexecute?rpcids='+rpc+'&source-path=%2Fapp&bl='+(w.cfb2h||'')+
      '&f.sid='+(w.FdrFJe||'')+'&hl=vi&_reqid='+Math.floor(Math.random()*900000)+'&rt=c';
    const r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:b.toString()});
    if(!r.ok) throw new Error('HTTP '+r.status);
    return await r.text();
  };
  // Unwrap the batchexecute frame: drop the anti-XSSI prefix, then take the blocks ["wrb.fr","<rpc>","<json string>"].
  // Read by LINE + JSON.parse instead of a regex: the text also holds escaped line breaks, which a regex cuts wrongly.
  const _zu=function(txt,rpc){
    const out=[];
    const body=String(txt).replace(/^\\)\\]\\}'\\s*/,'');
    for(const line of body.split('\\n')){
      const s=line.trim(); if(s.charAt(0)!=='[') continue;
      let a; try{ a=JSON.parse(s); }catch(e){ continue; }
      (function walk(x){ if(!Array.isArray(x)) return;
        if(x[0]==='wrb.fr' && x[1]===rpc && typeof x[2]==='string'){ try{ out.push(JSON.parse(x[2])); }catch(e){} }
        for(const y of x) walk(y); })(a);
    }
    return out;
  };`;

const GEMINI_LIST = `(async()=>{
  try{
    ${GEMINI_CALL}
    const blocks=_zu(await _zc('MaZiqc',[300,null,[0,null,1]]),'MaZiqc');
    const seen={}, out=[];
    (function walk(x,d){
      if(!Array.isArray(x)||d>8) return;
      if(typeof x[0]==='string' && /^c_[0-9a-f]{6,}/.test(x[0]) && !seen[x[0]]){
        seen[x[0]]=1;
        const strs=x.filter(function(y){ return typeof y==='string' && y!==x[0] && !/^rc?_[0-9a-f]{6,}$/.test(y); });
        const eps=[]; (function n(y,dd){ if(typeof y==='number'&&y>1600000000&&y<2000000000) eps.push(y);
          if(Array.isArray(y)&&dd<5) for(const z of y) n(z,dd+1); })(x,0);
        // The time goes back as an ISO STRING: asItem multiplies every NUMBER by 1000 (the contract follows ChatGPT,
        // which returns seconds). Raw epoch seconds would be right too, but ISO does not depend on that contract.
        out.push({id:x[0], title:(strs[0]||null), updated:(eps.length?new Date(eps[0]*1000).toISOString():null)});
      }
      for(const y of x) walk(y,d+1);
    })(blocks,0);
    return out;
  }catch(e){ return []; }
})()`;

const geminiConv = (id: string): string => `(async()=>{
  ${GEMINI_CALL}
  const blocks=_zu(await _zc('hNvQHb',[${JSON.stringify(id)},100,null,1,[0],[4],null,1]),'hNvQHb');
  const turns=(blocks[0]&&blocks[0][0])||[];
  const out=[];
  for(const t of turns){
    const rid=(t&&t[0]&&t[0][1])||null;
    const user=(t&&t[2]&&t[2][0]&&t[2][0][0])||null;
    const model=(t&&t[3]&&t[3][0]&&t[3][0][0]&&t[3][0][0][1]&&t[3][0][0][1][0])||null;
    const eps=[]; (function n(y,dd){ if(typeof y==='number'&&y>1600000000&&y<2000000000) eps.push(y);
      if(Array.isArray(y)&&dd<5) for(const z of y) n(z,dd+1); })(t,0);
    if(user||model) out.push({rid:rid, at:(eps.length?eps[0]:null), user:user, model:model});
  }
  if(!out.length) throw new Error('no turns could be read');
  return {conversationId:${JSON.stringify(id)}, turns:out};
})()`;

// ── GitHub Copilot (github.com/copilot) ──────────────────────────────────────
// `meta[name="user-login"]` is github.com's CHEAPEST and most durable sign-in mark — present on every
// page while the session lives, gone when it ends. No email (GitHub does not expose the email on the page), so
// the identity here is the **login name**; `accountKey()` sees it is not an email and uses the slot name itself,
// while the source row can still show "who" — the same way CLAUDE_AUTH handles the case of only knowing the org name.
const COPILOT_AUTH = `(async()=>{try{
  var m = document.querySelector('meta[name="user-login"]');
  var who = m && m.content ? m.content : null;
  if (who) return {token:true, email:who};
  if (/^\\/(login|session|sessions)/.test(location.pathname)) return {token:false};
  return {token:false};
}catch(e){ return {token:false, err:String(e)}; }})()`;

/**
 * GitHub Copilot — THE PULL PATH, measured 2026-09-11 on the `ZyroFrost` session.
 *
 * Three facts, each one a way to fail if not known:
 *  ① Token: `POST github.com/github-copilot/chat/token` needs **BOTH** headers `GitHub-Verified-Fetch:
 *    true` and `Accept: application/json` — measured: missing both ⇒ **422**, only verified ⇒ **400**,
 *    both ⇒ **200** `{token, expiration, ssoOrgIDs}`.
 *  ② The scheme is **`GitHub-Bearer`**, NOT `Bearer` — the platform says so plainly when wrong:
 *    `400 bad request: Authorization header is badly formatted`. Found by arithmetic rather than
 *    guessing: the header the page sends is 122 characters long, the token 108, a gap of exactly 14 = `"GitHub-Bearer "`.
 *  ③ Plus `copilot-integration-id: copilot-chat` and `X-GitHub-Api-Version: 2025-05-01`.
 *
 * 🔴 **THE SHAPE OF A CONVERSATION IS NOT MEASURED YET — and that is why `copilotConv` does NOT guess.** This account
 * returns `{threads: []}` (measured again twice, 09-11 and 09-12: truly empty, `orgs_failed_to_load:false`),
 * so there is no sample to build a parser from; `plan/07 §1` forbids writing from guesswork. The lane stays OPEN because open,
 * the surface says the truth *"pulled, the platform's store is empty"* instead of *"no pull path yet"*; and the day the user
 * sends the first chat, the pull will **report a clear error** (see `copilotConv`) rather than stuffing distorted
 * content into the store. That error is the very signal to go measure — not an incident.
 */
const COPILOT_TOKEN = `const _tok=async function(){
    const r=await fetch('/github-copilot/chat/token',{method:'POST',headers:{'GitHub-Verified-Fetch':'true','Accept':'application/json'}});
    if(!r.ok) throw new Error('token HTTP '+r.status);
    const j=await r.json();
    if(!j || !j.token) throw new Error('token rong');
    return j.token;
  };
  const _api='https://api.individual.githubcopilot.com';
  const _H=function(t){ return {Authorization:'GitHub-Bearer '+t,'copilot-integration-id':'copilot-chat','X-GitHub-Api-Version':'2025-05-01'}; };`;

const COPILOT_LIST = `(async()=>{
  try{
    ${COPILOT_TOKEN}
    const t=await _tok();
    const r=await fetch(_api+'/github/chat/threads',{headers:_H(t)});
    if(!r.ok) return [];
    const j=await r.json();
    const arr=Array.isArray(j)?j:((j&&(j.threads||j.data||j.items))||[]);
    return arr.map(function(x){
      if(!x||!x.id) return null;
      const u=x.updated_at||x.last_updated_at||x.created_at||null;
      return {id:String(x.id), title:(x.name||x.title||null), updated:u};
    }).filter(Boolean);
  }catch(e){ return []; }
})()`;

const copilotConv = (id: string): string => `(async()=>{
  ${COPILOT_TOKEN}
  const t=await _tok();
  // Two candidate paths; the one that answers JSON is taken. The inner shape is NOT guessed: the WHOLE payload goes back
  // with the path it came from, so the first measured run has something real to look at.
  const tried=[];
  for(const p of ['/github/chat/threads/${id}/messages','/github/chat/threads/${id}']){
    try{
      const r=await fetch(_api+p,{headers:_H(t)});
      tried.push(p+' → '+r.status);
      if(!r.ok) continue;
      const j=await r.json();
      return {threadId:'${id}', from:p, raw:j};
    }catch(e){ tried.push(p+' → '+String(e)); }
  }
  throw new Error('could not read the GitHub Copilot thread: '+tried.join(' | '));
})()`;

/**
 * The sign-in check for MICROSOFT's two Copilot platforms (entirely different from GitHub Copilot — `plan/07 §17.3`).
 *
 * 🔴 Written CAUTIOUSLY per the lesson `[2026-09-10h]`: Gemini's first version inferred `token` from *"found
 * an email-shaped string"*, and an internal Google URL became the identity stamped on the session. So
 * here `token` relies ONLY on evidence of a LIVE session (a compose box on the page, and not being on the sign-in
 * page), while the identity is sought INSIDE EXACTLY the account control area — the whole page is not scanned.
 *
 * ⚠ Selectors not measured on a real session yet (nobody signed in). This is the `loginOnly` tier, so the cost
 * of guessing wrong is *"reports not signed in although signed in"* — visible at once and fixed with one probe
 * run, not junk written into the store. Better that than requiring a session before building the thing that allows
 * signing in — exactly the vicious circle the user pointed out on 2026-09-10.
 */
// 🔴 Takes the pattern STRING and builds the regex INSIDE the page with `new RegExp`, does NOT interpolate the bare `source`.
// The first version wrote `if (${re.source}.test(...))` ⇒ the code reaching the page was `if (login\.live\.com|... .test(…))`
// — not a regex but a SYNTAX ERROR, so the whole expression threw and always returned "not signed in". Measured
// 2026-09-11: the user finished signing in to M365, the page had the compose box, zemory still reported not connected. This is exactly
// the "regex inside a template literal" family of traps `05_TODO` recorded twice (`\s` has its backslash eaten by JS).
const msAuth = (loginHostPattern: string): string => `(async()=>{try{
  if (new RegExp(${JSON.stringify(loginHostPattern)}, 'i').test(location.hostname)) return {token:false};
  if (/^\\/(login|signin|oauth2|common)/i.test(location.pathname)) return {token:false};
  // Evidence of a LIVE session: the compose box was drawn. Measured on a real M365 session (2026-09-11):
  // 1 element [role="textbox"], 0 textarea, so the selector puts the role first.
  if (!document.querySelector('[role="textbox"], [contenteditable="true"], textarea')) return {token:false};
  // WHO: Microsoft shows no e-mail on the page (measured: 0 e-mail strings in the body). What is really there is the label
  // of the account button (measured: "<name> - <department>, Work account"). Take EXACTLY that label and cut the tail
  // "…, Work/Personal account"; do NOT scan the whole page for an e-mail (the trap of 2026-09-10: an internal URL passed
  // the e-mail class and became the identity stamped on the sessions).
  var who = null;
  var lab = [].slice.call(document.querySelectorAll('[aria-label]'))
    .map(function(x){ return x.getAttribute('aria-label') || ''; })
    .filter(function(s){ return /\\baccount\\b/i.test(s) && s.length < 120; })[0];
  if (lab) who = lab.replace(/,?\\s*(work|personal|school)\\s+account\\s*$/i, '').trim() || null;
  return who ? {token:true, email:who} : {token:true};
}catch(e){ return {token:false, err:String(e)}; }})()`;

const MSCOPILOT_AUTH = msAuth("login\\.live\\.com|login\\.microsoftonline\\.com");

/**
 * M365 Copilot: the session evidence is a **DATA CALL**, not a fully rendered interface.
 *
 * 🔴 Why it moved away from `msAuth` (measured 2026-09-11, a REAL run): the version relying on `[role="textbox"]` reported
 * *"not signed in"* on a profile WITH all its session cookies — `checkAuth` evaluated right after the page reached
 * the right origin, while Microsoft's SPA needs ~30 seconds to build the compose box. **Not rendered yet ≠ not signed
 * in**, but the consequence is the same: the pull stops and asks the user to sign in again to an account
 * that is signed in. Same family as the `awaitOrigin` trap patched 2026-08-28 — only waiting for the DOM instead of the URL.
 *
 * Now it asks exactly what the pull will use: `POST /chat` (RefreshNavPane). Session alive ⇒ 200 + JSON, i.e.
 * NOT a guess but the very capability we need. Session lost ⇒ Microsoft redirects to `login.*` (blocked on
 * the first line) or returns HTML/4xx ⇒ does not pass the `content-type: json` door.
 * The compose box is KEPT AS THE FALLBACK for the day Microsoft changes the call's shape — lose one layer and the other remains.
 * The identity is read AFTERWARDS and may be empty: `{token:true}` with no email is still "connected", the surface has
 * its own label for that case (*"connected · account unknown"*, gate `scope-loginonly-row` ①b).
 */
const M365COPILOT_AUTH = `(async()=>{try{
  if (new RegExp('login\\\\.microsoftonline\\\\.com|login\\\\.live\\\\.com', 'i').test(location.hostname)) return {token:false};
  if (/^\\/(login|signin|oauth2|common)/i.test(location.pathname)) return {token:false};
  var live = false;
  try{
    var r = await fetch('/chat', {method:'POST', headers:{'Content-Type':'application/json','Accept':'application/json'},
      body: JSON.stringify({action:'RefreshNavPane',conversationHistoryFilter:null,skipNotebooks:false,skipAgentListCache:true,enableLastMessage:false})});
    live = r.ok && /json/i.test(r.headers.get('content-type') || '');
  }catch(e){}
  if (!live) live = !!document.querySelector('[role="textbox"], [contenteditable="true"], textarea');
  if (!live) return {token:false};
  var who = null;
  var lab = [].slice.call(document.querySelectorAll('[aria-label]'))
    .map(function(x){ return x.getAttribute('aria-label') || ''; })
    .filter(function(s){ return /\\baccount\\b/i.test(s) && s.length < 120; })[0];
  if (lab) who = lab.replace(/,?\\s*(work|personal|school)\\s+account\\s*$/i, '').trim() || null;
  return who ? {token:true, email:who} : {token:true};
}catch(e){ return {token:false, err:String(e)}; }})()`;

/** CONNECT-ONLY tier platforms have no pull path yet: these two expressions are NEVER called (the `loginOnly` branch
 *  exits first). Set to harmless values + names that say so, so that if someday someone calls them they return empty
 *  rather than throw — and the `scanweb-loginonly.test` gate guards exactly that "never gets here". */
const LOGIN_ONLY_LIST = "(async()=>[])()";
const loginOnlyConv = (): string => "(async()=>null)()";

/**
 * The SHARED sign-in check for the new CONNECT-ONLY tier platforms (2026-09-12).
 *
 * The user's constraint when assigning the work: *"just create the connection, don't connect it in advance, because I don't have an account, just create it so
 * a user who has one can connect"*. So all six platforms below were built WITHOUT a single session to probe — and
 * that decides the shape of this function:
 *
 * · **Does NOT read the identity.** Returns a plain `{token:true}`. This is where we paid on 2026-09-10: Gemini's first
 *   version inferred the identity from *"found an email-shaped string"* and an internal Google URL became the
 *   identity stamped on the session. A shared expression running on six unknown pages and fishing for an account label would
 *   surely repeat it — `msAuth` taking an `aria-label` containing the word *account* is reasonable for Microsoft, but
 *   on another page it would pick exactly the string *"Your account settings"* as the person's name. The surface already has a label
 *   for this case (*"connected · account unknown"*), so staying silent about identity is the RIGHT answer, not
 *   an omission.
 * · **Session evidence = a compose box that can be built**, after ruling out the sign-in page. The only wrong direction
 *   that can happen is *"reports not signed in although signed in"* (SPA builds slowly — the M365 lesson
 *   2026-09-11). For the CONNECT-ONLY tier that cost IS VISIBLE AT ONCE and fixed by one probe on a real
 *   session; the opposite direction (reporting connected when not) is what writes junk into the ledger.
 *
 * 🔴 The regex is built INSIDE the page with `new RegExp` over a string, NOT by interpolating the bare `.source` — interpolation
 * spawns a silent syntax error that makes the expression always return "not signed in" (measured 2026-09-11 on M365).
 */
const loginOnlyAuth = (loginHostPattern?: string): string => `(async()=>{try{
  ${loginHostPattern ? `if (new RegExp(${JSON.stringify(loginHostPattern)}, 'i').test(location.hostname)) return {token:false};` : "/* the sign-in page stands on the SAME domain - no host of its own to rule out */"}
  if (/^\\/(login|signin|sign-in|signup|auth|oauth|account\\/login)/i.test(location.pathname)) return {token:false};
  if (!document.querySelector('[role="textbox"], [contenteditable="true"], textarea')) return {token:false};
  return {token:true};
}catch(e){ return {token:false, err:String(e)}; }})()`;

// ── Microsoft 365 Copilot (m365.cloud.microsoft) ─────────────────────────────
// MEASURED 2026-09-11 on a signed-in company session (`plan/07 §17.5` — probe FIRST, write AFTER).
// The result contradicts the pessimistic prediction of `plan/07 §17.3` ③ (*"the history is in Substrate, must go through Graph +
// admin consent"*): the web surface reads history with EXACTLY two SAME-ORIGIN calls, authenticated by the
// page's own COOKIE — no MSAL token needed, no admin rights needed.
//
//   list    POST /chat            body {action:"RefreshNavPane", …}  → store.conversationPageHistoryList.chats
//            GET  /chat/all        Accept: application/json          → store.chatLandingPageHistoryList.chats
//   detail  GET  /chat/conversation/<id>  Accept: application/json  → store.rawConversationResponse.messages[]
//
// 🔴 `Accept: application/json` is REQUIRED on the detail path: without it the same URL returns **549 KB** of HTML
// (measured: `json=false`), i.e. the parser would get a web page and conclude "no messages".
//
// Two parts measured and ABSENT, written down so the next session need not probe again: **no pagination** (tried
// `count=200` · `top=200` · `page=2` · `conversationHistoryFilter:'all'` — all four return the same 6 items)
// and `action:'GetChatHistory'` returns empty. So the list is the UNION of the two paths above, deduped by
// `conversationId`; take what the platform returns, do not invent a page loop.
const M365_LIST = `(async()=>{
  try{
    const seen={}, out=[];
    // A usable entry has an id AND the key 'chatName': that is what tells a CONVERSATION from the other objects
    // that also carry 'conversationId' across the payload (the state of a panel, for one).
    const add=function(c){ if(!c||!c.conversationId||seen[c.conversationId]) return; seen[c.conversationId]=1;
      var ms=Number(c.updateTimeUtc||c.createTimeUtc||0);
      // 🔴 THE TIME IS IN MILLISECONDS, and asItem multiplies every number by 1000 (the old contract follows ChatGPT,
      // which returns SECONDS). The raw number here would push the time about 56,000 years ahead: every conversation always
      // "newer than the copy we hold" ⇒ all of it pulled again at every scan. So an ISO STRING goes back: asItem reads a
      // string by Date.parse.
      out.push({id:c.conversationId, updated:(ms>0?new Date(ms).toISOString():null), title:(c.chatName||null)}); };
    const dig=function(j){ (function walk(x,d){ if(!x||d>8) return;
      if(Array.isArray(x)){ for(var i=0;i<x.length;i++) walk(x[i],d+1); return; }
      if(typeof x==='object'){ if(x.conversationId && x.chatName!==undefined) add(x);
        for(var k in x){ if(Object.prototype.hasOwnProperty.call(x,k)) walk(x[k],d+1); } } })(j,0); };
    try{
      const r=await fetch('/chat',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},
        body:JSON.stringify({action:'RefreshNavPane',conversationHistoryFilter:null,skipNotebooks:false,skipAgentListCache:true,enableLastMessage:false})});
      if(r.ok) dig(await r.json());
    }catch(e){}
    try{ const r2=await fetch('/chat/all',{headers:{'Accept':'application/json'}}); if(r2.ok) dig(await r2.json()); }catch(e){}
    return out;
  }catch(e){ return []; }
})()`;

// ONE LINE like \`claudeConv\` (the lesson in this same file: claude's multi-line version failed 2/2 while the same
// URL probed by hand gave 200). Throws on non-2xx — \`fetchConv\` relies on the exception to retry/back off.
const m365Conv = (id: string): string =>
  `(async()=>{const r=await fetch('/chat/conversation/${id}',{headers:{'Accept':'application/json'}});` +
  `if(!r.ok) throw new Error('HTTP '+r.status);` +
  `const j=await r.json(); const rc=j&&j.store&&j.store.rawConversationResponse;` +
  `if(!rc) throw new Error('no rawConversationResponse');` +
  `return {conversationId:(rc.conversationId||'${id}'), chatName:(rc.chatName||null), createTimeUtc:(rc.createTimeUtc||null), updateTimeUtc:(rc.updateTimeUtc||null), messages:(rc.messages||[])};})()`;

export const PLATFORMS: Record<string, Platform> = {
  chatgpt: {
    key: "chatgpt",
    url: "https://chatgpt.com",
    source: "chatgpt-web",
    authExpr: `fetch('/api/auth/session').then(r=>r.json()).then(j=>({token:!!j.accessToken,email:j.user?.email||null})).catch(e=>({token:false,err:String(e)}))`,
    listExpr: CHATGPT_LIST,
    projectsExpr: CHATGPT_PROJECTS,
    projectConvsExpr: chatgptProjectConvs,
    convExpr: (id: string) =>
      `(async()=>{const t=(await (await fetch('/api/auth/session')).json()).accessToken;` +
      `const r=await fetch('/backend-api/conversation/${id}',{headers:{Authorization:'Bearer '+t}});` +
      `if(!r.ok) throw new Error('HTTP '+r.status); return r.json();})()`,
    sessionPrefix: "chatgpt-",
    tabRe: /chatgpt.com|openai.com/,
    port: 9222,
    projectKeyOf: (c) =>
      str((c as { gizmo_id?: unknown }).gizmo_id) ?? str((c as { conversation_template_id?: unknown }).conversation_template_id),
  },
  claude: {
    key: "claude",
    url: "https://claude.ai",
    source: "claude-web",
    authExpr: CLAUDE_AUTH,
    listExpr: CLAUDE_LIST,
    // Only projectsExpr (name map) — DELIBERATELY NO projectConvsExpr: measured that
    // claude.ai's flat list already contains the chats in Projects (see CLAUDE_LIST).
    projectsExpr: CLAUDE_PROJECTS,
    convExpr: claudeConv,
    sessionPrefix: "claudeweb-",
    tabRe: /claude.ai/,
    port: 9223,
    projectKeyOf: (c) => str((c as { project_uuid?: unknown }).project_uuid),
    // Cowork goes through the SAME claude.ai window (same sign-in session), only a different collection.
    sub: {
      key: "cowork",
      source: "claude-cowork",
      sessionPrefix: "coworkweb-",
      importKey: "cowork",
      listExpr: COWORK_LIST,
      convExpr: coworkConv,
    },
  },
  // ── Two CONNECT-ONLY tier platforms (assigned by the user 2026-09-10) ──────────────────────────────
  // Own ports: 9224 · 9225 — one port per platform, never shared (see the `port` note).
  // PULL PATH OPENED 2026-09-11 (measured on a real session — see the `GEMINI_CALL` block): this platform is NO longer
  // `loginOnly`, it has measured `listExpr`/`convExpr` like chatgpt/claude.
  gemini: {
    key: "gemini",
    url: "https://gemini.google.com/app",
    source: "gemini-web",
    authExpr: GEMINI_AUTH,
    listExpr: GEMINI_LIST,
    convExpr: geminiConv,
    sessionPrefix: "geminiweb-",
    tabRe: /gemini\.google\.com/,
    port: 9224,
  },
  // PULL PATH OPENED 2026-09-12 (user: *"every connection must pull real data, no signing in and then leaving it at 0"*).
  // This account has **0 conversations** (measured twice), so the lane will report `done · 0` — that is the truth of the
  // PLATFORM, entirely different from `login-only` (the truth of zemory). See the `COPILOT_TOKEN` block for the part not measured yet.
  copilot: {
    key: "copilot",
    url: "https://github.com/copilot",
    source: "copilot-web",
    authExpr: COPILOT_AUTH,
    listExpr: COPILOT_LIST,
    convExpr: copilotConv,
    sessionPrefix: "copilotweb-",
    // ONLY github.com's copilot page — a loose `tabRe` (all of github.com) would catch any GitHub tab
    // that is open and run eval there, exactly the bug the `tabRe` note warns about.
    tabRe: /github\.com\/copilot/,
    port: 9225,
  },
  // ── THREE platforms named Copilot, THREE different systems (user settled 2026-09-11: *"must split them into 3 separate ones"*) ──
  // The `copilot` key KEEPS its meaning of GitHub Copilot — renaming the key would lose the existing sign-in session
  // (`webAuth.copilot` + `data/browser/copilot`). The two Microsoft platforms carry their OWN keys, own ports.
  mscopilot: {
    key: "mscopilot",
    url: "https://copilot.microsoft.com",
    source: "mscopilot-web",
    authExpr: MSCOPILOT_AUTH,
    listExpr: LOGIN_ONLY_LIST,
    convExpr: loginOnlyConv,
    sessionPrefix: "mscopilotweb-",
    tabRe: /copilot\.microsoft\.com/,
    port: 9226,
    loginOnly: true,
  },
  // PULL PATH ALREADY OPENED 2026-09-11 (measured on a real session — see the `M365_LIST` block). This platform is NO longer
  // `loginOnly`: it has measured `listExpr`/`convExpr`, so it enters the pull loop like chatgpt/claude.
  m365copilot: {
    key: "m365copilot",
    // M365 Copilot's entry gate; it redirects itself to the organization's sign-in page when there is no session.
    url: "https://m365.cloud.microsoft/chat",
    source: "m365copilot-web",
    authExpr: M365COPILOT_AUTH,
    listExpr: M365_LIST,
    convExpr: m365Conv,
    sessionPrefix: "m365copilotweb-",
    // Two domains serve this surface; `tabRe` must accept both, but must NOT widen to
    // `*.microsoft.com` — loose means running eval by mistake on any open Microsoft tab.
    tabRe: /m365\.cloud\.microsoft|copilot\.cloud\.microsoft/,
    port: 9227,
  },

  // ── CONNECT-ONLY tier platforms added 2026-09-12 ──────────────────────────────────────────────────────
  // The user assigned: *"add the full set of sources of the AIs people commonly use, both web and local"*, and
  // settled the scope right away: *"just create the connection, don't connect it in advance, because I don't have an account, just create it so a user who has one
  // can connect"*. So the six platforms below stop at exactly the CONNECT part: a URL, a window, a session check.
  // The PULL path is not measured yet (no account to probe `listExpr`/`convExpr`) ⇒ `loginOnly: true`,
  // and that tier takes care of two things: the scan returns `login-only`, NOT `done · 0` (two statements that mean
  // entirely different things), and the platform LEAVES the auto-pull loop so no window pops up by itself.
  // ⚠ Every platform only enters a scan when CALLED BY NAME (`only`) — rule 2026-09-10h, exactly what
  // guarantees "don't connect in advance": the general Scan button and the background beat skip them all.
  grok: {
    key: "grok",
    url: "https://grok.com",
    source: "grok-web",
    authExpr: loginOnlyAuth("accounts\\.x\\.com|x\\.com/i/flow"),
    listExpr: LOGIN_ONLY_LIST,
    convExpr: loginOnlyConv,
    sessionPrefix: "grokweb-",
    tabRe: /grok\.com/,
    port: 9228,
    loginOnly: true,
  },
  deepseek: {
    key: "deepseek",
    url: "https://chat.deepseek.com",
    source: "deepseek-web",
    authExpr: loginOnlyAuth(),
    listExpr: LOGIN_ONLY_LIST,
    convExpr: loginOnlyConv,
    sessionPrefix: "deepseekweb-",
    tabRe: /chat\.deepseek\.com/,
    port: 9229,
    loginOnly: true,
  },
  perplexity: {
    key: "perplexity",
    url: "https://www.perplexity.ai",
    source: "perplexity-web",
    authExpr: loginOnlyAuth(),
    listExpr: LOGIN_ONLY_LIST,
    convExpr: loginOnlyConv,
    sessionPrefix: "perplexityweb-",
    tabRe: /perplexity\.ai/,
    port: 9230,
    loginOnly: true,
  },
  mistral: {
    key: "mistral",
    url: "https://chat.mistral.ai",
    source: "mistral-web",
    authExpr: loginOnlyAuth("auth\\.mistral\\.ai"),
    listExpr: LOGIN_ONLY_LIST,
    convExpr: loginOnlyConv,
    sessionPrefix: "mistralweb-",
    tabRe: /chat\.mistral\.ai/,
    port: 9231,
    loginOnly: true,
  },
  qwen: {
    key: "qwen",
    url: "https://chat.qwen.ai",
    source: "qwen-web",
    authExpr: loginOnlyAuth(),
    listExpr: LOGIN_ONLY_LIST,
    convExpr: loginOnlyConv,
    sessionPrefix: "qwenweb-",
    tabRe: /chat\.qwen\.ai/,
    port: 9232,
    loginOnly: true,
  },
  kimi: {
    key: "kimi",
    url: "https://www.kimi.com",
    source: "kimi-web",
    authExpr: loginOnlyAuth(),
    listExpr: LOGIN_ONLY_LIST,
    convExpr: loginOnlyConv,
    sessionPrefix: "kimiweb-",
    tabRe: /kimi\.com/,
    port: 9233,
    loginOnly: true,
  },
};

const EDGE_PATHS = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
const CHROME_PATHS = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
];

/**
 * Order the candidate browsers by the machine's DEFAULT browser.
 *
 * The list used to be Edge-first, hardcoded. On a machine whose default is Chrome that
 * pops an Edge window the user does not recognise — reported 2026-07-30: *"it keeps opening the edge app to ask,
 * while the cookies are saved in google chrome"*. It never affected which
 * cookies are available (scanWeb always uses its OWN profile under data/browser/), but
 * opening a browser the user does not use is its own kind of wrong.
 *
 * Firefox is deliberately NOT a candidate: this drives the window over CDP, which
 * Firefox does not speak the same way. A Firefox default falls back to the normal order.
 */
// Brave — Chromium, speaks CDP just like Chrome/Edge. Added 2026-08-28: the user's machine defaults to Brave
// (`BraveHTML`) while the detector only knew the other two ⇒ fell back to Edge, and Edge with a brand-new profile
// at once popped the Microsoft account "syncing your browsing data" box — exactly what the user had just screenshotted.
// Verbatim: *"you have to open the one people set as default… going and opening edge by default is really dumb"*.
const BRAVE_PATHS = [
  "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
  "C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
  join(process.env.LOCALAPPDATA ?? "", "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
];

export function orderByProgId(progId: string | null | undefined): string[] {
  const id = (progId ?? "").toLowerCase();
  if (id.includes("brave")) return [...BRAVE_PATHS, ...CHROME_PATHS, ...EDGE_PATHS];
  if (id.includes("chrome")) return [...CHROME_PATHS, ...EDGE_PATHS, ...BRAVE_PATHS];
  if (id.includes("edge") || id.includes("msedge")) return [...EDGE_PATHS, ...CHROME_PATHS, ...BRAVE_PATHS];
  return [...EDGE_PATHS, ...CHROME_PATHS, ...BRAVE_PATHS];
}

/** The default-browser ProgId from the user's URL association, or null off-Windows. */
function defaultBrowserProgId(): string | null {
  if (process.platform !== "win32") return null;
  try {
    const out = execFileSync(
      "reg",
      ["query", "HKCU\\SOFTWARE\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice", "/v", "ProgId"],
      { encoding: "utf8", timeout: 3000, windowsHide: true },
    );
    return /ProgId\s+REG_SZ\s+(\S+)/.exec(out)?.[1] ?? null;
  } catch {
    return null; // no registry / denied → fall back to the static order
  }
}

export function findBrowser(override?: string): string | null {
  if (override && existsSync(override)) return override;
  const env = process.env.ZEMORY_BROWSER?.trim();
  if (env && existsSync(env)) return env;
  return orderByProgId(defaultBrowserProgId()).find((p) => existsSync(p)) ?? null;
}

/** Marker recording which browser BUILT a profile (see profileBrowser). */
const BRAND_FILE = ".zemory-browser";

/** Account slot → profile folder name. `main` keeps EXACTLY the old name so the signed-in profile
 *  is not treated as a new slot (renaming = losing the session, exactly what this feature avoids). */
export function accountSlot(platformKey: string, account?: string): string {
  const a = (account ?? "main").trim();
  return !a || a === "main" ? platformKey : `${platformKey}-${a.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/** Own port per slot: two accounts open two windows, a shared port loses CDP for one of them. */
export function accountPort(base: number, account?: string): number {
  const a = (account ?? "main").trim();
  if (!a || a === "main") return base;
  const n = Number(a);
  return base + (Number.isFinite(n) && n > 0 ? n * 10 : 10);
}

/**
 * Which browser to open THIS profile with.
 *
 * A profile belongs to the browser that created it. Chrome and Edge are both Chromium
 * but their profile stores are not interchangeable, so pointing the other one at an
 * existing profile risks resetting it — and a reset profile means the signed-in session
 * is gone, i.e. exactly the "log in again" the default-browser fix was meant to avoid.
 *
 * So: an EXISTING profile keeps its browser (marker file), and only a NEW profile picks
 * the machine's default. Switching on purpose = delete the profile dir (and log in once).
 */
/**
 * RESTORES THE SESSION FROM A SET-ASIDE COPY — the missing counterpart of the `renameSync … -bak-` move below.
 *
 * Why (user settled 2026-09-02, *"it must open and take it even if brave is open"*): the rule "the machine default
 * WINS" sets the profile aside whenever Windows changes the default browser — but there was no
 * REVERSE path, so a round-trip switch (measured 01–02/09: Brave → Edge → Brave in ONE day)
 * killed every slot's session twice even though every set-aside copy was still intact on disk. Apps that keep sessions properly
 * (Electron/Playwright) never throw away their own profile; this brings zemory up to that standard.
 *
 * Three conditions, each with a reason:
 *  · only a bak copy of the SAME BRAND as the exe about to open — another brand's cookies cannot be decrypted (App-Bound
 *    Encryption), restoring would just swap one empty shell for another;
 *  · only when the live profile has NO session (`jarHasSession === false`) — with a session, or UNREADABLE
 *    (an open window holds the lock ⇒ `null`), it is not touched;
 *  · only a bak copy WITH a session — newest first, empty shells skipped.
 * Fully fail-open: restoring is an optimization, it must never block opening the window.
 */
export function restoreShelvedSession(profileDir: string, exe: string, platformKey: string, log: (m: string) => void = () => {}): boolean {
  try {
    if (jarHasSession(join(profileDir, "Default", "Network", "Cookies"), platformKey) !== false) return false;
    const brand = basename(exe).replace(/\.exe$/i, "").toLowerCase();
    const base = basename(profileDir);
    const pref = `${base}.${brand}-bak-`.toLowerCase();
    const stamp = (n: string) => Number(/-bak-(\d+)$/.exec(n)?.[1] ?? 0);
    const cands = readdirSync(dirname(profileDir))
      .filter((n) => n.toLowerCase().startsWith(pref))
      .sort((a, b) => stamp(b) - stamp(a));
    for (const name of cands) {
      const bak = join(dirname(profileDir), name);
      if (jarHasSession(join(bak, "Default", "Network", "Cookies"), platformKey) !== true) continue;
      try {
        if (existsSync(profileDir)) renameSync(profileDir, `${profileDir}.${brand}-bak-${Date.now()}`);
        renameSync(bak, profileDir);
      } catch {
        return false; // one of the two dirs is held — leave it, try again next round
      }
      log(`  restored ${platformKey} session from set-aside profile ${name} — no re-login needed`);
      return true;
    }
  } catch {
    /* fail-open — see the doc block */
  }
  return false;
}

/** Any platform's session cookie in a slot profile's jar - or a jar that cannot be read (a window holds it): both mean keep. */
function hasLiveJar(profileDir: string): boolean {
  const jar = join(profileDir, "Default", "Network", "Cookies");
  if (!existsSync(jar)) return false;
  const platformKey = basename(profileDir).replace(/-\d+$/u, "");
  return jarHasSession(jar, platformKey) !== false;
}

/** @param keepSession whether this profile has a sign-in session worth keeping (see the note in the body). */
function profileBrowser(profileDir: string, override?: string, keepSession = false, log: (m: string) => void = () => {}): string | null {
  const exe = override && existsSync(override) ? override : findBrowser(override);
  if (!exe) return null;
  const marker = join(profileDir, BRAND_FILE);
  let built: string | null = null;
  try {
    built = readFileSync(marker, "utf8").trim() || null;
  } catch {
    // No stamp but the folder already has content ⇒ a profile built before this mechanism existed,
    // and back then the order was Edge-first ⇒ treat it as Edge.
    //
    // 🔴 UNLESS THE SLOT HAS A SESSION (patched 2026-09-11, after this bug bit TWICE in one sitting —
    // M365 then Gemini, each time moving a whole live session to `…-bak-` and then reporting "not signed in").
    //
    // **A missing stamp is missing EVIDENCE, not evidence of a brand change.** The guess "probably Edge"
    // was only meant to guess right for old-era profiles; but when it guesses WRONG the cost falls exactly on what
    // the user values most here — the sign-in session (measured on this machine: a profile built by Brave, with no
    // stamp, treated as an Edge profile). A brand change is something REAL and still allowed; it just needs
    // real evidence: the stamp zemory itself wrote.
    //
    // Wrong in either direction only costs one round: if the profile really belongs to another brand, the default browser
    // opens it and cannot decrypt the cookies ⇒ the page reports not signed in ⇒ the user signs in
    // once — EXACTLY the cost of the old branch, but without breaking a working profile.
    try {
      const hasContent = readdirSync(profileDir).some((f) => f !== BRAND_FILE);
      // 13/12, the third bite: a profile Borrow builds carries no marker either; the person signed in there at 00:21 and the
      // background pull at 00:22 (keepSession false) took it for Edge and shelved the live session (`chatgpt.msedge-bak-…`).
      // The caller's flag is not a measure: the jar is. A session in it, or a jar that cannot be read, keeps the profile.
      const live = keepSession || hasLiveJar(profileDir);
      if (hasContent && !keepSession && !live) built = EDGE_PATHS.find((x) => existsSync(x)) ?? null;
    } catch {
      /* folder does not exist yet — a brand-new profile */
    }
  }
  // 🔴 THE MACHINE DEFAULT WINS — even when the old profile has a session (settled again 2026-08-28 after
  // trying both directions in one sitting).
  //
  // Last round I flipped it to "the profile with a session wins" to save the cookies. It was wrong because it **locks
  // the user into the old brand forever**: the `claude` main slot has a session ⇒ Edge opens forever, even though the machine
  // defaults to Brave — user: *"it still opens edge, not chrome at all"*. Changing brand is a ONE-TIME thing,
  // costing one more sign-in; locking forever has no way out.
  //
  // The REAL mistake of the first time was not this rule, but doing it **silently in the middle of another job**
  // (adding Brave to the detector ⇒ the Claude session was lost, nobody was told). So two constraints here:
  //  · the old profile is **set aside, NOT deleted** — always possible to go back;
  //  · **SAY** that this slot must sign in again once, do not leave the user guessing.
  if (built && basename(built).toLowerCase() !== basename(exe).toLowerCase()) {
    if (keepSession) {
      log(
        `  this profile changes browser: ${basename(built)} → ${basename(exe)} (the default of the machine). ` +
          `The old sign-in is KEPT in the copy set aside, but this slot needs SIGNING IN AGAIN once.`,
      );
    }
    try {
      renameSync(profileDir, `${profileDir}.${basename(built).replace(/\.exe$/i, "")}-bak-${Date.now()}`);
    } catch {
      /* locked — better to keep using the old profile with the old browser than to break it */
      return built;
    }
  }
  try {
    mkdirSync(profileDir, { recursive: true });
    writeFileSync(marker, exe, "utf8");
  } catch {
    /* non-fatal: without the marker we just re-resolve next time */
  }
  return exe;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function portUp(port: number): Promise<boolean> {
  try {
    const r = await g.fetch(`http://127.0.0.1:${port}/json/version`);
    return r.ok;
  } catch {
    return false;
  }
}

/** Is the TCP port taken (by anything, CDP or not)? */
function tcpBusy(port: number): Promise<boolean> {
  return new Promise((res) => {
    const srv = createNetServer();
    srv.once("error", () => res(true));
    srv.listen(port, "127.0.0.1", () => srv.close(() => res(false)));
  });
}

/** Ask the OS for a free ephemeral port. */
export function freePort(): Promise<number> {
  return new Promise((res, rej) => {
    const srv = createNetServer();
    srv.once("error", rej);
    srv.listen(0, "127.0.0.1", () => {
      const a = srv.address();
      const p = typeof a === "object" && a ? a.port : 0;
      srv.close(() => res(p));
    });
  });
}

/**
 * Command-line arguments for opening the browser. Split out as a PURE function so the gate can measure the BEHAVIOR
 * (the real argument array) rather than inspecting TEXT in the file — the gate's first version grepped `--headless` over
 * the whole source and falsely flagged the very comment explaining *why headless is not used*.
 *
 * **BACKGROUND PULLS push the window off screen, they do NOT run headless mode.** This whole capability
 * survives only because it runs in a REAL browser — `plan/07 §5` measured plainly *"fetching backend-api
 * from plain Node: Cloudflare blocks with 403"*. Headless mode is exactly what the
 * anti-automation layers look at first, so trading for it would gamble the very thing that works.
 * Negative coordinates keep an ordinary Chrome, you just don't see it.
 */
/** Stamps the account slot on the sessions just loaded — see `ingest.stampAccount`. Silently skips
 *  when the load produced no sessions (fail-open: a missing stamp must not break the pull). */
function stampWebAccount(dbPath: string, report: ScanReport | undefined, account: string, sources: (string | undefined)[]): void {
  const ids = webSessionIds(report, sources);
  if (ids.length) stampAccount(dbPath, ids, account);
}

/**
 * ONLY the sessions of the web source just pulled. `scan()` is a WHOLE-store load: new Claude Code transcripts
 * on disk load in the same run and are also in `report.sessions`. The old version stamped
 * them all ⇒ 9 LOCAL sessions on this machine carried `main`/email ⇒ the Local tree split `claude-code` into
 * THREE rows (user 2026-08-28: *"what the hell, why 3 different claude codes"*). Local sessions have no
 * web account — that stamp is wrong data, not just extra.
 */
export function webSessionIds(report: ScanReport | undefined, sources: (string | undefined)[]): string[] {
  const ok = new Set(sources.filter((s): s is string => !!s));
  return (report?.sessions ?? []).filter((s) => ok.has(s.source)).map((s) => s.id);
}

/**
 * Waits for the tab to reach the platform's RIGHT origin before running calls that use relative URLs.
 *
 * `false` = timed out (the tab still cannot reach the site) — the caller treats it as "could not verify",
 * it must NOT be read as "not signed in": those two statements lead to two different actions, and mixing
 * them up is exactly the bug just patched (opening a sign-in window for an account that is signed in).
 */
/**
 * Connects CDP once the platform's tab is READY — asks again every second, at most `secs`.
 *
 * Replaces the "sleep N seconds then try once" mold: a cold browser brings up the CDP port slower than any
 * fixed number we dare set, and the cost of guessing wrong is **opening yet another window**.
 * Waiting on state, slow is just slow, it does not spawn extra windows.
 */
async function connectWhenReady(port: number, tabRe: RegExp, secs: number): Promise<Cdp | null> {
  for (let i = 0; i < secs; i++) {
    const c = await Cdp.connect(port, tabRe);
    if (c) return c;
    await sleep(1000);
  }
  return null;
}

/** Last hidden sign-in check per profile (a probe whose window has closed, `scanWebInner`). */
const hiddenProbeAt = new Map<string, number>();

async function awaitOrigin(cdp: Cdp, siteUrl: string, log: (m: string) => void, tries = 20, also?: RegExp): Promise<boolean> {
  const want = new URL(siteUrl).origin;
  for (let i = 0; i < tries; i++) {
    let here: string | null = null;
    try {
      here = await cdp.evaluate<string>("location.origin");
    } catch {
      /* context is changing — try again next beat */
    }
    // 13/12: Microsoft now sends m365.cloud.microsoft/chat on to copilot.cloud.microsoft/home (redirfrom=mcmToCcm); a
    // signed-in M365 never reached the old origin and every look said "not signed in". The platform's own tab pattern counts.
    if (here === want || (here && also?.test(here))) return true;
    await sleep(1000);
  }
  log(`  the page did not reach ${want} in ${tries}s - this does NOT prove it is signed out`);
  return false;
}

export function browserArgs(profileDir: string, port: number, url: string, hidden = false, runtime: Runtime = RUNTIME): string[] {
  return [
    `--remote-debugging-port=${port}`,
    // In the container (plan/30 §3h) the browser runs as the image's user with no user namespaces, so Chromium's sandbox
    // cannot start, and /dev/shm is Docker's 64 MB: without these two flags it dies at launch.
    ...(runtime === "docker" ? ["--no-sandbox", "--disable-dev-shm-usage"] : []),
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    // Blocks the "…closed unexpectedly / Restore" box. It pops up whenever the previous run did NOT exit cleanly —
    // and zemory closes the background window with `taskkill /T /F`, i.e. every time is a "crash" in
    // Chromium's eyes. That box COVERS the sign-in page, so it is not a minor nuisance: it blocks the only thing
    // the user needs to do in this window (measured 2026-08-28, the user took a screenshot).
    "--hide-crash-restore-bubble",
    "--disable-session-crashed-bubble",
    // Window SIZE. A VISIBLE run (a person signing in) must be WIDE enough to see the whole form — the user screenshotted
    // 2026-09-02: the window came out tiny because a brand-new profile has no remembered size, Chromium opens
    // narrow by default. Force 1200×900 + place it near the top-left with a margin, enough for Google's account chooser.
    // A BACKGROUND run is pushed out of sight + shrunk (nobody looks, the smaller the less painting).
    ...(hidden ? ["--window-position=-32000,-32000", "--window-size=1,1"] : ["--window-size=1200,900", "--window-position=120,80"]),
    "--new-window",
    url,
  ];
}


function launchBrowser(exe: string, profileDir: string, port: number, url: string, hidden = false): number | undefined {
  // windowsHide only for a hidden run: Chromium takes the SW_HIDE Node passes for its FIRST window, so a sign-in window
  // launched with it never showed and the browser lived on in the background holding the slot profile (13/12, measured:
  // spawned with windowsHide true -> no window, false -> a window). A browser opens no console, so nothing black shows.
  const child = spawn(exe, browserArgs(profileDir, port, url, hidden), { detached: true, stdio: "ignore", windowsHide: hidden });
  child.unref();
  return child.pid;
}

// ── ONE SLOT = ONE WINDOW ──────────────────────────────────────────────────────────────────
//
// Measured 2026-08-28 (the user screenshotted two "Sign in - Claude" windows, CDP listed **3** `/login` tabs in
// the SAME Brave process): Chromium is single-instance per profile — a second `spawn` into a
// running profile does NOT start a new process, it **hands the URL to the old process and opens
// one more window**. So every "reopen" branch (no tab seen · sign-in needed · CDP dropped) that calls
// spawn while the browser is still alive spawns an extra window, however careful that branch is.
//
// The rule drawn from it, made into CODE rather than a comment at each branch:
//   ① browser still alive ⇒ do NOT spawn. Missing a tab ⇒ open a TAB (`/json/new`), not a window.
//   ② after CDP connects ⇒ if there is >1 tab of the same platform, CLOSE the extra tabs (`/json/close`). This net
//      also catches cases that cannot be controlled from inside the process: CLI + daemon spawning together, two HTTP
//      requests arriving at once, the user clicking twice.
//   ③ two non-probe runs for the SAME slot running at once ⇒ share one run (`coalesceByKey`).

/** A tab open on the CDP port, keeping only the two fields the decision needs. */
export interface CdpPage {
  id: string;
  url: string;
  type?: string;
}

async function listPages(port: number): Promise<CdpPage[]> {
  try {
    const t = (await (await g.fetch(`http://127.0.0.1:${port}/json`)).json()) as CdpPage[];
    return Array.isArray(t) ? t : [];
  } catch {
    return [];
  }
}

/** A platform's EXTRA tabs: every tab matching `tabRe` except the first in the list (DevTools puts the active
 *  tab first). Tabs of other platforms / non-page tabs are not touched — a PURE function so the gate can measure it. */
export function extraPageIds(pages: CdpPage[], tabRe: RegExp): string[] {
  const mine = pages.filter((t) => (t.type ?? "page") === "page" && tabRe.test(t.url || ""));
  return mine.slice(1).map((t) => t.id);
}

/**
 * Decides on opening a window — a PURE function.
 *   `spawn` : browser not running ⇒ open a new process (the first window, legitimate);
 *   `tab`   : running but no tab of the platform ⇒ open a TAB in the existing window;
 *   `none`  : running and a tab already exists ⇒ do nothing (spawning here = a duplicate window).
 */
export function launchPlan(alive: boolean, hasTab: boolean): "spawn" | "tab" | "none" {
  if (!alive) return "spawn";
  return hasTab ? "none" : "tab";
}

async function openTab(port: number, url: string): Promise<boolean> {
  try {
    const r = await g.fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: "PUT" });
    return r.ok;
  } catch {
    return false;
  }
}

/** Closes this platform's duplicate tabs; returns the number of tabs closed. Fail-open: if it cannot close, so be it. */
async function closeExtraPages(port: number, tabRe: RegExp, log: (m: string) => void): Promise<number> {
  const ids = extraPageIds(await listPages(port), tabRe);
  let closed = 0;
  for (const id of ids) {
    try {
      const r = await g.fetch(`http://127.0.0.1:${port}/json/close/${id}`);
      if (r.ok) closed++;
    } catch {
      /* the tab closed itself — fine */
    }
  }
  if (closed) log(`  closed ${closed} duplicate tabs (one slot keeps ONE sign-in window)`);
  return closed;
}

/**
 * Coalesces runs by key: a second call arriving before the first run finishes SHARES the first run's
 * promise, no parallel run. Clears the key on settle so the next run really runs. A PURE function in terms of
 * I/O so the gate can measure it (runs exactly once for N concurrent calls).
 */
export function coalesceByKey<T>(bag: Map<string, Promise<T>>, key: string, run: () => Promise<T>): { p: Promise<T>; shared: boolean } {
  const have = bag.get(key);
  if (have) return { p: have, shared: true };
  const p = run().finally(() => {
    if (bag.get(key) === p) bag.delete(key);
  });
  bag.set(key, p);
  return { p, shared: false };
}

const inflight = new Map<string, Promise<ScanWebResult>>();

// There is no shared TAB_RE anymore: each platform declares its own `tabRe` (see the Platform interface).
// The shared version matched EVERY web-chat page, so one platform latched onto another platform's window — measured
// 2026-07-30: the claude scan latched onto a chatgpt.com tab and fired `/api/organizations` into it,
// got 404 and reported "not signed in" on an account that was signed in normally.

/**
 * Minimal CDP client over the DevTools WebSocket (Runtime.evaluate only).
 *
 * EXPORTED on purpose (2026-09-15): downloading attachment bytes (`plan/23 §2`) has to run
 * inside the SAME logged-in window this module drives — a second CDP client written elsewhere
 * would miss the two properties that took measurements to get right: `awaitPromise` (the page's
 * fetch must settle before the value comes back) and the hard timeout (a long-poll endpoint
 * hangs the whole run forever without it — measured 2026-07-31). Callers get the client, not a
 * copy of it; the window/auth flow stays private to `scanWeb`.
 */
export class Cdp {
  private id = 0;
  private pending = new Map<number, { resolve: (m: any) => void; reject: (e: Error) => void }>();
  private _dead = false;
  private constructor(private ws: any) {
    ws.addEventListener("message", (ev: any) => {
      let m: any;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      const cb = m.id ? this.pending.get(m.id) : undefined;
      if (cb) {
        this.pending.delete(m.id);
        cb.resolve(m);
      }
    });
    // If the socket drops mid-run, every in-flight evaluate() would otherwise
    // await forever → Node exits 13 on the unsettled top-level await (B1).
    // Reject all pending on close/error and mark the client dead so the caller
    // can reconnect instead of hanging.
    const die = (why: string) => {
      if (this._dead) return;
      this._dead = true;
      const err = new Error(`CDP socket ${why}`);
      for (const cb of this.pending.values()) cb.reject(err);
      this.pending.clear();
    };
    ws.addEventListener("close", () => die("closed"));
    ws.addEventListener("error", () => die("error"));
  }

  get dead(): boolean {
    return this._dead;
  }

  /**
   * PULLS THE WINDOW TO THE FRONT — for a run a PERSON clicked.
   *
   * 🔴 The user caught it 2026-09-02: *"I click the link and it opens the web, but if it doesn't pop up in front of me by itself how am I
   * supposed to see it"*. Right: a window opening behind the app means "opening a window for you to sign in" effectively did not
   * happen.
   *
   * My first version tried `WScript.Shell.AppActivate(pid)` — **measured NOT TO WORK**: Chromium spawns its own process
   * tree, so **the pid we `spawn` is usually NOT the pid that owns the window**; the 6-second wait loop never
   * saw a `MainWindowHandle`. The right path is to tell THE BROWSER ITSELF to raise itself:
   * CDP's `Page.bringToFront` raises both the tab and its window, independent of pid, without touching
   * Windows's foreground lock. And we HAVE already connected CDP here — no extra infrastructure.
   *
   * Fail-open (constitution article 9): if it cannot raise, the window is still open and the user can still click the taskbar.
   */
  async bringToFront(): Promise<boolean> {
    try {
      await this.send("Page.bringToFront");
      return true;
    } catch {
      return false;
    }
  }

  /** Navigates the tab to another URL (the "✓ Linked" page after sign-in). Fail-open: on error, so be it. */
  async navigate(url: string): Promise<boolean> {
    try {
      await this.send("Page.navigate", { url });
      return true;
    } catch {
      return false;
    }
  }

  static async connect(port: number, urlRe: RegExp): Promise<Cdp | null> {
    let targets: any[];
    try {
      targets = await (await g.fetch(`http://127.0.0.1:${port}/json`)).json();
    } catch {
      return null;
    }
    const page = targets.find((t) => t.type === "page" && urlRe.test(t.url || ""));
    if (!page?.webSocketDebuggerUrl) return null;
    let ws: any;
    try {
      ws = new g.WebSocket(page.webSocketDebuggerUrl);
      await new Promise<void>((res, rej) => {
        ws.addEventListener("open", () => res());
        ws.addEventListener("error", () => rej(new Error("CDP socket error")));
      });
    } catch {
      return null;
    }
    const cdp = new Cdp(ws);
    try {
      await cdp.send("Runtime.enable");
    } catch {
      cdp.close();
      return null;
    }
    return cdp;
  }

  private send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    if (this._dead) return Promise.reject(new Error("CDP socket dead"));
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (e) {
        this.pending.delete(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  /**
   * Runs an expr in the page.
   *
   * WITH A TIMEOUT, and that is the main point: `awaitPromise` waits for the page's promise to settle, so a
   * long-poll style endpoint (measured 2026-07-31: `/v1/code/sessions` with a `resume_token`)
   * makes this call hang FOREVER — the whole run stands still, CPU 0, no error, no log.
   * On timeout it THROWS, so the upper layers handle it as an ordinary failure (retry/skip)
   * instead of the whole process freezing solid.
   */
  async evaluate<T = unknown>(expression: string, timeoutMs = 90_000): Promise<T> {
    const r = (await Promise.race([
      this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }),
      new Promise((_, rej) => setTimeout(() => rej(new Error(`CDP evaluate timed out after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs).unref?.()),
    ])) as any;
    const d = r.result;
    if (d?.exceptionDetails) throw new Error(String(d.exceptionDetails.exception?.description ?? "eval error").slice(0, 200));
    return d?.result?.value as T;
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }
}

export interface ScanWebOptions {
  platform?: string;
  port?: number;
  browser?: string;
  /** Asked when the site needs a (re-)login. The login window has ALREADY been
   *  opened/focused when this runs; return true once the user says they are signed
   *  in (auth is then re-checked), false to stop. Omit it for a non-interactive run
   *  (daemon child, piped CLI) — scanWeb then returns status 'need-login' instead of
   *  blocking on a prompt nobody can answer. */
  onNeedLogin?: (ctx: { platform: string; url: string; expired: boolean }) => Promise<boolean>;
  /**
   * MULTIPLE ACCOUNTS for the same platform. Default `"main"`.
   *
   * Why it is needed: conversations belong to an ACCOUNT, not a platform. Measured 2026-07-31 — the account
   * `tai.khoan@congty.example` has only 1 Cowork session, while 3 sessions the user needs (*Harness AI
   * frameworks comparison* · *Bootstrap setup* · *Vietnam 34 provinces GRDP dashboard*)
   * live in another Claude account. Without account slots, getting them means SIGNING
   * OUT of the one in use — losing the existing session to get another, and repeating forever.
   *
   * Each slot = its own browser profile + its own port, so two accounts run in
   * parallel without colliding. The content still lands in the SAME lane (`claude-web`/`claude-cowork`) and merges
   * by session id — two accounts do not spawn two stores.
   */
  account?: string;
  /** ONLY asks "still signed in?" and answers at once: no window opened, nothing pulled.
   *  Used for the wait loop after the user clicks Link — asking again every few seconds must
   *  absolutely not spawn an extra window each time. */
  probeOnly?: boolean;
  /**
   * BACKGROUND PULL: opens the window OFF screen instead of popping it in the user's face.
   *
   * For the daemon's automatic beat (user settled 2026-08-28: *"every source that is checked must
   * automatically go into the store"*). Without it, auto-pull = popping a Chrome window every 30 minutes —
   * exactly why this capability was forbidden from running in the background before.
   *
   * Does NOT use `--headless`: see the note at `launchBrowser`.
   */
  hidden?: boolean;
  /** Delay between per-conversation fetches (rate-limit friendly). */
  delayMs?: number;
  /** Re-pull conversations already in the memory (default false = resume/skip). */
  refresh?: boolean;
  /** Pull at most N new conversations (newest first) — for quick verify. */
  limit?: number;
  /** Ingest every N pulled conversations so a mid-run crash keeps progress. */
  batchSize?: number;
  dbPath?: string;
}

export interface ScanWebResult {
  status: "need-login" | "done" | "login-only" | "no-browser" | "no-tab" | "excluded";
  platform: string;
  /** The memory lane this platform ingests into (`claude-web`, `chatgpt-web`). Reported
   *  so the caller quotes THIS lane's totals: it used to print the first `*-web` agent
   *  in the scan report, i.e. a claude pull ended with ChatGPT's 859 sessions. */
  source?: string;
  url?: string;
  email?: string | null;
  total?: number;
  pulled?: number;
  skipped?: number;
  failed?: number;
  /** True if the CDP link dropped and could not be recovered — re-run to resume. */
  interrupted?: boolean;
  /** status 'need-login' happened MID-RUN (the session expired while pulling), not
   *  at the start. Distinguishes "never signed in" from "was signed in, then lost
   *  it" — the second one carries partial pulled/failed counts worth reporting. */
  authExpired?: boolean;
  scan?: ScanReport;
  onProgress?: never;
}

/**
 * Wait for the user to (re-)authenticate on the site.
 *
 * The window is opened/focused FIRST, then the caller's `ask` runs — the old code
 * only opened a window when the debug port was down, so a run against an already
 * running browser with an expired session printed "a browser window is open at …"
 * when nothing had been opened. Auth is re-checked after each answer, so claiming
 * "done" without logging in loops instead of failing the run.
 *
 * Without `ask` (non-TTY / daemon child) it opens the window and returns false at
 * once: a background job must never hang on a prompt.
 */
export async function awaitLogin(io: {
  checkAuth: () => Promise<boolean>;
  openWindow: () => void | Promise<void>;
  ask?: () => Promise<boolean>;
  log?: (m: string) => void;
  maxRounds?: number;
}): Promise<boolean> {
  const { checkAuth, openWindow, ask, log = () => {}, maxRounds = 5 } = io;
  await openWindow();
  if (!ask) return false;
  for (let round = 1; round <= maxRounds; round++) {
    if (!(await ask())) return false;
    if (await checkAuth()) return true;
    log(`  still not signed in — check the browser window (attempt ${round}/${maxRounds})`);
  }
  return false;
}

/** Fetch one conversation with a small backoff on transient failures (429/5xx).
 *  Short-circuits when the CDP socket has died so the caller can reconnect
 *  instead of wasting the full backoff on a dead connection. */
async function fetchConv(cdp: Cdp, p: Platform, id: string): Promise<any | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (cdp.dead) return null;
    try {
      return await cdp.evaluate(p.convExpr(id));
    } catch (e) {
      if (process.env.ZEMORY_WEB_DEBUG === "1") console.error(`    [debug] ${id}: ${e instanceof Error ? e.message : String(e)}`);
      if (cdp.dead) return null;
      await sleep(1500 * (attempt + 1)); // 1.5s, 3s, 4.5s, 6s
    }
  }
  return null;
}

/** Reconnect after a CDP drop (B1). If the browser PROCESS is gone (port down,
 *  not just a socket blip), relaunch it — the persistent profile stays logged in
 *  — so a long backfill survives a browser crash/close, not only a dropped
 *  socket. `relaunch` reopens the window; omit it to only re-attach. */
async function reconnect(port: number, tabRe: RegExp, log: (m: string) => void, relaunch?: () => void | Promise<void>): Promise<Cdp | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await sleep(2000 * (attempt + 1)); // 2s, 4s, 6s, 8s
    log(`  CDP dropped — reconnecting (attempt ${attempt + 1}/4)…`);
    if (relaunch && !(await portUp(port))) {
      log("  browser gone — relaunching window…");
      await relaunch();
      await sleep(6000);
    }
    const c = await Cdp.connect(port, tabRe);
    if (c) {
      log("  reconnected.");
      return c;
    }
  }
  return null;
}

/**
 * Capture web-chat for one platform. Two-step by design: the first run launches
 * the login window (returns 'need-login'); after the user signs in, re-running
 * pulls + ingests. Resumes by skipping conversations already in the memory.
 */
/**
 * Wrapper: runs the scan, and in BACKGROUND mode CLOSES the window it opened — on EVERY exit path.
 *
 * Why a wrapper rather than putting it in the function body: the body has **eight** different `return` points
 * (`no-browser` · `no-tab` · `need-login` · `done` …). Scattering close calls at each spot means just
 * adding one new exit branch leaks a hidden Chrome process — something nobody sees to report.
 * A `finally` in one place is an invariant that holds as the code grows.
 *
 * Only closes the window THIS run opened (`owned.pid`): a window where the user is signing in by themselves
 * must NOT be touched.
 */
export async function scanWeb(
  opts: ScanWebOptions = {},
  log: (msg: string) => void = () => {},
): Promise<ScanWebResult> {
  // Two NON-probe runs for the same slot overlapping is exactly how two windows get spawned (both
  // see the port not up yet ⇒ both spawn). A probe opens nothing, so it needs no queue.
  if (opts.probeOnly) return scanWebOnce(opts, log);
  const key = accountSlot(opts.platform ?? "chatgpt", opts.account);
  const { p, shared } = coalesceByKey(inflight, key, () => scanWebOnce(opts, log));
  if (shared) log(`  slot ${key} has another run under way - sharing its result, no second window`);
  return p;
}

async function scanWebOnce(opts: ScanWebOptions, log: (msg: string) => void): Promise<ScanWebResult> {
  const owned: { pid?: number } = {};
  try {
    return await scanWebInner(opts, log, owned);
  } finally {
    if (opts.hidden && owned.pid) await closeBrowserTree(owned.pid, log);
  }
}

/**
 * Closes the browser process tree opened in the background. Fail-open: if it cannot close, it only logs.
 *
 * 🔴 A WINDOW LEFT BEHIND IS JUNK THE USER SEES (bug the user caught 2026-09-02, with a screenshot of the taskbar
 * showing 3 Edge icons). The old version used `execFileSync` with an **8-second** ceiling and it really hit ETIMEDOUT: measured on
 * this machine `taskkill /T /F` has to clean up an Edge tree of **34 processes**, 8 s is not enough. The log proves it —
 * 3 consecutive `spawnSync taskkill ETIMEDOUT` at 02:15 · 02:18 · 02:23, exactly the 3 windows left
 * behind. Every web run that hit `need-login` left one more window behind, with nothing cleaning up.
 *
 * Three changes, each treating one part:
 *  ① **ASYNCHRONOUS** (`execFile` instead of `execFileSync`) — the old version blocked the daemon's event loop for
 *     8 seconds each time; widening the ceiling while staying synchronous turns a junk bug into a hang bug.
 *  ② **A 30 s ceiling** instead of 8 s — enough for a large process tree.
 *  ③ **RETRY once** before giving up: `taskkill` missing the first time while the browser is busy
 *     writing the profile is normal, and the second time almost always works.
 * Still fail-open: out of options, it logs clearly rather than throwing — closing the window is cleanup, it must
 * never break a pull that already succeeded.
 */
async function closeBrowserTree(pid: number, log: (msg: string) => void): Promise<void> {
  const kill = (): Promise<void> =>
    new Promise((resolve, reject) => {
      if (process.platform !== "win32") {
        try {
          process.kill(-pid, "SIGTERM");
          resolve();
        } catch (e) {
          reject(e);
        }
        return;
      }
      // Chrome spawns a tree of child processes (renderer/gpu/utility) — killing only the parent
      // leaves the whole brood of children orphaned. `/T` is what cleans them all.
      execFile("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, timeout: 30_000 }, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  try {
    await kill();
  } catch {
    try {
      await kill(); // second try: missing the first time while the browser is busy writing the profile is normal
    } catch (e) {
      log(`  could not close the background window (pid ${pid}): ${e instanceof Error ? e.message.slice(0, 80) : e}`);
    }
  }
}

async function scanWebInner(
  opts: ScanWebOptions,
  log: (msg: string) => void,
  owned: { pid?: number },
): Promise<ScanWebResult> {
  const p = PLATFORMS[opts.platform ?? "chatgpt"];
  if (!p) return { status: "no-browser", platform: opts.platform ?? "?" };
  // Scope applied RIGHT AT LOAD (plan 08 §4). Pulling first and filtering at recall still leaves the content of
  // an excluded lane sitting in the store — not to mention that here it also costs a whole browser session and
  // hundreds of requests. Blocking BEFORE opening the window is cheapest and matches the intent "don't take this lane".
  const lanes = getScopeExclude();
  // Both SOURCE rows and ACCOUNT rows (key = the email recorded in this slot's `webAuth`): unticking an account
  // means that account is NOT pulled/loaded/embedded (user settled 2026-08-29: *"whatever is checked means that source is
  // allowed into GM and allowed to be embedded"*). A slot with no email yet ⇒ only the source level can be checked.
  const slot0 = accountSlot(p.key, opts.account);
  const who0 = getWebAuth()[slot0 === p.key ? p.key : slot0.replace(`${p.key}-`, `${p.key}#`)]?.who;
  const laneHere = { origin: "web", host: hostname() || "unknown", source: p.source, ...(isEmail(who0) ? { account: who0 } : {}) };
  if (lanes.length && (isExcluded({ origin: "web", host: laneHere.host, source: p.source }, lanes) || isExcluded(laneHere, lanes))) {
    log(`lane ${p.source}${who0 ? ` · ${who0}` : ""} is out of scope (memory scope) - skipped, no browser opened.`);
    return { status: "excluded", platform: p.key, source: p.source, url: p.url };
  }
  // Whether this slot has a SESSION WORTH KEEPING — read from the very `webAuth` ledger the status table reads, so
  // the two surfaces cannot say different things. The decision it drives: a session ⇒ keep the browser brand
  // that built the profile (the cookies are the entire value of that folder); no session ⇒
  // rebuild with the machine's DEFAULT browser.
  const authSlot = !opts.account || opts.account === "main" ? p.key : `${p.key}#${opts.account}`;
  const hasSession = getWebAuth()[authSlot]?.ok === true;

  // Per-platform default port so a rerun reuses THIS platform's window. Sharing one
  // port across platforms was the bug: the second window cannot bind it, so the first
  // one answers and the run drives the wrong site. When no CDP answers there AND
  // something else holds the TCP port, launching would silently fail to bind — pick a
  // free ephemeral port instead.
  const slot = accountSlot(p.key, opts.account);
  let port = opts.port ?? accountPort(p.port, opts.account);
  if (opts.port == null && !(await portUp(port)) && (await tcpBusy(port))) {
    const busy = port;
    port = await freePort();
    log(`port ${busy} is taken by another process — using ${port} for this run`);
  }
  const delayMs = opts.delayMs ?? 1500; // ~1 req / 1.5s eases the ~200-req 429 wall
  const limit = opts.limit && opts.limit > 0 ? opts.limit : Infinity;
  const batchSize = opts.batchSize && opts.batchSize > 0 ? opts.batchSize : 25;
  const dbPath = opts.dbPath ?? currentMemoryDb();
  const profileDir = join(currentMemoryDir(), "browser", slot);
  const importDir = join(currentMemoryDir(), "imports", p.key);
  // 🔴 A PROBE MUST NOT LEAVE FOOTPRINTS (user 2026-09-11: *"why does it keep connecting by itself"*).
  // These two `mkdirSync` calls used to run unconditionally on the first line, even when `probeOnly` only meant to ask
  // *"is this slot still signed in"* and exit. But a profile folder is NOT harmless junk:
  // `platformsInUse()` defines "platform in use" = **has a folder** ⇒ one probe crowns
  // that platform as in-use, and later MERGED scans take it in. Measured: the two Microsoft platforms
  // just declared, opening the app once and there were already `browser/mscopilot` · `browser/m365copilot` ·
  // two `imports/` folders — nobody clicked anything.
  // A probe is READ ONLY; only a real work run may create folders.
  if (!opts.probeOnly) {
    mkdirSync(profileDir, { recursive: true });
    mkdirSync(importDir, { recursive: true });
  }

  // Reopen the window on a browser crash/close mid-run (persistent profile stays
  // logged in) so a long backfill self-heals instead of aborting at the socket.
  // The window opened by THIS run — the background beat must close it when done, otherwise every run leaves
  // a hidden Chrome behind and after a day there are dozens of processes nobody sees.
  // ONE SLOT = ONE WINDOW (see the comment block above `extraPageIds`): this is the ONLY PATH
  // allowed to spawn, and it only spawns when the slot's browser is NOT running yet. Running but missing a tab ⇒
  // open a TAB; a tab already there ⇒ do nothing. Every "reopen" branch below goes through here.
  const relaunch = async (): Promise<void> => {
    const alive = await portUp(port);
    const hasTab = alive && extraPageIds([{ id: "x", url: "" }, ...(await listPages(port))], p.tabRe).length > 0;
    // `hasTab` is read with the very extra-tab counting function, with a fake tab inserted first: ≥1 real tab
    // matching ⇒ it gets counted as "extra" ⇒ there is a tab. One yardstick for two questions, they cannot drift apart.
    switch (launchPlan(alive, hasTab)) {
      case "spawn": {
        const exe = profileBrowser(profileDir, opts.browser, hasSession, log);
        if (exe) {
          restoreShelvedSession(profileDir, exe, p.key, log);
          owned.pid = launchBrowser(exe, profileDir, port, p.url, opts.hidden) ?? owned.pid;
        }
        return;
      }
      case "tab":
        log(`  the slot's browser is running - opening a TAB ${p.url} in its window, no new window`);
        if (!(await openTab(port, p.url))) log("  could not open a tab over CDP - left as it is, nothing spawned (a spawn now would be a duplicate window)");
        return;
      case "none":
        return;
    }
  };

  if (!(await portUp(port))) {
    // The sign-in wait loop asks again constantly — if the window is not alive yet, answer "not yet" and
    // do NOT open another window, otherwise every re-ask pops a new window.
    if (opts.probeOnly) {
      // 13/12: the person signed in to M365 and the window closed before the next 5 s look; every look after it answered
      // "not yet" from the closed port alone and the page kept "lost". A jar that holds a session is checked for real, in a
      // hidden browser the caller closes when done (opts.hidden).
      if (jarHasSession(join(profileDir, "Default", "Network", "Cookies"), p.key) !== true) return { status: "need-login", platform: p.key, source: p.source, url: p.url };
      // the watch asks every 5 s: one hidden check per profile a minute, never a browser per tick
      if (Date.now() - (hiddenProbeAt.get(profileDir) ?? 0) < 60_000) return { status: "need-login", platform: p.key, source: p.source, url: p.url };
      hiddenProbeAt.set(profileDir, Date.now());
      opts.hidden = true;
    }
    const exe = profileBrowser(profileDir, opts.browser, hasSession, log);
    if (!exe) return { status: "no-browser", platform: p.key, source: p.source, url: p.url };
    restoreShelvedSession(profileDir, exe, p.key, log);
    // Name the browser: on a machine whose default is Chrome, an unexplained Edge
    // window reads as "the tool is doing something odd" (reported 2026-07-30).
    log(`opening ${p.key} window in ${basename(exe)} (log in there once)…`);
    await relaunch();
  }

  // Only ever attach to a tab of THIS platform. The port can be up while holding some
  // other window (a stale run, the other platform); reusing it drives the wrong site.
  //
  // 🔴 WAIT FOR THE TAB TO APPEAR, do not sleep and then open more (patched 2026-08-28). The old version: `sleep(6000)` → try
  // to connect → miss → **`relaunch()` again**. A cold browser takes more than 6 seconds to bring up the CDP
  // port, so every run fell into that branch and popped **TWO windows** for the same slot — the user
  // screenshotted exactly two "Sign in - Claude - Brave" windows. Waiting on state, the second window
  // has no reason to exist; and only if 25 s pass with still no tab is reopening once worth it.
  let first = await connectWhenReady(port, p.tabRe, 25);
  if (!first && !opts.probeOnly) {
    log(`  ${p.key}: no tab after 25s - opening it once more`);
    await relaunch();
    first = await connectWhenReady(port, p.tabRe, 25);
  }
  if (!first) return { status: "no-tab", platform: p.key, source: p.source, url: p.url };
  // PULL TO THE FRONT — only when this window is MEANT FOR A PERSON (`!opts.hidden`). A background run jumping
  // to the front is exactly what was just caught as a bug in the last round: the machine must not demand attention on its own.
  // Placed AFTER CDP connects, because by then the window surely exists — raising earlier raises into
  // the void (exactly why `AppActivate` by pid does not work: the pid we spawn does not own the window).
  if (!opts.hidden) await first.bringToFront();
  // Self-healing net: whoever spawned a duplicate (CLI + daemon · two requests arriving at once · double click),
  // by here a slot has EXACTLY ONE tab of the platform left.
  // 🔴 A PROBE MUST NOT CLOSE ANYTHING (reversing the old part *"Probe cleans up too — it is the most frequent run"*, 2026-08-29).
  // The probe runs every 5 s throughout while the user IS signing in; Claude's Google OAuth opens one more
  // claude.ai page ⇒ the probe sees "2 tabs" ⇒ closes one — hitting the only tab of the main window ⇒ the whole
  // browser exits RIGHT when the sign-in had just finished. Measured: 4 profiles (slots 2·4·5·main) all died with
  // `exit_type: Normal` within 1–3 minutes of opening, the ledger never once saw a sign-in; user: *"I finished signing
  // in, it spun, and the app showed no change at all"*. A read-only run that writes/closes is a surface
  // destroying what it measures — cleaning up tabs is the PULL run's job, after signing in.
  if (!opts.probeOnly) await closeExtraPages(port, p.tabRe, log);
  // Typed non-nullable on purpose: the reconnect paths below reassign it, and a
  // `Cdp | null` would widen back to nullable inside the closures that use it.
  let cdp: Cdp = first;

  try {
    // Auth is re-checkable at any point, not just at the start: a session can expire
    // in the middle of a long backfill, and before this every such conversation just
    // counted as `failed` — a rate-limit-shaped log for an auth problem.
    let email: string | null = null;
    const checkAuth = async (): Promise<boolean> => {
      if (cdp.dead) {
        const rc = await reconnect(port, p.tabRe, log, relaunch);
        if (!rc) return false;
        cdp = rc;
      }
      // 🔴 WAIT FOR THE PAGE TO REACH THE RIGHT ORIGIN, do not wait on a clock (patched 2026-08-28).
      //
      // `authExpr` calls with a RELATIVE URL (`/api/organizations`), so it is only right when the tab is already
      // on that very site. Before, after opening the window it only did `sleep(6000)` and then eval — with
      // a cold Edge / a freshly rebuilt profile 6 s is NOT enough, the tab is still `about:blank` and the error is
      // `Failed to parse URL from /api/organizations`, and that error was read as **"not signed
      // in"** ⇒ opening another sign-in window for an account that IS signed in. Measured exactly this case
      // on slot `claude#3` (company account): two consecutive runs wrongly reported need-login.
      //
      // Wait on STATE (has it reached the origin yet) rather than on TIME — the same doctrine as
      // `Rule_Gate_11_VerifyClaims`: measure what you need to know, do not guess with a time number.
      if (!(await awaitOrigin(cdp, p.url, log, 20, p.tabRe))) return false;
      try {
        const a = await cdp.evaluate<{ token: boolean; email: string | null; err?: string }>(p.authExpr);
        if (a?.token) {
          email = a.email ?? null;
          return true;
        }
        if (a?.err) log(`  auth check: ${a.err}`);
      } catch {
        /* transient (socket blip / context destroyed) — treated as "not now" */
      }
      return false;
    };
    /** Open the login window. Measured 2026-07-30: spawning the same profile while the
     *  browser is ALREADY running hands the URL to the running instance (the second
     *  process exits code 0 in ~70ms) and a new window appears — CDP on the port stays
     *  intact. Whether the OS raises that window to the front was not measured, so the
     *  wording to the user stays "a window is open at …", not "in front of you". */
    // 🔴 Do NOT open a second window when the FIRST window is already on the site (patched 2026-08-28).
    //
    // The usual path: `scanWeb` just opened a window pointing at `p.url`, auth returned 403 (not signed in) ⇒
    // the page is showing THE sign-in form itself. `relaunch()` here would pop one more window for
    // exactly what is already there — the user screenshotted two "Sign in - Claude - Brave" windows side by side. Two
    // identical windows are worse than a nuisance: the user does not know which one to type into.
    //
    // Only opens when there really is NO visible window: BACKGROUND mode (the window is off screen,
    // the user cannot reach it) or CDP has died (the window was closed).
    // 🔄 2026-08-28 (evening): the previous version's `loginShown` flag only blocked the FIRST call — the second one (session expired
    // MID-pull) fell straight through to spawn ⇒ a duplicate window. Now no flag is needed: `relaunch()` itself
    // knows not to spawn while the browser is still alive (rule ① at `extraPageIds`).
    const openLogin = async (): Promise<void> => {
      if (!opts.hidden && !cdp.dead) {
        log("  the sign-in window IS OPEN already - sign in there, no second window");
        return;
      }
      await relaunch();
      await sleep(4000);
    };
    const askLogin = (expired: boolean) =>
      opts.onNeedLogin ? () => opts.onNeedLogin!({ platform: p.key, url: p.url, expired }) : undefined;

    if (opts.probeOnly) {
      const ok = await checkAuth();
      return { status: ok ? "done" : "need-login", platform: p.key, source: p.source, url: p.url, email, pulled: 0, skipped: 0, failed: 0 };
    }
    if (!(await checkAuth())) {
      log(`not signed in to ${p.url} (or the session expired) — opening the login window`);
      const ok = await awaitLogin({ checkAuth, openWindow: openLogin, ask: askLogin(false), log });
      if (!ok) return { status: "need-login", platform: p.key, source: p.source, url: p.url };
    }

    // CONNECT-ONLY tier platform: once authenticated, this run's work is DONE. Stop here instead of going on and returning
    // `done · 0` — "pulled, nothing there" and "no pull path open yet" are two different truths, and
    // the surface may not say the wrong one (`Rule_Keys_22_FailLoud`).
    if (p.loginOnly) {
      log(`${p.key}: linked${email ? ` (${email})` : ""} - this platform has no way to PULL conversations yet (see plan/07 §17)`);
      return { status: "login-only", platform: p.key, source: p.source, url: p.url, email, total: 0, pulled: 0, skipped: 0, failed: 0 };
    }

    // Resume. BEFORE: "id already in memory ⇒ skip" — so an OLD conversation you
    // kept chatting in was NEVER pulled again, and every scan reported "+0 new messages".
    // Measured 2026-07-30: 5/25 of the account's newest conversations had an `update_time` newer than the last
    // stored message, and all 5 were skipped. Now it compares TIMES: only skips when the platform's copy
    // is not newer than the copy we hold.
    const have = new Map<string, number>(); // session id → the timestamp being held (ms)
    const pulledFile = join(importDir, "_pulled.json");
    let pulledAt: Record<string, number> = {};
    if (!opts.refresh) {
      const db = openMemory(dbPath);
      try {
        for (const r of db.prepare(Q.sessionsBySource).all(p.source) as { id: string; ended_at: string | null }[]) {
          have.set(r.id, r.ended_at ? Date.parse(r.ended_at) : 0);
        }
      } finally {
        db.close();
      }
      // The `update_time` mark of the previous pull, if any. More exact than `ended_at` (which is the time
      // of the last MESSAGE, always earlier than when the conversation was updated) — without it those 5 conversations
      // would be pulled again on every scan even with nothing new.
      try {
        const m = JSON.parse(readFileSync(pulledFile, "utf8"));
        if (m && typeof m === "object") pulledAt = m as Record<string, number>;
      } catch {
        /* no ledger yet — the first time after upgrading, fall back to comparing with ended_at */
      }
    }

    // The list eval can return empty/undefined (or throw) if the page is still
    // warming up right after launch, or if the socket blips — retry with backoff
    // (reconnecting a dead socket) before giving up, so a slow first paint no
    // longer crashes the run. A logged-in account always has ≥1 conversation, so
    // an empty result means "not ready yet", not "nothing to do".
    // Each item: id + the update mark on the platform. Accepts BOTH a bare string (old contract) and
    // {id, updated} — no mark means "unknown", and the decision goes by `ended_at`.
    let ids: { id: string; at: number; title?: string }[] | undefined;
    const asItem = (x: unknown): { id: string; at: number; title?: string } | null => {
      if (typeof x === "string") return { id: x, at: 0 };
      const o = x as { id?: unknown; updated?: unknown; title?: unknown };
      if (typeof o?.id !== "string") return null;
      const u = o.updated;
      const at = typeof u === "number" ? u * 1000 : typeof u === "string" ? Date.parse(u) : 0;
      return { id: o.id, at: Number.isFinite(at) ? at : 0, ...(typeof o.title === "string" && o.title.trim() ? { title: o.title } : {}) };
    };
    for (let attempt = 0; attempt < 5; attempt++) {
      if (cdp.dead) {
        const rc = await reconnect(port, p.tabRe, log, relaunch);
        if (!rc) return { status: "no-tab", platform: p.key, source: p.source, url: p.url, interrupted: true };
        cdp = rc;
      }
      try {
        const raw = await cdp.evaluate<unknown>(p.listExpr);
        if (Array.isArray(raw) && raw.length) {
          ids = raw.map(asItem).filter((x): x is { id: string; at: number; title?: string } => x !== null);
          break;
        }
        // A truly EMPTY array on the last run = the account has no conversations (measured 2026-08-28: org
        // `Global` 0 conversations). That is a result, NOT "tab not ready" — reporting `no-tab`
        // here would be the surface lying about a window that is open right in front of the user.
        if (Array.isArray(raw) && attempt === 4) ids = [];
      } catch {
        /* transient (execution context destroyed / socket blip) — retry */
      }
      if (ids) break;
      log(`  conversation list not ready — retrying (${attempt + 1}/5)…`);
      await sleep(2500 * (attempt + 1));
    }
    if (!ids) return { status: "no-tab", platform: p.key, source: p.source, url: p.url };
    log(`enumerated ${ids.length} loose conversation(s)`);
    // Listed chats belong to the account signed in (stamped); an unowned chat the list misses is asked for by id (web-owner.ts).
    if (isEmail(email)) {
      const n = restampAccount(dbPath, ids.map((x) => `${p.sessionPrefix}${x.id}`), email);
      const k = await (await import("./web-owner.js")).claimUnowned(dbPath, p, email, (x) => cdp.evaluate(x), Date.now(), log).catch(() => 0);
      if (n || k) log(`  stamped ${n + k} stored session(s) with ${email}${k ? ` (${k} asked for by id)` : ""}`);
    }

    // Project ("folder") map: gizmo id → name. Used both to LABEL pulled chats
    // (→ project_root) and to enumerate each project's chats below. Non-fatal —
    // if it can't be fetched, loose chats still ingest, just without labels.
    let projects: Record<string, string> = {};
    if (p.projectsExpr) {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (cdp.dead) {
          const rc = await reconnect(port, p.tabRe, log, relaunch);
          if (!rc) break;
          cdp = rc;
        }
        try {
          const m = await cdp.evaluate<Record<string, string>>(p.projectsExpr);
          if (m && typeof m === "object") {
            projects = m;
            break;
          }
        } catch {
          /* transient — retry */
        }
        await sleep(1500 * (attempt + 1));
      }
      log(`  mapped ${Object.keys(projects).length} project(s)`);
      // Persist the id→name map next to the transcripts so a later bulk "Export
      // data" import (which carries only gizmo ids) can still resolve names.
      if (Object.keys(projects).length) {
        try {
          writeFileSync(join(importDir, "_projects.json"), JSON.stringify(projects), "utf8");
        } catch {
          /* non-fatal */
        }
      }
    }

    // A Project's chats are NOT in the loose list — enumerate each project's
    // conversations here, ONE short eval per page (Node drives the cursor). A
    // socket blip only costs the current page (reconnect + retry the project),
    // never the whole run. Merge + dedupe into ids so the pull loop covers all.
    if (p.projectConvsExpr && Object.keys(projects).length) {
      const seen = new Set(ids.map((x) => x.id));
      let added = 0;
      for (const gid of Object.keys(projects)) {
        let cursor: string | null = null;
        for (let pg = 0; pg < 300; pg++) {
          if (cdp.dead) {
            const rc = await reconnect(port, p.tabRe, log, relaunch);
            if (!rc) break;
            cdp = rc;
          }
          let res: { ids?: unknown; cursor?: unknown } | undefined;
          try {
            res = await cdp.evaluate<{ ids?: unknown; cursor?: unknown }>(p.projectConvsExpr(gid, cursor));
          } catch {
            break; // give up on this project; others still run
          }
          const pageIds = Array.isArray(res?.ids) ? (res!.ids as unknown[]).filter((x): x is string => typeof x === "string") : [];
          for (const cid of pageIds) {
            if (!seen.has(cid)) {
              seen.add(cid);
              ids.push({ id: cid, at: 0 });
              added++;
            }
          }
          cursor = typeof res?.cursor === "string" ? res!.cursor : null;
          if (!cursor) break;
          await sleep(200);
        }
      }
      log(`  + ${added} conversation(s) across ${Object.keys(projects).length} project(s) → ${ids.length} total`); if (added && isEmail(email)) restampAccount(dbPath, ids.map((x) => `${p.sessionPrefix}${x.id}`), email); // project chats are this account's too (14/12)
    }

    // B2: ingest in batches so a mid-run crash never loses what was pulled. Each
    // batch (current batch only) is written to one reused file and ingested via
    // the normal scan() → chatgptAdapter (origin=web). Resume skips by memory
    // content, not by file, so a leftover file is harmless.
    const partFile = join(importDir, "scan-web-part.json");
    let batch: unknown[] = [];
    let pulled = 0;
    let skipped = 0;
    let failed = 0;
    let ingested = 0;
    let lastScan: ScanReport | undefined;

    const flush = () => {
      if (!batch.length) return;
      writeFileSync(partFile, JSON.stringify(batch), "utf8");
      lastScan = scan({ dbPath });
      stampWebAccount(dbPath, lastScan, accountKey(email, opts.account ?? "main"), [p.source, p.sub?.source]);
      // The marks ledger moves in step with ingest: a crash midway does not re-pull the part already loaded.
      try {
        writeFileSync(pulledFile, JSON.stringify(pulledAt), "utf8");
      } catch {
        /* non-fatal — losing the ledger only costs one redundant pull */
      }
      ingested += batch.length;
      log(`  ingested ${ingested} conversation(s) so far (batch of ${batch.length})`);
      batch = [];
    };

    let interrupted = false;
    let consecFail = 0;
    for (let i = 0; i < ids.length; i++) {
      if (pulled >= limit) break;
      // Resume key = what the ADAPTER stores, per platform. This was hardcoded
      // `chatgpt-` while the claude adapter writes `claudeweb-<uuid>`, so nothing
      // ever matched on claude and every run re-pulled the whole account.
      const sid = `${p.sessionPrefix}${ids[i].id}`;
      // Skip ONLY WHEN the platform's copy is not newer than ours. The comparison mark: the `update_time`
      // of the previous pull (exact), otherwise the time of the last message in memory.
      const held = Math.max(pulledAt[ids[i].id] ?? 0, have.get(sid) ?? 0);
      if (have.has(sid) && held > 0 && ids[i].at > 0 && ids[i].at <= held) {
        skipped++;
        continue;
      }
      if (have.has(sid) && ids[i].at === 0) {
        skipped++; // the platform gives no mark ⇒ keep the old behavior, do not re-pull the whole store
        continue;
      }
      let c = await fetchConv(cdp, p, ids[i].id);
      if (!c && cdp.dead) {
        // Persist progress, then try to recover the (still-alive) browser.
        flush();
        const fresh = await reconnect(port, p.tabRe, log, relaunch);
        if (fresh) {
          cdp = fresh;
          c = await fetchConv(cdp, p, ids[i].id);
        }
      }
      if (c) {
        // Stamp the Project ("folder") NAME so the adapter labels project_root with
        // something readable. Per-platform key: ChatGPT hides it in `gizmo_id`,
        // claude.ai in `project_uuid` — and claude's detail payload has `project:null`,
        // so without this map the label is a raw uuid.
        const pkey = p.projectKeyOf?.(c);
        if (pkey && projects[pkey]) (c as { __zemory_project?: string }).__zemory_project = projects[pkey];
        // The TITLE is only in the LIST on some platforms — the detail payload does not carry it (measured 2026-09-11
        // on Gemini: `hNvQHb` returns the turns, not the conversation name). Stamped here, in the same mold the Cowork
        // secondary lane has used since 07-31; an untitled session is hard to use in recall.
        if (ids[i].title && !(c as { title?: unknown }).title) (c as { title?: string }).title = ids[i].title;
        batch.push(c);
        pulled++;
        consecFail = 0;
        // Records the pulled mark: next time compare with the very number the platform uses, so no re-pull because of
        // a few minutes' gap between "last message time" and "conversation update time".
        if (ids[i].at > 0) pulledAt[ids[i].id] = ids[i].at;
      } else {
        failed++;
        consecFail++;
        // A run of failures means either rate limiting or an EXPIRED session. Tell
        // them apart by asking the site who we are, instead of marking hundreds of
        // conversations 'failed' under a log that looks like throttling.
        if (consecFail >= 3) {
          if (!(await checkAuth())) {
            flush();
            log("the site session expired mid-run — a re-login is needed to continue");
            const back = await awaitLogin({ checkAuth, openWindow: openLogin, ask: askLogin(true), log });
            if (!back) {
              return {
                status: "need-login",
                platform: p.key,
                source: p.source,
                url: p.url,
                authExpired: true,
                email,
                total: ids.length,
                pulled,
                skipped,
                failed,
                scan: lastScan,
              };
            }
            consecFail = 0;
            i--; // retry the conversation the expiry ate
            continue;
          }
          consecFail = 0; // signed in but failing → rate limit; keep going with backoff
        }
      }
      if (batch.length >= batchSize) flush();
      if (cdp.dead) {
        interrupted = true; // couldn't recover — bail; re-run resumes
        break;
      }
      if ((i + 1) % 20 === 0 || i === ids.length - 1) log(`  pulled ${pulled} · skipped ${skipped} · failed ${failed} (${i + 1}/${ids.length})`);
      await sleep(delayMs);
    }
    flush();

    // ── SECONDARY LANE (Cowork on claude.ai) ────────────────────────────────────────
    // Same window, same sign-in session, only a different collection — so it runs right after here
    // rather than opening a third platform. A failure here must NOT drag down the main lane's result
    // (fail-open, constitution article 9): the chat part is already ingested.
    let subPulled = 0;
    if (p.sub && !interrupted && !cdp.dead) {
      const sub = p.sub;
      const subDir = join(currentMemoryDir(), "imports", sub.importKey);
      mkdirSync(subDir, { recursive: true });
      try {
        const rawSub = await cdp.evaluate<unknown>(sub.listExpr);
        const subIds = Array.isArray(rawSub) ? rawSub.map(asItem).filter((x): x is { id: string; at: number; title?: string } => x !== null) : [];
        log(`  ${sub.key}: enumerated ${subIds.length} session(s)`);
        if (isEmail(email)) restampAccount(dbPath, subIds.map((x) => `${sub.sessionPrefix}${x.id}`), email);
        const subHave = new Map<string, number>();
        if (!opts.refresh) {
          const db = openMemory(dbPath);
          try {
            for (const r of db.prepare(Q.sessionsBySource).all(sub.source) as { id: string; ended_at: string | null }[]) {
              subHave.set(r.id, r.ended_at ? Date.parse(r.ended_at) : 0);
            }
          } finally {
            db.close();
          }
        }
        const subBatch: unknown[] = [];
        for (const it of subIds) {
          if (subPulled >= limit) break;
          const sid = `${sub.sessionPrefix}${it.id}`;
          const held = subHave.get(sid) ?? 0;
          if (subHave.has(sid) && (it.at === 0 || (held > 0 && it.at <= held))) continue;
          try {
            const one = await cdp.evaluate<unknown>(sub.convExpr(it.id));
            if (one) {
              // The title is ONLY in the list — GETting a session does not return it (measured 2026-07-31),
              // and an untitled session is hard to use in recall.
              if (it.title && !(one as { title?: unknown }).title) (one as { title?: string }).title = it.title;
              subBatch.push(one);
              subPulled++;
            }
          } catch (e) {
            log(`  ${sub.key}: ${it.id} failed (${e instanceof Error ? e.message.slice(0, 60) : e})`);
          }
          await sleep(delayMs);
        }
        if (subBatch.length) {
          writeFileSync(join(subDir, "scan-web-part.json"), JSON.stringify(subBatch), "utf8");
          lastScan = scan({ dbPath });
      stampWebAccount(dbPath, lastScan, accountKey(email, opts.account ?? "main"), [p.source, p.sub?.source]);
          log(`  ${sub.key}: ingested ${subBatch.length} session(s)`);
        }
      } catch (e) {
        log(`  ${sub.key}: lane failed, the chat part is kept (${e instanceof Error ? e.message.slice(0, 80) : e})`);
      }
    }

    return { status: "done", platform: p.key, source: p.source, email, total: ids.length, pulled: pulled + subPulled, skipped, failed, interrupted, scan: lastScan };
  } finally {
    cdp.close();
  }
}

// ── Scans EVERY web platform/account in use on the machine ────────────────────────────
// Moved down here from `ui.ts` 2026-08-28. Why: this is BUSINESS LOGIC (which platforms are in use, which account
// slots, recording the authentication result), and `03_STRUCTURE §4` says the daemon/`ui.ts` is a
// "thin surface… business logic stays in the domain" and `tools/` "ONLY declares + wires, execution
// delegates to existing slots". Left in the surface, an MCP tool wanting to scan the web would have to drag the whole
// HTTP server into its process — multiplying the deviation from the standard instead of straightening it.

/** One web pull result line for ONE platform, enough for the surface to decide whether to ask for sign-in. */
export interface WebScanRow {
  platform: string;
  /** Account slot ("main", "2", …) — one platform may have several accounts, and
   *  conversations belong to an ACCOUNT, not a platform. */
  account?: string;
  status: string;
  url?: string;
  pulled?: number;
  skipped?: number;
  failed?: number;
  /** Session lost MID-pull (unlike "never signed in") — what was already pulled is still saved. */
  authExpired?: boolean;
  /** There is a session ALREADY signed in in the real browser ⇒ it can be borrowed, no password typing.
   *  Only set when there really is a cookie: offering to borrow and then reporting "the browser is signed out too" is
   *  worse than not offering. */
  canBorrow?: { from: string; label: string; profile: string; cookies: number } | null;
  error?: string;
}

// `WEB_PLATFORMS` · `platformsInUse` · `accountsOf` MOVED to `webslots.ts` (2026-08-28):
// four places need them (scanweb · connections · scheduler · scope), and `scanweb → scope` already
// exists, so `scope → scanweb` would be a CIRCULAR import. Re-exported so old call sites need not change.
export { WEB_PLATFORMS, accountsOf, platformsInUse, pullableAccountsOf };

/**
 * Closes the 2-step sign-in loop (user settled 2026-08-29): after the daemon confirms the sign-in + finishes pulling,
 * navigate THE sign-in tab itself to zemory's "✓ Linked" page — the user gets a clear signal
 * right in the window just used, instead of being sent back to the Claude/ChatGPT home page as if nothing happened.
 * The next pull reopens the platform tab itself (`launchPlan` → "tab"), so this tab blocks nothing. Fail-open.
 */
export async function showLinkedPage(platform: string, account: string | undefined, url: string): Promise<boolean> {
  const p = PLATFORMS[platform];
  if (!p) return false;
  const cdp = await Cdp.connect(accountPort(p.port, account), p.tabRe);
  if (!cdp) return false;
  try {
    return await cdp.navigate(url);
  } finally {
    cdp.close();
  }
}

/**
 * `opts.hidden`: BACKGROUND pull (window off screen, closed when done) — for every path that is NOT the user
 * clicking "Link": the Scan button, the background beat. Measured 2026-08-29 (user: *"I didn't click anything to open sign-in, so why does it
 * keep opening claude's brave page by itself"*): `/memory-scan` called this function NOT hidden ⇒ every Scan was a
 * VISIBLE Brave window for each slot (`browser gone — relaunching window` in the log at 04:10), and a slot that lost its session
 * even opened a sign-in form nobody asked for. A visible window may only open when the user clicks connect (`/connect`).
 */
/**
 * Which platforms get into a scan — 🔴 **ONLY CONNECTS WHEN CALLED BY NAME** (user settled 2026-09-10:
 * *"don't really connect yet, only connect when I click"*; repeated 2026-09-12 when assigning six more platforms:
 * *"just create the connection, don't connect it in advance"*).
 *
 * A `loginOnly` tier platform has no pull path open yet, so putting it in a MERGED scan gains nothing and yet
 * pops a sign-in window the user did not ask for — the same doctrine as `need-login` slots being excluded
 * from the auto-pull loop (2026-09-02: *"only open sign-in when the user chooses"*). `only` naming it = an explicit
 * click/command for EXACTLY that platform ⇒ run; `only` empty (the general Scan button, the background beat) ⇒ skip. An
 * empty profile left by a probe must NOT turn into a sign-in invitation.
 *
 * A PURE function, split out on purpose: this rule is what keeps the promise "no auto-connect", so it must be measurable
 * by BEHAVIOR. The previous version sat inline in an async function that opens the browser ⇒ the gate could only inspect
 * TEXT in the source code, and this very repo recorded that weakness: *"it goes red because the code MOVED HOUSE, not because the
 * behavior is wrong"* (`scanweb-platforms.test`).
 */
export function platformsForScan(only: string[] | undefined, inUse: string[]): string[] {
  const named = new Set(only ?? []);
  return (only ?? inUse)
    .filter((k) => WEB_PLATFORMS.includes(k))
    .filter((k) => named.has(k) || !PLATFORMS[k]?.loginOnly);
}

export async function scanWebPlatforms(only?: string[], account?: string, opts: { hidden?: boolean } = {}): Promise<WebScanRow[]> {
  const list = platformsForScan(only, platformsInUse());
  const out: WebScanRow[] = [];
  for (const platform of list) {
    // No specific slot passed ⇒ scan EVERY account of that platform. Missing a slot means the
    // conversations of that account never get into memory.
    // Only slots WORTH PULLING — see `pullableAccountsOf`. Looping over every profile folder would open a sign-in
    // window for each slot that lost its session, something the user never asked for.
    for (const acct of account ? [account] : pullableAccountsOf(platform)) {
      try {
        // Logs to `daemon.log`: this path runs in the daemon (Link button · watcher · webTick),
        // the previous version swallowed logs ⇒ which port the window opened, why "need-login" — nobody knew (28/08).
        const r = await scanWeb({ platform, account: acct, hidden: opts.hidden }, (m) => daemonLog(`[web ${platform}#${acct}${opts.hidden ? " hidden" : ""}] ${m.trim()}`));
        // Records the check result so the "Link" table has something REAL to show — it cannot open
        // the browser to check on every render.
        const laneKey = acct === "main" ? platform : `${platform}#${acct}`;
        // `login-only` = CONNECTED (just no pull path open yet). Writing false here would make the source row falsely report a lost session.
        setWebAuth(laneKey, r.status === "done" || r.status === "login-only", r.email ?? undefined);
        // The PULL ledger is written on EVERY pull path, not just the background beat. Before, only `webTick`/watcher wrote it
        // ⇒ lanes pulled by button/CLI carried the "•  never pulled" mark forever even with 31,803 messages
        // (user 2026-08-29: *"what's with the unchecked ones"*). Only written when this run REALLY pulled
        // (done/failed while pulling) — `need-login`/`no-browser` are connection matters, `webAuth` already covers them.
        if (r.status === "done") setWebPull(laneKey, { ok: true, status: r.status, pulled: r.pulled });
        out.push({
          platform,
          account: acct,
          status: r.status,
          url: r.url,
          pulled: r.pulled,
          skipped: r.skipped,
          failed: r.failed,
          authExpired: r.authExpired,
          canBorrow: r.status === "need-login" ? findBorrowSource(platform) : undefined,
        });
      } catch (e) {
        out.push({ platform, account: acct, status: "error", error: e instanceof Error ? e.message : String(e) });
      }
    }
  }
  return out;
}
