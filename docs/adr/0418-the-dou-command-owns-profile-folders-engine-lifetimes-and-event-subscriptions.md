# ADR-0418: The dou command owns profile folders, engine lifetimes and event subscriptions

> Status: Accepted · Decided: 2026-12-11 · Amends: [ADR-0416](./0416-one-mcp-hub-reaches-every-profile-and-studio-shows-them-side-by-side.md) consequence "engines the hub started keep running after the hub exits" · Builds on: [ADR-0405](./0405-one-tauri-shell-hosts-several-profiles-each-a-set-of-views-with-its-own-engine.md), [ADR-0391](./0391-one-engine-two-launchers-and-only-a-person-widens-permissions.md) · Scope: `apps/cli/`, `apps/desktop-tauri/`, `libs/agent-tools/`

## Context

After ADR-0416 one hub reaches every profile, with and without DoU Studio. Three gaps remain:

- **Profile folder rules live twice.** Studio (Rust) and the `dou` command (TypeScript) each decide which folder names count as profiles, which number a new profile gets, whether the `stage` file is read, and how a display name is cleaned. They disagree on all four; a folder Studio creates has no `stage` file.
- **Engines started without Studio cannot be listed or stopped.** The background service serves one profile per stage. Engines the hub starts for other profiles run detached and record nothing; `dou stop` boots out the stage service only, and on macOS leaves a detached engine running.
- **Local apps get few events pushed.** An engine pushes only mentions, direct messages and thread replies, as Claude channel notifications. Room messages, raw socket events and connection state must be pulled with a cursor.

## Decision

1. **The `dou` command writes profile folders.** Creating, renaming and deleting a profile goes through `dou profile create|rename|delete --json`; Studio calls it instead of writing folders itself. Reading the list stays in each language, because starting `dou` on every read is slow; a shared fixture of folder names, next numbers and names is tested by both. The Rust rules win where they differ: a numbered folder is `<stage>-N` with N ≥ 2 and no leading zero, a new profile takes the highest number plus one (a freed number is not reused, so a stale Claude registration never points at a new profile), and every created folder gets a `stage` file.
2. **Every engine records itself and can be asked to stop.** `dou serve` writes `<profile>/engine.json` (pid, who started it, when, stage, version) once its `mcp.sock` listens, and removes it on exit. `mcp.sock` answers `dou/shutdown`. `dou engines` lists the stage's profiles with their engines, removing records whose process is gone. `dou stop` stops the background service only when it serves that profile, then asks a remaining engine to shut down (falling back to a signal), and marks the profile stopped. It refuses a profile DoU Studio has open, which Studio would start again. The hub gains `profile_stop` and `profile_start`.
3. **Local clients subscribe to events.** `mcp.sock` answers `dou/events/subscribe`, after which the connection receives `notifications/dou/event` for the streams it chose: room messages (only rooms the engine may read), raw socket events and connection state, each with a per-stream sequence number and an explicit gap notice when entries were lost. `dou events --json` writes the same stream to stdout, which is how another local app's socket is fed. Claude channel notifications keep their three kinds; room messages reach Claude only for rooms a person lists in the new `pushRooms` setting, empty by default.

## Alternatives

- **Studio runs `dou` for every profile read.** One owner, but each list costs a Node start. Rejected for reads; kept for writes.
- **Keep both implementations as they are.** Already drifted in four rules.
- **Stop engines by pid with a signal only.** Works on Unix, differs on Windows, and leaves the socket file behind for the next start to clean. Kept only as the fallback.
- **One background service per profile.** Breaks the one-service-per-stage rule `dou setup`, `dou start` and uninstall rely on.
- **Push room messages to Claude by default.** Floods the conversation in busy rooms; opt-in per room instead.
- **Forward events to webhooks or other sockets from the engine.** Sends other people's messages off the machine or past the read limit; a pipe from `dou events` covers local apps.
- **Subscriptions ignore the read limit because the socket is owner-only.** Any local process the person runs would read rooms the agent may not; the engine's read limit applies to every reader.

## Consequences

- Studio and the hub create folders the same way; Studio-created profiles carry a `stage` file and the hub never mistakes another stage's folder for its own.
- Engines started without Studio can be found and stopped; a profile stopped this way stays stopped until `profile_start`, `dou start` (for the profile the background service serves) or a person opens it in Studio.
- `dou stop --profile <numbered profile>` no longer stops the stage default profile's background service.
- A local app reads everything the agent may read, in real time, without polling.
