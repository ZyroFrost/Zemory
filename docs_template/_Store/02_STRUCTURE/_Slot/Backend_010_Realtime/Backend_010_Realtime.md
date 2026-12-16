---
id: Slot_10
aka: 03-10
name: realtime
version: 5
path: backend/src/realtime/
---
# Backend_010_Realtime realtime — WebSocket / SSE

- Role: WebSocket / SSE — realtime push. Part of the INBOUND EDGE; a thin surface for WS that only wires into the domain.
- May hold / may not hold: Not here: business logic (→ `services/` or the domain).

## Check

- `zemory conform` accepts `backend/src/realtime/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
