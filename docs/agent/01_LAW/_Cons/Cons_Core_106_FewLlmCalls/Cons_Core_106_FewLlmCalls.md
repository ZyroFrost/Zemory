---
id: Cons_106
aka: 01-6
name: few-llm-calls
version: 3
kind: content
---
# Cons_Core_106_FewLlmCalls zemory LIMITS its LLM calls — to SAVE TOKENS, not out of a principle against LLMs.

**zemory LIMITS its LLM calls — to SAVE TOKENS, not out of a principle against LLMs.** The model stands **OUTSIDE** zemory's core: coding is done by the agent at the terminal; zemory's core is memory + discipline. **No proxy of a model API** (`ANTHROPIC_BASE_URL`, rewriting history/cache) and **no text generation in the core**. The order when a job "seems to need a model": **① what a script or a deterministic rule can do, THE SCRIPT DOES** (cheap, the same result every time, checkable) → ② what is not deterministic, **THE LINKED AGENT does** (it is already there, on the tokens of the running session) → ③ zemory calls a model itself **only when** ① and ② both fail, the benefit is **measured** (article 12), the person settled it, and it is **fail-open** without the model. Every call costs the person's tokens — that is why calls are LIMITED. Local embed/rerank only *measures meaning* (scoring/ranking) and does not *generate text* — always allowed. **SCOPE: this article binds the zemory system ITSELF (memory · search · harness · graph) — NOT the APPS the harness builds.** The structure standard deliberately has the slots `ai/`·`agents/`·`tools/`·`evals/` so that people and agents BUILD LLM/AI apps freely. *(origin: build plan §2.5 §2.7, plan 05 §2, plan 06 §2.4 §4B; loosened from "NEVER" to "LIMIT" by the person's decision)*

**The coordination layer (plan/43):** a **LOCAL** model (Ollama · LM Studio · llama.cpp, on the machine or in the LAN) may be called in `backend/src/modules/models/` once the person turns it on — it costs no paid tokens and is fail-open (no model ⇒ every older feature runs as before). Proxying a model API and generating text in the memory core · search · harness · graph stay forbidden.

- **Machine check:** `rule-gates ⑩` (no model endpoint in backend/src; opened only for `backend/src/modules/models/` at the first step of G2, plan/43)
