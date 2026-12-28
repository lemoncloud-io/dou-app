# ADR-0454: The runtime keeps one default instance, and its facade reads an injected engine

> Status: Accepted · Decided: 2026-12-23 (option A, with the double-export cleanup) · Implemented: option A complete, except the host
> ports' 13 slots, which stay by owner decision (see Consequences) · Amended: 2026-12-28 (the slots are temporary;
> no new module state in runtime core; a new host port is read through `runtime.ports()`)
> · Scope: `@chatic/runtime` (`libs/runtime/core`), `@chatic/runtime-react` (`libs/runtime/react`), the runtime
> adapters, and the core packages the engine configures (`@chatic/session`, `@chatic/auth`,
> `@chatic/transport`, `@chatic/sync`, `@chatic/data-repositories`)
> · Complements: [ADR-0376](./0376-the-runtime-is-one-headless-package-a-react-binding-and-platform-adapters.md)
> (which split the packages and left their state where it was)
> · Builds on: [ADR-0378](./0378-a-react-app-imports-one-runtime-from-runtime-react.md) (one `runtime` from
> runtime-react), [ADR-0405](./0405-one-tauri-shell-hosts-several-profiles-each-a-set-of-views-with-its-own-engine.md),
> [ADR-0416](./0416-one-mcp-hub-reaches-every-profile-and-studio-shows-them-side-by-side.md) and
> [ADR-0418](./0418-the-dou-command-owns-profile-folders-engine-lifetimes-and-event-subscriptions.md) (one engine
> per profile, one profile per process)

## Context

ADR-0376 made the runtime one headless package, a React binding and platform adapters. It moved code, not
state: the engine is still reached through module-level slots that the adapter fills once per process. The
last step of the architecture hardening is meant to decide how far to turn those slots into an instance.
That step touches the most files of any, so its scope is decided here before code is written.

All numbers below were measured on `develop` at `2f22d0c46` (2026-12-23).

### What holds state today

`yarn arch:metrics` reports A9, the module-level `let` statements in `libs/runtime/core/src` outside tests:
**25**. They are:

| File (`libs/runtime/core/src/…`)         | Symbols                                                                                                         | Holds                                                                           |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `api/host/hostPorts.ts`                  | `checkoutPort`, `mediaPort`, `filesPort`, `linksPort`, `appShellPort`, `signInPort`, `diagnosticsPort` (7)      | the host ports the adapter publishes at start                                   |
| `api/host/hostPorts.ts`                  | `pushKind`, `pushNotifications`, `pushDeviceToken`, `pushTokenRenewal`, `pushLocalBanner`, `pushCloudMarks` (6) | the push port, member by member, and whether it is the shell's or the browser's |
| `api/init.ts`                            | `engine`                                                                                                        | the engine every facade command reads through `runtimeEngine()`                 |
| `api/platform.ts`                        | `handedIn`                                                                                                      | the page facts the adapter hands in (issue origin, device)                      |
| `api/session/logoutCallbacks.ts`         | `engine`, `detach`                                                                                              | a second copy of the engine, and the sign-out subscription                      |
| `api/data/dataCommands.ts`               | `stopStateObserver`                                                                                             | the state-outbox observer's unsubscribe                                         |
| `engine/createRuntime.ts`                | `booted`                                                                                                        | whether `createRuntime` already ran                                             |
| `engine/config/configStateLog.ts`        | `detach`                                                                                                        | the config log's subscription                                                   |
| `engine/storage/runtimeStores.ts`        | `ports`                                                                                                         | the device storage port                                                         |
| `engine/data/runtime.ts`                 | `dataRuntimeSingleton`, `pendingRepositoryOptions`, `pendingCacheOptions`                                       | the data manager and repository graph, and options given before it exists       |
| `engine/data/factories/outboxFactory.ts` | `sampleObserver`                                                                                                | the outbox timing observer                                                      |

A9 counts `let` only. The same file set also holds mutable `const` state that A9 does not see:
`api/sync/roomFeedFollow.ts` `follows` (a `Map` of rooms being followed), `api/session/logoutCallbacks.ts`
`callbacks` (a `Set`), `engine/data/pageRepositories.ts` `views` and `repositoryViews` (`WeakMap` caches keyed
by the repository graph), and three platform holders that keep their port in a private field:
`host` (`api/host/hostPorts.ts`), `localCachePlatform` and `foregroundPlatform`.

