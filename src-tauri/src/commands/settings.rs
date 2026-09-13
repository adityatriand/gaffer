use crate::db::{catalog, paths};
use tauri::AppHandle;

#[tauri::command]
pub fn get_setting(app: AppHandle, key: String) -> Result<Option<String>, String> {
    let root = paths::app_data_dir(&app)?;
    catalog::get_setting(&root, &key)
}

#[tauri::command]
pub fn set_setting(app: AppHandle, key: String, value: String) -> Result<(), String> {
    let root = paths::app_data_dir(&app)?;
    catalog::set_setting(&root, &key, &value)
}
