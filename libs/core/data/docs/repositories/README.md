# repositories — the data facade

> Status: Live · Last updated: 2026-09-23 · Overview in the [lib README](../../README.md) · Canonical code: [repositories/index.ts](../../repositories/src/index.ts) · [repositories/types.ts](../../repositories/src/types.ts)

A repository bundles a remote data source and a local data source and exposes them to the app as a
**data facade**. It is also the layer that interprets server-side changes into a local read-model.

There is one core goal.

- Reads always come from local
- Remote is a side-effect command
- Hooks see only streams

`BaseRepository` lives in `repositories/src/types.ts`, which also re-exports `DataContext` from `model/src/context.ts`; there is no `BaseRepository.ts`.

## Three contracts

The UI layer sees only two of them.

1. **Read streams** — subscribing via `observeList` / `observeItem`
2. **Write commands** — `sendChat`, `createPlace`, `updateProfile` and the like, reflecting user intent

The third, `refresh*` / `cache*`, is not a UI contract; it is the sync path.

| API group                                    | Called by                      | Examples                                         |
| -------------------------------------------- | ------------------------------ | ------------------------------------------------ |
| `observe*`                                   | UI hook                        | `observeList(query, cb)`                         |
| write command                                | UI action                      | `sendChat()`, `createPlace()`, `updateProfile()` |
| `refresh*` / `syncChannels` / `syncProfiles` | the external sync orchestrator | `refreshList()`, `syncChannels(since)`           |
| `cache*`                                     | sync orchestrator / tests      | `cacheWrite(item)`, `cacheClear()`               |

A UI calling `refresh*` directly can collide with sync timing. Where it is necessary, keep it to a
user-event path. The web's `useChannel` is the exception: it calls `channel.refreshOne` once when the
server refuses a room it holds, and reads the answer from the cache like any other.

## What `BaseRepository` provides

`BaseRepository` uses no event bus and no cachePolicy. It provides only what is commonly needed.

- `getRequestContext()` — captures a snapshot of the context at call time. **Because the request-time and response-time contexts can differ, the context has to be captured before a remote response is written.**
- `getNormalizedContext()` — normalizes a missing `cid` to `'default'`.
- `assertRequiredString` — validates a required identifier.
- `acceptsAnswer(requestContext, source)` — whether an answer may be cached, judged on the **captured** context (below). A skip is recorded under `source` in `foreignDropAggregator`.
- `dispose()` — the factory routes every repository's cleanup here. There is nothing to release at the base level today; it is the seat for a subclass that holds a resource.

## Context and scope

`DataContext` is `cid` (the connected cloud) and `uid` (the current user) — the cache scope. A
repository does not hold the context; it reads the current value through a `DataContextProvider` on
every call (`DataContextHolder`). So a cloud switch requires no rebuild, and `withContext(snapshot)`
can produce a copy pinned to a specific context.

