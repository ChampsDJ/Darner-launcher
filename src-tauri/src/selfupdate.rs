//! New versions of the launcher itself: from this project's releases on GitHub, checked against the SHA-256 GitHub gives for the file, put in
//! place beside the settings, and started. The launcher that is replaced is kept as `darner-launcher.exe.old`.

use serde_json::{Value, json};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;

const LATEST: &str = "https://api.github.com/repos/ChampsDJ/Darner-launcher/releases/latest";
/// Where a release's files are. Nothing is fetched from anywhere else.
const FILES: &str = "https://github.com/ChampsDJ/Darner-launcher/releases/download/";
const EXE: &str = "darner-launcher.exe";
const MOST_BYTES: u64 = 100_000_000;

/// The addresses. A build for tests ("test-updates") can be pointed at a server of its own; the launcher people get can't.
fn addresses() -> (String, String) {
    #[cfg(feature = "test-updates")]
    if let Ok(server) = std::env::var("DARNER_LAUNCHER_TEST_SERVER") {
        return (format!("{server}/latest"), format!("{server}/files/"));
    }
    (LATEST.into(), FILES.into())
}

#[derive(Debug, PartialEq)]
struct Release {
    version: String,
    url: String,
    sha256: String,
    notes: String,
}

/// "v1.2.0" as numbers, or nothing if it is something else.
fn numbers(version: &str) -> Option<[u32; 3]> {
    let mut n = version.strip_prefix('v').unwrap_or(version).split('.');
    let mut next = || n.next().map(|p| if p.bytes().all(|b| b.is_ascii_digit()) { p.parse().ok() } else { None });
    let out = [next()??, next().unwrap_or(Some(0))?, next().unwrap_or(Some(0))?];
    n.next().is_none().then_some(out)
}

/// What GitHub says about the newest release: its version, and the one ZIP with its SHA-256.
fn read_release(v: &Value, files: &str) -> Result<Release, String> {
    let odd = || "GitHub's answer about the newest launcher could not be read.".to_owned();
    let tag = v["tag_name"].as_str().filter(|t| numbers(t).is_some()).ok_or_else(odd)?;
    let version = tag.trim_start_matches('v');
    let name = format!("darner-launcher-{version}.zip");
    let asset = v["assets"].as_array().ok_or_else(odd)?.iter().find(|a| a["name"].as_str() == Some(&name)).ok_or("The newest release has no ZIP of the launcher.")?;
    let url = asset["browser_download_url"].as_str().filter(|u| *u == format!("{files}{tag}/{name}")).ok_or_else(odd)?;
    let sha256 = asset["digest"].as_str().and_then(|d| d.strip_prefix("sha256:")).filter(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()));
    Ok(Release {
        version: version.into(),
        url: url.into(),
        sha256: sha256.ok_or("GitHub gives no SHA-256 for the newest launcher, so it can't be checked.")?.to_ascii_lowercase(),
        notes: v["body"].as_str().unwrap_or_default().into(),
    })
}

fn curl(args: &[&str]) -> Result<Vec<u8>, String> {
    let out = Command::new(crate::system32("curl.exe"))
        .args(["-sSfL", "--connect-timeout", "15", "-A", "darner-launcher"])
        .args(args)
        .creation_flags(crate::CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("curl.exe: {e}"))?;
    if out.status.success() { Ok(out.stdout) } else { Err(String::from_utf8_lossy(&out.stderr).trim().to_owned()) }
}

fn newest() -> Result<Release, String> {
    let (latest, files) = addresses();
    let said = curl(&["--max-time", "20", &latest]).map_err(|e| format!("GitHub did not answer: {e}"))?;
    read_release(&serde_json::from_slice(&said).map_err(|_| "GitHub's answer about the newest launcher could not be read.")?, &files)
}

/// The newest launcher, and whether it is newer than this one.
#[tauri::command(async)]
pub fn check_launcher() -> Result<Value, String> {
    let r = newest()?;
    Ok(json!({ "version": r.version, "newer": numbers(&r.version) > numbers(env!("CARGO_PKG_VERSION")), "notes": r.notes }))
}

