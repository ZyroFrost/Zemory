---
id: Cons_110
aka: 01-10
name: mechanical-capture
version: 2
kind: content
---
# Cons_Core_110_MechanicalCapture Capture is mechanical, 0 tokens, never beyond the host's permissions.

**Capture is mechanical, 0 tokens, never beyond the host's permissions.** A hook only reads the transcript file incrementally — it calls no model, rewrites no command, bypasses no permission of the host. The app is mechanical, the agent judges; curated decisions are approved by the person or the agent. *(origin: build plan §2.7, plan 04 §7)*

- **Machine check:** `rule-gates ⑪` (the capture path imports no model/embedding and makes no network call)
