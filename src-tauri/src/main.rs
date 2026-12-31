//! The Darner launcher: Darner's settings (the same files the in-game F1 menu writes), saves, mods, the PC's health, PLAY, and updates
//! built from Darner's official source. Everything it keeps is inside its own folder (the "kit", e.g. D:\Games\Darner-play).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod saves;
mod selfupdate;
mod system;
mod tools;

use serde::Deserialize;
use serde_json::{Value, json};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const TITLE: &str = "7952987A";
const LATEST_RELEASE_API: &str = "https://git.gtahub.st/api/v1/repos/TrustNo1/Darner/releases/latest";
const GAME_EXE: &str = "game_scarlett_master.exe";
/// This launcher's own page.
const LAUNCHER_PAGE: &str = "https://github.com/ChampsDJ/Darner-launcher";
const RELEASE_PAGE: &str = "https://git.gtahub.st/TrustNo1/Darner/releases/latest";
/// DLSS 5's library as Darner takes it: its size and SHA-256 (native/crates/darner-pc/src/render/neural_direct.rs).
/// The project it is downloaded from, for people to look at.
const DLSS5_PROJECT: &str = "https://github.com/ShyVortex/dlss-unlocked";
const DLSS5_FILE: &str = "nvngx_dlssnr.dll";
const DLSS5_SIZE: u64 = 276_162_560;
const DLSS5_SHA256: &str = "cdfa6c1ec784867182164c7836f324f087b5c9f374d0c9fe46f54999feabf3ed";
/// Where it is published: a ZIP of 745 MB, of which only the bytes that hold this file are fetched (its entry, from the local header to the next
/// one). A release that was changed fails the SHA-256.
const DLSS5_URL: &str = "https://github.com/ShyVortex/dlss-unlocked/releases/download/NR-v0.10.11/dlss-unlocked-standalone-NR-v0.10.11.zip";
const DLSS5_RANGE: (u64, u64) = (6_628_021, 199_006_739);

struct Paths {
    kit: PathBuf,
}

static PATHS: OnceLock<Paths> = OnceLock::new();

fn kit() -> &'static Path {
    &PATHS.get().expect("paths").kit
}
fn data() -> PathBuf {
    kit().join("data")
}
fn title_data() -> PathBuf {
    data().join(TITLE)
}
fn settings_ini() -> PathBuf {
    title_data().join("settings.ini")
}
fn menu_ini() -> PathBuf {
    title_data().join("menu_style.ini")
}
fn dlss5_ini() -> PathBuf {
    title_data().join("dlss5.ini")
}
fn truekeys_ini() -> PathBuf {
    kit().join("truekeys.ini")
}
fn cache() -> PathBuf {
    kit().join("cache")
}
fn backups_dir() -> PathBuf {
    kit().join("saves-backups")
}
fn mods_dir() -> PathBuf {
    kit().join("mods")
}
fn mods_off_dir() -> PathBuf {
    kit().join("mods-disabled")
}
fn darner_exe() -> PathBuf {
    kit().join("darner.exe")
}

fn game_dir() -> Option<PathBuf> {
    let text = files::read_text(&kit().join("game-dir.txt"));
    let line = text.trim_start_matches('\u{feff}').lines().map(str::trim).find(|l| !l.is_empty())?;
    Some(PathBuf::from(line.trim_matches('"')))
}

/// Makes game-dir.txt with the game's folder on one line. One that is there already is never touched, whatever it says.
fn make_game_dir(file: &Path, dir: &Path) -> Result<(), String> {
    use std::io::Write;
    let mut f = std::fs::File::create_new(file).map_err(|e| match e.kind() {
        std::io::ErrorKind::AlreadyExists => format!("{} is there already, so it was left as it is.", file.display()),
        _ => format!("{}: {e}", file.display()),
    })?;
    f.write_all(format!("{}\r\n", dir.display()).as_bytes()).map_err(|e| format!("{}: {e}", file.display()))
}

/// The folder with the game's exe: the one picked, or one up to two levels below it, or the one above it.
fn game_near(picked: &Path) -> Option<PathBuf> {
    fn below(dir: &Path, levels: u32) -> Option<PathBuf> {
        if dir.join(GAME_EXE).is_file() {
            return Some(dir.to_owned());
        }
        if levels == 0 {
            return None;
        }
        let mut dirs: Vec<PathBuf> = std::fs::read_dir(dir).ok()?.flatten().filter(|e| e.file_type().is_ok_and(|t| t.is_dir())).map(|e| e.path()).collect();
        dirs.sort();
        dirs.iter().find_map(|d| below(d, levels - 1))
    }
    below(picked, 2).or_else(|| picked.parent().filter(|p| p.join(GAME_EXE).is_file()).map(Path::to_owned))
}

/// Makes game-dir.txt from the folder that was picked, so nobody has to write that file.
#[tauri::command(async)]
fn set_game_folder(path: String) -> Result<PathBuf, String> {
    let picked = PathBuf::from(path);
    let dir = game_near(&picked).filter(|_| picked.is_absolute()).ok_or_else(|| format!("{GAME_EXE} is not in {}. Pick the folder that holds it.", picked.display()))?;
    make_game_dir(&kit().join("game-dir.txt"), &dir)?;
    Ok(dir)
}

/// Windows' folder picker over the launcher's window. None: it was cancelled.
#[tauri::command(async)]
fn pick_game_folder(window: tauri::WebviewWindow) -> Result<Option<String>, String> {
    use windows::Win32::System::Com::*;
    use windows::Win32::UI::Shell::{FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS, FileOpenDialog, IFileOpenDialog, IShellItem, SHCreateItemFromParsingName, SIGDN_FILESYSPATH};
    use windows::core::HSTRING;
    let owner = windows::Win32::Foundation::HWND(window.hwnd().map_err(|e| e.to_string())?.0);
    let owner = owner.0 as isize;
    let start = game_dir().filter(|g| g.is_dir());
    // (A thread of its own: the dialog wants one with COM set up its way.)
    std::thread::spawn(move || {
        // SAFETY: COM is set up on this thread for as long as its objects live; the path is freed after it was copied.
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE).ok()?;
            let picked = (|| {
                let d: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
                d.SetOptions(d.GetOptions()? | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM)?;
                d.SetTitle(&HSTRING::from(format!("Choose the folder that holds {GAME_EXE}")))?;
                d.SetOkButtonLabel(&HSTRING::from("Use This Folder"))?;
                if let Some(s) = &start
                    && let Ok(item) = SHCreateItemFromParsingName::<_, _, IShellItem>(&HSTRING::from(s.as_os_str()), None)
                {
                    let _ = d.SetFolder(&item);
                }
                if let Err(e) = d.Show(Some(windows::Win32::Foundation::HWND(owner as *mut _))) {
                    // ERROR_CANCELLED
                    return if e.code().0 as u32 == 0x8007_04C7 { Ok(None) } else { Err(e) };
                }
                let name = d.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
                let path = name.to_string().ok();
                CoTaskMemFree(Some(name.0 as *const _));
                Ok(path)
            })();
            CoUninitialize();
            picked
        }
    })
    .join()
    .map_err(|_| "The folder picker stopped.".to_owned())?
    .map_err(|e: windows::core::Error| format!("The folder picker could not be opened: {e}"))
}