The engine object itself, `coreEngine` in `engine/engine.ts`, is a module constant whose members read the core
packages' own singletons. `createRuntime` configures those packages, it does not create them:
`sessionStores.configure`, `transportPlatform.configure`, `authPlatform.configure`,
`localCachePlatform.configure`, `foregroundPlatform.configure`, `configureDataRuntime`,
`authRepositorySource.provide` and `syncDataGraph.provide`. Below the runtime, the same count gives:

| Package                     | Non-test source files | Module `let` | Module singletons (`new X()`) | Mutable `Map`/`Set` holders |
| --------------------------- | --------------------- | ------------ | ----------------------------- | --------------------------- |
| `@chatic/auth`              | 63                    | 9            | 18                            | 8                           |
| `@chatic/session`           | 23                    | 4            | 11                            | 0                           |
| `@chatic/transport`         | 23                    | 13           | 4                             | 5                           |
| `@chatic/sync`              | 12                    | 3            | 1                             | 4                           |
| `@chatic/data-repositories` | 27                    | 2            | 2                             | 1                           |

Examples: `cloudStore`, `relayStore`, `identityStore` and `sessionSignal` (session); `relaySession`,
`cloudSession`, `pairedClouds` and the credential renewers (auth); the six HTTP gateways, `httpManager` and
`socketManagerSingleton` (transport); `syncManagerSingleton` (sync); `feedCoverage` and
`unfinishedFeed` (data-repositories). This is where the session, the sockets
and the sync cursor actually live.

The binding and the adapters hold a little more:

- `@chatic/runtime-react`: 4 module `let` (`useGlobalLoader` `loaderTimeoutId`, `useBackgroundClouds`
  `pendingWithdrawal`, `useSendImages` `preparing` and `version`) and 12 module `Map`/`Set` caches in the
  data hooks (`useSendImages`, `imageSendProgress`, `useChatFeed`, `useChatMutations`, `useMyProfile`).
- Adapters: `runtime-web` `indexedDbCache.ts` `sharedDatabase`, `runtime-hybrid-web` `nativeCacheSupport.ts`
  `support`, `runtime-mobile` `transport.ts` `processSignal`. `runtime-node` holds none.

### Tests that reset module state

31 test files call `jest.resetModules` (23 calls) or `jest.isolateModules` (35 calls). 18 of them do it to get
a fresh copy of runtime or core-package state:

- `libs/runtime/core` (6): `engine/createRuntime.test.ts` (4 resets, for `booted` and the configured
  platforms), `engine/data/runtime.test.ts`, `engine/config/configStateLog.test.ts`,
  `engine/session/foreground.test.ts`, `modules/presets.test.ts`, `engine/data/factories/localFactory.test.ts`.
- Runtime adapters (5): `hybrid-web` `adapters/adapters.spec.ts`, `localCache/routing.spec.ts` (4 resets),
  `localCache/fallbackReport.spec.ts`, `localCache/mediaQuerySupport.spec.ts`; `web` `adapters/adapters.spec.ts`.
- Core packages (5): `session` `store/contextStore.test.ts` (19 isolations, for its cached snapshots),
  `auth` `platform.test.ts`, `session/storage/logoutStorageSweep.test.ts`, `socket/reclaimOwnedClouds.test.ts`;
  `transport` `platform.test.ts`.
- `apps/cli` (2): `boot.test.ts`, `bootNet.test.ts`, which boot the node runtime twice in one worker.

The other 13 (10 in `apps/mobile` bridges and stores, `apps/web` `diagnosticsKind.test.ts`, `libs/host/desktop`
`updater.test.ts`, `libs/push/desktop` `fcm.test.ts`) reset native-module mocks or environment reads, not
runtime state; no option below changes them.

Besides those, 78 test files reach the engine slot or a platform holder directly (`initAppRuntime`,
`resetRuntimeEngine`, `runtimeEngine()`, `*.configure(…)`, `createRuntime`, `startRuntime`): 29 in
`libs/runtime/core`, 20 in `libs/runtime/react`, 10 in `@chatic/auth`, 5 in the adapters, 5 in
`@chatic/transport`, and 9 elsewhere. On the app side, 233 test files `jest.mock('@chatic/runtime-react')` and
339 use `@chatic/runtime-react/testing`; those see the facade, not the slots.

### Does anything need two runtimes in one process?

No current requirement does. Every case that looks like it is already met by one runtime per process:

