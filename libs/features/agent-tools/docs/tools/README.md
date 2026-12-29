# Tools

Names and schemas follow the parked Rust `dou-mcp` crate, and so do outputs with one exception: `clouds_list` reports the relay as `default`, the runtime relay slot, where the crate reported `relay`. `socket_events` and `image_send` are new here; the crate had no such tools.

| Tool              | Needs               | What it does                                                                                  |
| ----------------- | ------------------- | --------------------------------------------------------------------------------------------- |
| `clouds_list`     | read                | The active cloud and the user id; the relay is `default`, the runtime relay slot.             |
| `rooms_list`      | read                | Every room with its title (a 1:1 has the other person's name), unread count and access.       |
| `messages_read`   | read, allowed room  | A page of messages, oldest first.                                                             |
| `thread_read`     | read, allowed room  | A thread parent and its replies. `parentId` is the parent id or its number.                   |
| `messages_search` | read, allowed rooms | Keyword search in one room or all allowed rooms; local cache only.                            |
| `unread_digest`   | read                | Unread messages of allowed rooms.                                                             |
| `room_members`    | read, allowed room  | Members of a room with their name and `role`, `owner` or `member`; works without a place.     |
| `settings_get`    | read                | The settings the gate is using.                                                               |
| `events_list`     | read                | Mentions, direct messages, replies to me and new messages after a cursor; allowed rooms only. |
| `events_wait`     | read                | Waits for an event after a cursor; returns empty on timeout.                                  |
| `socket_events`   | read                | What happened on the engine's chat socket after a cursor; see below.                          |
| `message_send`    | write, allowed room | Sends text.                                                                                   |
| `thread_reply`    | write, allowed room | Replies to a message of the same room.                                                        |
| `reaction_set`    | write, allowed room | Adds or removes a reaction.                                                                   |
| `mention_send`    | write, allowed room | Sends text that mentions members.                                                             |
| `image_send`      | write, allowed room | Sends image files of this computer as one message; see below.                                 |

Message text, owner names, member names and room titles come from other people. Every such value in a result is
wrapped by `wrapUntrusted` in an `untrusted-message-content` envelope, and a closing tag inside the text cannot end it. `untrustedText` wraps one string the same way, for callers outside the DoU tools (the engine's `page_*` tools).

## `image_send`

Takes `{ channelId, paths, text?, parentId?, userIds? }`. `paths` are 1 to 10 absolute paths, shown in that order;
`parentId` sends the message as a reply in that thread, and `userIds` mentions people and needs `text`. It returns the
sent message with `images`, how many were sent, and `failed`, the ones left out as `{ index, reason }`, where `index` is
the place in `paths`. It is listed only when the server passes the `images` port and an upload to the backend.

The input is checked first, then the gate, and only then are the files read, so a refused call opens no file. One
message is one write, however many images it has. A file that fails a check stops the whole message, and the error names
every such file as `paths[<index>]`, never by its path; its code is the first file's. Only an upload can leave part of
the images out. Images are sent as they are, metadata included and without a thumbnail.

| Code                | When                                                                      | Was it sent?               |
| ------------------- | ------------------------------------------------------------------------- | -------------------------- |
| `bad_params`        | no or too many paths, a relative path, mentions without text, a long name | no                         |
| `file_unreadable`   | the file is missing, is not a file, or may not be read                    | no                         |
| `unsupported_image` | its bytes are not PNG, JPEG, GIF or WebP                                  | no                         |
| `image_too_large`   | it is over the chat's image limit (20 MB)                                 | no                         |
| `duplicate_image`   | the same file is given twice                                              | no                         |
| `upload_failed`     | no image could be stored                                                  | no; it can be retried      |
| `send_unknown`      | the send was started and failed                                           | maybe; read the room first |

`messages_read` does not show attachments, so an image message without text reads as empty content.

## `events_list` and `events_wait`

Both return `{ events, cursor, lost?, status? }`; `status` is the source's current state, whatever the cursor. An event is a message, `{ seq, kind, message, own?, cloudId? }` with `kind`
one of `mention`, `dm`, `thread_reply`, `room`, a status change (below), or a coverage gap, `{ seq, kind: 'gap', gap: { channelId, from, to, reason, cloudId? } }`: the
message numbers `from` to `to` of that room were not delivered, because more than 50 arrived at once (`capped`) or
because reading them stopped or failed (`unread`).

`message.parentId` is the number of the thread root for a reply and `null` for a message that is not one. With
`includeOwn: true` the page also lists the reader's own messages, each marked `own: true` and with the kinds it would
have from someone else (a message that mentions its author is a `mention`); without it they are left out, and they
never raise a Claude channel notification. Own messages count toward the 500 the log keeps, so a busy sender shortens
how far back other people's events stay; `lost` counts an own message only for a reader that asked for them.

A status change is `{ seq, kind: 'status', status: { state, scope: { cloudId, userId }, reason?, channelId? } }`:

| `state`        | Meaning                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| `catching-up`  | the source started for this scope or its connection came back; rooms not listed since, or a read in flight |
| `ready`        | the rooms were listed since then and no read is in flight                                                  |
| `disconnected` | the active cloud's chat connection is not connected and verified                                           |
| `invalidated`  | the scope ended: `reason` is `cloud-changed`, `signed-out` or `account-changed`                            |

An `invalidated` with `reason: 'room-left'` and a `channelId` ends that room only and leaves the state as it was.
It is reported only after two room syncs in a row lack the room (about a minute), never for the last room, and a
room that comes back is not announced: its messages
arrive again. After an `invalidated` scope, drop what you hold for it: the log stops listing that scope's messages
and gaps, without counting the ones dropped then as `lost`, and nothing of it is recorded afterwards. Messages of the next scope
follow its own `catching-up`. A message that arrives while `ready` does not change the state. A break, a sign-out or
a switch is reported within a second when no message arrives; one shorter than that can go unreported. Only changes are listed as events; the page's `status` is the current state, absent while an engine that started
signed out has none. Status changes are listed for every
reader (a `room-left` only where the room may be read), wake `events_wait`, and never raise a Claude channel
notification.

To read a gap, call `messages_read` with `before: to + 1` and lower `before` by `limit` (default 20, at most 100) each
call until it reaches `from`. Of each page keep the numbers from `before - limit` to `before - 1` that lie inside the
gap: every message with such a number is in the page. The page can also hold older messages, where numbers were
deleted or below `from`, so do not continue from the lowest message returned and do not act on a number outside that
range.

`lost` is `{ from, to }` in `seq`: events of readable rooms that the log no longer keeps (it holds the last 500) and
the cursor had not passed. The page then starts at the oldest kept event, and `events_wait` returns such a page at
once. `lost` never covers an earlier run of the engine: `seq` starts again at 1 on a restart. A cursor above the
newest `seq` is taken for one from before a restart and the read starts again from 0; an old cursor at or below the
newest `seq` cannot be told from a current one, and the events up to it are skipped.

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
