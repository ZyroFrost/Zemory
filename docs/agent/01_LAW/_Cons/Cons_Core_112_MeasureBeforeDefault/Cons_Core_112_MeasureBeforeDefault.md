---
id: Cons_112
aka: 01-12
name: measure-before-default
version: 2
kind: judgment
---
# Cons_Core_112_MeasureBeforeDefault Measure honestly + pass a gate before turning on by default.

**Measure honestly + pass a gate before turning on by default.** Counterfactual or made-up numbers are NEVER shown ("saves N tokens" when it cannot be measured). A new layer (hybrid, rerank, dims, migration…) is on by default only AFTER it passed the gate: a benchmark with a net win on a labelled corpus + tests + a safe migration + a health check + a clear fallback. *(origin: build plan §2.1, plan 04 §9, plan 05 §2 §6, plan 10, plan 12 §2)*

- **No machine check yet:** `surface-truth.test` (in part); the numbers are reviewed when a default changes
