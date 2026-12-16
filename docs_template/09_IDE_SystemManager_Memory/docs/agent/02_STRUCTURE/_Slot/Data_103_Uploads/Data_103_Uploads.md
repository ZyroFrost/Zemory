---
id: Slot_103
aka: 03-103
name: uploads
version: 5
path: data/uploads/
from: _Store/02_STRUCTURE/_Slot/Data_103_Uploads @v5 #de45a0bf93f2
---
# Data_103_Uploads uploads — bytes of uploaded files

- Role: Bytes of files users upload (runtime blobs); the code that manages them is in `storage/`, the metadata in `store/`.

## Check

- Lives under `data/`: `Data_094_Data` keeps every file of `data/` out of git (`slot-gate`).
- What goes inside, by the rules above, is judged by the owner.
