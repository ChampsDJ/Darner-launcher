# Changelog

## 1.0.0

The first public version. Based on the VODKA Launcher, and made for Darner.

### Play
- **PLAY** starts Darner with your settings, mods, and chosen player.
- **Choose Game Folder** asks where the game is and makes `game-dir.txt` for you. If that file is already there, the launcher leaves it alone.
- The launcher minimizes when the game starts and comes back when you quit. You can switch this off.
- The **Home** page shows your player, last save, picture preset, Darner version, and backups.

### Settings
- Darner's settings, sorted into pages by what they do, with a short explanation of each one.
- Picture presets, from Ultra Performance to Max.
- **Skip Intro Videos** and **Skip Start Screen**, at the top of the **Game** page.
- **Show Changed**, **Reset Page**, and **Undo**, plus a search that finds any setting by name.
- An orange tag marks every experimental setting.
- You can use the launcher with a mouse or just the keyboard.
- Settings files are changed one line at a time, so your own comments and lines stay as they are.

### Saves and Mods
- Several players, each with their own saves.
- Back up, restore, and import saves. The launcher always makes a backup before it replaces anything.
- Switch mods on and off without deleting them.

### Themes
- **Sunset Strip:** The sun going down over the bay.
- **Midnight Neon:** A street of neon hotels after the rain.
- **Poster:** A day at the beach.
- The background moves with your mouse, rests while you play, and can be switched off.

### System and Updates
- A health check for your game folder, graphics card, memory, page file, and optional files.
- **Get DLSS**, **Get XeSS**, and **Get DLSS 5** fetch the optional files. The DLSS 5 file comes from [DLSS Unlocked](https://github.com/ShyVortex/dlss-unlocked), and is only kept if its SHA-256 is the one Darner checks for.
- **Check for Updates** finds Darner's newest release, and **Release Notes** shows what's new in it.
- The launcher updates itself. A **Launcher Update** button at the top right shows when a new version is out, and **Update Launcher and Restart** downloads it, checks its SHA-256, and puts it in place. The check at startup can be switched off.
- The launcher can build Darner from source. It checks for Git, Rust, the C++ build tools, free space, and Darner's source, and has a button to get whatever is missing.
- **Roll Back** brings back an earlier `darner.exe`.
- The launcher and Darner keep their files in the launcher's own folder, not in AppData.