| Need                                   | How it runs today                                                                                                                                                                             |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Several profiles in DoU Studio         | ADR-0405 decision 4: each profile keeps its own `dou serve` engine process, and each view is its own webview with its own JavaScript realm. The shell's registry holds handles, not runtimes. |
| Profiles side by side in Studio        | ADR-0416: up to four profiles shown at once, still one webview and one engine per profile.                                                                                                    |
| The CLI/MCP hub reaching every profile | ADR-0416 decision 1: `dou mcp --hub` "runs no DoU runtime of its own"; it forwards each call to the profile's `mcp.sock`. ADR-0418 has the `dou` command start and stop those engines.        |
| Several clouds of one account          | One engine holds the relay session and every cloud session (per-cloud sockets and slots); this is inside one instance, not several.                                                           |
| Mini apps (sub web views)              | A separate web view and realm per mini app, reaching the main runtime through the remote protocol.                                                                                            |
| An account hub in one page             | Not a requirement anywhere in the docs or the ADRs. ADR-0405's alternatives rejected "one engine serves every profile" because the runtime assumes one session per process.                   |

The workaround in all of these is the same: put the second runtime in a second process or realm. It costs
one engine process and one WebKit web process per profile (ADR-0405, consequences), which nobody has
reported as a problem.

Two places already treat the engine as a value that is handed in rather than built: `startRuntime` takes an
`initEngine` option (the hybrid-web adapter uses it to install a mirror engine instead of the core engine),
and every facade command reads `runtimeEngine()` instead of importing `coreEngine`.

### The double export in runtime-react

`libs/runtime/react/src/index.ts` is two lines: `export * as runtime from './facade'` and
`export * from '@chatic/runtime'`. `facade.ts` in turn declares the six hook groups and then
`export * from '@chatic/runtime/api/facade'`, which declares the same six group names again plus `boot`,
`report` and the host ports. The local names win, silently, in both files. The result is what ADR-0378 asked
for (one `runtime`, the headless names under the same names), and `public-surface.test.ts` holds it, but the
surface is defined by which star export loses, not by a list. 454 app source files (239 in `apps/web`, 215 in
`apps/desktop-web`) import 104 distinct headless names (domain types, `RELAY_CLOUD_ID`, …) through
runtime-react; 346 import only `runtime`.

### Call sites

