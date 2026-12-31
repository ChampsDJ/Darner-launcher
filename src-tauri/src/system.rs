//! What the launcher shows about this PC: the graphics card, processor, memory, pagefile, and whether the game is running.
use serde::Serialize;
use std::path::Path;

#[derive(Serialize, Default, Clone)]
pub struct Gpu {
    pub name: String,
    pub vram_mb: u64,
    pub driver: String,
    pub nvidia: bool,
}

#[derive(Serialize, Default, Clone)]
pub struct Pc {
    pub gpus: Vec<Gpu>,
    pub cpu: String,
    pub ram_mb: u64,
    pub pagefile: String,
}

pub fn pc() -> Pc {
    Pc { gpus: gpus(), cpu: cpu_name(), ram_mb: ram_mb(), pagefile: pagefile() }
}

fn gpus() -> Vec<Gpu> {
    use windows::Win32::Graphics::Dxgi::*;
    let mut out = Vec::new();
    // SAFETY: plain DXGI enumeration; every returned interface is released by its drop.
    unsafe {
        let Ok(factory) = CreateDXGIFactory1::<IDXGIFactory1>() else { return out };
        let mut i = 0;
        while let Ok(adapter) = factory.EnumAdapters1(i) {
            i += 1;
            let Ok(desc) = adapter.GetDesc1() else { continue };
            if desc.Flags & (DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32) != 0 {
                continue;
            }
            let name = String::from_utf16_lossy(&desc.Description).trim_end_matches('\0').trim().to_owned();
            let nvidia = desc.VendorId == 0x10DE;
            // The user-mode driver version (e.g. 32.0.16.2147); NVIDIA's own number is its last five digits (621.47).
            let driver = adapter
                .CheckInterfaceSupport(&<IDXGIDevice as windows::core::Interface>::IID)
                .ok()
                .map(|v| {
                    let v = v as u64;
                    let (a, b, c, d) = (v >> 48, (v >> 32) & 0xffff, (v >> 16) & 0xffff, v & 0xffff);
                    if nvidia {
                        let n = (c % 10) * 10000 + d;
                        format!("{}.{:02}", n / 100, n % 100)
                    } else {
                        format!("{a}.{b}.{c}.{d}")
                    }
                })
                .unwrap_or_default();
            out.push(Gpu { name, vram_mb: (desc.DedicatedVideoMemory as u64) >> 20, driver, nvidia });
        }
    }
    // The card games run on first: a processor's own graphics come after it.
    out.sort_by_key(|g: &Gpu| std::cmp::Reverse(g.vram_mb));
    out
}

fn cpu_name() -> String {
    reg_string(r"HARDWARE\DESCRIPTION\System\CentralProcessor\0", "ProcessorNameString").map(|s| s.trim().to_owned()).unwrap_or_default()
}

fn reg_string(key: &str, value: &str) -> Option<String> {
    use windows::Win32::System::Registry::*;
    use windows::core::HSTRING;
    let mut buf = vec![0u16; 512];
    let mut len = (buf.len() * 2) as u32;
    // SAFETY: the buffer is as long as `len` says.
    let r = unsafe {
        RegGetValueW(HKEY_LOCAL_MACHINE, &HSTRING::from(key), &HSTRING::from(value), RRF_RT_REG_SZ, None, Some(buf.as_mut_ptr().cast()), Some(&mut len))
    };
    if r.is_err() {
        return None;
    }
    let n = (len as usize / 2).saturating_sub(1);
    Some(String::from_utf16_lossy(&buf[..n.min(buf.len())]))
}

