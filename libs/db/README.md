# libs/db — the cache engines

**The engines behind the runtime's `db` port** (`RuntimePorts.db`, typed `DbPort`; `CachePort` is the
same type under its older name). Six packages, one per place the cache can live:

| Package                  | Folder         | Holds                                                                                                                                                                                       |
| ------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@chatic/db-memory`      | `memory/`      | the port's tables in memory, gone when the process ends — tests and the Electron engine                                                                                                     |
| `@chatic/db-indexeddb`   | `indexeddb/`   | the browser's IndexedDB, and a Web Storage area for a small domain that ends with the tab                                                                                                   |
| `@chatic/db-sqlite`      | `sqlite/`      | the app SQLite database without the file: schema, migrations and the cache services                                                                                                         |
| `@chatic/db-sqlite-op`   | `sqlite-op/`   | the phone's SQLite file, opened with `@op-engineering/op-sqlite`                                                                                                                            |
| `@chatic/db-sqlite-node` | `sqlite-node/` | the Node engine's SQLite file (`<profile>/node/dou.sqlite`), opened with `node:sqlite`                                                                                                      |
| `@chatic/db-bridge`      | `bridge/`      | the app's SQLite reached through a `CacheBridgeClient`: over the WebView bridge from a page, or in process (`createInProcessCacheClient`, `nativeLocalCachePorts`) on the phone and in Node |

Around the engines sit the physical IndexedDB connection, the chat paging executor, the two cross-cloud
search sources and the native call instrumentation.

Every interface in that list is declared by `@chatic/data-*`, not here. This lib is the half that knows
how bytes actually land.

`libs/db` is a folder of packages, not a package: each engine is its own project in the `db/*` family
(see [Directories](#directories--the-db-family)). The old `@chatic/db` entry that re-exported them is gone;
import the family package that holds the name.

## Purpose

`@chatic/data-*` says what a cache is; this lib says where it lives. It implements five ports that
`@chatic/ports` declares and `libs/core/data/local/src/ports/` re-exports — `CacheStorage<TType>`, `IIndexedDB`, `IndexedDbQueryExecutor`,
`IGlobalCacheSearchSource` and `ICacheMetricsSource` — and exports nothing else of consequence.

Outside the family, four places import a web or bridge engine at all — three of them build engines:

```bash
grep -rnE "@chatic/db-(indexeddb|bridge)" --include='*.ts' --include='*.tsx' apps libs | grep -v node_modules
```

Outside tests, they are the browser cache in `libs/runtime/adapters/web` (`src/localCache/indexedDbCache.ts`) — the
page's answer to `@chatic/data-*`'s `LocalCachePorts` —, the shell SQLite cache in `libs/runtime/adapters/hybrid-web`
(`src/localCache/shellSqliteCache.ts`, with the metrics source in `routedCachePorts.ts`), and the native ones
in `libs/db/bridge` (`src/nativeLocalCachePorts.ts`), the answer of a runtime inside the phone app or the Node engine, over the
client `createInProcessCacheClient` builds there. Screens, repositories and data
sources see a `CacheStorage` and never learn which engine answered.

This lib **does not decide which engine a domain gets.** In a page that is `resolveCacheBackendFor` in
`libs/runtime/adapters/hybrid-web/src/localCache/routing.ts` — a page's policy about the installed shell, not a
storage concern; inside the phone app and the Node engine it is `nativeLocalCachePorts` in `libs/db/bridge`, which
routes every domain to the app's database (`NATIVE_CACHE_ROUTE`). An engine that knew the conditions of its own selection would be the wrong shape.

It also does not own the TTL and scope policy it calls. `resolveScopedContext`, `createTtlMeta`,
`withCacheMeta` and `stableHash` stay in `@chatic/data-*` because they are domain rules, and the engine
imports them as runtime functions.

## Design principles

1. **The port belongs to the consumer; the implementation belongs here.** All five interfaces live in
   `@chatic/data-*`. Plugging a different engine in — React Native, a memory store for a test — is an
   `db/*` change and nothing else.
2. **An engine class is constructed in the cache ports.** The web and native cache ports call `new`
   on everything here; every other consumer holds an interface. A screen or a repository that imports
   a class from a `db/*` package has broken the rule, and the grep above is how you see it.
3. **The dependency runs one way.** `db → data` and `db → bridges`. `@chatic/data-*` does not know this
   package exists, so there is no cycle. The arrow into `data` is types **plus pure policy
   functions**, not type-only — the engine calls domain policy rather than reimplementing it.
4. **Scope is read at call time, from the provider the adapter was handed.** Every operation asks
   its `DataContextProvider` for `(cid, uid)`; the adapter never caches the answer. Which scope
   that provider reports is the assembler's choice, not the adapter's: `@chatic/data-*` hands each
   adapter a provider fixed to one partition and keeps one adapter per partition, so an operation
   captured for cloud A reaches A's adapter even after the session has switched (ADR-0112).
5. **No session means no scope, and no scope means no operation.** `getScope()` returns `null` when
   there is no `uid`; reads answer empty and writes do nothing. It never substitutes a placeholder —
   a `'default'` uid once sent every read and write to a ghost partition that nobody read back. The
   skip is logged once per adapter, because silently writing elsewhere and silently writing nothing
   are equally hard to debug.
6. **On native, one call is one bridge round trip.** Which method a caller picks _is_ the
   performance. `loadMany` exists for exactly this reason.
7. **Every cache message but the room media index ones is assumed answered.** The web refuses to run in a phone shell older than
   app 0.30.0, and every shell from that one on handles `FetchManyCacheData`, `FetchLastChatsData`
   and `ClearCacheDataByChannel`. So the adapter keeps no "this shell is too old" fallback: a bridge
   failure is a failure, rethrown (or, for the last-chats read, answered `null` for that one read).
   The room media index messages are the exception, and the only one: they are newer than shells
   still in use, so they are sent only to a shell that lists all three handlers (see the native store
   below).

## Scope

**In** — a Web Storage `CacheStorage` for a small domain that lives as long as its storage area,
one JSON value per partition and no query interpretation (`WebStorageAdapter`); scope resolution and
the shared default implementations (`BaseDbAdapter`); the physical
IndexedDB connection and schema (`IndexedDBDatabase`); the web `CacheStorage` with its per-channel cap
and quota recovery (`IndexedDBAdapter`); chat paging (`ChatQueryExecutor`); the bridge `CacheStorage`
with in-flight read sharing and batch reads (`NativeDBAdapter`); native call
instrumentation (`nativeCacheMetrics`); two `IGlobalCacheSearchSource` implementations.

**Out** — the port interfaces and the TTL/scope policy (`@chatic/data-*`, `local/ports/`); stream
emission, observer keys and merge semantics on top of a storage (`@chatic/data-*`, `local/data-sources/`);
which backend a type is routed to (`@chatic/runtime-web`'s `resolveCacheBackendFor` in a page,
`@chatic/db-bridge`'s `nativeLocalCachePorts` in the phone app and the Node engine); the SQLite
implementation on the far side of the bridge ([`@chatic/db-sqlite`](./sqlite/README.md) on
[`@chatic/db-sqlite-op`](./sqlite-op/README.md), wired by `apps/mobile`, or on
[`@chatic/db-sqlite-node`](./sqlite-node/README.md), wired by `@chatic/runtime-node`); the bridge transport itself
(`@chatic/bridge-*`).

## Structure

```mermaid
flowchart TD
    classDef eng fill:#e6f7ff,stroke:#91d5ff,stroke-width:2px,color:#003a8c;
    classDef web fill:#f6ffed,stroke:#b7eb8f,stroke-width:2px,color:#135200;
    classDef nat fill:#fff7e6,stroke:#ffd591,stroke-width:2px,color:#873800;
    classDef ext fill:#ffffff,stroke:#d9d9d9,stroke-width:2px,color:#595959,stroke-dasharray: 5 5;

    DS["LocalDataSource × 9<br/>@chatic/data-*"]:::ext
    LF["webLocalCachePorts (via an app's cache adapter)<br/>@chatic/runtime-hybrid-web"]:::ext
    LN["nativeLocalCachePorts<br/>@chatic/db-bridge"]:::ext
    Ports["ports/<br/><i>CacheStorage · IIndexedDB · search · metrics · policy</i><br/>@chatic/data-*"]:::ext

    Base["BaseDbAdapter<br/><i>scope · loadMany · clearByChannelId defaults</i>"]:::eng
    IDB["IndexedDBAdapter<br/>+ ChatQueryExecutor"]:::web
    NDB["NativeDBAdapter<br/>+ nativeCacheMetrics"]:::nat
    WSA["WebStorageAdapter<br/><i>one JSON value per partition</i>"]:::web
    Conn["IndexedDBDatabase<br/><i>one connection · ChaticWebCacheDB v4</i>"]:::web
    Search["IndexedDbGlobalSearchSource<br/>NativeGlobalSearchSource"]:::eng

    Browser["browser IndexedDB"]:::ext
    Shell["app shell SQLite<br/><i>via @chatic/bridge-client webClient</i>"]:::ext
    Session["browser sessionStorage"]:::ext

    DS -->|"CacheStorage only"| IDB
    DS -->|"CacheStorage only"| NDB
    LF -.->|"new — the only caller"| IDB
    LF -.->|"new"| NDB
    LF -.->|"new"| Search
    LN -.->|"new"| NDB
    LN -.->|"new"| Search
    Base --- IDB
    Base --- NDB
    Base --- WSA
    WSA --> Session
    IDB --> Conn
    Conn --> Browser
    NDB --> Shell
    Search --> Conn
    Search --> Shell
    IDB -.->|"types + policy fns"| Ports
    NDB -.->|"types + policy fns"| Ports
    WSA -.->|"types + policy fns"| Ports
```

Nothing in this lib calls back into a repository or a data source. The arrow into `@chatic/data-*`
carries types and four pure functions, and that is the whole of it.

### A native read

The path worth drawing is the bridge one, because two separate mechanisms meet on it — request
sharing and instrumentation.

```mermaid
sequenceDiagram
    participant DS as ChatLocalDataSource
    participant N as NativeDBAdapter
    participant M as nativeCacheMetrics
    participant B as webClient (bridge)
    participant S as app shell (SQLite)

    DS->>N: loadMany(ids)
    N->>N: getScope() → {cid, uid} or skip
    N->>N: stableHash(payload) — already in flight?
    alt same payload in flight
        N-->>DS: shares the pending promise
    else new request
        N->>B: FetchManyCacheData
        B->>S: SELECT …
        S-->>B: items
        B-->>N: response
        N->>M: recordNativeCacheOperation('loadMany', type, elapsedMs)
    end
    N-->>DS: items (order and length NOT matching ids)
```

### Directories — the `db/*` family

Each engine is a package of its own ([ADR-0375](../../docs/adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md)),
and importers name the one they need. The old `@chatic/db` entry re-exported them under one name; it is
gone, and its own code (`WebStorageAdapter` and the search contract test) moved into `indexeddb/`.

```text
libs/db/
├── indexeddb/    @chatic/db-indexeddb — IndexedDBDatabase, IndexedDBAdapter, ChatQueryExecutor,
│                 IndexedDbGlobalSearchSource, WebStorageAdapter over a DOM Storage, and the
│                 contract test that pins the two search sources together
├── bridge/       @chatic/db-bridge — NativeDBAdapter, CacheBridgeClient, nativeCacheMetrics,
│                 NativeGlobalSearchSource, createInProcessCacheClient, nativeLocalCachePorts
├── memory/       @chatic/db-memory — the volatile db port, for tests and the Electron engine
├── sqlite/       @chatic/db-sqlite — the app SQLite schema, migrations, data sources and cache
│                 services, over a driver handed in
├── sqlite-op/    @chatic/db-sqlite-op — the op-sqlite driver that opens the phone's dou.sqlite
└── sqlite-node/  @chatic/db-sqlite-node — the node:sqlite driver that opens a profile's node/dou.sqlite
```

| Package                                             | Layer   | Platform |
| --------------------------------------------------- | ------- | -------- |
| [`@chatic/db-indexeddb`](./indexeddb/README.md)     | adapter | any      |
| [`@chatic/db-bridge`](./bridge/README.md)           | adapter | any      |
| [`@chatic/db-memory`](./memory/README.md)           | adapter | any      |
| [`@chatic/db-sqlite`](./sqlite/README.md)           | adapter | any      |
| [`@chatic/db-sqlite-op`](./sqlite-op/README.md)     | adapter | mobile   |
| [`@chatic/db-sqlite-node`](./sqlite-node/README.md) | adapter | node     |

`indexeddb` stays `platform:any` for now, as the old `@chatic/db` entry was. The phone runtime and app
now import `@chatic/db-bridge` alone, so nothing `platform:mobile` reaches it any more and it can narrow
to `web`.

**Two pieces left this package for `@chatic/data-*` (`data/local`, `tables/`).** `BaseDbAdapter` — scope
resolution and the defaults every table inherits — is domain policy over the `DbTable` contract, and
`KeyValueTable` is the former `WebStorageAdapter`'s body, now written over a `KeyValueStore` from
a `storage/*` store instead of a DOM `Storage`: a small cache domain kept in the storage port's `tab` store,
one JSON value per partition, under the same key (`chatic-cache:<type>:<cid>:<uid>`). `WebStorageAdapter`
stays here as a thin class that wraps a DOM `Storage` in a store and hands it to `KeyValueTable`.

The five interfaces these engines implement now carry db names in `@chatic/data-*`, with the old names kept
as aliases: `DbTable` (`CacheStorage`), `IndexedDbConnection` (`IIndexedDB`), `DbQueryExecutor`
(`IndexedDbQueryExecutor`), `DbSearchSource` (`IGlobalCacheSearchSource`) and `DbMetricsSource`
(`ICacheMetricsSource`); the runtime's port is `DbPort` (`LocalCachePorts`, `@chatic/ports`' `CachePort`).

Several names are not where the filename suggests:

- `isQuotaExceededError` sits in `IndexedDBAdapter.ts`, its only consumer — a `DOMException` predicate
  kept out of `@chatic/data-*` so that lib does not take a DOM dependency.
- `TYPE_CID_UID_INDEX`, `CHAT_PAGINATION_INDEX` and `UNSENT_CHAT_NO` are in `IndexedDBDatabase.ts`.
- `NativeCacheMetricsSource`, the `DbMetricsSource` implementation, is in `nativeCacheMetrics.ts`.
- **There is no `types.ts`.** Every type this family implements against comes from `@chatic/data-*`.

## The web store

One database, one object store, one connection for the whole app.

| Thing                         | Value                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| Database                      | `ChaticWebCacheDB`, version 4                                                       |
| Object store                  | `cache_store`, `keyPath: 'key'`                                                     |
| Primary key                   | `` `${type}:${cid}:${uid}:${id}` ``                                                 |
| Index `type_cid_uid`          | `['type', 'cid', 'uid']` — every ordinary read and `clearAll`                       |
| Index `chat_pagination_index` | `['type', 'cid', 'uid', 'channel_id', 'chat_no']` — paging, eviction, channel clear |
| Index `chat_media_index`      | `['type', 'cid', 'uid', 'channel_id', 'kind', 'chat_no']` — the room media index    |

`channel_id` and `chat_no` are written on chat rows and their media entries only, and every range on
the pagination index starts with `type`, so a chat read sees chat rows and nothing else. That is why
`IndexedDBAdapter.clearByChannelId` — which deletes by a range on that index — is effectively
chat-only. Chat is also the only domain that calls it.

**The room media index** lives in the same store, as records of their own: `{ key, type: 'chatmedia',
cid, uid, channel_id, chat_no, kind, chat_id, idx, ref }`, one per entry a chat row carries in
`mediaEntries` (decided by `@chatic/data-*`'s `chatMediaEntries`; this lib decides nothing). Version 4
only adds `chat_media_index` — no data moves, and a room's existing messages are indexed the first time
its media is read. The chat adapter writes a row and its entries in one `readwrite` transaction
(`writeBatch`, which aborts on a failed request so nothing half-lands): a list replaces the message's
entries, an empty list removes them, and a row without the field leaves them alone (an older web
bundle wrote it). Deleting rows, clearing a room or scope, and cap eviction remove the entries with the
messages. A room fill (`saveChatMediaEntries`) writes entries and never a row: `applyChatMediaFill`
reads each message's row in one `readwrite` transaction and replaces its entries only while the row
exists and its `data.mediaEntriesVersion` (absent = 0) is below the fill's version — a row written,
marked deleted or removed since the fill read it is skipped. The entries take the row's own
`channel_id` and `chat_no`.

An entry's key is `chatmedia:<cid>:<uid>:<chatId>` + NUL + `idx` in four digits, and one message's
entries are the range `[prefix + NUL, prefix + U+0001)`. The separator is NUL, not `:`: a chat id is
`<channelId>:<chatNo>` and nothing keeps `:` out of a channel id, so with `:` the range for message
`x:12` would also hold `x:12:7`'s entries. `loadChatMedia` walks `chat_media_index` backwards below
`cursorNo`, keeps the whole message the `limit` lands in, looks one entry further to learn whether a
next page exists, and re-sorts each message by `idx` (the reverse walk hands them the other way).
`countChatMedia` is one key-only `count` per kind.

**The message search shards** live in the same store too: `{ key, type: 'chatsearch', cid, uid,
channel_id, packed }`, one per room and block of 50 chat numbers, keyed `chatsearch:<cid>:<uid>:<channelId>`

- NUL + the block in ten digits (`u` for unsent rows). `packed` is one string holding, per message, the
  chat id, `createdAt`, `chatNo` and lower-cased content (U+0002 between fields, U+0001 between messages,
  both turned into spaces in the text) — one value to clone instead of a map of small arrays. They exist because a search's cost in IndexedDB follows the number of records it
  clones, not their size: 100,000 rows took 1.0–1.3 s in WebKit, the 2,000 shards holding the same text
  117 ms ([ADR-0448](../../docs/adr/0448-the-web-message-search-reads-packed-per-room-text-shards.md)). The
  chat adapter keeps them in the transaction that writes the rows: `writeBatch` sets the written rows'
  entries (`mergeSearchShards`) and, before a row is replaced or deleted, drops its entry from the block it
  was in (`dropSearchEntries`), unless the same batch writes it back there; a row written back with the same
  text, `createdAt` and block leaves the shard untouched. Merges on one shard in one batch apply in order to
  one copy. Clearing a room or a scope deletes its shards; cap eviction deletes the blocks
  it emptied and trims the one it cut through. No index and no version is added: shards sit in
  `type_cid_uid` like any record.

`IndexedDBDatabase` reopens itself on `close` (the browser forced it shut) and on `versionchange`
(another tab is upgrading). Both log, because silently they looked like an unrelated burst of cache
errors.

An open that fails is not kept for the rest of the page either. The first call that finds the failed
open starts a new one; calls that arrive while it is out share its answer, so a burst of calls spends
one attempt, and only a call made after that open also failed starts the next. An `open` that throws
at once counts the same as one that fails later. After three failed opens in a row it stops trying,
because by then the browser is refusing IndexedDB for good (storage disabled, a private mode without
it), and every call rejects with the last error; a successful open starts the count again. The
constructor's open is the first of the three, so a page gets one open and two retries. The stop lasts
for the page: only a reload tries again. Each
failure logs `web cache failed to open` with its `attempt` number, so the admin logs show whether a
retry ever recovered.

**Chat paging** is delegated to `ChatQueryExecutor`, the one `IndexedDbQueryExecutor` that exists. A
page is a reverse cursor walk (`direction: 'prev'`) over the pagination index, bounded above by
`cursorNo`. Unsent rows carry `chat_no: 0` (`UNSENT_CHAT_NO`) and therefore sort **lowest**, so in a
channel with more than a page of committed messages they fall off the end and never render — no
"failed to send" marker, no retry button. `includeUnsent` opts into a second read of the `[0, 1)`
range to pull them back. The two reads are issued **in parallel**, not sequentially: whether the page
truncated the unsent rows cannot be known before the page arrives, and the test for it cannot tell
"truncated" from "none exist", so the second read would go out on most calls anyway. Fired together,
its latency hides behind the first. Only `apps/desktop-web`'s `useChats` opts in today.

**The channel cap** (`maxChatsPerChannel`) is per-adapter and off by default. Over the cap, the oldest
rows in a channel are evicted down to it. The boundary is computed as an **absolute index key** —
`findNewestKeyBeyond` skips the newest N and returns the key after them — rather than by counting and
then re-reading, because a concurrent delete between those two steps would shift a count-derived
boundary upward and take still-visible messages with it. Unsent rows are excluded from the evictable
range entirely.

`QuotaExceededError` is recovered once, and only when there is something to evict: the adapter
enforces the caps and retries the write. With no cap configured there is no room to make, so the error
is logged and rethrown — the write is lost. Today only `apps/desktop-web` sets a cap (1000), which
means the plain-browser and native-WebView paths have no safety net here.

## The native store

`NativeDBAdapter` sends thirteen message types, listed in `OPERATION_BY_MESSAGE`: `SaveCacheData`,
`SaveAllCacheData`, `FetchCacheData`, `FetchManyCacheData`, `FetchAllCacheData`, `FetchLastChatsData`,
`DeleteCacheData`, `DeleteAllCacheData`, `ClearCacheData`, `ClearCacheDataByChannel`, and the three room
media index messages: the reads `FetchChatMediaCacheData` and `CountChatMediaCacheData`, and the fill
`SaveChatMediaCacheData`.

**The bridge is whatever answers a request.** The adapter and `NativeGlobalSearchSource` take a
`CacheBridgeClient` — the `request` method of `@chatic/bridge-*`' client and nothing else, rejecting
when the answer is `success: false`. A page passes its WebView client. A runtime inside the phone app
passes one that answers the same messages in its own process, through the handlers the WebView's are
built from, so the same adapter reaches the same SQLite from either side of the bridge.

Every one of them goes through a single `send()`, which is where the elapsed time is recorded — add a
new operation and the instrumentation follows for free, call `bridge.request` directly and it does
not. The timing is taken in a `finally`, so failures count too: a timeout is the slowest call there
is, and dropping it makes the distribution look better than it is.

**Reads share flight.** `sendRead` keys the pending promise by `stableHash(message)`, so two callers
issuing a byte-identical payload at the same moment get one round trip. This is not a cache — the
entry is deleted the moment the promise settles, and failures are shared too. It is needed
independently of observer grouping because different logical keys often produce the same physical
query: the `cacheReadList` of `user`, `channel`, `profile` and `place` reads the whole table with a
bare `loadAll()` and filters in JS, so two subscribers with different observer keys emit byte-identical
requests. Writes are never shared; folding two writes would tell the second caller its write
landed when it did not.

**Read many with `loadMany`.** The base implementation calls `load` per id, which on the bridge is N
round trips — merging a 50-message page once cost 51. `loadMany` folds it into one
`FetchManyCacheData`. **It guarantees neither the length nor the order of its result**; missing ids are
simply absent. Re-index by id (`BaseLocalDataSource.indexById`). Pairing by position shifts every item
after the first cache miss onto a stranger's row.

**No version fallbacks.** Every phone shell the web still runs in (app 0.30.0 and later) answers
`FetchManyCacheData`, `FetchLastChatsData` and `ClearCacheDataByChannel`, so a failure of any of
them is rethrown rather than hidden behind a slower path — a fallback would double the round trips
and bury the cause. The one exception is `loadLastPerChannel`: whenever it fails, the right answer is
the caller's per-channel windowed read, so it answers `null` for that read and tries again next time.
A delete is never answered that way; `clearByChannelId` rethrows, because a delete that did not happen
must not look as if it did.

**The room media index messages are the one version check.** A shell built before the index has no
handlers for them, and the web ships ahead of the app. So the adapter takes a `handlesMessage` check
(`NativeDBAdapterOptions`) — the shell must handle all three — and asks it on every
`canQueryChatMedia`, `loadChatMedia`, `countChatMedia` and `saveChatMediaEntries` — never once at construction, because a page's check answers from the handshake
reply, which can land after the adapter exists. A page passes runtime-web's
`isCacheMessageHandledBy` over the report it recorded (the shell's `supportedWebMessages`); a runtime inside the phone app
passes `() => true`, being the shell that answers. Without the check, or while it says no, nothing is
sent and the reads answer `null`; so does an `items: null` / `counts: null` reply or a bridge failure.
`@chatic/data-*` answers `null` from plain rows. A fill that was not written throws instead (never sent,
`success: false`, a bridge failure), so the room is not marked filled.

**Instrumentation.** `nativeCacheMetrics` keeps per-`(operation, type)` count, total and max, plus a
running op count. A single call over 50ms logs a warning, throttled to one line per key per 3s — the
throttle is not cosmetic: native logs travel over the same bridge, so under congestion every call
crosses the threshold and the instrumentation would amplify the stall it is measuring. A cumulative
summary lands every 100 operations, so frequency is visible even when nothing is slow. Cumulative
totals live in module state, which means `NativeCacheMetricsSource` instances all read the same
numbers and any `reset()` is global.

## Global cache search

Both implementations satisfy `IGlobalCacheSearchSource` with two methods. `search` is cross-cloud;
`resolveContext` fills in the channel, site, join and last-chat rows a result needs around it.

- `IndexedDbGlobalSearchSource` reads channels and sites from `type_cid_uid` — the exact
  `[type, cid, uid]` key when the query names a cloud, every cloud otherwise. Messages are found through
  the search shards of each scope: matching entries are candidates, and only the rows they name are
  loaded and matched again, so a stale entry costs a read and never a wrong result. Before trusting a
  scope's shards it compares the scope's chat row `count` with the entries in its shards; fewer entries
  means rows were cached without shards (before they existed, or by an older bundle), and that search
  scans the rows as before while filling the missing entries in the background. The fill hands
  `writeBatch` row keys (`fillSearchRows`) and each row is read again in the transaction that indexes
  it, as `applyChatMediaFill` does, so a row deleted since the scan is skipped and a newer entry is kept
  (`onlyAbsent`). One fill runs per scope and connection, whichever source instance started it. An
  entry whose row is gone is dropped by the search that meets it. Messages come newest first by
  `createdAt`, and `chatLimit` counts only rows the screens show (not `hidden`, not a reaction or edit). `resolveContext` is addressed — exact `[type, cid, uid]` hits per cloud, plus one reverse
  cursor per channel for the newest message.
- `NativeGlobalSearchSource` delegates to the shell: `SearchGlobalCacheData` for search (SQLite
  `LIKE`), `FetchAllCacheData` with an explicit `cid` for context. It costs `3 × clouds + channelRefs`
  round trips, issued in parallel. A failed sub-request contributes an empty list rather than
  rejecting — a missing channel name should degrade one row, not blank the results the user is
  already reading.

Two rules hold in both implementations, and each is checked twice on purpose. A preview never shows an unsent row
(`chat_no`/`chatNo` of 0 is filtered out), because the server has not accepted that message. And a
join row is matched on `userId`, not on the row's `uid`: `uid` is the _cache owner_, and other members'
join rows are cached in my partition too for read receipts — keyed by `channelId` alone the map would
end up holding whichever member was written last, and unread counts would be computed against a
stranger's read cursor.

`GlobalCacheSearchQuery.chatLimit` is optional: the web search screen asks for 200 messages and shows
30, and the native source ignores it (SQLite already answers in time).

`globalCacheSearch.contract.test.ts` runs one fixture set and one expectation table against both
implementations. A semantic change made to one and not the other fails there.

## Contract suite

The `db` port is `DbPort` in [`@chatic/ports`](../contracts/ports/README.md) (`libs/contracts/ports/src/db/`). The
family has two suites. `runChatMediaContractCase` in `@chatic/bridge-messages/testing` holds the chat-media index
cases, run by `indexeddb/src/chatMediaIndex.contract.test.ts` and `sqlite/src/dataSources/chatMediaIndex.contract.test.ts`.
`indexeddb/src/globalCacheSearch.contract.test.ts` (above) runs one global-search expectation table against IndexedDB
and `bridge/`'s `NativeGlobalSearchSource`. `memory/` runs neither: it has no chat-media index and no global search.
`sqlite-op/` and `sqlite-node/` are drivers `sqlite/` runs over.

## Usage

**Do not import this lib.** The entry point is a `CacheStorage` handed to you by `@chatic/runtime`;
the classes here are constructor arguments for one set of ports, not an API.

```ts
// libs/runtime/adapters/web/src/localCache/indexedDbCache.ts — the browser cache
import {
    ChatQueryExecutor,
    IndexedDBAdapter,
    IndexedDBDatabase,
    IndexedDbGlobalSearchSource,
} from '@chatic/db-indexeddb';

export const indexedDbCache = ({ database = sharedIndexedDbDatabase } = {}) => ({
    storage: (type, contextProvider, options) =>
        type === 'chat'
            ? new IndexedDBAdapter(database(), 'chat', contextProvider, {
                  executor: new ChatQueryExecutor(),
                  maxChatsPerChannel: options?.maxChatsPerChannel,
              })
            : new IndexedDBAdapter(database(), type, contextProvider),
    globalSearch: () => new IndexedDbGlobalSearchSource(database()),
});

// libs/runtime/adapters/hybrid-web/src/localCache/shellSqliteCache.ts — the shell's SQLite over the bridge
import { NativeDBAdapter, NativeGlobalSearchSource } from '@chatic/db-bridge';
```

Invited clouds in a plain browser tab are kept by `@chatic/data-*`'s `KeyValueTable` over the storage port's
`tab` store (`libs/runtime/adapters/web/src/localCache/webStorageCache.ts`). `WebStorageAdapter`, the same table over a
DOM `Storage`, has no consumer today.

The `contextProvider` is required, not optional: it is what makes principle 4 work. In production the
provider an adapter receives is a snapshot of one scope — `createCacheStorages` in `@chatic/data-*`
builds one adapter per partition on first use — so "frozen to one cloud" is the intent, not a hazard:
the partition an operation touches is the one it was captured for, not whichever is current.

### Wiring

```text
DataManager                                  @chatic/runtime
  └─ createLocalDataSources()                data/factories/localFactory.ts — over localCachePlatform.ports()
       ├─ route(type)                        once per domain per session — the routing decision, made by the platform
       ├─ storage(type, route, provider)     webLocalCachePorts (an app's cache adapter), @chatic/runtime-hybrid-web:
       │                                     new IndexedDBAdapter(sharedDb, …) | new NativeDBAdapter(webClient, …)
       │                                     | new KeyValueTable(tabStore, …) (invited clouds in a plain tab)
       │    └─ getSharedDatabase()           one IndexedDBDatabase, shared by every web-backed adapter
       ├─ globalSearch()                     IndexedDbGlobalSearchSource | NativeGlobalSearchSource
       └─ metrics()                          NativeCacheMetricsSource
```

Inside the phone app and the Node engine, the runtime's own ports are `nativeLocalCachePorts(client)` from
`@chatic/db-bridge` instead: every `storage()` is `new NativeDBAdapter(client, …)`, search is
`NativeGlobalSearchSource(client)`, and `client` answers the messages in the same process
(`createInProcessCacheClient` over `@chatic/db-sqlite`'s `createCacheMessageHandlers`).

The shared `IndexedDBDatabase` is module state in the **web cache ports**, not in this lib. Moving it here
would break the rule that instance binding happens in one place, and two connections to the same
database is a real failure, not a style question.

Nine domains get a storage: `channel`, `chat`, `invitecloud`, `invite`, `join`, `profile`, `site`,
`user`, `meta`. The chat cap rides along on every call and is ignored by every non-chat type.

## Scenarios

### 1. Reading a page of messages on the web

`ChatLocalDataSource` calls `loadAll({ channelId, limit, cursorNo })`. `IndexedDBAdapter` resolves the
scope, sees an executor configured, and hands off to `ChatQueryExecutor`, which walks
`chat_pagination_index` backwards from `cursorNo`. With `includeUnsent` it also reads `[0, 1)` in
parallel and merges by key. Rows come back as `row.data` — the meta wrapper never leaves the adapter.

### 2. Merging fifty messages on native

The data source reads the existing rows before merging. On native that is one `FetchManyCacheData`,
not fifty `FetchCacheData` — and if two subscribers ask for the same payload at once, one round trip
serves both. Missing ids are absent from the result, so the caller re-indexes by id before pairing.

### 3. The browser refuses a write

`save`/`saveAll` throws `QuotaExceededError`. If this adapter has a channel cap and the write touched
cappable rows, it evicts down to the cap and retries once, logging whether the retry worked — the user
sees nothing, but old messages are gone. With no cap the error is logged and rethrown and the write is
lost, which is the state of every build except `apps/desktop-web`.

### 4. Leaving a room

`ChatLocalDataSource.clearByChannelId` is the one production caller. On native it is a single
`ClearCacheDataByChannel` — one round trip, empty payload. On web it is a range delete on the
pagination index.

### 5. Searching across clouds

`useGlobalCacheSearch` holds an `IGlobalCacheSearchSource` and never learns which one. On native the
search goes to SQLite, because there the shell is the source of truth and the WebView's IndexedDB
holds only the pinned exceptions. The contract test is what keeps the two answers the same.

### 6. Switching clouds, or logging out

Nothing here is rebuilt. `@chatic/data-*` asks its slot for the new scope's adapter, which is built on
first use with a provider fixed to that scope; an operation captured for the old scope keeps the old
adapter, so its late answer still lands where it was asked from. On logout `uid` goes empty, that
scope's adapter has no scope, `getScope()` returns `null`, and every operation is skipped with one
warning per adapter — reads answer empty, writes do nothing, and no ghost partition is created.
`invitecloud` is the exception: it is pinned to a fixed `global`/`global` scope, because an invite link
can be opened before there is a session at all.

## Notes

**TTL metadata is written and never enforced here.** `withCacheMeta` stamps `lastSyncedAt`,
`expiresAt` and `lastAccessedAt` onto every cached item, and `IndexedDBAdapter` additionally stores a
`meta` column on the row. **No adapter checks expiry and none evicts on it.** The only reader of
expiry anywhere is `SyncMetaLocalDataSource`, and it ignores the stored `expiresAt` in favour of
recomputing from `lastSyncedAt` against the current policy. So `expiresAt` today is a record, not a
behaviour — anything that needs TTL enforcement has to build the judgement point first.

**`saveAll` silently drops items with no `id`.** It logs the count, because otherwise the caller is
told the batch saved and one row simply is not there. The items themselves are not logged; they are
domain content.

**A tab table is for rows that must not outlive the tab.** Its one user is the plain-browser
`invitecloud` domain (today through `KeyValueTable`; `WebStorageAdapter` behaves the same), kept in `sessionStorage`: a tab's guest identity lives there, and an invited
cloud is entered on that guest's grant, so a row that outlived the tab would name a cloud nobody left
can enter. Each partition is one key holding every row as one JSON object, read and rewritten whole,
so it only suits a handful of rows with no paging; query options are not interpreted. It announces
writes to no other tab, since a `sessionStorage` area has none. A partition it cannot read (a value
another build wrote in a different shape, or storage refused by the browser) reads as empty and the
next write replaces it, rather than taking the domain's read path down.

**A media write batch aborts as a whole.** A `put` that throws (a value that cannot be cloned) would
otherwise let the requests queued before it commit: the old entries deleted and the new row never
written. If one message appears twice in a batch, the last copy wins, for its entries as for its row.

## How to verify

```bash
npx tsc -b libs/db/indexeddb/tsconfig.json libs/db/bridge/tsconfig.json --force   # libs and tests, via project references
npx nx run-many -t test --projects='@chatic/db-*'   # every family package
```

- Type checking must be `tsc -b`. Inside `libs/db`, `tsc --noEmit` checks zero files and succeeds, so
  passing it proves nothing.
- **`tsconfig.json` references both sub-projects on purpose.** Jest does not type check — the base
  sets `isolatedModules` and ts-jest transpiles — so without the spec reference a mock that has
  drifted from the class it imitates surfaces only as `… is not a function` at runtime, if at all.
  `nx typecheck @chatic/db-indexeddb` builds `./tsconfig.json` with no argument, which is how CI picks
  the specs up.
- `tsconfig.spec.json` must not set `module: "commonjs"`. The base sets `moduleResolution: bundler`,
  which rejects it with TS5095 and makes the config uncompilable. Its `references` must mirror
  `tsconfig.lib.json` exactly, or composite dependencies arrive as unlisted files (TS6307).
- The IndexedDB specs run on `fake-indexeddb/auto` under jsdom, and each of them polyfills
  `structuredClone`, which jsdom does not provide. A failure in only the native half of
  `globalCacheSearch.contract.test.ts` usually means a bridge payload shape changed, not that the
  search logic broke.
- **This lib keeps module state, and a spec that does not clear it leaks into the next one.** The
  metrics totals need `resetNativeCacheMetrics()`.
- A stale `dist`/`out-tsc` produces phantom errors after a directory moves. Force-delete both
  (`rm -rf libs/db/*/dist libs/db/*/out-tsc`) and look again.
- Downstream: the runtime adapters are the direct dependents; through them a changed
  identifier reaches `web` and `desktop-web`. `.github/workflows/verify.yml`
  type checks `@chatic/runtime`, `web` and `desktop-web`.
