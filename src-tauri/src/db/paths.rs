use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub fn app_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("resolve app data dir: {e}"))?;
    ensure_layout(&dir)?;
    Ok(dir)
}

pub fn ensure_layout(root: &Path) -> Result<(), String> {
    fs::create_dir_all(root).map_err(|e| format!("create app data dir: {e}"))?;
    fs::create_dir_all(root.join("saves")).map_err(|e| format!("create saves dir: {e}"))?;
    Ok(())
}

pub fn catalog_db_path(root: &Path) -> PathBuf {
    root.join("catalog.sqlite")
}

pub fn save_db_path(root: &Path, save_id: &str) -> PathBuf {
    root.join("saves").join(format!("{save_id}.sqlite"))
}

pub fn now_iso() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("{secs}")
}
