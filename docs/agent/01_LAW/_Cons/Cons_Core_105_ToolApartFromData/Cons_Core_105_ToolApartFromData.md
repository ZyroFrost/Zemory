---
id: Cons_105
aka: 01-5
name: tool-apart-from-data
version: 2
kind: content
---
# Cons_Core_105_ToolApartFromData Keep the MACHINERY (tool) apart from the DATA (project docs).

**Keep the MACHINERY (tool) apart from the DATA (project docs).** The tool is installed for the whole machine and reads the project's docs; it does not live in the project. The project root needs only `AGENTS.md`; the config is `docs/.harness.json`. *(origin: build plan §2.8, plan 04 §4)*

- **Machine check:** `zemory conform --gate` · `structure-sync.test`
