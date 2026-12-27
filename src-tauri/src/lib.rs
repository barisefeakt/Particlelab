use std::fs;
use std::path::PathBuf;
use tauri::Manager;

fn genomes_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data directory: {e}"))?;
    Ok(dir.join("custom_genomes.json"))
}

#[tauri::command]
fn load_custom_genomes(app: tauri::AppHandle) -> Result<String, String> {
    let path = genomes_path(&app)?;
    if !path.exists() {
        return Ok("[]".to_string());
    }
    fs::read_to_string(&path).map_err(|e| format!("Failed to read custom genomes: {e}"))
}

const MAX_GENOMES_BYTES: usize = 2 * 1024 * 1024;

#[tauri::command]
fn save_custom_genomes(app: tauri::AppHandle, json: String) -> Result<(), String> {
    if json.len() > MAX_GENOMES_BYTES {
        return Err(format!(
            "Custom genomes payload exceeds {} byte limit",
            MAX_GENOMES_BYTES
        ));
    }
    serde_json::from_str::<serde_json::Value>(&json)
        .map_err(|e| format!("Invalid custom genomes JSON: {e}"))?;
    let path = genomes_path(&app)?;
    fs::write(&path, json).map_err(|e| format!("Failed to write custom genomes: {e}"))
}

#[tauri::command]
fn toggle_fullscreen(window: tauri::WebviewWindow) -> Result<bool, String> {
    let next = !window
        .is_fullscreen()
        .map_err(|e| format!("Failed to read fullscreen state: {e}"))?;
    window
        .set_fullscreen(next)
        .map_err(|e| format!("Failed to set fullscreen state: {e}"))?;
    Ok(next)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            load_custom_genomes,
            save_custom_genomes,
            toggle_fullscreen
        ])
        .run(tauri::generate_context!())
        .expect("error while running ParticleLab Tauri application");
}
