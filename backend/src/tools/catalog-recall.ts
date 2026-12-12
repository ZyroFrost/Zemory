// MCP tool DEFINITIONS (recall, docs and project tools), moved out of index.ts unchanged so the catalogue and its dispatcher each stay small
// (Rule_Gate_101). index.ts assembles TOOLS from these lists and dispatches every name.

export const RECALL_TOOLS = [
  {
    name: "memory_search",
    description:
      "Search the local cross-agent global memory (hybrid keyword+semantic, about a second). Returns lightweight hits; call memory_show " +
      "for full text. Grade the hits before trusting them: if they do not actually answer the question, rewrite the query — synonyms, a " +
      "different phrasing, or the other language in a bilingual workspace — and search again (up to 2 rewrites) before concluding the " +
      "memory has nothing. Only when rewriting still fails, retry once with deep=true: it adds cross-encoder re-ranking, which measures " +
      "~40x slower (tens of seconds) and has never beaten plain hybrid on this repo's labelled benchmark — a last resort, not a better default. " +
      "BETTER THAN REWRITING TWICE: send ONE well-formed rewrite in `also` on the FIRST call. Measured 2026-08-10 on this repo's labelled " +
      "corpus (prose, n=34): a single GOOD variant lifts recall@10 from 50% to 71% and recall@40 from 65% to 79% — the answer is often in " +
      "the store but invisible to the exact words you picked. But QUALITY decides the sign: a vague restatement of the same question dropped " +
      "MRR to 0.189, far WORSE than sending nothing (0.407). A variant must be as specific as the original — different words, same amount of " +
      "detail. If you cannot write one that specific, send none. Costs one extra search (~1s).",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query." },
        also: {
          type: "array",
          items: { type: "string" },
          description:
            "ONE other phrasing of the SAME question — synonyms, the other language, keyword-style vs natural-sentence. Results " +
            "are fused by rank, so a hit found by either phrasing surfaces. Two rules, both measured: (1) keep it AS SPECIFIC as " +
            "the original — a vaguer restatement is worse than sending nothing; (2) more is not better — a second, weaker variant " +
            "dragged prose recall@10 from 71% back down to 50%. Do NOT put different questions here.",
        },
        all: { type: "boolean", description: "Search all projects instead of the current project." },
        project: { type: "string", description: "Project root to scope search to; ignored when all=true." },
        limit: { type: "number", description: "Maximum hits, default 12, max 50." },
        expand_duplicates: {
          type: "boolean",
          description:
            "Off by default: this store discusses the same work across many sessions, so near-identical messages are " +
            "MERGED into one line carrying `similar` (how many were folded in) and `similarIds` (their ids — open any " +
            "with memory_show, no second search needed). NOTHING is hidden. Set true only when you need every copy " +
            "listed separately — e.g. tracing how one decision was worded over time, or the merged line is not the " +
            "exact message you must cite. A hit may carry an attachments list; each entry has an absolute path on "
            + "disk. OPEN that file yourself when the answer depends on what the picture shows - zemory never "
            + "reads images (no OCR, no vision in the core), it only hands you the pointer. A null path means "
            + "the bytes were never fetched: say so instead of guessing what the picture contained.",
        },
        deep: { type: "boolean", description: "Add cross-encoder re-ranking. LAST RESORT: ~40x slower (tens of seconds)." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "memory_show",
    description:
      "Get the FULL text of one memory message. WHEN TO CALL: right after memory_search, on the hits that "
      + "look relevant — search returns short snippets on purpose. Set `window` to also read the messages "
      + "around it when you need the conversation, not just the line (search → show(window) → decide).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "number", description: "Message id returned by memory_search." },
        window: { type: "number", description: "Neighbour messages on each side. Default 0, max 10." },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "changelog_search",
    description:
      "Search this project's DECISION LOG (06_CHANGES + its archive). WHEN TO CALL: before acting on any rule, "
      + "convention or past decision — and always before saying 'we never did X'. A hit that a later entry reversed "
      + "comes back flagged `supersededBy`; when you see that flag, read the newer entry and follow IT, not the hit. "
      + "This is the only surface that knows a decision is dead: memory_search returns the old wording as confidently "
      + "as the new one.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query." },
        all: { type: "boolean", description: "Search every project instead of the current one." },
        project: { type: "string", description: "Project root to scope to; ignored when all=true." },
        limit: { type: "number", description: "Maximum hits, default 10, max 50." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "memory_context",
    description:
      "Where the last sessions in this project left off — recent sessions, what was touched, open threads. "
      + "WHEN TO CALL: as the FIRST call of a session in an unfamiliar or resumed project, before asking the user "
      + "to re-explain context — and again right AFTER your context was compacted or summarised, because the full "
      + "session survives here even though your context does not. Cheap and read-only. For a specific question use "
      + "memory_search instead.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "Project root; defaults to the current one." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "project_current",
    description:
      "Which project zemory thinks you are in, and whether a harness is connected. NEVER fails — returns "
      + "`connected:false` instead of erroring. WHEN TO CALL: first, when you are unsure whether the other tools "
      + "will be scoped to the right project, or when a scoped search comes back empty and you suspect the scope.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "memory_stats",
    description:
      "Size and shape of the memory store: sessions, messages, agents, date range. WHEN TO CALL: to sanity-check "
      + "an empty or surprising search result — an empty store and a bad query look identical from memory_search.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "memory_doctor",
    description:
      "Diagnose this machine's zemory install: harness docs present, providers resolved, capabilities probed. "
      + "WHEN TO CALL: when a memory tool behaves oddly — empty results, missing project scope, a feature the "
      + "user says should be on — before blaming the query. Read-only. Default is the FAST pass (a second or "
      + "two). Pass deep=true to also load and exercise the vector + rerank engines — that is the only way to "
      + "tell 'switched on' from 'actually works', but it costs ~30-60s because the ONNX models get loaded.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string", description: "Project root to diagnose; defaults to the current one." },
        deep: { type: "boolean", description: "Also probe the vector/rerank engines (slow: loads models)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "memory_conflicts",
    description:
      "Find memory records about one topic that may CONTRADICT each other — an older decision still being "
      + "returned as if it were live. WHEN TO CALL: before you rely on something 'the memory says', when two "
      + "recalls disagree, or when the user says a rule changed. zemory only PAIRS the candidates (same topic, "
      + "decision-shaped wording, far apart in time) — YOU judge whether they actually conflict, and the newer "
      + "one wins unless it says otherwise. If a decision really was reversed, say so and record it in "
      + "06_CHANGES with a Supersede line naming the old entry's date key; that is what makes it machine-visible next time.",
    inputSchema: {
      type: "object",
      properties: {
        topic: { type: "string", description: "The subject to check, in the words the memory would use." },
        all: { type: "boolean", description: "Check every project instead of the current one." },
        project: { type: "string", description: "Project root to scope to; ignored when all=true." },
        limit: { type: "number", description: "How many hits to scan, default 20, max 50." },
      },
      required: ["topic"],
      additionalProperties: false,
    },
  },
  {
    name: "session_pin",
    description:
      "Pin (or unpin) one memory session so it always shows at the top of memory_context, however old it gets. "
      + "WHEN TO CALL: when the user says a session matters long-term — the decision thread, the incident, the "
      + "one they keep asking you to re-read. Pin the session id from memory_search/memory_context. Pass on=false "
      + "to unpin. Pinning changes ranking only: nothing is copied, edited or deleted.",
    inputSchema: {
      type: "object",
      properties: {
        session_id: { type: "string", description: "Session id to pin." },
        on: { type: "boolean", description: "true = pin (default), false = unpin." },
      },
      required: ["session_id"],
      additionalProperties: false,
    },
  },
  {
    name: "project_merge",
    description:
      "Find (and optionally fix) projects the index SPLIT into two keys for the same folder — 'D:\\x' vs 'd:\\x', "
      + "trailing slash, mixed separators. WHEN TO CALL: when a project-scoped search returns far less than the user "
      + "expects, or memory_stats shows a folder listed twice. Defaults to a DRY RUN that only reports the groups; "
      + "pass apply=true (after showing the user what would move) to repoint them. Never deletes a row — only the "
      + "grouping field changes, each session keeps its original cwd.",
    inputSchema: {
      type: "object",
      properties: {
        apply: { type: "boolean", description: "false (default) = report only; true = actually merge." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "plan_search",
    description:
      "Search this project's design docs (docs/plan/*). WHEN TO CALL: before proposing or changing a design, "
      + "to find what was already specified — the plan is the source of truth for HOW things are meant to work, "
      + "while memory_search holds what actually happened. Returns section ids; call plan_show for full text.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query." },
        all: { type: "boolean", description: "Search docs across all projects instead of the current project." },
        project: { type: "string", description: "Project root to scope search to; ignored when all=true." },
        limit: { type: "number", description: "Maximum hits, default 10, max 50." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "plan_show",
    description:
      "Get the full text of one plan/doc section. WHEN TO CALL: after plan_search, on the section you actually "
      + "need — do not guess a spec from its snippet.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "number", description: "Section id returned by plan_search." },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
];
