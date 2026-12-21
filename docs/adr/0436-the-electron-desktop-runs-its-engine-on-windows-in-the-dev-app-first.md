# ADR-0436: The Electron desktop runs its engine on Windows, in the dev app first

> Status: Accepted · Decided: 2026-12-18 · Amends decision 8 of [ADR-0411](./0411-the-electron-desktop-hands-its-session-to-an-engine-it-starts.md) · Scope: `apps/desktop/`, `apps/cli/`, `.github/workflows/build-desktop.yml`

## Context

ADR-0411 let the Electron desktop app hand its session to the `apps/cli` engine and serve MCP from it, but never on
Windows. So the Windows app offers Claude nothing: no engine, no MCP server, no Connect Claude Code in the tray.
DoU Studio and `dou` already run the same engine on Windows, where it listens on a named pipe and writes the pipe's
name to `<profile>/mcp.pipe` instead of serving `<profile>/mcp.sock`.

Three things kept the Electron app from following on Windows. The shell always connected to `mcp.sock`. The
command it registers with Claude starts with `/usr/bin/env ELECTRON_RUN_AS_NODE=1`, and Windows has no
`/usr/bin/env`. And the release workflow wrote the engine's server preset for the mac build only, so a Windows
engine would decline with `no-server`.

## Decision

1. **Windows runs the engine in both channels.** The initial rollout limited Windows to the dev app.
   The production rollout below replaces that restriction and moves the manual upgrade check to release verification.
2. **The shell reaches the engine where it says it listens.** On Windows the shell reads the pipe name from
   `userData/engine/mcp.pipe` at every connect, as `dou mcp` does; a missing or empty file is an engine that is not
   running.
3. **A registered program may start with variable assignments.** The shell passes the engine
   `ELECTRON_RUN_AS_NODE=1 <the app binary> <Resources/engine/main.mjs>` on Windows. Leading `NAME=value` entries
   become the server's environment: `-e` for `claude mcp add`, `env` in Claude Desktop's config, `--env` for
   `codex mcp add`, and an `env` field in `dou/register/list` that the copied Claude Code command carries. macOS
   keeps `/usr/bin/env`, so existing registrations stay as they are.
4. **Both builds get the server preset.** The release workflow writes the stage's preset for the Windows build too.

## Alternatives

- **Turn it on for prod Windows at once.** Nobody has run the session hand-over on a Windows machine, and the hard
  condition of ADR-0411 is that an update never signs a person out. The dev app finds that out first.
- **Register a `.cmd` wrapper that sets the variable.** Claude Desktop and Codex start servers without a shell, so a
  batch file needs `cmd /c` in front, one more layer to quote, for what every client already supports as `env`.
- **Run the pipe in the app's main process behind a flag instead of as Node.** It would boot Chromium and the
  single-instance lock for every Claude window, where `ELECTRON_RUN_AS_NODE` starts only Node.
- **Give the env to the engine separately from the program.** The program already crosses the utility process as
  arguments; a second channel for one variable adds a field to every layer between the shell and the registration.

## Consequences

- The Windows tray connects Claude Code as `dou-desktop-dev` in dev and `dou-desktop` in production.
- `apps/desktop/scripts/upgrade-check` still runs on macOS only. Windows upgrade verification remains manual.
- The copied Claude Code command uses POSIX quoting, which PowerShell reads with `claude.exe` but `cmd.exe` does not.
- On Windows the engine also finds an npm install of Claude Code or Codex: it reads the `claude.cmd` or `codex.cmd` shim and runs its target under `node.exe`, so it never needs `cmd.exe` and its quoting.

## Production rollout (2026-12-21)

Decision 1 now extends to production Windows builds. The build switch applies to every channel. Windows CI covers
registration and an MCP handshake through Electron. It does not cover upgrading a signed-in desktop installation.
We accept that remaining risk instead of deferring activation. Before publishing, check that a signed-in Windows
user stays signed in after updating and restarting, then connect Claude Code from the tray as `dou-desktop`.
