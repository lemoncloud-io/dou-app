use tauri::AppHandle;

pub fn main_window_png(app: &AppHandle) -> Result<Vec<u8>, String> {
    let view = crate::window::main_webview(app).ok_or("the main window is gone")?;
    capture::png_of(&view)
}
