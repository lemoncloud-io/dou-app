# ADR-0403: The Tauri app is one window with a Studio panel

> Status: Accepted · Decided: 2026-12-07 · Amends: [ADR-0400](./0400-the-tauri-app-is-one-desktop-app-whose-engine-holds-the-one-session.md) decisions 1 and 8 · Scope: `apps/desktop-tauri/`

## Context

ADR-0400 gave the Tauri app two windows: the DoU window with the deployed web at phone proportions, and the Agent window with connection, permissions, activity and Ask.

- Two windows meant two places to look. The Agent window opened beside the DoU window, at its own size, and was easy to lose behind it.
- The app is also where people building mini apps and the web will check their work: the screen size, the theme, the app settings, the environment, notifications, the network and the logs. A second and third window for those would make it worse.
- Ask duplicated what Claude Code and Claude Desktop already do through the MCP server, and its fake engine answers kept a second code path alive in the shell.

## Decision

1. **One window, two webviews.** The app opens one window built with Tauri's multi-webview API. The `studio` webview, a local page of the app, fills the window and draws the title bar, the stage and the Studio panel. The DoU webview (`main`) sits on top at the stage rect and keeps everything ADR-0400 gave the DoU window: the bridge, the start page, the offline page and the profile's storage.
2. **Compact or expanded.** Compact, the window is about 420 × 860 and the DoU webview fills it below the title bar, as the DoU window did. Expanded, it is about 1400 × 860: the DoU webview is a phone centred in the stage and the panel takes 500 px beside it. The shell computes both rects from the window size and recomputes them on every resize and scale change.
3. **The panel is Studio.** It has tabs for the screen, the theme, the app settings, the environment, notifications, the network, the logs and the agent. Only Agent works now; it carries the Agent window's Connection, Permissions and Activity pages and the cloud and place menu, calling the same engine methods (ADR-0400 decision 4).
4. **Ask is removed from the app.** The app no longer starts requests, lists unread messages for them or sends drafts. The engine keeps its methods; Claude reaches DoU through MCP.
5. **Studio has its own theme and language.** Nine palettes, each light and dark or following the system, paint the title bar, the stage and the panel. They and the Studio language are separate from the web's own theme and language.
6. **The DoU webview starts as a guest; an account is connected from the Agent tab.** While the engine holds no session, the DoU webview shows the shell's local start page while the shell signs this computer's device guest in, and offers Try again only while that keeps failing. It shows no pairing code and never asks for an account. An account is connected from the Agent tab's Connect account, which runs the engine's pairing (a code and a QR code); the DoU webview follows the engine to the account. This replaces ADR-0400 decision 8, where both windows showed the sign-in.

## Alternatives

- **Keep two windows.** Every Studio tab would add a window, or crowd the Agent window, and the person still arranges them by hand.
- **A separate Studio window docked to the DoU window.** Moving, resizing, minimising and focus would have to be kept in step by hand, and each OS breaks that differently (Spaces and full screen on macOS, snap on Windows, window managers on Linux).
- **Studio inside the web's debug overlay.** It cannot swap the app being shown for a mini app, and it ships with web releases rather than with the shell it inspects.

## Consequences

- The app needs Tauri's `unstable` feature for `Window::add_child`. A Tauri update can change that API; the window code is the one place that uses it.
- Capabilities match by webview label, not window label, because both webviews share the window.
- Anything the panel draws that would overlap the stage (dialogs, notices, menus) has to stay inside the panel or be native, because the DoU webview is on top.
- The Studio theme starts from the Agent window's saved theme once; after that it is saved under its own keys.
- People who used Ask in the app use it from Claude Code or Claude Desktop instead.
