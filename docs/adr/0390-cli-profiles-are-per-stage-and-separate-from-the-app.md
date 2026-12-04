# ADR-0390: cli profiles are per stage and separate from the app's

> Status: Accepted, decision 4 superseded by [ADR-0400](./0400-the-tauri-app-is-one-desktop-app-whose-engine-holds-the-one-session.md) (the app and the cli share the stage's profile) · Decided: 2026-12-01 · Builds on: [ADR-0389](./0389-the-cli-bakes-public-endpoints-and-public-builds-know-only-prod.md) · Scope: `apps/cli/`

## Context

A profile is a folder that holds one engine's session, settings and sockets, and one process may own it at a time. `dou` defaults to `~/.dou/default` and takes its stage from whatever env it is given, so a prod session can be opened with dev endpoints. The desktop app keeps its own profile in its application data folder and runs its own sidecar there.

## Decision

1. **One profile per stage.** `dou` uses `~/.dou/prod`; `dou --dev` uses `~/.dou/dev`. `--profile <dir>` still names any folder.
2. **A profile records its stage.** A `stage` file (`prod` or `dev`) is written on first use; opening the profile with the other stage is refused.
3. **The folder is created with mode 0700.**
4. **The cli and the app do not share a profile.** The app keeps its application data folder (different for its dev and prod builds). Using both shows the account two devices.
5. **An old `~/.dou/default` is not moved silently.** On first run `dou` asks which stage it belongs to.
6. **The MCP server name follows the stage:** `dou` for prod, `dou-dev` for dev, the same rule in the cli and the app's Connectors.

## Alternatives

- **Share the app's profile.** The app's sidecar already owns it; two engines would overwrite one session.
- **No stage, only `--env-file`.** A prod session could start against dev endpoints.
- **Named profiles in a registry.** A folder is already the unit of an instance; a registry is one more file to keep right.

## Consequences

- Someone who uses the app and `dou` signs in twice.
- Switching stage is a flag, not an edit of an env file.
