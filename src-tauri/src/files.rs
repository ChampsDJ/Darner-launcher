//! Darner's settings files, read and written the way Darner itself does it, so the launcher and the in-game F1 menu always agree.
//!
//! - `settings.ini`: `key = value` lines under `[picture]` / `[untested]`; a changed key replaces its last line, a new one goes at the end of
//!   its section (Darner's `settings/file.rs` `File::set`). `default` leaves the game's own value.
//! - `menu_style.ini`: F1's own rows, `key = value` lines, sorted, rewritten whole (`panels/f1/menu.rs` `set_value`). A row at its default
//!   is taken out. `DARNER_*` lines here are startup switches that `darner.exe` sets before the game starts (`native.rs` `written`).
//! - `controls.ini`: `key = value` upserted (`darner-input` `mnk::upsert_ini_key`).
//! - `truekeys.ini`: `name = value` inside `[mouse]` (`darner-input` `truekeys::with`).
//! - `dlss5.ini`: every DLSS 5 key written each time (`panels/f1/neural.rs` `encode`).
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

/// A line's key and value, if it is a `key = value` line (settings.ini's reading: `;` or `#` start a comment, but `#2` right after `=` is a value).
fn entry(line: &str) -> Option<(&str, &str)> {
    let t = line.trim();
    if t.is_empty() || t.starts_with([';', '#', '[']) {
        return None;
    }
    let (key, value) = t.split_once('=')?;
    let end = comment(value).unwrap_or(value.len());
    Some((key.trim(), value[..end].trim()))
}

fn comment(value: &str) -> Option<usize> {
    let from = value.len() - value.trim_start().len();
    let named = value[from..].strip_prefix('#').is_some_and(|rest| rest.starts_with(|c: char| c.is_ascii_digit()));
    let from = from + usize::from(named);
    value[from..].find([';', '#']).map(|at| from + at)
}

pub fn read_text(path: &Path) -> String {
    read_for_change(path).unwrap_or_default()
}

/// The text of a file that is to be written again (none there: empty). One that can't be read is an error, so it is never written over as if
/// it were empty.
pub fn read_for_change(path: &Path) -> Result<String, String> {
    match std::fs::read(path) {
        Ok(bytes) => Ok(decoded(bytes)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(e) => Err(format!("{} could not be read, so nothing was changed: {e}", path.display())),
    }
}

/// UTF-8, or what an editor may have made of it: UTF-16 with its mark, or one byte a letter.
fn decoded(bytes: Vec<u8>) -> String {
    let wide = |of: fn([u8; 2]) -> u16| String::from_utf16_lossy(&bytes[2..].chunks_exact(2).map(|b| of([b[0], b[1]])).collect::<Vec<_>>());
    if bytes.starts_with(&[0xff, 0xfe]) {
        return wide(u16::from_le_bytes);
    }
    if bytes.starts_with(&[0xfe, 0xff]) {
        return wide(u16::from_be_bytes);
    }
    String::from_utf8(bytes).unwrap_or_else(|e| e.into_bytes().into_iter().map(char::from).collect())
}

/// Writes through a new file renamed over the old one, so a crash never leaves half a file.
pub fn save_atomic(path: &Path, text: &str) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    let tmp = path.with_extension("launcher-new");
    std::fs::write(&tmp, text).map_err(|e| format!("{}: {e}", tmp.display()))?;
    // (A virus scanner or an editor may have the file for a moment.)
    let mut done = std::fs::rename(&tmp, path);
    for _ in 0..4 {
        if done.is_ok() {
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
        done = std::fs::rename(&tmp, path);
    }
    done.map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("{} could not be written (is it read-only, or open in another program?): {e}", path.display())
    })
}

// ---- settings.ini ----------------------------------------------------------------------------------------------------------------------------

/// Every `key = value` of settings.ini (the last line of a key counts, as in Darner).
pub fn settings_values(path: &Path) -> BTreeMap<String, String> {
    read_text(path).trim_start_matches('\u{feff}').lines().filter_map(entry).map(|(k, v)| (k.to_owned(), v.to_owned())).collect()
}

pub fn settings_set(path: &Path, key: &str, value: &str, section: &str) -> Result<(), String> {
    let text = read_for_change(path)?;
    let bom = text.starts_with('\u{feff}');
    let body = text.strip_prefix('\u{feff}').unwrap_or(&text);
    let newline = if body.contains("\r\n") { "\r\n" } else { "\n" };
    let mut lines: Vec<String> = body.lines().map(str::to_owned).collect();
    let line = format!("{key} = {value}");
    if let Some(i) = lines.iter().rposition(|l| entry(l).is_some_and(|(k, _)| k == key)) {
        lines[i] = line;
    } else {
        let header = format!("[{section}]");
        match lines.iter().position(|l| l.trim() == header) {
            Some(start) => {
                let end = lines[start + 1..].iter().position(|l| l.trim().starts_with('[')).map_or(lines.len(), |n| start + 1 + n);
                let after = (start + 1..end).rev().find(|&i| entry(&lines[i]).is_some()).unwrap_or(start);
                lines.insert(after + 1, line);
            }
            None => {
                if !lines.is_empty() {
                    lines.push(String::new());
                }
                lines.push(header);
                lines.push(line);
            }
        }
    }
    let mut out = String::from(if bom { "\u{feff}" } else { "" });
    out.push_str(&lines.join(newline));
    out.push_str(newline);
    save_atomic(path, &out)
}

