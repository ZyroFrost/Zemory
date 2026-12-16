---
id: Slot_32
aka: 03-32
name: vault
version: 5
path: backend/src/vault/
from: _Store/02_STRUCTURE/_Slot/Backend_032_Vault @v5 #525b17066b97
---
# Backend_032_Vault vault — encryption + keys

- Role:
  - ENCRYPTION + KEYS: derive / encrypt / decrypt, the credential vault — the CODE lives here.
  - Encryption is a concern of its own: keys + encrypt/decrypt → `vault/` · DB at rest (SQLCipher) → `store/` · key/salt/bundle files → `_ConfigVault/certs/<repo>/` · bundles in transit → `vault/`.
  - Credentials/secrets as code live here; the real runtime secrets are in `.env`.
- May hold / may not hold: Not here: key/bundle FILES (→ `_ConfigVault/certs/<repo>/`).

## Check

- `zemory conform` accepts `backend/src/vault/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
