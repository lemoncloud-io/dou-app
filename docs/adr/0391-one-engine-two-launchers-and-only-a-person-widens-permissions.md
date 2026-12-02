# ADR-0391: One engine, two launchers, and only a person widens permissions

> Status: Accepted · Decided: 2026-12-01 · Amended by [ADR-0397](./0397-reads-are-open-and-posts-are-approved-in-the-chat.md) and [ADR-0398](./0398-access-changes-are-approved-in-the-chat-every-time.md) for the `dou` CLI: a person still approves every widening, now in the Claude chat · Builds on: [ADR-0387](./0387-desktop-v2-runs-the-ts-runtime-in-node-and-rust-is-the-shell.md) · Scope: `apps/cli/`, `apps/desktop-tauri/`, `libs/agent-tools/`

## Context

People connect DoU to an AI agent (Claude Code, Claude Desktop) through MCP. The engine that serves MCP is `apps/cli`. It can be started by the desktop app (as its sidecar) or from a terminal. Sign-in, choosing a cloud and place, picking the rooms an agent may use, keeping the engine running and registering it with the agent are needed on both paths, and whether someone is a developer says nothing about which path they take.

An agent with a shell can run any command a person can. The permission file (`settings.json`) is read on every tool call and no tool changes it, but a command could.

## Decision

1. **One engine, shared modules.** Sign-in, stage and profile, cloud and place choice, the permission file, the background service and the agent registration live in `apps/cli/src/` outside `src/mcp/`. The `dou` commands, the app's Agent window (through the `dou/*` socket methods) and, later, MCP setup tools call the same functions.
2. **Two launchers, chosen by what is installed.** The app (GUI) and `dou` (CLI) are both ways to start the engine; neither is tied to a kind of user. Everyone operates DoU through the agent.
3. **Widening a permission needs a person.** Raising the tier or adding a room is refused by `dou rooms` without a terminal (TTY), and in the app and the MCP path it goes through an OS confirmation dialog. Narrowing needs no confirmation.
4. **Commands that do not widen permissions run without a terminal**, so an agent may run them for a person: `dou login --json` (the person still approves on another device), `dou connect claude` (the default tier is `off`), `dou start` and `dou stop`, `dou cloud` and `dou place` with `--id` (a switch clears the room list, see below). `dou logout` and `dou uninstall` keep requiring a terminal because they are tedious to undo.
5. **Rooms are split by use and bound to a place.** The permission file gains `writeRooms` (a subset of `allowRooms`) and `scope` (`cloudId`, `siteId`). Writes pass only for rooms in `writeRooms`; when the session's cloud or place differs from `scope`, `allowRooms` reads as empty. A file without `writeRooms` keeps today's behaviour. Direct-message rooms are left out of the write list by default.
6. **No command sends messages for a person.** A `dou send` would let an agent skip the room lists and the rate limit.
7. **Write tools send the text as given.** The `[AI] ` prefix is removed; a marker was never a product rule.

## Alternatives

- **The cli for developers, the app for everyone else.** Ties a launch method to a kind of person for no gain.
- **Require a terminal for every command.** An agent could not connect a machine that has only the cli.
- **Let tools change permissions.** One injected message could widen what the agent may do.
- **A room-name check on write tools.** Considered and not taken; the write list narrows the risk instead.

## Consequences

- An agent can sign the engine out of a cloud or switch places; the cost is lost access, never wider access.
- The Rust settings crate and the Agent window change with the permission file format.
- The engine's MCP tool names and inputs do not change.
