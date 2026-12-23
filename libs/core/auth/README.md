# @chatic/auth

**Getting a session, keeping it, and ending it.** Logging in, entering a cloud, renewing a lapsing
credential on every socket slot, signing a device in from another device, and tearing a session down
— the use cases that write the stores in [`@chatic/session`](../session/README.md), and the wiring that
authenticates the slots of [`@chatic/transport`](../transport/README.md). It was cut out of
`@chatic/runtime` as the last layer below the app (ADR-0253), beside [`@chatic/sync`](../sync/README.md):
neither imports the other.

What a screen mounts to use any of this is not here. The hooks — `useLogin`, `useSwitchCloudSession`,
the two credential guards, the pairing hooks — are @chatic/runtime's
([its session doc](../../runtime/core/docs/session/README.md)).

## Who imports it

`@chatic/runtime`, whose `session` and `connection` facade groups and hooks are built on it. **Apps
do not**: they reach the session through `runtime.session`. The barrel sells the session writers and
the renewers, which an app must not reach around the use cases; the root eslint config closes the
package to apps and to the libs outside the runtime stack, and the packages below it refuse it in
their own configs.

Production code imports the barrel only. A test in @chatic/runtime may name a file —
`jest.mock('@chatic/auth/socket/bootstrapSocketConnection', …)` — because a mock has to replace the
file every importer reaches, this package's own modules included. This package reads
`@chatic/session` and `@chatic/transport` the same way.

## Layout

```text
libs/core/auth/src/
├── index.ts                    the package barrel
├── platform.ts                 the ports the platform fills: the address, and the way home at logout
├── testing/platform.ts         `fakeAuthPorts()` — a jsdom page's ports, for tests in any package
├── session/   22 files · 12 tests  the relay and cloud sessions, token exchange, teardown, the SDK delegate's material
├── pairing/    7 files · 7 tests   device pairing: the request flow, paired clouds, the secondary-device check, errors
├── socket/    21 files · 19 tests  booting, re-authenticating, renewing and ending the socket slots' sessions
├── signing/    3 files · 2 tests   the lemon HMAC formula — a leaf that imports nothing from this package
└── utils/      2 files · 2 tests   Coalescer · Throttle — the concurrency guards the renewals use
```

`Coalescer` and `Throttle` sit here because the guards they generalise were auth's; @chatic/runtime's
hooks that share them depend on this package anyway.

They are two primitives because they answer different questions:

- **`Coalescer`** shares one in-flight attempt among concurrent askers, who all get the same answer.
  With `memoMs` a just-settled answer also serves the next caller for that long. That is a burst
  absorber, not a cache: past a few seconds it would answer for a state it can no longer vouch for.
  A rejection is never memoized, because it means the attempt produced no answer, so the next caller
  gets a fresh attempt. `forgetResult()` drops the memo and leaves an attempt in flight shared.
- **`Throttle`** is a synchronous "may I fire now?" with a minimum gap, optionally doubling up to a
  ceiling until `reset()`. The first call always grants, so a cold start is not delayed. A refusal means
  "skip this trigger", not "here is a value", which is why it is not a mode of `Coalescer`: the
  terminal-expiry resume gate lives inside a message handler and answers synchronously.