fn json_file(path: &Path) -> Option<Value> {
    serde_json::from_str(files::read_text(path).trim_start_matches('\u{feff}')).ok()
}

fn config() -> Value {
    json_file(&kit().join("launcher-config.json")).unwrap_or_else(|| json!({}))
}

fn save_config(v: &Value) -> Result<(), String> {
    files::save_atomic(&kit().join("launcher-config.json"), &serde_json::to_string_pretty(v).map_err(|e| e.to_string())?)
}

/// What the source's folder beside the kit may be called.
pub(crate) const SOURCE_NAMES: [&str; 2] = ["Darner", "Darner-source"];

/// Darner's source: "repo" of launcher-config.json, else a `Darner` folder beside the kit (D:\Games\Darner beside D:\Games\Darner-play).
fn repo() -> Option<PathBuf> {
    let named = config().get("repo").and_then(Value::as_str).map(PathBuf::from);
    let beside = kit().parent().map(|p| SOURCE_NAMES.map(|n| p.join(n))).into_iter().flatten();
    named.into_iter().chain(beside).find(|p| p.join(".git").exists() && p.join("launcher").join("tools").join("update-darner.ps1").is_file())
}

fn version_record() -> Value {
    json_file(&kit().join("darner-version.json")).unwrap_or_else(|| json!({}))
}

/// A command whose window is not shown, its output read.
fn quiet(program: &Path, args: &[&str]) -> Result<String, String> {
    let out = Command::new(program)
        .args(args)
        .current_dir(kit())
        .envs(game_env())
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("{}: {e}", program.display()))?;
    Ok(format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr)))
}

/// The environment `bin\launch.cmd` gives Darner: every folder inside the kit, nothing in the real AppData.
fn game_env() -> Vec<(String, String)> {
    let k = kit().to_string_lossy().into_owned();
    let mut v = vec![
        ("DARNER_HOME".into(), k.clone()),
        ("DARNER_DATA_DIR".into(), format!("{k}\\data")),
        ("DARNER_CACHE_DIR".into(), format!("{k}\\cache")),
        ("LOCALAPPDATA".into(), format!("{k}\\localappdata")),
        ("TEMP".into(), format!("{k}\\temp")),
        ("TMP".into(), format!("{k}\\temp")),
    ];
    if let Some(g) = game_dir() {
        v.push(("DARNER_GAME_DIR".into(), g.to_string_lossy().into_owned()));
    }
    v
}

/// `cmd.exe` with this line as it stands, in a console window of its own.
fn in_console(line: &str, env: &[(String, String)]) -> Result<(), String> {
    Command::new(system32("cmd.exe"))
        .raw_arg(line)
        .current_dir(kit())
        .envs(env.iter().cloned())
        .creation_flags(CREATE_NEW_CONSOLE)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("cmd.exe: {e}"))
}

/// A program with Windows asking for the administrator's word first.
fn run_as_admin(exe: &Path, args: &str) -> Result<(), String> {
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    use windows::core::{HSTRING, w};
    // SAFETY: plain strings that outlive the call.
    let r = unsafe { ShellExecuteW(None, w!("runas"), &HSTRING::from(exe.as_os_str()), &HSTRING::from(args), None, SW_SHOWNORMAL) };
    if r.0 as usize > 32 { Ok(()) } else { Err("Windows did not start the installer.".into()) }
}

/// Held while saves, mods or darner.exe are being moved about, so a second click waits for the first.
static WORK: Mutex<()> = Mutex::new(());
fn alone() -> std::sync::MutexGuard<'static, ()> {
    WORK.lock().unwrap_or_else(|e| e.into_inner())
}

/// What stands in the way of a change to the kit's files.
fn free() -> Result<(), String> {
    if system::game_running(kit()) {
        return Err("Close the game first.".into());
    }
    if update_running() {
        return Err("An update is being built. Try again when it has finished.".into());
    }
    Ok(())
}

/// What `cmd.exe` is given to run `exe` and wait for a key. (As it stands: cmd does not read the \" that Rust puts before a quote. It takes the
/// outer pair off and keeps the inner one.)
fn tool_line(exe: &Path, args: &str) -> String {
    format!("/c \"\"{}\" {args} & echo. & pause\"", exe.display())
}

fn is_dlss5(file: &Path) -> bool {
    std::fs::metadata(file).is_ok_and(|m| m.is_file() && m.len() == DLSS5_SIZE)
}

/// Darner's DLSS 5 file where Darner looks for it.
fn dlss5_there() -> bool {
    let homes = [Some(kit().to_owned()), game_dir()];
    homes.into_iter().flatten().any(|h| ["", "dlss", "dlss5-compat"].iter().any(|d| is_dlss5(&h.join(d).join(DLSS5_FILE))))
}

/// The same file in a VODKA folder beside the kit.
fn dlss5_elsewhere() -> Option<PathBuf> {
    let beside = kit().parent()?;
    ["vodka-play", "vodka-continued-play"].iter().map(|v| beside.join(v).join("dlss-nr-compat").join(DLSS5_FILE)).find(|f| is_dlss5(f))
}

// ---- What the page shows -------------------------------------------------------------------------------------------------------------------

