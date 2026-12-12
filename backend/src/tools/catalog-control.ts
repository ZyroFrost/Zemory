// MCP tool DEFINITIONS (control and code-graph tools), moved out of index.ts unchanged so the catalogue and its dispatcher each stay small
// (Rule_Gate_101). index.ts assembles TOOLS from these lists and dispatches every name.

export const CONTROL_TOOLS = [
  // ── Control (plan 14) — three tools that OPEN a door, no new capability ──────────
  // The user settled on 2026-08-27 that every capability already lives in zemory and MCP only controls and manages it. So
  // all three delegate: `scan()` · the CLI `memory embed --all` · the four status sources that exist. No tool adds its own
  // ingest or embed logic.
  {
    name: "memory_jobs",
    description:
      "What zemory is doing RIGHT NOW: daemon alive, background job running, embed backlog, who holds the write "
      + "lock. WHEN TO CALL: before memory_scan/memory_embed (they refuse while another writer holds the store, and "
      + "this says who) · when a search returns less than expected and you suspect ingest is behind · when the user "
      + "asks why zemory feels slow. Read-only, and fast because it reads the daemon's cached numbers (~100ms) "
      + "rather than recounting. Facts only the daemon knows come back as \"unknown\" when the daemon is down — that "
      + "is NOT the same as \"nothing is running\", and this tool will never pretend it is. Same for the embed "
      + "backlog: with the daemon down it is reported as not-counted rather than guessed, because counting it "
      + "directly is a full table scan (measured ~16s on a 300k-message store). Pass deep=true to pay that cost.",
    inputSchema: {
      type: "object",
      properties: {
        deep: { type: "boolean", description: "Count the embed backlog directly instead of reading the daemon's cache. Accurate but slow (~16s on a large store)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "memory_scan",
    description:
      "Ingest new conversations into the store: agent transcripts on disk, and optionally web chats (ChatGPT / "
      + "Claude.ai). WHEN TO CALL: when the user says something recent is missing from memory, or right before a "
      + "recall that must include today's work — the daemon already scans on its own about every 30 minutes, so do "
      + "NOT call this routinely. Runs INLINE and can take a while (deep=true walks the whole machine). REFUSES with "
      + "`busy` instead of fighting for the lock when another writer is active — call memory_jobs to see who. "
      + "web=true may need the user: if a platform comes back `need-login`, a browser window is ALREADY OPEN waiting "
      + "for them — say so immediately and name the platform, do not sit silent or report it as a failure.",
    inputSchema: {
      type: "object",
      properties: {
        deep: { type: "boolean", description: "Walk the whole machine for agent stores, not just known ones. Much slower; first run only." },
        web: { type: "boolean", description: "Also pull web chats for platforms already set up on this machine. Opens a browser window; may return need-login." },
        platform: { type: "string", description: "Limit the web pass to one platform ('chatgpt' or 'claude'). Ignored unless web=true." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "memory_embed",
    description:
      "START the semantic (vector) indexing of messages that do not have one yet, then RETURN IMMEDIATELY — it "
      + "does not wait, because at roughly 58 messages/minute a backlog of a few thousand runs for an hour and no "
      + "tool call survives that. WHEN TO CALL: after a large memory_scan or import, when memory_jobs shows a big "
      + "embed backlog and the user wants semantic recall to cover it now. Otherwise leave it alone: the daemon "
      + "already drains the backlog on its own schedule. Returns the job pid and an ETA; poll memory_jobs to watch "
      + "the backlog fall. REFUSES with `busy` when another writer is active — two embed passes on one store is a "
      + "known way to corrupt it, so this never starts a second one.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "graph_impact",
    description:
      "Blast radius of ONE file: who imports it, who it imports, how far a change reaches. WHEN TO CALL: BEFORE "
      + "editing a file you did not write, to find out what breaks — this answers 'if I change X, who is affected', "
      + "which memory_search (what happened) and plan_search (what was designed) cannot. ADVISORY ONLY: it never "
      + "blocks an edit, it hands you the facts. Ambiguous name returns candidates instead of guessing.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string", description: "Repo-relative path or a suffix of it (e.g. 'memory/db.ts')." },
        project: { type: "string", description: "Project root; defaults to the current project." },
      },
      required: ["file"],
      additionalProperties: false,
    },
  },
  {
    name: "graph_neighbors",
    description:
      "Immediate neighbours of one file in the code graph, one line each. WHEN TO CALL: to walk the structure "
      + "cheaply instead of opening several files — each hop costs a line, not a file read. Use graph_impact when "
      + "you need reach and hub status rather than just the adjacent nodes.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string", description: "Repo-relative path or a suffix of it." },
        direction: { type: "string", description: "'in' (importers) · 'out' (imports) · 'both' (default)." },
        limit: { type: "number", description: "Max neighbours per direction, default 20, max 100." },
        project: { type: "string", description: "Project root; defaults to the current project." },
      },
      required: ["file"],
      additionalProperties: false,
    },
  },
];