**The context a repository captures is the partition its answer is written to.** It hands the
snapshot to local as `contextOverride`, and local resolves its storage from that scope — see
[which partition an operation touches](../local/README.md#which-partition-an-operation-touches). A
response that lands after a cloud or account switch therefore goes to the account and cloud that
asked, and a stale prune runs against that partition only.

**Which cloud answered is a separate question, and it too is judged on the captured context.** While
a switch is under way `cid` has flipped but the old socket still answers, so its answer belongs to
the outgoing cloud; `isForeignContext` recognises that from `socketCid`. `acceptsAnswer` asks it of
the snapshot, never of the live context after the await — once answers go to the captured partition,
the live question is backwards both ways (ADR-0112). A site asks it before the request when nothing
is owed to the caller (`refreshList`, `syncChannels`, the place snapshot: skip the round trip), and
after it when the caller is owed the value (`startDm`, `getSelfChannel`, `refreshOne`: return it, caching only what the captured context accepts).
Chat, profile, join and user reads and every optimistic mutation are not guarded yet.

`sid` is **not** ambient (ADR-0085). The field exists on `DataContext`, but nothing seeds it: a
repository that needs a place takes it as an argument (`setMyProfile(body, siteId)`,
`syncProfiles(since, siteId)`, `syncProfilesOf(userIds, siteId)`, `listPlaceMembers({ placeId })`, `createChannel(payload, siteId)`, `getSelfChannel(payload, siteId)`,
`refreshOne(channelId, siteId)`, `refreshOneInCloud(channelId, fallbackSiteId)`,
`refreshList({ sid })`) and puts it on the context it hands down. It has to travel that way because
`profile.sync`, `channel.mine`, `channel.get-self` and `channel.get` return rows carrying no place of their own —
the caller's value is the only thing that can tag them. For `profile.set` the argument tags the
optimistic row and checks the answer, but it does not choose the site: the server writes to its
session's site regardless (see [domains](./domains.md#profile)).

## The core contract

```mermaid
classDiagram
    class DataContextProvider {
        <<interface>>
        +getContext() DataContext
        +setContext(context) void
    }

    class BaseRepository {
        <<abstract>>
        #getRequestContext() DataContext
        #getNormalizedContext(context) DataContext
        #assertRequiredString(value, field) string
        +dispose() void
    }

    class IChatRepository {
        <<interface>>
        +observeList(query, cb) Unsubscribe
        +observeLastList(channelIds, cb) Unsubscribe
        +refreshList(query, options?) Promise
        +sendChat(payload) Promise
        +cacheClearByChannelId(channelId) Promise
        +listRoomMedia(input) Promise
        +countRoomMedia(input) Promise
    }
    class ChatRepository

    BaseRepository <|-- ChatRepository
    IChatRepository <|.. ChatRepository
    DataContextProvider <.. BaseRepository

    class ILocalDataSource {
        <<interface>>
        +cacheRead(id, override) Promise
        +cacheReadList(query, override) Promise
        +observeItem(id, cb, override) Unsubscribe
        +observeList(query, cb, override) Unsubscribe
        +cacheWrite(item, override) Promise
        +cacheDelete(id, override) Promise
        +cacheClear(override) Promise
    }

    class BaseLocalDataSource {
        <<abstract>>
        #storage(override) CacheStorage
        #resolveContext(override) DataContext
        #getScopeKey(override) string
        #createListObserverKey(parts, override) string
        #scheduleItemReemit(ids) void
        #scheduleListReemit(prefixes) void
        #scheduleFullReemit() void
    }
    class ChatLocalDataSource

    BaseLocalDataSource <|-- ChatLocalDataSource
    ILocalDataSource <|.. ChatLocalDataSource

    class ScopedCacheStorage {
        <<interface>>
        +forScope(context) CacheStorage
    }
    BaseLocalDataSource --> ScopedCacheStorage
    ScopedCacheStorage --> CacheStorage : one per partition

    class CacheStorage {
        <<interface>>
        +save(id, item) Promise
        +load(id) Promise
        +loadAll(options) Promise
        +delete(id) Promise
        +clearAll() Promise
        +clearByChannelId(channelId) Promise
    }
    class BaseDbAdapter {
        <<abstract>>
        #getScope() Scope
    }
    class IndexedDBAdapter
    class NativeDBAdapter
    class KeyValueTable

    CacheStorage <|.. BaseDbAdapter
    BaseDbAdapter <|-- IndexedDBAdapter
    BaseDbAdapter <|-- NativeDBAdapter
    BaseDbAdapter <|-- KeyValueTable
```

`CacheStorage` and `ScopedCacheStorage` belong to this lib — interfaces `ports/` declares, plus the
slot that builds one adapter per partition (`createScopedCacheStorage`). The adapters below it
are owned by the `db/*` packages, and which domain gets which adapter is decided by `libs/runtime/core`.

## Repository wiring

`createRepositories` in `repositories/index.ts` is the single assembly point. Some repositories
have no local source and some have no socket source.

| Repository     | socket | local                                 | http           |
| -------------- | ------ | ------------------------------------- | -------------- |
| `auth`         | ✓      | —                                     | `auth`         |
| `channel`      | ✓      | `channel` + `chat` + `user`           | —              |
| `chat`         | ✓      | `chat`                                | —              |
| `cloud`        | ✓      | `cloud`                               | `cloud`        |
| `device`       | ✓      | —                                     | —              |
| `invite`       | ✓      | `invite`                              | —              |
| `join`         | ✓      | `join`                                | —              |
| `pairing`      | —      | —                                     | `pairing`      |
| `place`        | ✓      | `place`                               | —              |
| `profile`      | ✓      | `profile`                             | —              |
| `report`       | —      | —                                     | `report`       |
| `subscription` | —      | —                                     | `subscription` |
| `user`         | ✓      | `user` + `join` + `place` + `channel` | `user`         |
| `syncMeta`     | —      | `syncMeta`                            | —              |

- `auth` and `device` are remote-only surfaces with nothing to cache (session identity commands, lookup signals).
- `pairing`, `report` and `subscription` are remote-only **and** HTTP-only — they do not even have a socket data source.
- `channel` also takes the `chat` local source because leaving has to empty that room's messages, not just the channel row (ADR-0067), and the `user` one to take a removed person out of the room's cached members.
- `user` takes the `join` and `place` local sources because assembling invite candidates reads all three caches together, and the `channel` one because a 1:1 keeps a peer who left while a group does not.
- `user` also takes the **`profile` repository** — one of the two repository-to-repository dependencies here. `listPlaceMembers` stores each page's place profiles, and a `profile.sync` answer has exactly one save path (`ProfileRepository`'s upsert and `null` delete); taking the profile data sources instead would have made a second copy of it. The dependency runs one way, and both are built in the same `buildRepositories` call from the same context provider, so a scoped graph (`withContext`) keeps them on the same scope. `index.ts` builds `profile` first for that reason.
- `place` takes the **`channel` repository** (as `PlaceChannelCleanup`: `evictLeftChannels` and `dropMemberFromChannels`) — the other one. Leaving a place clears the rooms the server took me out of, and the leave guard that keeps a late snapshot from restoring a left room lives in the channel repository's instance and nowhere else. `index.ts` builds `channel` before the literal for the same reason as `profile`.
- `join` also takes the state outbox (`options.outbox`), because my join's writes go local first and through it ([outbox](../outbox/README.md)). The app runtime injects one outbox shared by every graph; omitted, `createRepositories` builds one per graph whose transport sends at once and treats every failure as final — for tests and hosts with no socket runtime.

