// The app logic lives in the web frontend (src/). Rust hosts the window and the few things that
// need native code: the OS keychain for API keys and size-limited unzipping of pack files.
mod packzip;
mod secrets;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        // File access: no folder is allowed up front. The dialog plugin adds what the user picks (a file to
        // save, a sync folder) to the fs scope, and persisted-scope keeps those grants across restarts.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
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