// ---- menu_style.ini --------------------------------------------------------------------------------------------------------------------------

/// The menu file as Darner reads it: every `key = value` line, by its key.
pub fn menu_values(path: &Path) -> BTreeMap<String, String> {
    read_text(path)
        .trim_start_matches('\u{feff}')
        .lines()
        .filter_map(|l| {
            let t = l.trim();
            if t.is_empty() || t.starts_with([';', '#', '[']) {
                return None;
            }
            let (k, v) = t.split_once('=')?;
            let k = k.trim();
            (!k.is_empty()).then(|| (k.to_owned(), v.trim().to_owned()))
        })
        .collect()
}

/// A row set (`None`: taken out) and the file written whole, sorted, as F1 does it.
pub fn menu_set(path: &Path, key: &str, value: Option<&str>) -> Result<(), String> {
    read_for_change(path)?;
    let mut v = menu_values(path);
    match value {
        Some(x) => v.insert(key.to_owned(), x.to_owned()),
        None => v.remove(key),
    };
    let text: String = v.iter().map(|(k, x)| format!("{k} = {x}\n")).collect();
    save_atomic(path, &text)
}

// ---- controls.ini ----------------------------------------------------------------------------------------------------------------------------

/// Where the game finds controls.ini: beside `native\darner.exe` and the two folders above it, then the data folder (`controls_ini.rs` `file`).
/// The first that exists counts; with none, Darner makes it in the data folder.
pub fn controls_path(kit: &Path, title_data: &Path) -> PathBuf {
    let native = kit.join("native");
    let candidates = [native.join("controls.ini"), kit.join("controls.ini")];
    let mut list: Vec<PathBuf> = candidates.to_vec();
    if let Some(above) = kit.parent() {
        list.push(above.join("controls.ini"));
    }
    list.push(title_data.join("controls.ini"));
    list.iter().find(|p| p.is_file()).cloned().unwrap_or_else(|| title_data.join("controls.ini"))
}

pub fn controls_values(path: &Path) -> BTreeMap<String, String> {
    read_text(path)
        .trim_start_matches('\u{feff}')
        .lines()
        .filter_map(|line| {
            let (name, value) = line.split([';', '#']).next()?.split_once('=')?;
            let (name, value) = (name.trim(), value.trim());
            (!name.is_empty() && !name.starts_with('[') && !value.is_empty()).then(|| (name.to_ascii_lowercase(), value.to_owned()))
        })
        .collect()
}

pub fn controls_set(path: &Path, key: &str, value: &str) -> Result<(), String> {
    let text = read_for_change(path)?;
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let mut out: Vec<String> = Vec::new();
    let mut replaced = false;
    for raw in text.trim_start_matches('\u{feff}').lines() {
        let code = raw.split('#').next().unwrap_or("").trim();
        if !code.is_empty()
            && let Some((lhs, _)) = code.split_once('=')
            && lhs.trim().eq_ignore_ascii_case(key)
        {
            if !replaced {
                out.push(format!("{key} = {value}"));
                replaced = true;
            }
            continue;
        }
        out.push(raw.to_owned());
    }
    if !replaced {
        out.push(format!("{key} = {value}"));
    }
    let mut s = out.join(eol);
    s.push_str(eol);
    save_atomic(path, &s)
}

// ---- truekeys.ini ----------------------------------------------------------------------------------------------------------------------------

/// The `[mouse]` section's values, by name in small letters.
pub fn truekeys_mouse(path: &Path) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    let mut inside = false;
    for line in read_text(path).trim_start_matches('\u{feff}').lines() {
        let t = line.trim();
        if t.starts_with('[') {
            inside = t.eq_ignore_ascii_case("[mouse]");
            continue;
        }
        if inside && let Some((k, v)) = t.split_once('=') {
            out.insert(k.trim().to_ascii_lowercase(), v.split('#').next().unwrap_or("").trim().to_owned());
        }
    }
    out
}

/// TrueKeys' default truekeys.ini, from Darner's source.
const TRUEKEYS_USUAL: &str = include_str!("../truekeys.ini");

/// `name = value` in `[mouse]`, as TrueKeys' own writer does it (darner-input truekeys.rs `with`).
pub fn truekeys_set(path: &Path, name: &str, value: &str) -> Result<(), String> {
    // (Without one, Darner's F1 starts from TrueKeys' own default file, as here: darner-input truekeys.rs `now_in`.)
    let text = if path.is_file() { read_for_change(path)? } else { TRUEKEYS_USUAL.to_owned() };
    let head = |line: &str| line.trim().starts_with('[');
    let mut lines: Vec<String> = text.trim_start_matches('\u{feff}').lines().map(str::to_owned).collect();
    let line = format!("{name} = {value}");
    let named = |l: &str| l.split_once('=').is_some_and(|(k, _)| k.trim().eq_ignore_ascii_case(name));
    match lines.iter().position(|l| l.trim().eq_ignore_ascii_case("[mouse]")) {
        None => lines.extend(["[mouse]".to_owned(), line]),
        Some(begin) => {
            let end = lines[begin + 1..].iter().position(|l| head(l)).map_or(lines.len(), |n| begin + 1 + n);
            match lines[begin + 1..end].iter().position(|l| named(l)) {
                Some(n) => lines[begin + 1 + n] = line,
                None => lines.insert(begin + 1, line),
            }
        }
    }
    save_atomic(path, &(lines.join("\n") + "\n"))
}

