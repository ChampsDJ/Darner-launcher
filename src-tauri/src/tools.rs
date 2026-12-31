//! What building Darner from source needs: Git, Rust, Visual Studio's C++ build tools with the Windows SDK, room on the drive, and the source
//! itself. The launcher looks for each and can get what is missing, only when it is asked to.

use serde_json::{Value, json};
use std::ffi::OsString;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;

const DARNER_SOURCE: &str = "https://git.gtahub.st/TrustNo1/Darner.git";
const LAUNCHER_SOURCE: &str = "https://github.com/ChampsDJ/Darner-launcher.git";
/// A first build of everything takes about 10 GB; one with the last build still there takes less.
const ROOM_FIRST_MB: u64 = 12_000;
const ROOM_AGAIN_MB: u64 = 4_000;
const VC: &str = "Microsoft.VisualStudio.Component.VC.Tools.x86.x64";
const SDK: &str = "Microsoft.VisualStudio.Component.Windows11SDK.26100";

fn var(name: &str) -> Option<PathBuf> {
    std::env::var_os(name).filter(|v| !v.is_empty()).map(PathBuf::from)
}

/// The user's own AppData\Local. (This program's LOCALAPPDATA is a folder of the kit, for the game; an installer needs the real one.)
fn local_appdata() -> Option<PathBuf> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{FOLDERID_LocalAppData, KF_FLAG_DEFAULT, SHGetKnownFolderPath};
    // SAFETY: the string Windows makes is copied, then given back.
    unsafe {
        let name = SHGetKnownFolderPath(&FOLDERID_LocalAppData, KF_FLAG_DEFAULT, None).ok()?;
        let path = name.to_string().ok().map(PathBuf::from);
        CoTaskMemFree(Some(name.0 as *const _));
        path
    }
}

/// Where a tool may be: PATH, then where its installer puts it. (A program that is running does not see what an installer adds to PATH.)
fn dirs() -> Vec<PathBuf> {
    let mut d: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).filter(|d| d.is_absolute()).collect()).unwrap_or_default();
    d.extend(var("ProgramFiles").map(|p| p.join("Git").join("cmd")));
    d.extend(local_appdata().map(|p| p.join("Programs").join("Git").join("cmd")));
    d.extend(var("CARGO_HOME").or_else(|| var("USERPROFILE").map(|p| p.join(".cargo"))).map(|p| p.join("bin")));
    d
}

fn find(dirs: &[PathBuf], exe: &str) -> Option<PathBuf> {
    dirs.iter().map(|d| d.join(exe)).find(|p| p.is_file())
}

/// PATH with the folders of Git and Rust in it, for the update script.
pub fn path_with_tools() -> OsString {
    let d = dirs();
    let mut path: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    for exe in ["git.exe", "cargo.exe"] {
        if let Some(dir) = find(&d, exe).and_then(|p| p.parent().map(Path::to_owned))
            && !path.contains(&dir)
        {
            path.push(dir);
        }
    }
    std::env::join_paths(path).unwrap_or_else(|_| std::env::var_os("PATH").unwrap_or_default())
}

fn installer() -> Option<PathBuf> {
    var("ProgramFiles(x86)").map(|p| p.join("Microsoft Visual Studio").join("Installer"))
}

/// The newest Visual Studio (or its Build Tools) here, with this part if one is named.
fn visual_studio(part: Option<&str>) -> Option<PathBuf> {
    let mut c = Command::new(installer()?.join("vswhere.exe"));
    c.args(["-products", "*", "-latest", "-utf8", "-property", "installationPath"]).creation_flags(crate::CREATE_NO_WINDOW);
    if let Some(p) = part {
        c.args(["-requires", p]);
    }
    let out = c.output().ok()?;
    String::from_utf8_lossy(&out.stdout).lines().map(|l| PathBuf::from(l.trim())).find(|p| p.is_dir())
}

