# Tools

Names and schemas follow the parked Rust `dou-mcp` crate, and so do outputs with one exception: `clouds_list` reports the relay as `default`, the runtime relay slot, where the crate reported `relay`. `socket_events` is new here; the crate had no such tool.

| Tool              | Needs               | What it does                                                                                  |
| ----------------- | ------------------- | --------------------------------------------------------------------------------------------- |
| `clouds_list`     | read                | The active cloud and the user id; the relay is `default`, the runtime relay slot.             |
| `rooms_list`      | read                | Every room (all pages) with unread count, plus whether each is readable and writable.         |
| `messages_read`   | read, allowed room  | A page of messages, oldest first.                                                             |
| `thread_read`     | read, allowed room  | A thread parent and its replies. `parentId` is the parent id or its number.                   |
| `messages_search` | read, allowed rooms | Keyword search in one room or all allowed rooms; local cache only.                            |
| `unread_digest`   | read                | Unread messages of allowed rooms.                                                             |
| `room_members`    | read, allowed room  | Members of a room, named from its user roster; works without a place.                         |
| `settings_get`    | read                | The settings the gate is using.                                                               |
| `events_list`     | read                | Mentions, direct messages, replies to me and new messages after a cursor; allowed rooms only. |
| `events_wait`     | read                | Waits for an event after a cursor; returns empty on timeout.                                  |
| `socket_events`   | read                | What happened on the engine's chat socket after a cursor; see below.                          |
| `message_send`    | write, allowed room | Sends text.                                                                                   |
| `thread_reply`    | write, allowed room | Replies to a message of the same room.                                                        |
| `reaction_set`    | write, allowed room | Adds or removes a reaction.                                                                   |
| `mention_send`    | write, allowed room | Sends text that mentions members.                                                             |

Message text, owner names, member names and room titles come from other people. Every such value in a result is
wrapped by `wrapUntrusted` in an `untrusted-message-content` envelope, and a closing tag inside the text cannot end it. `untrustedText` wraps one string the same way, for callers outside the DoU tools (the engine's `page_*` tools).

## `socket_events`

Takes `{ cursor?, limit?, timeoutMs? }` (`limit` 1 to 500, default 100; `timeoutMs` 0 to 60000, default 0, so it
returns at once unless asked to wait) and returns `{ entries, cursor, latest }`. When the page is not full, `cursor`
is `latest`, so entries the caller may not see do not pile up behind it; a `cursor` above `latest` means the engine
restarted, and the read starts again from 0. The entries come from the
`SocketEventLog` the MCP server passes to `createAgentTools({ socketEvents })` (`apps/cli` records its chat socket
there); without one the log stays empty. `createSocketEventLog()` keeps the last 500 entries with a cursor that only
grows.

Each entry is `{ seq, at, kind, socket, … }`: `kind` is `state` (`state` one of `connecting`, `reconnecting`, `open`,
`closed`; a close has `reason` — `offline`, `dropped`, `client`, `server`, `failed` — and the close `code`), `out` or
`in` (a frame: its `type` such as `chat.send` or `chat.send:error`, the `roomId` when the frame or its request named
one (for `channel.*` frames also `data.id`), the server's `errorCode` on an `:error` frame, and `ms` from request to reply when the reply carries the
request's id). `socket` numbers the connection and `host` names the server, without path or query. Nothing else is
stored: no message body, text, name, token or URL; `record` drops any other field and any value of the wrong shape.

With `allowRooms` `*` every entry is shown. Otherwise the tool shows connection entries, frames whose room is on
`allowRooms`, and frames with no room only when their type is room-free (`auth.*`, `system.*`, `device.*`,
`ROOM_FREE_TYPES`); any other frame without a room is hidden, since it may belong to a room that is not allowed. The
settings are read once per read, and the gate and the allow-list are checked again after the wait, as `events_wait`
does. Waiters are woken in a microtask, never inside the socket's message listener.
