# ADR-0394: The cli pipes MCP itself and starts the engine on demand

> Status: Accepted · Decided: 2026-12-01 · Supersedes: decision 5 of [ADR-0392](./0392-the-engine-stays-running-through-the-app-or-a-launchd-agent.md) · Scope: `apps/cli/`

## Context

An agent reaches the engine through a byte pipe from its stdio to `<profile>/mcp.sock`. That pipe was the Rust `dou-mcp`, which ships only inside the Tauri desktop app. The app's release is on hold and the cli ships alone first, so a cli-only install had nothing to register with Claude. The engine must stay a separate long-running process: one process may own a profile, and every Claude window starts its own pipe.

ADR-0392 made the pipe fail after 3 seconds when no socket exists and left starting the engine to the person (`dou start`). An agent that connects first then shows DoU as failed until someone runs a command.

## Decision

1. **`dou mcp --profile <dir>` is the pipe.** It copies bytes between stdin/stdout and `mcp.sock` (Windows: the pipe named in `mcp.pipe`), as `dou-mcp` did. `main.ts` runs it before loading the runtime, so it starts fast and touches no session file.
2. **It starts the engine when the socket is missing or refuses.** On macOS it kickstarts the loaded launch agent that serves the profile, or creates this stage's agent as `dou start` does when there is none, then waits up to 15 seconds. It never loads an agent a command has unloaded while it owns the profile, and never replaces this stage's agent when that agent serves another profile. Elsewhere it waits 3 seconds. It then exits 1 with `DoU is not running for <profile>. Run: dou start`.
3. **`dou connect claude` registers `dou mcp`** from the same stable path as the launch agent (the package manager's `bin` link or the app bundle, node and the script for a repository build), with `--dev` for the dev stage. Existing `dou-mcp` registrations are still found and listed.

## Alternatives

- **Keep the Rust `dou-mcp` and ship it beside `dou`.** Two executables to build, sign and keep in step, for a pipe Node does in a few dozen lines; the start-up cost Node adds (about 0.1 s) is paid once per Claude window.
- **Fail fast, as ADR-0392 decided.** Leaves the first agent connection broken until a person runs `dou start`.
- **Run the engine inside the pipe.** Several Claude windows would each own the profile.

## Consequences

- Opening Claude can install a launch agent for a profile that had none. `dou stop` removes it, but the next `dou mcp` installs it again while a Claude registration names the profile; keeping DoU stopped means removing the registration too, until `stop` leaves a marker the pipe honours.
- If the desktop app comes back, its sidecar and an agent `dou mcp` created would compete for the app's profile; the app has to take over or skip that agent.
- A cli-only package no longer needs `dou-mcp`, so the Homebrew formula of ADR-0393 installs `dou` alone.
- A profile used only through `dou mcp` is claimed for its stage the first time the engine is started for it.
- The shelved Tauri app's `dou-mcp` keeps the ADR-0392 behaviour until that app is picked up again.
