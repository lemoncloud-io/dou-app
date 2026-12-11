use tauri::Webview;

use crate::profile_host::Host;

use super::from_studio;

pub const LOG_LINES_MAX: usize = 500;

#[tauri::command]
pub fn studio_logs(
    webview: Webview,
    host: Host,
    file: String,
    lines: Option<usize>,
) -> Result<Vec<String>, String> {
    from_studio(&webview)?;
    let lines = lines.unwrap_or(200).min(LOG_LINES_MAX);
    crate::shell_sock::Host::logs_tail(&crate::shell_host::ShellHost::for_host(&host), &file, lines)
}
