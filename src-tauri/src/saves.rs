//! Player profiles, their save slots, backups, and bringing saves over from the VODKA kits.
//!
//! Darner's layout (`player/profiles.rs`): the first profile ("main") plays from the title's data folder itself; the others from
//! `profiles\<id>`. `profiles.txt` lists them as `id<TAB>colour<TAB>name` lines. Each profile's saves are
//! `saves\0009000000000001\<container>\<NAME>~<hash>\v<N>\...` with its `storage` beside them. `settings.ini` and `menu_style.ini` are shared.
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

pub const MAIN: &str = "main";
const MOST: usize = 8;
const NAME_CHARS: usize = 16;
const COLOURS: u8 = 8;

#[derive(Serialize, Clone)]
pub struct Profile {
    pub id: String,
    pub colour: u8,
    pub name: String,
    pub folder: String,
    pub slots: Vec<Slot>,
}

#[derive(Serialize, Clone)]
pub struct Slot {
    pub name: String,
    pub version: u64,
    /// Seconds since 1970 of the newest version's change.
    pub changed: u64,
}

fn clean_name(raw: &str) -> Option<String> {
    let name: String = raw.chars().filter(|c| !c.is_control()).collect();
    let name: String = name.trim().chars().take(NAME_CHARS).collect();
    let name = name.trim().to_owned();
    (!name.is_empty()).then_some(name)
}

fn valid_id(id: &str) -> bool {
    id == MAIN || (id.len() <= 4 && id.strip_prefix('p').is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())))
}

/// The list as Darner reads it: the first profile always there, first.
pub fn list(data: &Path) -> Vec<(String, u8, String)> {
    let text = crate::files::read_text(&data.join("profiles.txt"));
    let mut out: Vec<(String, u8, String)> = Vec::new();
    for line in text.trim_start_matches('\u{feff}').lines() {
        let mut parts = line.splitn(3, '\t');
        let (Some(id), Some(colour), Some(name)) = (parts.next(), parts.next(), parts.next()) else { continue };
        let id = id.trim();
        if !valid_id(id) || out.iter().any(|p| p.0 == id) || out.len() >= MOST {
            continue;
        }
        let Some(name) = clean_name(name) else { continue };
        out.push((id.to_owned(), colour.trim().parse::<u8>().unwrap_or(0) % COLOURS, name));
    }
    match out.iter().position(|p| p.0 == MAIN) {
        Some(0) => {}
        Some(at) => {
            let main = out.remove(at);
            out.insert(0, main);
        }
        None => out.insert(0, (MAIN.to_owned(), 0, "Player 1".to_owned())),
    }
    out
}

fn save_list(data: &Path, profiles: &[(String, u8, String)]) -> Result<(), String> {
    let text: String = profiles.iter().map(|(id, c, n)| format!("{id}\t{c}\t{n}\n")).collect();
    let file = data.join("profiles.txt");
    crate::files::read_for_change(&file)?;
    crate::files::save_atomic(&file, &text)
}

pub fn folder(data: &Path, id: &str) -> PathBuf {
    if id == MAIN { data.to_path_buf() } else { data.join("profiles").join(id) }
}

pub fn profiles(data: &Path) -> Vec<Profile> {
    list(data)
        .into_iter()
        .map(|(id, colour, name)| {
            let f = folder(data, &id);
            Profile { slots: slots(&f), folder: f.to_string_lossy().into_owned(), id, colour, name }
        })
        .collect()
}

