//! Gizmo's data folders, and the one-time move from the folder name it had before 1.0.3.

use std::path::{Path, PathBuf};

/// Must match `identifier` in tauri.conf.json.
pub const APP_ID: &str = "com.rudrasomaiya.gizmo";
const OLD_APP_ID: &str = "com.kua8.nectar";

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else {
            // A locked cache file is not worth failing the move for.
            let _ = std::fs::copy(entry.path(), &target);
        }
    }
    Ok(())
}

/// Copies settings (`%APPDATA%`) and the web storage (`%LOCALAPPDATA%`, which holds the
/// rest of the settings) from the old folder name, once, before any window opens.
/// The old folders stay where they are, as a backup.
pub fn migrate() {
    for var in ["APPDATA", "LOCALAPPDATA"] {
        let Some(base) = std::env::var_os(var).map(PathBuf::from) else { continue };
        let old = base.join(OLD_APP_ID);
        let new = base.join(APP_ID);
        if new.exists() || !old.is_dir() {
            continue;
        }
        let tmp = base.join(format!("{APP_ID}.moving"));
        let _ = std::fs::remove_dir_all(&tmp);
        if copy_dir(&old, &tmp).is_ok() {
            let _ = std::fs::rename(&tmp, &new);
        } else {
            let _ = std::fs::remove_dir_all(&tmp);
        }
    }
}