#[tauri::command(async)]
fn state() -> Value {
    let k = kit();
    let pc = system::pc();
    let runtimes = json!({
        "dlss": k.join("nvidia-sdk/Streamline/bin/x64/sl.interposer.dll").is_file(),
        "fsr": k.join("amd-fidelityfx/amd_fidelityfx_loader_dx12.dll").is_file(),
        "xess": k.join("intel-xess/libxess.dll").is_file(),
        "sdl3": k.join("SDL3.dll").is_file(),
        "dlss5": dlss5_there(),
        "dlss5From": dlss5_elsewhere(),
        "frameWarp": k.join("dlss/nvngx_latewarp.dll").is_file(),
    });
    let mods = list_mods();
    json!({
        "kit": k,
        "gameDir": game_dir(),
        "darnerExe": darner_exe().is_file(),
        "gameFile": kit().join("game-dir.txt").exists(),
        "gameFound": game_dir().is_some_and(|g| g.join(GAME_EXE).is_file()),
        "files": {
            "settings": settings_ini(), "menu": menu_ini(), "dlss5": dlss5_ini(), "truekeys": truekeys_ini(),
            "controls": files::controls_path(k, &title_data()), "data": title_data(), "cache": cache(), "logs": k.join("logs"),
            "backups": backups_dir(), "mods": mods_dir()
        },
        "settings": files::settings_values(&settings_ini()),
        "settingsExists": settings_ini().is_file(),
        "menu": files::menu_values(&menu_ini()),
        "controls": files::controls_values(&files::controls_path(k, &title_data())),
        "truekeys": files::truekeys_mouse(&truekeys_ini()),
        "truekeysExists": truekeys_ini().is_file(),
        "dlss5": files::dlss5_values(&dlss5_ini()),
        "profiles": saves::profiles(&title_data()),
        "backups": saves::backups(&backups_dir()),
        "vodka": {
            "vodka-play": k.parent().map(|p| p.join("vodka-play/data").join(TITLE).join("saves").is_dir()).unwrap_or(false),
            "vodka-continued-play": k.parent().map(|p| p.join("vodka-continued-play/data").join(TITLE).join("saves").is_dir()).unwrap_or(false),
        },
        "mods": mods,
        "pc": pc,
        "runtimes": runtimes,
        "cacheBytes": system::folder_size(&cache()),
        "running": system::game_running(k),
        "version": version_record(),
        "config": config(),
        "repo": repo(),
        "updateRunning": update_running(),
        "updateStatus": json_file(&k.join("update-status.json")),
    })
}

#[tauri::command(async)]
fn running() -> bool {
    system::game_running(kit())
}

#[tauri::command(async)]
fn nv_profile() -> Result<String, String> {
    quiet(&darner_exe(), &["nv-profile"])
}

// ---- Changing settings ---------------------------------------------------------------------------------------------------------------------

#[derive(Deserialize)]
struct Change {
    /// settings | menu | controls | truekeys
    store: String,
    key: String,
    /// None: back to the default (settings.ini: `default`; menu_style.ini: the line taken out).
    value: Option<String>,
    #[serde(default)]
    section: Option<String>,
}

#[tauri::command]
fn set_values(changes: Vec<Change>) -> Result<(), String> {
    // (One setting is one line of its file.)
    if changes.iter().any(|c| [Some(&c.key), c.value.as_ref(), c.section.as_ref()].into_iter().flatten().any(|t| t.contains(['\r', '\n', '\0']))) {
        return Err("A setting is one line.".into());
    }
    for c in changes {
        match c.store.as_str() {
            "settings" => files::settings_set(&settings_ini(), &c.key, c.value.as_deref().unwrap_or("default"), c.section.as_deref().unwrap_or("picture"))?,
            "menu" => files::menu_set(&menu_ini(), &c.key, c.value.as_deref())?,
            "controls" => {
                let path = files::controls_path(kit(), &title_data());
                files::controls_set(&path, &c.key, c.value.as_deref().ok_or("controls.ini needs a value")?)?
            }
            "truekeys" => files::truekeys_set(&truekeys_ini(), &c.key, c.value.as_deref().ok_or("truekeys.ini needs a value")?)?,
            other => return Err(format!("unknown store {other}")),
        }
    }
    Ok(())
}

/// The DLSS 5 file written whole (`rows`: every key with its value, in Darner's order).
#[tauri::command]
fn set_dlss5(rows: Vec<(String, String)>) -> Result<(), String> {
    files::dlss5_write(&dlss5_ini(), &rows)
}

#[tauri::command]
fn set_config(key: String, value: Value) -> Result<(), String> {
    let mut c = config();
    if !c.is_object() {
        c = json!({});
    }
    c[key] = value;
    save_config(&c)
}

// ---- Playing ---------------------------------------------------------------------------------------------------------------------------------

#[tauri::command]
fn play(profile: Option<String>) -> Result<(), String> {
    if system::game_running(kit()) {
        return Err("The game is running already.".into());
    }
    if update_running() {
        return Err("An update is being built. Play when it has finished.".into());
    }
    let launch = kit().join("bin").join("launch.cmd");
    for file in [&launch, &darner_exe()] {
        if !file.is_file() {
            return Err(format!("{} is missing.", file.display()));
        }
    }
    // darner.exe takes a moment to be there: a second click meanwhile starts no second game.
    static STARTED: Mutex<Option<Instant>> = Mutex::new(None);
    let mut started = STARTED.lock().unwrap_or_else(|e| e.into_inner());
    if started.is_some_and(|t| t.elapsed() < Duration::from_secs(5)) {
        return Err("Darner is starting already.".into());
    }
    // The DARNER_* lines of menu_style.ini, which darner.exe sets itself when it starts the game, are given from the start too: some are read
    // by darner.exe before that (DARNER_AGILITY, DARNER_UPDATE_CHECK, DARNER_NV_HEAP_OFFER, DARNER_EFFICIENCY_MODE).
    let mut env: Vec<(String, String)> = files::menu_values(&menu_ini()).into_iter().filter(|(k, v)| k.starts_with("DARNER_") && !v.contains('\0')).collect();
    // (Darner asks at the start when there are several players; a choice made here is passed on.)
    if let Some(p) = profile.filter(|p| !p.is_empty()) {
        env.push(("DARNER_PROFILE".to_owned(), p));
    }
    // (Read by launch.cmd before game-dir.txt: an editor's byte order mark or a letter such as é in the file would trip it.)
    // (No folder has a quote in its name, and one would end the quotes launch.cmd puts around it.)
    if let Some(g) = game_dir().filter(|g| !g.to_string_lossy().contains('"')) {
        env.push(("DARNER_KIT_GAME".to_owned(), g.display().to_string()));
    }
    in_console(&format!("/c \"\"{}\"\"", launch.display()), &env)?;
    *started = Some(Instant::now());
    Ok(())
}

// ---- Folders and tools ---------------------------------------------------------------------------------------------------------------------

