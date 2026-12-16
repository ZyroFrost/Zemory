---
id: Slot_176
name: mobile
version: 3
path: frontend/mobile/
checked: [Frontend_003_Frontend, Frontend_173_Shell, Frontend_063_Pages, Frontend_178_Features]
from: _Store/02_STRUCTURE/_Slot/Frontend_176_Mobile @v3 #fc1d1a585817
---
# Frontend_176_Mobile mobile — the native phone project of the app

## Role

The native project that puts the app on a phone (Android with Gradle, iOS with Xcode), one folder per platform. It comes in two
kinds (skill `app-mobile` §1 says which to choose):

- **Thin shell**: it shows the app's OWN pages, served by the app, in a web view, and adds only what a phone needs and a web page
  cannot do - the device lock, background work, notifications, the network client that reaches the app from outside.
- **Bundled interface**: the same interface source of `frontend/`, built through its own entry (`frontend/phone/index.html`) into
  the package, so the phone works with no network; it calls the app's API. The screens are still pages of the interface - the
  native project only carries the built copy and the native parts.

- Not `Frontend_003_Frontend` (the interface itself): the native project holds no pages of its own that repeat the interface; a
  screen the phone needs is a page of the interface (`Frontend_063_Pages`, or a feature of `Frontend_178_Features`).
- Not `Frontend_173_Shell` (the frame every app of a system wears): that one is web code shared by the apps of a system; this one
  is a native project of one app.

## Inside

```
frontend/mobile/
└── <platform>/        android/ · ios/ — the platform's own project layout (Gradle · Xcode) inside, untouched
    ├── core/          the client the app's phone code shares (network, pairing, protocol) - testable off the phone
    └── app/           the platform app; its source package is cut in layers (Google's Guide to app architecture):
        └── …/<package>/
            ├── bridge/    plugins the interface calls - thin: read the call, use a service or repository, answer
            ├── service/   background work the platform runs (a foreground recorder, a sync job)
            ├── data/      repositories (one per kind of data) and their sources (one class per source: network, keystore, file)
            └── ui/        activities, notifications, deep links
```

- Kind of file: the platform's sources and build files (`.kt` · `.java` · `.swift` · `build.gradle(.kts)` · `*.xcodeproj`), and
  the small script that joins the native project to the interface.
- Never tracked: build output, the build tool's caches, the built interface copied in (`<platform>/app/src/main/assets/public`), the local SDK path
  file, signing keys - the platform folder's own `.gitignore` keeps them out. Never inside: the interface's source pages.
- Points at no child slot: inside a platform folder the platform's convention rules; the four layers above are its package
  folders.

## Rules

- One interface: a thin shell shows the pages the app serves; a bundled interface builds the same `frontend/` source. A screen
  built natively must say why a page cannot do it (device lock, picker, notification).
- The interface reaches native code only through service classes of its client (skill `app-mobile` §2); a plugin class stays
  thin, and each source file stays under the cap of `Rule_Gate_101_SmallCodeNoRepeat`.
- The image build never takes this folder (`.dockerignore`): its build caches change while a build runs.
- A phone never holds a key that opens the whole data of the app; it is paired with a token of its own that the app can revoke.

## Example

The app `Zemory` keeps its phone shell in `frontend/mobile/android/`: `core/` is plain Kotlin (pairing code, relay client, TLS,
the mail-only link) and runs on a desktop JVM against a real daemon; `app/` locks behind the device lock and shows the
daemon's own interface in a web view.

A bundled interface: a meeting app records with no network, so `frontend/phone/index.html` builds its phone screens (pages of
`frontend/`) into `frontend/mobile/android/` through Capacitor; `bridge/` holds the recorder plugin, `service/` the foreground
recorder, `data/` the sign-in session kept under the Android Keystore and the client of the company host.

## Check

- `zemory conform` accepts `frontend/mobile/<platform>/` in an app repo; a phone project anywhere else in the tree is off the
  standard (`off-standard-dir`).
