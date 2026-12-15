---
id: Skill_App_Mobile
name: app-mobile
version: 6
type: process
checked: [Skill_App_Base, Skill_App_Screens, Skill_App_Release, Skill_App_ShellUse, Skill_App_Report]
description: Build a phone app of an app repo (Android first, iOS the same way) - choose between a thin native shell over the app's served pages and a bundled interface that works with no network, lay out its code (screens in pages, reused parts in components, state in hooks, device and server calls in service classes, native code in bridge / service / data / ui layers), sign in through the system browser with PKCE, keep data on the phone locked by the platform keystore with an offline queue, call only the pinned host, ask permissions at the moment of use, follow the phone screen rules, check the screens in a browser mock and on a real phone, and release one APK per chip with the version raised. Use when building, porting, checking or releasing a phone app, or touching its native project. Vietnamese triggers - "app mobile", "app điện thoại", "app android", "app ios", "apk", "capacitor", "đóng gói apk", "lên android".
from: _Store/03_SKILLS/Skill_App_Mobile @v6 #807b8b561875
---

# app-mobile — a phone app of an app repo

> Carries out `Rule_Gate_101_SmallCodeNoRepeat` for phone code; its screens follow skill `app-screens`. The slot of the
> native project is `Frontend_176_Mobile`; a large interface is cut by feature in `Frontend_178_Features`. Sources weighed:
> Google's Guide to app architecture, Bulletproof React's project structure, Capacitor's code abstraction patterns.

## 1. Choose the kind first

| Kind | What the phone shows | Choose when |
|---|---|---|
| Thin shell | The app's own pages, served by the app, in a web view; native adds only what a page cannot do | The phone is used where the app is reachable, and the pages already serve a phone |
| Bundled interface | The app's interface built into the package (Capacitor `webDir`), calling the app's API | The phone must work with no network (record, capture, queue) or the phone needs screens the web pages do not have |

- Either way there is one interface: a phone screen is a page of `frontend/`, never a second copy in the native project.
- Write the choice and its reason in the repo's plan before the first screen.

## 2. Where the code goes

```
frontend/
├── phone/                  the bundled interface's entry: index.html + main.tsx (Frontend_179_Phone; own Vite config, output dist-phone/)
├── src/  (slot folders)    pages/ components/ hooks/ client/ util/ locales/ styles/ - phone screens are pages here, files straight in each slot (no sub-folder per platform)
├── features/<name>/        only once the app has many features (Frontend_178_Features): components/ hooks/ client/ of one feature
└── mobile/<platform>/      the native project (Frontend_176_Mobile)
    └── app/src/main/java/<package>/
        ├── bridge/         the plugins the interface calls (one class per plugin, thin: parse, call, answer)
        ├── service/        background work the platform runs (a foreground recorder, a sync job)
        ├── data/           repositories (one per kind of data) and their sources (one class per source: network, keystore, file)
        └── ui/             activities, notifications, deep-link handling
```

- The interface never calls a native plugin directly: one class in `client/` wraps it (`NativeBridge`, `RecorderService`,
  `UploadQueue`), keeps its state inside and exposes methods; a screen calls the class through a hook.
- Screens are small function components (React) or the framework's own unit; every file stays under the cap of
  `Rule_Gate_101_SmallCodeNoRepeat`, and code used twice is one function.
- Strings a person reads sit in `locales/`; error codes from native and server are turned into sentences in one place.

## 3. Sign-in, data and network

1. Sign-in opens the system browser (Custom Tab, ASWebAuthenticationSession) with a PKCE challenge and comes back on the app's
   own scheme (`<app>://signin?code=`); the app trades code + verifier for its session (RFC 8252). Never a login form in a web
   view, never the web app's own page.
2. The session and every key the app keeps are locked by the platform keystore (Android Keystore, iOS Keychain); nothing secret
   is in the package or in plain files.
3. Work done with no network is queued, encrypted at rest, and sent when the network and the session are back; reopening the app
   resumes what was running.
4. The app calls only its pinned host (`network_security_config.xml`, cleartext off); a wrong network says so in words.
5. Sensitive screens keep out of screenshots and the task switcher (`FLAG_SECURE`), except in a debug build on an emulator.

## 4. Permissions and background work

- Ask a permission at the moment it is needed, with one sentence of why; a refusal leaves a way to the system setting.
- Work that must go on with the screen off runs in a foreground service of the right type, with its notification.

## 5. Screens

- The phone sizes of `Skill_App_Screens` (P1 · P4); no sideways scroll; content inside the safe area
  (`env(safe-area-inset-*)`); touch targets at least 48 dp; light and dark from the phone's setting; motion stops only by the app's own
  Effects switch, never because the phone asks for reduced motion (skill app-glass).
- Colours come from tokens (`Rule_Gate_77_ColoursFromTheme`); a bundled interface with no frame defines its own tokens once.
- One primary action per screen at the thumb (record, stop, send); the state of the network and of the work is always visible.

## 6. Checking

1. A browser mock of the phone: a web implementation of the native plugins, loaded only in a `mock` build mode (never in the
   package), with real data shapes (real ciphertext when the app encrypts). It serves every screen in a browser.
2. A browser check takes the screens at the phone sizes, light and dark: no sideways scroll, no console error.
3. The release package is checked to carry no mock code (search the built bundle inside the APK).
4. An emulator on the work PC runs only with the requester's word: it is heavy and has frozen a work PC before.
5. Final acceptance on a real phone: install, sign-in, the main flow end to end, background and screen-off behaviour.
6. Web and phone carry the same features (feature parity). Every control of a feature carries `data-feature="<id>"`. One list,
   `frontend/config/features.json`, names every feature id; a feature kept on one side on purpose sits under `pending` with its
   reason. A test in the repo's `npm test` follows the imports from each entry (`src/main.tsx` for the web, `phone/main.tsx` for
   the phone). It goes red when a listed feature has no marked control on one side, or when a marked id is not in the list. A
   new feature is added to the list and marked on both sides in the same commit.

## 7. Release

- Every build raises the version: `package.json` version and the native `versionCode` / `versionName` together (skill
  `app-release`).
- One package per chip (ABI splits: arm64-v8a for phones; armeabi-v7a, x86_64 only when asked).
- Signing keys never enter git; they live in the config vault and are passed at build time.
- A build is handed over as `<app>-<version>.apk` in the agreed folder: the newest in `Latest/`, older ones moved to `Old/`, one
  file per version; the ledger names the version and what changed.

## Implements · Thi hành luật
- `Rule_Gate_101_SmallCodeNoRepeat` — phone code cut into small files, services as classes · mã điện thoại cắt nhỏ, service là class
