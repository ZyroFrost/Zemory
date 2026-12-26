---
id: Slot_51
aka: 03-51
name: infra
version: 5
path: backend/infra/
from: _Store/02_STRUCTURE/_Slot/Backend_051_Infra @v5 #6ae354201089
---
# Backend_051_Infra infra — IaC

- Role: IaC: k8s / helm / terraform / ansible + the config of apps we run ourselves (prometheus).

## Check

- `zemory conform` accepts `backend/infra/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
