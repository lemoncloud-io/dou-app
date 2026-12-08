use std::sync::atomic::{AtomicBool, Ordering};

use serde_json::{Value, json};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Webview, Window};

use super::state::{DEVICES, Screen, View};
use crate::window::{STUDIO, main_window};

pub const TITLE_BAR: f64 = 40.0;
pub const PANEL: f64 = 500.0;
pub const STAGE_MARGIN: f64 = 24.0;
pub const COMPACT_WIDTH: f64 = 420.0;
pub const EXPANDED_WIDTH: f64 = 1400.0;
pub const START_HEIGHT: f64 = 860.0;
pub const COMPACT_MIN: (f64, f64) = (360.0, 560.0);
pub const EXPANDED_MIN: (f64, f64) = (PANEL + COMPACT_WIDTH, 640.0);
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

#[derive(Debug, Clone, PartialEq)]
pub struct Frame {
    pub view: View,
    pub label: String,
    pub width: f64,
    pub height: f64,
    pub zoom: f64,
}

impl Frame {
    pub fn of(screen: &Screen) -> Frame {
        let zoom = f64::from(screen.zoom) / 100.0;
        match screen.view {
            View::Web => Frame {
                view: View::Web,
                label: "web".to_string(),
                width: f64::from(screen.web_width),
                height: f64::from(screen.web_height),
                zoom,
            },
            View::Device => Frame {
                view: View::Device,
                label: DEVICES
                    .iter()
                    .find(|d| d.id == screen.device)
                    .map_or_else(|| "custom".to_string(), |d| d.label.to_string()),
                width: f64::from(screen.width),
                height: f64::from(screen.height),
                zoom,
            },
        }
    }

