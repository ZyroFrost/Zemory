---
id: Slot_178
name: features
version: 1
path: frontend/features/
checked: [Frontend_003_Frontend, Frontend_063_Pages, Frontend_061_Components, Frontend_066_Hooks, Frontend_067_Client, Backend_044_Modules]
from: _Store/02_STRUCTURE/_Slot/Frontend_178_Features @v1 #511ca1f470d1
---
# Frontend_178_Features features — the interface cut by feature

## Role

One folder per feature of a large interface (record · meetings · settings · billing): the screens, parts, hooks and client calls
that only that feature uses, kept together so one feature can be read, changed and removed as one folder (Bulletproof React's
`features/`). Used only once an app has several features with code of their own; a small app keeps the plain slots.

- Not `Frontend_063_Pages` · `Frontend_061_Components` · `Frontend_066_Hooks` · `Frontend_067_Client`: those stay the SHARED layer
  - what two features or more use, and the routes; this slot holds what one feature alone uses.
- Not `Backend_044_Modules` (packages of the server by domain): this is the interface, in the browser or the phone.

## Inside

```
frontend/features/
└── <feature>/          kebab-case name of the feature (record · meetings)
    ├── components/     the feature's own screens and parts
    ├── hooks/          its state and effects
    ├── client/         its calls to the app's API or a native plugin, wrapped in service classes
    └── index.ts        what the rest of the app may import from the feature - nothing else is imported from outside
```

- Kind of file: interface source (`.tsx` · `.ts` · `.vue` · `.css`). Never inside: shared parts, the app's routes, server code.

## Rules

- A feature imports from the shared slots and from another feature's `index.ts` only; never from inside another feature.
- Code two features use moves to the shared slot; it is never copied (`Rule_Gate_101_SmallCodeNoRepeat`).
- A route or page file stays thin: it places the feature's components.

## Example

A meeting app with a phone interface: `features/record/` (the recorder screen, the mic wave, `useRecorder`, `RecorderService`
wrapping the native plugin), `features/meetings/` (list, transcript, `MeetingRepository` that opens encrypted meetings),
`features/settings/`; `components/` keeps the shared `Icon`, `Empty`, `Badge`; `pages/` the three screens that place them.

## Check

- `zemory conform` accepts `frontend/features/<feature>/` in an app repo; a code folder no slot takes is red (`off-standard-dir`).