// ---- dlss5.ini -------------------------------------------------------------------------------------------------------------------------------

pub fn dlss5_values(path: &Path) -> BTreeMap<String, String> {
    read_text(path)
        .trim_start_matches('\u{feff}')
        .lines()
        .filter_map(|l| l.split_once('=').map(|(k, v)| (k.trim().to_owned(), v.trim().to_owned())))
        .collect()
}

/// The whole file, in the order given.
pub fn dlss5_write(path: &Path, rows: &[(String, String)]) -> Result<(), String> {
    let text: String = rows.iter().map(|(k, v)| format!("{k} = {v}\n")).collect();
    save_atomic(path, &text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_of_another_encoding_keeps_its_lines() {
        let f = std::env::temp_dir().join(format!("darner-launcher-enc-{}.ini", std::process::id()));
        let wide: Vec<u8> = "\u{feff}[picture]\r\nresolution = 1920x1080\r\n".encode_utf16().flat_map(u16::to_le_bytes).collect();
        for bytes in [b"[picture]\n; caf\xe9\nresolution = 1920x1080\n".to_vec(), wide] {
            std::fs::write(&f, bytes).unwrap();
            settings_set(&f, "texture_detail", "default", "picture").unwrap();
            let v = settings_values(&f);
            assert_eq!((v["resolution"].as_str(), v["texture_detail"].as_str()), ("1920x1080", "default"));
        }
        std::fs::remove_file(&f).unwrap();
        // One that is there but can't be read is an error, not an empty file.
        std::fs::create_dir_all(f.join("x")).unwrap();
        assert!(settings_set(&f, "a", "b", "picture").is_err());
        std::fs::remove_dir_all(&f).unwrap();
    }

    fn tmp(name: &str) -> PathBuf {
        let d = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("target/test-files");
        std::fs::create_dir_all(&d).unwrap();
        let p = d.join(name);
        let _ = std::fs::remove_file(&p);
        p
    }

    #[test]
    fn settings_keeps_comments_and_sections() {
        let p = tmp("settings.ini");
        std::fs::write(&p, "; top\r\n[picture]\r\n; c\r\nresolution = default\r\n\r\n[untested]\r\ntree_quality = default\r\n").unwrap();
        settings_set(&p, "resolution", "2560x1440", "picture").unwrap();
        settings_set(&p, "frame_rate", "60", "picture").unwrap();
        settings_set(&p, "tessellation", "high", "untested").unwrap();
        let t = std::fs::read_to_string(&p).unwrap();
        assert_eq!(
            t,
            "; top\r\n[picture]\r\n; c\r\nresolution = 2560x1440\r\nframe_rate = 60\r\n\r\n[untested]\r\ntree_quality = default\r\ntessellation = high\r\n"
        );
        assert_eq!(settings_values(&p)["resolution"], "2560x1440");
    }

    #[test]
    fn settings_value_with_number_sign() {
        let p = tmp("s2.ini");
        std::fs::write(&p, "[picture]\nadapter = #2 ; card\n").unwrap();
        assert_eq!(settings_values(&p)["adapter"], "#2");
    }

    #[test]
    fn menu_is_sorted_and_default_removed() {
        let p = tmp("menu_style.ini");
        std::fs::write(&p, "vignette = 0\nDARNER_CVV = 1\n").unwrap();
        menu_set(&p, "aim_vignette", Some("0")).unwrap();
        menu_set(&p, "vignette", None).unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "DARNER_CVV = 1\naim_vignette = 0\n");
    }

    #[test]
    fn controls_upsert() {
        let p = tmp("controls.ini");
        std::fs::write(&p, "a = 1 # x\nvibration_game = 1\n").unwrap();
        controls_set(&p, "vibration_game", "0").unwrap();
        controls_set(&p, "vibration_gunfire", "1").unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "a = 1 # x\nvibration_game = 0\nvibration_gunfire = 1\n");
    }

    #[test]
    fn truekeys_mouse_section() {
        let p = tmp("truekeys.ini");
        std::fs::write(&p, "[keys]\nw = up\n[mouse]\nsensitivity = 1.00\n[other]\n").unwrap();
        truekeys_set(&p, "sensitivity", "1.50").unwrap();
        truekeys_set(&p, "invert_y", "true").unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "[keys]\nw = up\n[mouse]\ninvert_y = true\nsensitivity = 1.50\n[other]\n");
        assert_eq!(truekeys_mouse(&p)["sensitivity"], "1.50");
    }
}