#[tauri::command]
fn open(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let up = p.components().any(|c| c == std::path::Component::ParentDir);
    if up || !p.starts_with(kit()) && game_dir().is_none_or(|g| !p.starts_with(g)) && repo().is_none_or(|r| !p.starts_with(r)) {
        return Err("Only folders of this kit are opened.".into());
    }
    // One of the kit's folders that is not there yet is made; a file, or a folder elsewhere, is not.
    if !p.exists() {
        if !p.starts_with(kit()) || p.extension().is_some() {
            return Err(format!("{} is not there.", p.display()));
        }
        std::fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    }
    let line = if p.is_file() { format!("/select,\"{}\"", p.display()) } else { format!("\"{}\"", p.display()) };
    Command::new(windows_dir().join("explorer.exe")).raw_arg(line).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// `darner.exe <args>` in a console window of its own (get-xess, zip-logs), with the kit's folders.
#[tauri::command]
fn darner_tool(args: Vec<String>) -> Result<(), String> {
    let allowed = [["get-xess"].as_slice(), &["get-dlss"], &["get-fsr"], &["zip-logs"]];
    if !allowed.iter().any(|a| a.iter().map(|s| s.to_string()).collect::<Vec<_>>() == args) {
        return Err("not a tool the launcher runs".into());
    }
    let exe = darner_exe();
    if !exe.is_file() {
        return Err(format!("{} is missing.", exe.display()));
    }
    in_console(&tool_line(&exe, &args.join(" ")), &game_env())
}

/// How far the DLSS 5 file is: none (not under way), or percent.
static DLSS5_AT: Mutex<Option<u64>> = Mutex::new(None);
static DLSS5_STOP: AtomicBool = AtomicBool::new(false);

fn dlss5_at(now: Option<u64>) {
    *DLSS5_AT.lock().unwrap_or_else(|e| e.into_inner()) = now;
}

fn windows_dir() -> PathBuf {
    PathBuf::from(std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into()))
}
/// (By its whole path: a program of that name in the play folder would be started instead of Windows' own otherwise.)
fn system32(program: &str) -> PathBuf {
    windows_dir().join("System32").join(program)
}
/// Whether this is the name of one file or folder, and not a way to another place ("..", "C:x", "a\\b").
pub(crate) fn one_name(name: &str) -> bool {
    !name.trim_matches(['.', ' ']).is_empty() && !name.contains(['/', '\\', ':', '\0']) && !name.contains("..")
}
/// A release's name as Darner gives them (v2026.12.30.01), before it is handed to the update script.
fn is_tag(tag: &str) -> bool {
    tag.strip_prefix('v').is_some_and(|t| t.starts_with(|c: char| c.is_ascii_digit()) && t.chars().all(|c| c.is_ascii_digit() || c == '.'))
}

/// Puts DLSS 5's file beside darner.exe: copied from a VODKA folder here if one has it, else downloaded. Either way only once its SHA-256 is the
/// one Darner takes.
#[tauri::command(async)]
fn get_dlss5() -> Result<String, String> {
    {
        let mut at = DLSS5_AT.lock().unwrap_or_else(|e| e.into_inner());
        if at.is_some() {
            return Err("It is being fetched already.".into());
        }
        *at = Some(0);
    }
    DLSS5_STOP.store(false, Ordering::Relaxed);
    let work = kit().join("temp").join("dlss5-download");
    let done = fetch_dlss5(&work);
    let _ = std::fs::remove_dir_all(&work);
    dlss5_at(None);
    done
}

fn fetch_dlss5(work: &Path) -> Result<String, String> {
    let to = kit().join(DLSS5_FILE);
    if to.exists() {
        return Err(format!("{} is there already, but it is not the file Darner takes. Move it away first.", to.display()));
    }
    let _ = std::fs::remove_dir_all(work);
    std::fs::create_dir_all(work).map_err(|e| format!("{}: {e}", work.display()))?;
    let file = work.join(DLSS5_FILE);
    match dlss5_elsewhere() {
        Some(from) => std::fs::copy(&from, &file).map(|_| ()).map_err(|e| format!("{}: {e}", from.display()))?,
        None => download_dlss5(DLSS5_URL, work)?,
    }
    let said = quiet(&system32("certutil.exe"), &["-hashfile", &file.to_string_lossy(), "SHA256"])?;
    if !said.to_ascii_lowercase().contains(DLSS5_SHA256) {
        return Err("What came is not the file Darner takes (its SHA-256 differs), so it was thrown away.".into());
    }
    std::fs::rename(&file, &to).map_err(|e| format!("{}: {e}", to.display()))?;
    Ok("The DLSS 5 file is in place. Switch it on under Settings > DLSS 5.".into())
}

fn download_dlss5(url: &str, work: &Path) -> Result<(), String> {
    let part = work.join("part.zip");
    let (from, to) = DLSS5_RANGE;
    let size = to - from + 1;
    let mut curl = Command::new(system32("curl.exe"))
        .args(["-sSfL", "--retry", "3", "--connect-timeout", "20", "--speed-limit", "1000", "--speed-time", "30", "-A", "darner-launcher"])
        .args(["--max-filesize", &size.to_string(), "-r", &format!("{from}-{to}"), "-o"])
        .arg(&part)
        .arg(url)
        .stderr(std::process::Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("curl.exe: {e}"))?;
    let ended = loop {
        if DLSS5_STOP.load(Ordering::Relaxed) {
            let _ = curl.kill();
            let _ = curl.wait();
            return Err("The download was stopped.".into());
        }
        if let Some(ended) = curl.try_wait().map_err(|e| e.to_string())? {
            break ended;
        }
        dlss5_at(Some(std::fs::metadata(&part).map_or(0, |m| m.len() * 100 / size).min(99)));
        std::thread::sleep(Duration::from_millis(200));
    };
    if !ended.success() {
        let mut why = String::new();
        if let Some(mut e) = curl.stderr.take() {
            let _ = std::io::Read::read_to_string(&mut e, &mut why);
        }
        return Err(format!("The download failed: {}", why.lines().last().unwrap_or("no reason given").trim()));
    }
    if std::fs::metadata(&part).map_or(0, |m| m.len()) != size {
        return Err("The download failed: GitHub did not send the part that was asked for.".into());
    }
    dlss5_at(Some(100));
    // Given through a pipe, so tar reads the entry as it comes and does not look for the ZIP's list, which this part does not have. (It may complain
    // about the missing end; the SHA-256 is what counts.)
    let zip = std::fs::File::open(&part).map_err(|e| e.to_string())?;
    Command::new(system32("tar.exe"))
        .args(["-xf", "-", DLSS5_FILE])
        .current_dir(work)
        .stdin(zip)
        .stderr(std::process::Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("tar.exe: {e}"))?;
    if work.join(DLSS5_FILE).is_file() { Ok(()) } else { Err("The download could not be unpacked.".into()) }
}

#[tauri::command]
fn dlss5_progress() -> Option<u64> {
    *DLSS5_AT.lock().unwrap_or_else(|e| e.into_inner())
}

#[tauri::command]
fn stop_dlss5() {
    DLSS5_STOP.store(true, Ordering::Relaxed);
}

