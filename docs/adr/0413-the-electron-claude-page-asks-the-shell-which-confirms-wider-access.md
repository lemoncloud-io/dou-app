# ADR-0413: The Electron Claude page asks the shell, which confirms wider access itself

> Status: Accepted · Decided: 2026-12-09 · Builds on: [ADR-0411](./0411-the-electron-desktop-hands-its-session-to-an-engine-it-starts.md), [ADR-0400](./0400-the-tauri-app-is-one-desktop-app-whose-engine-holds-the-one-session.md) · Scope: `apps/desktop/`, `apps/desktop-web/`, `libs/host/desktop/`, `libs/host/web/desktop-shell/`, `.github/workflows/build-desktop.yml`

## Context

The Electron app's engine (ADR-0411) serves MCP, but a person could only connect Claude Code from the tray. The Tauri
app has a page for connecting Claude Code and Claude Desktop, choosing what Claude may read and post, and reading what
it did. The Electron page is a remote web the shell loads, so whatever the page may ask for, a compromised page may ask
for too. The engine's register, settings and activity methods already exist and stay unchanged.

## Decision

1. **The page asks the shell over one IPC channel, never the engine directly.** `window.electronAPI.agent.request`
   reaches `chatic-agent` in the main process, which answers only its own trusted frame and only while the engine
   holds the session; the shell talks to the engine socket.
2. **The shell, not the page, asks the person before anything that widens Claude's reach.** A settings save is
   previewed with `dryRun` first; when the engine says it widens access, when a connect would replace another DoU
   profile, and before any activity is deleted, the main process shows an OS dialog it words itself (Cancel by
   default). The page passes only its language. A first connect asks nothing, because it gives Claude nothing a
   compromised page could not already reach through the mirrored runtime.
3. **The page receives codes, not paths.** Connector answers carry status only, the Claude Code command is copied to
   the clipboard by the shell, and engine text reaches the page only for `bad_params`.
4. **Engine state is recorded beside the session, not inside it.** The shell wraps the engine host's first report and
   the session's log events to say why Claude is unavailable; the session code is untouched.
5. **A missing settings file keeps the engine default** (read and post on every room), as the Tauri app does; the
   status line says so and Permissions narrows it.
6. **Release mac builds carry the stage's server preset**, read from that stage's own secrets. A dev build without one
   fails; a prod build without one is packaged without it and warned about, because prod keeps the engine off.

## Alternatives

- **A page dialog for wider access.** A compromised page could skip it.
- **Writing `off` on first connect.** Diverges from the engine and the Tauri app, and makes the first connection look
  broken; the page shows the access level and narrows it in one save instead.
- **An engine-session API for state.** Touches the session path every update depends on.
- **Pushing state from the shell.** The engine has no change events; a three-second refresh while the page is visible
  matches the Tauri app.
- **`prod && prod_secret || dev_secret` in the workflow.** An empty prod secret would silently take the dev value.

## Consequences

- Connecting, saving and deleting go through one queue shared with the tray, one at a time.
- The Permissions tab lists rooms with the engine's `rooms_list` tool, which the engine records like any tool call; the
  tab asks once per visit and not at all while access is off.
- A dev release built with its preset starts handing the session to the engine on the next launch after the update,
  as ADR-0411 describes; the upgrade check covers it locally, and the first dev release should be checked once more.
