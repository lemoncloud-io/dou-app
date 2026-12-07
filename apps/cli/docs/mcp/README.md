# MCP server

`dou serve` answers the Model Context Protocol on `<profile>/mcp.sock`. One server, one profile, any number of clients. A client is normally `dou mcp --profile <dir>`, a byte pipe from a stdio MCP client (Claude Code, Claude Desktop) to this socket, which `dou connect claude` registers. The engine stays a separate long-running process because one process may own a profile while every Claude window starts its own pipe.

```
Claude Code --stdio--> dou mcp --mcp.sock--> dou serve --shell.sock--> desktop shell
                                                 |
                                         @chatic/runtime (DoU session)
```

The shelved Tauri app still carries the Rust `dou-mcp`, which waits 3 s on a missing socket and starts nothing. `dou connect claude` replaces a `dou-mcp` registration under the name it writes (asking first when it names another profile) and lists any other as one of the other DoU registrations ([ADR-0394](../../../../docs/adr/0394-the-cli-pipes-mcp-itself-and-starts-the-engine-on-demand.md)).

## The pipe

`dou mcp` copies bytes both ways and adds nothing; it ends when the server closes the socket, and closes its sending side when stdin ends. `serve` keeps the connection half open until every answer to what it already read is written, then closes. An error on stdout or stdin ends the pipe without a stack trace. `src/main.ts` runs it before loading the runtime, so it touches no session file; measured cold, an `initialize` round trip through it takes about 0.14 s on an Apple silicon Mac (Node alone starts in 0.03 s).

