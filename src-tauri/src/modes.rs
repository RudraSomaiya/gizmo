//! Modes (routines): named sets of actions, like "Study" or "Valorant".
//!
//! Starting a mode can turn on Do Not Disturb, open apps and links, close distracting apps,
//! set volume and brightness, and end itself after a while. Ending it can close the apps it
//! opened and put the settings back. Modes are saved in `modes.json` in Gizmo's data folder
//! (the voice engine reads it too); the running mode is in `active_mode.json`, so it survives
//! a restart.

use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ModeApp {
    pub name: String,
    pub path: String,
    pub args: Option<String>,
    /// Exe file name (e.g. "Discord.exe"), used to tell whether it's running and to close it.
    pub executable: Option<String>,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Mode {
    pub id: String,
    pub name: String,
    pub icon: String,
    /// Other things the user may say for this mode ("gaming", "valo").
    pub aliases: Vec<String>,
    pub dnd: bool,
    pub apps: Vec<ModeApp>,
    pub links: Vec<String>,
    pub close_apps: Vec<ModeApp>,
    pub volume: Option<u32>,
    pub brightness: Option<u32>,
    pub end_after_minutes: Option<u32>,
    /// When the mode ends: close the apps it opened.
    pub end_close_apps: bool,
    /// When the mode ends: put DND, volume and brightness back.
    pub end_revert: bool,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Snapshot {
    dnd_profile: Option<String>,
    volume: Option<f32>,
    brightness: Option<u32>,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ActiveMode {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub started_at: i64,
    pub ends_at: Option<i64>,
    snapshot: Snapshot,
    /// Exe names the mode opened that weren't running before it started.
    launched: Vec<String>,
}

static ACTIVE: Mutex<Option<ActiveMode>> = Mutex::new(None);
/// Set once the saved mode has been read back from disk.
static LOADED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

fn now_ms() -> i64 {
    crate::utils::get_now_ms()
}

fn data_dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok()
}

fn read_json<T: for<'de> Deserialize<'de>>(path: Option<PathBuf>) -> Option<T> {
    serde_json::from_str(&std::fs::read_to_string(path?).ok()?).ok()
}

fn write_json<T: Serialize>(path: Option<PathBuf>, value: &T) {
    let Some(path) = path else { return };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(text) = serde_json::to_string_pretty(value) {
        let tmp = path.with_extension("tmp");
        if std::fs::write(&tmp, text).is_ok() {
            let _ = std::fs::rename(&tmp, &path);
        }
    }
}

pub fn load_modes(app: &AppHandle) -> Vec<Mode> {
    read_json(data_dir(app).map(|d| d.join("modes.json"))).unwrap_or_default()
}

fn save_active(app: &AppHandle, active: Option<&ActiveMode>) {
    let path = data_dir(app).map(|d| d.join("active_mode.json"));
    match active {
        Some(a) => write_json(path, a),
        None => {
            if let Some(p) = path {
                let _ = std::fs::remove_file(p);
            }
        }
    }
}

fn emit_active(app: &AppHandle) {
    let active = ACTIVE.lock().ok().and_then(|a| a.clone());
    let _ = app.emit("mode-changed", active);
}

// ---- Windows Do Not Disturb (the shell's QuietHoursSettings COM object) ----------------------

mod dnd {
    use windows::core::{GUID, HRESULT, PCWSTR, PWSTR};
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_INPROC_SERVER, CLSCTX_LOCAL_SERVER, COINIT_APARTMENTTHREADED};

    const CLSID: GUID = GUID::from_u128(0xf53321fa_34f8_4b7f_b9a3_361877cb94cf);
    const IID: GUID = GUID::from_u128(0x6bff4732_81ec_4ffb_ae67_b6c1bc29631f);
    pub const ON: &str = "Microsoft.QuietHoursProfile.PriorityOnly";
    pub const OFF: &str = "Microsoft.QuietHoursProfile.Unrestricted";

    type GetFn = unsafe extern "system" fn(*mut core::ffi::c_void, *mut PWSTR) -> HRESULT;
    type PutFn = unsafe extern "system" fn(*mut core::ffi::c_void, PCWSTR) -> HRESULT;
    type ReleaseFn = unsafe extern "system" fn(*mut core::ffi::c_void) -> u32;

    /// Runs `f` with the raw object and its vtable on a fresh COM apartment thread.
    fn with<T: Send + 'static>(f: impl FnOnce(*mut core::ffi::c_void, *const usize) -> Option<T> + Send + 'static) -> Option<T> {
        std::thread::spawn(move || unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let unknown: windows::core::IUnknown = CoCreateInstance(&CLSID, None, CLSCTX_INPROC_SERVER | CLSCTX_LOCAL_SERVER).ok()?;
            let mut obj: *mut core::ffi::c_void = std::ptr::null_mut();
            windows::core::Interface::query(&unknown, &IID, &mut obj).ok().ok()?;
            let vtable = *(obj as *const *const usize);
            let out = f(obj, vtable);
            let release: ReleaseFn = std::mem::transmute(*vtable.add(2));
            release(obj);
            out
        })
        .join()
        .ok()
        .flatten()
    }

    pub fn profile() -> Option<String> {
        with(|obj, vtable| unsafe {
            let get: GetFn = std::mem::transmute(*vtable.add(3));
            let mut out = PWSTR::null();
            get(obj, &mut out).ok().ok()?;
            let value = out.to_string().ok();
            CoTaskMemFree(Some(out.0 as *const _));
            value
        })
    }

    pub fn set_profile(profile: &str) -> bool {
        let wide: Vec<u16> = profile.encode_utf16().chain(std::iter::once(0)).collect();
        with(move |obj, vtable| unsafe {
            let put: PutFn = std::mem::transmute(*vtable.add(4));
            put(obj, PCWSTR(wide.as_ptr())).ok().ok()
        })
        .is_some()
    }
}

