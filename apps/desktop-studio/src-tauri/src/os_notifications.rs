pub use os_notify::Setting as OsNotifications;

pub fn current() -> OsNotifications {
    os_notify::setting()
}

pub fn settings_url(bundle_id: &str) -> Option<String> {
    cfg!(target_os = "macos").then(|| {
        format!(
            "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id={bundle_id}"
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_settings_page_is_the_one_of_this_build() {
        let url = settings_url("io.example.studio");
        if cfg!(target_os = "macos") {
            assert_eq!(
                url.as_deref(),
                Some(
                    "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=io.example.studio"
                )
            );
        } else {
            assert_eq!(url, None);
        }
    }
}
