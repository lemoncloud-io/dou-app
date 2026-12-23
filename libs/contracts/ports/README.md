# @chatic/ports

**The contracts between the runtime, the features and the platform they run on.** A port is a type: what
one side asks of the other, with no implementation. This package collects every port in one place so
that an implementation (a browser, a mobile shell, a desktop shell, a Node process) can be written
against the contract alone, without the runtime's assembly in reach and, for the host ports' own
members, without the shell's wire format (the gaps are listed at the end)
([ADR-0375](../../../docs/adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md)).

```text
libs/contracts/ports/src/
├── index.ts          the package barrel — every name below
├── runtime.ts        RuntimePorts: what the engine borrows from the platform
├── storage.ts        KeyValueStore, SessionStoragePorts, StoragePorts
├── auth.ts           AuthPlatformPorts
├── transport.ts      TransportPlatformPorts, and the socket it opens (SocketLike)
├── upload.ts         PutPort, ShellFilePutPort: the put a files port carries
├── db/               DbPort and DbTable, the cache rows (CacheType, the Cache*View models, queries),
│                     its search and metrics sources, and DataContext
└── host/             HostPorts: what a feature asks of the host
    ├── ports.ts      HostPorts, HostPortName, HostKind, ShellOrBrowser, HostOs
    ├── checkout.ts   CheckoutPort — store · web · none
    ├── media.ts      MediaPort — picker, photo library, video conversion, camera permission, camera, images
    ├── files.ts      FilesPort — put, and the app's file transfers
    ├── links.ts      LinksPort — open, copy, image copy, share sheet and intake, contacts, SMS, link preview, sub web view
    ├── appShell.ts   AppShellPort — the frame around the app: haptics, preferences, badges, icons, updates
    ├── signIn.ts     SignInPort — provider sign-in and sign-in through the OAuth relay
    ├── diagnostics.ts DiagnosticsPort — debug switch, boot metrics, pending reports
    └── push.ts       PushPort — notification feed, device token, renewal, local banner
```

## Two kinds of port

