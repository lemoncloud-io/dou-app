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
    if !host.is_shown() {
        return main_window_png(host);
    }
    let Some(studio) = app.get_webview(crate::window::STUDIO) else {
        return main_window_png(host);
    };
    let window = crate::window::main_window(app).ok_or("the main window is gone")?;
    let shown = crate::studio::shown(app);
    let layout = crate::studio::layout_for(&window, crate::studio::is_expanded(app), &shown);
    let mut canvas = capture::png_of(&studio)?;
    let width = png_width(&canvas).ok_or("the window snapshot has no size")?;
    let place = |rect: &crate::studio::Rect| placement(rect, layout.studio.width, width);
    let focused = crate::profile_host::focused(app);
    let readers = std::iter::once(host).chain(focused.as_deref());
    let mut hidden = false;
    for reader in readers {
        hidden |= [Area::Logs, Area::Events]
            .into_iter()
            .any(|area| crate::studio::agent_may(reader, area).is_err());
    }
    let mut covers: Vec<capture::Placement> = layout
        .panel
        .filter(|_| hidden)
        .map(|panel| place(&panel))
        .into_iter()
        .collect();
    let mut pages = Vec::new();
    for (pane, other) in layout.panes.iter().zip(&shown.hosts) {
        let own = other.id == host.id;
        let page = if own {
            Some(main_window_png(other)?)
        } else if crate::studio::agent_may(other, Area::Shot).is_ok() {
            main_window_png(other).ok()
        } else {
            None
        };
        match page {
            Some(page) => pages.push((page, place(&pane.main))),
            None => covers.push(place(&pane.main)),
        }
    }
    for (page, at) in pages {
        canvas = capture::overlay(&canvas, &page, &at, &covers)?;
        covers.clear();
    }
    Ok(canvas)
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
