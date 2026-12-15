use std::sync::Arc;

use crate::app_source::{AppConfig, AppSource, Resolved, resolve_source};
use crate::profile_host::ProfileHost;
use crate::shell_host::Running;
use crate::{bridge, runtime_link, window};

pub fn switch(host: &Arc<ProfileHost>, source: AppSource) -> Result<Resolved, String> {
    let paths = host.paths.clone();
    let config_path = paths.app_json();
    let mut config = AppConfig::load(&config_path);
    let resolved = resolve_source(source, &window::web_url_for(paths.stage()), config.port)?;
    if resolved.port.is_some() && resolved.port != config.port {
        config.port = resolved.port;
        let _ = config.save(&config_path);
    }
    let installed = bridge::retarget(host, &resolved.web_url)?;
    host.put(Arc::new(runtime_link::MainWeb(resolved.web_url.clone())));
    if let Some(view) = host.main_webview() {
        view.close().map_err(|e| e.to_string())?;
    }
    if window::main_window(host.app()).is_some() {
        window::open_main(host, &resolved.web_url, &installed.init_script)
            .map_err(|e| e.to_string())?;
    } else {
        window::remember_main(host, &resolved.web_url, &installed.init_script);
    }
    host.put(Arc::new(Running {
        paths,
        source: resolved.source.clone(),
        web_url: resolved.web_url.clone(),
    }));
    host.log(&format!("web {}", resolved.web_url));
    crate::studio::switcher::emit(host.app());
    Ok(resolved)
}
