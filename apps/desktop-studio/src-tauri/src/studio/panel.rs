use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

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

pub const PANE_MIN_HEIGHT: f64 = 160.0;
pub const MAX_WEIGHT: f64 = 100.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Direction {
    #[default]
    Row,
    Column,
    Grid,
}

impl Direction {
    pub const ALL: [Direction; 3] = [Direction::Row, Direction::Column, Direction::Grid];

    pub fn name(self) -> &'static str {
        match self {
            Direction::Row => "row",
            Direction::Column => "column",
            Direction::Grid => "grid",
        }
    }

    pub fn parse(text: &str) -> Option<Direction> {
        Self::ALL.into_iter().find(|d| d.name() == text)
    }
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Arrangement {
    pub direction: Direction,
    pub weights: Vec<f64>,
}

impl Arrangement {
    pub fn even(direction: Direction) -> Arrangement {
        Arrangement {
            direction,
            weights: Vec::new(),
        }
    }

    pub fn weights_for(&self, count: usize) -> Vec<f64> {
        if self.direction != Direction::Grid
            && self.weights.len() == count
            && self.weights.iter().all(|w| valid_weight(*w))
        {
            self.weights.clone()
        } else {
            vec![1.0; count]
        }
    }

    pub fn for_count(&self, count: usize) -> Arrangement {
        Arrangement {
            direction: self.direction,
            weights: self.weights_for(count),
        }
    }

    pub fn value(&self, count: usize) -> Value {
        let weights = self.weights_for(count);
        let total: f64 = weights.iter().sum();
        let ratios: Vec<f64> = weights
            .iter()
            .map(|w| if total > 0.0 { w / total } else { 0.0 })
            .collect();
        json!({
            "direction": self.direction.name(),
            "weights": weights,
            "ratios": ratios,
            "preset": Preset::matching(count, self).map(|p| p.name),
        })
    }
}

