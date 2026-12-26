---
id: Cons_104
aka: 01-4
name: one-capability-one-slot
version: 2
kind: judgment
---
# Cons_Core_104_OneCapabilityOneSlot 1 capability = 1 slot = 1 provider.

**1 capability = 1 slot = 1 provider.** The registry forces a conflict when 2 modules claim the same slot; a helper engine (vector, rerank) is an INTERNAL engine of the slot `search` and creates no new slot. *(origin: build plan §2.4, plan 04 §3, plan 05 §1)*

- **No machine check yet:** the registry reports the conflict at run time; NO test pins it yet — open work
