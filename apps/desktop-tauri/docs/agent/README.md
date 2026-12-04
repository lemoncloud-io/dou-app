# agent

The native "DoU Agent" window. No DoU engine runs inside this app: DoU logic runs in TypeScript on `@chatic/runtime` through `libs/runtime/adapters/node`, in the dou sidecar. The shell links no engine crate; its own `dou-mcp` binary is only a byte pipe.

## The engine is dou

The shell starts one `dou --profile <dir> serve` per profile, or uses the one already serving it, (see [shell](../shell/README.md#node-sidecar)). dou runs the DoU runtime and serves MCP on `<dir>/mcp.sock`; this window only displays and edits. The app stays in the menu bar (the tray elsewhere) with no window open and opens at login once an account is signed in, so an agent finds `mcp.sock` served until someone chooses Quit DoU ([Tray and shortcut](../shell/README.md#tray-and-shortcut)).

| Tab or command                          | Source                                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine sign-in: signed in, engine state | `dou/status` on `mcp.sock` (`agent_state`)                                                                                                        |
| Pairing code                            | the shell pauses the sidecar, runs `dou pair`, shows `pairing code: …` from its output and starts `serve` again when it ends (`agent_pair_start`) |
| Cloud list                              | `dou/clouds` (`agent_clouds`). `agent_choose_cloud` answers that choosing is not supported: dou enters the cloud its pairing was approved for     |
| Rooms in Permissions                    | the `rooms_list` tool through `mcp.sock` (`agent_rooms`); it needs tier read or higher                                                            |
| Permissions                             | `settings.json` through `crates/agent-settings`; dou re-reads it on every call                                                                    |
| Connectors                              | registers `dou-mcp --profile <dir>`, the byte pipe from a client's stdio to `mcp.sock`                                                            |

Without a `dou` beside the app (or, in a debug build, `DOU_CLI_BIN` / `DOU_CLI_NODE_SCRIPT`) the engine shows as stopped and pairing says the sidecar was not found.

## Running dou on its own

dou also runs without this app, for example `dou --profile <dir> --env-file <file> serve --site <id>`. Outside the shell nothing hands it the stage's `VITE_*` endpoints, so `--env-file` with them is required: without it `pair` fails with a bare `pairing failed`. `dou sites` lists the places of the active cloud and `serve --site` enters one ([dou](../../../cli/README.md)); this window does not offer a place choice. One process per profile: when `dou` already serves the profile, the app uses it instead of starting its own ([shell](../shell/README.md#node-sidecar)).

## State push

While the Agent window is visible and not minimised, `src-tauri/src/agent_push.rs` builds the window state once a second and emits `agent-state` to that window only when it differs from the last one sent; `agent.js` re-renders the Account tab on the event instead of polling. A hidden, closed or minimised window costs one visibility check a second. Each tick asks the dou sidecar for `dou/status` over `mcp.sock` and reads its process status, the same as the `agent_state` command. The tick lives in Rust because the sidecar sends no change notification; one would replace the tick.

## Permissions

The Permissions tab edits `settings.json` in the profile folder through `crates/agent-settings`: the tier (off, read, write, full; off by default), the rooms writes are allowed in, and the write rate limit (1–600 a minute, 1–10000 an hour, hour not below minute, at most 500 rooms). The crate owns these types.

## Connectors

`crates/connectors` registers a launcher with Claude Desktop (merging `mcpServers.<name>` into `claude_desktop_config.json`, keeping every other key, with a one-time `.dou-backup` copy and an atomic write) and Claude Code (`claude mcp add --scope user <name> -- <launcher> --profile <dir>` as a fixed argument vector, no shell). The server name follows the shell's stage (`build_stage()`): `dou` for `prod`, `dou-dev` for any other stage, the same rule as the cli, so a dev and a prod build register side by side. The shell passes the name to the crate (`server_name(stage)` and `Launcher.name`, and to both unregister calls); the crate reads no stage itself. Status is read from the config files, not from a live connection. The launcher is the `dou-mcp` binary beside the app; while it is missing, Connect reports that and registers nothing.

## The window

`ui/agent/` is plain HTML and JavaScript served from the app, under a strict content security policy, in a window with its own capability. Every `agent_*` command checks that the caller is the window labelled `agent`; the remote web's capability allows `bridge_request` and `log_event` only. The window is opened from the Agent menu (Ctrl or Cmd + Shift + A) or the tray (Open DoU Agent…); a debug build also opens it when `DOU_OPEN_AGENT` is set.

`DOU_VAULT_KEY_FILE` (any value) keeps the vault key in a file in the profile folder instead of the OS keychain; read in debug builds only, for unattended runs and CI; a release build ignores it.
