# data layer — the hooks a channel screen reads and writes through

Every channel screen gets its data from `features/channels/hooks`. No page calls a repository
directly: the hooks own the subscription, the sync registration and the mapping into the view
models in [`types/index.ts`](../../../src/app/features/channels/types/index.ts)
(`ClientChannelView`, `ClientChatView`, `ChannelMember`).

The caches, the cursors and the re-emit rules underneath belong to `@chatic/data-*` and are
documented there — [`libs/core/data/README.md`](../../../../../libs/core/data/README.md) and
[`docs/repositories/`](../../../../../libs/core/data/docs/repositories/README.md). This document says
what the app layer does with them.

## Layout

One hook per file under `features/channels/hooks/`, exported from one barrel. Twenty-five stay out of it
and are imported by path from the components that use them: `useSendImages` (see [Writes](#writes)); the
composer's two, `useComposerDraft`, its unsent text, and `useMentionComposer`, its `@` lookup (both
in [chat-room.md § The composer](./chat-room.md#the-composer)); `useStackIn`, the entrance a row I just
sent plays (`StackInRow`); the
photo grid's three, `usePhotoPicker` and the two choices it remembers, `usePhotoGridColumns` and
`usePhotoSendGrouping`; the attach panel's two, `useKeyboardMemory`, which sizes it, and
`useAttachPanelSlot`, which hands the place under the composer between it and the keyboard (all from
`ChatImageAttach`, and the room and the thread take the composer's motion classes from the last); and
the six behind a message's attachments,
`useImageAddressRefresh`, `useCachedImages`, `useVideoFrames`, `useInView`, `useFileDownloads` and
`useImageExports` ([image-send.md](./image-send.md), [image-export.md](./image-export.md)); the voice
message's two, `useVoiceMessage`, its recording sheet, and `useInlineAudio`, whose `pauseInlineAudio` pauses
the room's audio player before a recording starts (both in [image-send.md](./image-send.md)); the audio
files' seven, `useAudioWaveform`, `useChatMessage`, `useFreshAudioAddress`, `useLocalAudioDurations` and
`useRoomAudioSurface` ([audio-files.md](./audio-files.md)), `useRoomFiles` and `useRoomSenderName`
([room-files.md](./room-files.md)); and `usePeerCloudNames`, a cloud 1:1 peer's name from the user
cache ([dm-and-self-chat.md](./dm-and-self-chat.md)). They fall
into five groups: the observers (`useChannel`, `useChannelJoins`, `useChannelMembers`, `useChannelProfiles`,
`useChats` — a binder in `useRoomChats.ts` over the shared feed core `runtime.data.useChatFeed`, see
[the runtime's data docs](../../../../../libs/runtime/core/docs/data/README.md#the-room-feed--usechatfeed)), the sync registrars and refreshers (`useJoinPositions`, `useForegroundChatRefresh`,
`useChannelHeadRefresh`), the screen
mechanics (`useChatScroll`, `useReadMarker`, `useMessageJump`, `useUrlMetadata`), the four
`use*Mutations` write hooks, and `useSendImages`.

57 hooks, 49 of them with a co-located `*.test.ts` or `*.test.tsx`. The command that says which eight have none:

```bash
cd apps/web/src/app/features/channels/hooks && \
  for f in $(ls *.ts *.tsx | grep -v '\.test\.' | grep -v index.ts); do b="${f%.*}"; \
    [ -f "$b.test.ts" ] || [ -f "$b.test.tsx" ] || echo "$f"; done
```

## Responsibilities

This layer decides **what a screen observes, when a fetch is allowed to run, and what shape the
row arrives in.** It refuses to decide presentation: no hook here returns a label, a colour or an
i18n key. `useChannelTitle` is the one that looks like an exception and is not — it resolves the
title through [`lib/resolveChannelTitle.ts`](../../../src/app/features/channels/lib/resolveChannelTitle.ts)
so that the room, settings, the home list and place channel management cannot disagree.

## The shared contract

### Observe from the cache, register sync separately

The read path is always `repository.observe*` — a subscription to the local cache, never a fetch.
The one exception is a refusal: when the server refuses a room `useChannel` holds, it calls
`channel.refreshOne` once, and the answer still reaches the screen through the cache.
Keeping the cache fresh is a second, separate act:

| Hook                 | Observes                                             | Registers                                                                          |
| -------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `useChannel`         | `channel.observeItem(channelId)`                     | `runtime.sync.useChannelSync(channelId)`                                           |
| `useChats`           | `chat.observeList({ channelId, limit })`             | `runtime.sync.useChatSync(channelId)`                                              |
| `useChannelJoins`    | `join.observeList({ channelId, activeOnly: false })` | nothing — the screen registers (below)                                             |
| `useJoinPositions`   | nothing                                              | a `join` sync target on `<channelId>@<userId>`, per member                         |
| `useChannelProfiles` | `profile.observeList({ sid })`                       | a `profile` sync target on `<sid>@<userId>`, per active member with a profile here |
| `useChannelMembers`  | `user.observeList({ channelId, detail })`            | nothing — it calls `syncChannelUsers` itself                                       |

Both registrars register with an explicit `{ cid }`: `useJoinPositions` takes the room's cloud from
its caller (the channel row's `cid`), `useChannelProfiles` uses the selected cloud — the one its
observation reads. A target registered without a cloud lands on whichever cloud is selected when the
effect runs, and during a switch that is not necessarily the cloud the screen is showing.

Both kinds of target (`runtime.sync.registerSyncTarget`) are refcounted by key, so the room
re-registering my own join dedups with whatever the home surface already holds.

### An open room follows the channel record, not only its push

A room's chat target receives new messages only as `chat.sync` pushes (and the catch-up after a
reconnect): the chat plan does not poll,
and the room re-reads its newest page only on entry and on foreground return
(`useForegroundChatRefresh`). That leaves a room open on screen with no way to learn of a message
whose push it did not get. One case is reliable: as the server behaves today, the push for a new
message leaves out the author's own devices, so a message the same account sends from another device
(the desktop app, a second phone) never reached a room left open here.

The channel record does reach it. The channel target polls `channel.get`, and the server's
`channel.sync` (which, as observed, does not leave the author out) moves it sooner, so `useChannel`'s
`channel.chatNo` moves whenever the room gains a row.
`useChats` takes that number (`channelChatNo`, passed by the room and the thread pages) and
`useChannelHeadRefresh` compares it with the newest number its cache window holds, counted before the
join window filters it. When the record is ahead, it fetches the newest page through `fetchRoomFeed`.

- **Once per number, never on a timer.** It adds no polling of its own — it reads a number that is
  already arriving — and asks once per number per cloud and channel. A number the newest page never
  carries (a deleted message) is not asked for again on every render. A fetch that fails gives its
  number back for the next change to either side.
- **Entry costs one newest page, two at most.** Older requests follow only when that page stops short of the cache
  ([runtime data docs](../../../../../libs/runtime/core/docs/data/README.md#a-newest-page-that-stops-above-the-cache)). It waits for the window's first read — of this room, not
  the one a switch without a remount just left — and for the socket to verify, leaves a cold room to
  the prime, and joins the fetch already in flight, so on entry it shares the entry refresh's request
  instead of adding one. The number it asked for is remembered per mount, so a number the newest page
  never carries costs the fresh request below once more on each entry.
- **A joined page can be stale.** `fetchRoomFeed` hands back a page that finished up to two seconds
  ago. When that page stops short of the number and the cache has not caught up by a push in the
  meantime, one fresh request follows — unless the room has been left or the cloud switched by then.

`channel.chatNo` counts every row — reactions, revision notices and thread replies take a number too —
so each of those costs one page read as well. The desktop app's `useChats` runs the same check.

### A cold room is not an empty room

The cache reads empty before a room's first page lands, so an empty window says nothing on its own.
`useChats` reads the room's prime from `runtime.sync.useChatSync` (`pending`, `ready`, `failed`) and
decides from it, the same rule the desktop app's feed follows:

- **Cached rows show at once**, whatever the prime says: offline first, the cache is the answer.
- **An empty window stays loading** while the prime is out. Once the prime is `ready`, the empty room is
  trusted after `EMPTY_SETTLE_MS` (600 ms), the time the list takes to read back a page the prime just
  wrote; only then is `isEmpty` true and the room intro drawn.
- **A prime that failed** — or a socket that never verifies within `UNVERIFIED_CEILING_MS` (4 s) — turns
  the room to `loadFailed`: neither loading nor empty. The room page draws `FeedLoadFailed`, a tap on it
  calls `retryLoad`, which asks the prime again, instead of a skeleton that never ends or an intro that
  says the room has no messages.
- The settled answer belongs to its cloud, account and channel, so it never carries over to the next room
  a switch without a remount opens.
- `isCacheLoading` keeps the old meaning — the window's first read of this room — for what measures or
  sequences the cache itself: the room-open trace marks `cache_emit` and hit or miss from it, and the
  thread page starts its root fetch on it, alongside the prime rather than after it.

### The user cache has no sync plan

`channel`, `chat`, `join` and `profile` each have a runtime sync plan. **`user` does not.**
`useChannelMembers` calling `syncChannelUsers` is the only thing that ever fills it, which is why
membership is built from the roster (`channel.memberIds`) and the join rows — both of which _are_
synced — and the user cache only decorates a row it happens to hold. Building the list the other
way round (`users.map(...)`) hid every member whose user row had not arrived; in a self-chat that
is the only member there is, so the section rendered empty forever. `ChannelMember` is
`Partial<DomainUser> & { id }` for exactly this reason.

The same call takes people out: it settles a group's cached members and joins by the full id list the
server answers with, so somebody removed on another device leaves the settings list. It is asked again
when the roster changes while the room is open. A 1:1 keeps its departed peer.

Somebody who left still has messages in the room, so an author the room's list no longer holds is named
by their own record (`useUserRecords`), in the feed, threads, file list and audio detail.

### A network read waits for its socket to verify

Anything that talks to the server is gated on verification and takes it as an effect dependency,
so it retries itself on the `false → true` edge after a reconnect or a site switch. State writes (the
read mark, a notification setting, a room name) are the exception: the repository queues them in the
outbox, which does its own waiting (§ Reads advance in two stages). Which socket depends on where the
call goes:

- A sync target registered for a named cloud (a `join` or `profile` target) runs on that
  cloud's own slot, so it waits for that slot — `runtime.connection.useCloudVerified(cid)`, which
  reads a missing id as the relay.
- A call through the app graph (`syncChannelUsers`, a `refreshList`) goes out on the active slot, so
  it waits for `runtime.connection.useRuntimeSocketState().isVerified`.

Cache observation is never gated: the screen renders whatever is already local.

`useJoinPositions` carries a second gate, `isMember` (from
[`isChannelMember`](../../../src/app/features/channels/utils/membership.ts)). The server refuses
another member's join row to a non-member, so a room reached by a stale push would otherwise poll a
403 per participant.

### One observer per cache per screen

`useChannelJoins` exists because four consumers wanted the same join list: the roster's read state,
the read cursors, my own row (nick / notify) and the active-member set. They shared the storage
read and not the React state, so one join write produced three callbacks and three derivations.
The screen subscribes once and passes `joins` down — `useChannelMembers` takes them as a
parameter rather than opening its own observer.

### An observer answers only for the channel it was asked about

The room screen stays mounted when it moves straight from one room to another — a push toast, a
search jump, a link inside a room. The render that carries the new `channelId` runs before the
observers' effects re-subscribe, so their state still describes the previous room — the channel row
for that one render, the join rows until the new room's observer first emits. Read under the new
id, that state paired the new room with the old room's roster and join rows: the room
registered `<new channelId>@<old member>` join targets, each of them answered 404 twice, and the
sync engine logged every one as `sync target stopped — join, local rows dropped` — typically on the
next send, whose sync nudge is what repeats the poll. The message window did the same to the read
marker: the previous room's newest `chatNo` went out as the new room's read, and the server refused
it as an overflow.

So `useChannel`, `useChannelJoins` and `useChats` keep the id their state belongs to, and a render
whose id differs answers as a fresh mount would: no channel and still loading (a matching `seed` is
still shown), no join rows, no messages and still loading. "Still loading" rather than "nothing" matters — the room reads a resolved
absence as a removal and leaves. Entering a room from the home list mounts a new screen and never
had this window.

### `myJoin`, never `channel.$join`

`channel.$join` is a projection and lags the join cache. Anything that has to reflect a write
immediately — my nick, my notification flag, my read boundary — reads `useChannelJoins().myJoin`.

### Paging widens the window; it does not append

`chat.observeList` returns the newest `limit` rows (a `chat_no`-descending cursor). To reveal older
history the _observe window_ grows so the cache re-emits with the older page included:

```text
loadMore({ immediate }):                       # only while the active socket is verified
  failed page waiting out its retry delay, and not immediate → nothing
  oldestNo = min(chatNo > 0) over the current window
  oldestNo <= joinedNo + 1            → hasMore = false   # the first row I can be shown is in the window
  oldestNo is the last page's cursor → hasMore = false   # that page added nothing older to the window
  [oldestNo − 50, oldestNo) answered this run, and a cached row there
                                      → the wider axis += 50, no request   # cache first (see Gaps below)
  refreshList({ channelId, cursorNo: oldestNo, limit: 50 }, { cursorIsRow: true })
  fetchedCount === 0 → hasMore = false
  otherwise          → the wider of pageLimit / jumpLimit += fetchedCount   # re-subscribe; the page comes back in the emit
                       once that emit lands: the cursor counts as progress, and cursorNo === 0 → hasMore = false
  failure            → the room is untouched; the prefetch may ask again after 2s, doubling up to 30s
```

What each of those lines is guarding against:

- **An unsent row is not a cursor.** It carries `chatNo` 0 until the server numbers it, and asking
  for history below 0 ended paging for good.
- **Holding the first row is proof there is nothing older** — chatNo 1, or `joinedNo + 1` for a
  re-joiner, whose history the server starts there. The room fills a thread too short to scroll by
  asking for older pages, and without this check every small room spent a request on each entry
  being told it had none.
- **A page is in flight until its rows are on screen**, not until the request returns.
  `isLoadingMore` stays true until the widened window has been read back: released earlier, the next
  check reads the same oldest row and asks for the same page again. It also turns false when the
  page comes back empty or fails, and after 5s if the window never comes back — released then
  without counting as progress, so the page may be asked for again rather than read as the end. A
  ref decides whether a page is in flight, not the state flag, because the room's prefetch and a
  jump can both ask within one frame. A message jump reads the same flag before giving up: the last
  page of its budget, or the oldest page of history, may hold the target, so its "not found" toast
  waits for `isLoadingMore` to turn false.
- **The window grows on its wider axis, by what came back.** After a jump the window is `jumpLimit`
  wide: adding to the narrower `pageLimit` did not widen it at all, and copying the jump's width
  into `pageLimit` would make `isThreadStartLoaded` read the jump's over-estimate as rows the cache
  could not fill. Adding what came back rather than 50 keeps the window honest if the server applies
  a smaller page than the one asked for. The cache-first step adds 50: no answer to count there,
  and an over-estimate only shows more cached rows.
- **`cursorNo: 0` ends paging** without the empty round trip that used to be the only way to know.
  The server documents a feed result's `cursorNo` as the next cursor, 0 meaning there is none
  (`ChatFeedResult` in `@lemoncloud/chatic-socials-api`), and the SDK's own reconnect catch-up stops
  on it too. It is applied only once the page is on screen: applied when the request returned, a jump
  to a row in that very page gave up one render before the row appeared.
- **A failed page is a paging problem, not a room problem.** It used to raise the room's error,
  which swapped the whole conversation for "unable to load" over a single dropped request — a socket
  closing mid-scroll was enough. Now the room's prefetch waits and retries: when the wait is over,
  `loadMore` gets a new identity, which re-runs the prefetch check. The callers that act for a
  person — the thread page's "load older" button and a message jump — pass `immediate`, so the wait
  never turns a press into nothing, and gate on `canLoadMore` (the socket is verified), so a press is
  never sent into a socket that cannot carry it and a jump spends no budget on calls that send
  nothing.

**Arrivals do not push the reader's rows out — while the reader is reading history.** Every row that
arrives pushes one of the oldest out of the window. Before any paging nobody is reading those. Once
the window is wider than its initial `limit` and the reader is away from the bottom, those rows are
the top of what they are reading: they vanished from the screen, and the next page asked the server
for them again. So that window grows by as many rows as arrived. The room tells `useChats` where the
reader is through `readingHistoryRef`, which `useChatScroll` keeps current; back at the bottom,
arrivals push the oldest rows out again, which keeps the window bounded however long the room stays
open. The thread page passes no ref, so a widened thread window always keeps its oldest row.

`loadUntil(targetNo)` widens the same window without any round trip — the search jump's target is
usually already cached and only the window was too narrow. The thread page calls it too, to reach
an old thread's root (see [reactions-and-threads.md](./reactions-and-threads.md)), and when two
callers widen in one commit the larger ask wins. It keeps its own `jumpLimit` axis so a jump cannot
disturb `isThreadStartLoaded`, which reads "the cache could not fill the page" as
"there is nothing older". The observe limit is `max(pageLimit, jumpLimit)`, and growth after a jump
— a page, rows arriving — goes to `jumpLimit` while it is the wider one.

### Gaps: cache first, the server only for what is missing

The cache can hold two runs of a conversation with history missing between them — the newest page
fetched today over rows scrolled past last week. `loadMore` cannot see that: it asks only below the
oldest cached row, and with row 1 cached it decides there is nothing older. So the gap is handled on
its own, and the cache keeps priority throughout — every cached row is shown at once, and the server
is asked only for numbers it does not hold (ADR-0206).

- **Finding a gap.** `gaps` lists each run of missing chat numbers between two rows in the window
  that no page has answered for this run. The hook holds the channel's answered ranges from
  `chatRepository.observeFeedCoverage` and works the rest out with `uncoveredIn` — what a page proves is
  described in
  [libs/core/data's repository doc](../../../../../libs/core/data/docs/repositories/README.md#what-a-feed-page-proves).
  A stream rather than a question asked in the same turn, so the record can sit in the phone app's
  runtime when the page mirrors it. A range answered for by any fetch — the hook's own, the room's
  entry page, live sync — reaches the hook as a change and the gaps are worked out again. The
  repository binds a subscription to the cloud and account selected when it is made, and the
  repository object is one for every cloud, so the hook keys it on the selected cloud, its uid and the
  channel; until the new key's first value arrives the hook reads nothing as answered.
  A missing number inside an answered range is a deleted message, not a gap. A run of up to 10
  unanswered numbers is not listed either: most such holes are deletions, and the re-check below
  settles them without a divider flashing in and out. A hole of any size is listed when a walk is known
  to have stopped inside it (`unfinishedFeed`): that one is history that did not arrive, not deletions.
- **Filling it.** `fillGap(gap, side)` asks for one page next to the reader, and next to what is still
  unanswered rather than next to the gap's edges: from the newer side, the 50 numbers just below the
  highest unanswered one; from the older side (after a jump into old history), the 50 from the lowest.
  A page of nothing but deleted messages moves neither edge, so asking from an edge again would fetch
  that same page for ever. Any `[X − 50, X)` is one `chat.feed` request, and more only when the server
  cuts its answer short: `walkFeed` then asks below each returned cursor until the 50 numbers are
  answered. The window grows once, by the rows that were not in it, so a page landing between two runs
  does not push the older run out of a window counted in rows. `gapStatus` holds `loading` / `failed` per
  gap (`chatGapKey`). It follows the numbers being filled, not the gap's edges, because each page that
  lands moves an edge: what is left of the gap stays `loading`, a second fill over those numbers is not
  started, and a walk that stopped partway leaves the rest `failed`. The rows that landed stay, and a
  retry starts below them.
- **Re-checking old rows.** Cached history can be stale against an older server: an edit or a delete
  made while the device was away is never replayed there. A server that records edits writes a
  revision notice the data layer acts on ([chat-room.md](./chat-room.md)), but a message whose notice
  no page has carried yet is still stale until one does. `revalidateAround(chatNo)` fetches the 50-number block holding a row the
  reader is reading, once per visit, when that row was written to the cache before this app run
  (its `__cacheMeta.lastSyncedAt`) and no page has answered for all of the block; the cached rows show
  meanwhile. A row written this run — by the entry page, the catch-up, live sync or a fill — is what
  the server said this run, so re-asking for it would be a request that changes nothing; the room's
  paging scenarios count every cursor request, and caught this. Once per visit, not "until covered": a
  block reaching past the newest message is only ever answered up to the head. A re-check that failed or
  stopped partway is not resent for 30 seconds and does not count as done; both records are per channel.
- **A number in a gap.** `fetchThrough(chatNo)` fetches the page that starts at it and runs 50 numbers
  newer. The thread page uses it for a root in a gap (and draws `gaps` between its replies, filled by
  `fillGap`), and `useMessageJump` for a jump target there (a
  push tap or a reply quote; a search hit is cached by definition): older pages cannot reach either, so
  each asks for its own page once before anything else. `isFetched(chatNo)` says whether a page has
  answered for a number.

`loadMore` keeps the same priority. When the page below the window was already answered for in this
run and the cache holds a row there, the window grows over the cached rows and nothing is sent —
re-entering a room and scrolling back through what this run already fetched costs no request. Only
with a cached row to show: a range of nothing but deleted messages would leave the window where it
was, and the no-progress check would read that as the start of history. A cache read that fails falls
back to the server.

- **Holes nobody scrolls to.** With `fillHoles`, which apps/desktop-web sets and apps/web does not, the
  hook also fetches the unanswered holes between two rows of the window by itself, newest first, one at a
  time. A desktop room can hold a row the sidebar pulled and the newest page with everything between
  them missing, and the desktop has no divider to press. It stops once the rows below the hole would
  fall outside the window, asks for each hole once per visit (again only if the window has grown past where
  it stopped), sends at most 50 requests per visit, and tries a failed hole again after 30 seconds. A visit
  belongs to the room: the room and its open thread share one, and it ends, stopping the walk, when the last
  of them leaves. apps/web instead closes the run between its cache and the
  head in the catch-up ([active-cloud-data.md](../../state/active-cloud-data.md)).

The three gap fetches and `fillHoles` set `markMissingHidden`, so a cached row the page left out is marked deleted —
reversibly (see the libs/core/data link above). The entry refresh (`fetchRoomFeed`) and `loadMore` do not.
The answered ranges are memory only, and cleared with the cached rows; after a relaunch the first
look at old history re-checks it.

The two chat cursors are not interchangeable: `channel.chatNo` detects the newest message,
`cursorNo` fetches an older page. The rule and its reasoning are canonical in
[libs/core/data's repository doc](../../../../../libs/core/data/docs/repositories/README.md).

### The join window is applied where the cache is read

`useChats` takes `joinedNo` (my `join.joinedNo`) and filters the cache through `isInJoinWindow`
before anything else — `messages`, `rawChats` and the paging cursor all share one boundary.
Leaving a room does not delete its cached rows, so a re-joiner would otherwise see history the
server has stopped serving, and `rawChats` would claim the conversation started at row 1 for them.
The gate itself is `@chatic/data-*`'s; its contract is in
[libs/core/data](../../../../../libs/core/data/docs/repositories/README.md).

`joinedNo` is deliberately _not_ part of the paging reset: it arrives from the join cache slightly
after mount, and treating a late arrival as a channel change would discard the window the reader is
already looking at.

### `messages` is filtered, `rawChats` is not

`useChats` returns both. `messages` drops my own system rows and everything `isFeedVisible`
excludes (event rows — reaction toggles and revision notices — and thread replies), sorts oldest → newest, and maps each row to
`ClientChatView` — owner name resolved `user cache → owner$.name → ownerId`, `timestamp` from
`createdAtMs`, `isSystem` from `stereo === 'system'`. Optimistic rows have no server `chatNo` yet
and sort as `+Infinity` so they sit at the bottom, not pinned to the top at 0.

`rawChats` is the same window _before_ the feed filter. Reaction folding and thread building must
read it — derive them from `messages` and the material is already gone.

### Reads advance in two stages

`useReadMarker` marks `channel.chatNo` on entry, before messages load, then corrects upward to the
newest committed message and marks again on foreground return. A just-sent message is read by
definition, so the send path calls `markSent(chatNo)`. Only what the server accepted is recorded to
`readMarkRegistry` — an optimistic value would make a failed read look like a cache that fell
behind. The same success clears the room's notifications from an Android phone (`iconBadge.clearRoom`), if
the room is still open, visible and not read further since.

**Neither stage waits for the socket.** Each mark is `join.readChat` on the room's own cloud's graph
(`runtime.data.getCloudRepositories(cid)`): the repository moves the cursor the unread badge is
computed from at once and hands the `chat.read` to the state outbox, which sends it when that cloud's
socket can carry it and resends on a reconnect
([libs/core/data outbox](../../../../../libs/core/data/docs/outbox/README.md)). Gating the mark on
`isVerified` used to hold the badge on a room entered while the socket reconnected — iOS samples
showed close to a third of foreground socket requests rejected with 499/503 — and a read that failed
was rolled back, putting the count back until the next reconnect or new message; a failure that left
the socket up was not sent again at all. The hook's own guard
is scoped to the room: the route keeps the page mounted from one room to the next, and a guard carried
across skipped the next room's read whenever its head was below the last room's.

`useJoinPositions.getReadCount(chatNo, senderId?)` counts active members whose cursor (`max(readNo, chatNo)`
from `useChannelJoins`) has reached that row. A member whose join row has not synced counts as
unread until it lands; a message's own sender never inflates the unread count: sending
advances their cursor, and until that lands `senderId` counts them as having read it.

### Writes

Four mutation hooks, split by the repository they talk to, each with per-action pending flags so
independent buttons only reflect their own in-flight state.

| Hook                  | Actions                                                                                                     | Repository                                |
| --------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `useChannelMutations` | `createChannel` · `updateChannel` · `deleteChannel` · `leaveChannel` · `inviteChannel` · `setChannelNotify` | channel (+ join, for a kick and a notify) |
| `useChatMutations`    | `sendMessage` · `retryMessage` · `deleteMessage` · `editMessage` · `deleteServerMessage`                    | chat                                      |
| `useJoinMutations`    | `updateJoin` (my nick / notify) → `WriteReceipt` once local; refusals from `delivered`                      | join                                      |
| `useUserMutations`    | `requestInvite` · `requestInviteBatch`                                                                      | user                                      |

Image messages have their own write hook, `useSendImages` (`sendImages` · `retry` · `canRetry` ·
`discard`, on chat). It is not a `use*Mutations` sibling because it holds state beyond one request —
the picked files a retry needs — and it is not in the hooks barrel yet: nothing imports it until the
composer's picker is wired. Everything about it → [image-send.md](./image-send.md).

Worth knowing before you call them:

- **A send names its cloud.** `sendMessage(cid, payload)` goes through
  `runtime.data.sendChatInCloud`, not the app graph. A send is an optimistic cache write followed by
  a socket request, and the app graph resolves each from the selection at the moment it happens — so
  a cloud switch landing in between put the row in one cloud and the message on another's socket.
  The caller reads `cid` when the user presses send: the room uses the channel row's `cid` (the
  selection only until the row has loaded), the thread the root's.
- **A retry goes back where the message was sent.** `retryMessage(row)` deletes the failed row (`id`, else
  `tempId`) from the partition of the row's cloud (the relay when the row names none) and resends there,
  carrying `parentId`, `contentType` and the mention (`mention$` turned back into `mention`) across — the
  shared hook's payload builder also rebuilds a bare-chatNo `parentId` into `<channelId>:<chatNo>`. A retry that dropped them would turn a failed thread reply
  into a top-level message, or a mention into a message that calls no one. Today only the
  room retries, and the room shows no replies, so that half is latent until a thread offers a retry.
  The payload is checked before the delete, so a row the send would refuse is kept, not removed.
  The hook is `runtime.data.useChatMutations`, shared with desktop-web; web binds it to the `chat_send`
  trace only. A retry also takes the row out of the app's chat outbox first, so a queued automatic resend
  cannot send it again — desktop-web runs one, web runs none, so for web that step does nothing. A second
  tap on retry while the first retry is still out gets the first one's result rather than sending again.
- **`deleteMessage(cid, id)` is a cache delete** — the ✕ beside a failed send, addressed to the
  cloud the row lives in. The server delete is `deleteServerMessage`, a different action.
- **`useChannelMutations` is shared.** It is `runtime.data.useChannelMutations`, which desktop-web calls
  `useDesktopChannelMutations`. Each write checks its required fields first (a channel id; a stereo to
  create; a name, desc or thumbnail to update; someone to invite) and refuses without asking the server.
- **Creating a channel waits for a switch.** A channel is filed under the session's place, so
  `createChannel` waits for a running place or cloud switch to settle (`runtime.data.useSwitchGuard`) and
  refuses when the session landed somewhere other than where the call started; the dialog then shows
  its save error.
- **A kick writes the join row itself.** `leaveChannel({ channelId, userId })` removes someone
  else, and nothing server-side pushes a join update for the target, so the hook marks their row
  `joined: 0, reason: 'kicked'` in the same local join cache the member list observes. Without it
  the removed member keeps rendering.
- **`deleteServerMessage` is not optimistic, so it has a visible in-flight state.** The repository
  waits for the server before hiding anything. `isPending.deleteServer` (like the edit flag) is kept
  per message id, so two messages can be in flight at once, and a button that reads it stops the
  press from being repeated while nothing on screen has changed yet.
- **Failures are logged where the write runs.** Every channel write goes through one runner in
  `useChannelMutations` that logs a failure (`channel <action> failed`) and rethrows, because these
  are socket-path writes and nothing else records them; `useJoinMutations` does the same, and also
  logs a join update the server refused after the local write. A kick whose server call succeeded
  but whose local join mark failed logs its own line before rethrowing: that is the "removed member
  still listed" case, and the runner's generic line cannot tell it from a failed kick.
- **An invite names its room by the presence of a key.** `useCreateInviteBatch` puts `channelId` on
  the packet only for an invite into a room; a place invite leaves the key out (not `undefined`),
  which the server reads as "the place alone", and carries no site field. A batch sends `to` as an
  array of trimmed, de-duplicated numbers: joined into one alias, the server parsed the whole string
  as a single phone and rejected it. The sender's name in the invite text is my place-profile nick,
  with a default label when there is none.

`useCreateChannel` and `useCreateInviteBatch` are thin wrappers over the two below them
(`createChannel`, and `requestInvite` plus the SMS/clipboard hand-off).
A room's photo is not part of either payload: `createChannel(payload, avatar?)` and
`updateChannel(payload, avatar?)` take the picked image beside it, upload it to the room's cloud and send
its `uploadId` ([avatars](../../../../../libs/core/data/docs/uploads/avatars.md)). An untouched image is
left out, so a rename sends no image field.

## Usage

A screen calls the observers in dependency order: `useChannel` first, then `useChannelJoins` — whose
`joins` and `activeMemberIds` feed `useChannelMembers`, `useChannelProfiles` (which also needs the
`sid` off the channel row) and `useChats`'s `joinedNo`. Passing those down is the rule in § One
observer per cache per screen, not a convenience.

### Adding a hook

1. Put it in `hooks/`, one hook per file, and export it from `hooks/index.ts`.
2. Read through `runtime.data.useRuntimeRepositories()`. Never import a data source or a gateway.
3. If it observes a cache another hook on the same screen already observes, take that list as a
   parameter instead — see `useChannelMembers({ joins })`.
4. If it fetches, gate it on verification and keep that gate in the dependency array — the named
   cloud's `runtime.connection.useCloudVerified(cid)` for work addressed to a cloud, the active
   slot's `isVerified` for a call through the app graph (§ A network read waits for its socket).
5. If it registers a sync target, pass its cloud (`{ cid }` as the last argument), build any
   `<id>@<uid>` from `runtime.session.useUidInCloud(cid)`, keep both in the dependency array, and
   return the disposer from the effect. Register synchronously when you can, so an early cleanup
   cannot race it; if registration has to wait on a read (as `useChannelProfiles` does for uncached
   members), check a `disposed` flag before each `register` and collect the disposers in an array
   the cleanup drains.
6. Co-locate `*.test.ts`.

### What not to do

- **Do not fetch the newest page on mount.** The sync layer primes a cold room
  (`usePrimeChat`) and `useForegroundChatRefresh` covers a warm one; on entry `useChannelHeadRefresh`
  joins the entry refresh in flight rather than sending its own. The two conditions are
  mirrored on purpose — cold fetches there, warm fetches here, every entry fetches the newest page
  exactly once. Add a third and every room entry doubles its requests. The home row tap's
  `prefetchRoomFeed` is not a third: it starts the same `fetchRoomFeed` the two join, so a list entry
  still sends one request for the newest page. Older pages are a different request, and two things
  ask for them on entry: the room's prefetch (`useChatScroll`), when less than two viewports of
  history sit above the reader — a first page of mostly reactions and replies, a tall viewport —
  stopping at that distance or at the first row; and a pending message jump (`useMessageJump`),
  until its target is in the window or its page budget is spent.
- **Do not derive display names in a list row with `useChannelTitle`.** It calls `useMyProfile`,
  which triggers a fetch per call. Lists resolve `myNick` once in the parent and call
  `resolveChannelTitle` directly.
- **Do not read absence out of `profileMap`.** A member missing from it means this device does not
  hold their row yet — a cold cache, a fetch still in flight or one that failed — not that they have
  no profile. The hook once returned a `hasSnapshot` flag for this, but it turned true on the local
  cache's first emission, before the server had answered; with my row missing from IndexedDB the
  room settings prompted a user who had a profile to create one, and a save from that blank form
  overwrites the real nick. Whether _I_ have no profile is the server's answer
  (`usePlaceProfileAbsent`, which waits for `profile.get-mine`); nobody can act on anyone else's.
- **Do not treat the first `null` from `observeItem` as a missing channel.** It answers from the
  local cache alone, so a room the device has never seen answers `null` while the fetch is in
  flight. `useChannel` keeps `isLoading` true until a row arrives or a 10s timeout turns it into
  `isError`. Acting on that first `null` — redirecting home, say — unmounts the sync that would have
  cached the row, and the room can never be opened again. A `null` _after_ a row has been seen is a
  real removal and resolves immediately.

## Notes for implementers and tests

- `useChannel` accepts a `seed` — the row the navigating screen already had, passed through
  navigation state. It renders the room instantly and disarms the resolve timeout, but it does not
  touch resolution semantics: a cold cache's first `null` is still "fetch in flight".
- A sync target is tagged with the uid the account has in the target's cloud and only runs while
  that still matches, so `useJoinPositions` and `useChannelProfiles` both take
  `runtime.session.useUidInCloud(cid)` as a dependency and re-register on an account change. Not
  the session `userId`: every cloud gives the account a different uid, and the session's is only
  the committed cloud's.
- For the same reason `ChannelRoomPage` recognises me by `useUidInCloud(<room's cid>)`, not the
  session `userId` — every "is this me" it asks compares against ids the room's cloud minted (the
  roster, join rows, owner ids, profile keys), and `allMemberIds` builds `<channelId>@<uid>` join
  ids out of it. `useChannelJoins` and `useChats` still pick `myJoin` / `isOwner` by the session
  uid; the two agree everywhere except inside a switch.
- Profile polling runs at 20s in a room and 60s on list surfaces
  (`LIST_PROFILE_SYNC_INTERVAL_MS`) — one target per member means the request rate is
  `members / interval` for as long as the screen is open. First paint never waits for a tick: the
  hook one-shots `refreshItem` for members the cache does not hold.
- That one-shot also decides whether the member is polled at all. A cached member is registered
  straight away; an uncached one only after the read, and **not at all if it answered 404**. A
  profile exists per place, and only once its owner has opened that place, so a cloud 1:1's peer
  from another place, say, has none here — a poll would only re-read the 404 until the scheduler stopped
  the target and logged "local rows dropped". They fall back to the user record, and a profile they
  create later arrives through the site-wide `profile.syncProfiles` delta when the room's place is
  the active one, and on the next mount otherwise. Any other bootstrap failure — a timeout, no
  socket, or a 403, which a re-auth of the same socket answers for a moment — still registers,
  because the poll is what recovers from that.
  A registration is async, so each one checks that the effect was not disposed first. And when the
  selected cloud has moved during the read, the uncached members are registered without it: the
  app graph reads through whichever cloud is selected when a call starts, so a refresh would ask
  the next cloud about this cloud's members, and the re-run for that cloud does its own bootstrap.
- `useUserRecords` reads the user cache one id at a time (`cacheRead`) instead of observing a list,
  because `observeList` is keyed by `channelId` and these ids are gathered across many channels. It
  is the middle rung of the display-name chain, a fallback behind the place profile, and keeps the
  whole row because the shared chain reads `nick` first and needs the id to recognise the raw id the
  server seeds an unnamed user's `name` with.
- `useForegroundChatRefresh` gates the entry refresh on `isVerified`, but not the foreground-return
  one. A socket that resumed verified-but-dead has no false-to-true edge to re-fire the entry
  effect, so gating the return left the room stale for good, which is the missed-push gap the hook
  exists to close. A fire on a dead session only logs, and the entry effect refetches on the next
  verified edge. The return passes `fresh`, because a fetch still in flight may have been sent
  before the app was suspended and could answer with a page from before the pushes being recovered.
- `useChannelMembers` reaches `syncChannelUsers` through a narrow cast, because the published
  `@chatic/data-*` types do not surface it on `IUserRepository` yet.
- Jest runs the channels suites with the app config:

```bash
npx jest --config apps/web/jest.config.js --runInBand --watchman=false apps/web/src/app/features/channels
```

## Further reading

- [README.md](./README.md) — the screens these hooks serve, and the directory map.
- [chat-room.md](./chat-room.md) — what the room does with `messages`, `getReadCount` and the scroll hooks.
- [reactions-and-threads.md](./reactions-and-threads.md) — the derivations that read `rawChats`.
- [libs/core/data](../../../../../libs/core/data/README.md) — caches, cursors, the join window, re-emit.
