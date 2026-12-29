# @chatic/session

**The session's state, and nothing that acts on it.** Three stores hold the tokens, the selected
cloud and site, and who the user is; a typed signal announces every write; derived contexts answer
the common questions; and the scope gives the three views of "which cloud are we operating as". It
was cut out of `@chatic/runtime` as the bottom layer of that package (ADR-0253): everything
there reads from it, and it reads nothing there.

Logging in, switching cloud, renewing a credential and ending a session are not here. Those are the
use cases in `@chatic/auth` — [its session doc](../auth/docs/session/README.md) — and
they are the only writers of these stores.

## Who imports it

`@chatic/runtime` and the modules cut from it that sit above this one — `@chatic/transport`,
`@chatic/sync` and `@chatic/auth`. **Apps do not**: they read the session through
`runtime.session`, which publishes readers and no writers. The barrel sells the raw stores
(`cloudStore`, `relayStore`, `identityStore`) because the use cases above have to write them; keeping
apps off this package is what keeps those writers out of reach.

Production code imports the barrel only. A test in @chatic/runtime, transport, sync or auth may name a file —
`jest.mock('@chatic/session/store/stores', …)` — because mocking the barrel would leave this
package's own internal imports on the real module. The root eslint config closes both forms to
everything else, and each importing package's own config re-opens the barrel and, in tests only,
the deep form.

## Layout

```text
libs/core/session/src/
├── index.ts                 the package barrel
├── store/    13 files ·  7 tests  relay · cloud · identity tokens, selection, derived contexts, credential freshness
│   └── ports/  6 files ·  1 test   the secret and plain ports, their key list, and the stores behind them
└── scope/     3 files ·  1 test   ActiveScope — the three views, and the DataContextProvider
```

`store/index.ts` re-exports only `contextStore`, `contexts`, `signal` and `types` — what a reader
needs. The package barrel adds the raw stores, `configureSessionStore`, the ports' surface
(`sessionStores`, `SESSION_KEYS`, `isSessionKey`, `pairedCloudsSlot`, `signInMethodSlot`),
`msUntilExpiration`, `readTokenClaims`, `credentialFreshness` and the scope, for the runtime modules that write or
measure the session.

## Responsibilities

**The store decides nothing.** It persists, it derives, and it announces. It does not know that a
socket, a repository or a use case exists. Nothing in this package can import the runtime above it
— the package graph refuses the cycle — and [`eslint.config.mjs`](./eslint.config.mjs) also
rejects `../../scope` and `@chatic/config` from anywhere under `src/store/**`. Opening any of those
would make the store a participant in the flow it is supposed to merely record.

**[`store/configure.ts`](./src/store/configure.ts) is the one exempt file**, and it
exists to keep the exemption to one file: it reads `@chatic/config` at boot and hands `relayStore`
two endpoint **resolvers**. Functions, not values — a deeplink override (`?_backend=`) can be
captured after module load and still be picked up, because every access re-resolves. Until
`createRuntime()` runs them, `relayStore.getBackend()` and `getWss()` **throw**, with a message
naming that function. A loud failure beats a request going out to an empty host.

**Nothing in this package imports `@chatic/bridge-*`**, and the same eslint config refuses it in
every file, `store/configure.ts` and type-only imports included. Who is signed in is not a WebView
concern: the package has to be able to run in a runtime that has no bridge, and a logger, should one
be needed here, comes from `@chatic/logger`.

**Nothing in this package reads a page either.** It compiles without the DOM's types (`lib: ["es2022"]`
in `tsconfig.lib.json`) and the root lint refuses the page's globals: the session runs in the native
process too, and the media behind its ports are handed in.

**`credentialFreshness` sits in `store/`, not with the use cases in @chatic/runtime.** It answers "how long is left on this
server's credential" by reading the stores and nothing else, and the HTTP transport and the socket
auth status both ask it. Both sit below the use cases in @chatic/runtime, so the reader lives here,
beside `expiry.ts`.

**`scope/` owns the answer to "which cloud/site/user are we operating as"** and implements
`@chatic/data-*`'s `DataContextProvider`. It never judges — the judgement (`isForeignContext`) is a
pure function owned by [`libs/core/data`](../data/README.md), because most of its call sites are
inside `data`, which is a leaf and cannot import this package.

## The shared contract