| Situation                                                                | What `dou mcp` does                                                                                                                                                                                                            |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `mcp.sock` path over 103 bytes                                           | exits 1 at once with the `serve` message (`Use a shorter --profile.`)                                                                                                                                                          |
| socket answers                                                           | connects at once                                                                                                                                                                                                               |
| socket missing or refusing, `<dir>/stopped` exists (`dou stop` wrote it) | starts nothing and exits 1 at once with `DoU is stopped for <dir>. Run: dou start`                                                                                                                                             |
| socket missing or refusing, macOS, a loaded launch agent serves `<dir>`  | `launchctl kickstart` (no restart when it already runs), then retries every 250 ms for up to 15 s; Windows: `schtasks /Run` of the enabled task that serves `<dir>` (ignored when it already runs), or the Run entry's command |
| the same, the agent that serves `<dir>` is unloaded                      | starts nothing and waits up to 15 s: `login`, `pair`, `logout`, `cloud` and `place` unload it while they own the profile                                                                                                       |
| the same, this stage has no launch agent                                 | writes the stage to `<dir>`, creates the agent as `dou start` does, then waits up to 15 s; a failed start prints `The background service did not start: …` and waits 3 s                                                       |
| otherwise                                                                | waits 3 s (this stage's agent or task, loaded or not, serves another profile and is left alone; Linux has no service)                                                                                                          |
| still no socket                                                          | exits 1 with `DoU is not running for <dir>. Run: dou start`                                                                                                                                                                    |
| socket still refusing                                                    | exits 1 with `cannot reach the DoU MCP server of <dir>: <error>. Run: dou start`                                                                                                                                               |

## Transport

- Newline-delimited JSON-RPC 2.0, the MCP stdio framing, over a Unix socket (mode `0600`, removed on exit). A socket left by a dead process is replaced; a live one makes `serve` fail with `another dou already serves …`.
- Windows: a named pipe `\\.\pipe\dou-mcp-…`; its name is written to `<profile>/mcp.pipe` (the shell does the same for `shell.pipe`).
- Implemented methods: `initialize` (echoes the client's protocol version, returns `instructions` and declares the `claude/channel` capability), `ping`, `tools/list` (with MCP `annotations`: `readOnlyHint` for reads, `openWorldHint` for posts), `tools/call`; notifications get no answer. No MCP SDK is used.
- **Pushed events.** After a client sends `notifications/initialized`, `serve` writes a `notifications/claude/channel` notification on that connection for every new mention, direct message or thread reply in a readable room: `params.content` holds the sender and the text in the untrusted envelope plus how to answer, `params.meta` holds `kind`, `seq`, `room_id`, `message_id`, `sender_id` and `parent_id`. Plain room messages are not pushed; `events_list` and `events_wait` still return them. A client that does not support channels ignores the notification, and `events_wait` keeps working.
- Non-MCP methods for the shell's Agent window, ignored by MCP clients. A method that fails answers a JSON-RPC error with code `-32000`, the message, and the error name in `data.code` (for example `not_allowed`, `busy`, `bad_params`). `dou/status` (signed in, user, `userName` and `cloudName` when the session knows them, active server, `capabilities.shell` (whether the desktop shell's socket is there); for a cloud also `siteId`, the selected place, and `committedSiteId`, the place the session token names), `dou/clouds` (active cloud and the clouds the pairing entered) and `dou/sites` (the active cloud's places, as `dou sites` prints them). Choosing the cloud or the place is not offered over MCP: `dou setup` enters one, and `dou cloud --id` / `dou place --id` change it.
- Methods that change things for the Agent window, also ignored by MCP clients (`src/mcp/engineMethods.ts`). The socket is the user's own (mode 0600), the same trust as `settings.json`; the window asks the person before it widens access.
    - `dou/settings/get` returns `{ settings }`. `dou/settings/set` takes `tier`, `allowRooms`, `writeRooms`, `perMinute`, `perHour` and `dryRun`, checks them like `dou rooms`, and returns `{ before, after, widened, saved }`. A dry run saves nothing.
    - `dou/register/list` returns the server name, the profile, `claudeCode` and `claudeDesktop` (`not-installed`, `not-registered`, `registered` or `different`), the Claude Desktop config path and the `dou mcp` command line. `dou/register/add` with `target` `claude-code` or `claude-desktop` runs what `dou connect claude` runs, including the Claude Code allow and ask rules; it returns `{ conflict }` while another profile holds the name. `dou/register/remove` removes this profile's entry.
    - `dou/pair/start` starts a device pairing inside the running process and `dou/pair/state` reports `idle`, `starting`, `waiting` (with `code`, `expiredAt`, `pairingId`), `applying`, `done` or `failed` (with `message`). `dou/pair/cancel` stops it. One pairing runs at a time.
    - `dou/activity` returns `{ entries }`, newest first (`limit`, default 50, at most 200). Each entry has `at`, `tool`, `kind` (`read`, `post`, `screen` for the shell tools, `other`), `room` when the call named one, `ok`, and `error` (a code) when it failed, and `origin` when the call came from the Agent window instead of an MCP client (`ask` for `dou/send`). The log lives in memory, keeps the last 200 calls and is lost on restart; it keeps no message text or other arguments (`src/mcp/activity.ts`).
- Methods for the Agent window's request tab (`src/mcp/requestMethods.ts`). They call the agent tools' own handlers, so they read and post under the same tier, allow-lists and rate limits as an MCP client; they change no permission rule.
    - `dou/unread` takes `{ limit? }` (default 50, at most 200) and returns `{ items }`, newest first. It runs `unread_digest` (20 rooms, 20 messages each), so it reads only rooms allowed for reading and marks nothing read. Each item is `{ id, roomId, roomName, threadId?, kind, from: { id, name }, text, at }`. `kind` is `mention` (mentions the user or everyone), `dm` (a direct-message room) or `thread` (a reply in a thread), checked in that order; the user's own messages and plain room messages are left out. The text comes without the untrusted envelope, because the window shows it to the person, not to a model. `thread` here is any unread thread reply; the pushed `thread_reply` event is narrower (a reply to the user's own message), because the digest does not say who wrote the parent. If the account changes during the call it fails with `session_changed`. It counts against the same read rate limit as the MCP tools (30 a minute, 300 an hour), so the window asks when the person opens the tab or a new event arrives, not on a timer.
    - `dou/send` takes `{ roomId, text, threadId?, origin: 'ask' }` and returns `{ messageId }`. Without `threadId` it runs `message_send`; with one it runs `thread_reply`. A refusal by the tier or the allow-lists (`tier_off`, `tier_read_only`, `room_not_allowed`, `room_read_only`) becomes `not_allowed` with the same message; `rate_limited` and `bad_params` stay as they are. Each call adds an activity entry with `kind: 'post'`, the room and `origin`.
    - `dou/ask/start`, `dou/ask/state` and `dou/ask/cancel` run Claude Code for an Agent request with the DoU read tools only; see [Agent requests](../../README.md#agent-requests).
- `dou/runtime` lets the desktop app's DoU window use this process's session instead of signing in by itself (`src/mcp/runtimeMethod.ts`). The shell keeps one connection open and passes the page's requests through without reading them.
    - `{ watch: true }` answers `{ held }` (whether the engine is signed in) and from then on writes a `dou/runtime/held` notification with `{ held }` on that connection each time it changes.
    - `{ type, data }` with `type` one of `RuntimeHello`, `RuntimeCall`, `RuntimeSubscribe`, `RuntimeUnsubscribe`, `FetchSessionOwner`, `SetSessionOwner` or `SetDefaultSessionOwner` answers the page's reply envelope (`{ type: 'On…', success, data | error }`), built by `createNodeRuntimeBridge` in [`@chatic/runtime-node`](../../../../libs/runtime/adapters/node/README.md). The engine owns the session: `FetchSessionOwner` answers `native` and both `Set…` requests answer `NOT_ALLOWED`. Runtime events and session changes come back as `dou/runtime/push` notifications with `{ type: 'OnRuntimeEvent' | 'OnRuntimeSessionChanged', data }`.
    - Each connection has its own bridge, disposed when it closes. `dou/runtime` lines are answered as soon as they finish rather than in order, so one slow call does not hold back the others; every other method keeps the in-order answers.
- **Session upkeep.** `serve` runs the relay and cloud credential guards and, once the push sidecar reports an FCM token, registers this device for push with the platform `desktop` (`src/connection.ts`). A logout that the runtime reports ends the hold, so the DoU window learns of it from `dou/runtime/held`.

## Tools

`tools/list` returns everything [`createAgentTools`](../../../../libs/agent-tools/README.md) builds (DoU tools and their gate), then the harness tools below. DoU tools run in this process on the runtime; harness tools are forwarded to `<profile>/shell.sock` as one JSON-RPC call each and carry no logic here.

| Tool             | Shell method                                               | Tier needed               |
| ---------------- | ---------------------------------------------------------- | ------------------------- |
| `app_reload`     | `reload`                                                   | write                     |
| `app_source`     | `app_source` (`set` switches the app)                      | read to get, write to set |
| `screenshot`     | `screenshot` — returned as an MCP `image` block            | read                      |
| `logs_tail`      | `logs_tail` (`file`: webview, node, shell; `lines` ≤ 1000) | read                      |
| `mini_app_open`  | `mini_app_open` (params passed through)                    | write                     |
| `mini_app_list`  | `mini_app_list`                                            | read                      |
| `mini_app_close` | `mini_app_close` (params passed through)                   | write                     |

When the shell is not running a harness tool returns the tool error `shell_unavailable`; DoU tools are unaffected.

## Changing access

`settings_update` (`src/mcp/settingsTools.ts`) changes `tier`, `allowRooms` and `writeRooms` (`*` for every room) with the same checks as `dou rooms`, and answers `{before, after, widened}`. It runs at any tier, including `off`. `dou connect claude` puts it in Claude Code's `permissions.ask`, so the person approves every call in the chat ([ADR-0398](../../../../docs/adr/0398-access-changes-are-approved-in-the-chat-every-time.md)).

## Permissions

`<profile>/settings.json` is read on every call ([permissions](../../../../libs/agent-tools/docs/permissions/README.md)). A missing file means the open start of ADR-0397 (tier `write`, every room, posts approved in the Claude chat); one that cannot be read or parsed means tier `off`, no rooms. Harness tools follow the tier only: `off` refuses all, `read` refuses the ones marked write. The owner edits the file from the shell's Agent window, with `dou rooms`, or by approving a `settings_update` call.

A screenshot shows whatever is on screen, including rooms outside `allowRooms`; it is allowed at tier `read` because the owner who runs the harness sees the same screen.
