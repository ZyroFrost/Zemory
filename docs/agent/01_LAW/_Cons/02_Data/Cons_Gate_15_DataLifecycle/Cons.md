---
frame: Cons_Gate_15_DataLifecycle
status: written
---
# The life of data

## Never deleted
Sessions and messages in GM — only by an explicit `zemory memory forget`, with a dry run and a backup (article 11).

## Append-only
The segments of the shared channel on Drive (article 16) · `05_CHANGES.md` · the daemon log (`Rule_Gate_71_LogNeverDeleted`).

## Cache
May be cached: model weights (downloaded at run time, never in git — article 2), the derived layers (FTS · vectors · graph). Never cached: share.key
outside the machine's `data/`, content that has not been redacted.

## How long kept
- Automatic backups of GM — the 2 newest (article 19).
- zemory's temporary folders — cleaned after 6 hours (the daemon's temp clean-up).
- A session's scratch folder — at most 5 files (`Rule_Gate_04_ScratchFiles`).