pub fn dnd_on() -> bool {
    dnd::profile().is_some_and(|p| p != dnd::OFF)
}

#[tauri::command]
pub fn get_dnd() -> bool {
    dnd_on()
}

#[tauri::command]
pub fn set_dnd(on: bool) -> bool {
    dnd::set_profile(if on { dnd::ON } else { dnd::OFF })
}

// ---- running apps ----------------------------------------------------------------------------

fn exe_name(executable: &Option<String>, path: &str) -> Option<String> {
    let raw = executable.clone().filter(|e| !e.trim().is_empty()).or_else(|| {
        path.to_lowercase().ends_with(".exe").then(|| path.to_string())
    })?;
    std::path::Path::new(&raw).file_name().map(|n| n.to_string_lossy().to_lowercase())
}

/// Top-level windows by exe name (lowercase).
fn windows_by_exe() -> Vec<(isize, String)> {
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM};
    use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindow, GetWindowThreadProcessId, IsWindowVisible, GW_OWNER};

    unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> windows::core::BOOL {
        let list = &mut *(lparam.0 as *mut Vec<(isize, u32)>);
        let owned = GetWindow(hwnd, GW_OWNER).is_ok_and(|o| !o.0.is_null());
        if IsWindowVisible(hwnd).as_bool() && !owned {
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            list.push((hwnd.0 as isize, pid));
        }
        windows::core::BOOL(1)
    }

    let mut found: Vec<(isize, u32)> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut found as *mut _ as isize));
    }
    let mut names = std::collections::HashMap::new();
    found
        .into_iter()
        .filter_map(|(hwnd, pid)| {
            let name = names
                .entry(pid)
                .or_insert_with(|| unsafe {
                    let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
                    let mut buf = [0u16; 1024];
                    let mut len = buf.len() as u32;
                    let ok = QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
                    let _ = CloseHandle(handle);
                    ok.then(|| {
                        let full = String::from_utf16_lossy(&buf[..len as usize]);
                        std::path::Path::new(&full).file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default()
                    })
                })
                .clone()?;
            Some((hwnd, name))
        })
        .collect()
}

fn running_exes() -> std::collections::HashSet<String> {
    windows_by_exe().into_iter().map(|(_, n)| n).collect()
}

