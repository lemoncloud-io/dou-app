use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use serde_json::{Value, json};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Webview, Window};

use super::state::{DEVICES, Screen, View};
use crate::profile_host::{ProfileHost, ProfileId};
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

pub const PANE_HEAD: f64 = 24.0;
pub const PANE_EDGE: f64 = 2.0;
pub const PANE_MARGIN: f64 = 12.0;
pub const PANE_MIN_WIDTH: f64 = 280.0;
pub const WEB_BAR: f64 = 22.0;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Pane {
    pub area: Rect,
    pub main: Rect,
    pub scale: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Layout {
    pub studio: Rect,
    pub stage: Rect,
    pub panes: Vec<Pane>,
    pub panel: Option<Rect>,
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

fn fitted_in(room: Rect, margin: f64, frame: &Frame) -> Pane {
    let scale = fit_scale(frame, room.width - 2.0 * margin, room.height - 2.0 * margin);
    let shown_width = (frame.width * scale).floor();
    let shown_height = (frame.height * scale).floor();
    let scale = if frame.width > 0.0 {
        shown_width / frame.width
    } else {
        scale
    };
    Pane {
        area: room,
        main: Rect {
            x: room.x + ((room.width - shown_width) / 2.0).floor(),
            y: room.y + ((room.height - shown_height) / 2.0).floor(),
            width: shown_width,
            height: shown_height,
        },
        scale,
    }
}

pub fn grid(count: usize, width: f64) -> (usize, usize) {
    if count == 0 {
        return (0, 0);
    }
    let fit = (width.max(0.0) / PANE_MIN_WIDTH).floor() as usize;
    let columns = fit.clamp(1, count);
    (columns, count.div_ceil(columns))
}

fn cells(stage: Rect, count: usize) -> Vec<Rect> {
    let (columns, rows) = grid(count, stage.width);
    let edge = |start: f64, length: f64, at: usize, of: usize| {
        start + (length * at as f64 / of as f64).floor()
    };
    (0..count)
        .map(|at| {
            let (row, column) = (at / columns, at % columns);
            let x = edge(stage.x, stage.width, column, columns);
            let y = edge(stage.y, stage.height, row, rows);
            Rect {
                x,
                y,
                width: edge(stage.x, stage.width, column + 1, columns) - x,
                height: edge(stage.y, stage.height, row + 1, rows) - y,
            }
        })
        .collect()
}

fn inner(area: Rect) -> Rect {
    let head = PANE_HEAD.min(area.height);
    Rect {
        x: area.x + PANE_EDGE.min(area.width / 2.0),
        y: area.y + head,
        width: (area.width - 2.0 * PANE_EDGE).max(0.0),
        height: (area.height - head - PANE_EDGE).max(0.0),
    }
}

pub fn layout(width: f64, height: f64, expanded: bool, frames: &[Frame]) -> Layout {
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
    let panel_width = if expanded { PANEL.min(width) } else { 0.0 };
    let stage = Rect {
        x: 0.0,
        y: bar,
        width: width - panel_width,
        height: below,
    };
    let panel = expanded.then_some(Rect {
        x: width - panel_width,
        y: bar,
        width: panel_width,
        height: below,
    });
    let panes = match frames {
        [] => Vec::new(),
        [frame] if expanded => vec![fitted_in(stage, STAGE_MARGIN, frame)],
        [_] => vec![Pane {
            area: stage,
            main: stage,
            scale: 1.0,
        }],
        _ => cells(stage, frames.len())
            .into_iter()
            .zip(frames)
            .map(|(area, frame)| {
                let room = inner(area);
                let pane = if expanded {
                    let bar = if frame.view == View::Web {
                        WEB_BAR.min(room.height)
                    } else {
                        0.0
                    };
                    let room = Rect {
                        y: room.y + bar,
                        height: room.height - bar,
                        ..room
                    };
                    fitted_in(room, PANE_MARGIN, frame)
                } else {
                    Pane {
                        area: room,
                        main: room,
                        scale: 1.0,
                    }
                };
                Pane { area, ..pane }
            })
            .collect(),
    };
    Layout {
        studio,
        stage,
        panes,
        panel,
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

pub struct Shown {
    pub hosts: Vec<Arc<ProfileHost>>,
    pub focused: Option<ProfileId>,
}

pub fn shown(app: &AppHandle) -> Shown {
    let Some(all) = crate::profile_host::profiles(app) else {
        return Shown {
            hosts: Vec::new(),
            focused: None,
        };
    };
    let panes = all.panes();
    Shown {
        hosts: panes.shown.iter().filter_map(|id| all.get(id)).collect(),
        focused: panes.focused,
    }
}

fn frames_of(shown: &Shown) -> Vec<Frame> {
    if shown.hosts.is_empty() {
        return vec![Frame::of(&super::state::Screen::default())];
    }
    shown
        .hosts
        .iter()
        .map(|host| Frame::of(&super::screen_of(host)))
        .collect()
}

fn layout_value(layout: &Layout, expanded: bool, shown: &Shown) -> Value {
    let frames = frames_of(shown);
    let panes: Vec<Value> = layout
        .panes
        .iter()
        .zip(&frames)
        .enumerate()
        .map(|(at, (pane, frame))| {
            let id = shown.hosts.get(at).map(|host| host.id.to_string());
            json!({
                "id": id,
                "color": id.as_deref().map(super::switcher::color_of),
                "focused": id.is_some() && id.as_deref() == shown.focused.as_ref().map(ProfileId::as_str),
                "area": pane.area.value(),
                "main": pane.main.value(),
                "scale": pane.scale,
                "frame": frame.value(),
            })
        })
        .collect();
    let at = shown
        .hosts
        .iter()
        .position(|host| Some(&host.id) == shown.focused.as_ref())
        .unwrap_or(0);
    let focused = layout.panes.get(at);
    json!({
        "scale": focused.map(|pane| pane.scale),
        "frame": frames.get(at).map(Frame::value),
        "main": focused.map(|pane| pane.main.value()),
        "expanded": expanded,
        "titleBar": TITLE_BAR,
        "insetLeft": TITLE_INSET,
        "build": crate::bridge::build_stage(),
        "stage": layout.stage.value(),
        "panes": panes,
        "panel": layout.panel.map(Rect::value),
    })
}

fn logical_size(window: &Window) -> Option<LogicalSize<f64>> {
    let scale = window.scale_factor().ok()?;
    Some(window.inner_size().ok()?.to_logical(scale))
}

pub fn layout_for(window: &Window, expanded: bool, shown: &Shown) -> Layout {
    let size = logical_size(window)
        .unwrap_or_else(|| LogicalSize::new(window_width(expanded), START_HEIGHT));
    layout(size.width, size.height, expanded, &frames_of(shown))
}

pub fn current_layout(window: &Window, expanded: bool) -> Layout {
    layout_for(window, expanded, &shown(window.app_handle()))
}

pub fn pane_of(window: &Window, host: &ProfileHost) -> Option<Pane> {
    let shown = shown(window.app_handle());
    let at = shown.hosts.iter().position(|h| h.id == host.id)?;
    layout_for(window, is_expanded(window.app_handle()), &shown)
        .panes
        .get(at)
        .copied()
}

pub fn apply(window: &Window) {
    let app = window.app_handle();
    let expanded = is_expanded(app);
    let shown = shown(app);
    let layout = layout_for(window, expanded, &shown);
    if let Some(view) = app.get_webview(STUDIO) {
        let _ = view.set_bounds(layout.studio.bounds());
    }
    for host in crate::profile_host::all(app) {
        let Some(view) = host.main_webview() else {
            continue;
        };
        let pane = shown
            .hosts
            .iter()
            .position(|h| h.id == host.id)
            .and_then(|at| layout.panes.get(at));
        match pane {
            Some(pane) => {
                let _ = view.set_bounds(pane.main.bounds());
                let _ = view.set_zoom(pane.scale.max(0.1));
                let _ = view.show();
            }
            None => {
                let _ = view.hide();
            }
        }
    }
    super::show_insets(app, expanded);
    let _ = app.emit_to(
        STUDIO,
        LAYOUT_EVENT,
        layout_value(&layout, expanded, &shown),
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
    let shown = shown(app);
    main_window(app)
        .map(|window| layout_for(&window, expanded, &shown))
        .map_or_else(
            || {
                json!({
                    "expanded": expanded,
                    "titleBar": TITLE_BAR,
                    "insetLeft": TITLE_INSET,
                    "build": crate::bridge::build_stage(),
                })
            },
            |layout| layout_value(&layout, expanded, &shown),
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
    let minis = crate::profile_host::focused(&app)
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
pub async fn studio_profile_rename(
    webview: Webview,
    app: AppHandle,
    name: String,
    dir: Option<String>,
) -> Result<Value, String> {
    from_studio(&webview)?;
    let dir = dir.map(std::path::PathBuf::from);
    if dir.as_deref().is_some_and(|dir| !dir.is_absolute()) {
        return Err("dir must be an absolute folder".to_string());
    }
    tauri::async_runtime::spawn_blocking(move || super::profiles::rename(&app, dir, &name))
        .await
        .map_err(|e| e.to_string())?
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

    struct One {
        studio: Rect,
        stage: Rect,
        panel: Option<Rect>,
        main: Rect,
        scale: f64,
    }

    fn one(width: f64, height: f64, expanded: bool, frame: &Frame) -> One {
        let all = layout(width, height, expanded, std::slice::from_ref(frame));
        assert_eq!(all.panes.len(), 1);
        let pane = all.panes[0];
        assert_eq!(pane.area, all.stage);
        One {
            studio: all.studio,
            stage: all.stage,
            panel: all.panel,
            main: pane.main,
            scale: pane.scale,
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
        let compact = one(420.0, 860.0, false, &phone());
        assert_eq!(compact.studio, rect(0.0, 0.0, 420.0, 860.0));
        assert_eq!(compact.main, rect(0.0, TITLE_BAR, 420.0, 820.0));
        assert_eq!(compact.stage, compact.main);
        assert_eq!(compact.panel, None);
        assert_eq!(compact.scale, 1.0);
    }

    #[test]
    fn expanded_centres_the_device_in_the_stage_beside_the_panel() {
        let expanded = one(1400.0, 1200.0, true, &phone());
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
        let expanded = one(1400.0, 860.0, true, &phone());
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
        let tall = one(1400.0, 1000.0, true, &ipad);
        let fit = (960.0 - 2.0 * STAGE_MARGIN) / 1133.0;
        assert_eq!(tall.main.width, (744.0 * fit).floor());
        assert_eq!(tall.scale, tall.main.width / 744.0);
        assert!(tall.main.width <= 744.0 && tall.main.height <= 1133.0);

        let zoomed = Frame::of(&screen(|s| s.zoom = 75));
        let small = one(1400.0, 1200.0, true, &zoomed);
        assert_eq!(small.main.width, (393.0 * 0.75_f64).floor());
        assert_eq!(small.scale, small.main.width / 393.0);
        assert_eq!(small.main.height, (852.0 * 0.75_f64).floor());

        let web = Frame::of(&screen(|s| s.view = View::Web));
        assert_eq!((web.width, web.height), (1280.0, 800.0));
        let browser = one(1400.0, 1200.0, true, &web);
        let fit = (900.0 - 2.0 * STAGE_MARGIN) / 1280.0;
        assert_eq!(browser.main.width, (1280.0 * fit).floor());
        assert_eq!(1280.0 * browser.scale, browser.main.width);
        assert_eq!(browser.main.x, ((900.0 - browser.main.width) / 2.0).floor());

        let custom = Frame::of(&screen(|s| s.device = "custom".to_string()));
        assert_eq!(custom.label, "custom");
    }

    #[test]
    fn resizing_shrinks_the_device_and_never_goes_negative() {
        let narrow = one(EXPANDED_MIN.0, EXPANDED_MIN.1, true, &phone());
        let stage = EXPANDED_MIN.0 - PANEL;
        assert!(narrow.main.width <= stage - 2.0 * STAGE_MARGIN);
        assert!(narrow.main.x >= 0.0);
        assert!(narrow.main.x + narrow.main.width <= stage);
        let tiny = one(100.0, 20.0, true, &phone());
        assert_eq!(tiny.stage.width, 0.0);
        assert_eq!(tiny.main.width, 0.0);
        assert_eq!(tiny.main.height, 0.0);
        assert_eq!(tiny.scale, 0.0);
        assert_eq!(tiny.studio.height, 20.0);
        assert_eq!(
            one(-5.0, -5.0, false, &phone()).main,
            rect(0.0, 0.0, 0.0, 0.0)
        );
        let empty = Frame {
            width: 0.0,
            ..phone()
        };
        assert_eq!(fit_scale(&empty, 500.0, 500.0), 0.0);
    }

    fn frames(count: usize) -> Vec<Frame> {
        vec![phone(); count]
    }

    #[test]
    fn panes_share_the_stage_side_by_side_under_their_own_head() {
        for count in 2..=4 {
            let split = layout(1400.0, 900.0, false, &frames(count));
            assert_eq!(split.panes.len(), count);
            let mut right = 0.0;
            for pane in &split.panes {
                assert_eq!(pane.area.x, right);
                assert_eq!(pane.area.y, TITLE_BAR);
                assert_eq!(pane.area.height, 860.0);
                assert_eq!(pane.main.y, TITLE_BAR + PANE_HEAD);
                assert_eq!(pane.main.x, pane.area.x + PANE_EDGE);
                assert_eq!(pane.main.width, pane.area.width - 2.0 * PANE_EDGE);
                assert_eq!(pane.main.height, 860.0 - PANE_HEAD - PANE_EDGE);
                assert_eq!(pane.scale, 1.0);
                right = pane.area.x + pane.area.width;
            }
            assert_eq!(right, 1400.0);
        }
        let none = layout(1400.0, 900.0, true, &[]);
        assert!(none.panes.is_empty());
    }

    #[test]
    fn each_pane_fits_its_own_frame_beside_the_panel() {
        let web = Frame::of(&screen(|s| s.view = View::Web));
        let split = layout(1400.0, 900.0, true, &[phone(), web.clone()]);
        let stage = 1400.0 - PANEL;
        assert_eq!(split.stage.width, stage);
        let (device, browser) = (split.panes[0], split.panes[1]);
        assert_eq!(device.area, rect(0.0, TITLE_BAR, stage / 2.0, 860.0));
        assert_eq!(browser.area.x, stage / 2.0);
        let room = 860.0 - PANE_HEAD - PANE_EDGE - 2.0 * PANE_MARGIN;
        assert_eq!(device.main.height, room.floor());
        assert_eq!(device.scale, device.main.width / 393.0);
        let fit = (stage / 2.0 - 2.0 * PANE_EDGE - 2.0 * PANE_MARGIN) / 1280.0;
        assert_eq!(browser.main.width, (1280.0 * fit).floor());
        assert_eq!(1280.0 * browser.scale, browser.main.width);
        assert!(browser.main.y >= browser.area.y + PANE_HEAD + WEB_BAR + PANE_MARGIN);
        for pane in [device, browser] {
            assert!(pane.main.x >= pane.area.x + PANE_EDGE);
            assert!(pane.main.x + pane.main.width <= pane.area.x + pane.area.width - PANE_EDGE);
            assert!(pane.main.y >= pane.area.y + PANE_HEAD);
            assert!(pane.main.y + pane.main.height <= pane.area.y + pane.area.height);
        }
        let zoomed = Frame::of(&screen(|s| s.zoom = 50));
        let small = layout(2400.0, 1400.0, true, &[zoomed, phone()]);
        assert_eq!(small.panes[0].main.width, (393.0 * 0.5_f64).floor());
        assert_eq!(small.panes[1].scale, 1.0);
    }

    #[test]
    fn panes_that_do_not_fit_side_by_side_wrap_into_rows() {
        assert_eq!(grid(4, 1400.0), (4, 1));
        assert_eq!(grid(4, 900.0), (3, 2));
        assert_eq!(grid(4, 600.0), (2, 2));
        assert_eq!(grid(3, 100.0), (1, 3));
        assert_eq!(grid(0, 900.0), (0, 0));
        let narrow = layout(EXPANDED_MIN.0, 860.0, true, &frames(4));
        assert_eq!(grid(4, narrow.stage.width), (1, 4));
        for (at, pane) in narrow.panes.iter().enumerate() {
            assert_eq!(pane.area.x, 0.0);
            assert_eq!(pane.area.width, narrow.stage.width);
            assert_eq!(pane.area.y, TITLE_BAR + (820.0 * at as f64 / 4.0).floor());
            assert!(pane.main.height <= pane.area.height - PANE_HEAD);
        }
        let square = layout(600.0, 840.0, false, &frames(3));
        assert_eq!(square.panes[2].area, rect(0.0, 440.0, 300.0, 400.0));
        let tiny = layout(10.0, 30.0, true, &frames(4));
        for pane in tiny.panes {
            assert!(pane.main.width >= 0.0 && pane.main.height >= 0.0);
            assert!(pane.scale >= 0.0);
        }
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
