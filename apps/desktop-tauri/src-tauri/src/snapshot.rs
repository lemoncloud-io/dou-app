use crate::studio::state::Area;
use tauri::Manager;

use crate::profile_host::ProfileHost;

pub const SCOPES: [&str; 2] = ["window", "page"];

pub fn main_window_png(host: &ProfileHost) -> Result<Vec<u8>, String> {
    let view = host.main_webview().ok_or("the main window is gone")?;
    capture::png_of(&view)
}

pub fn placement(
    main: &crate::studio::Rect,
    studio_width: f64,
    shot_width: u32,
) -> capture::Placement {
    let ratio = if studio_width > 0.0 {
        f64::from(shot_width) / studio_width
    } else {
        1.0
    };
    let px = |value: f64| (value * ratio).round().max(0.0) as u32;
    capture::Placement {
        x: px(main.x),
        y: px(main.y),
        width: px(main.width),
        height: px(main.height),
    }
}

fn png_width(png: &[u8]) -> Option<u32> {
    png.get(16..20)
        .and_then(|bytes| bytes.try_into().ok())
        .map(u32::from_be_bytes)
}

pub fn whole_window_png(host: &ProfileHost) -> Result<Vec<u8>, String> {
    let app = host.app();
    let page = main_window_png(host)?;
    if !host.is_selected() {
        return Ok(page);
    }
    let Some(studio) = app.get_webview(crate::window::STUDIO) else {
        return Ok(page);
    };
    let window = crate::window::main_window(app).ok_or("the main window is gone")?;
    let layout = crate::studio::current_layout(&window, crate::studio::is_expanded(app));
    let base = capture::png_of(&studio)?;
    let width = png_width(&base).ok_or("the window snapshot has no size")?;
    let hidden = [Area::Logs, Area::Events]
        .into_iter()
        .any(|area| crate::studio::agent_may(host, area).is_err());
    let covers: Vec<capture::Placement> = layout
        .panel
        .filter(|_| hidden)
        .map(|panel| placement(&panel, layout.studio.width, width))
        .into_iter()
        .collect();
    capture::overlay(
        &base,
        &page,
        &placement(&layout.main, layout.studio.width, width),
        &covers,
    )
}

pub fn png(host: &ProfileHost, scope: &str) -> Result<Vec<u8>, String> {
    match scope {
        "page" => main_window_png(host),
        _ => whole_window_png(host),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_page_is_placed_at_the_shot_pixel_ratio() {
        let main = crate::studio::Rect {
            x: 10.0,
            y: 44.0,
            width: 393.5,
            height: 600.0,
        };
        let place = placement(&main, 1400.0, 2800);
        assert_eq!(
            (place.x, place.y, place.width, place.height),
            (20, 88, 787, 1200)
        );
        let same = placement(&main, 0.0, 2800);
        assert_eq!(same.x, 10);
    }
}
