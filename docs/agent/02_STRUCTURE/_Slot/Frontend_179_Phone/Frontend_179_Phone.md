---
id: Slot_179
name: phone
version: 1
path: frontend/phone/
checked: [Frontend_003_Frontend, Frontend_176_Mobile, Frontend_063_Pages, Frontend_072_Public]
from: _Store/02_STRUCTURE/_Slot/Frontend_179_Phone @v1 #afb9410f2cac
---
# Frontend_179_Phone phone — the entry of the bundled phone interface

## Role

The entry of the interface a phone app carries inside its package (skill `app-mobile` §1, the bundled kind): the page the native
web view opens first and the few lines that mount the app's phone screen. Its own Vite config builds it into `dist-phone/`, which
the native project copies in. Everything it shows is the app's own source: the screens stay pages of `frontend/`.

- Not `Frontend_003_Frontend` (the interface and its web entry): this is a second entry, for the phone package, beside the web one.
- Not `Frontend_176_Mobile` (the native project): the native project only receives the built copy; it holds no interface source.
- Not `Frontend_063_Pages`: the screens live there; this folder holds no screen.
- Not `Frontend_072_Public`: those files are served as they are; this entry is built.

## Inside

```
frontend/phone/
├── index.html      the page the web view opens; it loads main.tsx
└── main.tsx        mounts the phone app's root page and its stylesheet - nothing else
```

- Kind of file: one HTML page and one small entry module. Never inside: screens, parts, styles, services (they live in the
  shared slots), build output (`dist-phone/`).

## Rules

- The entry stays a few lines: anything more belongs to a page, a component or a service of the shared slots.
- The phone build has its own config (`vite.phone.config.ts`); a browser mock mode of it serves the same screens with a fake phone,
  and the package build carries no mock code.

## Example

A meeting app records with no network: `frontend/phone/index.html` and `main.tsx` mount `pages/PhoneApp.tsx`; `npm run
build:phone` builds them into `dist-phone/`, and Capacitor copies that into `frontend/mobile/android/`.

## Check

- `zemory conform` accepts `frontend/phone/` in an app repo; a code folder no slot takes is red (`off-standard-dir`).
