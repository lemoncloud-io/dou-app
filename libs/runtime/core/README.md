# @chatic/runtime

**The runtime an app mounts.** It owns the session — tokens, the selected cloud and site, identity —
and derives everything downstream from it: two WebSocket slots and their authentication, the HTTP
client and the credential that signs it, the repository graph and its cache scope, the sync runtimes
that keep those caches current, device-token registration, and the user issue report. It is the
facade the call part of an app reaches: one name, `runtime`, holding nine groups and the host's seven
ports, and beside it the domain's names. It was `@chatic/app-runtime` until the facade took that job.

This package is the **headless** runtime, and all of it: the engine that assembles the core packages
(`src/engine/`), the runtime across a bridge (`src/remote/`), the app API with the facade groups
(`src/api/`) and the runtime declaration an app starts from (`src/declare/`). Each folder imports only
the ones below it — engine ← remote ← api ← declare, held by
[`src/layering.test.ts`](./src/layering.test.ts) ([docs/layers](./docs/layers/README.md#inside-chaticruntime)).
Each folder is an entry of its own: `@chatic/runtime/engine`, `@chatic/runtime/remote`,
`@chatic/runtime/api` and `@chatic/runtime/declare`.

No React, no react-query, no zustand (`layer:runtime`, held by lint).
A React app imports [`@chatic/runtime-react`](../react/README.md) instead, whose `runtime` is this one with
the hook groups added — the hooks and the connection host live there
([ADR-0378](../../../docs/adr/0378-a-react-app-imports-one-runtime-from-runtime-react.md)). A consumer with no
React (a CLI, an MCP server) imports `runtime` from here. The `docs/` below cover both packages; a hook
they name lives under `react/src/`.

This document covers the **overview and structure** only. The per-layer detail is canonical under
[`docs/`](#documents).

## Purpose

Apps see this barrel only through `@chatic/runtime-react`, which re-exports it, and inside that barrel
there is one runtime identifier. Apps import none of its subpaths — the root lint refuses `@chatic/runtime/*` in an app — which is
what lets the inside be rearranged with no blast radius. The subpaths are for the packages built on it:
`@chatic/runtime/testing`, the tests' fake; `@chatic/runtime/engine`, `/remote`, `/api` and `/declare`,
which the two re-export packages hand on; `@chatic/runtime/modules`, the module values the adapters hand
on to a declaration ([modules](./docs/declare/modules.md)); and the group subpaths runtime-react and the
adapters read (below). A subpath names its folder.

```bash
grep -rn "@chatic/runtime/" --include='*.ts' --include='*.tsx' apps | grep -v node_modules
```

Two apps consume it, through `@chatic/runtime-react`, and nothing else does — `apps/web` and
`apps/desktop-web`. The surface itself is locked symbol by symbol by
[`src/public-surface.test.ts`](./src/public-surface.test.ts): every value export of the nine
groups, the seven ports, and the domain values beside `runtime` — a test fails if a group or a port
appears, or a symbol moves between them.

This lib is the **composition root**. It builds and wires; the managers it assembles
live elsewhere and do not leak to apps: the socket and HTTP managers
([`libs/core/transport`](../../core/transport/README.md)), the socket transport and its auth controller
(`@lemoncloud/chatic-sockets-lib`), the data layer ([`libs/core/data`](../../core/data/README.md)), the HTTP
executor ([`libs/foundation/http`](../../foundation/http/README.md)), the storage adapters ([`libs/db`](../../db/README.md)),
the HMAC signer (in [`libs/core/auth`](../../core/auth/docs/socket/signing.md#the-formula)) and the logging core ([`libs/foundation/logger`](../../foundation/logger/README.md)).
[`libs/foundation/config`](../../foundation/config/README.md) is the one exception an app's declaration part touches directly — it
builds config's ports, which `startRuntime` hands to `config.init()` before this lib boots; the call part
reads and writes settings through `runtime.settings`.

## The facade

An app has two parts. The **declaration part** — its `src/config/` and its entry point — imports
`@chatic/runtime-web` or `@chatic/runtime-mobile`, names an adapter per port, publishes the host's
ports and starts the runtime. The **call part** — every screen, hook and feature module — imports
`@chatic/runtime-react` and nothing below it (UI kits, the bridges' logger and tools aside). That package
holds hooks, components and re-exports only. The lint holding that line (`no-restricted-imports` in the root `eslint.config.mjs`) is generated for every
`layer:app` project with a `src/config/`. A `platform:mobile` app is the native host: its own adapter and cache engine (`@chatic/runtime-mobile`,
`@chatic/db-sqlite`, `@chatic/db-sqlite-op`) stay open to its call part until its runtime and storage wiring moves
into `src/config/`. The files that still import a closed package are listed with their reason in
[`tools/eslint-rules/app-call-part-allowlist.js`](../../../tools/eslint-rules/README.md#app-call-part-allow-list). The facade groups here re-export only; the logic sits
beside them in [`src/api/`](./docs/api/README.md) (the commands and reads through the engine), in the
engine, or in the core packages. [`src/api/facade.test.ts`](./src/api/facade.test.ts) and its twin in
`react/src/` hold that line by reading the source: every group barrel is made of `export … from`
statements and nothing else, and no file in this package is a hook or a component.

Two files in `src/api/`, `report/reportIssue.ts` and `session/pageDevice.ts`, answer from the platform: the page's
address, whether a shell bridge is there, the shell's platform and the user agent. The platform adapter
hands that in — `@chatic/runtime-web`'s `startRuntime` calls `providePlatform(webPlatform)` from
`@chatic/runtime/api/platform` before it starts the declared runtime — so this package reads no DOM and no
bridge. Before the hand-in `reportIssue` rejects, naming the missed step, and `pairingClientOf` reads the
transport port's device.

`@chatic/runtime-react` re-exports each group through this package's subpaths (`@chatic/runtime/api/session`,
`/api/boot`, `/api/connection`, `/api/domain`, `/api/data`, `/api/sync`, `/api/push`, `/api/settings`, `/api/facade`) and adds its
hooks beside them, so a name keeps one symbol in both packages. Those subpaths and `/api/platform` are for
runtime-react and the adapters; an app's lint refuses `@chatic/runtime` and every subpath.

What the facade hands out, beside the groups that were always here:

| Name                                                                                             | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `runtime.settings`                                                                               | The config facade under its own method names — `get`, `snapshot`, `snapshotAll`, `overriddenSnapshots`, `set`, `clear`, `subscribe`, `isInitialized` — plus `useConfigValue`, `CONFIG_UNLOCK_KEY`, `encodeValue` and `storageKeyFor`. Each call goes to the process's one `config` when it is made, so a value written through `config` reads back here and a test that mocks `@chatic/config` still reaches these. `init` stays with the entry point. |
| `runtime.checkout`, `media`, `files`, `links`, `appShell`, `signIn`, `diagnostics`               | The host's ports as the entry point published them — the very objects `host.ports.<port>` holds. They are `src/api/host/`'s live bindings: a read sees the published port, and a read before the publish throws, naming the missed step. Read one where it is used, never at module scope, and only in an app that publishes them — a browser-only app publishes none, and nothing in this package reads them.                                         |
| `runtime.ports()`                                                                                | Every host port, as the same published objects; the only way to read a port added after those seven                                                                                                                                                                                                                                                                                                                                                    |
| `runtime.push.kind`, `notifications`, `deviceToken`, `tokenRenewal`, `localBanner`, `cloudMarks` | The push port's fields, one by one beside the push hooks the group already held: `kind` is `'shell'`, `'browser'` or `'headless'` (the node host) and `undefined` until the publish; each member is what the app does for push, `null` where it does none of it, and throws on use until the publish.                                                                                                                                                  |
| the domain's names                                                                               | The shapes `@chatic/data-*` returns and the pure helpers over them (`RELAY_CLOUD_ID`, `isInJoinWindow`, `isCloudDm`, …), plus the settings' types, flat beside `runtime`. [`src/api/domain.ts`](./src/api/domain.ts) names each one: a name added to `@chatic/data-*` reaches apps only when it is written there.                                                                                                                                      |

### Testing against it

`@chatic/runtime/testing` is the one fake a test needs, for jest and vitest alike. An app's test takes
`@chatic/runtime-react/testing` instead — the same fake built over runtime-react's facade with
`fakeRuntimeOf`, so the hook groups are in it — and mocks `@chatic/runtime-react`, the module the app
imports:

- `fakeRuntimeModule(overrides)` is what a mock factory for the runtime module returns. Each group starts
  as the real one with the test's members laid on top, so a test names only what it replaces, and the
  domain's names stay real. A group or a port may be given as a getter, read on every access, for a test
  that flips an answer between cases. A port that is read only through `runtime.ports()` goes under
  `ports: { <port>: … }`; any other name there is refused. A port the test does not name reads the published one, or a
  browser's while nothing is published.
- `publishTestHostPorts(overrides)` publishes a browser's ports with the test's on top into the real
  holder, for a test that leaves the module real; `resetTestHostPorts()` forgets them.
- `browserMedia()`, `browserFiles()`, `browserLinks()`, `browserAppShell()`, `browserSignIn()`,
  `browserDiagnostics()` and `browserPush()` are a browser tab's value of each port that carries members
  — what the page does on its own, every app-only member `null` — for a test that lays the members it
  watches on top of one.
- `runHostPortsContract(ports)` checks a whole set of host ports the way `startRuntime` publishes it and
  returns `{ expected, actual }`: every port in `HOST_PORT_NAMES` and no other; every member a browser
  tab's ports carry also there; no member `undefined` at any depth (absent is `null`); every port but
  checkout answering a `HostKind`, with an `os` only behind `'shell'`; and a known checkout kind. It runs on
  the test host here, on the node host, on `apps/web`'s web-hybrid declaration with every port on the
  shell and every port on the page, on its web-browser declaration, and on `apps/desktop-web` in a tab and
  behind the desktop shell.

```ts
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: { useRuntimeRepositories: () => repositories },
        signIn: { providerSignIn: { providers: ['google'], credential: jest.fn() } },
    })
);
```

The fake imports the facade's own files, never the package entry: the entry is what the test mocks, so
a factory that loaded it would load itself. A jest config whose catch-all maps `@chatic/<name>` to
`libs/<name>/src/index.ts` needs a line for the subpath before the catch-all, as `apps/web`'s has.

## Design principles

1. **Session state has one home and one writer, and that writer is passive.** The store lives in [`@chatic/session`](../../core/session/README.md), the package below this one; it stores and announces and knows nothing about sockets, data, HTTP or the use cases here. The package graph refuses the reverse edge, and that package's eslint config bans the rest inside `store/**`, with exactly one exempt file.
2. **Every engine has one creation point.** `getSocketManager()` · `getSyncManager()` · `getHttpManager()` · `getDataRuntime()`. A second `new` for any of them is a bug. The socket and HTTP ones live in [`@chatic/transport`](../../core/transport/README.md) and the sync one in [`@chatic/sync`](../../core/sync/README.md), the packages below this one.
3. **Nothing here calls a refresh endpoint, and nothing here builds an `auth.update` packet.** The SDK's auth controller owns both. Two tests walk this package's source and every package cut from it, and fail on the string: [`refreshAbsence.test.ts`](./src/refreshAbsence.test.ts) and [`authUpdateAbsence.test.ts`](./src/authUpdateAbsence.test.ts). Path-based lint was tried first and died silently when the symbols moved.
4. **Every server call is a repository call.** Gateway instances are known only inside `data/` and `@chatic/transport`'s `http/`; even the login and token-exchange use cases in `@chatic/auth` go through `AuthRepository` (ADR-0036). The one exception is the relay account's profile: account screens read and write it on the relay slot whichever cloud is active, through the session commands `runtime.session.fetchAccountProfile` / `updateAccountProfile` (the relay `user` gateway they use is built in the engine's session commands), because a repository's cache is read under the live scope and would not read a relay row back while a cloud is on screen (apps/web/docs/feature/place/relay-default-place-scoping.md §6).
5. **The three scope views are never collapsed.** `selected` flips optimistically, `bound` is observed from the live socket, `committed` follows the token. Their disagreement _is_ optimistic cloud switching; merging them brings back cross-cloud cache poisoning.
6. **One truth table answers "is this slot authenticated".** `deriveAuthStatus` is a pure function of six signals, and any file that recombines the sources itself is a regression (ADR-0076).
7. **A store write emits a typed signal, and one use case is one fan-out.** Every writer emits its `SessionSignalKind`; a use case wraps itself in `sessionSignal.batch()` so subscribers never observe a half-applied switch.
8. **relay refreshes, a cloud re-issues — and that asymmetry is two classes, not a comment.** A relay token has no parent, so its only renewal is the socket's own refresh; a cloud token is minted from the relay identity, so it is re-issued. `ICredentialRenewer` has one implementation for relay and one instance per cloud, addressed by slot (`credentialRenewers.forSlot`).
9. **Boot is an explicit call.** The entry point starts the runtime from its app's declaration (`await startRuntime(declaration)`, from `@chatic/runtime-web` or `@chatic/runtime-mobile`), which runs the engine's `createRuntime` and hands the engine to `initAppRuntime(engine)`. The call is in the entry point — the wiring used to happen as an import side effect, where it was invisible there and a tree-shake could move or drop it.
10. **Only interfaces and domain types cross a boundary.** Contracts are `I*` interfaces, implementations are classes taking their dependencies as constructor arguments, and an implementation class never leaves its assembly point.
11. **File kind decides file placement, and two tests check it.** Hooks live in their module's `hooks/` ([`hookPlacement.test.ts`](../react/src/hookPlacement.test.ts), which checks exported `use*` declarations, not just filenames); types live in `types.ts` with **zero value exports** — the three here, and those of the packages below, whose barrels re-export theirs wholesale, so a value put there would leak onto them. Value constants go in `constants.ts`, pure helpers in `utils/`.
12. **There are no value import cycles.** [`importCycleAbsence.test.ts`](./src/importCycleAbsence.test.ts) re-measures the tree on every run rather than trusting a lint path.

## Scope

**In** — the assembly and the engine (the session and connection controllers, the credential guards, the
repository graph and cache-storage routing, the offline chat outbox, device-token registration), the runtime
across a bridge, the commands and reads an app calls through the engine, the host ports, the user issue
report and the log-batch upload, the runtime declaration, and the boot call that wires them. The hooks
over all of it are `@chatic/runtime-react`'s.

**Out** — the session's state: the three stores, their signal, the derived contexts and the scope
([`libs/core/session`](../../core/session/README.md)); the socket manager and its slots, and the HTTP manager
and its routes ([`libs/core/transport`](../../core/transport/README.md)); the sync manager, the app's sync plans and
the receive loops that keep the clouds off screen current ([`libs/core/sync`](../../core/sync/README.md)); which socket slots exist
(relay, the committed cloud, and a background slot per other joined cloud) and the binders that keep them
([docs/engine/connection](./docs/engine/connection.md)); the
login/logout/switch use cases, device pairing, socket authentication wiring and credential renewal
([`libs/core/auth`](../../core/auth/README.md)); the socket transport and its `AuthController`
(`@lemoncloud/chatic-sockets-lib`); repositories, data sources and mappers
([`libs/core/data`](../../core/data/README.md)); the HTTP executor, retry and error classification
([`libs/foundation/http`](../../foundation/http/README.md)); IndexedDB, native SQLite and Web Storage adapters
([`libs/db`](../../db/README.md)); the HMAC signature itself ([`libs/core/auth`](../../core/auth/docs/socket/signing.md#the-formula)); the log entry
contract and its uploader ([`libs/foundation/logger`](../../foundation/logger/README.md)); the settings registry
([`libs/foundation/config`](../../foundation/config/README.md)); and everything a screen does with any of it.

## Structure

```mermaid
flowchart TD
    classDef root fill:#f9f0ff,stroke:#d3adf7,stroke-width:2px,color:#22075e;
    classDef sess fill:#e6f7ff,stroke:#91d5ff,stroke-width:2px,color:#003a8c;
    classDef eng fill:#f6ffed,stroke:#b7eb8f,stroke-width:2px,color:#135200;
    classDef ext fill:#ffffff,stroke:#d9d9d9,stroke-width:2px,color:#595959,stroke-dasharray: 5 5;

    App["apps/*"]:::ext
    Init["engine/ · createRuntime<br/><i>the boot wiring; returns the engine initAppRuntime takes</i>"]:::root
    Host["connection/<br/><i>RuntimeConnectionHost → the engine's connection controller</i>"]:::root

    Hooks["session/hooks<br/><i>readers · actions · guards</i>"]:::sess
    View["engine/ · engine.session<br/><i>the session as screens read it, no token</i>"]:::root
    Auth["@chatic/auth<br/><i>login · sign · renew · expiry · pairing</i>"]:::sess
    Store["@chatic/session · store<br/><i>relay · cloud · identity · signal</i>"]:::sess
    Scope["@chatic/session · scope<br/><i>ActiveScope — selected · bound · committed</i>"]:::sess

    SM["@chatic/transport · SocketManager<br/><i>relay + cloud slots</i>"]:::eng
    SyncM["@chatic/sync · SyncManager<br/><i>slot runtimes · target registry</i>"]:::eng
    HM["@chatic/transport · HttpManager<br/><i>route endpoints · staleness port</i>"]:::eng
    DM["DataManager<br/><i>3 data-source bundles → repositories</i>"]:::eng

    SDK["chatic-sockets-lib<br/><i>ClientSocketV2 · AuthController</i>"]:::ext
    Data["@chatic/data-*"]:::ext
    Http["@chatic/http"]:::ext

    App --> Init
    App --> Host
    App --> Hooks
    Host --> SM
    Host --> Auth
    Hooks --> Auth
    Hooks -->|"readers"| View
    View --> Store
    Auth --> Store
    Auth -->|"repository"| DM
    Scope --> Store
    Scope -.->|"getBoundCid"| SM
    Store -.->|"signal"| View
    View -.->|"snapshot"| Hooks
    SM --> SDK
    SyncM --> SM
    DM --> Scope
    DM --> SM
    DM --> HM
    DM --> Data
    HM --> Http
    HM -.->|"CredentialStalenessPort"| Auth
```

Three rules the arrows cannot draw. **The store is a leaf** — every arrow touching it points in.
**The status path only reads** — `deriveAuthStatus` and `ActiveScope` observe the store and the
socket and write to neither. And **the HTTP half reaches no further than the store**:
[`http/factory.ts`](../../core/transport/src/http/factory.ts) (the staleness port) and `http/transport.ts`
(the relay token the signer reads per request) are the only files under `@chatic/transport`'s
`http/` that import the session, and they import `@chatic/session` alone, which is what lets `@chatic/auth` and `data/` both depend on
HTTP without closing a cycle.

### Layers

This package is the top of a stack of packages, cut out of it one layer at a time (ADR-0253). Each
imports only the ones below it, and the package graph refuses the reverse:

| Package                                               | Holds                                                                                                                                                | Imports            |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| [`@chatic/session`](../../core/session/README.md)     | the session's state: three stores, their signal, the contexts, the scope                                                                             | —                  |
| [`@chatic/transport`](../../core/transport/README.md) | the socket manager and its slots, the HTTP manager                                                                                                   | session            |
| [`@chatic/sync`](../../core/sync/README.md)           | the sync manager, its plans, the background receive                                                                                                  | session, transport |
| [`@chatic/auth`](../../core/auth/README.md)           | the session use cases, pairing, socket authentication and renewal                                                                                    | session, transport |
| `@chatic/runtime`                                     | the assembly and the repository graph over the platform's ports, the runtime across a bridge, the `runtime` facade with no hook, and the declaration | all of the above   |
| `@chatic/runtime-react`                               | every hook and component, over this package's groups                                                                                                 | all of the above   |

Sync and auth sit side by side: each one's eslint config refuses the other. Every `hooks/` folder is
runtime-react's, because hooks are React; `api/utils/` here is one app-layer helper. Inside this
package the four folders keep a direction of their own, engine ← remote ← api ← declare
([docs/layers](./docs/layers/README.md#inside-chaticruntime)).

The direction is also a tag: the four packages and `@chatic/data-*` are `layer:core-lib`, this one is
`layer:runtime` (an allow-list, and no React, `@tanstack/*` or zustand), runtime-react is `layer:binding`,
and `@nx/enforce-module-boundaries` refuses a core package that reaches up — or imports React — and
either package importing a platform adapter such as `@chatic/runtime-web`. The tags
are in [docs/layers](./docs/layers/README.md#between-packages).

The repository graph is assembled in `engine/data/`, above the two packages that read it. So it is **handed
down at boot** instead of imported: `createRuntime()` gives `@chatic/auth`'s `authRepositorySource` an
accessor for the `AuthRepository`, and `@chatic/sync`'s `syncDataGraph` one for the scoped graphs. Both
are read on every call — the graph is still built lazily — and both throw a message naming
`createRuntime()` when nothing was handed in.

### Booting one slot

```mermaid
sequenceDiagram
    participant App as apps/* entry
    participant Host as RuntimeConnectionHost
    participant C as connection controller (engine/)
    participant B as SocketBinder
    participant M as SocketManager
    participant A as client.auth (SDK)
    participant S as @chatic/session

    App->>App: logging wiring
    App->>App: startRuntime(declaration) — config.init · host ports · initAppRuntime(engine)
    App->>Host: mount
    Host->>Host: session.initialize() — gate the subtree until isReady()
    Host->>C: startSockets() — once the gate opens
    C->>C: deriveSocketSlots — relay, cloud and background slots
    C->>B: apply(slots, delegate) — again on every slot signal, once per burst
    B->>M: bootstrapSocketConnection({ manager, config, delegate })
    M->>A: ensure(config) — slot keyed by config.cid, attaches AUTH_OPTIONS
    B->>A: subscribe onAuthState · onTokenRefresh
    B->>M: setActiveSlot(cloud key or null) — after every bind, before any teardown
    B->>A: register({ token, authId, sign }) then stop() — gate closed
    B->>M: connect(slot)
    M-->>B: device.save:ok (from the slot's sync runtime)
    B->>A: start() — the gate opens, auth.update fires
    A-->>B: onTokenRefresh(view)
    B->>S: commitRefreshedToken(slot, view)
```

The gate is the part that is easy to get wrong: the backend cannot process `auth.update` until a
device is registered on that connection, and the SDK sends both on the same `connected` event with
`auth.update` first. Details in [auth docs/socket/](../../core/auth/docs/socket/README.md).

### Directories

```text
libs/runtime/core/src/
├── index.ts          public barrel — one export, `runtime`, and the domain names
├── layering.test.ts  the four folders' direction, engine ← remote ← api ← declare
├── testing/          the tests' fake (`@chatic/runtime/testing`)
├── engine/           the assembly (`createRuntime`), `RuntimeEngine`, the session and connection
│                     controllers, the credential guards, push registration, the repository graph — docs/engine/
├── remote/           the runtime across a bridge: the contract, the handshake, errors, the shell's host,
│                     the page's mirror engine — docs/remote/
├── api/              what an app calls — docs/api/
│   ├── facade.ts     the groups, assembled from group barrels
│   ├── boot.ts       the `boot` group's barrel; it has no module of its own
│   ├── platform.ts   what the platform adapter hands in (`providePlatform`)
│   ├── init.ts       hands the engine to the default instance (`initAppRuntime`)
│   ├── host/         the host ports' holder and live bindings
│   ├── connection/   the `connection` group and the sockets through the engine
│   ├── session/      the `session` group, the reads and commands through the engine, and this device's
│   │                 pairing name (`pageDevice.ts`); the use cases are @chatic/auth
│   ├── sync/         the `sync` group and the sync engine as the app drives it; the managers stay in their own packages
│   ├── data/         the `data` group and the repositories through the engine; the graph itself is engine/'s
│   ├── settings/     the `settings` group and the config facade's reads and writes
│   ├── push/         the `push` group
│   ├── report/       `reportIssue` over the handed-in origin, and the `report` group
│   ├── diagnostics/  the issue report payload and the log-batch upload
│   └── utils/        1 file — isNativeApp
├── declare/          the runtime declaration: defineRuntime · resolvePorts · startRuntime — docs/declare/
└── modules/          `@chatic/runtime/modules` — the module values and presets, and their Node boot test
                      — docs/declare/modules.md

libs/runtime/react/src/   @chatic/runtime-react — the same groups, each re-exporting this package's and adding
├── connection/       the host and 8 hooks
├── session/hooks/    readers, actions, guards, pairing
├── socket/sync/      the sync registration hooks
├── data/hooks/       the repository and send hooks
└── push/hooks/       the hook that starts the engine's `PushRegistration`
```

runtime-react keeps the hooks, the hosts and the shell's injected device
ids; what only a page can answer (the host profile, the page's address and user agent) is handed in by
the platform adapter. Its hooks take the core's types and constants through `@chatic/runtime/api`
and `@chatic/runtime/declare`.

Names that are not where a filename suggests. `ISocketManager`, `SlotKey`, `SocketKind`, `SocketState` and
`ScopedSocketClient` all live in `@chatic/transport`'s
[`socket/types.ts`](../../core/transport/src/socket/types.ts) — there is no `ISocketManager.ts`. `SocketSessionDelegate` and `ReauthDelegate` live in `@chatic/auth`'s
[`socket/types.ts`](../../core/auth/src/socket/types.ts); `IDataManager` and `CacheAssemblyOptions` in
[`engine/data/types.ts`](./src/engine/data/types.ts); `ISyncManager` in `@chatic/sync`'s
[`types.ts`](../../core/sync/src/types.ts). The `boot` group is a **file**,
`api/boot.ts`, not a directory — booting is not one of the runtime's parts, so the logic stays in whichever module owns
each piece. `engine/config/` and `api/utils/` have no `index.ts` at all: they are not facade groups
and in-package callers reach them by concrete path.

## Usage

One boot call and one component. Everything else is a hook.

```ts
// apps/*/src/main.tsx — once, before render. `declaration` is the app's own (`defineRuntime`, in its
// src/config/), naming an adapter per port; see docs/declare/.
import { startRuntime } from '@chatic/runtime-web';

await startRuntime(declaration); // builds the ports and hands the engine to the hooks
```

The start ends in `runtime.boot.initAppRuntime`, which puts the engine in the default instance, so nothing below the entry point
knows how the engine was built. Which
adapter fills each port is the app's choice, not this package's or an adapter package's (ADR-0343):
the declaration is the one file that names them, and the rest of the app reaches the runtime only
through `runtime`.

```tsx
import { runtime } from '@chatic/runtime-react';

export const App = () => (
    // The host starts the connection controller, which derives the slots and owns the auth delegate.
    // An app passes only children.
    <runtime.connection.RuntimeConnectionHost>
        <MainLayout />
    </runtime.connection.RuntimeConnectionHost>
);
```

```tsx
const ChannelList = () => {
    const blur = runtime.settings.useConfigValue<boolean>('ui.blur');
    const canSignInWithApple = runtime.signIn.providerSignIn?.providers.includes('apple') ?? false;
    const { selectedCloudId } = runtime.session.useSessionSelection();
    const { channel } = runtime.data.useRuntimeRepositories();
    const { isConnected, isVerified } = runtime.connection.useRuntimeSocketState();
    runtime.sync.useChannelSync(channelId); // keeps this channel live while mounted
};
```

Four rules hold.

1. **Import one identifier.** `runtime`, then pick a group (the domain's names beside it are types and pure helpers, not the runtime). The groups are not importable on their own, and that is deliberate: `data` is already a local in 23 consumer files, `session` in 17, `sync` in 9, so `const { data } = useQuery()` would shadow the group and stop the file compiling. There is no flat alias lane either — selling a symbol under two names guarantees one of them rots.
2. **A group is a job, not a folder.** `session.authFailureReaction` lives in `@chatic/transport`, `session.isRefusedForEndedPairing` in `@chatic/auth`, `push.useRegisterDeviceTokenMutation` in `data/hooks/`. Each group's own barrel names every symbol it sells, so the barrel is the catalogue.
3. **Read values with hooks; control lifecycle by mounting.** `RuntimeAuthHost` is the same host with background guest login switched off — for a console that must not silently acquire a session. It is a second named export rather than a prop so a forgotten argument cannot hand a console a guest.
4. **Store writers are not on the surface.** Reading `getGlobalSessionContext()` is fine; there is no `setSessionAuthenticated` to call. Driving the session is the runtime's own job.

### Wiring

```text
apps/*/src/main.tsx
  ├─ resolveStorageStores()               @chatic/runtime-hybrid-web — every store the app keeps state in, chosen once (apps/web, apps/desktop-web)
  ├─ logging + bridge wiring              the log hub must have listeners before anything logs
  ├─ startRuntime(declaration)            @chatic/runtime-web — the app's src/config/ declaration; runs every step below through initAppRuntime
  ├─ config.init(declaration.config)      @chatic/config — first, this lib reads it lazily
  ├─ host.publish(ports)                  the host's ports, before anything renders
  ├─ storage adapter                      in a shell that keeps a vault: prepareSecretStorage loads it, moves web copies in
  ├─ the engine's ports, from the declaration's adapters (and its signedOutKeyPrefixes?, data?)
  │    = createRuntime (src/engine/createRuntime.ts) ↓ ten steps, in this order; returns the engine
  │    ├─ sessionStores.configure()       the stores behind the session's secret and plain ports — required
  │    │  runtimeStores.configure()       … and the runtime's own device store (the cursor watermark) — required
  │    │  transportPlatform.configure()   the online signal, the device and the socket factory — required
  │    │  authPlatform.configure()        the address and the way home at logout — required
  │    │  localCachePlatform.configure()  where the cache's rows live — required
  │    │  foregroundPlatform.configure()  whether the app is in front of the user — required
  │    ├─ dropLemonLeftovers()            the lemon bundle older builds left in web storage
  │    ├─ signedOutAppKeys.register()     the key prefixes the app's domains say a sign-out takes
  │    ├─ logoutStorageSweeper.sweep()    honors ?logout=1, drops the signed-out account's keys
  │    ├─ applyPendingSyncCursorReset()   a cache clear on the last page retires every saved sync cursor
  │    ├─ configureSessionStore()         env → relay endpoint RESOLVERS (functions, not values)
  │    ├─ credentialRecovery.register()   HTTP recovery → the relay renewer
  │    ├─ configureDataRuntime(config)    app cache/repository policy, only if passed
  │    ├─ authRepositorySource.provide()  the repository graph, handed down to auth
  │    │  syncDataGraph.provide()         … and to sync (accessors — nothing is built yet)
  │    └─ attachConfigStateLog()          one boot line naming every overridden setting
  ├─ initAppRuntime(engine)               hands the React surface the engine it starts its work from
  └─ render
       └─ <RuntimeConnectionHost>
            ├─ useHostControllers()       the engine's session + connection controllers, one each per host
            ├─ session.initialize()       gate: renders null until session.isReady()
            ├─ session.startGuestKeepAlive()  guest login when no session exists (RuntimeConnectionHost only)
            ├─ connection.startBackground()  on mount: background clouds' tokens + receive loops
            └─ <ConnectionSockets>        once ready: controller.startSockets() — getSyncManager(),
                                          then derive the slots, SocketBinder + SocketReauthBinder
```

Nothing in `createRuntime` touches the network. Endpoints are injected as **functions**, so a
deeplink override captured after boot still applies, and the transport is built on first use. The
call is idempotent (a second one warns), and it must sit between two boundaries: **after** the app's
logging wiring, because it logs; **before** anything that can read the session, because
`relayStore.getBackend()` throws rather than guessing when its resolvers are missing — a loud
failure that names `createRuntime()` beats a request going out with an empty host. A hook or host that
asks for the engine before `initAppRuntime(engine)` throws the same way, and so does a test that renders
one: it hands over an engine first — `initAppRuntime(coreEngine)` from `src/engine/engine.ts`, or a
fake one whose members are `jest.fn` when the point is what the surface asks the engine for. Anything
that reads the session reads `engine.session`, so a fake engine carries a session view: `fakeSessionView()`
from `src/engine/testing/sessionView.ts`, as `initAppRuntime({ ...coreEngine, session })`, with
`session.set(...)` to change it. Anything that changes the session runs `engine.commands`, so a test of it
passes `fakeSessionCommands({ ... })` from `src/engine/testing/sessionCommands.ts` as `commands`,
with only the commands it expects — any other rejects, naming itself. runtime-react's tests name
these files by a path inside the engine entry (`@chatic/runtime/engine/testing/sessionView`), which
`tsconfig.base.json` and their jest config map into `src/engine/`; outside a test, lint keeps the engine
to its entry.

Most of the steps delegate to the module that owns the thing being configured. Credential
recovery does not, because it owns nothing: it joins the HTTP registry to the socket renewers, and
the registry imports nothing at runtime precisely so the two sides never meet. Handing the repository
graph down is the same kind of wiring — the graph sits above the layers that read it ([Layers](#layers)).
A wiring with no owner belongs to the composition root.

**Every wiring call is in `createRuntime` (`libs/runtime/core/src/engine/createRuntime.ts`), and lint holds
it there.** Each of the calls above that hands a
package something — `sessionStores.configure`, `runtimeStores.configure`, `signedOutAppKeys.register`,
`configureSessionStore`, `credentialRecovery.register`, `transportPlatform.configure`, `authPlatform.configure`,
`localCachePlatform.configure`, `foregroundPlatform.configure`, `configureDataRuntime`,
`authRepositorySource.provide`, `syncDataGraph.provide` — replaces what the last call set. A second call
site is therefore not a harmless repeat: whichever runs later silently undoes the boot, and nothing
in the assembly would show it. `@nx/workspace-runtime-wiring-call` reports any of them outside that file;
tests are exempt, since they wire packages on purpose. For the same reason the `boot` group has no
setter that swaps the session's stores after boot — it would be a wiring call any file could make
through `runtime.boot`. What an app sets up for itself before the runtime (`configurePerfTraces`, the
storage adapter, the log context) and the reaction it registers through
`runtime.session.authFailureReaction` are the app's own choices and not in the catalogue.

**Choosing the stores.** `resolveStorageStores()` (`@chatic/runtime-hybrid-web`) is the one place an app's storage
stores are chosen and built — the storage counterpart of the web cache's `resolveCacheBackendFor`. It reads
three facts once (in a shell, whether the shell listed `nativeSecure`, and the tab's late-vault mark)
and returns the session's `secret`/`plain`, the vault when there is one, and the `device`/`tab` stores
everything else writes through. `plain` follows the session (localStorage in a shell, sessionStorage
in a browser); `device` is localStorage everywhere, because a draft or a recent emoji has always
outlived the tab. The entry point hands the result out and constructs nothing itself.

## Scenarios

### 1. Cold boot as a guest

`createRuntime` injects the endpoint resolvers and registers credential recovery; no network. The
host waits on its session controller's `initialize()`, which blocks the subtree until the session is
initialized — it reads the stored session's existence, it does not refresh it. With no relay token,
the controller's guest keep-alive runs one device-based guest login (a `Coalescer` keeps an edge that
arrives mid-attempt from firing a second). The token commits, `SocketBinder` boots the relay slot, and the slot reaches
`verified` once `device.save:ok` opens the gate and `auth.update` is acknowledged.

### 2. Waking up with a lapsed relay credential

The app calls `recoverSocketsOnResume()` on its own foreground signal. Only slots where
`needsSocketKick(status)` holds get kicked — a slot that looks `verified` (or `stale`) is not recycled outright,
because churning a warm connection costs more than it fixes. It is sent one ping instead, and
recycled only if that goes unanswered for 3 s: a half-open connection keeps reading verified after
a suspension ([auth § Waking a wedged socket](../../core/auth/docs/socket/README.md#waking-a-wedged-socket)). When the relay socket re-verifies,
`RelayCredentialGuard` (which `useSessionStalenessGuard` starts) evaluates on that rising edge; a `stale` status runs
`credentialRenewers.relay.renew()`, which is the SDK's own `auth.refresh()`. The refreshed view
comes back through `onTokenRefresh`, is merged so that `identityToken`, `identityPoolId` and the
credential bundle survive, and lands in the store. **There is no HTTP fallback**: with no socket,
`renew()` returns `false` and the caller's job is to get a socket back.

### 3. Switching cloud

`cloudSession.switchTo(cloudId)` flips the selected cid and clears the selected site immediately, so
cid-scoped cache observers re-subscribe to the target at once. The token exchange
(`delegate-cloud` then `exchange-token`) runs, and the commits happen inside one
`sessionSignal.batch()` — subscribers see one notification, not eight, and a failed switch's token
commits roll back inside the batch so they are never observed at all. The selected cid's flip and
its rollback are seen, by the cache observers above: a read one of them started for the target and
abandoned on the rollback is dropped in `@chatic/data-*`, not delivered
([the stream model](../../core/data/docs/local/README.md#the-stream-model)).
`committed` moves only on success; `bound` says where the socket actually is. The committed cid is the cloud slot's key, so the commit hands
`SocketBinder` a different slot, not a changed one. When the target already holds a background slot
— every cloud the account belongs to does, up to five — the switch commits the tokens that slot
registered with instead of exchanging new ones, and the reconcile pass only moves the pointer: the
log reads `active moved`, nothing reconnects, and the cloud just left stays up as a background slot.
Its receive loop takes over from the app's own sync as the pointer leaves it, and the target's loop
stops as the pointer arrives: the target's list and cursor are already in its partition, so the app's
first delta there continues from where the loop left off ([libs/core/sync](../../core/sync/README.md#background-receive)).
A target without one is bound fresh, the pointer moves, and a left cloud that is not kept is torn
down — `slot bound` → `active moved` → `slot torn down`. The relay slot is untouched throughout.

### 4. A guest signs in

The relay token is replaced but `url|deviceId|wssType` is unchanged, so `SocketBinder` does not
reboot. `SocketReauthBinder` sees the slot's `identityToken` change and calls
`reauthenticateActiveSocket`. If the SDK already holds that exact token the call is a no-op — that
guard is what stops the SDK's own refresh writeback from looping back as a re-authentication.
Otherwise it fires `auth.logout()` to revoke the old backend session, forces the verified flag down,
and re-registers, which is how the SDK re-sends `auth.update` on a live connection.

### 5. A screen opens a room

`useChatSync(channelId)` registers a sync target by ref-count and primes the room in one call:
the cache's highest `chatNo` becomes the plan's baseline through `updateLocalSnapshot`, and only a
cold cache fetches a first page — through `fetchRoomFeed`, which joins the fetch the tap that opened
the room may already have started (`prefetchRoomFeed`), so an entry sends one request. The target belongs to the cloud selected when it registers and runs
on that cloud's slot; a switch re-registers it under the next cloud, and the previous one leaves
through the grace window. Live messages then arrive as `chat.sync` pushes and land in the
same cache by idempotent `chatNo` merge. Unmounting disposes the ref; the last dispose stops the
target after a 30-second grace, so a route change and back does not restart it.

### 6. The session is over

Two ways, and only one is reversible. A user logout calls `logoutSession()`, which notifies both
slots' sockets with `auth.logout()` and then tears the local session down and redirects with
`?logout=1` — the flag the next document's `createRuntime` reads to sweep the storage. The other is
terminal: the SDK exhausts `maxFailures` and reports `expired`, and
`RelayCredentialRenewer.onTerminalExpiry()` waits through two 30-second confirmation rounds — while
offline it does not judge at all — before logging out, because `expired` also means "three failures
on a dying link". A backend-revoked session skips all of that: nothing the client holds can
un-revoke it, so it is detected by its error message and ends the session immediately.

## Documents

| Folder                                                                        | What it covers                                                                                                                                                    |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/session/](./docs/session/README.md)                                     | The React surface over the session: readers, actions, the two credential guards, the pairing hooks                                                                |
| [docs/connection/](./docs/connection/README.md)                               | The host that starts the engine's connection controller, and the connection-state hooks — the controller is [docs/engine/connection](./docs/engine/connection.md) |
| [docs/sync/](./docs/sync/README.md)                                           | The registration hooks a screen mounts — `useChatSync` and its two siblings — and chat prime                                                                      |
| [docs/data/](./docs/data/README.md)                                           | The hooks over the repository graph — the graph itself is [docs/engine/data](./docs/engine/data.md)                                                               |
| [runtime-hybrid-web docs/cache/](../adapters/hybrid-web/docs/cache/README.md) | Which storage a cache type lands in, and the contract-version negotiation that keeps a web deploy ahead of the app from voiding it                                |
| [docs/push/](./docs/push/README.md)                                           | The hook that starts device-token registration — the policy is [docs/engine/push](./docs/engine/push.md)                                                          |
| [docs/layers/](./docs/layers/README.md)                                       | The tags between packages, and the four folders' direction inside this one                                                                                        |
| [docs/engine/](./docs/engine/README.md)                                       | The assembly, the engine, and the graph, connection, session and push policy beneath the hooks                                                                    |
| [docs/remote/](./docs/remote/README.md)                                       | The runtime across the bridge: who owns the session each launch, the contract version, the messages, errors                                                       |
| [docs/api/](./docs/api/README.md)                                             | The engine handover, the host ports, settings, and the commands and reads an app calls                                                                            |
| [docs/declare/](./docs/declare/README.md)                                     | The runtime declaration, how a port's adapter is resolved, and the start                                                                                          |
| [docs/declare/modules](./docs/declare/modules.md)                             | The modules a runtime is built from, the three presets, and where a missing port or module is caught                                                              |

The socket manager and the HTTP manager are documented with `@chatic/transport`:
[transport docs/socket/](../../core/transport/docs/socket/README.md) and [transport docs/http/](../../core/transport/docs/http/README.md).
The sync manager, its plans and the background receive are documented with
[`@chatic/sync`](../../core/sync/README.md); the use cases, pairing and staying authenticated on every socket
with [`@chatic/auth`](../../core/auth/README.md).

## How to verify

```bash
npx tsc -b libs/runtime/core/tsconfig.json         # every project tsconfig.json references
npx jest --config libs/runtime/core/jest.config.js # 81 test files
cd libs/runtime/core && npx eslint src             # flat config — run it from this directory
```

- Type checking must be `tsc -b`. Inside `libs/runtime/core`, `tsconfig.json` is a solution file (`files: []`, `include: []`), so `tsc --noEmit` checks zero files and exits 0. `tsc -b tsconfig.json` builds what that file references — the lib project, the spec project, and `tsconfig.neutral.json`, the four folders with no DOM and no Node types. `tsc -b tsconfig.lib.json` checks only the lib.
- Jest does not type check: the base sets `isolatedModules`, so ts-jest transpiles. A fixture that has drifted from the type it imitates surfaces as `… is not a function` at runtime unless the spec project is checked too.
- A test of this package that mocks a module of its own names it by a relative path. One that mocks a module of `@chatic/session`, `@chatic/transport`, `@chatic/sync` or `@chatic/auth` names the concrete file (`@chatic/<package>/<path>`), not the barrel, and imports that file's other symbols by the same path. Mocking the barrel leaves the package's own internal imports on the real file. Production code takes the barrels alone, and eslint keeps it that way.
- Jest runs in the `node` environment, as the engine's and the app API's tests always did; a test whose fixtures play a page names `tools/jest/jsdom-environment.js` in a docblock, which provides the `TextEncoder`/`TextDecoder` the socket library touches at import (ADR-0371). Jest stubs `@chatic/assets` with a recursive proxy; no test asserts on image URLs. `uuid`, which ships ESM only, is transformed rather than passed through.
- Seven tests are gates rather than unit tests, and they fail for reasons a reviewer will not expect: `public-surface.test.ts`, one per package (the headless groups with no hook; runtime-react's symbols, their groups, the ports and the domain values, each headless name the very same value), `facade.test.ts`, one per package (barrels hold re-exports only; runtime-react's other files are hooks or components), `layering.test.ts` (engine ← remote ← api ← declare), `refreshAbsence.test.ts` and `authUpdateAbsence.test.ts` (they walk this package's source and the packages cut from it for a string), `importCycleAbsence.test.ts` (it rebuilds the import graph of each), and `hookPlacement.test.ts` (every exported `use*` sits in a `hooks/` folder).
- Do not run `yarn install` in a worktree. Node resolution walks up to the parent repo's `node_modules`, so the binaries are already reachable; installing here rewrites `apps/mobile/ios/Podfile.lock` and a leftover symlink poisons the parent on the next install.
- `.github/workflows/verify.yml` runs `lint`, `typecheck` and `test` for this project on every pull request, so a red gate here is a red CI.
- Downstream: a changed barrel symbol reaches `apps/web`, `apps/desktop-web` and `libs/core/data`. That workflow type checks all of them.
- A stale `dist`/`out-tsc` produces phantom errors after a directory moves — downstream projects read a lib's emitted `.d.ts`, not its source, and `tsc -b` does not delete orphans. `rm -rf libs/runtime/core/dist libs/runtime/core/out-tsc` and look again. For the same reason, an app "type error" right after a barrel change is usually an unbuilt lib: build the lib first, then re-run the app alone.
