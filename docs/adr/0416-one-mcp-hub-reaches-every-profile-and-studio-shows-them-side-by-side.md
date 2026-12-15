# ADR-0416: One MCP hub reaches every profile, and Studio shows them side by side

> Status: Accepted · Decided: 2026-12-11 · Amended by: [ADR-0418](./0418-the-dou-command-owns-profile-folders-engine-lifetimes-and-event-subscriptions.md), [ADR-0426](./0426-agents-drive-studio-through-per-profile-page-scripts-and-a-closed-profile-stays-stopped.md) · Amends: [ADR-0405](./0405-one-tauri-shell-hosts-several-profiles-each-a-set-of-views-with-its-own-engine.md) decisions 2 (one profile shown at a time) and 7 (a Claude registration per profile) · Builds on: [ADR-0391](./0391-one-engine-two-launchers-and-only-a-person-widens-permissions.md), [ADR-0394](./0394-the-cli-pipes-mcp-itself-and-starts-the-engine-on-demand.md) · Scope: `apps/cli/`, `apps/desktop-tauri/`

## Context

ADR-0405 made one Tauri shell host several profiles, each with its own `dou serve` engine, `mcp.sock`, storage and DoU webview, and registered each profile with Claude under its own name (`dou`, `dou-prod-2`, …). In use with an agent:

- The agent reaches only the profiles a person registered by hand. A profile opened later is invisible to Claude until it is registered and Claude restarts.
- There is no default profile the agent can change, and no tool to list, create, rename or remove profiles.
- Only one profile is on screen at a time; two accounts side by side need a second window.
- The DoU Claude plugin is used without the Studio app: `dou setup` registers `dou mcp --profile ~/.dou/<stage>` and a background service. Whatever reaches several profiles must work there too.

The engines already keep their sockets live while a profile is hidden (each `socket_events` log keeps growing), so the gap is how the agent addresses them and how a person sees them.

## Decision

1. **A hub in the `dou` command reaches every profile.** `dou mcp --hub --profile <stage default>` is a stdio MCP server that connects to the `mcp.sock` of each profile of its stage (the stage folder and its numbered siblings, plus the folders DoU Studio hosts) and forwards each call there. It runs no DoU runtime of its own: one engine still holds one session (ADR-0405 decision 4), and the room access each engine enforces is unchanged (ADR-0391 decision 3).
2. **Every DoU tool takes an optional `profile`.** It names a profile by folder name, display name or folder path; without it the call goes to the default profile. Calls to different profiles run at the same time.
3. **The default profile is the agent's, not the window's.** It starts as the profile the hub was registered with and is changed with `profile_update { default: true }`, kept in `hub.json` in that folder. It does not move what DoU Studio shows; `profile_show` and `split_set` do that, when the person asks.
4. **The hub owns profile management.** `profiles_list`, `profile_create` (next numbered folder, signed in as a device guest), `profile_update` (name, default, cloud, place), `profile_delete` (numbered folders only, engine stopped, never the stage default or the default profile; Claude asks the person first) and `activity_list` (the engines' activity logs merged, each entry tagged with its profile).
5. **Channel notifications from every profile reach one connection.** Each carries `meta.profile` and names the profile in its text.
6. **The same path with and without Studio.** When Studio runs, the hub opens new profiles through it (`profile_open`) and its Studio tools reach it over `shell.sock` (`profiles.list`, `profiles.show`, `profiles.split`). Without Studio the hub starts an engine for a profile that has none (`dou --profile <dir> serve`, detached), and the Studio tools answer `shell_unavailable`. _(Amended 2026-12-15 by [ADR-0426](./0426-agents-drive-studio-through-per-profile-page-scripts-and-a-closed-profile-stays-stopped.md): `profile_close` closes a profile Studio hosts, and `profile_show` reopens a closed one.)_
7. **The stage default registration is the hub.** `dou connect claude`, `dou setup`, the Studio Agent tab and the Codex registration write `dou mcp --hub --profile <dir>` for the stage default profile (`dou`, `dou-dev`). Other profiles may still be registered on their own as `dou-<folder>`; the hub reaches them either way.
8. **Studio shows up to four profiles side by side.** The stage holds one pane per shown profile; the profiles are tabs in the title bar; one Studio panel acts on the focused pane. A profile in any pane counts as shown for notifications and unread counts.

## Consequences

- One registration gives an agent every profile, including ones created later, without restarting Claude.
- An agent can test with several accounts at once (send from one profile, wait for the other's channel notification) with no extra setup.
- Without Studio, engines the hub started keep running after the hub exits, like `dou serve` started by hand; the background service still serves only the stage default profile.
- A running profile cannot be deleted; the person quits Studio or stops that engine first. _(Amended 2026-12-15 by [ADR-0426](./0426-agents-drive-studio-through-per-profile-page-scripts-and-a-closed-profile-stays-stopped.md): Studio closes a hosted profile before deleting it.)_
- The Studio split view and the hub ship separately: an older Studio answers the split tools with `studio_outdated`.
- Claude Code matches permission rules by tool name, so an approval kept for a post tool covers every profile the hub reaches. Each profile's write rooms still decide where a post may land.
- A profile `dou stop` stopped stays stopped: the hub never starts an engine for it.