## HTTP injection is optional

`httpDataSources` is an optional argument to `createRepositories` (`httpDataSources?`). Calling one of
those methods without it throws an explicit error. The ADR-0036 track document announced "promote to
required after stage 4", but that promotion never happened. As it stands it is optional.

## The 13 domains

The per-domain method catalogue is split out into [domains.md](./domains.md) — 13 domains over 132 lines
made both harder to read when wedged between the shared rules.

## Chat cursors

Chat is cursor-based, so two responsibilities are kept apart.

- **Detecting the newest message** goes by `channel`'s `chatNo` — comparing the `chatNo` that channel sync provided against the local max `chatNo`.
- **Paginating to earlier pages** goes by `chat.feed`'s `cursorNo`.

They are not the same value. `cursorNo` is a query discriminator for fetching an older page, not a
baseline for the latest sync.

`syncMeta` also passes through the backfill's marks (`readBackfillRange`, `writeBackfillRange`,
`forgetBackfill`, `readBackfillUsage`, `addBackfillUsage`), described under
[Backfill marks](../local/README.md#backfill-marks).

### What a feed page proves

`chat.feed` answers a page by counting `limit` chat numbers down from the request cursor — or from
the channel's head, whichever is lower — looking each one up, and leaving out the soft-deleted ones.
The cursor it returns is the lowest number it counted, or 0 when the count ran down to the start of
what this member may see. (That is the server's own feed implementation, read from its source; the
published type says only "below `cursorNo`" and "0 = end".) So a page proves a whole range, not just
the rows it carries, and a number in that range that did not come back is a deleted message
(ADR-0206):

- With a returned cursor, the range is `[cursor, cursor + limit − 1]`, where `limit` is the one the
  answer carries. The top comes from the answer, not from the request: a cursor above the head (a block
  re-check near the newest messages) is counted from the head, and claiming up to the request cursor
  would mark a message that arrived meanwhile as deleted and hide a later gap above the head. A caller
  that says its cursor is a numbered row (`cursorIsRow`) has ruled that out, so its range runs up to
  that cursor: an answer cut short may say a `limit` smaller than what it counted past deleted numbers,
  and the numbers just below the cursor would otherwise stay open and be asked for again.
- With 0, the range runs from the start of history to the newest row the page carried — or to the
  request cursor when the caller says it is a numbered row (`cursorIsRow`), which puts the head at or
  above it. An empty page that ran to the start proves nothing otherwise.

`ChatRepository.refreshList` records each proven range in `FeedCoverage`, in memory for the app run (in
whichever process holds the repositories), keyed by scope and channel. `observeFeedCoverage(channelId,
callback)` streams a channel's ranges — now, then after each change; a range already inside them is no
change — for the cloud and account selected when it subscribes, so a caller subscribes again when either
changes. The pure `uncoveredIn(covered, low, high)` reads which parts of a run the ranges leave out. It
is a stream, not a question answered in the same turn, so a screen can read it when the repositories run
in another process (the phone app's runtime, with the page mirroring it). A screen needs this to tell
the two kinds of hole in the cache apart. A deleted message leaves a missing number exactly like history
nobody has fetched, and every room with deletions has such holes, because a page writes only what it
carries. It is not persisted — a second store would have to survive every cloud switch and app update
alongside the cache, and forgetting it on relaunch costs one request per page of old history someone
looks at again — but it is cleared with the rows it describes: `cacheClear()` forgets the scope,
`cacheClearByChannelId` and `ChannelRepository`'s leave purge forget the channel. Left behind, it would
read the holes a clear opened as deletions for the rest of the run.

**An answer may stop before the range that was asked for.** A server that bounds an answer by size
sends the newest part of the range and a cursor above the range's lowest number; the rest is still to be
asked for. Only the returned cursor says so. The number of rows does not: a page is short because of
deletions just as often, and only a cursor of 0 is the end of history. A caller that needs a whole range
uses `walkFeed` (`repositories/src/feedWalk.ts`), which asks below each returned cursor until it reaches
the floor the caller gave:

- An answer that reaches the floor is one request, so a server that never cuts costs nothing extra.
- A follow-up asks for the numbers left above the floor, never past it, and never more than the page
  size the walk was given.
- It ends early, with `done: false`, when the caller no longer wants it, when a cursor does not go down,
  or after 50 requests. A failed request rejects, and what landed before it stays in the cache.
- Given a `room`, a walk that stopped after at least one answer records what it left out in
  `unfinishedFeed`, and a later walk over those numbers removes them. The record sits in memory in the
  process that walks, beside the screen that reads it. A cache clear forgets it when the repositories run
  in that same process; when they run in another, it lasts until the page reloads. A screen needs
  it because a small hole is normally taken for deletions and not shown; one that a walk is known to have
  left is not.

A caller that only wants the next older page (scrolling up) does not walk: it continues from the returned
cursor or the oldest row it holds, whatever the page's size.

With `markMissingHidden`, a page also marks a cached row inside its range that it did not carry as
deleted — the delete that happened while the device was not listening, which live sync never replays.
This is inference, so it is kept narrow and reversible:

- Only callers re-reading history they already hold set it: a gap fill, a re-check of old rows, a
  thread root's page. The entry refresh does not.
- At the start of history it stops at the oldest row the page carried, because below that sit rows
  from before my join, which the server also leaves out and which are not deleted.
- The row stays in the cache, marked `hidden` and `hiddenByFeed`. The cache undoes such a mark when a
  server copy of the row arrives without saying it is hidden (the server leaves `hidden` out of a live
  row, and a write merges over the stored one), and turns it into an ordinary delete when one says it
  is. A delete the server announced carries no `hiddenByFeed`, so no later page can undo it. This is
  why it does not break the rule below that chat **deletion** waits for explicit signals: nothing is
  removed, and only the inferred mark is ever reversed.

## Cache clear rules

- `cacheClear()` clears within the current repository scope (it is not a global clear).
- `ChatRepository` additionally provides `cacheClearByChannelId(channelId)`.
- Logout, cloud switch and test setup each have to decide their clear scope explicitly.
- **Clearing a domain's rows means clearing the partition's sync cursors after them** (`syncMeta.cacheClear()`). A cursor that outlives its data still claims "synced up to T", so the next sync asks only for the delta after T and the gap never fills. A whole-partition clear of `chat` counts as refillable despite the bullet below, because `join` goes with it and the rows the server will not return were hidden by the join window anyway — what is lost is unsent messages.
- Two domains hold data the server cannot give back, and a clear meant to be refilled from the server must skip them: `cloud` (the `invitecloud` slot — there is no list API for invited clouds) and `invite` (its `dismissedAt` is written only on this device). The whole-device sweep that follows these rules is `clearLocalCaches` in `libs/runtime/core`.
- **Deleting chat cannot be undone.** Other domains can be refilled by the server if wrongly cleared, but the message feed is windowed by `join.joinedNo`, and the server will not hand back anything before it. So chat deletion is attached to explicit signals only, never to inference → below. A `hidden` mark inferred from a re-read feed page is not a deletion: the row stays and the mark is reversible ([What a feed page proves](#what-a-feed-page-proves)).

How storage carries that request out is in
[the three paths for a channel-scoped delete](../local/README.md#three-paths-for-a-channel-scoped-delete).

## Leaving and rejoining

Rejoining should look like joining for the first time. The server resets the join cursor on rejoin and
windows the feed by `chatNo > joinedNo`, but **the client renders the local chat cache, not the server
response.** Leaving does not remove that room's message rows (the chat sync plan has no `onRemove` — the
history is kept for lazy-load and offline), so two mechanisms are needed together. The reasoning is in
ADR-0067.

**① The display gate — `isInJoinWindow(chat, joinedNo)`** (`model/src/joinWindow.ts`)

It applies the server's own rule (`chatNo > joinedNo`) at the place the cache is read. Two exceptions
carry meaning:

- When `joinedNo` is absent, nothing is hidden. Rows were written before the server shipped this field, and guessing at a missing value would erase perfectly good history.
- When `chatNo` is falsy, the row passes. An optimistic send has `chatNo: 0` until the server numbers it, and without this exception **the message you just sent would disappear.**

Three consumers use it in apps/web: the room feed, the home preview, and global search. This gate is not
a duplicate of ② — it is the retroactive line of defence covering what ② cannot reach (installs that
already built up a cache, being kicked, leaving from another device).

In the room feed it is applied **where `useChats` receives the cache, not just before render.** Gating
only the display list would give the same hook's `rawChats` (reaction folding, thread assembly, "has row
1 loaded?") a different boundary, and then a row 1 left in the cache from before leaving makes the
**"start of conversation" block appear only to someone who rejoined midway** — and not to the person
invited from the beginning. The paging cursor must not grab a `chatNo` from before the join for the same
reason.

**② Purge — on explicit signals only**

| Signal                     | Where                                                                 |
| -------------------------- | --------------------------------------------------------------------- |
| A successful self-leave    | `ChannelRepository.leaveChannel`                                      |
| A successful place leave   | `ChannelRepository.evictLeftChannels`, for each room the server names |
| Removal of my own join row | the join sync plan's `onRemove` (@chatic/runtime)                     |

It is **not** attached to `ChannelSyncPlan.onRemove` or to `syncChannels`' stale prune. One misjudgement
by inference-based cleanup becomes unrecoverable history loss.

Purging is not optimistic — it happens after the server confirms, and a failure still lets the leave
succeed. Reporting a departure that already happened as a failure is the bigger lie, and ① hides
whatever rows remain.

## Notes for implementers and tests

- Capture the request-time context before the await (`getRequestContext`) and pass that snapshot to every local call the answer makes — the write, the prune read, the prune delete. It decides the partition; a call given no context falls back to the live one.
- Never fall back to the context for a `sid` a caller did not give. That fallback is what tagged writes for the wrong place during a site switch (ADR-0085); ask the caller instead.
- For `chat.feed`, merging matters more than overwriting.
- If a path remains where a hook renders a remote return list directly, it breaks this lib's goal.
- HTTP injection (`httpDataSources`) is optional. Calling an HTTP method without it throws an explicit error.

## Further reading

- [libs/core/sync](../../../sync/README.md) — the path by which a join row's removal becomes a purge signal (owned by `@chatic/sync`).