### Three stores, and what they persist

Each store is a class taking `(storage, signal)` in its constructor — so a test can build one over a
fake storage — and each is exported only as a singleton alongside its `I*Store` interface. The
implementation classes are not exported. `relayStore` and `cloudStore` take a pair of storages, one
per port (below), because each writes both kinds of key.

| Store           | Interface        | Keys                                                                                                                                                                                                                                                              |
| --------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `relayStore`    | `IRelayStore`    | `chatic-relay-token` · `chatic-relay-selected-site-id`                                                                                                                                                                                                            |
| `cloudStore`    | `ICloudStore`    | `chatic-cloud-delegation-token` · `chatic-cloud-token` · `chatic-selected-cloud-id` · `chatic-selected-place-id` · `chatic-cloud-token-cache` · `chatic-cloud-identities` · `chatic-recent-clouds` · `chatic-reclaimed-clouds` · `chatic-delegate-refused-clouds` |
| `identityStore` | `IIdentityStore` | `chatic-delegator-id` · `chatic-device-id`                                                                                                                                                                                                                        |

The keys stay in the file of the store that reads and writes them rather than moving to a shared
`constants.ts`: a storage key is that class's persistence contract, and nothing else may touch it.

`IIdentityStore` has four members — `getDelegatorId`, `setDelegatorId`, `getDeviceId`,
`setDeviceId`. `getDeviceId` is the page's own id, which @chatic/runtime's `useDynamicDeviceId` reads and
makes on first use; an app or desktop shell injects an id of its own that wins over it.

`chatic-delegator-id` is the one key kept in **both** ports (below): `setDelegatorId` writes and clears
both copies, and `getDelegatorId` reads the secret one first and falls back to the plain one. The id is
the guest the server registers for this device, the user an invited cloud is accepted under, so it has
to be readable by whichever side owns the session. In a shell the plain port is the page's own
`localStorage` on one side and the phone runtime's own file on the other; the secret port is the device
vault both sides open under the same item and keys. A copy kept only in the plain port never reached
the other side, and an account signed in for a long time never logs in as a guest again to write it, so
the invited clouds it accepted were hidden from it there and a new invite could not be accepted.