fn reg_multi(key: &str, value: &str) -> Option<Vec<String>> {
    use windows::Win32::System::Registry::*;
    use windows::core::HSTRING;
    let mut buf = vec![0u16; 2048];
    let mut len = (buf.len() * 2) as u32;
    // SAFETY: as above.
    let r = unsafe {
        RegGetValueW(HKEY_LOCAL_MACHINE, &HSTRING::from(key), &HSTRING::from(value), RRF_RT_REG_MULTI_SZ, None, Some(buf.as_mut_ptr().cast()), Some(&mut len))
    };
    if r.is_err() {
        return None;
    }
    let text = String::from_utf16_lossy(&buf[..(len as usize / 2).min(buf.len())]);
    Some(text.split('\0').filter(|s| !s.is_empty()).map(str::to_owned).collect())
}

fn ram_mb() -> u64 {
    use windows::Win32::System::SystemInformation::*;
    let mut m = MEMORYSTATUSEX { dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    // SAFETY: the structure's length is set.
    if unsafe { GlobalMemoryStatusEx(&mut m) }.is_ok() { m.ullTotalPhys >> 20 } else { 0 }
}

/// The pagefile as Windows keeps it: "System managed", sizes, or none.
fn pagefile() -> String {
    let key = r"SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management";
    let auto = {
        use windows::Win32::System::Registry::*;
        use windows::core::HSTRING;
        let mut v: u32 = 0;
        let mut len = 4u32;
        // SAFETY: a DWORD into a u32.
        let r = unsafe {
            RegGetValueW(HKEY_LOCAL_MACHINE, &HSTRING::from(key), &HSTRING::from("AutomaticManagedPagefile"), RRF_RT_REG_DWORD, None, Some((&mut v as *mut u32).cast()), Some(&mut len))
        };
        r.is_ok() && v == 1
    };
    if auto {
        return "System managed".into();
    }
    match reg_multi(key, "PagingFiles") {
        Some(files) if !files.is_empty() => files
            .iter()
            .map(|f| {
                let parts: Vec<&str> = f.split_whitespace().collect();
                match parts.as_slice() {
                    // (Windows' own words for "system managed size on every drive".)
                    ["?:\\pagefile.sys"] => "System managed".to_owned(),
                    [path, "0", "0"] => format!("{path} system managed"),
                    [path, min, max] => format!("{path} {min}–{max} MB"),
                    _ => f.clone(),
                }
            })
            .collect::<Vec<_>>()
            .join(", "),
        _ => "None".into(),
    }
}

/// darner.exe's commands that are not the game: what the launcher's buttons start.
const TOOLS: [&str; 5] = ["get-xess", "get-dlss", "get-fsr", "zip-logs", "nv-profile"];

fn is_tool(command_line: &str) -> bool {
    // What stands after the program's own name, which is in quotes or ends at a space.
    let line = command_line.trim_start();
    let rest = match line.strip_prefix('"') {
        Some(l) => l.split_once('"').map_or("", |(_, r)| r),
        None => line.split_once(' ').map_or("", |(_, r)| r),
    };
    rest.split_whitespace().any(|w| TOOLS.contains(&w.trim_matches('"')))
}

/// The file a process runs from.
pub fn program_of(id: u32) -> Option<std::path::PathBuf> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::*;
    let mut buf = vec![0u16; 1024];
    let mut len = buf.len() as u32;
    // SAFETY: the buffer is as long as `len` says, and the handle is closed.
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, id).ok()?;
        let r = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len);
        let _ = CloseHandle(h);
        r.ok()?;
    }
    Some(String::from_utf16_lossy(&buf[..len as usize]).into())
}

/// The line a process was started with.
fn command_line(process: windows::Win32::Foundation::HANDLE) -> Option<String> {
    use windows::Wdk::System::Threading::{NtQueryInformationProcess, PROCESSINFOCLASS};
    use windows::Win32::Foundation::UNICODE_STRING;
    const COMMAND_LINE: PROCESSINFOCLASS = PROCESSINFOCLASS(60);
    // (As u64: the answer begins with a structure that holds a pointer.)
    let mut buf = vec![0u64; 9000];
    // SAFETY: the buffer is as long as said, and the string the answer points to lies in it.
    unsafe {
        let r = NtQueryInformationProcess(process, COMMAND_LINE, buf.as_mut_ptr().cast(), (buf.len() * 8) as u32, std::ptr::null_mut());
        if r.is_err() {
            return None;
        }
        let s = &*buf.as_ptr().cast::<UNICODE_STRING>();
        if s.Buffer.is_null() {
            return None;
        }
        Some(String::from_utf16_lossy(std::slice::from_raw_parts(s.Buffer.0, s.Length as usize / 2)))
    }
}

