# @chatic/db-sqlite-node

**The Node engine's SQLite file, opened with Node's built-in `node:sqlite`.** It hands
[`@chatic/db-sqlite`](../sqlite/README.md) a driver on a file path, so the phone's schema runs in a Node
process with no native addon
([ADR-0438](../../../docs/adr/0438-the-node-engine-keeps-its-db-in-a-sqlite-file-in-the-profile.md)).

Tags: `layer:adapter` · `platform:node` · `formfactor:any`.

| Export                              | Does                                                                        |
| ----------------------------------- | --------------------------------------------------------------------------- |
| `openNodeSqlite(path)`              | a `SqliteDriver` on `path`: created with mode 0600, WAL, `busy_timeout` 5 s |
| `openSqliteDatabase(logger, path)`  | a migrated `SqliteDatabase` on that file                                    |
| `SQLITE_FILE_NAME`                  | `dou.sqlite`, the phone's name                                              |
| `toNodeSqliteValue(value)`          | the value bound for a `SqlScalar`                                           |
| `filterSqliteExperimentalWarning()` | drops Node's SQLite `ExperimentalWarning`, and no other warning; idempotent |

- **One call at a time.** `node:sqlite` is synchronous but `transaction(fn)` awaits `fn`. Every call waits
  for the one before it, so a query made while a transaction is open runs after it instead of inside it.
  Inside `fn`, use the executor it is given: a call on the driver itself would wait for the transaction.
- **Transactions take the write lock first** (`BEGIN IMMEDIATE`), so a second process on the same file
  waits out the busy timeout instead of failing at its first write. `executeBatch` is one transaction.
- **Values.** `node:sqlite` refuses a `boolean` and `undefined`, and stores a bare `ArrayBuffer` as NULL
  without an error. The driver binds `true`/`false` as 1/0, `undefined` as NULL and wraps an `ArrayBuffer`
  in a `Uint8Array`. Blobs read back as `Uint8Array`.
- **Which statements return rows.** A statement that starts with a write keyword (`INSERT`, `UPDATE`,
  `DELETE`, `REPLACE`, `CREATE`, …) and has no `RETURNING` reports `rowsAffected` and `insertId`; any other
  is read for rows, so a misread write still runs.
- **Node 22.13 or later**, where `node:sqlite` needs no flag (CI and the single executable build with 22.15.1). The module is loaded with `process.getBuiltinModule`, which works from a CommonJS
  bundle and ES modules alike. Without it, opening throws `ERR_NODE_SQLITE_UNAVAILABLE`.
- `close()` waits for queued calls, then closes the file.
