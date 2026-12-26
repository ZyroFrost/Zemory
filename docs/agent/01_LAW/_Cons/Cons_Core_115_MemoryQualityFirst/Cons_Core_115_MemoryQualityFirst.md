---
id: Cons_115
aka: 01-15
name: memory-quality-first
version: 2
kind: judgment
---
# Cons_Core_115_MemoryQualityFirst THE QUALITY OF THE MEMORY IS THE HIGHEST GOAL — DISK SPACE IS NEVER BOUGHT WITH QUALITY

**THE QUALITY OF THE MEMORY IS THE HIGHEST GOAL — DISK SPACE IS NEVER BOUGHT WITH QUALITY.** The strongest thing of zemory is a **PERMANENT memory shared by EVERY agent** — it must be **the most accurate · the fastest · with the smartest recall**. That is why the whole system exists, not a side feature. For any RAG model the highest goal is **RETRIEVAL QUALITY**, not a number of MB.
    - **Every optimisation proposal goes towards HIGHER quality.** A proposal that lowers quality in exchange for space (or a small gain in speed) is **INVALID**, however good the saving looks. To cut space, find a way that **does not touch quality** (compressing storage, clearing rubbish, dedup, VACUUM) — that is optimisation.
    - **CUTTING / NARROWING a layer passes the SAME GATE as ADDING one** (article 12): measure recall on a **LABELLED corpus** FIRST, and cut only when it is proved that recall **does not drop**. "Saves N MB" is NOT enough of a reason to cut.
    - **Why this is an article:** space is weighed at once (MB), while quality needs a labelled corpus to be measured — so proposals **lean towards cutting by nature**, and what is lost is lost in silence. It was paid for **twice**: ① cutting 768→**256 dimensions** (the DB was measured from 1,141 to 595 MB, **nobody measured quality**) ⇒ later it showed **recall@1 of 74% against 91%** and **44% of questions that could NEVER be found again**, bought back with **43 hours** of embedding · ② a proposal of an agent to cut tool dumps from the FTS trigram index, **refused by the person**: about 285 MB was calculated and recall was not measured; measured afterwards, **of 119,668 tool-dump messages only 171 have a vector** (embedding skips `tool_name IS NOT NULL` on purpose) ⇒ cutting the trigram index would **cut one of the only two legs of search for 57% of the memory**.
    - **RAISING quality is ALSO measured FIRST — "do it all, then find out it was wrong" is forbidden.** The door opens both ways: **raising is allowed** (more embedding dimensions, another model, one more rerank/index layer…) **when it is worth it** — but that is proved by a **SMALL trial, on a COPY, BEFORE the big effort**: ① how much quality rises, measured · ② the price (machine hours · disk · query latency) · ③ whether the trade is worth it. Not worth it ⇒ **propose another, better way**, do not push on. It is the other side of one discipline: cutting without measuring loses quality, raising without measuring burns work for nothing.
      *A model done RIGHT, use it again:* before spending 43 hours to rebuild 768 dimensions, the trial `dims-test` embedded **ONCE** at 768 and then cut the **same series of numbers** at four levels (EmbeddingGemma is trained Matryoshka) — so the only difference is the number of dimensions, no other variable is mixed in. It gave the table `128/256/512/768` (`recall@1` 62/74/85/**91%**) in about 1 hour, and only then was it decided. One hour of measuring saved 43 hours on the wrong road.
    - **Disk is cheap and more can be bought; an answer missed because of poor recall cannot be bought back.**

- **No machine check yet:** measuring recall before cutting/raising a layer — NO hook reminds of it yet — open work
