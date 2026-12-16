---
id: Slot_51
aka: 03-51
name: infra
version: 4
path: backend/infra/
from: _Store/02_STRUCTURE/_Slot/Backend_051_Infra @v4 #2e07998d1cd9
---
# Backend_051_Infra infra — IaC

- Vai trò: IaC: k8s / helm / terraform / ansible + config app tự quản (prometheus).

## Check

- `zemory conform` accepts `backend/infra/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
