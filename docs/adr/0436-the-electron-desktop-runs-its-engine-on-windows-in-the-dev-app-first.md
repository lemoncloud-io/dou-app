# ADR-0436: Windows desktop engine rollout and upgrade verification

> Status: Accepted · Decided: 2026-12-18 · Amends decision 8 of [ADR-0411](./0411-the-electron-desktop-hands-its-session-to-an-engine-it-starts.md) · Scope: `apps/desktop/`, `apps/cli/`, `.github/workflows/build-desktop.yml`

## Context

ADR-0411 let the Electron desktop app hand its session to the `apps/cli` engine and serve MCP from it, but never on
Windows. At that time the Windows app had no engine, MCP server or Connect Claude Code tray item.
DoU Studio and `dou` already run the same engine on Windows, where it listens on a named pipe and writes the pipe's
name to `<profile>/mcp.pipe` instead of serving `<profile>/mcp.sock`.

Three things kept the Electron app from following on Windows. The shell always connected to `mcp.sock`. The
command it registers with Claude starts with `/usr/bin/env ELECTRON_RUN_AS_NODE=1`, and Windows has no
`/usr/bin/env`. And the release workflow wrote the engine's server preset for the mac build only, so a Windows
engine would decline with `no-server`.

## Decision

1. **Gate production Windows activation on upgrade verification.** Dev builds follow the global engine switch.
   Production Windows also requires the build flag described under [Release verification](#release-verification).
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

- **Enable every production installer at merge.** A successful pipe test cannot establish that an existing user
  stays signed in after the engine takes ownership of the session. Keep publication separate from verification.
- **Register a `.cmd` wrapper that sets the variable.** Claude Desktop and Codex start servers without a shell, so a
  batch file needs `cmd /c` in front, one more layer to quote, for what every client already supports as `env`.
- **Run the pipe in the app's main process behind a flag instead of as Node.** It would boot Chromium and the
  single-instance lock for every Claude window, where `ELECTRON_RUN_AS_NODE` starts only Node.
- **Give the env to the engine separately from the program.** The program already crosses the utility process as
  arguments; a second channel for one variable adds a field to every layer between the shell and the registration.

## Consequences

- With the engine enabled, the Windows tray connects Claude Code as `dou-desktop-dev` in dev and `dou-desktop` in production.
- `apps/desktop/scripts/upgrade-check` still runs on macOS only. Windows upgrade verification remains manual.
- The copied Claude Code command uses POSIX quoting, which PowerShell reads with `claude.exe` but `cmd.exe` does not.
- On Windows the engine also finds an npm install of Claude Code or Codex: it reads the `claude.cmd` or `codex.cmd` shim and runs its target under `node.exe`, so it never needs `cmd.exe` and its quoting.

## Release verification

The desktop release owner approves the initial rollout separately from merging the code. Production Windows requires
both `MAIN_VITE_ENGINE_SESSION=on` and `MAIN_VITE_WINDOWS_ENGINE=on`. The latter defaults to disabled.
The combined [installer workflow](../../.github/workflows/build-desktop.yml) sets it for unpublished candidates
and for releases after approval. The standalone Windows workflow leaves it unset.

1. Run `build-desktop.yml` with `env=prod` and `publish=false`. Install the Windows artifact over a signed-in
   previous production version. Record the commit, run URL, OS, installer signature status and both versions.
2. Verify the same account opens without authentication after update and again after Quit and relaunch.
   Connect Claude Code from the tray as `dou-desktop` and verify that MCP `initialize` returns `serverInfo`.
3. Attach redacted evidence for each result to the release record. If any check fails or is pending, leave
   `WINDOWS_ENGINE_VERIFIED` unset. After all checks pass, the release owner sets that repository variable to
   `true` and publishes the verified revision through the combined workflow. This is a one-time rollout flag.
   It stays enabled for subsequent releases until explicitly cleared, so updates keep the same session owner.
4. To disable the rollout, clear the variable and publish a newer build. Installed binaries require an update.
   Disabling the engine cannot restore a session that was already lost.

The Windows `cli-service` job in [desktop-studio.yml](../../.github/workflows/desktop-studio.yml) runs
[windows-agent-smoke.mjs](../../apps/cli/scripts/windows-agent-smoke.mjs). It checks Claude Code and Codex
registration against the CLI engine, then launches Electron as Node and checks `initialize` for `serverInfo`.
It does not launch the packaged desktop UI or exercise a signed-in upgrade.