Outside tests, the apps call the facade 1,080 times in 429 files: 569 hook calls (`runtime.<group>.use…`),
405 other group calls (`runtime.session.login…`, `runtime.data.getCloudRepositories…`) and 106 host-port
calls (`runtime.links.…`, `runtime.media.…`). The 405 + 106 non-hook calls often run outside a component (in
commands, effects' callbacks, stores), where no React context can be read.

## Options

### A. One default instance, and a facade that reads an injected engine

- `createRuntime` builds one `RuntimeInstance` object that holds what the 25 slots hold today: the engine,
  the platform facts, the host and push ports, the data runtime and its pending options, the observers and
  their unsubscribes. One module slot keeps the **default instance**; `startRuntime` fills it, as
  `initAppRuntime` does now.
- `logoutCallbacks.ts` stops keeping its own copy of the engine and reads the instance.
- runtime-react gains a `RuntimeProvider` that takes an engine. Hooks read the provided engine and fall back
  to the default instance; the non-hook facade calls read the default instance. No call site changes.
- A test that needs fresh state calls one `resetRuntime()` (or creates its own instance and provides it)
  instead of `jest.resetModules`.
- The core packages keep their singletons. Their state is still one per process, which is what every
  requirement above needs.

| Measure                | A                                                                                                                                                                                                                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Source files changed   | about 15: the 10 files with slots and `engine/engine.ts`, `api/init.ts`, `declare/startRuntime.ts`, one new instance file in `libs/runtime/core`; the provider and the hook-side read in `libs/runtime/react`                                                                                                            |
| App call sites changed | 0 of 1,080                                                                                                                                                                                                                                                                                                               |
| Tests that break       | none by necessity; the 29 `libs/runtime/core` and 20 `libs/runtime/react` tests that touch the slot keep working through `initAppRuntime`/`resetRuntimeEngine` kept as thin wrappers. The 6 runtime-core reset tests can move to `resetRuntime()`; the 12 others (adapters, core packages, CLI) still need module resets |
| A9                     | 25 → 1 (the default-instance slot)                                                                                                                                                                                                                                                                                       |
| Core-package state     | unchanged (31 `let`, 36 singletons, 18 `Map`/`Set` holders)                                                                                                                                                                                                                                                              |
| Behaviour              | unchanged; no bridge message changes                                                                                                                                                                                                                                                                                     |
| Risk                   | low: a mechanical move inside one package, guarded by the existing runtime-core tests and the presets boot in CI                                                                                                                                                                                                         |

What A does not give: two engines in one process would still share sessions, sockets and caches, because
those live in the core packages.

### B. Full instantiation, no module globals

- Every module-level holder in the runtime, its adapters, the binding and the five core packages becomes a
  member of an instance created by `createRuntime`: about 36 core-package singletons, 31 core-package `let`,
  18 core-package `Map`/`Set` holders, the 25 runtime slots and 7 mutable runtime `const` holders, 3 adapter
  slots, and the binding's 4 `let` and 12 caches.
- Every function that reaches one of those today takes the instance, or is created from it. In the core
  packages that is most of their 148 non-test source files; in `libs/runtime/core` most of its 130.
- The facade can no longer read a module slot. Hooks read the instance from the provider; the 511 non-hook
  calls outside components need the instance passed in, or a new `useRuntime()` at the nearest component and
  a parameter down to the call.

| Measure                | B                                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source files changed   | about 280 in the libraries (148 in the core packages, ~110 in `libs/runtime/core`, the adapters and the binding) plus the app files holding the 511 non-hook calls (a subset of the 429 that call the facade)                                     |
| App call sites changed | up to 511 of 1,080 (every non-hook call outside a component); the 569 hook calls can stay                                                                                                                                                         |
| Tests that break       | the 78 that reach a slot or platform holder, the 82 core-package test files that call singletons directly (47 auth, 10 session, 9 sync, 16 transport), and app tests whose mocks assume module calls; the 18 state-reset tests become plain tests |
| A9                     | 25 → 0, and the same count over the core packages → 0                                                                                                                                                                                             |
| Behaviour              | intended unchanged, but every session, socket and sync path is rewired                                                                                                                                                                            |
| Risk                   | high: the session, transport and sync code is where the hardest bugs of the past months were (revoked sessions, renewal races, socket slots); a rewire of all of it with no requirement asking for it                                             |

What B gives that A does not: two runtimes in one realm, and tests that need no module reset anywhere.

### The double export (either option)

Keep ADR-0378's surface, but make it a list: `index.ts` and `facade.ts` export named groups and an explicit
list of the headless names, with no `export *` whose names are shadowed. `public-surface.test.ts` already
checks "the same top-level names as `@chatic/runtime`, with its own `runtime`", so the change is caught if it
drops or adds a name. No app import changes (the 454 files keep their names). With option A the hook groups
stay as they are; with option B each group is rebuilt over the instance, and the list is rewritten anyway.

## Decision

**Option A, with the double-export cleanup.** No requirement needs a second runtime in a process: Studio, the
hub and the CLI all run one engine per profile per process, by decision (ADR-0405 decision 4, ADR-0416
decision 1). The owner confirmed on 2026-12-23 that no near-term plan has one page or one engine serve several
accounts or profiles.

1. **One default instance.** One `RuntimeInstance` holds what the 25 slots in `libs/runtime/core` hold today;
   one module slot keeps it, and `createRuntime` and `startRuntime` fill it. `logoutCallbacks.ts` reads the
   instance instead of its own copy of the engine. As built, the instance is created when its module loads
   and kept in a constant, not built by `createRuntime`: the platform facts and the host ports are handed in
   before `createRuntime` runs. The host ports' 13 slots stay module `let` bindings in
   `api/host/hostPorts.ts`, read through the group namespaces as ES module live bindings. Two things keep
   them there. A port is the very object the entry point published (`runtime.checkout` is
   `host.ports.checkout`), a guarantee the public-surface tests pin; a forwarding proxy, which could replace
   the seven object ports without a call-site change, would give it up. The push group's six members include
   values that are `null` on a host without them and the string `kind`, which no proxy can stand in for; an
   object of getters could, but runtime-react's push group would then have to build one beside its hooks, and
   runtime-react holds no logic outside hooks and components.
2. **An injectable facade.** runtime-react gains a `RuntimeProvider` that takes an engine; hooks read the
   provided engine and fall back to the default instance, and the non-hook facade calls read the default
   instance. No call site changes. As built, only the hooks that build from the engine directly take the
   provided one (`useHostControllers`, `useDeviceTokenRegistration`, `useSessionStalenessGuard`,
   `useCloudCredentialGuard`); every other hook goes through the headless commands and so reads the default
   instance, which makes the provider a test seam, not a way to run a screen on a second engine.
3. **One reset for tests.** `resetRuntime()` replaces `jest.resetModules` in the runtime-core tests that reset
   its state; `initAppRuntime` and `resetRuntimeEngine` stay as thin wrappers so the tests that use them keep
   working.
4. **The core packages keep their singletons.** Session, auth, transport, sync and data-repositories state stays
   one per process; pushing the instance into them is option B and is not part of this decision.
5. **runtime-react's surface becomes a list.** `index.ts` and `facade.ts` export named groups and an explicit
   list of the headless names (the domain's names through `@chatic/runtime/api/domain`, itself a list), with
   no `export *` whose names are shadowed; `public-surface.test.ts` holds it,
   and no app import changes.

## Consequences

- A9 goes from 25 to 13, not 1, and closes at 13 by owner decision (2026-12-23). The 13 left are the host
  ports' live bindings: moving the seven object ports would break the guarantee that `runtime.<port>` is the
  very object the entry point published, and moving the six push members would need logic in runtime-react
  outside its hooks and components (decision 1). The rest of the runtime's state sits in the default
  instance.
- Behaviour and bridge messages do not change; the change stays inside `libs/runtime/core` and
  `libs/runtime/react`, about 15 files.
- Two engines in one process would still share sessions, sockets and caches. An in-process multi-runtime need
  (an account hub in one page, an engine serving several profiles) reopens option B, which starts from the
  instance object this decision creates and moves into the core packages one package at a time, each its own
  decision.
- Option B is not rejected for good; it is not worth its risk without a need.

## Amendment (2026-12-28): the host-port slots are temporary, and runtime core takes no new module state

- The 13 host-port slots in `api/host/hostPorts.ts` are a deliberate, temporary trade-off, not the end state.
  They stay for the reasons in decision 1 while one window runs one account and one process runs the runtime
  once.
- Moving them into a runtime instance (`createRuntime()` returns an instance that holds the ports, and it is
  passed to the code that reads them) becomes the plan when any of these happens:
    - one window must hold two accounts or two clouds at once;
    - one process must run the runtime more than once;
    - parallel tests keep leaking slot state from one test into another.
- Until then, new code adds no module-level state to `libs/runtime/core/src`: state goes into the default
  `RuntimeInstance`, or into an object the caller creates and holds. The `runtimeModuleState` ratchet
  (`node scripts/ratchet.js check --only runtimeModuleState`, run by `yarn gate` and by CI) enforces this: it
  fails a change that raises A9 above its committed baseline of 13, and a change that lowers A9 lowers the
  baseline. The avatar host, its image loader and the upload memo, which a later feature had added as three
  module `let` bindings (A9 16), moved into the default instance under this rule, and A9 is back at 13.

## Amendment (2026-12-28): a host port added from now on is read through `runtime.ports()`

The amendment above and the port generator contradicted each other: `nx g @chatic/tools:port` bound each new port
to a fourteenth module `let`, so the ratchet refused what the generator wrote.

- `runtime` gets one more name, `ports()`. It returns the object the entry point published, `host.ports`, so
  `runtime.ports().<port>` is the very object that was published, the guarantee decision 1 keeps for `runtime.<port>`.
  It holds no state of its own, and before the publish it throws the error `host.ports` throws.
- The seven ports bound as `runtime.<port>` and the push members stay as they are, with their call sites. They can also be
  read through `ports()`, which answers the same objects. No port is added to them: a new port has no `runtime.<port>`.
- The public-surface tests of `@chatic/runtime` and `@chatic/runtime-react` name the seven bound ports and `ports`,
  and check every name in `HOST_PORT_NAMES` through `ports()`. `@nx/workspace-host-port-kind` reports a read of
  `kind` or `os` through `ports()` as it does through `runtime.<port>`.

Alternatives rejected:

- **One accessor per port, `runtime.<port>()`.** Each new port would widen the facades, and a port would be a value
  or a function depending on its age, under the same kind of name.
- **`runtime` as an object with getters.** `runtime.<port>` would keep its form, but `runtime` is a module namespace
  today; both packages would have to build the object by hand, and runtime-react holds no logic outside hooks and
  components.
- **A forwarding proxy.** Decision 1 already refused it: a proxy is not the published object.
- **Not counting host ports in the ratchet.** The slots would grow by one per port, against the amendment above.
