# data — the headless data layer

**Headless data layer.** Four packages hold every data surface an app needs — domain models and
mappers, local cache storage and stream emission, outbound calls to the server, and the repository
facade that ties the three together. This folder is the family, not a package: an importer names the
package that holds what it uses.

| Package                     | Folder          | Holds                                                                           | Depends on          |
| --------------------------- | --------------- | ------------------------------------------------------------------------------- | ------------------- |
| `@chatic/data-model`        | `model/`        | domain types, constants, mappers; re-exports the upload types and `DataContext` | no data package     |
| `@chatic/data-api`          | `api/`          | server calls: gateways, socket and HTTP data sources (mini-app data included)   | model               |
| `@chatic/data-local`        | `local/`        | local data sources, the cache ports, the state outbox's machine                 | model               |
| `@chatic/data-repositories` | `repositories/` | the repository facades, the image send, the outbox's join states                | model · api · local |

`api` and `local` do not import each other, and an app names the four packages only in its
`src/config/` declaration; the root lint holds both. A Node consumer that only calls the server takes
`model` and `api`. `@chatic/data-local/testing` hands the in-memory cache storage to the repository tests,
and only to them.

This document covers the **overview and structure** only. The per-layer detail is canonical under
[`docs/`](#documents).

## Purpose

Everything outside a package sees its barrel and nothing else. Imports that reach past one of the four
packages' barrels into internal paths number **zero** — the one exception is
`@chatic/data-local/testing` in the repository tests, which is why this lib can be rearranged with no blast radius outside it. The consumer
count keeps moving, so it is not written down here — only the invariant is checked.

```bash
grep -rnE "@chatic/data(-[a-z]+)?/" --include='*.ts' --include='*.tsx' apps libs | grep -v node_modules
```

This lib **does not own the socket connection's lifecycle.** Connecting, re-authenticating and sync
timing belong to the sync orchestrator in `libs/runtime/core`. When the orchestrator calls a
repository's `refresh*` / `cacheWrite*`, the repository writes the result to local and re-emits it on
the stream. From the repository's side, whether that call came from the UI or from the orchestrator
makes no difference.

## Design principles

1. **Reads always come from a local stream.** The UI subscribes to `observe*` only. Rendering a remote response directly is a contract violation.
2. **Remote is a side-effect command.** Writes and refreshes are explicit method calls, and there is no event bus. The one exception to "the call reaches the server" is a **state write** — a read cursor, a notification setting, a room name: its repository writes it locally, then hands it to the state outbox, which sends it when the cloud's socket can carry it ([docs/outbox/](./docs/outbox/README.md)). The outbox decides only what goes out and how values combine; when it goes out comes from the runtime through a port.
3. **The UI never calls the network directly.** Every data call goes through a repository (ADR-0036).
4. **Remote is the axis; what sits under it is the transport.** `api/` is the opposite side of `local/`, and inside it the split is `socket-` and `http-`.
5. **Capture the context at request time.** A late response must not poison a scope that has since switched. Capturing the scope is the repository's job, and local receives it through `contextOverride` — which decides the storage partition the answer is written to, not only which observers hear about it (ADR-0112).
6. **Server payload, server view and local domain model are not assumed to share a shape.** Where the responsibility boundary differs, the type is separate.
7. **This lib does not choose a cache adapter.** It reads the platform's side as `DbPort` (formerly `LocalCachePorts`, still an alias), declared in `@chatic/ports` and re-exported from `local/src/ports/platform.ts`: where each domain's rows live, the storage for it, the search across clouds and the metrics. Which domain uses IndexedDB, native SQLite or the tab's sessionStorage in a page is `@chatic/runtime-web`'s answer (`resolveCacheBackendFor`); the runtime's assembly asks once per domain per session.
8. **This lib does not import `@chatic/bridge-*`.** Lint refuses the packages, type-only imports included, and `logger` comes from `@chatic/logger`. Repositories and their storage ports have to be able to run in a runtime with no WebView bridge; a storage adapter that does talk to the bridge is handed in through a port by whoever assembles the graph, as principle 7 already has it.
9. **This lib reads no page.** The root lint refuses the page's globals here (`window`, `navigator`, `indexedDB`, `XMLHttpRequest`, …), because the data layer runs in the native process too. The page's own upload, `xhrPut`, lives in `@chatic/runtime-web` as an implementation of `PutPort` (declared in `@chatic/ports`, re-exported here). Unlike session, transport, sync and auth, this lib still compiles with the DOM's types: its IndexedDB port is declared in them (`local/src/ports/indexeddb.ts`), until the IndexedDB assembly moves out of the core.

## Scope

**In** — domain models and mappers, local data sources and the stream engine, the `CacheStorage` port,
socket and HTTP gateway types (`Pick<>`) and their data sources, 14 repository facades, the
`DataContext` contract, the image send sequence (`uploads/`) with its ports and answer guard, and the state
outbox (`outbox/`) with its port, its machine and the state definitions.

**Out** — the socket transport runtime (`@lemoncloud/chatic-sockets-lib`), storage engine
implementations (`@chatic/db-indexeddb`'s `IndexedDBAdapter` and `ChatQueryExecutor`, `@chatic/db-bridge`'s `NativeDBAdapter`), the HTTP
client (`@chatic/http`), sync timing, connection lifecycle and cache routing (`libs/runtime/core`), and
the server-side socket spec.

## Structure

```mermaid
flowchart TD
    classDef repo fill:#e6f7ff,stroke:#91d5ff,stroke-width:2px,color:#003a8c;
    classDef local fill:#f6ffed,stroke:#b7eb8f,stroke-width:2px,color:#135200;
    classDef remote fill:#fff7e6,stroke:#ffd591,stroke-width:2px,color:#873800;
    classDef domain fill:#f9f0ff,stroke:#d3adf7,stroke-width:2px,color:#22075e;
    classDef ext fill:#ffffff,stroke:#d9d9d9,stroke-width:2px,color:#595959,stroke-dasharray: 5 5;

    UI["UI (React hooks)"]:::ext
    Sync["sync orchestrator<br/>libs/runtime/core"]:::ext

    Repo["Repository × 14<br/><i>data facade</i>"]:::repo
    Local["LocalDataSource × 9<br/><i>stores snapshots · emits streams</i>"]:::local
    Remote["SocketDataSource × 12<br/>HttpDataSource × 7"]:::remote
    Domain["domain<br/><i>models · mappers</i>"]:::domain

    DB["@chatic/db-*<br/><i>storage engine</i>"]:::ext
    Sock["chatic-sockets-lib"]:::ext
    Http["@chatic/http"]:::ext

    UI -->|"observe* · write command"| Repo
    Sync -.->|"refresh* · cacheWrite*"| Repo
    Repo --> Local
    Repo --> Remote
    Repo -.->|"view → domain"| Domain
    Local -->|"CacheStorage port"| DB
    Remote -->|"gateway Pick&lt;&gt;"| Sock
    Remote -->|"gateway Pick&lt;&gt;"| Http
```

`local` never calls `remote`. The one thing that joins them is a repository.

### Reads and writes

```mermaid
sequenceDiagram
    participant UI
    participant R as ChatRepository
    participant L as ChatLocalDataSource
    participant S as ChatSocketDataSource

    UI->>L: observeList(query) [via R]
    L-->>UI: local snapshot (emitted once, immediately)

    UI->>R: refreshList(query, options?)
    R->>R: capture scope via getRequestContext()
    R->>S: fetchChat(query)
    S-->>R: ChatView[]
    R->>R: map view → DomainChat
    R-->>UI: options.onFetched() · before the write
    R->>L: cacheWriteMany(items, captured scope)
    L->>L: scheduleListReemit(prefixes) · 50ms debounce
    L-->>UI: re-emits only the affected observers
```

### Directories

```text
libs/core/data/
├── model/src/        domain models + mappers + shared predicates (channelScope.ts — `RELAY_CLOUD_ID`, the home cloud's `'default'`, and `isRelayCloud`, the only place that literal is written in source (ADR-0414) — chat preview, join window, message edit, chat images, attachment kind, the attachment formats the server takes, chatMedia.ts — the media/file split of a message's uploads — mention.ts — the mention a send carries and whether a message calls its reader — chatSender.ts — whether a message came in through the webhook, which draws it as a card and its sender as a bot — pushCloudId.ts — a push's `cid` read as a cloud id, the relay's `'#'` becoming `RELAY_CLOUD_ID` — messageTokens.ts — the message bubble's tokenizer, moved here from apps/web — chatMediaEntries.ts — a message's room media index entries — and chatNotificationEntries.ts — what a row can tell an inbox, with no reader in mind), uploads.ts — the upload ports (re-exported from `@chatic/ports`) and the answers' guard — and context.ts — DataContext, re-exported from `@chatic/ports`
├── api/src/
│   ├── gateways/     socket.ts · http.ts — Pick<> only the capabilities a domain uses
│   ├── socket-data-sources/  12 sources + factory
│   └── http-data-sources/    5 sources + factory
├── local/src/
│   ├── data-sources/ 9 per-domain LocalDataSources + the BaseLocalDataSource stream engine
│   ├── ports/        CacheStorage · indexeddb · metrics · policy · search ports
│   ├── outbox/       the state outbox: ports and the machine, generic over the repository graph
│   ├── testing/      the in-memory cache storage the tests share
│   └── stableHash.ts scope key hash
└── repositories/src/ 13 facades + BaseRepository + scopeGuards + feedCoverage + inviteCacheView
    ├── outbox/       the join states the outbox delivers through the join repository
    └── uploads/      sendImageMessage
```

Two file names hide what they hold: `BaseRepository` lives in `repositories/src/types.ts`, and
`BaseLocalDataSource` lives in `local/src/data-sources/types.ts`. There is no `BaseRepository.ts` to open.

## Usage

There is **one entry point: a repository.** Neither data sources nor gateways are a surface the app
calls — every data call goes through a repository (ADR-0036).

```ts
// UI — obtained through a hook
const { place } = runtime.data.useRuntimeRepositories();

useEffect(() => {
    // Subscribing emits the local snapshot once, immediately. It does not wait for the network.
    return place.observeList(undefined, result => setPlaces(result?.list ?? []), { cid, uid });
}, [place, cid, uid]);

// Writes are explicit commands
await place.updatePlace(placeId, body);

// Outside React — the same repositories, fetched synchronously
await getRepositories().report.uploadLogBatch(body);
```

Three rules hold.

1. **Import types, and pure functions that hold no data of their own** (`DomainChat`, `DataContext`, …; the shared predicates `isInJoinWindow` / `isMessageEdited` / `isMentioningViewer`; `sendImageMessage`, which runs only on the ports its caller binds). Anything that reaches storage or the network is reached through a repository, and paths inside the barrel stay closed.
2. **Read through `observe*` and nothing else.** Rendering what `refresh*` returns breaks principle 1.
3. **`refresh*` and `cache*` belong to the sync orchestrator.** A UI calling them directly can collide with sync timing. Where it is necessary, call them only from a user-event path.

The third argument, `contextOverride`, is for a caller that wants to pin an observer's scope. It binds
the subscription to the target cloud regardless of the provider's commit lag right after a switch.

### Wiring

This lib assembles nothing. Gateway instances, storage engines and sync timing are all decided by
`DataManager` in `libs/runtime/core`.

```text
DataManager
  ├─ createSocketDataSources()   socketFactory      builds gateways
  ├─ createLocalDataSources()    localFactory       storage routing
  ├─ createHttpDataSources()     httpFactory        builds gateways
  └─ createRepositories()        repositoryFactory → createRepositories (this lib)
                                                     ↳ getRepositories() / useRuntimeRepositories()
```

The method catalogue for all 13 domains is in [domains.md](./docs/repositories/domains.md); the
procedure for adding a new server call is in
[docs/remote/](./docs/remote/README.md#adding-a-server-call).

## Scenarios

### 1. Opening a room and reading messages

`useChats` subscribes to `chat.observeList({ channelId, limit })`. Subscribing emits the local snapshot
once — it does not wait for the network. The same hook calls `chat.refreshList`, which requests
`chat.feed`, and the response is **merged** into local (not overwritten). A row the cache already holds
a newer copy of (a later server `updatedAt`) is not written at all — a message's state only moves
forward ([domains.md](./docs/repositories/domains.md#chat)). Once the merge lands, the
list observers **for that channel** re-emit — the re-emit prefix is per channel, so cursor, limit, sort
and keyword variants of the same channel all wake together, as does the `chats-last` catch-all the home
preview uses. The cursor metadata that comes back is input for the next page request only, never a
render source.

### 2. Sending a message

`chat.sendChat` writes an optimistic pending row to local first. That row has not been given a server
number yet, so its `chatNo` is `0`. If the remote call fails it is marked `isFailed`; if it succeeds it
is replaced by the server snapshot.

Once the server has answered, a local store failure no longer fails the send: marking the row failed
would invite a retry, and the retry would send the message a second time. `sendChat` still resolves with
the server's message. What the cache looks like when the store keeps failing is in
[domains.md](./docs/repositories/domains.md#chat).

### 3. The orchestrator pushes channel deltas

`syncChannels(since)` calls `channel.sync({ since })`. `since: 0` is a full sync, `since > 0` is a
delta. The response's `list` holds the channels that changed and `ids` holds every channel id I
currently belong to. The repository writes `list` and stale-removes any channel missing from `ids`. The
next `since` is kept by `syncMeta`.

Channel sync refreshes the channel **list** only. It does not fetch messages. The server ships a
`lastChat$` on each channel, but the mapper **deliberately does not read it** — the last message and its
timestamp belong to the chat cache (ADR-0057, `model/src/mappers.ts`).

### 4. Switching clouds

`DataContextHolder` receives a new `cid`. Repositories do not hold the context; they read the current
value through `DataContextProvider` on every call, so nothing has to be rebuilt. Observers are isolated
by the `stableHash` of the `cid`/`uid` pair, so a changed scope activates a different set of
observers. A place switch does NOT change that scope — see
[docs/local/README.md](./docs/local/README.md#scope-and-cache-slots).

A request still in flight when the switch happens keeps its own scope: its answer is written into the
cloud and account that asked, and wakes that scope's observers, not the new one's. An answer from a
socket that was still bound to the outgoing cloud when the request left is not cached at all where a
repository guards for it — see
[docs/repositories/README.md](./docs/repositories/README.md#context-and-scope).

### 5. Leaving a room and coming back

Leaving does not remove that room's message rows from the cache — the chat sync plan has no `onRemove`,
and the history is kept for lazy-load and offline. But the screen renders the cache, not the server
response. So two mechanisms are needed together (ADR-0067).

- **Display gate** `isInJoinWindow(chat, joinedNo)` — applies the server's own rule (`chatNo > joinedNo`) at the place the cache is read. When `joinedNo` is absent it hides nothing, and when `chatNo` is falsy it lets the row through (so an optimistic send does not disappear).
- **Purge** — fires on two explicit signals only: a successful self-leave, and the removal of my own join row. It is never attached to inference-based cleanup. Deleting chat cannot be undone.

### 6. Sending an image message

The screen hands over picked files. The app writes a pending row first
(`chat.createPendingImageChat`), because the photos take seconds to prepare and upload and the
message has to be on screen meanwhile. Then `sendImageMessage` runs prepare → `upload.start` → PUT →
`upload.complete` → `chat.send`. It runs on ports the app binds: the repository's `startUploads` /
`completeUploads` / `sendPendingImageChat`, the shell's PUT sender, and the image preparer. It
depends on none of them directly, so the retry and failure rules are tested with fakes. Whatever
reached `stored` is sent. When nothing did, the row is marked failed and the same files can be
retried on the same row. A caption is written on the pending row and goes out in the same
`chat.send` as the uploads, so a retry sends it too. The full rules →
[docs/uploads/](./docs/uploads/README.md).

### 7. Reading an HTTP-only domain

Three domains have no subscribable local cache — `report`, `subscription`, and the catalogue read on
`cloud`. They do not write to local. The cache semantics belong to a react-query adapter on the
consumer side.

## Documents

| Folder                                                         | What it covers                                                                                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| [docs/domain/](./docs/domain/README.md)                        | Models, mappers and the shared rules: chat classification, join window, mentions, message text, attachment formats |
| [docs/local/](./docs/local/README.md)                          | Storing, reading and emitting streams. The stream model, scope and cache slots, chat cursors, cache clear          |
| [docs/remote/](./docs/remote/README.md)                        | The contract both outbound axes share. Axis symmetry, how to call and wire, how to add a call, **naming history**  |
| [docs/remote/socket.md](./docs/remote/socket.md)               | The socket axis. 12 gateway mappings, where absence is the contract, routing, client-side request limits           |
| [docs/remote/http.md](./docs/remote/http.md)                   | The HTTP axis. 5 gateway Picks, why it holds no cache, the admin console surface, the report lane                  |
| [docs/repositories/](./docs/repositories/README.md)            | The data facade. Three contracts, context and scope, wiring, cache clear rules, leaving and rejoining              |
| [docs/repositories/domains.md](./docs/repositories/domains.md) | The 13-domain method catalogue (a document you look things up in)                                                  |
| [docs/outbox/](./docs/outbox/README.md)                        | State writes: local first, then the outbox. The machine, the join states, adding a state, the runtime port         |
| [docs/uploads/](./docs/uploads/README.md)                      | Sending images as one message. The sequence, what counts as failure, the answer guard, pending image rows          |

## How to verify

```bash
npx tsc -b libs/core/data/model libs/core/data/api libs/core/data/local libs/core/data/repositories   # each package AND its tests
for p in model api local repositories; do npx jest --config libs/core/data/$p/jest.config.js; done
```

- Type checking must be `tsc -b`. In a package folder, `tsc --noEmit` checks zero files and succeeds.
- **Each package's `tsconfig.json` covers both projects**, because its `references` name `tsconfig.lib.json` and `tsconfig.spec.json`. That matters: the lib config excludes `*.test.ts` and `__mocks__/**`, and jest does not type check at all — the base sets `isolatedModules`, so ts-jest transpiles. Without the spec project a broken test fixture (a mock missing an action, say) surfaces only as `… is not a function` at runtime. `nx typecheck @chatic/data-<package>` runs the same thing, plus every dependency's own typecheck, and all of it is green.
- All 27 data sources have a matching test, and so do all 14 repositories. The commands above are what answer this, not this sentence.
- Downstream check: a changed exported identifier reaches six projects — `apps/web`, `apps/desktop-web`,
  `libs/runtime/core`, `libs/db`, `libs/design-system/chat/core` and `@chatic/mobile`.
  `.github/workflows/verify.yml` type checks every one of them except `apps/desktop-web` and
  `@chatic/mobile`, so those two are the ones to run by hand.
- A stale `dist`/`out-tsc` produces phantom errors. After physically moving a directory, force-delete them with `rm -rf libs/core/data/*/dist dist/out-tsc` and look again.
