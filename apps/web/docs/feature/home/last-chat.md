# last-chat — the message preview under every channel row

The home channel list prints the last message of each room under its name, and orders the list by
the time that message was sent. Both come from **one list-level observation of the chat cache**, so
the text a row shows and the position it holds can never tell two different stories.

This document owns where that value comes from. What the row looks like is in
[README](./README.md); the caches themselves belong to [`@chatic/data-*`](../../../../../libs/core/data/README.md).

## The server's `lastChat$` is not the source

`ChannelView` carries a `lastChat$` summary and the client deliberately drops it.
`toDomainChannel` in `libs/core/data/model/src/mappers.ts` maps a channel without ever reading that
field, so `DomainChannel` has no server-side notion of a last message. Folding one in would give a
single channel two disagreeing answers to "when did this last move" — the summary's, and the chat
cache's.

The rule lives in the mapper, so it holds for every consumer of a channel, not just home:

```bash
grep -rn "lastChat\$" --include='*.ts' libs/core/data
```

## The read — `useLastChats`

`apps/web/src/app/hooks/useLastChats.ts` takes the rendered channels and returns a
`Map<channelId, DomainChat>`. A room has two last messages and the file exports one hook for each:
`useLastChats` is the last message the room itself shows, and `useLastActivities` is the newest
message anywhere in the room, a thread reply included. The home row reads `useLastActivities` alone
for its line, its time and its order (ADR-0379); place channel management prints `useLastChats`.
Both read the same `observeLastList` key, so they share one observation; `DomainLastChat.chat` and `.activity` carry the two.

1. It builds a **sorted, comma-joined key** of the channel ids. Re-ordering the list (a pin, a sort
   change) produces the same key, so the subscription is not torn down when only the order moved.
2. It subscribes once with `chat.observeLastList(channelIds, …)`. That is one repository call for
   the whole list, not one per row.
3. It filters each row against my join window (`isInJoinWindow` against `join.joinedNo`). Leaving a
   channel does not clear its chat cache, so a channel I re-joined would otherwise preview a
   message from before I left — one the server no longer serves.

The filter is applied in a `useMemo` **outside** the subscription effect. `joinByChannel` is a fresh
Map on most renders, and depending on it inside the effect would re-open the whole list's
subscription every time a read cursor moved.

`useLastChats` is a pure cache read. It issues no request; a channel whose cache is empty simply has
no preview.

## The write — `useChatSyncRegistration`

