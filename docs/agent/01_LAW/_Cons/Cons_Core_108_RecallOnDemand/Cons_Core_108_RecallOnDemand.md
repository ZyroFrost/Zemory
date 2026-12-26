---
id: Cons_108
aka: 01-8
name: recall-on-demand
version: 2
kind: content
---
# Cons_Core_108_RecallOnDemand Recall on demand + progressive disclosure — NO auto-inject.

**Recall on demand + progressive disclosure — NO auto-inject.** The agent calls it when needed; search returns a snippet/ID first, and a given message/section/digest is opened when needed. Broad memory is not stuffed into every prompt. *(origin: build plan §2.6 §5, plan 04 §4, plan 06 §6)*

- **Machine check:** `realtime-capture.test` (SessionStart speaks only when `source=compact`)
