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
└── host/             HostPorts: what a feature asks of the host
    ├── ports.ts      HostPorts, HostPortName, ShellOrBrowser, HostOs
    ├── checkout.ts   CheckoutPort — store · web · none
    ├── media.ts      MediaPort — picker, photo library, video conversion, camera permission, images
    ├── files.ts      FilesPort — put, and the app's file transfers
    ├── links.ts      LinksPort — open, copy, share sheet and intake, contacts, SMS, link preview, sub web view
    ├── appShell.ts   AppShellPort — the frame around the app: haptics, preferences, badges, icons, updates
    ├── signIn.ts     SignInPort — provider sign-in and sign-in through the OAuth relay
    ├── diagnostics.ts DiagnosticsPort — debug switch, boot metrics, pending reports
    └── push.ts       PushPort — notification feed, device token, renewal, local banner
```

## Two kinds of port

|                          | Runtime ports                                                                                              | Host ports                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Type                     | `RuntimePorts`                                                                                             | `HostPorts`                                                                               |
| Members                  | `storage` · `transport` · `auth` · `db` · `foreground`                                                     | `checkout` · `media` · `files` · `links` · `appShell` · `signIn` · `diagnostics` · `push` |
| Read by                  | the engine (`@chatic/runtime`'s `createRuntime`)                                                           | features, as `runtime.<port>`                                                             |
| When a platform lacks it | not possible: every field is required, and `RuntimePortsAreRequired` stops compiling if one turns optional | the member is `null`, or `checkout.kind` is `'none'`                                      |
| Published by             | the app's entry, through `startRuntime` (which calls `createRuntime`)                                      | the app's entry, through `startRuntime` (which calls `host.publish`)                      |

Each runtime port has a short name beside the one its owning package gave it: `StoragePort`
(`SessionStoragePorts`, the runtime's `device` store and `tab`), `TransportPort` (`TransportPlatformPorts`),
`AuthPort` (`AuthPlatformPorts`), `DbPort` (`LocalCachePorts`; `CachePort` stays as an alias) and `ForegroundPort`. The older names
stay as aliases (`ForegroundSignal`, `RuntimeStorePorts`, and the core packages' own), so nothing that
already names a port changes.

**Storage is four roles, a store each.** `StoragePorts` names them — `secret` (the session's tokens),
`plain` (the session's values that are not secret), `device` (what lives as long as the device, such as
sync cursors) and `tab` (what ends with the tab, such as a small cache domain) — over one contract,
`KeyValueStore`, re-exported here from [`@chatic/storage-compose`](../../storage/compose/README.md). The
contract is declared there, in the foundation, because the core packages declare their own ports against
it and may not take it from this package yet: this package still imports them, so the edge would be a cycle
([ADR-0447](../../../docs/adr/0447-port-contracts-have-one-source-and-two-error-conventions.md)). The runtime's `StoragePort` requires all four, so every app's
storage adapter hands a `tab` store.

**The db port is `RuntimePorts.db`.** Its type is `DbPort`: the outbox and other rows that must not expire
live there too, so the port is the medium, not the policy (ADR-0375 decision 5). The apps declare it as
`ports: { db: … }`, its adapters are `port: 'db'` with ids `db.<adapter>`, and the saved choice is `port.db`. A
choice saved before the rename, under `port.cache` with a `cache.<adapter>` id, is still read: config reads it
when `port.db` holds nothing and hands it on as `db.<adapter>`. The `cache` module, the data settings under
`data.cache` and the bridge's cache messages keep their names; they are the policy and the wire, not the port.

`@chatic/runtime` re-exports these types from the modules that used to define them (`src/engine/ports.ts`,
`src/api/host/`), under the same names, and so do `@chatic/runtime` and `@chatic/runtime`, which
re-export those folders. A caller can keep importing from there; a new implementation imports
from here.

## Rules

- **Types only.** No value, no function, nothing that runs. A bundler or a test runner never has to
  resolve this package: every import of it is erased. The one value the host ports need,
  `HOST_PORT_NAMES`, stays in `@chatic/runtime` (`src/api/host/ports.ts`), which publishes the ports.
- **The lowest layer.** Tagged `layer:contract · platform:any · formfactor:any`, below the foundation and the
  core packages, which may take their port types from here
  ([ADR-0447](../../../docs/adr/0447-port-contracts-have-one-source-and-two-error-conventions.md)). Until it
  imports no core or foundation package, it still takes the runtime ports' types from `layer:foundation` and
  `layer:core-lib` packages, and no package it reaches may import it, or the graph has a cycle. The root
  `eslint.config.mjs` holds the layer constraint, and a `no-restricted-imports` block that lets this package import
  a `@chatic/*` package only with `import type`.
- **Domain types, not bridge payloads.** `@chatic/bridge-messages` is refused outright. A port member
  that used to take a bridge payload takes a domain type of the same shape declared here
  (`PickedAttachments`, not `OnPickAttachmentsPayload`), so an implementation outside a WebView does not
  need the wire vocabulary. Converting a payload to a domain type belongs in the implementation that
  speaks the wire. While the shapes are equal, an adapter that passes a payload through compiles
  unchanged; `@chatic/runtime`'s `src/api/host/contractShapes.spec.ts` checks at typecheck that every one
  of them is still exactly equal (no extra optional field, `readonly` or `any` slips through).
- **No UI framework.** React and React Native are refused. The one exception is
  `checkout.ts`, whose store product and purchase are still `react-native-iap`'s own types, imported as
  types with an `eslint-disable` that says why. They become domain types when the app-store checkout
  family owns that conversion.

## What is still shaped like the wire

The domain types copy the payload shapes exactly, so these still read as the shell's answers rather
than a platform-neutral model:

- `ProviderSignInOutcome` is the whole `OnOAuthLogin` message — `type`, `success`, `error`, `data`, and
  the envelope's optional `refId`, `version` and `nonce` — because a screen's handler takes that message
  as it is.
- `StoreProduct` and `StorePurchase` are `react-native-iap`'s types (above).
- `DbPort` (`CachePort`) is `@chatic/data-*`'s `DbPort` (`LocalCachePorts`), keyed by the bridge's `CacheType`, and `FilesPort`'s
  `put` and `putShellFile` come from `@chatic/data-*`'s upload types, which import bridge-messages: the
  wire vocabulary still reaches a contract reader through `@chatic/data-*`.
- `SmsResult`, `UrlMetadata` and `ContactsReadout` carry a `success` flag or a `permission` field the
  way the shell reports them.

Narrowing any of them changes an adapter or a screen, so each waits for the step that moves its
implementation.