Because the list only reads, something else has to put newer messages into the cache, or the
previews sit still until the room is opened. `apps/web/src/app/hooks/useChatSyncRegistration.ts`
is that writer. It is not mounted by home but once for the app, by `runtime/ChatSyncRunner`, for the
rooms home lists: the session place's slice (`useHomeChannels`) plus the cloud's notes-to-self room
(`useCloudSelfChannels`), which belongs to the account and sits in the place slice only in the place
it was tagged with. It used to be home's own, and home unmounts when the reader navigates away, so a
message in another room that arrived while a room or another tab was open was dropped until home came
back. App-wide, the cache holds the place's rooms whatever screen is open, which other readers of
that cache — the notification inbox among them — rely on. Somebody else's notes-to-self room is
left out of that list: a row like that is only ever left over from the previous account (a
guest→social promotion or an account switch swaps the uid while the cached rows still hold the old
account's room), and the server refuses its feed to anyone but the owner, so a catch-up on it could
only fail. The home row skips its `channel.get` for the same reason. It has two mechanisms, because
`ChatSyncPlan.run` is a no-op and registering alone loads nothing:

- **Target registration** — `runtime.sync.registerSyncTarget({ type: 'chat', id: channelId }, { cid })` per channel, under the
  cloud whose rows the list shows, so a `chat.sync` frame
  arriving for any of the site's channels is appended live. Registration is ref-counted by key, so
  an open room's own registration for the same channel dedups into this one.
- **Head-triggered catch-up** — a channel whose polled head (`channel.chatNo`) has run ahead of
  what the chat cache holds gets its newest page of `CATCH_UP_LIMIT` (30) pulled. This is the
  convergence guarantee: it does not care whether a push was delivered, missed or scoped away, and it
  fires only for channels that actually moved. It does not go through `runtime.sync.fetchRoomFeed`,
  the call the room's own entry shares, although that would save an open room a second request: the
  room feed asks for the server's default of 20, and a room opened on fewer than two screens of rows
  asks for an older page straight away. The 30 rows home's catch-up caches are what let a room open
  on its newest messages without one (`apps/web-e2e` `chat-paging.spec.ts` holds this).
- **Older pages until the gap closes** (`hooks/chatCatchUp.ts`) — when the newest page does not reach
  the newest row the cache held, older pages of up to 52 numbers follow until they do, so a room that gained more
  than 30 messages while the reader was away keeps no hole between its old rows and its new ones. The
  server counts each page down from the cursor and returns the lowest number it counted; the walk
  stops once that number is at or below the cached row plus one, at the start of history (0), 250
  numbers below the newest page (past that the hole shows as a gap in the room, unless 10 numbers or
  fewer are left, which it closes too), or as soon as the selected cloud or account is no longer the one it started under.
  Every page is written through that cloud's own repositories; the older ones are marked `cursorIsRow` (the cursor
  is a number the previous page counted, so the coverage record runs right up to it), and go through
  one gate that lets two run at a time across every room, so a long absence in a big place does not
  put them all on the socket together. A room the cache holds nothing of gets the newest page only:
  it has no hole, only history, and walking every such room would pull the bound for each one on a
  fresh install.

The catch-up lives in the registration hook and not in the list component on purpose — rendering a
row must never be the thing that makes a network call.

**When the cache is read.** The comparison point — the newest cached number per room — comes from
`observeLastList`, but the hook does not hold that observation open: it takes the first answer and
closes it (`readLastNos`). It reads every room once when it starts, then a room again only when that
room's head moves. Held open, the observation wakes on every chat write anywhere (its key is a set
of channels, so it listens on the scope-wide `chats-last|` prefix) and re-reads every room's tail.
Home could afford that while it alone ran this; app-wide, a busy open room would pay it for each
message. Home's own `useLastChats` still observes, while home is mounted.