    fn value(&self) -> Value {
        json!({
            "view": self.view,
            "label": self.label,
            "width": self.width,
            "height": self.height,
            "zoom": self.zoom,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Layout {
    pub studio: Rect,
    pub stage: Rect,
    pub main: Rect,
    pub panel: Option<Rect>,
    pub scale: f64,
}

pub fn fit_scale(frame: &Frame, room_width: f64, room_height: f64) -> f64 {
    if frame.width <= 0.0 || frame.height <= 0.0 {
        return 0.0;
    }
    frame
        .zoom
        .min(room_width.max(0.0) / frame.width)
        .min(room_height.max(0.0) / frame.height)
        .max(0.0)
}

pub fn layout(width: f64, height: f64, expanded: bool, frame: &Frame) -> Layout {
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
            scale: 1.0,
        };
    }
    let panel_width = PANEL.min(width);
    let stage = Rect {
        x: 0.0,
        y: bar,
        width: width - panel_width,
        height: below,
    };
    let scale = fit_scale(
        frame,
        stage.width - 2.0 * STAGE_MARGIN,
        stage.height - 2.0 * STAGE_MARGIN,
    );
    let shown_width = (frame.width * scale).floor();
    let shown_height = (frame.height * scale).floor();
    let scale = if frame.width > 0.0 {
        shown_width / frame.width
    } else {
        scale
    };
    let main = Rect {
        x: ((stage.width - shown_width) / 2.0).floor(),
        y: bar + ((stage.height - shown_height) / 2.0).floor(),
        width: shown_width,
        height: shown_height,
    };
    Layout {
        studio,
        stage,
        main,
        scale,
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

pub const EDGE_SLACK: f64 = 8.0;

pub fn shifted_x(x: f64, width: f64, left: f64, right: f64) -> f64 {
    if x + width > right + EDGE_SLACK {
        (right - width).max(left)
    } else if x < left - EDGE_SLACK {
        left
    } else {
        x
    }
}

#[derive(Default)]
pub struct Panel {
    expanded: AtomicBool,
}

pub fn is_expanded(app: &AppHandle) -> bool {
    app.try_state::<Panel>()
        .is_some_and(|studio| studio.expanded.load(Ordering::SeqCst))
}

fn remember(app: &AppHandle, expanded: bool) {
    if let Some(studio) = app.try_state::<Panel>() {
        studio.expanded.store(expanded, Ordering::SeqCst);
    }
}

fn layout_value(layout: &Layout, expanded: bool, frame: &Frame) -> Value {
    json!({
        "scale": layout.scale,
        "frame": frame.value(),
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
    layout(
        size.width,
        size.height,
        expanded,
        &Frame::of(&super::screen(window.app_handle())),
    )
}

pub fn apply(window: &Window) {
    let app = window.app_handle();
    let expanded = is_expanded(app);
    let frame = Frame::of(&super::screen(app));
    let layout = current_layout(window, expanded);
    if let Some(view) = app.get_webview(STUDIO) {
        let _ = view.set_bounds(layout.studio.bounds());
    }
    for host in crate::profile_host::all(app) {
        let Some(view) = host.main_webview() else {
            continue;
        };
        if host.is_selected() {
            let _ = view.set_bounds(layout.main.bounds());
            let _ = view.set_zoom(layout.scale.max(0.1));
            let _ = view.show();
        } else {
            let _ = view.hide();
        }
    }
    super::show_insets(app, expanded);
    let _ = app.emit_to(
        STUDIO,
        LAYOUT_EVENT,
        layout_value(&layout, expanded, &frame),
    );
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
    } else {
        window.set_min_size(Some(LogicalSize::new(min_width, min_height)))?;
        window.set_size(LogicalSize::new(width, height))?;
    }
    if let (Some((left, right, _)), Ok(outer)) = (area, window.outer_position()) {
        let outer = outer.to_logical::<f64>(scale);
        let x = shifted_x(outer.x, width, left, right);
        if (x - outer.x).abs() > 0.5 {
            window.set_position(LogicalPosition::new(x, outer.y))?;
        }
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
            |layout| layout_value(&layout, expanded, &Frame::of(&super::screen(app))),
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
    let minis = crate::profile_host::selected(&app)
        .map(|host| app_entries(&crate::handlers::list_views(&host)))
        .unwrap_or_default();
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
    super::profiles::append(&app, &menu).map_err(failed)?;
    window
        .popup_menu_at(&menu, LogicalPosition::new(x.max(0.0), y.max(0.0)))
        .map_err(failed)
}

#[tauri::command]
pub fn studio_profile(webview: Webview, app: AppHandle) -> Result<Value, String> {
    from_studio(&webview)?;
    super::profiles::apply_title(&app);
    Ok(super::profiles::view(&app))
}

#[tauri::command]
pub fn studio_profile_rename(
    webview: Webview,
    app: AppHandle,
    name: String,
) -> Result<Value, String> {
    from_studio(&webview)?;
    super::profiles::rename(&app, &name)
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

    fn phone() -> Frame {
        Frame::of(&Screen::default())
    }

    fn screen(edit: impl FnOnce(&mut Screen)) -> Screen {
        let mut screen = Screen::default();
        edit(&mut screen);
        screen
    }

    #[test]
    fn compact_puts_dou_under_the_title_bar_and_studio_behind_it() {
        let compact = layout(420.0, 860.0, false, &phone());
        assert_eq!(compact.studio, rect(0.0, 0.0, 420.0, 860.0));
        assert_eq!(compact.main, rect(0.0, TITLE_BAR, 420.0, 820.0));
        assert_eq!(compact.stage, compact.main);
        assert_eq!(compact.panel, None);
        assert_eq!(compact.scale, 1.0);
    }

    #[test]
    fn expanded_centres_the_device_in_the_stage_beside_the_panel() {
        let expanded = layout(1400.0, 1200.0, true, &phone());
        assert_eq!(expanded.studio, rect(0.0, 0.0, 1400.0, 1200.0));
        assert_eq!(expanded.stage, rect(0.0, TITLE_BAR, 900.0, 1160.0));
        assert_eq!(expanded.panel, Some(rect(900.0, TITLE_BAR, PANEL, 1160.0)));
        assert_eq!(expanded.scale, 1.0);
        assert_eq!(expanded.main.width, 393.0);
        assert_eq!(expanded.main.height, 852.0);
        assert_eq!(expanded.main.x, ((900.0 - 393.0) / 2.0_f64).floor());
        assert_eq!(
            expanded.main.y,
            TITLE_BAR + ((1160.0 - 852.0) / 2.0_f64).floor()
        );
    }

    #[test]
    fn a_device_too_tall_for_the_stage_is_scaled_down_whole() {
        let expanded = layout(1400.0, 860.0, true, &phone());
        let room = 820.0 - 2.0 * STAGE_MARGIN;
        assert_eq!(expanded.main.height, room);
        assert_eq!(expanded.main.width, (393.0 * room / 852.0_f64).floor());
        assert_eq!(expanded.scale, expanded.main.width / 393.0);
        assert_eq!(393.0 * expanded.scale, expanded.main.width);
        assert_eq!(expanded.main.y, TITLE_BAR + STAGE_MARGIN);
    }

    #[test]
    fn the_stage_follows_the_screen_state() {
        let ipad = Frame::of(&screen(|s| {
            s.device = "ipad-mini".to_string();
            s.width = 744;
            s.height = 1133;
        }));
        assert_eq!(ipad.label, "iPad mini");
        let tall = layout(1400.0, 1000.0, true, &ipad);
        let fit = (960.0 - 2.0 * STAGE_MARGIN) / 1133.0;
        assert_eq!(tall.main.width, (744.0 * fit).floor());
        assert_eq!(tall.scale, tall.main.width / 744.0);
        assert!(tall.main.width <= 744.0 && tall.main.height <= 1133.0);

        let zoomed = Frame::of(&screen(|s| s.zoom = 75));
        let small = layout(1400.0, 1200.0, true, &zoomed);
        assert_eq!(small.main.width, (393.0 * 0.75_f64).floor());
        assert_eq!(small.scale, small.main.width / 393.0);
        assert_eq!(small.main.height, (852.0 * 0.75_f64).floor());

        let web = Frame::of(&screen(|s| s.view = View::Web));
        assert_eq!((web.width, web.height), (1280.0, 800.0));
        let browser = layout(1400.0, 1200.0, true, &web);
        let fit = (900.0 - 2.0 * STAGE_MARGIN) / 1280.0;
        assert_eq!(browser.main.width, (1280.0 * fit).floor());
        assert_eq!(1280.0 * browser.scale, browser.main.width);
        assert_eq!(browser.main.x, ((900.0 - browser.main.width) / 2.0).floor());

        let custom = Frame::of(&screen(|s| s.device = "custom".to_string()));
        assert_eq!(custom.label, "custom");
    }

    #[test]
    fn resizing_shrinks_the_device_and_never_goes_negative() {
        let narrow = layout(EXPANDED_MIN.0, EXPANDED_MIN.1, true, &phone());
        let stage = EXPANDED_MIN.0 - PANEL;
        assert!(narrow.main.width <= stage - 2.0 * STAGE_MARGIN);
        assert!(narrow.main.x >= 0.0);
        assert!(narrow.main.x + narrow.main.width <= stage);
        let tiny = layout(100.0, 20.0, true, &phone());
        assert_eq!(tiny.stage.width, 0.0);
        assert_eq!(tiny.main.width, 0.0);
        assert_eq!(tiny.main.height, 0.0);
        assert_eq!(tiny.scale, 0.0);
        assert_eq!(tiny.studio.height, 20.0);
        assert_eq!(
            layout(-5.0, -5.0, false, &phone()).main,
            rect(0.0, 0.0, 0.0, 0.0)
        );
        let empty = Frame {
            width: 0.0,
            ..phone()
        };
        assert_eq!(fit_scale(&empty, 500.0, 500.0), 0.0);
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
        assert_eq!(shifted_x(1104.0, 420.0, 0.0, 1280.0), 860.0);
        assert_eq!(shifted_x(-200.0, 420.0, 0.0, 1280.0), 0.0);
        assert_eq!(shifted_x(-7.0, 420.0, 0.0, 1280.0), -7.0);
        assert_eq!(shifted_x(867.0, 420.0, 0.0, 1280.0), 867.0);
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