/// Darner's newest release in the browser.
#[tauri::command]
fn open_release_page() -> Result<(), String> {
    Command::new(windows_dir().join("explorer.exe")).arg(RELEASE_PAGE).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_launcher_page() -> Result<(), String> {
    Command::new(windows_dir().join("explorer.exe")).arg(LAUNCHER_PAGE).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_dlss5_project() -> Result<(), String> {
    Command::new(windows_dir().join("explorer.exe")).arg(DLSS5_PROJECT).spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// (A program started as administrator does not get the launcher's environment: the kit's folders are set in the command itself.)
fn heap_line(exe: &Path, env: &[(String, String)], mb: u32) -> String {
    let sets: String = env.iter().map(|(k, v)| format!("set \"{k}={v}\"&& ")).collect();
    format!("/c \"{sets}\"{}\" nv-profile --mb {mb} & echo. & pause\"", exe.display())
}

/// The NVIDIA shader heap set by `darner nv-profile --mb N`, which Windows asks an administrator's yes for.
/// (Async: the call only comes back once Windows' question is answered, and the window must not stand still for that long.)
#[tauri::command(async)]
fn set_heap(mb: u32) -> Result<(), String> {
    if ![1024, 2048].contains(&mb) {
        return Err("1024 or 2048".into());
    }
    static ASKING: Mutex<()> = Mutex::new(());
    let Ok(_one) = ASKING.try_lock() else { return Err("Windows is asking for the administrator's yes already. Look for its window.".into()) };
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    use windows::core::HSTRING;
    let exe = darner_exe();
    if !exe.is_file() {
        return Err(format!("{} is missing.", exe.display()));
    }
    let args = heap_line(&exe, &game_env(), mb);
    // SAFETY: plain strings; Windows shows its own question.
    let r = unsafe { ShellExecuteW(None, &HSTRING::from("runas"), &HSTRING::from(system32("cmd.exe").as_os_str()), &HSTRING::from(args), &HSTRING::from(kit().as_os_str()), SW_SHOWNORMAL) };
    if r.0 as isize <= 32 { Err("Windows did not start it (the question was answered no?)".into()) } else { Ok(()) }
}

#[tauri::command(async)]
fn clear_cache() -> Result<String, String> {
    let _one = alone();
    free()?;
    let c = cache();
    let before = system::folder_size(&c);
    if c.is_dir() {
        std::fs::remove_dir_all(&c).map_err(|e| format!("Not all of the cache could be deleted: {e}"))?;
    }
    Ok(format!("{:.1} GB cleared. The shaders are prepared again at the next start.", before as f64 / 1e9))
}

// ---- Saves ---------------------------------------------------------------------------------------------------------------------------------

#[tauri::command]
fn add_player() -> Result<(), String> {
    free()?;
    saves::add(&title_data())
}

#[tauri::command]
fn rename_player(id: String, name: String) -> Result<(), String> {
    free()?;
    saves::rename(&title_data(), &id, &name)
}

#[tauri::command(async)]
fn backup_saves() -> Result<String, String> {
    let _one = alone();
    let made = saves::backup(&title_data(), &backups_dir(), "")?.ok_or("There are no saves to back up yet.")?;
    Ok(format!("Backed up to {}", made.display()))
}

#[tauri::command(async)]
fn restore_backup(name: String) -> Result<String, String> {
    let _one = alone();
    free()?;
    saves::restore(&title_data(), &backups_dir(), &name)
}

#[tauri::command(async)]
fn import_saves(from: String, into: String) -> Result<String, String> {
    let _one = alone();
    free()?;
    let src_kit = match from.as_str() {
        "vodka-play" | "vodka-continued-play" => kit().parent().ok_or("no folder above")?.join(&from),
        _ => return Err("unknown source".into()),
    };
    saves::import(&title_data(), &backups_dir(), &src_kit.join("data").join(TITLE), &into, &from)
}

// ---- Mods ------------------------------------------------------------------------------------------------------------------------------------

fn list_mods() -> Vec<Value> {
    let mut out = Vec::new();
    for (dir, on) in [(mods_dir(), true), (mods_off_dir(), false)] {
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for e in rd.flatten() {
                let name = e.file_name().to_string_lossy().into_owned();
                let lower = name.to_ascii_lowercase();
                if e.path().is_file() && (lower.ends_with(".dll") || lower.ends_with(".asi")) {
                    out.push(json!({"name": name, "on": on, "bytes": e.metadata().map(|m| m.len()).unwrap_or(0)}));
                }
            }
        }
    }
    out
}

#[tauri::command]
fn toggle_mod(name: String, on: bool) -> Result<(), String> {
    if !one_name(&name) {
        return Err("not a mod".into());
    }
    free()?;
    let (from, to) = if on { (mods_off_dir(), mods_dir()) } else { (mods_dir(), mods_off_dir()) };
    std::fs::create_dir_all(&to).map_err(|e| e.to_string())?;
    if to.join(&name).exists() {
        return Err(format!("There is another {name} in {}. Move one of them away first.", to.display()));
    }
    std::fs::rename(from.join(&name), to.join(&name)).map_err(|e| format!("{name}: {e}"))
}

// ---- Updates: Darner built from its official source --------------------------------------------------------------------------------------

#[tauri::command(async)]
fn check_update() -> Result<Value, String> {
    let out = Command::new(system32("curl.exe"))
        .args(["-sS", "--max-time", "20", "-A", "darner-launcher", LATEST_RELEASE_API])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(format!("The release page did not answer: {}", String::from_utf8_lossy(&out.stderr).trim()));
    }
    let v: Value = serde_json::from_slice(&out.stdout).map_err(|e| format!("Unexpected answer from the release page: {e}"))?;
    let tag = v.get("tag_name").and_then(Value::as_str).ok_or("The release page named no version.")?.to_owned();
    let installed = version_record().get("tag").and_then(Value::as_str).map(str::to_owned);
    Ok(json!({
        "latest": tag,
        "installed": installed,
        "newer": installed.as_deref().is_none_or(|i| i < tag.as_str()),
        "published": v.get("published_at"),
        "notes": v.get("body"),
        "url": v.get("html_url"),
    }))
}

/// The update this launcher started, and how long the log was then.
static UPDATE: Mutex<Option<(Child, usize)>> = Mutex::new(None);

fn update_running() -> bool {
    // (PowerShell takes a while to get to the lock.)
    if let Ok(mut u) = UPDATE.lock()
        && u.as_mut().is_some_and(|(child, _)| matches!(child.try_wait(), Ok(None)))
    {
        return true;
    }
    // The script holds this file open while it builds.
    let lock = kit().join("update.lock");
    lock.exists() && std::fs::remove_file(&lock).is_err()
}

#[tauri::command]
fn start_update(tag: Option<String>, force: Option<bool>) -> Result<(), String> {
    if system::game_running(kit()) {
        return Err("Close the game first: the update replaces darner.exe.".into());
    }
    if update_running() {
        return Err("An update is being built already.".into());
    }
    let repo = repo().ok_or("Building an update needs Darner's source, with the launcher in it, in a folder named Darner beside this one. System can get it for you: Check for Updates, then Build Tools.")?;
    let script = repo.join("launcher").join("tools").join("update-darner.ps1");
    if !script.is_file() {
        return Err(format!("{} is missing.", script.display()));
    }
    let missing = tools::missing();
    if !missing.is_empty() {
        return Err(format!("The build needs something first: {}. System says how to get it.", missing.join(", ")));
    }
    let mut args: Vec<String> =
        ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"].iter().map(|s| s.to_string()).chain([script.to_string_lossy().into_owned(), "-Kit".into(), kit().to_string_lossy().into_owned()]).collect();
    if let Some(t) = tag.filter(|t| !t.is_empty()) {
        if !is_tag(&t) {
            return Err(format!("Unexpected release name \"{t}\"."));
        }
        args.push("-Tag".into());
        args.push(t);
    }
    if force == Some(true) {
        args.push("-Force".into());
    }
    // No window of its own: the launcher shows the build's log as it goes (update_log). It goes on if the launcher is closed.
    args.push("-NoPause".into());
    let _ = std::fs::remove_file(kit().join("update-status.json"));
    let log = files::read_text(&update_log_file()).len();
    let child = Command::new(system32("WindowsPowerShell\\v1.0\\powershell.exe"))
        .args(&args)
        .current_dir(kit())
        .env("PATH", tools::path_with_tools())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("powershell.exe: {e}"))?;
    if let Ok(mut u) = UPDATE.lock() {
        *u = Some((child, log));
    }
    Ok(())
}

