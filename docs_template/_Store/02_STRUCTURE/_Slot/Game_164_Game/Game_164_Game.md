---
id: Slot_164
name: game
version: 5
path: Game/<Game>/<GamePart>/
values: [Saves, Media, Guides, Builds]
scope: layout
---
# Game_164_Game game — what of the owner's games is not a program

## Role

`<data root>\Game\` is step 8 of the drive's question chain (`Struc_Disk_Data`): game saves, screen captures and clips of games,
collected game clips, game guides, the owner's own designs made for a game. Games themselves, launchers and game tools are
programs ⇒ `Software\Game\` (step 6). Game items are placed by purpose on purpose: a collected game clip is knowledge of playing,
so it is here, not in `Media\`.

## Inside — one folder per game, four parts in it

The first level is the game, and everything of that game sits in its folder, so one look at a game folder shows all it has.
Inside a game folder, a fixed list of four parts:

| part | holds | real example |
|---|---|---|
| `Saves\` | save files, or the save folder a game lets the owner choose | `Game\Hollow Knight\Saves\` |
| `Media\` | screen captures and clips of the owner's play, and game clips collected from others | `Game\Hollow Knight\Media\` |
| `Guides\` | knowledge of playing: guides, maps, build notes | `Game\Hollow Knight\Guides\` |
| `Builds\` | the owner's own designs for the game: pictures of a build, files of a design program, blueprints | `Game\Anno 1800\Builds\` |

```
Game\
├── Anno 1800\
│   ├── Builds\     city layouts (.png) · design files
│   └── Guides\     production chains
└── Hollow Knight\
    ├── Saves\
    └── Media\
```

## Rules

- A folder straight under `Game\` is one game; inside it only the four parts above, each one only when it holds something.
- Installed games, launcher libraries, mod managers, emulators, trainers ⇒ `Software\Game\<…>\`. One installed here before the
  standard is moved there the launcher's own way (Software_149 §Steps).
- `Builds\` holds what the owner made, not the program used to make it: the design program is in `Software\`.
- A screen recorder's capture folder that is still being sorted is that program's `Data\` (Software_149); a sorted game clip comes
  here.
- A video filmed of PEOPLE with a camera is a memory ⇒ `Memories\`, even when people are playing a game.
- Saves are originals that cannot be fetched again: back up the `Saves\` of every game when `Game\` lives only on a replaceable SSD.
- No loose file at the `Game\` level, at a game level or at a part level.

## Naming

A game's name as it is published: `Hollow Knight`. Parts exactly `Saves` · `Media` · `Guides` · `Builds`.

## Check

`zemory conform --layout <data root>` reds (`unknown-value`) any folder in a game folder that is not one of the four parts, and
(`loose-file`) a file straight in `Game\` or in a game folder.
