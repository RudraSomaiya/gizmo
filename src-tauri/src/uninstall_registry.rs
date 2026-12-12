use std::os::windows::process::CommandExt;
use std::path::Path;

pub const UNINSTALL_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Gizmo";
/// Versions 1.0.0 to 1.0.2 also wrote an Apps entry under this name.
const LEGACY_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Nectar";

pub fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

pub fn install_scope(install_dir: &Path) -> Option<bool> {
    if let Ok(scope) = std::fs::read_to_string(install_dir.join(".install-scope")) {
        return Some(scope.trim() == "all-users");
    }
    let dir = format!("{}\\", install_dir.to_string_lossy().to_lowercase());
    let under = |var: &str, sub: &str| {
        std::env::var(var).is_ok_and(|base| dir.starts_with(&format!("{}\\{}", base.to_lowercase(), sub)))
    };
    if under("ProgramFiles", "") || under("ProgramW6432", "") || under("ProgramFiles(x86)", "") {
        Some(true)
    } else if under("LOCALAPPDATA", "programs\\") {
        Some(false)
    } else {
        None
    }
}

fn reg(args: &[&str]) -> Option<String> {
    std::process::Command::new("reg")
        .args(args)
        .creation_flags(0x0800_0000)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
}

/// Removes the stray "Nectar" entry older versions added to Windows Settings > Apps,
/// but only when it points at this install, so a real Nectar install is left alone.
pub fn heal_uninstall_registration() {
    let Ok(current_exe) = std::env::current_exe() else { return };
    let Some(install_dir) = current_exe.parent() else { return };
    let Some(all_users) = install_scope(install_dir) else { return };

    let scope_file = install_dir.join(".install-scope");
    if !scope_file.exists() {
        let _ = std::fs::write(&scope_file, if all_users { "all-users" } else { "user" });
    }

    let dir = install_dir.to_string_lossy().to_lowercase();
    for root in ["HKCU", "HKLM"] {
        let key = format!(r"{root}\{LEGACY_SUBKEY}");
        let Some(text) = reg(&["query", &key, "/v", "InstallLocation"]) else { continue };
        let ours = text
            .lines()
            .find_map(|l| l.split("REG_SZ").nth(1))
            .map(|v| v.trim().trim_matches('"').trim_end_matches('\\').to_lowercase())
            .is_some_and(|v| v == dir);
        if ours {
            let _ = reg(&["delete", &key, "/f"]);
            crate::diagnostics::log("uninstall: removed the old \"Nectar\" Apps entry left by an earlier version");
        }
    }
}