pub fn valid_weight(weight: f64) -> bool {
    weight.is_finite() && weight > 0.0 && weight <= MAX_WEIGHT
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Preset {
    pub name: &'static str,
    pub count: usize,
    pub direction: Direction,
    pub weights: &'static [f64],
}

pub const PRESETS: [Preset; 6] = [
    Preset {
        name: "single",
        count: 1,
        direction: Direction::Row,
        weights: &[1.0],
    },
    Preset {
        name: "halves",
        count: 2,
        direction: Direction::Row,
        weights: &[1.0, 1.0],
    },
    Preset {
        name: "stacked",
        count: 2,
        direction: Direction::Column,
        weights: &[1.0, 1.0],
    },
    Preset {
        name: "two-one",
        count: 2,
        direction: Direction::Row,
        weights: &[2.0, 1.0],
    },
    Preset {
        name: "thirds",
        count: 3,
        direction: Direction::Row,
        weights: &[1.0, 1.0, 1.0],
    },
    Preset {
        name: "grid",
        count: 4,
        direction: Direction::Grid,
        weights: &[1.0, 1.0, 1.0, 1.0],
    },
];

impl Preset {
    pub fn parse(name: &str) -> Option<Preset> {
        PRESETS.into_iter().find(|p| p.name == name)
    }

    pub fn names() -> String {
        PRESETS.map(|p| p.name).join(", ")
    }

    pub fn matching(count: usize, arrangement: &Arrangement) -> Option<Preset> {
        let ratios = |weights: &[f64]| {
            let total: f64 = weights.iter().sum();
            weights.iter().map(|w| w / total).collect::<Vec<_>>()
        };
        let have = ratios(&arrangement.weights_for(count));
        PRESETS.into_iter().find(|p| {
            p.count == count
                && (count == 1 || p.direction == arrangement.direction)
                && ratios(p.weights)
                    .iter()
                    .zip(&have)
                    .all(|(a, b)| (a - b).abs() < 0.005)
        })
    }
}

pub fn shares(total: f64, weights: &[f64], min: f64) -> Vec<f64> {
    let count = weights.len();
    if count == 0 {
        return Vec::new();
    }
    let total = if total.is_finite() {
        total.max(0.0)
    } else {
        0.0
    };
    let weights: Vec<f64> = weights
        .iter()
        .map(|w| if valid_weight(*w) { *w } else { 1.0 })
        .collect();
    let min = if min * count as f64 > total {
        0.0
    } else {
        min.max(0.0)
    };
    let mut pinned = vec![false; count];
    loop {
        let free = total - min * pinned.iter().filter(|p| **p).count() as f64;
        let weight: f64 = (0..count)
            .filter(|at| !pinned[*at])
            .map(|at| weights[at])
            .sum();
        let mut moved = false;
        for at in 0..count {
            if !pinned[at] && free * weights[at] / weight < min {
                pinned[at] = true;
                moved = true;
            }
        }
        if !moved {
            let sizes: Vec<f64> = (0..count)
                .map(|at| {
                    if pinned[at] {
                        min
                    } else {
                        free * weights[at] / weight
                    }
                })
                .collect();
            let end = total.floor();
            let mut edges = Vec::with_capacity(count + 1);
            let mut sum = 0.0;
            edges.push(0.0);
            for size in &sizes[..count - 1] {
                sum += size;
                let last = *edges.last().unwrap_or(&0.0);
                edges.push((sum + 1e-6).floor().clamp(last, end));
            }
            edges.push(end);
            return edges.windows(2).map(|pair| pair[1] - pair[0]).collect();
        }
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

fn even_cells(stage: Rect, count: usize, columns: usize) -> Vec<Rect> {
    let rows = count.div_ceil(columns.max(1));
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

fn line_cells(stage: Rect, sizes: &[f64], across: bool) -> Vec<Rect> {
    let mut at = 0.0;
    sizes
        .iter()
        .map(|size| {
            let rect = if across {
                Rect {
                    x: stage.x + at,
                    width: *size,
                    ..stage
                }
            } else {
                Rect {
                    y: stage.y + at,
                    height: *size,
                    ..stage
                }
            };
            at += size;
            rect
        })
        .collect()
}

pub fn cells(stage: Rect, count: usize, arrangement: &Arrangement) -> Vec<Rect> {
    if count == 0 {
        return Vec::new();
    }
    let weights = arrangement.weights_for(count);
    match arrangement.direction {
        Direction::Row if stage.width >= PANE_MIN_WIDTH * count as f64 => {
            line_cells(stage, &shares(stage.width, &weights, PANE_MIN_WIDTH), true)
        }
        Direction::Row => even_cells(stage, count, grid(count, stage.width).0),
        Direction::Column => line_cells(
            stage,
            &shares(stage.height, &weights, PANE_MIN_HEIGHT),
            false,
        ),
        Direction::Grid => {
            let columns = if count > 1 && stage.width >= 2.0 * PANE_MIN_WIDTH {
                2
            } else {
                1
            };
            even_cells(stage, count, columns)
        }
    }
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

#[cfg(test)]
pub fn layout(width: f64, height: f64, expanded: bool, frames: &[Frame]) -> Layout {
    arranged(width, height, expanded, frames, &Arrangement::default())
}

pub fn arranged(
    width: f64,
    height: f64,
    expanded: bool,
    frames: &[Frame],
    arrangement: &Arrangement,
) -> Layout {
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
        _ => cells(stage, frames.len(), arrangement)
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
    noted: AtomicU64,
}

pub fn note_screen(app: &AppHandle, change: &str) {
    let (Some(panel), Some(all)) = (app.try_state::<Panel>(), crate::profile_host::profiles(app))
    else {
        return;
    };
    let rev = all.rev();
    if panel.noted.swap(rev, Ordering::SeqCst) == rev {
        return;
    }
    let listing = super::switcher::panes(app);
    let data = json!({
        "rev": rev,
        "change": change,
        "panes": listing["panes"],
        "focused": listing["focused"],
        "arrangement": listing["arrangement"],
    });
    for host in crate::profile_host::all(app) {
        super::record(&host, "screen", data.clone());
    }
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
    pub arrangement: Arrangement,
    pub rev: u64,
}

pub fn shown(app: &AppHandle) -> Shown {
    let Some(all) = crate::profile_host::profiles(app) else {
        return Shown {
            hosts: Vec::new(),
            focused: None,
            arrangement: Arrangement::default(),
            rev: 0,
        };
    };
    let panes = all.panes();
    let arrangement = panes.arrangement();
    Shown {
        hosts: panes.shown.iter().filter_map(|id| all.get(id)).collect(),
        focused: panes.focused,
        arrangement,
        rev: all.rev(),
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
        "arrangement": shown.arrangement.value(shown.hosts.len()),
        "minPane": { "width": PANE_MIN_WIDTH, "height": PANE_MIN_HEIGHT },
        "rev": shown.rev,
    })
}

fn logical_size(window: &Window) -> Option<LogicalSize<f64>> {
    let scale = window.scale_factor().ok()?;
    Some(window.inner_size().ok()?.to_logical(scale))
}

pub fn layout_for(window: &Window, expanded: bool, shown: &Shown) -> Layout {
    let size = logical_size(window)
        .unwrap_or_else(|| LogicalSize::new(window_width(expanded), START_HEIGHT));
    arranged(
        size.width,
        size.height,
        expanded,
        &frames_of(shown),
        &shown.arrangement,
    )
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
    note_screen(app, "panes");
    if let Some(view) = app.get_webview(STUDIO) {
        let _ = view.set_bounds(layout.studio.bounds());
    }
    for host in crate::profile_host::all(app) {
        let pane = shown
            .hosts
            .iter()
            .position(|h| h.id == host.id)
            .and_then(|at| layout.panes.get(at));
        // A mini-app profile puts its mini-app on the stage and keeps its DoU web out of sight.
        let mini_app = super::kind::is_mini_app(&host);
        let stage = crate::handlers::stage_view(&host);
        let views = [
            host.main_webview().map(|view| (view, !mini_app)),
            stage.map(|view| (view, true)),
        ];
        for (view, on_stage) in views.into_iter().flatten() {
            match pane.filter(|_| on_stage) {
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
    }
    super::show_insets(app, expanded);
    let _ = app.emit_to(
        STUDIO,
        LAYOUT_EVENT,
        layout_value(&layout, expanded, &shown),
    );
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Place {
    Left,
    Right,
    Full,
    Center,
}

impl Place {
    pub const ALL: [Place; 4] = [Place::Left, Place::Right, Place::Full, Place::Center];

    pub fn name(self) -> &'static str {
        match self {
            Place::Left => "left",
            Place::Right => "right",
            Place::Full => "full",
            Place::Center => "center",
        }
    }

    pub fn parse(text: &str) -> Option<Place> {
        Self::ALL.into_iter().find(|p| p.name() == text)
    }

    pub fn frame(self, area: Rect, current: (f64, f64)) -> Rect {
        let half = (area.width / 2.0).floor();
        match self {
            Place::Left => Rect {
                width: half,
                ..area
            },
            Place::Right => Rect {
                x: area.x + half,
                width: area.width - half,
                ..area
            },
            Place::Full => area,
            Place::Center => {
                let width = current.0.clamp(0.0, area.width.max(0.0));
                let height = current.1.clamp(0.0, area.height.max(0.0));
                Rect {
                    x: area.x + ((area.width - width) / 2.0).floor(),
                    y: area.y + ((area.height - height) / 2.0).floor(),
                    width,
                    height,
                }
            }
        }
    }
}

const FULL_SCREEN_EXIT: std::time::Duration = std::time::Duration::from_millis(900);

fn physical_work_area(window: &Window) -> Option<Rect> {
    let monitor = window.current_monitor().ok()??;
    let area = monitor.work_area();
    Some(Rect {
        x: f64::from(area.position.x),
        y: f64::from(area.position.y),
        width: f64::from(area.size.width),
        height: f64::from(area.size.height),
    })
}

pub fn place(window: &Window, chosen: Place) -> Result<Value, String> {
    let failed = |e: tauri::Error| e.to_string();
    let area = physical_work_area(window).ok_or("the window is on no screen")?;
    if window.is_fullscreen().map_err(failed)? {
        window.set_fullscreen(false).map_err(failed)?;
        let later = window.clone();
        std::thread::spawn(move || {
            std::thread::sleep(FULL_SCREEN_EXIT);
            let app = later.app_handle().clone();
            let _ = app.run_on_main_thread(move || {
                if let Err(error) = place(&later, chosen) {
                    crate::logs::shell_warn(&format!("the window could not be placed: {error}"));
                }
            });
        });
        return Ok(json!({ "area": chosen.name(), "pending": "leaving full screen" }));
    }
    #[cfg(not(target_os = "macos"))]
    if window.is_maximized().map_err(failed)? {
        window.unmaximize().map_err(failed)?;
    }
    let outer = window.outer_size().map_err(failed)?;
    let inner = window.inner_size().map_err(failed)?;
    let chrome = (
        f64::from(outer.width.saturating_sub(inner.width)),
        f64::from(outer.height.saturating_sub(inner.height)),
    );
    let target = chosen.frame(area, (f64::from(outer.width), f64::from(outer.height)));
    let scale = window.scale_factor().map_err(failed)?;
    let (min_width, min_height) = min_size(is_expanded(window.app_handle()));
    let floor = (
        min_width.min(target.width / scale),
        min_height.min(target.height / scale),
    );
    window
        .set_min_size(Some(LogicalSize::new(floor.0, floor.1)))
        .map_err(failed)?;
    window
        .set_size(tauri::PhysicalSize::new(
            (target.width - chrome.0).max(1.0) as u32,
            (target.height - chrome.1).max(1.0) as u32,
        ))
        .map_err(failed)?;
    window
        .set_position(tauri::PhysicalPosition::new(
            target.x as i32,
            target.y as i32,
        ))
        .map_err(failed)?;
    let logical = |rect: Rect| {
        Rect {
            x: rect.x / scale,
            y: rect.y / scale,
            width: rect.width / scale,
            height: rect.height / scale,
        }
        .value()
    };
    Ok(json!({
        "area": chosen.name(),
        "frame": logical(target),
        "workArea": logical(area),
    }))
}

pub fn window_frame(window: &Window) -> Option<Value> {
    let scale = window.scale_factor().ok()?;
    let position = window.outer_position().ok()?.to_logical::<f64>(scale);
    let size = window.outer_size().ok()?.to_logical::<f64>(scale);
    let area = physical_work_area(window)?;
    Some(json!({
        "frame": Rect { x: position.x, y: position.y, width: size.width, height: size.height }.value(),
        "workArea": Rect {
            x: area.x / scale,
            y: area.y / scale,
            width: area.width / scale,
            height: area.height / scale,
        }.value(),
    }))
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

    struct Rng(u64);

    impl Rng {
        fn next(&mut self) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            self.0
        }

        fn below(&mut self, top: u64) -> u64 {
            self.next() % top
        }

        fn weight(&mut self) -> f64 {
            0.05 + (self.below(10_000) as f64 / 10_000.0) * 19.95
        }
    }

    #[test]
    fn shares_always_fill_the_length_in_order_and_keep_the_minimum_when_it_fits() {
        let mut rng = Rng(0x9e37_79b9_7f4a_7c15);
        for _ in 0..20_000 {
            let count = 1 + rng.below(4) as usize;
            let total = rng.below(4_000) as f64 + rng.below(100) as f64 / 100.0;
            let weights: Vec<f64> = (0..count).map(|_| rng.weight()).collect();
            let sizes = shares(total, &weights, PANE_MIN_WIDTH);
            assert_eq!(sizes.len(), count);
            assert_eq!(
                sizes.iter().sum::<f64>(),
                total.floor(),
                "{total} {weights:?}"
            );
            assert!(
                sizes.iter().all(|s| *s >= 0.0 && s.fract() == 0.0),
                "{sizes:?}"
            );
            if total >= PANE_MIN_WIDTH * count as f64 {
                assert!(
                    sizes.iter().all(|s| *s >= PANE_MIN_WIDTH),
                    "{total} {weights:?} {sizes:?}"
                );
            }
            for a in 0..count {
                for b in 0..count {
                    if weights[a] >= weights[b] {
                        assert!(sizes[a] + 1.0 >= sizes[b], "{weights:?} {sizes:?}");
                    }
                }
            }
            let scaled: Vec<f64> = weights.iter().map(|w| w * 3.0).collect();
            let again = shares(total, &scaled, PANE_MIN_WIDTH);
            for (a, b) in sizes.iter().zip(&again) {
                assert!((a - b).abs() <= 1.0, "{sizes:?} {again:?}");
            }
            let even = shares(total, &vec![1.0; count], PANE_MIN_WIDTH);
            let (low, high) = even
                .iter()
                .fold((f64::MAX, 0.0_f64), |(l, h), s| (l.min(*s), h.max(*s)));
            assert!(high - low <= 1.0, "{even:?}");
        }
    }

    #[test]
    fn equal_weights_split_an_even_length_exactly_in_half() {
        for total in [560.0, 900.0, 1440.0, 2560.0] {
            assert_eq!(
                shares(total, &[1.0, 1.0], PANE_MIN_WIDTH),
                vec![total / 2.0; 2]
            );
        }
        assert_eq!(
            shares(901.0, &[1.0, 1.0], PANE_MIN_WIDTH),
            vec![450.0, 451.0]
        );
        assert_eq!(
            shares(900.0, &[2.0, 1.0], PANE_MIN_WIDTH),
            vec![600.0, 300.0]
        );
        assert_eq!(
            shares(900.0, &[1.0, 20.0], PANE_MIN_WIDTH),
            vec![280.0, 620.0]
        );
        assert_eq!(
            shares(400.0, &[1.0, 1.0], PANE_MIN_WIDTH),
            vec![200.0, 200.0]
        );
        assert_eq!(
            shares(900.0, &[f64::NAN, 1.0], PANE_MIN_WIDTH),
            vec![450.0, 450.0]
        );
        assert_eq!(shares(-3.0, &[1.0], PANE_MIN_WIDTH), vec![0.0]);
        assert!(shares(900.0, &[], PANE_MIN_WIDTH).is_empty());
    }

    fn arrangement(direction: Direction, weights: &[f64]) -> Arrangement {
        Arrangement {
            direction,
            weights: weights.to_vec(),
        }
    }

    #[test]
    fn weighted_rows_tile_the_stage_and_keep_each_column_at_least_the_minimum() {
        let mut rng = Rng(0x2545_f491_4f6c_dd1d);
        for _ in 0..3_000 {
            let count = 2 + rng.below(3) as usize;
            let width = 600.0 + rng.below(2_400) as f64;
            let height = 500.0 + rng.below(1_000) as f64;
            let expanded = rng.below(2) == 0;
            let weights: Vec<f64> = (0..count).map(|_| rng.weight()).collect();
            for direction in Direction::ALL {
                let chosen = arrangement(direction, &weights);
                let split = arranged(width, height, expanded, &frames(count), &chosen);
                let stage = split.stage;
                assert_eq!(split.panes.len(), count);
                let area: f64 = split
                    .panes
                    .iter()
                    .map(|p| p.area.width * p.area.height)
                    .sum();
                assert!(area <= stage.width * stage.height + 1.0, "{direction:?}");
                if direction != Direction::Grid && stage.width >= PANE_MIN_WIDTH * count as f64 {
                    assert!(
                        (area - stage.width * stage.height).abs() < 1.0,
                        "{direction:?}"
                    );
                }
                for (at, pane) in split.panes.iter().enumerate() {
                    assert!(pane.area.x >= stage.x && pane.area.y >= stage.y);
                    assert!(pane.area.x + pane.area.width <= stage.x + stage.width + 1e-9);
                    assert!(pane.area.y + pane.area.height <= stage.y + stage.height + 1e-9);
                    for other in &split.panes[at + 1..] {
                        let apart = pane.area.x + pane.area.width <= other.area.x
                            || other.area.x + other.area.width <= pane.area.x
                            || pane.area.y + pane.area.height <= other.area.y
                            || other.area.y + other.area.height <= pane.area.y;
                        assert!(apart, "{direction:?} {:?} {:?}", pane.area, other.area);
                    }
                    assert!(pane.main.width >= 0.0 && pane.main.height >= 0.0);
                }
                let fits = stage.width >= PANE_MIN_WIDTH * count as f64;
                if direction == Direction::Row && fits {
                    assert!(split.panes.iter().all(|p| p.area.y == stage.y));
                    assert!(split.panes.iter().all(|p| p.area.width >= PANE_MIN_WIDTH));
                }
                if direction == Direction::Column && stage.height >= PANE_MIN_HEIGHT * count as f64
                {
                    assert!(split.panes.iter().all(|p| p.area.x == stage.x));
                    assert!(split.panes.iter().all(|p| p.area.height >= PANE_MIN_HEIGHT));
                }
            }
        }
    }

    #[test]
    fn each_preset_lays_out_its_panes() {
        let stage_width = 1400.0 - PANEL;
        let at = |name: &str| {
            let preset = Preset::parse(name).expect(name);
            let chosen = arrangement(preset.direction, preset.weights);
            assert_eq!(Preset::matching(preset.count, &chosen), Some(preset));
            arranged(1400.0, 900.0, true, &frames(preset.count), &chosen).panes
        };
        let halves = at("halves");
        assert_eq!(halves[0].area.width, stage_width / 2.0);
        assert_eq!(halves[1].area.x, stage_width / 2.0);
        let stacked = at("stacked");
        assert_eq!(stacked[0].area.width, stage_width);
        assert_eq!(stacked[0].area.height, 430.0);
        assert_eq!(stacked[1].area.y, TITLE_BAR + 430.0);
        let wide = at("two-one");
        assert_eq!(wide[0].area.width, 600.0);
        assert_eq!(wide[1].area.width, 300.0);
        let thirds = at("thirds");
        assert_eq!(
            thirds.iter().map(|p| p.area.width).sum::<f64>(),
            stage_width
        );
        assert!(thirds.iter().all(|p| p.area.y == TITLE_BAR));
        let grid = at("grid");
        assert_eq!(grid[0].area, rect(0.0, TITLE_BAR, 450.0, 430.0));
        assert_eq!(grid[3].area, rect(450.0, TITLE_BAR + 430.0, 450.0, 430.0));
        assert_eq!(at("single").len(), 1);
        assert_eq!(Preset::parse("nope"), None);
        assert_eq!(
            Preset::matching(2, &arrangement(Direction::Row, &[4.0, 2.0])).map(|p| p.name),
            Some("two-one")
        );
        assert_eq!(
            Preset::matching(2, &arrangement(Direction::Row, &[3.0, 1.0])),
            None
        );
        assert_eq!(
            Preset::matching(1, &arrangement(Direction::Column, &[1.0])).map(|p| p.name),
            Some("single")
        );
    }

    #[test]
    fn an_arrangement_with_the_wrong_count_falls_back_to_even() {
        let chosen = arrangement(Direction::Row, &[2.0, 1.0]);
        assert_eq!(chosen.weights_for(3), vec![1.0; 3]);
        assert_eq!(chosen.weights_for(2), vec![2.0, 1.0]);
        assert_eq!(
            arrangement(Direction::Grid, &[2.0, 1.0]).weights_for(2),
            vec![1.0; 2]
        );
        assert_eq!(
            arrangement(Direction::Row, &[0.0, 1.0]).weights_for(2),
            vec![1.0; 2]
        );
        let value = chosen.value(2);
        assert_eq!(value["direction"], "row");
        assert_eq!(value["preset"], "two-one");
        assert_eq!(
            value["ratios"][1].as_f64().map(|r| (r * 3.0).round()),
            Some(1.0)
        );
        assert_eq!(Direction::parse("column"), Some(Direction::Column));
        assert_eq!(Direction::parse("diagonal"), None);
    }

    #[test]
    fn a_placed_window_takes_exactly_half_the_work_area_or_all_of_it() {
        let area = rect(0.0, 25.0, 2880.0, 1775.0);
        assert_eq!(
            Place::Left.frame(area, (800.0, 600.0)),
            rect(0.0, 25.0, 1440.0, 1775.0)
        );
        assert_eq!(
            Place::Right.frame(area, (800.0, 600.0)),
            rect(1440.0, 25.0, 1440.0, 1775.0)
        );
        assert_eq!(Place::Full.frame(area, (800.0, 600.0)), area);
        assert_eq!(
            Place::Center.frame(area, (800.0, 600.0)),
            rect(1040.0, 612.0, 800.0, 600.0)
        );
        assert_eq!(Place::Center.frame(area, (4000.0, 3000.0)), area);
        let odd = rect(-1921.0, 0.0, 1921.0, 1080.0);
        let (left, right) = (
            Place::Left.frame(odd, (1.0, 1.0)),
            Place::Right.frame(odd, (1.0, 1.0)),
        );
        assert_eq!(left.width + right.width, odd.width);
        assert_eq!(left.x + left.width, right.x);
        for place in Place::ALL {
            assert_eq!(Place::parse(place.name()), Some(place));
        }
        assert_eq!(Place::parse("top"), None);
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
