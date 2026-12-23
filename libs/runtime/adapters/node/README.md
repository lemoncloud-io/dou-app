# @chatic/runtime-node

**The Node adapter: the headless runtime in a Node process.** A command-line tool, a local MCP server or a
small service runs the same session, sockets, sync and data layer as the apps, with no browser and no
shell. This package holds the ports that are true of a Node process — a socket opened by Node's own
`WebSocket` with the handshake header the relay checks, a process that is always in the foreground — and
hands them on as adapters a runtime declaration plugs in, beside the storage, db and host families it
assembles ([ADR-0375](../../../../docs/adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md)). It is the Node counterpart of
[`@chatic/runtime-web`](../web/README.md) and [`@chatic/runtime-mobile`](../mobile/README.md).

Tags: `layer:adapter` · `platform:node` · `formfactor:any`. No DOM, React or React Native: every
project here compiles against `lib: ["es2022"]` and Node's types only, and the `platform:node` lint
constraint bans the UI frameworks.

```ts
import {
    authNode,
    cacheSqlite,
    defineRuntime,
    foregroundNode,
    headlessModules,
    hostNode,
    nodeHostFacts,
    startRuntime,
    storageFile,
    transportNode,
} from '@chatic/runtime-node';

const started = await startRuntime(
    defineRuntime({
        name: 'dou-cli',
        facts: nodeHostFacts({ userAgent }),
        modules: headlessModules(),
        ports: {
            storage: { default: storageFile(directory) },
            transport: { default: transportNode() },
            auth: { default: authNode() },
            db: { default: cacheSqlite(directory) },
            foreground: { default: foregroundNode },
        },
        host: hostNode({ writeLine }), // stdout by default; pass stderr when stdout is a protocol stream
        config: { env }, // the app's ConfigRuntimePorts
    })
);
```

The caller names its config ports (`@chatic/config`): no library picks a Node process's stage or
endpoints for it. `src/nodeBoot.test.ts` boots the `headless` preset this way in Jest's Node
environment.