fn update_log_file() -> PathBuf {
    kit().join("logs").join("update-darner.log")
}

/// The running (or last) update's log: the lines since its start, at most the last `lines`, the step it is at, and whether it still runs.
#[tauri::command(async)]
fn update_log(lines: Option<usize>) -> Value {
    let text = files::read_text(&update_log_file());
    // (Not the run before, while the new one has written nothing yet.)
    let from = UPDATE.lock().ok().and_then(|u| u.as_ref().map(|(_, at)| *at)).unwrap_or(0);
    let text = text.get(from..).unwrap_or(&text);
    let run = text.rfind("=== Darner update").map_or(text, |at| &text[text[..at].rfind('\n').map_or(0, |n| n + 1)..]);
    let all: Vec<&str> = run.lines().collect();
    let step = all.iter().rev().find_map(|l| {
        let at = l.find(" [")?;
        let rest = &l[at + 2..];
        let (n, rest) = rest.split_once('/')?;
        let (total, what) = rest.split_once("] ")?;
        Some(json!({"n": n.parse::<u32>().ok()?, "of": total.parse::<u32>().ok()?, "what": what}))
    });
    let keep = lines.unwrap_or(400);
    let tail = all[all.len().saturating_sub(keep)..].join("\n");
    json!({
        "running": update_running(),
        "step": step,
        "text": tail,
        "total": all.len(),
        "status": json_file(&kit().join("update-status.json")),
    })
}

#[tauri::command(async)]
fn rollback(name: String) -> Result<String, String> {
    let _one = alone();
    free()?;
    if !one_name(&name) {
        return Err("not a version".into());
    }
    let dir = kit().join("versions").join(&name);
    let exe = dir.join("darner.exe");
    if !exe.is_file() {
        return Err("There is no such version.".into());
    }
    // What runs now (if it is there) is kept as a version too, then the chosen one is put in its place.
    let now = version_record();
    let part = |key: &str| now.get(key).and_then(Value::as_str).unwrap_or("").to_owned();
    let now_name = if !is_tag(&part("tag")) || !part("commit").chars().all(|c| c.is_ascii_hexdigit()) { format!("unknown_{}", saves::stamp()) } else { format!("{}_{}", part("tag"), part("commit").chars().take(8).collect::<String>()) };
    let keep = kit().join("versions").join(&now_name);
    if darner_exe().is_file() && !keep.join("darner.exe").is_file() {
        std::fs::create_dir_all(&keep).map_err(|e| e.to_string())?;
        std::fs::copy(darner_exe(), keep.join("darner.exe")).map_err(|e| e.to_string())?;
        std::fs::write(keep.join("darner-version.json"), serde_json::to_string_pretty(&now).unwrap_or_default()).map_err(|e| e.to_string())?;
    }
    // (Copied beside it first: a full disk leaves the one that works.)
    let new = kit().join("darner.exe.new");
    std::fs::copy(&exe, &new).and_then(|_| std::fs::rename(&new, darner_exe())).map_err(|e| {
        let _ = std::fs::remove_file(&new);
        if e.kind() == std::io::ErrorKind::PermissionDenied {
            return "darner.exe is in use, so nothing was changed. If a download or another console window of it is open, wait for it to finish and try again.".to_owned();
        }
        format!("darner.exe was not changed: {e}")
    })?;
    let record = json_file(&dir.join("darner-version.json")).unwrap_or_else(|| json!({"tag": name.split('_').next()}));
    files::save_atomic(&kit().join("darner-version.json"), &serde_json::to_string_pretty(&record).unwrap_or_default())?;
    Ok(format!("darner.exe is {name} again."))
}

#[tauri::command(async)]
fn versions() -> Vec<Value> {
    let mut out: Vec<Value> = std::fs::read_dir(kit().join("versions"))
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.path().join("darner.exe").is_file())
                .map(|e| {
                    let rec = json_file(&e.path().join("darner-version.json"));
                    json!({"name": e.file_name().to_string_lossy(), "record": rec})
                })
                .collect()
        })
        .unwrap_or_default();
    out.sort_by(|a, b| b["name"].as_str().cmp(&a["name"].as_str()));
    out
}

/// What to do with the window as the game comes and goes.
#[derive(Debug, PartialEq)]
enum Turn {
    Away,
    Back,
}

/// Follows whether the game runs, one look after another.
struct Watch {
    playing: bool,
    gone: u32,
}

impl Watch {
    /// The game counts as over when it was not there three times running: Darner may end and start itself again.
    fn look(&mut self, running: bool) -> Option<Turn> {
        self.gone = if running { 0 } else { self.gone + 1 };
        if running && !self.playing {
            self.playing = true;
            return Some(Turn::Away);
        }
        if self.playing && self.gone >= 3 {
            self.playing = false;
            return Some(Turn::Back);
        }
        None
    }
}

/// Minimizes the launcher when the game starts and brings it back when the game has ended ("minimize" of launcher-config.json, on unless it is
/// false). Here and not in the page: a hidden page's timers may run only once a minute. A window the player opened or minimized
/// themselves is left as it is.
fn out_of_the_way(w: &tauri::WebviewWindow) {
    let mut watch = Watch { playing: system::game_running(kit()), gone: 0 };
    let mut ours = false;
    loop {
        std::thread::sleep(Duration::from_secs(1));
        let hidden = w.is_minimized().unwrap_or(false);
        ours &= hidden;
        match watch.look(system::game_running(kit())) {
            Some(Turn::Away) if !hidden && config().get("minimize") != Some(&Value::Bool(false)) => ours = w.minimize().is_ok(),
            Some(Turn::Back) if ours => {
                let _ = w.unminimize();
                let _ = w.set_focus();
                ours = false;
            }
            _ => {}
        }
    }
}

