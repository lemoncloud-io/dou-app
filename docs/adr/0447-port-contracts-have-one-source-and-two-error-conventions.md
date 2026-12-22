# ADR-0447: Port contracts have one source, and two error conventions

> Status: Accepted · Decided: 2026-12-21 · Implemented: in steps that each change no behaviour and no wire message,
> starting with `refactor/hardening-p2-contract-layer` (the layer order)
> · Scope: `@chatic/ports`, `@chatic/bridge-messages`, the core packages' platform ports and every implementation
> of a port
> · Amends: [ADR-0444](./0444-ui-bridge-feature-and-app-layers-take-only-the-layers-they-use.md) and
> [ADR-0377](./0377-every-project-carries-a-layer-a-platform-and-a-form-factor-tag-and-folders-group-families.md)
> decision 1 (the place of `layer:contract` in the order of the `layer:*` axis)

## Context

[ADR-0375](./0375-platform-implementations-live-in-libs-as-families-of-one-port.md) gathered every port into
`@chatic/ports`, but the contract still has two sources. A host port's domain type is a copy of a bridge payload
(`PickedAttachments` beside `OnPickAttachmentsPayload`), kept equal by a typecheck test, and the native services in
`apps/mobile` implement the bridge's shapes, not the port's. Implementation types reach the contract:
`react-native-iap`'s product and purchase, the DOM's `URLSearchParams` in the auth port, the whole `OnOAuthLogin`
message as the sign-in outcome, and the bridge's `CacheType` as the db port's key.

The contract also sits in the wrong place in the layer order. ADR-0377 put `layer:contract` above `layer:core-lib`,
so `@chatic/ports` imports its runtime ports from the core packages (`AuthPlatformPorts`, `TransportPlatformPorts`,
`SessionStoragePorts`, `DbPort`, and `@chatic/data-model`'s `PutPort` and `ShellFilePutPort`) and its storage
contract from the foundation (`KeyValueStore`). A core package or
`@chatic/bridge-messages` cannot take a type from the contract, so the contract cannot be their source.

And ports fail in about five ways: rejecting with an `Error`, rejecting with a plain `{ code, message }` object,
resolving `undefined` or `null`, resolving an object with a `success` flag, and resolving a result union.

## Decision

1. **The contract has one source, `@chatic/ports`.** A port owns its domain types. A bridge message that carries a
   port's value is declared from the port's type, and every native implementation of a port implements the
   port's type: the `@chatic/host-mobile` services, and those still in `apps/mobile` (`services/`, `bridge/`,
   `hooks/`) until they move to their family (ADR-0375). A message keeps its exact shape on the wire: deriving it from the port changes
   where its type is written, never what is sent.
2. **Ports fail in one of two ways.** A port whose failure is a normal outcome the caller branches on — checkout and
   payment, sign-in and OAuth, files — returns a result union. Every other port throws an `Error` subclass.
   Nothing rejects with a plain object, and nothing reports failure through `undefined` or a `success` flag.
3. **`layer:contract` is the lowest layer.** `layer:foundation` and `layer:core-lib` may depend on it, so the core
   packages and `@chatic/bridge-messages` take their port types from `@chatic/ports`. The contract itself depends
   on nothing but other contracts once its imports of the core and foundation packages are gone; until then its allow-list keeps
   `layer:foundation` and `layer:core-lib`, and the step that moves the last of those types in narrows it.

## Alternatives

- **Keep the contract above the core packages and copy the shapes downward.** That is today's arrangement, with a
  test per copied type; every new port adds another copy and another test.
- **Tag `@chatic/ports` as `layer:foundation`.** It would give the same edges without changing the order, but the
  contract would stop being a layer of its own, and the foundation's allow-list would no longer say what the
  foundation is.
- **Let `@chatic/bridge-messages` stay the source and make ports re-export it.** An implementation outside a
  WebView (Node, a desktop shell, a test fake) would then need the wire vocabulary to implement a contract.
- **One error convention for every port (always throw).** Cancelling a purchase or a sign-in is not an error to
  its caller, and a thrown value carries no type, so every caller would re-derive the cases from a code string.

## Consequences

- The steps run in an order the dependency graph forces: every core package `@chatic/ports` imports reaches
  `@chatic/bridge-messages` or `@chatic/storage-compose`, so `@chatic/ports` must stop importing all of them before
  any of them, or the bridge vocabulary, imports it. The runtime ports, their types and the upload put types move
  into `@chatic/ports` in one step, until it imports no core or foundation package; the packages that declared
  them re-export them under the same names.
- A port member whose callers branch on today's failure shape (a purchase rejected with a `code`, a sign-in
  outcome typed as the `OnOAuthLogin` message) changes together with those callers.
- The contract-shape test in `@chatic/runtime` shrinks as each payload is declared from its port type, and ends
  when no payload is a copy.