| Export                                                            | Does                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nodeTransportPorts({ userAgent, deviceName?, os?, WebSocket? })` | the transport port: always online, `appPlatform: 'node'`, sockets from Node 22's global `WebSocket` (or the one passed) with `User-Agent` set. With `deviceName` it also reports `os` (default `process.platform`), so the socket and the pairing request name the device `deviceName` (the `dou` CLI sends `<computer name> · DoU CLI`) on the platform `os` names, instead of an unknown device |
| `nodeForegroundPorts()`                                           | the foreground port: always foreground, never changes                                                                                                                                                                                                                                                                                                                                             |
| `nodeAuthPorts({ search?, leaveToHome? })`                        | the auth port: no address bar, so `currentSearch` is `search` (empty) and `leaveToHome` does nothing unless given one, which receives the query as `URLSearchParams`                                                                                                                                                                                                                              |
| `nodeHostFacts({ userAgent, deviceName? })`                       | the declaration's facts: a frozen `{ platform: 'node', userAgent, deviceName? }`; `transportNode` passes `deviceName` on                                                                                                                                                                                                                                                                          |
| `defineRuntime`, `startRuntime`, module values                    | `@chatic/runtime`'s, handed on so a Node entry imports one package                                                                                                                                                                                                                                                                                                                                |

### The adapters

| Export                                | Id                    | Builds                                                                                           |
| ------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| `transportNode(options?)`             | `transport.node`      | `nodeTransportPorts`, the user agent from the facts                                              |
| `foregroundNode`                      | `foreground.node`     | `nodeForegroundPorts()`                                                                          |
| `authNode(options?)`                  | `auth.node`           | `nodeAuthPorts(options)`                                                                         |
| `storageFile(directory)`              | `storage.file`        | [`@chatic/storage-file`](../../../storage/file/README.md): one JSON file per role in `directory` |
| `storageMemory`                       | `storage.memory`      | [`@chatic/storage-memory`](../../../storage/memory/README.md): gone when the process ends        |
| `storageShellVault(vault, directory)` | `storage.shell-vault` | a session kept in a shell's device vault: see below                                              |
| `cacheSqlite(directory, open?)`       | `db.sqlite`           | the db port on `directory/dou.sqlite`, and `close()`: see below                                  |
| `cacheMemory`                         | `db.memory`           | [`@chatic/db-memory`](../../../db/memory/README.md): the db port, gone when the process ends     |
| `hostNode(options?)`                  | `<port>.node`         | the eight host ports from [`@chatic/host-node`](../../../host/node/README.md)                    |

## The db in a file

`cacheSqlite(directory)` keeps the db port in `<directory>/dou.sqlite`
([ADR-0438](../../../../docs/adr/0438-the-node-engine-keeps-its-db-in-a-sqlite-file-in-the-profile.md)).
It is the phone's assembly with another driver: [`@chatic/db-sqlite-node`](../../../db/sqlite-node/README.md)
opens the file, `createSqliteCacheServices` and `createCacheMessageHandlers` from
[`@chatic/db-sqlite`](../../../db/sqlite/README.md) answer the cache messages, and `createInProcessCacheClient`
and `nativeLocalCachePorts` from [`@chatic/db-bridge`](../../../db/bridge/README.md) make the port, with no
bridge in between.

| Export                                         | Does                                                                        |
| ---------------------------------------------- | --------------------------------------------------------------------------- |
| `openSqliteDb(directory, { open?, logger? })`  | `{ ports, close }`: the port and its connection; `open`, `logger` for tests |
| `sqliteDbPorts(directory, { open?, logger? })` | `openSqliteDb(...).ports`, for a caller that never closes                   |
| `sqliteDbFile(directory)`                      | `<directory>/dou.sqlite`                                                    |
| `SQLITE_DB_UNAVAILABLE_TAG`                    | `db.sqlite_unavailable`, the warning logged when the file does not open     |
| `SQLITE_DB_LATE_CALL_TAG`                      | `db.sqlite_late_call`, the debug line for a cache call after the close      |

- **A file that does not open** (no `node:sqlite`, an unwritable folder) leaves the process on
  `memoryDbPorts()`, with one warning that carries the path and the error code only.
- **The rows stay.** A sign-out keeps the file, as on the phone; rows are keyed by cloud and user.
- **Two processes on one profile** share the file: WAL and a busy timeout let a one-off command run beside
  `serve`.
- `node:sqlite` is synchronous, so a long batch write holds the event loop for its length.
- **Closing is the adapter's, not the port's.** `DbPort` has no close and the runtime no stop, so
  `cacheSqlite(directory).close()` closes every database the adapter opened, and whoever declared the
  adapter calls it when the engine goes (`apps/cli`'s `Booted.stop`). The close waits for the calls already
  queued, so their writes land and the WAL is checkpointed. A cache call that arrives after it gets the
  answer a failed query gets (no rows, a save that did not happen) and logs at debug, not error.
  `cacheMemory` has no `close`; the phone and the web keep their own lifetimes.

## A session in a shell's vault

A Node process that a desktop shell starts can hold the session the shell's page kept, instead of a session of its own (`apps/cli`'s Electron engine). `storageShellVault(vault, directory)` makes `vault`, a store over the shell's device vault, the secret store, and the plain store a split one (`vaultSessionPlain(vault, rest)`): the `SESSION_KEYS.plain` keys (device id, selected cloud, the guest id and the rest) are read from and written to the vault, every other key to `plain.json` in `directory`. The device store is `device.json` there and the tab store is memory.

`judgeShellVault(read)` tells, from the vault's first read, whether the process may take that session: `vault-unavailable` when the vault could not be read, `vault-reset` when it was emptied because it did not decrypt, `not-moved` when the page has not moved its plain session keys into it yet (no `chatic-plain-session-in-vault`), `no-session` when there is no relay token; `null` takes it. `readShellVaultDeviceId(vault)` reads the device id the vault holds without making one.

A sign-out in that process keeps `SIGN_OUT_KEEPS` (the device id) and `chatic-plain-session-in-vault`: `storageShellVault` hands the runtime `vaultKeepingDevice(vault)`, whose `clear()` clears `vault` — so the shell sees a clear and drops its backup — and sets those keys back, and which passes everything else to `vault`. A sign-out the page makes keeps the device id in its plain store, so the device stays the same device after the engine's; and the kept mark makes the page's next settle reconcile, so the removals reach the page instead of its stale copies being moved back into the vault.

This package may name `@chatic/session` (its `eslint.config.mjs` opens it, as runtime-web's does) for the session key names only.

## Holding the session for a page

A Node process can hold the session for a page in another process, the way the phone app holds it for its page: the page asks with the runtime bridge requests and the process answers them from its runtime. The `dou` engine does this for the desktop app's DoU window ([`apps/cli` MCP](../../../../apps/cli/docs/mcp/README.md)).

| Export                                         | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createNodeRuntimeHost(options?)`              | the host: `attach(engine)` follows the engine's session, `holdsSession()` is true while the engine is signed in, the device guest the desktop app starts as included, and `start()` hands the engine out only then, waiting for a sign-in when there is none yet (a late start). `endSession(params)` is what `authNode({ leaveToHome })` is given, so it receives the runtime's home query as `URLSearchParams`; `onSessionEnded` and `onHoldChange` tell listeners |
| `createRuntimeHold()`                          | the hold flag with listeners, the phone app's own                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `createNodeRuntimeBridge({ host, send })`      | answers `RuntimeHello`, `RuntimeCall`, `RuntimeSubscribe` and `RuntimeUnsubscribe` with `createRuntimeBridgeHost` over `host.start()`, `FetchSessionOwner` as `native`, and refuses `SetSessionOwner` and `SetDefaultSessionOwner` with `NOT_ALLOWED`; replies are the page's envelopes                                                                                                                                                                              |
| `createRuntimeBridgeHost`, `RUNTIME_CONTRACTS` | `@chatic/runtime/remote`'s, handed on                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Limits

- **Signing in.** A Node process signs in by device pairing: `pairNode` in [`@chatic/host-node`](../../../host/node/README.md) requests a pairing and ends it for both a relay and a cloud approval, and the session lands in the `storageFile` directory. Nothing approves a pairing from Node, and there is no provider or OAuth sign-in. [`apps/cli`](../../../../apps/cli/README.md) is the caller (`dou pair`).
- **Reporting an issue.** `startRuntime` here is `@chatic/runtime`'s own, with no platform handed in, so
  `runtime.report.reportIssue` rejects; a Node reporter is a later step.
- **Waking after sleep.** The process is always online and in the foreground, so no online or visible
  event ever fires; after the machine sleeps, the sockets recover from their close events and the
  credential guards' timers alone.
- **The db needs Node 22.13.** `cacheSqlite` runs on memory in an older Node, such as Electron 33's Node 20,
  and `cacheMemory` forgets everything when the process ends.
- **One process per directory.** `storage.file` reads its files once and writes them whole; two processes
  on one directory overwrite each other.