The plain copy is kept rather than moved, for three readers: a web build from before this reads only
it, a run whose vault cannot be read falls back to it, and the vault boot copies it into a vault that
lacks the id (`@chatic/auth`'s `secretStorageMigration`). Both copies normally hold this device's guest
— the server registers one per device id — so when they differ, because the other side ended a session
and wrote only its own copies, either one names the same user. The exception is a vault the page never
booted on: the app's runtime may have signed in as a guest there while the person's session was still in
`localStorage`. When that web copy replaces the vault's tokens, the boot writes the plain id over the
vault's, because the plain one is the id the page accepted invites under.

### Two ports: secret and plain

The stores do not hold a storage of their own. They hold two **ports** that the session declares in
[`store/ports/`](./src/store/ports/index.ts), and each app's runtime declaration decides which
`KeyValueStore` (declared in `@chatic/ports`, re-exported by [`@chatic/storage-compose`](../../storage/compose/README.md)) backs each port in its environment, through
its `storage` adapter; `startRuntime` hands them to `createRuntime`, which calls `sessionStores.configure`.

| Port     | Keys                                                                                                                                                                                                                                                                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `secret` | `chatic-relay-token` · `chatic-cloud-delegation-token` · `chatic-cloud-token` · `chatic-cloud-token-cache` · `chatic-delegator-id` (a copy; see `identityStore`)                                                                                                                                                                               |
| `plain`  | `chatic-relay-selected-site-id` · `chatic-selected-cloud-id` · `chatic-selected-place-id` · `chatic-cloud-identities` · `chatic-recent-clouds` · `chatic-reclaimed-clouds` · `chatic-delegate-refused-clouds` · `chatic-delegator-id` · `chatic-device-id` · `chatic-paired-cloud-ids` · `chatic-paired-cloud-names` · `chatic-sign-in-method` |

The split is by what a value would cost if it leaked: whoever holds a `secret` key signs as the user.
`chatic-paired-cloud-ids` and `chatic-paired-cloud-names` are written by `@chatic/auth`'s
`PairedCloudStore`, but they live and die with the session, so the session declares them and hands
auth those two keys (`pairedCloudsSlot`, `pairedCloudNamesSlot`), not the plain port — nothing outside
may write the session's other keys. `chatic-sign-in-method` is handed over the same way
(`signInMethodSlot`) for auth's `signInMethod`.
`chatic-secret-logout-pending` is in the plain list too: a logout whose vault clear was not confirmed
leaves it, and the next boot empties the vault before reading it. `chatic-delegator-id` is listed under
`plain` in `SESSION_KEYS` and its secret copy is not: every key on the secret list has its web copy
deleted by the vault boot, and this key's web copy is the only one an existing install has.
`SESSION_KEYS` is that table in code, and `isSessionKey(key)` is how anything outside — the debug
storage screen, through `runtime.session` — asks whether a key is the session's instead of keeping a
copy of the list.

**There is no default store.** Until `configure` runs, reading either port throws, and the error names
`createRuntime({ storage })`. A default would have to be one platform's storage — this tab's
`sessionStorage` — and the session runs in more than one place: a runtime never handed its stores would
keep credentials wherever that default landed, and the first sign would be a session that quietly does
not survive. Every app that boots the runtime names its stores, and a test
that reaches a real store configures memory stores (or this tab's storage, when it seeds it) itself.
The stores reach the ports through forwarding objects, so they can be built at import while the
`KeyValueStore`s behind the ports are chosen at boot.

| Where                                                  | `secret`                   | `plain`          |
| ------------------------------------------------------ | -------------------------- | ---------------- |
| `apps/web`, `apps/desktop-web` in a shell with a vault | `nativeSecure` (the vault) | `localStorage`   |
| `apps/web` in a phone shell from before the vault      | `localStorage`             | `localStorage`   |
| a browser                                              | `sessionStorage`           | `sessionStorage` |

`cloudStore` answers for more than the committed cloud. `getCloudTokenOf(cid)` is the store's own
token while `cid` is committed and the cache entry otherwise; `peekCachedCloudTokens(cid)` reads the
cache with no expiry margin (the served read, `getCachedCloudTokens`, deletes what it refuses to
serve, and a socket still signing with that token must not lose it). The served read measures an
entry by its identity token's `exp`, not by an AWS credential: cloud servers answer with no credential,
and judging by one read every entry as lapsed, so each entry into a cloud with no live socket re-issued
a token that still had weeks left. An entry whose `exp` cannot be read is served as it is.
`dropCachedCloudTokens(cid)`
forgets one cloud's entry and `clearCachedCloudTokens()` every cloud's. The identity map —
`getCloudIdentity` · `setCloudIdentity` · `getCloudIdentities` · `clearCloudIdentities` — records
which uid this account has in each cloud and outlives the tokens. It is what a reader of another
cloud's cache partition addresses that partition by. The recent-cloud order — `recordCloudUse` ·
`getRecentClouds` · `clearRecentClouds`, most recent first, at most 20 — is written by every
successful switch and decides which clouds keep a background socket session when there are more of
them than the cap ([runtime engine connection doc](../../runtime/core/docs/engine/connection.md#background-slots)). The reclaim records —
`getReclaimedFor` · `setReclaimedFor` · `clearReclaimedClouds` — map an owned cloud the device also
cached as invited to the relay user it was last re-issued for, so the owned-cloud reclaim asks
`delegate-cloud` once per account rather than on every trigger
([auth docs/socket/](../auth/docs/socket/README.md#an-owned-cloud-held-as-its-invitee)). The
`delegate-cloud` refusals — `getDelegateRefusal` · `setDelegateRefusal` · `dropDelegateRefusal` ·
`clearDelegateRefusals` — remember, per cloud, the relay user the relay last refused and
when, so the background preparer and the push recovery stop asking across restarts
([auth docs/socket/](../auth/docs/socket/README.md#a-cloud-the-relay-refuses-to-delegate)).

**Leaving the committed cloud is not the end of the account**, so `clearSession` clears the committed
session and the selection and keeps the rest: the token cache (the other clouds' background sessions
sign from it, and the cloud just left usually becomes one of them), the identities, the recent order,
the reclaim records and the refusals. Only `relaySession.clearAndRedirect` clears them.

[`jsonSlot.ts`](./src/store/jsonSlot.ts) is what each token slot is built on. It
memoizes by raw string, so re-reading an unchanged token reuses the parse — building the relay
context used to parse the same token three times.

### One signal, four kinds

```ts
export type SessionSignalKind = 'relay:token' | 'cloud:token' | 'selection' | 'identity';
```

`relay:token` and `cloud:token` are separate because the two refresh loops are: a relay refresh
arriving while a cloud session is active must not re-derive cloud-scoped consumers.

**Every write emits its kind.** This is the table
[`store/writeSignals.test.ts`](./src/store/writeSignals.test.ts) locks:

| Write                                                                                  | Emits                                        |
| -------------------------------------------------------------------------------------- | -------------------------------------------- |
| `relayStore.saveRelayToken` · `clearToken`                                             | `relay:token`                                |
| `cloudStore.saveDelegationToken` · `saveCloudToken`                                    | `cloud:token`                                |
| `relayStore.saveSelectedSiteId` · `clearSelectedSite`                                  | `selection`                                  |
| `cloudStore.saveSelectedCloudId` · `saveSelectedSiteId` · `clearSelectedSite`          | `selection`                                  |
| `cloudStore.clearSession`                                                              | `cloud:token` + `selection`, in one batch    |
| `identityStore.setDelegatorId` · `setDeviceId`                                         | `identity`                                   |
| `setSessionAuthenticated` · `setSessionIdentityState` · `markSessionInitialized`       | `identity`                                   |
| `rebuildSessionIdentity`                                                               | `identity`, **only when the identity moved** |
| `clearRelaySession`                                                                    | `relay:token` + `identity`, in one batch     |
| `cloudStore.setCachedCloudTokens` · `dropCachedCloudTokens` · `clearCachedCloudTokens` | **nothing**                                  |
| `cloudStore.setCloudIdentity` · `clearCloudIdentities`                                 | **nothing**                                  |
| `cloudStore.recordCloudUse` · `clearRecentClouds`                                      | **nothing**                                  |
| `cloudStore.setReclaimedFor` · `clearReclaimedClouds`                                  | **nothing**                                  |

The last four rows are the legitimate exceptions and their names say so: the per-cloud token cache,
the identity map, the recent order and the reclaim records change no observable session state. The
reclaim records are read only by the reclaim, inside the run that writes them. A uid moves only with a
new account, which announces itself through the relay token, and the recent order is written inside
a switch's commit batch, which already announces `cloud:token` + `selection`. The background socket
slots do derive from the token cache; they are told through their own store
(`backgroundClouds.invalidate`), not a session signal. `rebuildSessionIdentity` is the one gated writer — it compares
five fields (`userId`, `delegatorId`, `isInitialized`, `isAuthenticated`, `error`) and stays silent
when none moved, because it is called after every token writeback.

**A use case is one fan-out.** `sessionSignal.batch(fn)` collects the emits inside `fn` and flushes
once after it returns; it nests, and only the outermost batch flushes. Before this existed, one cloud
switch fired eight payload-less broadcasts and seven inconsistent intermediate states were
observable.

**Invalidators are eager, listeners are deferred**, and the split matters. A listener is external
fan-out — a React re-render — and collapsing those is what a batch is for. An invalidator drops the
derived-context cache, and code _inside_ the batch reads that cache, so deferring it would make
`switchTo` return a snapshot of the cloud it just left.

### Derived contexts, and the three caches behind them

[`contextStore.ts`](./src/store/contextStore.ts) assembles the three shapes a consumer
actually reads — `getGlobalSessionContext()`, `getSessionAuthSnapshot()`, `getSocketSlotContext()` —
and keeps one cache per shape. A single `sessionSignal.registerInvalidator` drops all three. Identity
state is seeded on first read rather than at module load, so importing the store does no work.

[`contexts.ts`](./src/store/contexts.ts) is the read-only face of that:
`getIdentityContext`, `getActiveServerContext`, `getCloudSessionSnapshot`, `getSocketSlotContext`,
`getGlobalSessionContext`, and `getCommittedCloudId()` — which is nothing but
`cloudStore.getDelegationToken()?.cloudId ?? null`, the source of the `committed` scope view.

`getUidInCloud(cloudId)` answers a question the identity context cannot: which uid this account has
in a given cloud, committed or not. The relay's is the relay token's; a cloud's is the uid of the
token its socket signs with (`getCloudTokenOf`), falling back to the recorded cloud identity once
that token is gone. `IdentityContext.userId` answers for the active token only, and every cloud gives
the account a different uid. The sync registry and the scoped repository graphs read it, and apps
read it as `session.getUidInCloud` / `session.useUidInCloud(cid)` wherever they build an id or match
"is this me" for a named cloud — a join id `<channel>@<uid>` built from the session uid is wrong for
every cloud but the committed one.

`getUidsInClouds()` is the same answer for every cloud at once — the relay, the committed cloud, every
cloud the token cache holds tokens for (`cloudStore.getCachedCloudIds()`) and every recorded identity.
It is how the session goes into a single value for a reader that cannot ask per cloud: the runtime engine's
session view, which @chatic/runtime's readers go through.

Two of its sources change without a session signal — the token cache and the recorded identities are
caches, not session state. `cloudStore.subscribeUidSources(listener)` hears every write to them, so a
reader that holds uids between signals (that session view) does not keep a uid the cache has moved
past: a cloud re-issued into the cache for another account, or a paired cloud whose identity was
dropped. It is not a session signal, and nothing that re-renders listens to it directly.

### The scope: three views that are supposed to disagree

[`ActiveScope`](./src/scope/ActiveScope.ts) takes three readers in its constructor and
exposes three getters. There is exactly one instance, built by `DataManager`.

| View        | Source                                          | Behaviour                                                   |
| ----------- | ----------------------------------------------- | ----------------------------------------------------------- |
| `selected`  | `deriveSelectedContext()` — read from the store | Flips at the _start_ of a switch, before any token exchange |
| `bound`     | `SocketManager.getBoundCid()`                   | Observed. This class never assigns it                       |
| `committed` | the delegation token's `cloudId`                | Frozen through the optimistic window                        |

Their disagreement is optimistic switching: the cache partition must follow the target immediately so
observers re-subscribe, while the socket is still attached to the cloud it is leaving. Collapsing
them brings back cross-cloud cache poisoning.

`getContext()` composes `selected` with `socketCid` **per call, never cached**, so a socket rebind
takes effect on the very next repository read. When nothing is bound it **omits** `socketCid` rather
than setting it to `null` — `isForeignContext` reads an absent `socketCid` as "no one to disagree
with". `setContext()` is a deliberate no-op: honouring a pushed value is what produced the render lag
this class replaced, where a descendant hook subscribed under a cid the provider had not caught up
to yet and never received the post-commit write.

`deriveSelectedContext()` returns `{ cid, uid }` and **no `sid`** (ADR-0085). A site is something a
caller names as an argument; seeding it from the ambient session is what let a write race a site
switch — tagged for one site, sent under another's session.

## Constraints worth knowing

- **The account's profile is read from the relay token, not the cache.** `getRelaySessionUser()` returns
  the display fields (name, photo, ...) of the relay token whichever slot is active, because account
  screens must show the relay account while a cloud is connected, and the local cache cannot answer
  that: it is read under the live scope, so the relay `user` row is out of reach while a cloud is
  active. `patchRelaySessionUser(patch)` is the write half. It patches inside `$user` when the token
  carries that wrapper (so the value written is the value read back), never touches the `Token`
  credentials, saves through `saveRelayToken` so listeners fire, and is a no-op without a relay
  session. Callers re-read on each session signal instead of holding a copy.
- **"Committed" is read off the delegation token.** `getCommittedCloudId()` is the delegation token's
  `cloudId`: a switch writes that token only when the exchange succeeds and leaves it alone on failure
  or rollback, so it needs no separate record and no backfill. `getCommittedSessionSiteId()` is the
  place the committed cloud's token names, not the selection: a token issued without being asked for a
  place (a credential renewal) re-registers the session on whichever place the server picked while the
  selection stays. Anything the server files under "the session's place", such as a place invite,
  must check this one.
- **Freshness is the credential's own `Expiration`.** `credentialFreshness` does not use lemon's
  stored `expired_time` (a socket refresh that renewed the token but carried no credential leaves it
  fresh while the signing material is dead) or the token view's `expiresIn` (that describes the
  session, about 30 days, while the credential lives about an hour). The relay answer decides whether a
  status-less failure was a signature rejection; a cloud's answer is a token-age proxy for when its
  socket session needs re-issuing. It reads both stores directly: a wrapper that delegated back to it
  once recursed.
- **`msUntilExpiration` decodes the JWT payload by hand** instead of calling `atob`, because this
  layer also runs outside a browser and the payload is plain ASCII JSON. The cloud cache uses the
  identity token's `exp`, since cloud servers send no AWS credential. `readTokenClaims` is the same
  decoder for a reader that needs another claim; it verifies no signature, so its answer may only
  decide what to ask the server again, never what someone is allowed to do.
- **`SocketSlotContext` is narrower than the global context on purpose.** The connection controller
  re-derives socket slots on `relay:token`, `cloud:token` and `selection` only, because identity
  moves on its own signal (boot alone emits it twice, every login once more). Subscribing narrowly
  while reading a wide snapshot would derive from a stale `identity` without anyone noticing, so the
  type carries only the slices those three kinds cover; a reader that needs identity has to widen both
  halves together.
- **`getCloudSessionSnapshot()` reads through the same cache as every other context reader**, so two
  callers in one tick cannot disagree about the session.
- **`clearRelaySession` also resets the delegator id.** The delegator id is a relay-guest concept and
  is re-established only by the next guest login, so relay logout is its single reset boundary. The
  token drop, the reset and the identity rebuild are one batch.
- **The push token is not stored here.** It is registration state keyed by account, device and
  platform; this store is not keyed that way and would hand the next account the previous one's
  token. It lives with the push registration record in `@chatic/runtime`.

## Usage

### Adding a store write

1. Put it on the `I*Store` interface first. The interface is the contract; the class is an implementation detail that is never exported.
2. Emit the `SessionSignalKind` the write moves, in the store method itself. A writer that does not emit is invisible to every reader.
3. If it is a pure cache write that changes nothing observable, emit nothing — and say so in the method name, the way `setCachedCloudTokens` does.
4. Add the row to [`writeSignals.test.ts`](./src/store/writeSignals.test.ts). That file is the table above; if the two disagree, the table is wrong.
5. If a use case performs several writes, wrap it in `sessionSignal.batch()` so subscribers see one change.

### What not to do

- **Do not import `scope/` from anything under `store/`.** Lint will stop you, and the reason is not style: a store that can call a use case can be re-entered mid-write.
- **Do not read `@chatic/config` outside `store/configure.ts`.** Take the value as an injected function. Beyond the layering, `import.meta` breaks ts-jest under `module: commonjs`, and these tests run there.
- **Do not collapse the three scope views**, and do not add `sid` back into `deriveSelectedContext`. Both have a specific failure attached (cache poisoning; a write tagged for the wrong site).
- **Do not push a context into the scope.** `setContext` is a no-op on purpose. If a caller needs a different partition for one call, it passes `contextOverride` to the repository method.
- **Do not add a second source for local session state.** Anything derivable belongs in `contextStore`; a parallel `localStorage` entry diverges and then two answers exist.

## Notes for implementers and tests

- Each store takes its storage in the constructor, so a test builds one over a fake `StorageLike` rather than mocking a module. That is what `writeSignals.test.ts` and `contextStore.test.ts` do.
- `sessionSignal` is a process singleton. A test that asserts fan-out counts must unsubscribe, because listeners survive between cases.
- `msUntilExpiration` lives in `store/expiry.ts`, not with the use cases in @chatic/runtime, because the store needs it too and cannot import anything above it. Its `null` means "unmeasurable", which is explicitly **not** stale.
- `@chatic/data-*` pulls the socket lib in, which reads `TextEncoder`/`TextDecoder` at import time; the shared jsdom environment in `tools/jest/` provides them (ADR-0371).
- The identity context is seeded lazily. A test that asserts the initial state must read it once before asserting no signal fired.
- `relayStore.getBackend()` throws until `configureSessionStore()` has run, so any test touching relay endpoints has to call it (or inject resolvers) first.

## How to verify

```bash
npx tsc -b libs/core/session/tsconfig.json
npx jest --config libs/core/session/jest.config.js
cd libs/core/session && npx eslint src
```

The two absence gates in @chatic/runtime (`refreshAbsence.test.ts`, `authUpdateAbsence.test.ts`) scan this
package too, and @chatic/runtime's suite is the real consumer test: it drives these stores through every
use case.