/// The Windows SDK with its libraries and its shader compiler, dxc.exe, which Darner's build runs.
fn windows_sdk(kits: &Path) -> bool {
    let any = |dir: &str, file: &str| std::fs::read_dir(kits.join(dir)).into_iter().flatten().flatten().any(|v| v.path().join(file).is_file());
    any("Lib", "um\\x64\\kernel32.lib") && any("bin", "x64\\dxc.exe")
}

fn room_mb(dir: &Path) -> Option<u64> {
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let mut free = 0u64;
    // SAFETY: the path is a string that ends with a zero, and `free` is there to be written.
    unsafe { GetDiskFreeSpaceExW(&windows::core::HSTRING::from(dir.as_os_str()), Some(&mut free), None, None) }.ok()?;
    Some(free / (1024 * 1024))
}

/// Where the source is put, beside the kit: "Darner", or "Darner-source" if that name is taken by something else.
fn source_place(kit: &Path) -> Option<PathBuf> {
    let beside = kit.parent()?;
    let is_darner = |p: &Path| p.join(".git").exists() && p.join("apps").join("darner").is_dir();
    let open = |p: &Path| p != kit && (!p.exists() || is_darner(p) || std::fs::read_dir(p).is_ok_and(|mut d| d.next().is_none()));
    crate::SOURCE_NAMES.iter().map(|n| beside.join(n)).find(|p| open(p))
}

fn state() -> Value {
    let d = dirs();
    let kit = crate::kit();
    let source = crate::repo();
    let built = source.as_ref().is_some_and(|s| s.join("target").join("release").join("darner.exe").is_file());
    let to = source_place(kit);
    let (vc, sdk) = (visual_studio(Some(VC)).is_some(), var("ProgramFiles(x86)").is_some_and(|p| windows_sdk(&p.join("Windows Kits").join("10"))));
    let need = if built { ROOM_AGAIN_MB } else { ROOM_FIRST_MB };
    let room = room_mb(source.as_deref().unwrap_or(kit));
    json!({
        "git": find(&d, "git.exe"),
        // (Rust without rustup would not take the version Darner asks for.)
        "rust": find(&d, "rustup.exe").and_then(|_| find(&d, "cargo.exe")),
        "vc": vc,
        "sdk": sdk,
        "roomMb": room,
        "needMb": need,
        "roomOk": room.is_none_or(|r| r >= need),
        "source": source,
        "sourceTo": to,
        "sourceThere": to.as_ref().is_some_and(|t| t.join(".git").exists()),
        "winget": winget().is_some(),
    })
}

#[tauri::command(async)]
pub fn build_tools() -> Value {
    state()
}

/// What is missing for a build, in words, or nothing.
pub fn missing() -> Vec<&'static str> {
    let s = state();
    let yes = |k: &str| !matches!(s[k], Value::Null | Value::Bool(false));
    [("git", "Git"), ("rust", "Rust"), ("vc", "Visual Studio's C++ build tools"), ("sdk", "the Windows SDK"), ("roomOk", "enough free space")]
        .into_iter()
        .filter(|(k, _)| !yes(k))
        .map(|(_, name)| name)
        .collect()
}

/// Windows' package manager. (It is a link that only Windows can follow, so it is asked for without following it.)
fn winget() -> Option<PathBuf> {
    local_appdata().map(|p| p.join("Microsoft").join("WindowsApps").join("winget.exe")).filter(|p| std::fs::symlink_metadata(p).is_ok())
}

/// The maker's own page of a tool, for a PC without winget.
fn page(what: &str) -> Option<&'static str> {
    Some(match what {
        "git" => "https://git-scm.com/downloads/win",
        "rust" => "https://rustup.rs/",
        "cpp" => "https://visualstudio.microsoft.com/visual-cpp-build-tools/",
        _ => return None,
    })
}

