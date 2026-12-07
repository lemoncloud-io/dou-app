# studio

The Tauri app opens one window. It holds two child webviews: `studio` (`ui/studio/`, served from the app) fills the window and draws the title bar, the stage background and the Studio panel; `main` (the deployed DoU web) sits on top of it at the stage rect. The window uses Tauri's `unstable` feature (`WindowBuilder` and `Window::add_child`); `src-tauri/src/window.rs` builds it and `src-tauri/src/studio/panel.rs` owns the layout.

## Layout

| Mode     | Window      | `main` (DoU)                                                              | Panel               |
| -------- | ----------- | ------------------------------------------------------------------------- | ------------------- |
| Compact  | ~420 × 860  | the whole window below the 40 px title bar                                | hidden              |
| Expanded | ~1400 × 860 | a 393 × 852 phone centred in the stage, shrunk to fit with a 24 px margin | 500 px on the right |

`studio::layout(width, height, expanded)` is a pure function that returns the studio, stage, main and panel rects; its unit tests cover compact, expanded, a tall window and a window shrunk below the phone. `studio::apply` sets both webviews' bounds and emits `studio-layout` to `studio` with the rects, the title-bar height, the macOS traffic-light inset and the build stage. The window recomputes on `Resized` and `ScaleFactorChanged`. Expanding widens the window within the monitor's work area and moves it left when it would run off the right edge; collapsing narrows it back. The window-state plugin may restore a size from an earlier run; the mode's size replaces it on open.

On macOS the title bar is the overlay style with a hidden title, so the traffic lights sit over the studio title bar. The title bar and its empty space carry `data-tauri-drag-region`.

`studio` draws a device frame behind the phone and the size in the title bar. Anything that would cover the DoU webview (dialogs, the notice, the logout layer) stays inside the panel column, because `main` is above `studio`. The app switcher opens a native menu (`studio_app_menu`) for the same reason: "DoU", checked, and the mini apps open now, disabled.

## Opening it

| Entry                                        | Effect                                           |
| -------------------------------------------- | ------------------------------------------------ |
| Studio menu: Show Studio (⌘⇧A, Ctrl+Shift+A) | opens the window if needed and toggles the panel |
| Panel button in the title bar                | toggles the panel                                |
| Tray: Open DoU                               | opens the window compact                         |
| Tray: Show Studio                            | opens the window if needed and expands the panel |
| `DOU_OPEN_STUDIO` (debug)                    | opens expanded at start                          |

## Tabs

The panel has eight tabs: Screen, Theme, App settings, Environment, Notifications, Network, Logs and Agent. Each lives in `ui/studio/tabs/<id>.js` and exports `render(container, context)`; `studio.js` loads it on first use and remembers the last tab (`dou-studio-tab`). Only Agent works; the others show a "not available yet" state (`tabs/soon.js`).

The Agent tab (`ui/studio/agent/`) is the old Agent window's pages: Connection, Permissions and Activity, with the account and the cloud and place menu at the top. It calls the same `agent_*` commands ([agent](../agent/README.md)). `agent_push` emits `agent-state` to `studio` only while the panel is expanded and the window is visible and not minimised.

## Theme and language

The gear in the panel head opens Studio settings: the palette (Default, Dracula, Tokyo Night, Forest, One Dark, Nord, Catppuccin, Solarized, High contrast), the mode (Light, Dark, System) and the Studio language. They paint the title bar, the stage and the panel only; the DoU web keeps its own theme and language. `ui/studio/theme.js` applies the palette before the stylesheet paints, saves it as `dou-studio-palette` and `dou-studio-mode`, and reads the old Agent window's `dou-agent-theme` and `dou-agent-mode` once when the new keys are missing. The language is saved in `app-language.json` in the profile folder and also drives the shell's menus and tray (`src-tauri/src/locale.rs`).

## Capabilities

`capabilities/studio.json` grants the `studio` webview the `studio_*` and `agent_*` commands, event listen, window dragging and the title-bar double-click. `capabilities/start.json` grants the `main` webview the start page commands, and `bridge.rs` adds its runtime capability for the web bridge commands (`bridge_request`, `log_event` and `back_pressed`) on the `main` webview. They match by webview label, not window label, because both webviews share the window. `command_drift_tests.rs` checks that every served command is in the build manifest, that the `studio` capability grants exactly the `agent_*` and `studio_*` commands and names only the `studio` webview, that the `start` capability grants exactly the start page commands to `main`, that the web bridge capability in `bridge.rs` is scoped with `.webview(MAIN)` and no `.window(`, that `studio` cannot reach the bridge or the start page commands, and that no Ask command is served.
