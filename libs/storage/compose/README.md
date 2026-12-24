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

**`@chatic/storage-compose/testing` holds the contract as cases.** `KEY_VALUE_STORE_CONTRACT_CASES` are the
steps and the reads every store must answer the same way (a missing key reads `null`, a second `set` keeps one
key, `remove` and `clear`, a value back exactly as set, an empty string kept as a value); `runKeyValueStoreContractCase(store, case)` plays one
on the store it is given, which must start empty, and returns `{ expected, actual }`. A store's own test runs every case on it:

```ts
it.each(KEY_VALUE_STORE_CONTRACT_CASES)('$name', contractCase => {
    const { expected, actual } = runKeyValueStoreContractCase(memoryStore(), contractCase);
    expect(actual).toEqual(expected);
});
```

It holds data and a plain function, not a jest suite, so the package needs no test framework types; a test
project maps `^@chatic/storage-compose/testing$` to `src/testing/index.ts` in its `jest.config.js`. Today it
runs on `memoryStore`, `fileStore` (and again on a store reopened on the same file), `mmkvStore`,
`WebStore.local`, `keychainStore`, `safeStorageStore`, `NativeSecureStore` (hydrated, and on its memory
fallback), `TolerantStore` and `SwitchableStore`.

## How to verify

```bash
cd libs/storage/compose && ../../../node_modules/.bin/jest
```