/// What winget is told, to install a tool from its maker.
fn winget_args(what: &str) -> Option<String> {
    let install = |id: &str| format!("install --exact --id {id} --source winget");
    Some(match what {
        "git" => install("Git.Git"),
        "rust" => install("Rustlang.Rustup"),
        "cpp" => format!(
            "{} --override \"--wait --passive --norestart --add Microsoft.VisualStudio.Workload.VCTools --add {VC} --add {SDK}\"",
            install("Microsoft.VisualStudio.2022.BuildTools")
        ),
        _ => return None,
    })
}

/// Installs a tool in a console window that shows it, or opens its maker's page. Answers which: "window", "installer" or "page".
#[tauri::command(async)]
pub fn get_tool(what: String) -> Result<&'static str, String> {
    let (args, page) = winget_args(&what).zip(page(&what)).ok_or("not a tool the launcher gets")?;
    // A Visual Studio that is here already only lacks a part: its own installer adds it.
    if what == "cpp"
        && let Some((vs, setup)) = visual_studio(None).zip(installer().map(|i| i.join("setup.exe")).filter(|s| s.is_file()))
    {
        let line = format!("modify --installPath \"{}\" --add {VC} --add {SDK}", vs.display());
        return crate::run_as_admin(&setup, &line).map(|()| "installer");
    }
    match winget() {
        Some(w) => {
            let local = local_appdata().unwrap_or_default();
            let env = [("LOCALAPPDATA", local.clone()), ("TEMP", local.join("Temp")), ("TMP", local.join("Temp"))];
            crate::in_console(&crate::tool_line(&w, &args), &env.map(|(k, v)| (k.to_owned(), v.to_string_lossy().into_owned()))).map(|()| "window")
        }
        None => Command::new(crate::windows_dir().join("explorer.exe")).arg(page).spawn().map(|_| "page").map_err(|e| e.to_string()),
    }
}

static GETTING: Mutex<()> = Mutex::new(());

/// Gets Darner's source beside the kit, and this launcher's into it. Each is fetched under another name first, so one that was cut off is
/// never taken for the whole.
#[tauri::command(async)]
pub fn get_source() -> Result<String, String> {
    let Ok(_one) = GETTING.try_lock() else { return Err("The source is being fetched already.".into()) };
    if let Some(have) = crate::repo() {
        return Err(format!("The source is there already: {}", have.display()));
    }
    let git = find(&dirs(), "git.exe").ok_or("Git has to be installed first.")?;
    let to = source_place(crate::kit()).ok_or("There is no free place for the source beside this folder.")?;
    fetch_source(&git, &to, DARNER_SOURCE, LAUNCHER_SOURCE)?;
    Ok(format!("Darner's source is in {}.", to.display()))
}

fn fetch_source(git: &Path, to: &Path, darner: &str, launcher: &str) -> Result<(), String> {
    if !to.join(".git").exists() {
        clone(git, darner, to)?;
    }
    let inside = to.join("launcher");
    if inside.join("tools").join("update-darner.ps1").is_file() {
        return Ok(());
    }
    if std::fs::read_dir(&inside).is_ok_and(|mut d| d.next().is_some()) {
        return Err(format!("{} is there already and is not this launcher's source. Move it away first.", inside.display()));
    }
    clone(git, launcher, &inside)
}