/// Asks every window of these exes to close (like clicking X), so apps can save first.
fn close_exes(exes: &[String]) -> usize {
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};
    let wanted: std::collections::HashSet<String> = exes.iter().map(|e| e.to_lowercase()).collect();
    if wanted.is_empty() {
        return 0;
    }
    let mut closed = std::collections::HashSet::new();
    for (hwnd, exe) in windows_by_exe() {
        // Never close Gizmo itself, Explorer or the shell.
        if wanted.contains(&exe) && exe != "gizmo.exe" && exe != "explorer.exe" {
            unsafe {
                let _ = PostMessageW(Some(HWND(hwnd as *mut _)), WM_CLOSE, WPARAM(0), LPARAM(0));
            }
            closed.insert(exe);
        }
    }
    closed.len()
}

// ---- start / end ---------------------------------------------------------------------------

fn find_mode(app: &AppHandle, key: &str) -> Option<Mode> {
    let key = key.trim().to_lowercase();
    let modes = load_modes(app);
    modes
        .iter()
        .find(|m| m.id == key || m.name.to_lowercase() == key)
        .or_else(|| {
            let bare = key.trim_end_matches(" mode").trim();
            modes.iter().find(|m| {
                m.name.to_lowercase().trim_end_matches(" mode").trim() == bare
                    || m.aliases.iter().any(|a| a.trim().to_lowercase() == bare)
            })
        })
        .cloned()
}

fn label(name: &str) -> String {
    if name.to_lowercase().ends_with("mode") { name.to_string() } else { format!("{name} mode") }
}

/// Starts a mode by id or name. Ends the mode that was running first.
pub fn start(app: &AppHandle, key: &str) -> Result<String, String> {
    init(app);
    let mode = find_mode(app, key).ok_or_else(|| format!("There's no mode called \"{key}\"."))?;
    let previous = ACTIVE.lock().ok().and_then(|a| a.clone());
    if previous.as_ref().is_some_and(|a| a.id == mode.id) {
        return Ok(format!("{} is already on.", label(&mode.name)));
    }
    if previous.is_some() {
        let _ = end(app);
    }

    let mut snapshot = Snapshot::default();
    if mode.dnd {
        snapshot.dnd_profile = dnd::profile();
        dnd::set_profile(dnd::ON);
    }
    if let Some(v) = mode.volume {
        snapshot.volume = Some(crate::commands::get_volume());
        crate::commands::set_volume(v.min(100) as f32 / 100.0);
    }
    if let Some(b) = mode.brightness {
        snapshot.brightness = Some(crate::commands::get_brightness());
        crate::commands::set_brightness(app.clone(), b.min(100));
    }

    let close: Vec<String> = mode.close_apps.iter().filter_map(|a| exe_name(&a.executable, &a.path)).collect();
    close_exes(&close);

    let running = running_exes();
    let mut launched = Vec::new();
    for a in &mode.apps {
        let exe = exe_name(&a.executable, &a.path);
        if let Some(e) = &exe {
            if !running.contains(e) {
                launched.push(e.clone());
            }
        }
        if exe.as_ref().is_some_and(|e| running.contains(e)) {
            continue; // already open: leave it as it is
        }
        crate::commands::launch_path(&a.path, a.args.as_deref());
    }
    for link in &mode.links {
        let link = link.trim();
        if link.is_empty() {
            continue;
        }
        if link.contains("://") || link.starts_with("www.") {
            let url = if link.starts_with("www.") { format!("https://{link}") } else { link.to_string() };
            let _ = tauri_plugin_opener::open_url(url, None::<&str>);
        } else {
            let _ = tauri_plugin_opener::open_path(link, None::<&str>);
        }
    }

    let started_at = now_ms();
    let ends_at = mode.end_after_minutes.filter(|m| *m > 0).map(|m| started_at + m as i64 * 60_000);
    let active = ActiveMode {
        id: mode.id.clone(),
        name: mode.name.clone(),
        icon: mode.icon.clone(),
        started_at,
        ends_at,
        snapshot,
        launched,
    };
    save_active(app, Some(&active));
    if let Ok(mut slot) = ACTIVE.lock() {
        *slot = Some(active);
    }
    schedule_end(app, started_at, ends_at);
    emit_active(app);
    crate::diagnostics::log(&format!("mode: started {}", mode.name));
    Ok(match ends_at {
        Some(_) => format!("{} is on for {} min.", label(&mode.name), mode.end_after_minutes.unwrap_or(0)),
        None => format!("{} is on.", label(&mode.name)),
    })
}