/// Ends the WebView2 programs that work in this launcher's own folder, and no others.
pub fn end_webview(folder: &Path) {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::*;
    use windows::Win32::System::Threading::*;
    let folder = folder.to_string_lossy().to_lowercase();
    // SAFETY: a snapshot walked with sizes set, every handle closed.
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut ok = Process32FirstW(snap, &mut e).is_ok();
        while ok {
            if String::from_utf16_lossy(&e.szExeFile).trim_end_matches('\0').eq_ignore_ascii_case("msedgewebview2.exe")
                && let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE, false, e.th32ProcessID)
            {
                if command_line(h).is_some_and(|l| l.to_lowercase().contains(&folder)) {
                    let _ = TerminateProcess(h, 1);
                }
                let _ = CloseHandle(h);
            }
            ok = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
}

/// Whether the game of this kit runs: `darner.exe` beside the launcher, or the game's own `native\darner.exe`.
pub fn game_running(kit: &Path) -> bool {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::*;
    use windows::Win32::System::Threading::*;
    let wanted = [kit.join("darner.exe"), kit.join("native").join("darner.exe")];
    let wanted: Vec<String> = wanted.iter().map(|p| p.to_string_lossy().to_ascii_lowercase()).collect();
    // SAFETY: a snapshot walked with sizes set, every handle closed.
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return false };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut found = false;
        let mut ok = Process32FirstW(snap, &mut e).is_ok();
        while ok {
            let name = String::from_utf16_lossy(&e.szExeFile).trim_end_matches('\0').to_ascii_lowercase();
            if name == "darner.exe"
                && let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, e.th32ProcessID)
            {
                let mut buf = vec![0u16; 1024];
                let mut len = buf.len() as u32;
                if QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len).is_ok() {
                    let path = String::from_utf16_lossy(&buf[..len as usize]).to_ascii_lowercase();
                    if wanted.contains(&path) && !command_line(h).is_some_and(|l| is_tool(&l)) {
                        found = true;
                    }
                }
                let _ = CloseHandle(h);
            }
            if found {
                break;
            }
            ok = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
        found
    }
}

/// Bytes of the files under a folder.
pub fn folder_size(dir: &Path) -> u64 {
    let Ok(rd) = std::fs::read_dir(dir) else { return 0 };
    rd.flatten()
        .map(|e| match e.file_type() {
            Ok(t) if t.is_dir() => folder_size(&e.path()),
            Ok(_) => e.metadata().map(|m| m.len()).unwrap_or(0),
            Err(_) => 0,
        })
        .sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_tool_is_not_the_game() {
        assert!(is_tool(r#""D:\my games\darner.exe" get-xess "#) && is_tool(r"D:\Darner-play\darner.exe  nv-profile --mb 2048"));
        assert!(!is_tool(r#""D:\get-xess\my get-xess kit\darner.exe""#) && !is_tool(r"darner.exe run") && !is_tool(""));
    }

    #[test]
    fn this_process_s_own_file_is_found() {
        assert_eq!(program_of(std::process::id()), std::env::current_exe().ok());
    }

    #[test]
    fn this_process_s_own_line_is_read() {
        // SAFETY: the pseudo handle of this process.
        let line = command_line(unsafe { windows::Win32::System::Threading::GetCurrentProcess() }).unwrap();
        assert!(line.contains("darner_launcher"), "{line}");
    }
}
