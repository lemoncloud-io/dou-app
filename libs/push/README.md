# push — the `push/*` family

**The native end of push: the device token, the permission, and the pushes as they arrive.** A page asks for
push through the host's `push` port; on the phone and the desktop the shell does the work with one of these
packages. A browser tab pushes through neither;
the desktop app and the dou sidecar use `push-desktop`
([ADR-0375](../../docs/adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md)).

## Ports

`PushPort` in [`@chatic/ports`](../contracts/ports/README.md) (`libs/contracts/ports/src/host/push.ts`): the
notification feed, the device token, its renewal and the local banner. The page side of the port is in the host
family (`push.ts` in [`host/web/mobile-shell`](../host/web/mobile-shell/README.md) and
[`host/web/desktop-shell`](../host/web/desktop-shell/README.md)); the packages here are what those ask over the
bridge.

## Implementations

| Package                                       | Folder     | Holds                                                                     | Platform       |
| --------------------------------------------- | ---------- | ------------------------------------------------------------------------- | -------------- |
| [`@chatic/push-mobile`](./mobile/README.md)   | `mobile/`  | FCM token, permission, Android channels, badge, foreground and tap events | mobile         |
| [`@chatic/push-desktop`](./desktop/README.md) | `desktop/` | FCM registration and the incoming pushes in a Node process                | desktop · node |

Both are `layer:adapter` and `formfactor:any`. The push avatar renderer that still sits in the phone app moves
into `@chatic/push-mobile`.

## Contract suite

None of its own yet. The page side is checked by `runHostPortsContract` with the rest of the host ports (see
[`libs/host/`](../host/README.md#contract-suite)); each package here has unit tests of its own.
