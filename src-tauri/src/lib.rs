mod commands;
mod db;
mod update;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::saves::get_app_data_dir,
            commands::saves::list_saves,
            commands::saves::write_save,
            commands::saves::load_save,
            commands::saves::delete_save,
            commands::settings::get_setting,
            commands::settings::set_setting,
            update::check_update,
            update::install_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
