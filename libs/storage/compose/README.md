# @chatic/storage-compose

**The `KeyValueStore` contract and the stores that wrap another store.** Every member of the `storage/*`
family implements `KeyValueStore`; this package re-exports it from `@chatic/ports`, and holds the wrappers that change how a
store behaves without being a medium of their own ([ADR-0375](../../../docs/adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md)).

Tags: `layer:foundation` · `platform:any` · `formfactor:any`. It imports nothing from the workspace but the contract's types (`@chatic/ports`).

| Export                | Does                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| `KeyValueStore`       | `get` · `set` · `remove` · `clear` · `keys`, synchronous                                               |
| `StoreName`           | `webLocal` · `webSession` · `memory` · `nativeSecure` — the media a web page chooses between           |
| `TolerantStore`       | a failed read is absent, a failed write a no-op — for convenience state                                |
| `SwitchableStore`     | forwards to whichever store it points at — for state wired at import time, before the entry point runs |
| `asDomStorage(store)` | the store seen as a DOM `Storage` (`DomStorageAdapter`), for code that only takes that shape           |

**The contract is declared in `@chatic/ports`.** It is the lowest layer, so the core packages and this one take
`KeyValueStore` from there ([ADR-0447](../../../docs/adr/0447-port-contracts-have-one-source-and-two-error-conventions.md)); this package re-exports it under the same name, so an
implementation can take it from either.

The contract and its rules are in [the storage family README](../README.md#the-contract).

## How to verify

```bash
cd libs/storage/compose && ../../../node_modules/.bin/jest
```
