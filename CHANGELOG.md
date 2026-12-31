# Launcher Changes

## 1.0.0

The first public version. Based on the VODKA launcher, and made for Darner.

- The launcher's own name and version are at the top left. **Settings > Launcher > About** links to this project on GitHub.
- Each theme has a scene and colors of its own: a sunset over the bay, a neon street at night, and a day at the beach.
- **System > Check for Updates** also checks for what building from source needs (Git, Rust, the C++ build tools, free space and Darner's source), with a button to get whatever is missing.
- If WebView2 gets stuck while the launcher starts, the launcher clears it and starts again by itself.
- Building from source works in a folder with `&` in its name.
- **DLSS Unlocked on GitHub** opens the project the DLSS 5 file is downloaded from. It is on the DLSS 5 page, and in the question before the
  download.
- Windows' own programs are started by their full path, so a file with the same name in the play folder can't take their place. Names of backups,
  mods, versions and releases are checked more strictly.
- **Choose Game Folder** on Home, or **PLAY** on a first start, asks where the game is and makes `game-dir.txt` for you. The folder above or below
  the game's own works too. A `game-dir.txt` that is already there is never changed.
- **System > Release Notes** opens the notes in a panel over the window, with proper headings and lists instead of raw text. It works without
  checking for updates first.
- A game folder with letters such as é in its name works.
- An update from the launcher also brings the newest `launch.cmd` and `Play Darner.cmd`. A changed old one is kept as `.old`.
- If Microsoft's WebView2 hangs at the start, the launcher says so and ends, instead of staying invisible and keeping a new start from opening.
- When `darner.exe` is not there, Home, System and PLAY say so and open the page it comes from. Without Darner's source on the PC, System offers
  that page too, instead of a build that can't start.
- A message says what to do when `game-dir.txt` names a folder without the game.
- `tools\build.ps1` builds a launcher without the paths of the PC it is built on.

## 0.2.1

### New
- **Skip Intro Videos** is the first setting on the new **Game** page, with **Skip Start Screen** below it. It was hidden at the end of Display.
- The launcher minimizes when the game starts and comes back when you quit. **Settings > Launcher > Minimize While Playing** switches it off.

### Settings Pages
- Settings are sorted into pages by what they are about. New pages: Game, Camera, Controller and Experimental.
- Names say what a setting does. "Your copy > Find DLC" is now "Downloadable Content (DLC) > Use Installed DLC", for example.
- Names, choices, headings and buttons are in title case. The monitors are numbered, and languages are shown by their own names.
- Every experimental setting has the orange tag, and "(experimental)" is gone from the names.
- The game options of unknown effect are grouped: textures, shadows, water, lighting, detail and rendering.
- Search also finds a setting by the name it has in F1.

### Fixed
- Opening the launcher twice could bring another play folder's launcher to the front instead of its own.

## 0.2.0

### New Look
- Three themes, under **Settings > Launcher > Theme**: Sunset Strip, Midnight Neon and Poster.
- A **Home** page: your player, last save, picture preset, version and backups at a glance.
- Settings pages are a list on the left, each with the number of settings you changed.
- The page grows with the window. The moving background rests while the game runs and can be switched off.

### New
- **Get DLSS 5** (Settings > DLSS 5, and System): downloads the file Darner needs from the DLSS Unlocked project on GitHub (only its 192 MB of a
  745 MB archive), or copies it from a VODKA folder beside `Darner-play`. It is kept only if its SHA-256 is the one Darner itself checks for. The
  button shows how far it is and stops it.
- **Show changed**, **Reset page**, **Reset to default**, and **Undo** after a preset or a page reset.
- Every value opens a list of all its choices. Search marks what it found.
- Keyboard control: Ctrl+F or `/` searches, Q and E change the page, arrows select and change, R puts the default back.
- The player PLAY starts as can be picked beside PLAY.
- All backups and kept versions can be reached, not only the newest few.
- Opening the launcher twice brings the open one to the front.

### Fixed: Buttons
- **Get XeSS, Get DLSS, Get FSR** and **Zip logs** did nothing but show "is not recognized as an internal or external command".
- **PLAY** and the tools failed when the folder's name had an `&` or brackets.
- Several fast clicks on PLAY started several games.
- While a download or the driver check ran, the launcher said the game was running and locked PLAY and the settings.
- "Open the whole log" made a folder named `update-darner.log` when there was no log yet. "Open" also made folders at a wrong game path.
- "Check for updates" said nothing when used from Home, with or without a connection, and the window froze while it asked.
- Zip logs now says where the ZIP goes.

### Fixed: Your Files
- A settings file with one odd character in it, or saved by an editor in another encoding, was emptied at the next change. Its lines are kept now, and
  a file that can't be read is never written over. The same goes for the player list and the launcher's own settings.
- Restoring or importing saves went on even when the safety backup had failed. It stops now, and saves are only replaced once every file is copied.
- Restoring an empty backup folder deleted the saves. It is refused now.
- Two backups in the same second were mixed into one.
- Two presets clicked quickly were mixed, and fast clicks on settings could be lost.

### Fixed: Updates and Versions
- The launcher could lose sight of an update it had just started, and showed the log of the one before it.
- A second update without closing the launcher in between was reported as failed although it had worked.
- An update that was just installed was still offered.
- Roll back works when `darner.exe` is missing, leaves the working one when the copy fails, and waits for a running update.

### Fixed: Smaller Things
- Help texts in capitals read as sentences. Optional files no longer count as warnings on System.
- Vehicle auto-center was marked as changed when it was not.
- A save from two days ago could be called "Yesterday".
- On a PC with two graphics cards the stronger one is shown.
- Tab no longer reaches buttons behind an open dialog. F5, printing and the web page menu are off.
- If the launcher can't start, a message says why.
