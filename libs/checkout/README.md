# checkout — the `checkout/*` family

**The two ways the app sells a subscription: through a store, or through a payment provider.** A feature asks
the host's `checkout` port and reads its `kind`, which names the method — `store`, `web` or `none` — not the
host. The packages here do the selling; the host family publishes the port
([ADR-0375](../../docs/adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md)).

## Ports

`CheckoutPort` in [`@chatic/ports`](../contracts/ports/README.md) (`libs/contracts/ports/src/host/checkout.ts`),
one of the host ports. `StoreProduct`, `StorePurchase` and `StorePurchaseError` are domain types there too.

## Implementations

| Package                                       | Folder   | Holds                                                                    | Platform |
| --------------------------------------------- | -------- | ------------------------------------------------------------------------ | -------- |
| [`@chatic/checkout-store`](./store/README.md) | `store/` | App Store and Google Play subscriptions through `react-native-iap`       | mobile   |
| [`@chatic/checkout-web`](./web/README.md)     | `web/`   | the payment provider's calls and windows, for the web app's own checkout | web      |

Both are `layer:adapter` and `formfactor:any`. The port a page publishes is assembled in the host family: the
browser's in [`@chatic/host-web-browser`](../host/web/browser/README.md), the phone shell's store checkout in
`@chatic/host-web-mobile-shell`, and the choice between them in `@chatic/runtime-hybrid-web`.

## Contract suite

None of its own yet. `runHostPortsContract` checks that every published `checkout` has a known `kind` (see
[`libs/host/`](../host/README.md#contract-suite)).
