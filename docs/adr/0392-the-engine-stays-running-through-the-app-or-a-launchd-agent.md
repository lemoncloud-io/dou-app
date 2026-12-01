# ADR-0392: The engine stays running through the app or a launchd agent

> Status: Accepted, decision 5 superseded by [ADR-0394](./0394-the-cli-pipes-mcp-itself-and-starts-the-engine-on-demand.md) · Decided: 2026-12-01 · Builds on: [ADR-0391](./0391-one-engine-two-launchers-and-only-a-person-widens-permissions.md) · Scope: `apps/cli/`, `apps/desktop-tauri/`

## Context

An agent reaches DoU through `dou-mcp`, a byte pipe to `<profile>/mcp.sock`. If no engine serves that socket, `dou-mcp` waits 15 seconds and exits, and the agent shows DoU as failed. Today the engine runs only while the desktop app is open (its sidecar exits with the app) or while someone keeps a terminal open.

## Decision

1. **The app keeps the engine while it lives in the menu bar**, opens at login and keeps the sidecar when its window closes.
2. **`dou start` registers a launchd user agent** `io.chatic.dou.<stage>` with `RunAtLoad` and `KeepAlive`, logging to `<profile>/logs/cli.log`; `dou stop` removes it. `launchctl bootstrap` and `bootout` run as argument vectors, never through a shell. An older agent that serves the same profile is shown and replaced.
3. **Registrations name a stable path.** launchd and MCP registrations use the app bundle's path or the package manager's `bin` link, never the resolved file (a Homebrew upgrade moves it). An app running from an App Translocation path is not registered.
4. **Switching cloud or place stops, switches and starts again.** No switch method is offered on `mcp.sock`.
5. **`dou-mcp` fails fast.** With no socket file it waits 3 seconds and exits with `DoU is not running for <profile>. Open the DoU app or run: dou start`; a socket that does not answer keeps the 15-second wait.
6. **`dou status` compares versions.** The engine reports its version in `dou/status`; when the installed file is newer, `dou status` says so and `dou start` restarts it.
7. **`dou uninstall`** stops the engine, removes the launchd agent and the agent registrations that name the profile, then asks before deleting the profile.

## Alternatives

- **`dou-mcp` starts the engine on demand.** Moves process lifetime and duplicate-start handling into the Rust pipe; reconsidered later for the path where an agent connects before anything is installed.
- **A switch method on `mcp.sock`.** Any MCP client on the socket could move the session.
- **Register the resolved path.** Breaks on every package-manager upgrade or app move.

## Consequences

- Windows and Linux have no background service yet; `dou serve` runs in the foreground there.
- A trashed app leaves its registrations behind; removing them is documented, because nothing is left to clean up after it.
