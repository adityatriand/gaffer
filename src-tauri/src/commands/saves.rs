use crate::db::{catalog, paths, save};
use tauri::AppHandle;

#[tauri::command]
pub fn get_app_data_dir(app: AppHandle) -> Result<String, String> {
    let dir = paths::app_data_dir(&app)?;
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
pub fn list_saves(app: AppHandle) -> Result<Vec<catalog::SaveSummary>, String> {
    let root = paths::app_data_dir(&app)?;
    catalog::list_saves(&root)
}

#[tauri::command]
pub fn write_save(app: AppHandle, state: save::GameState) -> Result<catalog::SaveSummary, String> {
    let root = paths::app_data_dir(&app)?;
    save::write_state(&root, &state)?;

    let club_name = state
        .clubs
        .iter()
        .find(|c| {
            c.get("id")
                .and_then(|v| v.as_str())
                .map(|id| id == state.user_club_id)
                .unwrap_or(false)
        })
        .and_then(|c| c.get("name").and_then(|v| v.as_str()))
        .unwrap_or("Club")
        .to_string();

    let league_name = state
        .extra
        .get("leagueName")
        .and_then(|v| v.as_str())
        .unwrap_or("Archipelago Premier")
        .to_string();

    let now = paths::now_iso();
    let existing = catalog::list_saves(&root)?
        .into_iter()
        .find(|s| s.id == state.save_id);
    let created_at = existing
        .as_ref()
        .map(|s| s.created_at.clone())
        .unwrap_or_else(|| now.clone());

    let summary = catalog::SaveSummary {
        id: state.save_id.clone(),
        name: state.save_name.clone(),
        user_club_id: state.user_club_id.clone(),
        user_club_name: club_name,
        manager_name: state.manager_name.clone(),
        season: state.season,
        day: state.day,
        created_at,
        updated_at: now,
        league_name,
    };
    catalog::upsert_save(&root, &summary)?;
    Ok(summary)
}

#[tauri::command]
pub fn load_save(app: AppHandle, save_id: String) -> Result<save::GameState, String> {
    let root = paths::app_data_dir(&app)?;
    save::read_state(&root, &save_id)
}

#[tauri::command]
pub fn delete_save(app: AppHandle, save_id: String) -> Result<(), String> {
    let root = paths::app_data_dir(&app)?;
    catalog::delete_save(&root, &save_id)
}
