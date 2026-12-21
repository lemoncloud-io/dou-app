# ADR-0438: The Node engine keeps its db in a SQLite file in the profile

> Status: Accepted · Decided: 2026-12-21 · Implemented: `feat/node-engine-sqlite-db`
> · Scope: `libs/db/sqlite-node`, `libs/db/sqlite`, `libs/db/bridge`, `@chatic/runtime-node`, `apps/cli`

## Context

The `dou` engine (the CLI, the `dou` bundled in DoU Studio, the engines the MCP hub starts) ran its db port
on `cacheMemory`. Every restart started from an empty cache, so the room list and the latest messages waited
for the server after each `serve`. The phone already keeps the same data in a SQLite file through
[`@chatic/db-sqlite`](../../libs/db/sqlite/README.md), which takes its driver from outside
([ADR-0375](./0375-platform-implementations-live-in-libs-as-families-of-one-port.md)).

`dou` ships as a Node single executable application, which cannot carry a native addon such as
`better-sqlite3`. Node 22 has `node:sqlite` built in; it opens without a flag in a single executable built
with Node 22.15.1, the version CI builds with, and prints an `ExperimentalWarning` on first load.

## Decision

**The Node engine opens `<profile>/node/dou.sqlite` with `node:sqlite` and runs the phone's schema and
cache services on it.**

- **One file per profile.** `cacheSqlite(directory)` (`db.sqlite`) in `@chatic/runtime-node` opens
  `dou.sqlite` in the profile's `node/` folder beside the session files. `apps/cli`'s boot uses it by
  default and takes another db adapter through `NodeBootDeps.db`, so tests stay on `cacheMemory`.
- **The built-in driver.** [`@chatic/db-sqlite-node`](../../libs/db/sqlite-node/README.md) implements
  `SqliteDriver` on `node:sqlite`. No native addon becomes a runtime dependency.
- **The phone's schema, unchanged.** The migrations, data sources and cache services are
  `@chatic/db-sqlite`'s. The cache message handlers and the in-process client moved out of the phone app
  into `@chatic/db-sqlite` and `@chatic/db-bridge`, and `nativeLocalCachePorts` into `@chatic/db-bridge`, so
  the phone and Node answer the cache messages and build the db port with the same code. Node builds the
  data sources with `createSqliteCacheServices`; the phone's provider still builds its own.
- **Two processes may share a file.** Every CLI command boots a runtime on its profile, so a one-off command
  can open the file while `serve` runs. The file is in WAL mode with a busy timeout, and writes take the lock
  at `BEGIN IMMEDIATE`. The file is created with mode 0600.
- **A database that does not open is not fatal.** When the file or the driver cannot be opened, the engine
  runs on memory and logs the path and the error code. A failed migration is logged and queries still run,
  as on the phone.
- **Only the SQLite warning is dropped.** The driver filters the `ExperimentalWarning` whose message names
  SQLite before it loads `node:sqlite`; other warnings still print.
- **Sign-out keeps the file.** As on the phone, a sign-out or an account switch leaves `dou.sqlite` and its
  rows; every row is keyed by cloud and user, so another account never reads them.
- **The engine that opened the file closes it.** `DbPort` stays without a close; `cacheSqlite` returns an
  adapter with `close()`, and `apps/cli`'s `Booted.stop` calls it, so one process can boot and stop the
  engine many times without keeping connections. A cache call after the close is answered as a failed query.
- **The Electron engine stays on memory.** Electron 33's Node is 20 and has no `node:sqlite`; its engine
  passes `cacheMemory` explicitly.

## Consequences

- A restarted engine reads its rooms and recent messages before the server answers.
- `node:sqlite` is synchronous: a long batch write holds the event loop, and so the sockets, for its length.
- Upgrading the Node that builds `dou` means opening `node:sqlite` in the new single executable again.
- A schema change is a new migration step in `@chatic/db-sqlite`, shared by the phone and Node.
- Clearing the Node cache is deleting the file; there is no command for it yet.
