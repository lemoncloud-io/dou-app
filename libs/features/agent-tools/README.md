# @chatic/agent-tools

**The MCP tool list and its permission gate, in TypeScript.** Sixteen tools let an AI agent read and write chat
through the headless runtime, and see what happens on its chat socket. The package is transport-free: it exports a registry of `{ name, description,
inputSchema, handler }` that an MCP server (`apps/cli`) mounts, and it holds the gate every tool passes.

Tags: `layer:feature` · `platform:any` · `formfactor:any`. No React, no files, no sockets, no MCP SDK. Node-only work
(settings file, `mcp.sock`) belongs to `apps/cli`.

```ts
import { createAgentTools, parseSettings, runtimeBackend } from '@chatic/agent-tools';
import { runtime } from '@chatic/runtime';

const { tools, dispose } = createAgentTools({
    backend: runtimeBackend(runtime),
    getSettings: () => parseSettings(readSettingsJson()),
});
```

- `runtimeBackend(runtime)` is the only place that touches `@chatic/runtime`: rooms through the channel repository,
  messages and reactions through the chat repository, sends through `runtime.data.sendChatInCloud`. Tools never
  call HTTP. A compile-time check in `runtimeBackend.test.ts` keeps the adapter assignable from the real runtime facade.
- Images go through `runtimeBackend(runtime, { put })`: the pending row, the uploads and the send are the app's own
  `sendImageMessage`, held on the cloud that was active at the start. `put` uploads the bytes and comes from the host.
  The files come from the `images` port of `createAgentTools`, because this package reads no files. Without either,
  `image_send` is not listed. A failed send removes its pending row: this engine has no screen to retry it from.
  `messages` and `search` leave out rows without a message number, so a send in flight, or one an engine stop left
  behind, does not read as a sent message.
- `getSettings` is injected and read on every call, so a changed `settings.json` takes effect without a restart.
- Tests use `@chatic/agent-tools/testing` (`fakeBackend`), not the network.

## Limits

- Search is local only: the runtime does not expose relay search, so `messages_search` scans the cached messages of the
  room and reports that in `relayError`.
- The event buffer is in memory; a restart loses the cursor.
- `room_members` gives each member `role` `owner` or `member`, by the phone web's rule: the member's join names the
  role when the server sent one, else the room's creator is the owner, and a 1:1 or my own room has none. No member is
  reported as left. Names and joins come from one page of the room roster, so in a large room a member outside that
  page who is not cached has an empty name, and an owner there who did not create the room reads as `member`.
- A 1:1 and my own room carry no name of their own, so `rooms()` titles them the way the phone web does
  (`src/roomTitles.ts`): the other person's nick in the room's place, then, in a cloud, their name in that cloud; on the
  relay the name I gave the room comes first and the account name is never used. A user id, a UUID and a name the
  server generated do not count as names; the phone shows a generated nick of the place, this goes on to the next name. When none is found the title is the room's own name, or empty.
- Those names are read from the cache first. A name that is missing is asked for before the list is answered, four
  rooms at a time and for at most 3 seconds; one that comes later is in the next list, so a screen that
  reads the rooms once shows the id until it is opened again. Lists asked for meanwhile share that answer and the
  rest of its 3 seconds. A name is asked for again after
  10 minutes, without holding the answer, and a missing one after 1 minute. Only `rooms()` asks: following the rooms
  for events and listing members do not. `rooms_list` gives every room, so it names the people of 1:1 rooms that
  `allowRooms` does not open, as it already gave their user ids and the names of groups.
