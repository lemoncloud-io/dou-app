# permissions — explaining, asking for and turning on a device permission

`apps/web/src/app/features/permissions` is the one place the web decides what to do about the five device
permissions: notifications, camera, microphone, photos and contacts. Screens hand it the feature they want
to open; it asks, explains or sends the person to the phone's settings, and opens the feature once it may.

## Layout

```text
features/permissions/
├── pages/AppPermissionsPage.tsx     /mypage/settings/permissions — the five permissions and their state
├── components/
│   ├── PermissionGuideHost.tsx      mounted once in AppRuntime; draws the open guide and hears the app return
│   ├── PermissionGuideScreen.tsx    the full-screen guide (reason, ask again, settings)
│   ├── PermissionArtwork.tsx        what turning it on lets the person do, one drawing for each kind
│   ├── PermissionNotice.tsx         the notice row a screen keeps while a permission is off
│   └── PermissionResumeRunner.tsx   after an iPhone restart: back to the room, and one toast
├── hooks/                           usePermissionGate (start a feature) · usePermissionStatus (draw a state) ·
│                                    useNotificationReason (home's first question)
├── lib/
│   ├── permissionDecision.ts        the rules, as pure functions
│   ├── permissionGate.ts            the flow: read, ask, guide, return, open
│   ├── permissionMemory.ts          what is kept on the device: refusals, and the place to come back to
│   ├── guideMotion.ts               the guide's entrance and artwork timings
│   └── permissionCopy.ts            the copy key of a kind
└── stores/usePermissionStore.ts     the last read states and the open guide
```

## What a tap does

| State read (`permissions.status`) | Refused before | What happens                                      |
| --------------------------------- | -------------- | ------------------------------------------------- |
| `GRANTED`, `LIMITED`              | —              | the feature opens                                 |
| `DENIED`                          | no             | the OS prompt                                     |
| `DENIED`                          | yes            | the guide with **Allow**, then the prompt         |
| `BLOCKED`                         | —              | the guide with **Open Settings**                  |
| `UNAVAILABLE`                     | —              | a toast; there is no switch to send the person to |
| nothing (an older app)            | —              | the feature opens and finds out by itself         |

- **A refusal at the prompt is answered with one toast.** A guide straight after a no reads as arguing.
  The next tap brings it. Android's last refusal is the exception: only Settings can undo it, so its guide opens.
- **The page keeps the refusal.** Android reports the same `DENIED` before the first question and after a
  first refusal; the record (`ui.permissionsRefused`) tells them apart, and is dropped once the permission is on.
  Notifications are the exception: the record is also written when they read as on, and kept, because
  notifications turned off in Android's Settings read as `DENIED` too. Camera and microphone cannot do the
  same: "only this time" ends as `DENIED` as well.
- **The camera is asked for even when an older app cannot say**, because Android's WebView drops the
  camera silently ([native-request-rules](../../bridge/native-request-rules.md#permissions)).
- **Coming back only reads.** It never shows a prompt. Still off, the guide stays as it is; on, it says so,
  holds for 600 ms, slides away and the feature opens.
- **A feature refused by itself** calls `refused`, which shows the same guide. That is how an app without
  `GetPermissionStatus` gets there. It answers `false` when the permission is on after all — the iPhone's
  WebView has a camera question of its own — and the feature then says what failed.
- **A guide belongs to the screen that opened it.** When the page moves on, it closes and opens nothing.
- **An iPhone back swipe does nothing over the guide**, as over the other dialogs. The guide has an invisible
  `Dialog.Overlay` for this: it locks the page's touch moves, and without it the web view takes the swipe and
  leaves the room under the guide. The overlay takes no taps, so the page works while the guide slides away.

## Opening the feature

`start({ onReady, opensBeneath, alternative })`. A web screen such as the album opens beneath the guide, so
sliding away reveals it. The camera is the app's own screen and would cover the guide, and the voice sheet
would sit over it, so both open after the guide is gone. `alternative` is the other way to the same goal,
such as the album for the camera.

## When the phone restarts the app

An iPhone ends the app when its camera permission changes in Settings, so nothing hears the return. Before
Settings opens, the kind and the path are kept (`ui.permissionResume`) for ten minutes. On the next launch,
if the permission is on, the page returns to that room and says so. It opens no camera by itself.

## Notifications

- Home shows the reason screen once a launch, after sign-in and onboarding, when nobody has asked yet. Its
  one button leads to the OS prompt.
- Registering for push never asks ([device-token](../../bridge/device-token.md)). A grant registers at once
  through `bridge/permissionGrants.ts`.
- The notification settings screen draws its switch off and still while the phone has notifications off, and
  leaves the value kept on the server alone, so turning them back on restores it.

## Motion

The guide slides with the sheet's own duration and curve. Its content and artwork are played once on
top of a resting page that already is the last frame: with reduced motion nothing is played and everything
is there from the first frame, and coming back replays nothing. Only `transform` and `opacity` move.

## Older apps and other hosts

- Without `GetPermissionStatus`: no reason screen (the app still asks by itself), no notice in the
  notification settings, no App permissions row. The rest reaches the guide through a refusal.
- A browser and the desktop app have no permissions to read and no settings to open: features open
  straight away and "Open Settings" is not drawn.

The web has to be out before an app that has the message: that app no longer asks for notifications when it
registers, so an older page would never ask.

## Tests

`permissionDecision.test.ts` fixes every state and record, `permissionGate.test.ts` the flow and the return,
`PermissionGuideScreen.test.tsx` the screen, reduced motion included, and `guideMotion.test.ts` the timings.
`apps/web-e2e/src/specs/device-permissions.spec.ts` walks them in a browser. What needs a phone: the OS
prompts themselves, the restart after Settings, and the language of the iOS prompt.
