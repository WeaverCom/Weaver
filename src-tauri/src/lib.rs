// The app logic lives in the web frontend (src/). Rust hosts the window and the few things that
// need native code: the OS keychain for API keys and size-limited unzipping of pack files.
mod packzip;
mod secrets;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // Save dialog for character export; the path the user picks is added to the fs scope by the dialog plugin.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        // In-place updates (signed; the public key is in tauri.conf.json) and the restart that finishes them.
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            secrets::secret_get,
            secrets::secret_set,
            secrets::secret_delete,
            packzip::unpack_pack_zip
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