**What it does not close.** A hole whose newest rows reached the cache before the head moved — a
reconnect's own catch-up wrote them — leaves the head no longer ahead, so nothing walks it. A walk cut
short by a cloud switch or a failed page is not retried: its head is spent. Both are left to the room.
What a stopped walk left shows there as a gap however small; so does any hole of more than 10 numbers. A
smaller one is closed by the room's own fetch of its newest page when that fetch is what wrote the newest rows
([runtime data docs](../../../../../libs/runtime/core/docs/data/README.md#a-newest-page-that-stops-above-the-cache)).

The targets are the selected cloud's, registered with `{ cid }` and gated on that cloud's own slot.
The plan baseline (`runtime.sync.updateSyncSnapshot`) is sent from the same reading, and only while
the selection is still the cloud, and the account, the reading was taken in: a switch landing between the read and its
answer would otherwise hand one cloud's `lastNo` to the next cloud's plan. Such a reading is dropped
and the rooms are read again under the next cloud.

The baseline is the plan's whole snapshot, `{ id, lastNo, minNo: 0, messages: [] }`, not only the cursor.
With `messages` missing the plan throws on the room's next message, on an edit or delete below the cursor and
on a short gap, and nothing reports it. The change then arrives only with the read that follows the room's head
moving: later, at the cost of extra `channel.get` and `chat.feed` calls, and not at all when an edit or delete
comes from a server that writes no revision notice. `updateSyncSnapshot` takes nothing less for a chat target:
a baseline that misses a field does not compile.

The baseline is sent a second time when the room's catch-up is done, under the same cloud and account the walk
started with. `lastNo` is then the head the walk was started for, or the newest message its first page held when
that is higher. This covers the rooms the cache held nothing of, which get no baseline from the reading. Without
it the plan still stands where the cache stood before the walk: the room's next push looks like a gap and costs a
`channel.get` and at least one `chat.feed`, and an edit more than 50 numbers below the head is dropped. A walk
that fails, or that outlives its cloud or account, sends nothing. A push the plan took during the walk is safe:
the plan never moves its cursor back
([the baseline rules](../../../../../libs/core/sync/README.md#updatelocalsnapshot-is-the-bridge-and-it-is-domain-agnostic)).

## Ordering — the same time the row prints

`apps/web/src/app/utils/sortChannels.ts` takes the `useLastActivities` map as `lastChatByChannel` and
orders by each chat's `createdAtMs ?? createdAt`, descending. That is the time printed beside the
line, so the order and the clock never disagree. An optimistic row carries `createdAt = now`, so
sending a message floats its channel before the server answers. The `unread` sort method and the
pinned set are applied as stable passes on top of that order, so a pin always wins. Two rules follow
from the activity time itself:

- **A channel with no cached message falls back to `channel.updatedAt`.** It has no activity time of
  its own, and that includes a channel just re-joined whose old rows the join-window filter removed.
- **My `join.updatedAt` is never used for ordering.** It also moves when I merely _read_ a room, so
  it is not "when the room last moved". `joinByChannel` stays for the nickname and mute readouts.

## What the row prints

`ChannelList` turns the last chat into one line with `lastChatPreview`
(`features/channels/utils/lastChatPreview.ts`), the same line a search result's room row and the
place's channel-management row print. In this order: a deleted message prints
`chat.room.deletedMessage`; a message with text prints the text (its markup flattened: code, marks
and quote markers dropped), whatever it
has attached; and a message with attachments and no text prints what it carries.

### A thread reply on the row, and who wrote the message

The line is the room's latest activity (`isActivityChat` in `libs/core/data`: every message but reaction
events, system rows and failed sends), so a reply in a thread on an older message prints on the row,
behind the `chat.preview.thread` mark of `lastChatPreview` (`[스레드] 답글`). The line, the time, the
order and the unread badge therefore move together.

Tapping a row always opens the room at its latest messages, even when the line is a thread reply; the
reply is reached from its root's thread footer in the room. Only an explicit thread link — a
notification tap, a mention, a saved item — opens a thread directly. (ADR-0379 decision 2 first opened
the thread from a reply row; it was withdrawn because entering a channel landed in a thread.) Under ADR-0285 the row
printed the last top-level message instead; ADR-0379 says why that changed.

A group room's line names its writer, `chat.preview.sender` — `보낸 사람 : 내용`. A 1:1 and a self chat print the message alone. The name comes
from `useLastChatSenders`, one list-level `useChannelProfiles` subscription for every group row's
writer (the shape of `useDmPeers`), and follows the room's order for a message's author without the
room-only member cache: this place's profile nick, then the name the chat row carries. A writer with
neither prints no name rather than a label. My own messages carry my name, like anyone's. The search
and channel-management rows print no writer.

On the native app the last-chat fast path picks both rows in SQL, which mirrors these rules: the
activity row first, and the preview row from a second pair of probes only when the activity row is a
reply. An app that predates the activity row answers without it, and an app whose mirror still admits
replies answers with a reply as the preview; the web falls back to the windowed query for either
channel until the app is updated.

### Attachments

That last case reads `chatAttachmentSummary` from `libs/core/data` — the kind and number of the chat's
attachments, taken from each slot of `upload$$` (or from `uploadIds` on a row that has no `upload$$`):

| Kind                              | One                                   | Several                                        |
| --------------------------------- | ------------------------------------- | ---------------------------------------------- |
| `image`                           | `chat.attach.preview` — `사진`        | `chat.attach.previewCount` — `사진 3장`        |
| `video`                           | `chat.attach.previewVideo` — `동영상` | `chat.attach.previewVideoCount` — `동영상 2개` |
| `file`                            | `chat.attach.previewFile` — `파일`    | `chat.attach.previewFileCount` — `파일 3개`    |
| `mixed` (several kinds, or audio) | —                                     | `chat.attach.previewMixedCount` — `첨부 3개`   |

- **A sent upload says its kind in `stereo`; a slot still being sent, by the content type it kept**
  (`uploadSlotKind` in `libs/core/data`). A slot with no type, an upload with no `stereo`, and a row with bare
  `uploadIds` count as images — every attachment was one until the server took videos and documents.
  Reading them any other way would flash "1 attachment" under a photo that is on its way.
- **Audio has no noun of its own**, so even a single audio file prints the `mixed` count form.
- **The nouns are the push's nouns.** The mobile push for the same message says
  `사진 3장을 보냈습니다` / `Sent 3 photos` (`apps/mobile/docs/push/README.md`, "Chat message body"),
  and the server picks that push's key by the same kind rule, so the row and the push name the same thing.
  Changing a noun or counter here means changing the push copy with it.
- `apps/desktop-web` previews its rows with the same `chatAttachmentSummary`, so the two lists agree.

### A mention of me

An unread last message that calls me leads its line with a semibold "@me" (`channelList.mentionedMe`),
in the brand navy — lime in dark mode. Whether it calls me is the row's `mention$`
(`isMentioningViewer`, from `@chatic/data-*`), the record the push and the room's highlight read too,
never the text. The ids are my join row's `userId` — my member id in that room's cloud, what the record
holds — and the account uid. My own message never calls me, and once the room is read the mark goes:
it points at something waiting. The mark stays readable under the preview blur, like the draft's pencil,
and a draft's line carries none.

### A room's draft

A room whose composer holds a draft (ADR-0183,
[chat-room.md](../channels/chat-room.md#the-composers-draft)) prints the draft instead of the last
chat, behind a pencil glyph (`IconEdit`, named `channelList.draft` for screen readers) through the kit's
`ListRow.subtitleIcon`. No colour of its own: the row keeps red for the unread badge. The typed text prints on one line, markup flattened as above; with no
text but a waiting file, the file's name, or `chat.attach.previewFileCount` for several. A blank draft
prints nothing of its own. Only the room's own draft counts — a thread's stays with the thread. The
time and the unread badge still come from the last chat, and so does the order. The row subscribes to
`useComposerDraftStore`, so it changes as the draft does. `blurLastMessage` blurs the draft's text and
leaves the pencil readable.

## Unread is a separate calculation

Changing the preview source changed nothing about unread. `useChannelUnreads` works from the
channel's own `channel.chatNo` and the embedded `$join` cursor, and depends on neither the chat
registration nor this observation. See [unread-dot](./unread-dot.md).

## Where it is consumed

Home's `ChannelList` prints the activity and takes its time and order from it; place channel
management reads the same two maps at page level, printing the last top-level message; and search deliberately reads it without registering a row-level sync —
`useSearchContext` says why.

## Notes for implementers and tests

- Do not reintroduce a per-row hook. A row-level `useLastChat` costs one subscription per visible
  channel and reopens them all on any re-order. `apps/desktop-web` still has one; it is a separate
  app with a separate list and is not a precedent for this one.
- A preview that will not update is almost always a missing write, not a missing read — check that
  `ChatSyncRunner` is mounted and the room is in the session's place, not that the observation fired.
- An empty preview on a re-joined channel is correct behaviour, not a bug.

## Further reading

- [README](./README.md) — the home screen the list belongs to
- [unread-dot](./unread-dot.md) — the unread formula and its surfaces
- [`libs/core/data`](../../../../../libs/core/data/README.md) — the chat cache, `observeLastList` and the
  channel mapper
- [`libs/core/sync`](../../../../../libs/core/sync/README.md) — `SyncManager`, chat target registration
  and `ChatSyncPlan`
