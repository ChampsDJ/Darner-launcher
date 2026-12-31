<h1 align="center"><img src="images/banner.svg" alt="Darner Launcher v1.0" width="880"></h1>

<p align="center"><b>Settings, Saves, Mods, and PLAY, All in One Place</b></p>

A neon launcher for [Darner](https://git.gtahub.st/TrustNo1/Darner). Change your settings before you play, keep your saves backed up, switch mods on and off, and press PLAY.

![The Home page: a sunset over a city skyline, with the PLAY button at the bottom right](images/home.png)

> **No game files are provided.** They aren't in this repository or its downloads, and the launcher doesn't fetch them. You need your own legal copy of the game.

This is a fan-made project. It isn't made or supported by Darner's developers, and it has no connection to the game's developer or publisher.

## Download and Set Up

You need 64-bit Windows and Microsoft's WebView2, which comes with Windows 11.

1. Make a new folder, such as `D:\Games\Darner-play`. Don't use the game's own folder.
2. Download the launcher's ZIP from the [latest release](https://github.com/ChampsDJ/Darner-launcher/releases/latest) and extract it there.
3. Download `darner.exe` from [Darner's releases](https://git.gtahub.st/TrustNo1/Darner/releases) and put it next to `darner-launcher.exe`. The launcher can also [build it for you](#building-darner-from-source).
4. Start `darner-launcher.exe`, click **Choose Game Folder**, and pick the folder that holds `game_scarlett_master.exe`. You only do this once.
5. If you have an NVIDIA RTX card, open **System** and click **Get DLSS**.
6. Press **PLAY**. The first start takes a while because Darner has to prepare its shaders.

The launcher isn't signed, so Windows may warn you the first time you open it. Each release lists the SHA-256 of its files if you want to check your download.

Settings, saves, shader cache, and logs all stay in the folder you made. The launcher only reads the game's folder. To uninstall, delete your folder, but copy `data` and `saves-backups` somewhere safe first if you want to keep your saves.

### Updating

- **The launcher:** When a new version is out, a **Launcher Update** button shows up at the top right. Click it to read what's new, then click **Update Launcher and Restart**. This updates only the launcher, not Darner or the game.
  - Your settings and saves stay put, and the old launcher is kept as `darner-launcher.exe.old`.
  - The download is only used if its SHA-256 matches the one GitHub lists.
  - You can also close the launcher and extract the new ZIP over the old files yourself.
- **Darner:** **System > Check for Updates** tells you when a new version is out. Replace `darner.exe` with the new one, or [build it from source](#building-darner-from-source).

### What It Connects To

The launcher itself has no accounts, ads, or tracking. It goes online for these things only:

- **At startup:** It asks GitHub for the launcher's newest version. To stop that, turn off **Settings > Launcher > Look for Launcher Updates**.
- **When you click a button:** Checking for updates, getting DLSS, XeSS, or DLSS 5, getting build tools, and building Darner all use the internet.

Darner and Microsoft's WebView2, which draws the window, are separate programs with their own rules.

### If Something Goes Wrong

- **The launcher's window doesn't open:** Install Microsoft's [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), then start it again.
- **The game doesn't start, or crashes:** Open **System** and look at **Health**. For a bug report to Darner, click **Zip Logs for a Report**. The ZIP is saved beside your Darner folder. Look through it before you post it.
- **A launcher update went badly:** Close the launcher, delete `darner-launcher.exe`, and rename `darner-launcher.exe.old` to `darner-launcher.exe`.
- **Something in the launcher is broken:** [Open an issue here](https://github.com/ChampsDJ/Darner-launcher/issues). Please don't report launcher problems to Darner's or VODKA's developers.

## Settings

Nearly everything in Darner's in-game F1 menu is here, sorted into 14 pages, along with some switches F1 doesn't have.

![The Settings page: pages on the left, graphics settings in the middle, and a description on the right](images/settings.png)

- Point at a setting to see what it does.
- A colored dot marks anything you've changed. **Show Changed** lists it all in one place.
- Search with **Find a Setting**, or press Ctrl+F.
- **Undo** takes back a preset or a page reset.
- An orange **Experimental** tag means Darner itself calls that setting a test.
- The keyboard works too: Q and E change the page, the arrow keys pick and change a setting, and R puts its default back.

A few settings, such as key bindings, only work inside the game. Those are listed as "Set in F1." You can't change settings in the launcher while the game is running, because F1 would overwrite them. Use F1 while you play.

## Saves and Mods

![The Saves page: players, their saves, and backups](images/saves.png)

- **Players:** You can have up to eight, each with their own saves. Double-click a player to rename them.
- **Backups:** One click backs up every player. Restoring a backup saves a copy of what you have first.
- **Import:** This copies saves from a VODKA folder next to your Darner folder.
- **Mods:** Put `.asi` or `.dll` mods in the `mods` folder, then switch them on or off on the Mods page.

## Themes

Pick one under **Settings > Launcher > Theme**. You can also stop the background from moving, and choose whether the launcher minimizes while you play.

| Sunset Strip | Midnight Neon | Poster |
| --- | --- | --- |
| ![The Sunset Strip theme](images/theme-sunset.png) | ![The Midnight Neon theme](images/theme-midnight.png) | ![The Poster theme](images/theme-poster.png) |

## Where the DLSS 5 File Comes From

DLSS 5 needs a file called `nvngx_dlssnr.dll`. The **Get DLSS 5** button downloads it from someone else's project: [DLSS Unlocked](https://github.com/ShyVortex/dlss-unlocked) by ShyVortex, release [NR-v0.10.11](https://github.com/ShyVortex/dlss-unlocked/releases/tag/NR-v0.10.11). Please look at the project before you use the button. The **DLSS Unlocked on GitHub** button next to it takes you there.

- It's NVIDIA's file, changed by the openNR project to run on every RTX card, so it no longer has NVIDIA's signature.
- It isn't included with the launcher. Nothing downloads until you click the button and say yes.
- The launcher only keeps the file if its SHA-256 matches the one Darner checks for.
- If you have a VODKA folder with the same file next to your Darner folder, the launcher copies that one instead.
- Everything except DLSS 5 works without it.

This launcher has no connection to DLSS Unlocked, openNR, or NVIDIA.

## Building Darner from Source

This part is optional. The launcher can build each new Darner release from its source code, and it helps you get everything the build needs.

Open **System** and click **Check for Updates**. The **Build Tools** list shows what's ready and what's missing, with a button to get each one:

| What | Where It Comes From |
| --- | --- |
| Git | [Git for Windows](https://git-scm.com/downloads/win) |
| Rust | [rustup](https://rustup.rs) |
| C++ Build Tools | [Microsoft's Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/), with the Windows SDK |
| Darner's Source | [Darner](https://git.gtahub.st/TrustNo1/Darner), with this launcher's source inside it |

You also need about 12 GB of free space for the first build. Nothing installs until you click a button and say yes. The tools install through winget, Windows' package manager. If you don't have winget, the button opens the download page instead.

When everything is ready, click **Build and Install**. It takes about 15 minutes on a fast PC and longer on a slower one, and you can watch the build as it runs. The script:

1. Gets the release's source code.
2. Downloads the official `darner.exe` and checks it against the SHA-256 in the release notes. The build needs the prepared shader list from that file.
3. Builds Darner, then rebuilds the launcher with the new version's settings.
4. Keeps your old `darner.exe`, so **Roll Back** can bring it back.

If the build fails, your `darner.exe` stays as it was, and the log shows what went wrong.

The build also brings the launcher's own source up to its newest release, and it never replaces your launcher with an older one.

The launcher puts the source in a folder named `Darner` next to your Darner folder, or `Darner-source` if that name is taken. If your source is somewhere else, set `"repo"` to its folder in `launcher-config.json`.

## Building the Launcher

You need Rust with Visual Studio's C++ build tools. The interface is plain HTML, CSS, and JavaScript, so you don't need Node.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\build.ps1
```

The result is `src-tauri\target\release\darner-launcher.exe`, without any paths from your PC in it. To run the unit tests, use `cargo test --release` in `src-tauri`.

Before a release, the [Proof workflow](.github/workflows/proof.yml) tests the ZIP on fresh Windows machines at GitHub. It goes through settings, saves, and mods, has the launcher update itself, and builds Darner from source on a machine without the build tools. There's no game or RTX card there, so PLAY runs a small stand-in program.

| Folder | What's in It |
| --- | --- |
| `src` | The interface, plus `catalog.json`, the list of settings |
| `src-tauri` | The program behind it, made with Tauri 2 |
| `kit` | The scripts that start Darner |
| `tools` | The scripts that build, pack, and update |
| `catalog-gen` | Makes `catalog.json` from Darner's source code |
| `tests` | The start-to-finish test |

## Credits

- **VODKA Launcher**, by skuza and the VODKA contributors: This launcher is based on it.
- **[Darner](https://git.gtahub.st/TrustNo1/Darner)**, by TrustNo1 and its contributors: This is what the launcher runs. The setting names, their descriptions, and the dragonfly icon come from Darner too.

Thank you to everyone who worked on both. Neither project is responsible for this launcher.

## License

[GPL-3.0-or-later](LICENSE), the same as Darner and VODKA. The headline font is Archivo, under the [SIL Open Font License](src/archivo-OFL.txt).

See the [changelog](CHANGELOG.md) for what each version does.