static UPDATING: Mutex<()> = Mutex::new(());

/// Fetches the newest launcher, puts it in place and starts it. This one ends then.
#[tauri::command(async)]
pub fn update_launcher(app: tauri::AppHandle) -> Result<(), String> {
    let Ok(_one) = UPDATING.try_lock() else { return Err("The launcher is being updated already.".into()) };
    crate::free()?;
    let r = newest()?;
    if numbers(&r.version) <= numbers(env!("CARGO_PKG_VERSION")) {
        return Err("This is the newest launcher already.".into());
    }
    let kit = crate::kit();
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    if exe != kit.join(EXE) {
        return Err(format!("The launcher only updates itself as {EXE} in its own folder."));
    }
    let work = kit.join("temp").join("launcher-update");
    let _ = std::fs::remove_dir_all(&work);
    std::fs::create_dir_all(&work).map_err(|e| format!("{}: {e}", work.display()))?;
    let done = fetch(&r, &work).and_then(|()| {
        // (The game may have been started while it was on its way.)
        crate::free()?;
        put_in_place(&work, kit)
    });
    let _ = std::fs::remove_dir_all(&work);
    done?;
    Command::new(&exe).arg(format!("{}1", crate::AGAIN_ARG)).current_dir(kit).spawn().map_err(|e| format!("The new launcher is in place but did not start ({e}). Start it yourself."))?;
    app.exit(0);
    Ok(())
}

fn fetch(r: &Release, work: &Path) -> Result<(), String> {
    let zip = work.join("launcher.zip");
    let to = zip.to_string_lossy();
    curl(&["--retry", "2", "--max-time", "600", "--max-filesize", &MOST_BYTES.to_string(), "-o", &to, &r.url]).map_err(|e| format!("The download failed: {e}"))?;
    let said = crate::quiet(&crate::system32("certutil.exe"), &["-hashfile", &to, "SHA256"])?;
    if !said.to_ascii_lowercase().contains(&r.sha256) {
        return Err("What came is not the file GitHub names (its SHA-256 differs), so it was thrown away.".into());
    }
    let out = Command::new(crate::system32("tar.exe"))
        .args(["-xf", "launcher.zip", EXE, "bin/launch.cmd", "Play Darner.cmd"])
        .current_dir(work)
        .creation_flags(crate::CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("tar.exe: {e}"))?;
    if !out.status.success() || !std::fs::read(work.join(EXE)).is_ok_and(|b| b.starts_with(b"MZ")) {
        return Err("The download could not be unpacked.".into());
    }
    Ok(())
}

fn with_end(path: &Path, end: &str) -> PathBuf {
    let mut p = path.as_os_str().to_owned();
    p.push(end);
    p.into()
}