fn clone(git: &Path, from: &str, to: &Path) -> Result<(), String> {
    let mut part = to.as_os_str().to_owned();
    part.push(".part");
    let part = PathBuf::from(part);
    if part.exists() {
        std::fs::remove_dir_all(&part).map_err(|e| format!("{}: {e}", part.display()))?;
    }
    let out = Command::new(git)
        .args(["-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=60", "clone", "--quiet", "--"])
        .arg(from)
        .arg(&part)
        .env("GIT_TERMINAL_PROMPT", "0")
        .creation_flags(crate::CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("git: {e}"))?;
    if !out.status.success() {
        let _ = std::fs::remove_dir_all(&part);
        return Err(format!("The source could not be fetched: {}", String::from_utf8_lossy(&out.stderr).trim()));
    }
    // (An empty folder of that name may be there.)
    let _ = std::fs::remove_dir(to);
    std::fs::rename(&part, to).map_err(|e| format!("{}: {e}", to.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn place(name: &str) -> PathBuf {
        let d = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/test-files").join(name);
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn only_known_tools_from_their_makers() {
        for t in ["git", "rust", "cpp"] {
            assert!(winget_args(t).unwrap().contains("--exact --id ") && page(t).unwrap().starts_with("https://"));
        }
        for t in ["", "source", "git & calc", "Git.Git"] {
            assert!(winget_args(t).is_none() && page(t).is_none() && get_tool(t.into()).is_err(), "{t:?}");
        }
        // cmd takes the outer quotes off; the ones around the override stay.
        let line = crate::tool_line(Path::new("C:\\a b\\winget.exe"), &winget_args("cpp").unwrap());
        assert!(line.starts_with("/c \"\"C:\\a b\\winget.exe\" install ") && line.ends_with(&format!("--add {SDK}\" & echo. & pause\"")), "{line}");
    }

    #[test]
    fn the_source_never_lands_on_something_else() {
        let d = place("source-place");
        let kit = d.join("Darner-play");
        std::fs::create_dir_all(&kit).unwrap();
        assert_eq!(source_place(&kit), Some(d.join("Darner")));
        // an empty folder may be used; one with something in it may not
        std::fs::create_dir_all(d.join("Darner")).unwrap();
        assert_eq!(source_place(&kit), Some(d.join("Darner")));
        std::fs::write(d.join("Darner").join("mine.txt"), "x").unwrap();
        assert_eq!(source_place(&kit), Some(d.join("Darner-source")));
        // Darner's own source without the launcher in it is completed
        std::fs::create_dir_all(d.join("Darner").join(".git")).unwrap();
        std::fs::create_dir_all(d.join("Darner").join("apps").join("darner")).unwrap();
        assert_eq!(source_place(&kit), Some(d.join("Darner")));
        // and a kit called Darner is never taken for a place
        assert_eq!(source_place(&d.join("Darner")), Some(d.join("Darner-source")));
        std::fs::write(d.join("Darner-source"), "a file").unwrap();
        assert_eq!(source_place(&d.join("Darner")), None);
    }

    #[test]
    fn a_source_cut_off_is_not_kept() {
        let Some(git) = find(&dirs(), "git.exe") else { return };
        let d = place("source-fetch");
        let run = |dir: &Path, args: &[&str]| assert!(Command::new(&git).arg("-C").arg(dir).args(args).output().unwrap().status.success(), "{args:?}");
        for (name, file) in [("one", "apps/darner/a.txt"), ("two", "tools/update-darner.ps1")] {
            let r = d.join(name);
            std::fs::create_dir_all(r.join(file).parent().unwrap()).unwrap();
            std::fs::write(r.join(file), "x").unwrap();
            run(&r, &["init", "-q"]);
            run(&r, &["add", "."]);
            run(&r, &["-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "t"]);
        }
        let (one, two, none) = (d.join("one"), d.join("two"), d.join("none"));
        let s = |p: &Path| p.to_string_lossy().into_owned();
        let to = d.join("a & b (1)");
        assert!(fetch_source(&git, &to, &s(&none), &s(&two)).is_err() && !to.exists());
        // left behind by one that was cut off
        std::fs::create_dir_all(d.join("a & b (1).part").join("junk")).unwrap();
        assert!(fetch_source(&git, &to, &s(&one), &s(&none)).is_err() && to.join(".git").exists() && !to.join("launcher").exists());
        fetch_source(&git, &to, &s(&one), &s(&two)).unwrap();
        assert!(to.join("launcher/tools/update-darner.ps1").is_file() && !d.join("a & b (1).part").exists());
        fetch_source(&git, &to, &s(&none), &s(&none)).unwrap();
        // a launcher folder that is something else is left alone
        std::fs::remove_file(to.join("launcher/tools/update-darner.ps1")).unwrap();
        assert!(fetch_source(&git, &to, &s(&one), &s(&two)).unwrap_err().contains("Move it away"));
    }
}