fn secs(t: SystemTime) -> u64 {
    t.duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// The save slots of a profile's folder, newest change first.
pub fn slots(profile: &Path) -> Vec<Slot> {
    let mut out = Vec::new();
    let Ok(users) = std::fs::read_dir(profile.join("saves")) else { return out };
    for user in users.flatten() {
        let Ok(containers) = std::fs::read_dir(user.path()) else { continue };
        for container in containers.flatten() {
            let Ok(blobs) = std::fs::read_dir(container.path()) else { continue };
            for blob in blobs.flatten() {
                let file_name = blob.file_name().to_string_lossy().into_owned();
                let name = file_name.split('~').next().unwrap_or(&file_name).to_owned();
                let Ok(versions) = std::fs::read_dir(blob.path()) else { continue };
                let newest = versions
                    .flatten()
                    .filter_map(|v| {
                        let n: u64 = v.file_name().to_string_lossy().strip_prefix('v')?.parse().ok()?;
                        Some((n, v.path()))
                    })
                    .max_by_key(|(n, _)| *n);
                if let Some((version, path)) = newest {
                    let changed = newest_change(&path);
                    out.push(Slot { name, version, changed });
                }
            }
        }
    }
    out.sort_by(|a, b| b.changed.cmp(&a.changed));
    out
}

/// When the save was written: its files' time (which a copy keeps), not the folder's (which a copy, backup or import makes new).
fn newest_change(dir: &Path) -> u64 {
    let files = std::fs::read_dir(dir)
        .map(|rd| rd.flatten().filter(|e| e.path().is_file()).filter_map(|e| e.metadata().ok()?.modified().ok().map(secs)).max().unwrap_or(0))
        .unwrap_or(0);
    if files > 0 { files } else { std::fs::metadata(dir).and_then(|m| m.modified()).map(secs).unwrap_or(0) }
}

/// A new profile, named "Player N" with the next colour, as Darner's own "Add a profile" makes it.
pub fn add(data: &Path) -> Result<(), String> {
    let mut profiles = list(data);
    if profiles.len() >= MOST {
        return Err(format!("There can be at most {MOST} players."));
    }
    let n = (2..).find(|n| !profiles.iter().any(|p| p.0 == format!("p{n}"))).unwrap_or(2);
    let taken = |name: &str| profiles.iter().any(|p| p.2.eq_ignore_ascii_case(name));
    let name = (n..).map(|k| format!("Player {k}")).find(|name| !taken(name)).unwrap_or_default();
    let colour = (0..COLOURS).find(|c| !profiles.iter().any(|p| p.1 == *c)).unwrap_or(0);
    profiles.push((format!("p{n}"), colour, name));
    save_list(data, &profiles)
}

pub fn rename(data: &Path, id: &str, name: &str) -> Result<(), String> {
    let mut profiles = list(data);
    let name = clean_name(name).ok_or("A name is needed.")?;
    let p = profiles.iter_mut().find(|p| p.0 == id).ok_or("There is no such player.")?;
    p.2 = name;
    save_list(data, &profiles)
}

// ---- Copies ----------------------------------------------------------------------------------------------------------------------------------

pub fn copy_dir(from: &Path, to: &Path) -> std::io::Result<u64> {
    std::fs::create_dir_all(to)?;
    let mut n = 0;
    for e in std::fs::read_dir(from)? {
        let e = e?;
        let target = to.join(e.file_name());
        if e.file_type()?.is_dir() {
            n += copy_dir(&e.path(), &target)?;
        } else {
            std::fs::copy(e.path(), &target)?;
            n += 1;
        }
    }
    Ok(n)
}

pub fn stamp() -> String {
    use windows::Win32::System::SystemInformation::GetLocalTime;
    // SAFETY: fills a plain structure.
    let t = unsafe { GetLocalTime() };
    format!("{:04}-{:02}-{:02}_{:02}{:02}{:02}", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond)
}

/// Copies every profile's `saves` and `storage`, and the profile list, into `backups\<date_time>\`. Returns the backup's folder, or none if there
/// is nothing to back up yet. A backup that could not be made whole is taken away again and is an error.
pub fn backup(data: &Path, backups: &Path, why: &str) -> Result<Option<PathBuf>, String> {
    let name = format!("{}{}", stamp(), if why.is_empty() { String::new() } else { format!("_{why}") });
    std::fs::create_dir_all(backups).map_err(|e| format!("No backup could be made in {}: {e}", backups.display()))?;
    // (Two in the same second get a folder each.)
    let mut dir = backups.join(&name);
    let mut n = 2;
    while let Err(e) = std::fs::create_dir(&dir) {
        if e.kind() != std::io::ErrorKind::AlreadyExists || n > 99 {
            return Err(format!("No backup could be made in {}: {e}", backups.display()));
        }
        dir = backups.join(format!("{name}_{n}"));
        n += 1;
    }
    match fill_backup(data, &dir) {
        Ok(0) => {
            let _ = std::fs::remove_dir_all(&dir);
            Ok(None)
        }
        Ok(_) => Ok(Some(dir)),
        Err(e) => {
            let _ = std::fs::remove_dir_all(&dir);
            Err(format!("The backup could not be made: {e}"))
        }
    }
}

fn fill_backup(data: &Path, dir: &Path) -> Result<u64, String> {
    let mut copied = 0;
    for (id, _, _) in list(data) {
        let from = folder(data, &id);
        for part in ["saves", "storage"] {
            let src = from.join(part);
            if src.is_dir() {
                copied += copy_dir(&src, &folder(dir, &id).join(part)).map_err(|e| format!("{}: {e}", src.display()))?;
            }
        }
    }
    let list_file = data.join("profiles.txt");
    if list_file.is_file() {
        std::fs::copy(&list_file, dir.join("profiles.txt")).map_err(|e| e.to_string())?;
        copied += 1;
    }
    Ok(copied)
}

/// Puts each folder (or nothing, where it is not there) in the place of another. All are copied beside their places first, so a disk that is full
/// or a file that can't be read leaves everything as it was.
fn replace_all(pairs: &[(PathBuf, PathBuf)]) -> Result<(), String> {
    let beside = |dst: &Path, end: &str| dst.with_extension(end);
    let clear = |end: &str| {
        for (_, dst) in pairs {
            let _ = std::fs::remove_dir_all(beside(dst, end));
        }
    };
    clear("launcher-new");
    clear("launcher-old");
    for (src, dst) in pairs {
        if src.is_dir()
            && let Err(e) = copy_dir(src, &beside(dst, "launcher-new"))
        {
            clear("launcher-new");
            return Err(format!("{} could not be copied, so nothing was changed: {e}", src.display()));
        }
    }
    for (at, (_, dst)) in pairs.iter().enumerate() {
        let (new, old) = (beside(dst, "launcher-new"), beside(dst, "launcher-old"));
        let moved = (if dst.exists() { std::fs::rename(dst, &old) } else { Ok(()) }).and_then(|()| if new.exists() { std::fs::rename(&new, dst) } else { Ok(()) });
        if let Err(e) = moved {
            // Back as it was: this one and those before it.
            for (_, dst) in pairs[..=at].iter().rev() {
                let old = beside(dst, "launcher-old");
                if old.exists() {
                    let _ = std::fs::remove_dir_all(dst);
                    let _ = std::fs::rename(&old, dst);
                }
            }
            clear("launcher-new");
            return Err(format!("{} is in use, so nothing was changed: {e}", dst.display()));
        }
    }
    clear("launcher-old");
    Ok(())
}

#[derive(Serialize)]
pub struct Backup {
    pub name: String,
    pub path: String,
    pub files: u64,
}

pub fn backups(dir: &Path) -> Vec<Backup> {
    let mut out: Vec<Backup> = std::fs::read_dir(dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().is_dir())
                .map(|e| Backup { name: e.file_name().to_string_lossy().into_owned(), path: e.path().to_string_lossy().into_owned(), files: count(&e.path()) })
                .collect()
        })
        .unwrap_or_default();
    out.sort_by(|a, b| b.name.cmp(&a.name));
    out
}