/// A window with a message, for when the launcher's own can't be shown.
fn say(text: &str) {
    use windows::Win32::UI::WindowsAndMessaging::{MB_ICONERROR, MessageBoxW};
    use windows::core::{HSTRING, w};
    // SAFETY: plain strings.
    unsafe { MessageBoxW(None, &HSTRING::from(text), w!("Darner Launcher"), MB_ICONERROR) };
}

/// Set once the window is up.
static OPENED: AtomicBool = AtomicBool::new(false);

/// How often a launcher without a window starts itself again before it says so.
const AGAIN: u32 = 2;
const AGAIN_ARG: &str = "--again=";

/// Which start this is: 0 for the player's own.
fn starts_so_far(args: impl Iterator<Item = String>) -> u32 {
    args.filter_map(|a| a.strip_prefix(AGAIN_ARG)?.parse().ok()).next().unwrap_or(0)
}

/// WebView2 can, rarely, hang while it starts. This launcher would then stay without a window and still count as the open one, so that
/// starting it again did nothing either. It clears what hangs away and starts itself again instead.
fn not_without_a_window(webview: PathBuf, so_far: u32) {
    let last = so_far >= AGAIN;
    std::thread::sleep(Duration::from_secs(if last { 30 } else { 15 }));
    if OPENED.load(Ordering::Relaxed) {
        return;
    }
    if !last && let Ok(exe) = std::env::current_exe() {
        system::end_webview(&webview);
        // (Without options for the browser from elsewhere: one of them may be what stops it.)
        let next = Command::new(exe).arg(format!("{AGAIN_ARG}{}", so_far + 1)).env_remove("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").spawn();
        if next.is_ok() {
            std::process::exit(0);
        }
    }
    say("The launcher's window did not open: Microsoft's WebView2 did not start.\n\nClick OK, then start the launcher again. If it never opens, install Microsoft's WebView2 Runtime.");
    // (It may have opened while the message was read.)
    if !OPENED.load(Ordering::Relaxed) {
        std::process::exit(1);
    }
}