- Search results carry `localOnly: true` instead of a relay error.
- Events of every kind are shown only for rooms on `allowRooms` (`*` is every room), and the gate is checked again after `events_wait` returns.
- `socket_events` reads a `SocketEventLog` the server passes in (`createAgentTools({ socketEvents })`): connection
  changes and frame types, rooms, error codes and reply times, never bodies. Room entries follow `allowRooms` like
  events, checked again after the wait ([Tools](./docs/tools/README.md#socket_events)).
- `AgentTools.onEvent` hands each new event in a readable room to a listener as it arrives; `apps/cli` turns mentions, DMs and thread replies, and plain messages of `pushRooms`, into Claude channel notifications with `channelNotice`, and feeds every event to its local event subscriptions.
- `SocketEventLog.listen` hands each socket record to a listener as it is recorded; a listener that throws is dropped.
- A reply counts as a reply to me when its parent is in the local cache and I wrote it. A reply names its parent by
  message number, so the parent is read as `<channelId>:<number>`. "I" is the session's user id or the id this account joined that room with
  (`$join.userId`), and the author is `owner$.id`, then `ownerId`.
- The source says its scope and state. The scope is `{ cloudId, userId }`, the active cloud and the person's id in
  that cloud (`session.getUidInCloud`; every cloud gives an account its own id); a message and a gap name their
  `cloudId`. `subscribe(listener, { onStatus })` reports `catching-up` (started for the scope or reconnected, rooms
  not listed since or a read in flight; said before the rooms are asked for), `ready`, `disconnected` and
  `invalidated` with a `reason` (`signed-out` when nobody is signed in and the cloud is the same or fell back to the
  relay; else `cloud-changed` when the cloud differs; else `account-changed`), and
  the event log gives each its own `seq`, so a reader orders a break against its messages. Only a start, a
  reconnect, a disconnect and an end of scope change the state; a message that arrives while `ready` does not.
- When the scope changes, the per-room numbers are dropped and a read or delivery in flight is thrown away: every
  result is checked against the current scope before it is handed on. The event log drops the ended scope's
  messages and gaps and keeps its status events. The scope and the connection (the runtime's state of the active
  socket, connected and verified) are checked on every arrival and every second, so a break shorter than that can
  go unreported. After a reconnect the source lists the rooms again before it says `ready`; the engine's own
  catch-up of a room can still land after that.
- A room that left the list is an `invalidated` with `reason: 'room-left'` and its `channelId`; the state stays, and
  the room's number is kept so that a room that comes back is followed from where it was. It is reported only when
  two listings in a row from the room sync lack it: the `channel.mine` fallback can miss rooms, and one synced
  listing can come from a cache that was just cleared, so neither reports a room as left nor stops the watch on
  one. An empty listing is answered by the fallback, so leaving the last room is not reported, and a room still
  being created (`optimistic-…`) is not listed. A return is not announced.
- Only changes of state are reported as events. The current one is `AgentTools.status()`, on every `events_list` and
  `events_wait` page as `status`, and in the answer to `dou/events/subscribe`; an engine that starts signed out has
  none until someone signs in.
- A reader can continue a room from a message number. The subscription `backend.subscribe` returns has
  `replay(channelId, after)`: it takes the room's head, the number live delivery continues from, and returns the
  messages above `after` up to it under the gap rule (the newest 50, the rest as gaps). It waits up to 10 seconds
  for the rooms of the current scope to be listed and the room's head to be known. `head: null` comes with a
  `reason`: `not-ready` (not listed in time, or the scope changed while it read) or `not-watched`.
  `AgentTools.replay` adds the read permission (`not-readable` when the settings do not allow the room or the tier
  is `off`) and the event kinds, and puts nothing in the log: a replay is for the one reader that asked. The
  engine keeps no reader position.
- Whose message it is follows the scope: the event log asks who is signed in when a message arrives, the room-join
  ids are kept per scope, and the room sync's cursor is kept per cloud and person.
- Own messages are recorded and hidden. `subscribe(listener, { includeOwn: true })` delivers them with `isOwn`, the
  event log marks them `own`, and each way out asks for them on its own: `includeOwn` on `events_list` and
  `events_wait`, `own` on `dou/events/subscribe`. Without it they are left out, and a Claude channel notification
  never carries one, so a program that answers mentions does not answer itself. It is a choice of the reader, not a
  setting, because a setting would change what every reader of the same engine gets.
- A message's `parentId` is the number of its thread root, as the server gives it for every reply, and `null` for a
  message that is not a reply. A full server row with no parent has none. No write into the chat
  cache was found that makes a message row without its parent and mentions: a row sent from this device has both
  from the start, a room list's last message makes no row, and every write merges into the row there is. That the
  server's push carries the whole row is taken from the sync module's contract, not checked against the server.
- A message is delivered once, as it was when its number arrived. A later edit changes the cached row and raises
  no event, so a mention added by an edit is not delivered; a reader that needs it reads the message again.
- Incoming events come from `chat.observeLastList`, which reports the newest message number of a room and its newest
  feed message. A thread reply moves the number but is not a feed message, so when the number moves the backend reads
  every message after the last seen number from the cache (asking the server once when the cache lacks some) and
  delivers them in order, up to 50 per jump. Reactions, edits and system messages raise no event. A room starts from the
  number in the room list, so the history that fills an empty cache after a start is not reported.
  The backend registers a `chat` sync target per room (`runtime.sync.registerSyncTarget`, as the app does per room) so
  new messages reach the local cache without a read, and re-reads the room list every minute to watch rooms joined later.
- What a jump does not deliver it reports. `subscribe(listener, { onGap })` gets `{ channelId, from, to, reason }` in
  message numbers: `capped` for the numbers below the newest 50, `unread` for the numbers a read did not reach. When a
  read stops or fails, the backend delivers the unbroken run of messages it holds down from the newest number and
  reports everything below that run. A number is delivered or inside a gap, never both; a gap comes before the
  messages above it. The event log gives a gap its own `seq` (`{ seq, kind: 'gap', gap }`), so `events_list`,
  `events_wait` and the `rooms` stream show it in order with the messages, for readable rooms only.
- A reader fills a gap with `messages_read`: `before: to + 1`, then `before` lowered by `limit` each call until it
  reaches `from`. Of each page it keeps the numbers from `before - limit` to `before - 1` that lie inside the gap;
  every message with such a number is in the page. Where numbers were deleted, a page is topped up with older cached
  messages, so the lowest message returned is not the next `before`. A gap can also span numbers that hold no message
  for the reader (deleted messages, reactions, edits and, unless it asked for them, its own messages).
- `rooms()` lists rooms from `channel.sync` into the local cache, as the app does, continuing from the last sync of
  each cloud. `channel.mine` answers from a per-device index that can miss rooms, so it is only the fallback: every page
  of it (100 per page) when the sync is unavailable or empty.

## Docs

- [Tools](./docs/tools/README.md) — names, inputs, outputs and the untrusted-content envelope.
- [Permissions](./docs/permissions/README.md) — tiers, allowed rooms, rate limits and how write tools send text.