- The numbers belong to the callers, which hold the policy (the resume gate's 30 s to 5 min growth, the
  relay refresh's 3 s memo); these classes hold the mechanism.

## Rules

1. **The use cases are the only writers of the session.** `@chatic/session`'s barrel sells the raw
   stores so that this package can write them; nothing above writes a store directly.
2. **No server call bypasses a repository.** Login, token exchange and site selection go through
   the `AuthRepository`, which `createRuntime()` hands down (`authRepositorySource`) because the
   graph that holds it is assembled in @chatic/runtime.
3. **Nothing here refreshes a credential or builds an `auth.update` packet.** The SDK's auth
   controller owns both; @chatic/runtime's `refreshAbsence.test.ts` and `authUpdateAbsence.test.ts` walk
   this package's source and fail on the string.
4. **Sync is beside this package, not below it.** The eslint config refuses `@chatic/sync`, and sync's
   refuses this package.
5. **`socket/types.ts` holds no values.** The barrel exports it whole.
6. **Nothing here imports `@chatic/bridge-*`.** The eslint config refuses it, type-only imports
   included, and `logger` comes from `@chatic/logger`. Signing in and keeping a session alive must
   not need a WebView bridge to exist, so this package can run in a runtime that has none.
7. **Where the app is open comes through `authPlatform`, and there is no default.** Ending a session
   is a navigation in a page, and the boot reads the flag it carries back off the address; a native
   process has neither. So `AuthPlatformPorts` (declared in `@chatic/ports`, re-exported from [`platform.ts`](./src/platform.ts)) has two:
   `currentSearch()` — the address's query string, which the boot sweep and `preserveUrl` read — and
   `leaveToHome(query)` — the navigation at the end of `clearAndRedirect`, given the home address's
   query string without its `?` (`logout=1`, and the kept sign-in parameters). In a page
   (`auth.location` in `@chatic/runtime-web`) they are `location.search` and
   `location.replace('/?<query>')`. In React Native (`auth.mobile` in
   `@chatic/runtime-mobile`) there is no address: `leaveToHome` saves the parameters in the plain store
   and hands over to the app's own way home, and the next boot's `currentSearch` answers them — the
   second lifetime a page gets from its navigation. Used before it is configured, `authPlatform.ports()` throws and
   names `createRuntime`; the boot sweep reads it outside its storage `try`, so a missing wiring fails
   the boot rather than skipping the sweep.

    The user agent the socket signature is computed over is **not** an auth port: it is the transport's
    `device().userAgent`, the value a native socket sends on its handshake. The server checks the two
    against each other, and one source is what keeps them equal.

    One browser read is left: a logout in a shell whose vault was unavailable earlier also clears the
    tokens that run left in the tab's `sessionStorage` (`WebStore.session()` in `relaySession.ts`). It
    only runs when the secret store is the shell's vault, and outside a page `WebStore` answers with a
    memory store, so it does nothing there.

8. **Nothing here reads a page.** The package compiles without the DOM's types (`lib: ["es2022"]` in
   `tsconfig.lib.json`) and the root lint refuses the page's globals, because it runs in the native
   process too; what the platform answers comes through rule 7's ports and the transport's.

9. **`signing/` is a leaf.** The HMAC formula imports `crypto-js` alone — no workspace package and
   no file from the rest of this one — and reads no global, so it can leave the package in one move.
   `signing/purity.test.ts` holds that by reading the folder's sources. It was the separate package
   `@chatic/auth-sign` until this package took it in; why, and the formula itself, are in
   [signing.md § The formula](./docs/socket/signing.md#the-formula).

## Documents

| Doc                                                        | Covers                                                                                                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/session/](./docs/session/README.md)                  | The use cases: relay and cloud sessions, the token exchange and its cache, teardown                                                          |
| [docs/pairing/](./docs/pairing/README.md)                  | Device pairing: the request flow, paired clouds and their checks, the secondary-device rule                                                  |
| [docs/invite/](./docs/invite/README.md)                    | Cloud invites: the phone check before accepting, saving clouds joined without sign-in, and whose each cloud record is                        |
| [docs/socket/](./docs/socket/README.md)                    | Staying authenticated on every socket: who owns what, the status truth table, booting, re-auth, renewal, background tokens, ending a session |
| [docs/socket/signing.md](./docs/socket/signing.md)         | The per-server `authId` / signature / writeback contract, and the HMAC formula                                                               |
| [docs/socket/live-socket.md](./docs/socket/live-socket.md) | Why a socket that is already connected is changed the way it is: identity swap, refresh writeback, cloud renewal and exit, wake order        |

## Testing

```bash
npx jest --config libs/core/auth/jest.config.js
npx tsc -b libs/core/auth/tsconfig.json
```
