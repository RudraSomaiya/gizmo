//! First-run setup for Gizmo's voice engine: the Groq key (kept in Windows Credential Manager, read
//! by voice/settings.py), a quick check that a key works, whether Ollama is there for the offline
//! mode, and opening the few sign-up pages the setup links to.

use serde::Serialize;

const SERVICE: &str = "gizmo";
const GROQ_USER: &str = "groq-key";

fn groq_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, GROQ_USER).map_err(|e| e.to_string())
}

/// Save the Groq API key (empty removes it).
#[tauri::command]
pub fn set_groq_key(key: String) -> Result<(), String> {
    let key = key.trim();
    let entry = groq_entry()?;
    if key.is_empty() {
        let _ = entry.delete_credential();
        return Ok(());
    }
    entry.set_password(key).map_err(|e| e.to_string())
}

/// Is a Groq key saved? (Never returns the key itself.)
#[tauri::command]
pub fn has_groq_key() -> bool {
    groq_entry().and_then(|e| e.get_password().map_err(|e| e.to_string())).map(|k| !k.is_empty()).unwrap_or(false)
}

/// Does this key work? Asks Groq for its model list (the key goes to api.groq.com only).
#[tauri::command]
pub async fn check_groq_key(key: String) -> Result<bool, String> {
    let client = reqwest::Client::builder().timeout(std::time::Duration::from_secs(10)).build().map_err(|e| e.to_string())?;
    let r = client
        .get("https://api.groq.com/openai/v1/models")
        .bearer_auth(key.trim())
        .send()
        .await
        .map_err(|e| e.to_string())?;
    Ok(r.status().is_success())
}

#[derive(Serialize)]
pub struct OllamaStatus {
    installed: bool,
    running: bool,
    models: Vec<String>,
}

/// Ollama runs the AI model on this PC in the offline mode. Is it installed, running, and with which models?
#[tauri::command]
pub async fn ollama_status() -> OllamaStatus {
    let exe = std::env::var("LOCALAPPDATA")
        .map(|d| std::path::Path::new(&d).join("Programs").join("Ollama").join("ollama.exe").exists())
        .unwrap_or(false);
    let client = match reqwest::Client::builder().timeout(std::time::Duration::from_millis(800)).build() {
        Ok(c) => c,
        Err(_) => return OllamaStatus { installed: exe, running: false, models: vec![] },
    };
    match client.get("http://127.0.0.1:11434/api/tags").send().await {
        Ok(r) if r.status().is_success() => {
            let models = r
                .text()
                .await
                .ok()
                .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
                .and_then(|v| v.get("models").and_then(|m| m.as_array()).cloned())
                .unwrap_or_default()
                .iter()
                .filter_map(|m| m.get("name").and_then(|n| n.as_str()).map(String::from))
                .collect();
            OllamaStatus { installed: true, running: true, models }
        }
        _ => OllamaStatus { installed: exe, running: false, models: vec![] },
    }
}

/// Open one of the pages the setup links to, in the default browser. Only these sites.
#[tauri::command]
pub fn open_setup_link(url: String) -> Result<(), String> {
    const ALLOWED: [&str; 3] = ["https://console.groq.com/", "https://ollama.com/", "https://github.com/RudraSomaiya/"];
    if !ALLOWED.iter().any(|p| url.starts_with(p)) {
        return Err("not a setup link".into());
    }
    tauri_plugin_opener::open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// Installed Gizmo ships its voice engine next to it (resources/voice/GizmoVoice.exe, a PyInstaller
/// build). Start it with our process id so it quits when we do. A build run from source has no
/// bundled engine; there voice/start-voice.vbs starts the Python one instead. The engine refuses to
/// run twice, so starting it when one is already up is harmless.
pub fn start_voice(app: &tauri::AppHandle) {
    use std::os::windows::process::CommandExt;
    use tauri::Manager;
    let Ok(dir) = app.path().resource_dir() else { return };
    let exe = dir.join("voice").join("GizmoVoice.exe");
    if !exe.exists() {
        return;
    }
    let _ = std::process::Command::new(&exe)
        .arg("--parent")
        .arg(std::process::id().to_string())
        .current_dir(exe.parent().unwrap_or(&dir))
        .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
        .spawn();
}
