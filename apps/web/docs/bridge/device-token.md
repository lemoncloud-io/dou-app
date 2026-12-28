# device-token — the shell adapter that hands a push token to the runtime

A push can only reach this install once its device token is registered with the broker. The token
itself is native property: only the shell can ask FCM or APNs for one. This document covers the
files in `apps/web` that bridge that gap, and nothing else — **the registration policy is not the
app's**, it belongs to [`@chatic/runtime`](../../../../libs/runtime/core/docs/engine/push.md)
and is canonical there.

## Layout

```text
apps/web/src/
├── app/bridge/
│   ├── GlobalBridgeListener.tsx      mounts the hook app-wide, above the router
│   ├── useDeviceTokenRegistration.ts the delegate — the push port's token, the platform, the mirror
│   └── appBridge.ts                  `fetchPreference`, `savePreferenceConfirmed` (the mirror)
└── config/adapters/push.ts           the `push` port, `mobileShellPush(webClient)`: `deviceToken` asks the shell (`FetchFcmToken`, `prompt: false`)
```

The hook has one test (`useDeviceTokenRegistration.test.ts`). There is no
`DebugPushPage.tsx` and no `/debug/push` route to open: verification lives in the debug overlay's
Push screen — see [debug](../feature/debug/README.md).

## Responsibilities

| Layer                   | What it decides                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `apps/web` (this doc)   | How a token is obtained, which platform string to send, and where the durable record can be mirrored                       |
| `@chatic/runtime-react` | Whether to register at all: auth gating, once-per-install dedup, the record's shape and storage, the retry floor, the call |

The split is an inversion, the same one the socket auth delegate uses: the runtime never learns what
a shell is, and the shell never learns the policy. Where the `push` port has no `deviceToken` (a
browser) or the shell injected no platform, the delegate is `null` and the runtime hook is a no-op —
a plain browser tab registers nothing.

## What the app supplies

```ts
// apps/web/src/app/bridge/useDeviceTokenRegistration.ts
const deviceToken = runtime.push.deviceToken;
const platform = hostProfile().globals.CHATIC_APP_PLATFORM;
if (!deviceToken || !platform) return null; // browser → the runtime hook is a no-op

return {
    fetchDeviceToken: () => deviceToken.fetch().catch(() => null),
    subscribeTokenChange,
    platform,
    application: 'chatic',
    nativeRecordMirror,
};
```

Five fields, and each one is a decision:

- **`fetchDeviceToken`** is the whole reason this adapter exists. It reads the `push` port's
  `deviceToken` (the phone app's implementation asks the shell over `fetchFcmToken`), the same member
  the debug overlay's Push screen reads, so the two cannot disagree about whether this device has a
  token. The fetch never raises the OS prompt; asking is the [permissions](../feature/permissions/README.md)
  feature's job. A rejected fetch resolves to `null` rather than throwing — a missing permission is an
  ordinary outcome, and the runtime retries on the next trigger.
- **`subscribeTokenChange`** registers again at once when notifications are turned on
  (`bridge/permissionGrants.ts`), rather than at the next return to the app.
- **`platform`** is the injected `CHATIC_APP_PLATFORM`, as the host profile kept it at boot
  (`hostProfile().globals`). Shell globals are written before the web app boots, so the `useMemo` has
  no dependencies and resolves once. The push-mute toggle (`useDevicePushMute`) is supported under the
  same two conditions, since anywhere else the device was never registered and its write would fail.
- **`nativeRecordMirror`** is a durable home for the runtime's record, reached through the
  `pushRegistration` preference. Both halves are best-effort by design, for the reason below.
- **`stage` is deliberately absent.** A mobile build carries its stage in the flavour's
  `google-services.json`, so the broker's default is the right project. Desktop is the shell where
  omitting it is a bug — the contract for that is in the
  [runtime engine push doc](../../../../libs/runtime/core/docs/engine/push.md).

`installId` is not passed either. The runtime resolves device identity itself through
`useDynamicDeviceId`, the same source the socket side uses, so passing a second one from here would
introduce a way for the two to disagree.

## The token does not arrive as a global

Only `CHATIC_APP_PLATFORM`, `CHATIC_APP_DEVICE_ID` and `CHATIC_APP_INSTALLATION_ID` are injected
into the WebView, and `DeviceInfo` from `src/app/stores/useDeviceInfoStore.ts` has no token field. **Asking the
bridge is the only way to hold a token**: it is minted and rotated after the page has loaded, which a
boot-time global could not follow.

`deviceId` does arrive, but it is not the raw hardware id: the shell concatenates the Firebase
installation id onto it. That lookup is asynchronous, so a very early read can see the raw id alone.
`installId` (`CHATIC_APP_INSTALLATION_ID`) stays the raw id. The mobile side of that composition is
documented in [apps/mobile](../../../mobile/README.md).

## The mirror is allowed to fail

The record decides whether `reg-dev` is called at all, so it has to outlive the WebView's own
storage — a cache clear would otherwise read as "never registered" and re-register every device it
touched. The native `pushRegistration` preference is that second copy.

Writes go through the shell's bridge allowlist, which every app this page runs in has the key on. A
failed write or read is swallowed all the same; the runtime keeps its web-storage copy and behaves
exactly as it does without a mirror.

## Where it is mounted

`GlobalBridgeListener` — rendered once in `app.tsx`, outside the router. The hook needs no route
context, and mounting it above the router means a push token is registered on a login that happens
on any screen. The same listener owns the device-info update reaction and the foreground
resume-overlay dismiss; nothing else.

Mounting is the app's choice rather than the runtime's, because the delegate needs shell context
that a zero-argument host cannot supply.

## Notes for implementers

- `POST /users/0/reg-dev` is built by `libs/foundation/http`'s `users` gateway, and production reaches it from
  the runtime engine's `PushRegistration`, which calls the gateway directly. The app never calls it
  itself — the debug screen's check is the one exception, and it calls the same gateway method
  through `runtime.push.useRegisterDeviceTokenMutation()`, so it confirms the record production
  actually writes.
- **There is no read-only "is my device registered" endpoint.** Confirming registration means an
  idempotent re-register and reading `User.endpoint` / `registeredAt` off the response, which can
  update server state. That is what the debug overlay's Push screen does.
- A delegate whose identity changes every render will not re-subscribe to token changes; the runtime
  reads `subscribeTokenChange` once, when the registration starts.

## Further reading

- [runtime engine push](../../../../libs/runtime/core/docs/engine/push.md) — the registration policy,
  the record's two tiers, the triggers, and the endpoint-recovery trade it accepts
- [notifications](./push-navigation.md) — what happens to a push once it arrives
- [debug](../feature/debug/README.md) — the overlay screen that checks registration on a real device
- [apps/mobile](../../../mobile/README.md) — permission prompts, token issuance, notification
  channels
