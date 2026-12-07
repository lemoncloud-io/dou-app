use std::sync::atomic::{AtomicBool, Ordering};

use serde_json::{Value, json};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Webview, Window};

use crate::window::{MAIN, STUDIO, main_window};

pub const TITLE_BAR: f64 = 40.0;
pub const PANEL: f64 = 500.0;
pub const STAGE_MARGIN: f64 = 24.0;
pub const COMPACT_WIDTH: f64 = 420.0;
pub const EXPANDED_WIDTH: f64 = 1400.0;
pub const START_HEIGHT: f64 = 860.0;
pub const COMPACT_MIN: (f64, f64) = (360.0, 560.0);
pub const EXPANDED_MIN: (f64, f64) = (PANEL + COMPACT_WIDTH, 640.0);
pub const PHONE: (f64, f64) = (393.0, 852.0);
pub const LAYOUT_EVENT: &str = "studio-layout";
pub const APP_DOU_ID: &str = "studio-app-dou";

#[cfg(target_os = "macos")]
pub const TITLE_INSET: f64 = 78.0;
#[cfg(not(target_os = "macos"))]
pub const TITLE_INSET: f64 = 0.0;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Rect {
    fn bounds(self) -> tauri::Rect {
        tauri::Rect {
            position: LogicalPosition::new(self.x, self.y).into(),
            size: LogicalSize::new(self.width, self.height).into(),
        }
    }

    fn value(self) -> Value {
        json!({ "x": self.x, "y": self.y, "width": self.width, "height": self.height })
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Layout {
    pub studio: Rect,
    pub stage: Rect,
    pub main: Rect,
    pub panel: Option<Rect>,
}

pub fn layout(width: f64, height: f64, expanded: bool) -> Layout {
    let width = width.max(0.0);
    let height = height.max(0.0);
    let bar = TITLE_BAR.min(height);
    let below = height - bar;
    let studio = Rect {
        x: 0.0,
        y: 0.0,
        width,
        height,
    };
    if !expanded {
        let stage = Rect {
            x: 0.0,
            y: bar,
            width,
            height: below,
        };
        return Layout {
            studio,
            stage,
            main: stage,
            panel: None,
        };
    }
    let panel_width = PANEL.min(width);
    let stage = Rect {
        x: 0.0,
        y: bar,
        width: width - panel_width,
        height: below,
    };
    let phone_width = PHONE.0.min((stage.width - 2.0 * STAGE_MARGIN).max(0.0));
    let phone_height = PHONE.1.min((stage.height - 2.0 * STAGE_MARGIN).max(0.0));
    let main = Rect {
        x: ((stage.width - phone_width) / 2.0).floor(),
        y: bar + ((stage.height - phone_height) / 2.0).floor(),
        width: phone_width,
        height: phone_height,
    };
    Layout {
        studio,
        stage,
        main,
        panel: Some(Rect {
            x: width - panel_width,
            y: bar,
            width: panel_width,
            height: below,
        }),
    }
}

pub fn window_width(expanded: bool) -> f64 {
    if expanded {
        EXPANDED_WIDTH
    } else {
        COMPACT_WIDTH
    }
}

pub fn min_size(expanded: bool) -> (f64, f64) {
    if expanded { EXPANDED_MIN } else { COMPACT_MIN }
}

pub fn fitted(wanted: f64, minimum: f64, available: Option<f64>) -> f64 {
    match available {
        Some(room) if room > 0.0 => wanted.min(room).max(minimum.min(room)),
        _ => wanted,
    }
}

pub fn shifted_x(x: f64, width: f64, left: f64, right: f64) -> f64 {
    if x + width <= right {
        x
    } else {
        (right - width).max(left)
    }
}

#[derive(Default)]
pub struct Studio {
    expanded: AtomicBool,
}

pub fn is_expanded(app: &AppHandle) -> bool {
    app.try_state::<Studio>()
        .is_some_and(|studio| studio.expanded.load(Ordering::SeqCst))
}

fn remember(app: &AppHandle, expanded: bool) {
    if let Some(studio) = app.try_state::<Studio>() {
        studio.expanded.store(expanded, Ordering::SeqCst);
    }
}

fn layout_value(layout: &Layout, expanded: bool) -> Value {
    json!({
        "expanded": expanded,
        "titleBar": TITLE_BAR,
        "insetLeft": TITLE_INSET,
        "build": crate::bridge::build_stage(),
        "stage": layout.stage.value(),
        "main": layout.main.value(),
        "panel": layout.panel.map(Rect::value),
    })
}

fn logical_size(window: &Window) -> Option<LogicalSize<f64>> {
    let scale = window.scale_factor().ok()?;
    Some(window.inner_size().ok()?.to_logical(scale))
}

pub fn current_layout(window: &Window, expanded: bool) -> Layout {
    let size = logical_size(window)
        .unwrap_or_else(|| LogicalSize::new(window_width(expanded), START_HEIGHT));
    layout(size.width, size.height, expanded)
}

pub fn apply(window: &Window) {
    let app = window.app_handle();
    let expanded = is_expanded(app);
    let layout = current_layout(window, expanded);
    if let Some(view) = app.get_webview(STUDIO) {
        let _ = view.set_bounds(layout.studio.bounds());
    }
    if let Some(view) = app.get_webview(MAIN) {
        let _ = view.set_bounds(layout.main.bounds());
    }
    let _ = app.emit_to(STUDIO, LAYOUT_EVENT, layout_value(&layout, expanded));
}

fn work_area(window: &Window) -> Option<(f64, f64, f64)> {
    let monitor = window.current_monitor().ok()??;
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let position = area.position.to_logical::<f64>(scale);
    let size = area.size.to_logical::<f64>(scale);
    Some((position.x, position.x + size.width, size.height))
}

pub fn resize_for(window: &Window, expanded: bool) -> tauri::Result<()> {
    let scale = window.scale_factor()?;
    let size = window.inner_size()?.to_logical::<f64>(scale);
    let area = work_area(window);
    let (min_width, min_height) = min_size(expanded);
    let width = fitted(window_width(expanded), min_width, area.map(|a| a.1 - a.0));
    let height = fitted(size.height.max(min_height), min_height, area.map(|a| a.2));
    if expanded {
        window.set_size(LogicalSize::new(width, height))?;
        window.set_min_size(Some(LogicalSize::new(min_width.min(width), min_height)))?;
        if let (Some((left, right, _)), Ok(outer)) = (area, window.outer_position()) {
            let outer = outer.to_logical::<f64>(scale);
            let x = shifted_x(outer.x, width, left, right);
            if (x - outer.x).abs() > 0.5 {
                window.set_position(LogicalPosition::new(x, outer.y))?;
            }
        }
    } else {
        window.set_min_size(Some(LogicalSize::new(min_width, min_height)))?;
        window.set_size(LogicalSize::new(width, height))?;
    }
    Ok(())
}

pub fn set_expanded(app: &AppHandle, expanded: bool) -> tauri::Result<()> {
    remember(app, expanded);
    let Some(window) = main_window(app) else {
        return Ok(());
    };
    resize_for(&window, expanded)?;
    apply(&window);
    Ok(())
}

pub fn toggle(app: &AppHandle) {
    open(app, !is_expanded(app));
}

pub fn show(app: &AppHandle) {
    open(app, true);
}

fn open(app: &AppHandle, expanded: bool) {
    if main_window(app).is_none() {
        remember(app, expanded);
        crate::shell_ui::show_main(app);
        return;
    }
    let _ = crate::window::reveal(app);
    if let Err(error) = set_expanded(app, expanded) {
        eprintln!("the Studio panel could not change: {error}");
    }
}

pub fn from_studio(webview: &Webview) -> Result<(), String> {
    if webview.label() == STUDIO {
        Ok(())
    } else {
        Err("only the Studio panel may call this".to_string())
    }
}

fn layout_now(app: &AppHandle) -> Value {
    let expanded = is_expanded(app);
    main_window(app)
        .map(|window| current_layout(&window, expanded))
        .map_or_else(
            || {
                json!({
                    "expanded": expanded,
                    "titleBar": TITLE_BAR,
                    "insetLeft": TITLE_INSET,
                    "build": crate::bridge::build_stage(),
                })
            },
            |layout| layout_value(&layout, expanded),
        )
}

#[tauri::command]
pub fn studio_layout(webview: Webview, app: AppHandle) -> Result<Value, String> {
    from_studio(&webview)?;
    Ok(layout_now(&app))
}

#[tauri::command]
pub fn studio_set_expanded(
    webview: Webview,
    app: AppHandle,
    expanded: bool,
) -> Result<Value, String> {
    from_studio(&webview)?;
    set_expanded(&app, expanded).map_err(|e| e.to_string())?;
    Ok(layout_now(&app))
}

pub fn app_entries(views: &[Value]) -> Vec<(String, String)> {
    views
        .iter()
        .filter_map(|view| {
            let id = view["viewId"].as_str()?;
            let title = view["title"]
                .as_str()
                .filter(|t| !t.trim().is_empty())
                .or_else(|| view["origin"].as_str())
                .unwrap_or(id);
            Some((id.to_string(), title.chars().take(60).collect()))
        })
        .collect()
}

#[tauri::command]
pub fn studio_app_menu(webview: Webview, app: AppHandle, x: f64, y: f64) -> Result<(), String> {
    from_studio(&webview)?;
    let window = main_window(&app).ok_or("the main window is gone")?;
    let failed = |e: tauri::Error| e.to_string();
    let dou = CheckMenuItem::with_id(&app, APP_DOU_ID, "DoU", true, true, None::<&str>)
        .map_err(failed)?;
    let menu = Menu::with_items(&app, &[&dou]).map_err(failed)?;
    let minis = app_entries(&crate::handlers::list_views(&app));
    if !minis.is_empty() {
        menu.append(&PredefinedMenuItem::separator(&app).map_err(failed)?)
            .map_err(failed)?;
        for (id, title) in minis {
            let item =
                MenuItem::with_id(&app, format!("studio-app-{id}"), title, false, None::<&str>)
                    .map_err(failed)?;
            menu.append(&item).map_err(failed)?;
        }
    }
    window
        .popup_menu_at(&menu, LogicalPosition::new(x.max(0.0), y.max(0.0)))
        .map_err(failed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x: f64, y: f64, width: f64, height: f64) -> Rect {
        Rect {
            x,
            y,
            width,
            height,
        }
    }

    #[test]
    fn compact_puts_dou_under_the_title_bar_and_studio_behind_it() {
        let compact = layout(420.0, 860.0, false);
        assert_eq!(compact.studio, rect(0.0, 0.0, 420.0, 860.0));
        assert_eq!(compact.main, rect(0.0, TITLE_BAR, 420.0, 820.0));
        assert_eq!(compact.stage, compact.main);
        assert_eq!(compact.panel, None);
    }

    #[test]
    fn expanded_centres_a_phone_in_the_stage_beside_the_panel() {
        let expanded = layout(1400.0, 860.0, true);
        assert_eq!(expanded.studio, rect(0.0, 0.0, 1400.0, 860.0));
        assert_eq!(expanded.stage, rect(0.0, TITLE_BAR, 900.0, 820.0));
        assert_eq!(expanded.panel, Some(rect(900.0, TITLE_BAR, PANEL, 820.0)));
        assert_eq!(expanded.main.width, PHONE.0);
        assert_eq!(expanded.main.height, 820.0 - 2.0 * STAGE_MARGIN);
        assert_eq!(expanded.main.x, ((900.0 - PHONE.0) / 2.0_f64).floor());
        assert_eq!(expanded.main.y, TITLE_BAR + STAGE_MARGIN);
    }

    #[test]
    fn a_tall_window_keeps_the_phone_at_its_height() {
        let tall = layout(1400.0, 1200.0, true);
        assert_eq!(tall.main.height, PHONE.1);
        assert_eq!(
            tall.main.y,
            TITLE_BAR + ((1160.0 - PHONE.1) / 2.0_f64).floor()
        );
    }

    #[test]
    fn resizing_shrinks_the_phone_and_never_goes_negative() {
        let narrow = layout(EXPANDED_MIN.0, EXPANDED_MIN.1, true);
        let stage = EXPANDED_MIN.0 - PANEL;
        assert_eq!(narrow.main.width, PHONE.0.min(stage - 2.0 * STAGE_MARGIN));
        assert!(narrow.main.x >= 0.0);
        assert!(narrow.main.x + narrow.main.width <= stage);
        let tiny = layout(100.0, 20.0, true);
        assert_eq!(tiny.stage.width, 0.0);
        assert_eq!(tiny.main.width, 0.0);
        assert_eq!(tiny.main.height, 0.0);
        assert_eq!(tiny.studio.height, 20.0);
        assert_eq!(layout(-5.0, -5.0, false).main, rect(0.0, 0.0, 0.0, 0.0));
    }

    #[test]
    fn the_window_widens_and_narrows_within_the_screen() {
        assert_eq!(window_width(false), COMPACT_WIDTH);
        assert_eq!(window_width(true), EXPANDED_WIDTH);
        assert_eq!(min_size(true), EXPANDED_MIN);
        assert_eq!(fitted(1400.0, 920.0, Some(1280.0)), 1280.0);
        assert_eq!(fitted(1400.0, 920.0, Some(800.0)), 800.0);
        assert_eq!(fitted(420.0, 360.0, Some(1280.0)), 420.0);
        assert_eq!(fitted(420.0, 360.0, None), 420.0);
        assert_eq!(shifted_x(100.0, 1400.0, 0.0, 1440.0), 40.0);
        assert_eq!(shifted_x(10.0, 400.0, 0.0, 1440.0), 10.0);
        assert_eq!(shifted_x(500.0, 2000.0, 0.0, 1440.0), 0.0);
    }

    #[test]
    fn the_app_menu_lists_open_mini_apps_by_title() {
        let views = vec![
            json!({ "viewId": "v1", "title": "Sky", "origin": "https://sky.test" }),
            json!({ "viewId": "v2", "title": " ", "origin": "https://b.test" }),
            json!({ "title": "no id" }),
        ];
        assert_eq!(
            app_entries(&views),
            vec![
                ("v1".to_string(), "Sky".to_string()),
                ("v2".to_string(), "https://b.test".to_string())
            ]
        );
    }
}