fn count(dir: &Path) -> u64 {
    std::fs::read_dir(dir)
        .map(|rd| rd.flatten().map(|e| if e.path().is_dir() { count(&e.path()) } else { 1 }).sum())
        .unwrap_or(0)
}

/// Replaces a profile's `saves` and `storage` with another kit's (VODKA's layout is the same). A backup of every profile is made first.
pub fn import(data: &Path, backups: &Path, from_title_data: &Path, into: &str, label: &str) -> Result<String, String> {
    let src_saves = from_title_data.join("saves");
    if !src_saves.is_dir() {
        return Err(format!("{} has no saves.", from_title_data.display()));
    }
    if !list(data).iter().any(|p| p.0 == into) {
        return Err("There is no such player.".into());
    }
    let made = backup(data, backups, &format!("before-import-from-{label}"))?;
    let target = folder(data, into);
    replace_all(&["saves", "storage"].map(|part| (from_title_data.join(part), target.join(part))))?;
    Ok(match made {
        Some(b) => format!("Saves copied from {label}. Your earlier saves are in {}.", b.display()),
        None => format!("Saves copied from {label}."),
    })
}

/// Puts a backup back: every profile's `saves` and `storage` in it replace the current ones (a backup of those is made first).
pub fn restore(data: &Path, backups: &Path, name: &str) -> Result<String, String> {
    if !crate::one_name(name) {
        return Err("Not a backup.".into());
    }
    let src = backups.join(name);
    if !src.is_dir() {
        return Err("There is no such backup.".into());
    }
    let has = |at: &Path| at.join("saves").is_dir() || at.join("storage").is_dir();
    if !has(&src) && !std::fs::read_dir(src.join("profiles")).is_ok_and(|rd| rd.flatten().any(|e| has(&e.path()))) {
        return Err("There are no saves in that folder, so nothing was changed.".into());
    }
    let made = backup(data, backups, "before-restore")?;
    // Every player there is now, and every player in the backup: each gets exactly what the backup has for it (nothing, if it has nothing).
    let mut places: Vec<(PathBuf, PathBuf)> = vec![(src.clone(), data.to_path_buf())];
    for (id, _, _) in list(data) {
        if id != MAIN {
            places.push((src.join("profiles").join(&id), data.join("profiles").join(&id)));
        }
    }
    if let Ok(rd) = std::fs::read_dir(src.join("profiles")) {
        for e in rd.flatten() {
            let to = data.join("profiles").join(e.file_name());
            if !places.iter().any(|(_, t)| *t == to) {
                places.push((e.path(), to));
            }
        }
    }
    let pairs: Vec<_> = places.iter().flat_map(|(from, to)| ["saves", "storage"].map(|part| (from.join(part), to.join(part)))).collect();
    replace_all(&pairs)?;
    if src.join("profiles.txt").is_file() {
        std::fs::copy(src.join("profiles.txt"), data.join("profiles.txt")).map_err(|e| e.to_string())?;
    }
    Ok(match made {
        Some(b) => format!("Backup {name} is back. What you had before is in {}.", b.display()),
        None => format!("Backup {name} is back."),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(p: &Path) -> String {
        std::fs::read_to_string(p).unwrap_or_default()
    }

    #[test]
    fn saves_are_only_replaced_when_everything_is_ready() {
        let at = std::env::temp_dir().join(format!("darner-launcher-saves-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&at);
        let (data, backups, other) = (at.join("data"), at.join("backups"), at.join("other"));
        std::fs::create_dir_all(data.join("saves")).unwrap();
        std::fs::create_dir_all(other.join("saves")).unwrap();
        std::fs::write(data.join("saves/a"), "mine").unwrap();
        std::fs::write(other.join("saves/a"), "theirs").unwrap();
        // No backup can be made: nothing is changed.
        std::fs::write(&backups, "in the way").unwrap();
        assert!(import(&data, &backups, &other, MAIN, "x").is_err());
        assert_eq!(read(&data.join("saves/a")), "mine");
        std::fs::remove_file(&backups).unwrap();
        // Two backups in one second, and a folder without saves.
        let (one, two) = (backup(&data, &backups, "").unwrap().unwrap(), backup(&data, &backups, "").unwrap().unwrap());
        assert_ne!(one, two);
        std::fs::create_dir_all(backups.join("empty")).unwrap();
        assert!(restore(&data, &backups, "empty").is_err());
        assert_eq!(read(&data.join("saves/a")), "mine");
        assert!(import(&data, &backups, &other, "..", "x").is_err());
        // There and back.
        import(&data, &backups, &other, MAIN, "x").unwrap();
        assert_eq!(read(&data.join("saves/a")), "theirs");
        restore(&data, &backups, &one.file_name().unwrap().to_string_lossy()).unwrap();
        assert_eq!(read(&data.join("saves/a")), "mine");
        assert_eq!(std::fs::read_dir(&data).unwrap().count(), 1);
        std::fs::remove_dir_all(&at).unwrap();
    }
}