/// Ends the running mode, doing what that mode's "when it ends" settings say.
pub fn end(app: &AppHandle) -> Result<String, String> {
    init(app);
    let Some(active) = ACTIVE.lock().ok().and_then(|mut a| a.take()) else {
        return Err("No mode is on.".to_string());
    };
    let mode = load_modes(app).into_iter().find(|m| m.id == active.id);
    let (close, revert) = mode.as_ref().map(|m| (m.end_close_apps, m.end_revert)).unwrap_or((false, false));

    if revert {
        if let Some(p) = &active.snapshot.dnd_profile {
            dnd::set_profile(p);
        }
        if let Some(v) = active.snapshot.volume {
            crate::commands::set_volume(v);
        }
        if let Some(b) = active.snapshot.brightness {
            crate::commands::set_brightness(app.clone(), b);
        }
    }
    if close {
        close_exes(&active.launched);
    }
    save_active(app, None);
    emit_active(app);
    crate::diagnostics::log(&format!("mode: ended {}", active.name));
    Ok(format!("{} is off.", label(&active.name)))
}

fn schedule_end(app: &AppHandle, started_at: i64, ends_at: Option<i64>) {
    let Some(ends_at) = ends_at else { return };
    let app = app.clone();
    std::thread::spawn(move || {
        let wait = (ends_at - now_ms()).max(0) as u64;
        std::thread::sleep(std::time::Duration::from_millis(wait));
        let same = ACTIVE.lock().ok().is_some_and(|a| a.as_ref().is_some_and(|a| a.started_at == started_at));
        if same {
            if let Ok(msg) = end(&app) {
                let _ = app.emit("voice-event", serde_json::json!({ "kind": "result", "text": msg }));
            }
        }
    });
}

/// Restores the running mode after Gizmo restarts. Runs once, from setup or the first request
/// (the notch can ask before setup gets here).
pub fn init(app: &AppHandle) {
    if LOADED.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return;
    }
    let saved: Option<ActiveMode> = read_json(data_dir(app).map(|d| d.join("active_mode.json")));
    if let Some(active) = saved {
        let (started_at, ends_at) = (active.started_at, active.ends_at);
        if let Ok(mut slot) = ACTIVE.lock() {
            *slot = Some(active);
        }
        schedule_end(app, started_at, ends_at);
        emit_active(app);
    }
}

/// For the voice engine: `{"action": "start"|"stop"|"status", "name": "..."}`.
pub fn api(app: &AppHandle, body: &serde_json::Value) -> serde_json::Value {
    init(app);
    let action = body["action"].as_str().unwrap_or("status");
    let result = match action {
        "start" => start(app, body["name"].as_str().unwrap_or("")),
        "stop" => end(app),
        _ => Ok(String::new()),
    };
    let active = ACTIVE.lock().ok().and_then(|a| a.clone());
    match result {
        Ok(message) => serde_json::json!({ "ok": true, "message": message, "active": active.map(|a| a.name) }),
        Err(message) => serde_json::json!({ "ok": false, "message": message, "active": active.map(|a| a.name) }),
    }
}

// ---- commands for Settings and the notch -----------------------------------------------------

#[tauri::command]
pub fn get_modes(app: AppHandle) -> Vec<Mode> {
    load_modes(&app)
}

#[tauri::command]
pub fn save_modes(app: AppHandle, modes: Vec<Mode>) {
    write_json(data_dir(&app).map(|d| d.join("modes.json")), &modes);
    // A running mode that was renamed or given a new icon shows the change at once.
    let changed = ACTIVE.lock().ok().and_then(|mut slot| {
        let a = slot.as_mut()?;
        let m = modes.iter().find(|m| m.id == a.id)?;
        a.name = m.name.clone();
        a.icon = m.icon.clone();
        Some(a.clone())
    });
    if let Some(a) = changed {
        save_active(&app, Some(&a));
        emit_active(&app);
    }
    let _ = app.emit("modes-saved", ());
}

#[tauri::command]
pub fn get_active_mode(app: AppHandle) -> Option<ActiveMode> {
    init(&app);
    ACTIVE.lock().ok().and_then(|a| a.clone())
}

#[tauri::command]
pub async fn start_mode(app: AppHandle, id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || start(&app, &id)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn end_mode(app: AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || end(&app)).await.map_err(|e| e.to_string())?
}
