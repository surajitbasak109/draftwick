mod config;
mod error;
mod export;
mod menu;
mod notes;
mod settings;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // Opens web and mail links from View > Preview in the system's browser or mail app.
        .plugin(tauri_plugin_opener::init())
        .menu(menu::build)
        .on_menu_event(menu::on_event)
        .invoke_handler(tauri::generate_handler![
            menu::get_actions,
            menu::get_about,
            menu::set_menu_enabled,
            menu::set_menu_checked,
            menu::set_menu_text,
            menu::set_menu_item_enabled,
            export::export_html,
            settings::get_settings,
            settings::check_settings,
            settings::prepare_settings_file,
            settings::settings_modified,
            config::get_config,
            config::set_notes_dir,
            config::default_notes_dir,
            config::set_sidebar_visible,
            config::set_word_wrap,
            notes::is_in_notes_dir,
            notes::list_notes,
            notes::read_note,
            notes::write_note,
            notes::create_note,
            notes::rename_note,
            notes::trash_note,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Draftwick");
}
