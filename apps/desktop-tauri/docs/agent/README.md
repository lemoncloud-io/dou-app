# agent

The native "DoU Agent" window. No DoU engine runs inside this app: DoU logic runs in TypeScript on `@chatic/runtime` through `libs/runtime/adapters/node`, in the dou sidecar. The shell links no engine crate; its own `dou-mcp` binary is only a byte pipe.

## The engine is dou

The shell starts one `dou --profile <dir> serve` per profile, or uses the one already serving it, (see [shell](../shell/README.md#node-sidecar)). dou runs the DoU runtime and serves MCP on `<dir>/mcp.sock`; this window only displays and edits. The app stays in the menu bar (the tray elsewhere) with no window open and opens at login once an account is signed in, so an agent finds `mcp.sock` served until someone chooses Quit DoU ([Tray and shortcut](../shell/README.md#tray-and-shortcut)).

| Page or command                         | Source                                                                                                                                                                                                                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection: signed in, engine state     | `dou/status` on `mcp.sock` (`agent_state`). The account line shows `userName` and `cloudName`, or the ids when the session has no name; `guest` marks the device guest                                                                                                 |
| Connection: pairing code                | `dou/pair/start { client: 'agent' }`, `dou/pair/state` and `dou/pair/cancel`: the running dou pairs in its own process, no second process, and the phone shows this computer as "<computer name> · DoU Agent" (`agent_pair_start`, `agent_pair_cancel`, `agent_state`) |
| Connection: cloud list                  | `dou/clouds` (`agent_clouds`). `agent_choose_cloud` answers that choosing is not supported: dou enters the cloud its pairing was approved for                                                                                                                          |
| Connection: Claude Desktop, Claude Code | `dou/register/list`, `dou/register/add` and `dou/register/remove` (`agent_connectors`, `agent_connect`, `agent_disconnect`)                                                                                                                                            |
| Permissions                             | `dou/settings/get` and `dou/settings/set` (`agent_settings_get`, `agent_settings_set`)                                                                                                                                                                                 |
| Permissions: rooms                      | the `rooms_list` tool through `mcp.sock` (`agent_rooms`); it needs tier read or higher                                                                                                                                                                                 |
| Activity                                | `dou/activity`, the latest 200 entries (`agent_activity`)                                                                                                                                                                                                              |
| Ask: unread                             | `dou/unread` (`agent_unread`); listing never starts the Agent                                                                                                                                                                                                          |
| Ask: request, progress, stop            | `dou/ask/start`, `dou/ask/state` (polled once a second while a run is on) and `dou/ask/cancel` (`agent_ask_start`, `agent_ask_state`, `agent_ask_cancel`)                                                                                                              |
| Ask: send a draft                       | `dou/send` with `origin: 'ask'` (`agent_send`), only when the person presses Send                                                                                                                                                                                      |

Without a `dou` beside the app (or, in a debug build, `DOU_CLI_BIN` / `DOU_CLI_NODE_SCRIPT`) the engine shows as stopped, and every tab that needs it reports that `mcp.sock` does not answer.

The `dou` beside the app needs the stage's server address: the build bakes it as a preset (`DOU_PRESET_DEV_ENV_FILE` or `DOU_PRESET_PROD_ENV_FILE` when the sidecar is built), or the profile folder holds a `dou.env` that the shell passes as `--env-file`. A local `DOU_CLI_NODE_SCRIPT` build has neither unless you add `dou.env`. Without an address, Sign in fails at once and the window says the build has no server address (`reason: 'no_server'` from `dou/pair/start`).

## Running dou on its own

dou also runs without this app, for example `dou --profile <dir> --env-file <file> serve --site <id>`. Outside the shell nothing hands it the stage's `VITE_*` endpoints, so `--env-file` with them is required: without it `login` and `pair` stop and say the build has no server address. `dou sites` lists the places of the active cloud and `serve --site` enters one ([dou](../../../cli/README.md)); this window does not offer a place choice. One process per profile: when `dou` already serves the profile, the app uses it instead of starting its own ([shell](../shell/README.md#node-sidecar)).

## State push

While the Agent window is visible and not minimised, `src-tauri/src/agent_push.rs` builds the window state once a second and emits `agent-state` to that window only when it differs from the last one sent; `agent.js` re-renders the Connection page on the event instead of polling. A hidden, closed or minimised window costs one visibility check a second. Each tick asks the dou sidecar for `dou/status` over `mcp.sock` and reads its process status, the same as the `agent_state` command. The tick lives in Rust because the sidecar sends no change notification; one would replace the tick.

## Pages, theme and language

### Ask

Ask is the first page in the sidebar and the one the window opens on once an account is signed in (`ui/agent/ask.js`). The start screen has a large request box, example requests that fill the box, and an "N unread" line that opens the mentions, direct messages and new thread replies with Summary and Reply draft buttons. A request turns the page into a conversation: the request, what the Agent answered, and a draft card that the person edits and then sends, rewrites or discards. While a run is on, the page shows "Reading…" with Stop (Esc also stops). Enter sends a request and Shift+Enter adds a line.

The Agent only reads: the engine gives it read tools only. A draft reaches a room only through Send, which calls `agent_send`. The copy says "Agent", not "Claude". The page says what to do when something is missing: sign in (Connection), connect Claude Code when it is not on this computer or the engine answers `agent_unavailable`, and update dou when the attached dou has no `dou/unread` (the method is unknown). Errors read as the next step; `not_allowed` sends the person to Permissions. An engine refusal keeps its code in front of the message (`error.data.code`, see `mcp_pipe::error_text`). The page also reads a message that is the bare code (`busy`, `agent_unavailable`) or starts with `code:`. A failed run ends with an `error` event `{ code, text }`, where `code` is `agent_unavailable`, `timeout` or `claude_failed`; `No request <runId>.` means the engine restarted and lost the run. The unread list loads when the tab opens, after a send and after New request, never on a timer: `dou/unread` shares the read limit with the MCP tools. Send first checks that the account and cloud are the ones the draft was written under (`session_changed` otherwise), and the tab forgets its rooms, conversation and drafts when the account or cloud changes. `agent_send` and `agent_ask_start` are limited per minute in `handlers/limits.rs` (`AgentSend`, `AgentAskStart`).

A debug build answers the Ask commands itself when `DOU_AGENT_FAKE_ASK` is set (`src-tauri/src/agent/fake_ask.rs`, not compiled into a release): `1` answers with sample data, `offline` refuses a request with `agent_unavailable`, `update` answers every Ask command as a missing method.

The window has a sidebar and a page. The sidebar shows who is signed in and whether DoU is on, the pages and Open DoU. The pages are Ask (below), Connection (what is true now, sign-in, Claude Desktop and Claude Code, the account), Permissions (what Claude may do, which rooms it may read, which rooms it may post in, and the posting limit under Advanced) and Activity (what Claude read, posted or did to the window, newest first, filtered by kind) and Settings (the theme, the light or dark mode and the language). The Activity entry in the sidebar shows how many entries there are.

Connection starts with the Account card. While the engine is the device guest the app starts as, the card says Using DoU as a guest, that only this computer sees it, and offers Connect account; its tooltip says the phone approves by QR or notice and shows this computer as DoU Agent. Connect account starts the engine's pairing, and the card gives way to the code and QR until the phone approves, the code expires or the person cancels. For an account the card shows the name, the email and "This computer: <computer name> · DoU Agent" (`email` and `agentDeviceName` from `dou/status`), with Switch account, which starts a pairing, and Log out. Log out stays disabled until the engine has a logout method with its confirmation. The sidebar names the guest Guest, and the Ask page works for the guest as for an account.

Next comes a status card: one line on what is true now and, when something is missing, the one thing to do next. It reads, in order: DoU is off; no Claude app is connected; the access level is off (with a button to Permissions); otherwise Claude can use DoU and what it may do at the current level. The sidebar marks Connection with a dot while the card is not in its ready state or sign-in is under way.

The copy avoids internal names: access levels read as off, read only, read and post, everything, each with one line saying what it allows. Each unclear item has an `i` mark whose tooltip explains it. The page draws that tooltip itself (`#tip`, on hover and keyboard focus, kept inside the window) because WKWebView shows no native `title` tooltip. A re-render that produces the same markup leaves the panel untouched, so the tick and the `agent-state` event do not drop a tooltip or focus.

Sign-in shows the pairing code and a QR of the same code (the shell renders it as SVG with the `qrcode` crate); the phone's pairing scanner reads the bare code. Cancel stops the pairing (`dou/pair/cancel`).

Settings shows each theme as a card with a small window painted in that theme's colours. A theme is a palette: Default (DoU's own green), Dracula, Tokyo Night, Forest, One Dark, Nord, Catppuccin, Solarized and High contrast. Every palette has a light and a dark side, and the mode picks one: Light, Dark or System. System, the default, follows the OS appearance and switches when the OS does. Each palette and side is a block of CSS variables on `:root[data-theme=…][data-scheme=…]` in `agent.css`; the same block paints the cards (`.preview[data-theme=…][data-scheme=…]`), which show the side now in use. The palette and the mode are saved in the window's `localStorage` (`dou-agent-theme`, `dou-agent-mode`). `theme.js` applies them before the stylesheet paints, so the window does not flash another theme, and turns System into `data-scheme` light or dark. The DoU window keeps the web's own theme.

The language is Korean or English. The choice (system, `한국어`, English) is in Settings and is saved in `app-language.json` in the profile folder; "system" follows the OS language. The shell's own words follow the same choice: the tray menu and status line, the app's Agent menu, the widening dialog and the connect messages (`src-tauri/src/locale.rs`). The DoU window keeps the web's own language setting.

## Permissions

The Permissions page reads and writes `settings.json` through dou, so the rules are the ones `dou rooms` and the `settings_update` tool use: the tier (off, read, write, full; off by default), the rooms (`*` is every room, including new ones), and the write rate limit. The shell keeps no copy of these rules.

Saving first sends `dou/settings/set` with `dryRun: true`. When dou answers `widened: true`, the shell shows an OS dialog with the old and the new access; it sends the change only after Allow. A narrowing is saved without a dialog.

## Claude registration

The Connection page asks dou to register itself with Claude Desktop or Claude Code, the same code `dou connect claude` runs: it registers `dou mcp --profile <dir>` under `dou` (`prod`) or `dou-dev`, and for Claude Code it writes the same allow and ask rules. The status comes from `dou/register/list`: not installed, not registered, registered, or registered to another profile. Register refuses while another profile holds the name; remove that one first. The Copy command button copies the `claude mcp add` line for running it by hand.

## The window

`ui/agent/` is plain HTML and JavaScript served from the app, under a strict content security policy, in a window with its own capability. Every `agent_*` command checks that the caller is the window labelled `agent`; the remote web's capability allows `bridge_request` and `log_event` only. The window is opened from the Agent menu (Ctrl or Cmd + Shift + A) or the tray (Open DoU Agent…); a debug build also opens it when `DOU_OPEN_AGENT` is set.

`DOU_VAULT_KEY_FILE` (any value) keeps the vault key in a file in the profile folder instead of the OS keychain; read in debug builds only, for unattended runs and CI; a release build ignores it.