|                          | Runtime ports                                                                                              | Host ports                                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Type                     | `RuntimePorts`                                                                                             | `HostPorts`                                                                                                              |
| Members                  | `storage` · `transport` · `auth` · `db` · `foreground`                                                     | `checkout` · `media` · `files` · `links` · `appShell` · `signIn` · `diagnostics` · `push`                                |
| Read by                  | the engine (`@chatic/runtime`'s `createRuntime`)                                                           | features, as `runtime.<port>`                                                                                            |
| When a platform lacks it | not possible: every field is required, and `RuntimePortsAreRequired` stops compiling if one turns optional | the member is `null`, or `checkout.kind` is `'none'`; `HostPortMembersAreRequired` stops compiling if one turns optional |
| Published by             | the app's entry, through `startRuntime` (which calls `createRuntime`)                                      | the app's entry, through `startRuntime` (which calls `host.publish`)                                                     |

Every runtime port's type is declared here, and the core package that reads it re-exports it under the name
it always had: `StoragePort` (`SessionStoragePorts` in `@chatic/session`, the runtime's `device` store and `tab`),
`TransportPort` (`TransportPlatformPorts` in `@chatic/transport`), `AuthPort` (`AuthPlatformPorts` in
`@chatic/auth`), `DbPort` (`@chatic/data-local`'s `DbPort` and `LocalCachePorts`; `CachePort` stays as an alias) and
`ForegroundPort`. The older names stay as aliases (`ForegroundSignal`, `RuntimeStorePorts`, and the core packages'
own), so nothing that already names a port changes.

**Storage is four roles, a store each.** `StoragePorts` names them — `secret` (the session's tokens),
`plain` (the session's values that are not secret), `device` (what lives as long as the device, such as
sync cursors) and `tab` (what ends with the tab, such as a small cache domain) — over one contract,
`KeyValueStore`, declared here and re-exported by [`@chatic/storage-compose`](../../storage/compose/README.md),
whose stores implement it. The runtime's `StoragePort` requires all four, so every app's
storage adapter hands a `tab` store.

**The db port is `RuntimePorts.db`.** Its type is `DbPort`: the outbox and other rows that must not expire
live there too, so the port is the medium, not the policy (ADR-0375 decision 5). The apps declare it as
`ports: { db: … }`, its adapters are `port: 'db'` with ids `db.<adapter>`, and the saved choice is `port.db`. A
choice saved before the rename, under `port.cache` with a `cache.<adapter>` id, is still read: config reads it
when `port.db` holds nothing and hands it on as `db.<adapter>`. The `cache` module, the data settings under
`data.cache` and the bridge's cache messages keep their names; they are the policy and the wire, not the port.
The rows the port stores (`CacheModelMap`) and the queries it answers (`CacheQueryMap`) are declared here, and
`@chatic/bridge-messages` re-exports them for the cache messages that carry them.

`@chatic/runtime` re-exports these types from the modules that used to define them (`src/engine/ports.ts`,
`src/api/host/`), under the same names, and so do `@chatic/runtime` and `@chatic/runtime`, which
re-export those folders. A caller can keep importing from there; a new implementation imports
from here.

## Rules

- **Types only.** No value, no function, nothing that runs. A bundler or a test runner never has to
  resolve this package: every import of it is erased. The one value the host ports need,
  `HOST_PORT_NAMES`, stays in `@chatic/runtime` (`src/api/host/ports.ts`), which publishes the ports; the
  type `ListsExactly` here is what checks that such a list names every port and nothing else.
- **The lowest layer.** Tagged `layer:contract · platform:any · formfactor:any`, below the foundation and the
  core packages, which take their port types from here
  ([ADR-0447](../../../docs/adr/0447-port-contracts-have-one-source-and-two-error-conventions.md)). It imports
  no other `@chatic/*` package; the root `eslint.config.mjs` holds that as the layer constraint, and a
  `no-restricted-imports` block refuses `@chatic/bridge-messages` here outright.
- **Domain types, not bridge payloads.** `@chatic/bridge-messages` is refused outright. A port member
  that used to take a bridge payload takes a domain type of the same shape declared here
  (`PickedAttachments`, not `OnPickAttachmentsPayload`), so an implementation outside a WebView does not
  need the wire vocabulary. Converting a payload to a domain type belongs in the implementation that
  speaks the wire. The other way round is allowed: a bridge payload a
  port also carries is declared in `@chatic/bridge-messages` as an alias of the domain type
  (`OnPickAttachmentsPayload = PickedAttachments`), so the two cannot drift and an adapter passes it through
  unchanged. The two messages composed with the bridge envelope (the current purchases, the provider sign-in
  outcome) are checked at typecheck by `@chatic/runtime`'s `src/api/host/contractShapes.spec.ts`.
- **No UI framework.** React and React Native are refused, and so is `react-native-iap`: the store
  product and purchase are domain types holding only the fields a reader outside the store
  implementation uses. A store's own object satisfies them, so the app-store checkout passes it through
  unchanged and casts it back where the store library takes its own type (`finishTransaction`).
- **Two web-platform types.** `File` and `AbortSignal` (the upload port) are named as they are, and
  each host's own definition applies. The build keeps `lib: ["es2022"]` and declares the two names,
  empty, in `src/web-platform.d.ts`, so naming any other DOM type here does not compile. The auth port
  passes the home address as a query string, not as `URLSearchParams`.

## What is still shaped like the wire

The domain types copy the payload shapes exactly, so these still read as the shell's answers rather
than a platform-neutral model:

- `ProviderSignInOutcome` is the whole `OnOAuthLogin` message — `type`, `success`, `error`, `data`, and
  the envelope's optional `refId`, `version` and `nonce` — because a screen's handler takes that message
  as it is.
- The cache rows (`db/views.ts`) are the backend API's views (`@lemoncloud/chatic-socials-api`,
  `@lemoncloud/chatic-backend-api`) with the cache's own fields, imported as types: they are what the server
  sends and what every cache engine stores.
- `SmsResult`, `UrlMetadata` and `ContactsReadout` carry a `success` flag or a `permission` field the
  way the shell reports them.

Narrowing any of them changes an adapter or a screen, so each waits for the step that moves its
implementation.
