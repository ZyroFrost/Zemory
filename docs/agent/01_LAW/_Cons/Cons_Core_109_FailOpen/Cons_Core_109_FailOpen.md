---
id: Cons_109
aka: 01-9
name: fail-open
version: 2
kind: judgment
---
# Cons_Core_109_FailOpen Fail-open in every helper layer.

**Fail-open in every helper layer.** Vector/rerank/digest/model broken or missing → recall FALLS BACK to FTS/heuristics and never dies with it. FTS5 is the baseline that is ALWAYS THERE; a semantic layer only ADDS, it does not replace. *(origin: plan 05 §2, plan 06 §7, plan 12)*

- **No machine check yet:** spread over each layer's own tests; reviewed when a layer is added