/// A launcher that was closed a moment ago leaves its WebView2 busy with the folder for a little while, and one started into that can hang. The
/// lock file is there for as long as the folder is in use.
fn until_let_go(webview: &Path, longest: Duration) {
    let lock = webview.join("EBWebView").join("lockfile");
    let since = Instant::now();
    while lock.exists() && since.elapsed() < longest {
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// Whether a launcher of this kit is open already: its window is brought to the front then.
fn open_already(kit: &Path, own: &Path) -> bool {
    use windows::Win32::Foundation::{ERROR_ALREADY_EXISTS, GetLastError};
    use windows::Win32::System::Threading::CreateMutexW;
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowExW, GetWindowThreadProcessId, IsIconic, SW_RESTORE, SetForegroundWindow, ShowWindow};
    use windows::core::{HSTRING, w};
    let name = format!("darner-launcher:{}", kit.to_string_lossy().to_lowercase().replace('\\', "/"));
    // SAFETY: plain strings; the mutex is kept until the launcher ends, which is what it is for.
    unsafe {
        let made = CreateMutexW(None, false, &HSTRING::from(name));
        if made.is_err() || GetLastError() != ERROR_ALREADY_EXISTS {
            return false;
        }
        // (Another play folder's launcher has a window of the same name.)
        let mut last = None;
        while let Ok(w) = FindWindowExW(None, last, w!("Tauri Window"), w!("Darner Launcher")) {
            let mut id = 0;
            GetWindowThreadProcessId(w, Some(&mut id));
            if system::program_of(id).is_some_and(|p| p.parent().is_some_and(|d| d.as_os_str().eq_ignore_ascii_case(own.as_os_str()))) {
                if IsIconic(w).as_bool() {
                    let _ = ShowWindow(w, SW_RESTORE);
                }
                let _ = SetForegroundWindow(w);
                break;
            }
            last = Some(w);
        }
        true
    }
}

fn main() {
    // (Without a console, a start that fails would show nothing at all.)
    std::panic::set_hook(Box::new(|why| say(&format!("The launcher had to stop.\n\n{why}\n\nIf it never opens, install Microsoft's WebView2 Runtime and try again."))));
    let exe = std::env::current_exe().expect("own path");
    let kit = std::env::var_os("DARNER_LAUNCHER_KIT").map(PathBuf::from).unwrap_or_else(|| exe.parent().expect("own folder").to_owned());
    let so_far = starts_so_far(std::env::args().skip(1));
    if so_far > 0 {
        // (The one that started this is on its way out, and counts as the open one until then.)
        std::thread::sleep(Duration::from_secs(1));
    }
    if open_already(&kit, exe.parent().expect("own folder")) {
        return;
    }
    // Nothing of the launcher's own goes to the real AppData or Temp: WebView2's folder and temporary files stay in the kit.
    for (name, value) in [("LOCALAPPDATA", kit.join("localappdata")), ("TEMP", kit.join("temp")), ("TMP", kit.join("temp"))] {
        let _ = std::fs::create_dir_all(&value);
        // SAFETY: before any other thread is started.
        unsafe { std::env::set_var(name, &value) };
    }
    let webview = kit.join("localappdata").join("darner-launcher");
    let _ = PATHS.set(Paths { kit });
    until_let_go(&webview, Duration::from_secs(5));
    let folder = webview.clone();
    std::thread::spawn(move || not_without_a_window(folder, so_far));
    tauri::Builder::default()
        .setup(move |app| {
            let w = tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::App("index.html".into()))
                .title("Darner Launcher")
                .inner_size(1096.0, 693.0)
                .min_inner_size(960.0, 600.0)
                .decorations(false)
                .data_directory(webview.clone())
                .visible(false)
                .build()?;
            let _ = w.show();
            OPENED.store(true, Ordering::Relaxed);
            std::thread::spawn(move || out_of_the_way(&w));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            state,
            running,
            nv_profile,
            set_values,
            set_dlss5,
            set_config,
            play,
            pick_game_folder,
            set_game_folder,
            open,
            darner_tool,
            get_dlss5,
            dlss5_progress,
            stop_dlss5,
            open_release_page,
            open_dlss5_project,
            open_launcher_page,
            set_heap,
            clear_cache,
            add_player,
            rename_player,
            backup_saves,
            restore_backup,
            import_saves,
            toggle_mod,
            check_update,
            tools::build_tools,
            tools::get_tool,
            tools::get_source,
            selfupdate::check_launcher,
            selfupdate::update_launcher,
            start_update,
            update_log,
            rollback,
            versions
        ])
        .run(tauri::generate_context!())
        .expect("the launcher could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_and_tags_lead_nowhere_else() {
        for bad in ["", ".", "..", " . ", "a/b", "a\\b", "C:", "C:x", "x:y", "..x", "a\0b"] {
            assert!(!one_name(bad), "{bad:?}");
        }
        assert!(one_name("v2026.12.28.01_49ed2156") && one_name("My Mod (1).asi") && one_name(".hidden"));
        for bad in ["", "v", "-Force", "v-Force", "v2026.12.30.01 -Kit x", "v1/../..", "v2026;calc", "2026.12.30.01"] {
            assert!(!is_tag(bad), "{bad:?}");
        }
        assert!(is_tag("v2026.12.30.01"));
    }

    #[test]
    fn starts_are_counted() {
        let n = |a: &[&str]| starts_so_far(a.iter().map(|s| s.to_string()));
        assert_eq!([n(&[]), n(&["x", "--again=1"]), n(&["--again=2"]), n(&["--again="]), n(&["--again=-1"])], [0, 1, 2, 0, 0]);
    }

    #[test]
    fn a_busy_webview_folder_is_waited_for() {
        let dir = std::env::temp_dir().join(format!("darner-launcher-lock-{}", std::process::id()));
        let lock = dir.join("EBWebView").join("lockfile");
        std::fs::create_dir_all(lock.parent().unwrap()).unwrap();
        let took = |longest| {
            let t = Instant::now();
            until_let_go(&dir, Duration::from_millis(longest));
            t.elapsed().as_millis()
        };
        assert!(took(5000) < 200);
        std::fs::write(&lock, "").unwrap();
        assert!((300..2000).contains(&took(300)));
        let l = lock.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(400));
            std::fs::remove_file(l).unwrap();
        });
        assert!((300..3000).contains(&took(5000)));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn windows_own_programs_are_named_in_full() {
        for p in [system32("cmd.exe"), system32("WindowsPowerShell\\v1.0\\powershell.exe"), system32("curl.exe"), system32("tar.exe"), windows_dir().join("explorer.exe")] {
            assert!(p.is_absolute() && p.is_file(), "{}", p.display());
        }
    }

    #[test]
    fn the_game_is_found_near_the_picked_folder() {
        let top = std::env::temp_dir().join(format!("darner game {}", std::process::id()));
        let game = top.join("Spiele é").join("Game & co");
        std::fs::create_dir_all(game.join("sub")).unwrap();
        std::fs::create_dir_all(top.join("a").join("b").join("c")).unwrap();
        assert_eq!(game_near(&top), None);
        std::fs::write(game.join(GAME_EXE), "").unwrap();
        for picked in [&top, &top.join("Spiele é"), &game, &game.join("sub")] {
            assert_eq!(game_near(picked).as_ref(), Some(&game), "{}", picked.display());
        }
        assert_eq!(game_near(&top.join("a")), None);
        assert_eq!(game_near(&top.join("not there")), None);
        // The file is made once, and never written over.
        let file = top.join("game-dir.txt");
        make_game_dir(&file, &game).unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), format!("{}\r\n", game.display()));
        for there in ["D:\\Other\r\n", ""] {
            std::fs::write(&file, there).unwrap();
            assert!(make_game_dir(&file, &game).is_err());
            assert_eq!(std::fs::read_to_string(&file).unwrap(), there);
        }
        std::fs::remove_dir_all(&top).unwrap();
    }

    /// The console line runs a program whose path has a space, and hands it its argument.
    #[test]
    fn a_tool_s_line_is_read_by_cmd() {
        let dir = std::env::temp_dir().join(format!("darner launcher {}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("darner.cmd");
        std::fs::write(&exe, "@echo ran %1\r\n").unwrap();
        let out = Command::new("cmd.exe").raw_arg(tool_line(&exe, "get-xess")).stdin(std::process::Stdio::null()).output().unwrap();
        let said = String::from_utf8_lossy(&out.stdout).into_owned();
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(said.contains("ran get-xess"), "{said}{}", String::from_utf8_lossy(&out.stderr));
    }

    #[test]
    fn the_window_goes_once_and_comes_back_once() {
        let mut w = Watch { playing: false, gone: 0 };
        let turns: Vec<_> = "..##.#..##...##...".chars().map(|c| w.look(c == '#')).enumerate().filter_map(|(i, t)| Some((i, t?))).collect();
        assert_eq!(turns, [(2, Turn::Away), (12, Turn::Back), (13, Turn::Away), (17, Turn::Back)]);
        // The launcher opened while the game runs stays.
        let mut w = Watch { playing: true, gone: 0 };
        assert_eq!(w.look(true), None);
    }

    /// A file that is gone, a server that is not there, and one that sends something else: each is an error, and none leaves a DLL.
    #[test]
    fn a_download_that_goes_wrong_says_so() {
        let dir = std::env::temp_dir().join(format!("darner-launcher-dl-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let at = server.local_addr().unwrap();
        std::thread::spawn(move || {
            for s in server.incoming() {
                use std::io::{Read, Write};
                let mut s = s.unwrap();
                let mut asked = [0u8; 2048];
                let n = s.read(&mut asked).unwrap();
                let gone = String::from_utf8_lossy(&asked[..n]).contains("/gone");
                let _ = s.write_all(if gone { b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n" } else { b"HTTP/1.1 200 OK\r\nContent-Length: 5\r\nConnection: close\r\n\r\nhello" });
            }
        });
        for url in [format!("http://{at}/gone"), format!("http://{at}/other"), "http://nowhere.invalid/x".to_owned()] {
            let e = download_dlss5(&url, &dir).unwrap_err();
            assert!(e.starts_with("The download failed: ") && e.len() > 25, "{url}: {e}");
            assert!(!dir.join(DLSS5_FILE).exists());
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// The same for the line an administrator's console is given.
    #[test]
    fn the_heap_s_line_is_read_by_cmd() {
        let dir = std::env::temp_dir().join(format!("darner (x86) & launcher {}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("darner.cmd");
        std::fs::write(&exe, "@echo ran %* in \"%DARNER_HOME%\"\r\n").unwrap();
        let home = dir.to_string_lossy().into_owned();
        let line = heap_line(&exe, &[("DARNER_HOME".into(), home.clone())], 2048);
        let out = Command::new("cmd.exe").raw_arg(line).stdin(std::process::Stdio::null()).output().unwrap();
        let said = String::from_utf8_lossy(&out.stdout).into_owned();
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(said.contains(&format!("ran nv-profile --mb 2048 in \"{home}\"")), "{said}{}", String::from_utf8_lossy(&out.stderr));
    }
}