/// The new files over the old ones. The launcher comes last; if it can't be put there, the one that runs goes back to its place.
fn put_in_place(work: &Path, kit: &Path) -> Result<(), String> {
    let say = |p: &Path| { let p = p.display().to_string(); move |e: std::io::Error| format!("{p}: {e}") };
    let exe = kit.join(EXE);
    // A running program can be renamed, not written over. The .old one may still run too, after an update from source in the same sitting.
    let mut aside = with_end(&exe, ".old");
    if aside.exists() && std::fs::remove_file(&aside).is_err() {
        aside = with_end(&exe, &format!(".old-{}", std::process::id()));
    }
    for script in ["bin\\launch.cmd", "Play Darner.cmd"] {
        let (from, to) = (work.join(script), kit.join(script));
        if std::fs::read(&from).ok() == std::fs::read(&to).ok() {
            continue;
        }
        std::fs::create_dir_all(to.parent().unwrap_or(kit)).map_err(say(&to))?;
        if to.exists() {
            std::fs::copy(&to, with_end(&to, ".old")).map_err(say(&to))?;
        }
        std::fs::copy(&from, &to).map_err(say(&to))?;
    }
    std::fs::rename(&exe, &aside).map_err(say(&exe))?;
    if let Err(e) = std::fs::rename(work.join(EXE), &exe) {
        let _ = std::fs::rename(&aside, &exe);
        return Err(format!("{}: {e}", exe.display()));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions_are_compared_as_numbers() {
        assert_eq!([numbers("v1.2.3"), numbers("1.2"), numbers("v2")], [Some([1, 2, 3]), Some([1, 2, 0]), Some([2, 0, 0])]);
        for odd in ["", "v", "v1.x", "v1.2.3.4", "v1.2-beta", "latest", "v1..2", "v+1", "launcher-v1"] {
            assert_eq!(numbers(odd), None, "{odd}");
        }
        assert!(numbers("1.10.0") > numbers("1.9.9"));
    }

    fn answer(tag: &str, name: &str, url: &str, digest: Value) -> Value {
        json!({ "tag_name": tag, "body": "n", "assets": [{ "name": "other.txt" }, { "name": name, "browser_download_url": url, "digest": digest }] })
    }

    #[test]
    fn only_this_projects_own_zip_is_taken() {
        let (name, sum) = ("darner-launcher-1.1.0.zip", format!("sha256:{}", "aB".repeat(32)));
        let url = format!("{FILES}v1.1.0/{name}");
        let good = read_release(&answer("v1.1.0", name, &url, json!(sum)), FILES).unwrap();
        assert_eq!((good.version.as_str(), good.url.as_str(), good.sha256), ("1.1.0", url.as_str(), "ab".repeat(32)));
        for bad in [
            answer("v1.1.0", name, "https://example.invalid/x.zip", json!(sum)),
            answer("v1.1.0", name, &format!("{url}?x"), json!(sum)),
            answer("v1.1.0", "evil.zip", &url, json!(sum)),
            answer("v1.1.0", name, &url, Value::Null),
            answer("v1.1.0", name, &url, json!("sha256:12")),
            answer("v1/../..", name, &url, json!(sum)),
            json!({ "message": "Not Found" }),
            json!([]),
        ] {
            assert!(read_release(&bad, FILES).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_release_without_a_third_number_is_read() {
        let name = "darner-launcher-1.1.zip";
        let r = read_release(&answer("v1.1", name, &format!("{FILES}v1.1/{name}"), json!(format!("sha256:{}", "ab".repeat(32)))), FILES).unwrap();
        assert_eq!((r.version.as_str(), numbers(&r.version)), ("1.1", Some([1, 1, 0])));
        assert!(numbers("1.0.1") > numbers("1.0") && numbers("1.0") == numbers("1.0.0"));
    }

    #[test]
    fn a_new_launcher_goes_in_and_the_old_one_is_kept() {
        let d = std::env::temp_dir().join(format!("darner launcher & update {}", std::process::id()));
        let (work, kit) = (d.join("work"), d.join("kit"));
        let read = |p: PathBuf| std::fs::read_to_string(p).unwrap_or_default();
        std::fs::create_dir_all(work.join("bin")).unwrap();
        std::fs::create_dir_all(kit.join("bin")).unwrap();
        for (p, t) in [(work.join(EXE), "new"), (work.join("bin/launch.cmd"), "new"), (work.join("Play Darner.cmd"), "same"), (kit.join(EXE), "old"), (kit.join("bin/launch.cmd"), "mine"), (kit.join("Play Darner.cmd"), "same"), (kit.join("darner-launcher.exe.old"), "older")] {
            std::fs::write(p, t).unwrap();
        }
        put_in_place(&work, &kit).unwrap();
        assert_eq!([read(kit.join(EXE)), read(kit.join("darner-launcher.exe.old")), read(kit.join("bin/launch.cmd")), read(kit.join("bin/launch.cmd.old"))], ["new", "old", "new", "mine"]);
        assert!(!kit.join("Play Darner.cmd.old").exists());
        // Without a new one the old one stays.
        assert!(put_in_place(&work, &kit).is_err());
        assert_eq!(read(kit.join(EXE)), "new");
        std::fs::remove_dir_all(&d).unwrap();
    }
}
