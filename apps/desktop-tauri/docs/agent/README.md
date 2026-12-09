# agent

The link between the app and the dou engine, and the Studio Agent tab that shows it. No DoU engine runs inside this app: DoU logic runs in TypeScript on `@chatic/runtime` through `libs/runtime/adapters/node`, in the dou sidecar. The shell links no engine crate; its own `dou-mcp` binary is only a byte pipe.

## The engine is dou

The shell starts one `dou --profile <dir> serve` per profile, or uses the one already serving it, (see [shell](../shell/README.md#node-sidecar)). dou runs the DoU runtime and serves MCP on `<dir>/mcp.sock`; the Agent tab only displays and edits. The app stays in the menu bar (the tray elsewhere) with no window open and opens at login once an account is signed in, so an agent finds `mcp.sock` served until someone chooses Quit DoU ([Tray and shortcut](../shell/README.md#tray-and-shortcut)).

| Page or command                         | Source                                                                                                                                                                                                                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection: signed in, engine state     | `dou/status` on `mcp.sock` (`agent_state`). The account line shows `userName` and `cloudName`, or the ids when the session has no name; `guest` marks the device guest                                                                                                 |
| Connection: pairing code                | `dou/pair/start { client: 'agent' }`, `dou/pair/state` and `dou/pair/cancel`: the running dou pairs in its own process, no second process, and the phone shows this computer as "<computer name> · DoU Agent" (`agent_pair_start`, `agent_pair_cancel`, `agent_state`) |
| Cloud and place menu                    | `dou/clouds` and `dou/sites` (`agent_clouds`, `agent_sites`); switching calls `dou/cloud/switch` and `dou/site/switch` (`agent_switch_cloud`, `agent_switch_site`)                                                                                                     |
| Connection: Claude Desktop, Claude Code | `dou/register/list`, `dou/register/add` and `dou/register/remove` (`agent_connectors`, `agent_connect`, `agent_disconnect`)                                                                                                                                            |
| Permissions                             | `dou/settings/get` and `dou/settings/set` (`agent_settings_get`, `agent_settings_set`)                                                                                                                                                                                 |
| Permissions: rooms                      | the `rooms_list` tool through `mcp.sock` (`agent_rooms`); it needs tier read or higher                                                                                                                                                                                 |
| Activity                                | `dou/activity`, the latest 200 entries (`agent_activity`)                                                                                                                                                                                                              |
| Activity: delete                        | `dou/activity/delete` with `{ ids }` or `{ all: true }` (`agent_activity_delete`); shown only when the entries carry an `id`                                                                                                                                           |
| Connection: sign out, switch account    | `dou/session/logout`, first with `dryRun: true` to count what goes (`agent_logout`)                                                                                                                                                                                    |

Without a `dou` beside the app (or, in a debug build, `DOU_CLI_BIN` / `DOU_CLI_NODE_SCRIPT`) the engine shows as stopped, and every tab that needs it reports that `mcp.sock` does not answer.

The `dou` beside the app needs the stage's server address: the build bakes it as a preset (`DOU_PRESET_DEV_ENV_FILE` or `DOU_PRESET_PROD_ENV_FILE` when the sidecar is built), or the profile folder holds a `dou.env` that the shell passes as `--env-file`. A local `DOU_CLI_NODE_SCRIPT` build has neither unless you add `dou.env`. Without an address, Sign in fails at once and the Agent tab says the build has no server address (`reason: 'no_server'` from `dou/pair/start`).

## Running dou on its own

dou also runs without this app, for example `dou --profile <dir> --env-file <file> serve --site <id>`. Outside the shell nothing hands it the stage's `VITE_*` endpoints, so `--env-file` with them is required: without it `login` and `pair` stop and say the build has no server address. `dou sites` lists the places of the active cloud and `serve --site` enters one ([dou](../../../cli/README.md)); the Agent tab switches them from the cloud and place menu. One dou per profile: when `dou` already serves the profile, the app uses it instead of starting its own ([shell](../shell/README.md#node-sidecar)).

## State push

While the Studio panel is expanded and the window is visible and not minimised, `src-tauri/src/agent_push.rs` builds the state once a second and emits `agent-state` to the `studio` webview only when it differs from the last one sent; `agent.js` re-renders the Connection page on the event instead of polling. A collapsed panel or a hidden, closed or minimised window costs one check a second. Each tick asks the dou sidecar for `dou/status` over `mcp.sock` and reads its process status, the same as the `agent_state` command. The tick lives in Rust because the sidecar sends no change notification; one would replace the tick.

The Agent tab also re-renders the Connection and Activity pages every three seconds, but only while the panel is expanded (`data-expanded` on the studio page) and the page is mounted; collapsing the panel stops the refresh, and expanding it mounts the tab and renders it at once.

## The Agent tab

The pages live in the Agent tab of the Studio panel ([studio](../studio/README.md)), `ui/studio/agent/`. The head of the tab shows who is signed in, whether DoU is on, and the cloud and place menu. Below are four pages: Connection (what is true now, sign-in, Claude Code and Claude Desktop, the account with Switch account and Sign out), Permissions (what Claude may do, which rooms it may read and post in, and the posting limit under Advanced), Controls (the Studio permission table, one switch per area, the actions that stay with people, and the recent Studio changes marked person or agent, or unknown when an event carries no origin; see [Studio state](../shell/studio.md#permissions)) and Activity (what Claude read, posted or did to the DoU app, newest first, filtered by kind). The Connection page marks itself with a dot while it is not ready, and Activity shows how many entries there are.

The cloud and place menu names where the engine reads, lists the clouds (the person's own space first) with the places of the active one, and switches the engine, and with it the DoU app; while a switch is in flight the menu is locked. Sign out and Switch account open a confirm dialog (`ui/studio/agent/logout.js`) that shows what `dou/session/logout { dryRun: true }` counts and what stays; confirming deletes them, and Switch account then starts pairing. A dry run that answers `done: true` is treated as an engine fault: the dialog shows no counts and says to update dou. The window asks the engine once per connection whether it knows `dou/session/logout` (`agent_logout_available`); without it Log out is off with the tooltip Coming soon, and Switch account starts a pairing at once.

Connection starts with the Account card. For the device guest the app starts as, it says Using DoU as a guest, that only this computer sees it, and offers Connect account, which starts the engine's pairing; the card gives way to the code and a QR of the same code (rendered as SVG by the shell with the `qrcode` crate) until the phone approves, the code expires or the person cancels (`dou/pair/cancel`). For an account the card shows the name, the email and "This computer: <computer name> · DoU Agent" (`email` and `agentDeviceName` from `dou/status`). Next comes a status card: one line on what is true now and, when something is missing, the one thing to do next (DoU is off; no Claude app is connected; the access level is off; otherwise what Claude may do at the current level). Under "Use DoU in Claude", Claude Code is the main card and Claude Desktop sits under a folded "Connect other apps" row, open when it is already connected.

The copy avoids internal names: access levels read as off, read only, read and post, everything, each with one line saying what it allows. Each unclear item has an `i` mark whose tooltip the page draws itself (`#tip`, on hover and keyboard focus) because WKWebView shows no native `title` tooltip. A re-render that produces the same markup leaves the page untouched, so the state push does not drop a tooltip or focus. The Activity page has a ⋯ menu with Delete on each entry and Delete all above the list, each after a confirm (`ui/studio/agent/confirm.js`). An engine without one of these methods answers "unknown method", which `engine()` turns into `update_needed`, and the page says to update dou.

The Studio theme and language apply to the tab ([studio](../studio/README.md#theme-and-language)). The language choice also drives the shell's own words: the tray menu and status line, the Studio menu, the widening dialog and the connect messages (`src-tauri/src/locale.rs`).

## Permissions

The Permissions page reads and writes `settings.json` through dou, so the rules are the ones `dou rooms` and the `settings_update` tool use: the tier (off, read, write, full; a profile with no `settings.json` gets write on every room, `openSettings` in `libs/agent-tools`, and an unreadable file gets off), the rooms (`*` is every room, including new ones), and the write rate limit. The shell keeps no copy of these rules.

Saving first sends `dou/settings/set` with `dryRun: true`. When dou answers `widened: true`, the shell shows an OS dialog with the old and the new access; it sends the change only after Allow. A narrowing is saved without a dialog.

## Claude registration

The Connection page asks dou to register itself with Claude Desktop or Claude Code, the same code `dou connect claude` runs: it registers `dou mcp --profile <dir>` under the profile's own name, and for Claude Code it writes the same allow and ask rules. The engine picks the name ([Claude registration names](../../../cli/docs/mcp/README.md#claude-registration-names)): `dou` for the default profile, `dou-<folder>` for every other one (`dou-prod-2`), so each open profile is its own MCP server in Claude and a rename in the app changes nothing there. The status comes from `dou/register/list`: not installed, not registered, registered (this profile, under any name), or registered to another profile. Register refuses while another profile folder holds that name; remove that one first. The Copy command button copies the `claude mcp add` line for running it by hand.

## Commands

Every `agent_*` command checks that the caller is the `studio` webview (`studio::from_studio`); `capabilities/studio.json` grants them to that webview only, and the DoU webview's capability allows only the web bridge commands (`bridge_request`, `log_event` and `back_pressed`) and the start page commands.

`DOU_VAULT_KEY_FILE` (any value) keeps the vault key in a file in the profile folder instead of the OS keychain; read in debug builds only, for unattended runs and CI; a release build ignores it.
