//! Command-line modes that run instead of the app.
//!
//! - `--uninstall`: opens the installer's own uninstaller (Windows Settings > Apps runs it too).
//! - `--quit`: asks the running Gizmo to close properly, so the Windows taskbar comes back.
//!   The uninstaller uses it before it removes the files.

use std::os::windows::process::CommandExt;
use std::path::Path;
use windows::Win32::Foundation::{CloseHandle, HANDLE};
use windows::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY};
use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONINFORMATION, MB_OK, MB_TOPMOST};
use windows::core::PCWSTR;

use crate::uninstall_registry::wide;

/// Named event the running Gizmo waits on; setting it makes Gizmo quit.
pub const QUIT_EVENT: &str = "GizmoQuit";
const INSTANCE_MUTEX: &str = "NectarSingleInstance";

pub fn requested() -> bool {
    std::env::args().skip(1).any(|a| a == "--uninstall")
}

pub fn quit_requested() -> bool {
    std::env::args().skip(1).any(|a| a == "--quit")
}

pub fn is_elevated() -> bool {
    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION::default();
        let mut size = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            Some(&mut elevation as *mut _ as *mut _),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut size,
        )
        .is_ok();
        let _ = CloseHandle(token);
        ok && elevation.TokenIsElevated != 0
    }
}

/// True when `path` is the installer's uninstaller, not a copy of this exe (older versions made one).
pub fn is_real_uninstaller(path: &Path) -> bool {
    let (Ok(this), Ok(other)) = (
        std::env::current_exe().and_then(std::fs::metadata),
        std::fs::metadata(path),
    ) else {
        return false;
    };
    other.len() != this.len()
}

pub fn run() {
    let uninstaller = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| dir.join("uninstall.exe")))
        .filter(|p| p.exists() && is_real_uninstaller(p));
    let launched = uninstaller.is_some_and(|path| {
        std::process::Command::new(path)
            .current_dir(std::env::temp_dir())
            .creation_flags(0x0800_0000)
            .spawn()
            .is_ok()
    });
    if !launched {
        let text = wide("Uninstall Gizmo from Windows Settings > Apps > Installed apps.");
        let title = wide("Gizmo");
        unsafe {
            MessageBoxW(None, PCWSTR(text.as_ptr()), PCWSTR(title.as_ptr()), MB_OK | MB_ICONINFORMATION | MB_TOPMOST);
        }
    }
}

/// Signals the running Gizmo to quit and waits up to 8 s for it to be gone.
pub fn quit_running() {
    use windows::Win32::System::Threading::{OpenEventW, OpenMutexW, SetEvent, SYNCHRONIZATION_ACCESS_RIGHTS};
    let event = wide(QUIT_EVENT);
    let mutex = wide(INSTANCE_MUTEX);
    unsafe {
        let Ok(h) = OpenEventW(SYNCHRONIZATION_ACCESS_RIGHTS(0x0010_0002), false, PCWSTR(event.as_ptr())) else {
            return;
        };
        let _ = SetEvent(h);
        let _ = CloseHandle(h);
        for _ in 0..32 {
            std::thread::sleep(std::time::Duration::from_millis(250));
            match OpenMutexW(SYNCHRONIZATION_ACCESS_RIGHTS(0x0010_0000), false, PCWSTR(mutex.as_ptr())) {
                Ok(m) => { let _ = CloseHandle(m); }
                Err(_) => return,
            }
        }
    }
}
