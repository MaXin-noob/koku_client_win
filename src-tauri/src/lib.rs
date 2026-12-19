// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
use tauri::webview::{PermissionKind, PermissionResponse};

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .on_permission_request(|webview, kind| {
            // 只自动允许主窗口的麦克风权限请求；其他权限仍走系统默认流程。
            if webview.label() == "main" {
                match kind {
                    PermissionKind::Microphone => PermissionResponse::Allow,
                    _ => PermissionResponse::Default,
                }
            } else {
                PermissionResponse::Default
            }
        })
        .invoke_handler(tauri::generate_handler![greet])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
