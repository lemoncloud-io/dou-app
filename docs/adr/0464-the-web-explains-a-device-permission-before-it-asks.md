# ADR-0464: The web explains a device permission before it asks

> Status: Accepted · Decided: 2026-12-24 · Implemented: `feat/device-permissions`
> · Scope: `apps/web` (`features/permissions` and the screens that use a permission), `apps/mobile` (permission and
> push handlers), `libs/host/mobile`, `libs/push/mobile`, `libs/contracts/ports`, `libs/foundation/bridge-messages`

## Context

The app asked for notifications whenever it registered for push, which it does again every time it comes to
the front, so a refusal on Android was met by a second prompt nobody asked for. Each feature handled its
own refusal: the camera, the album and the microphone showed one dialog, contacts a banner, the QR scanner
another dialog and a note, and the recent photos simply disappeared. The page could not read a state
without risking a prompt, so no screen could show that something was off until a tap had failed. The
notification settings showed a switch that was on while the phone delivered nothing.

## Decision

**One feature on the web owns every device permission: it reads, explains, asks and sends to Settings, and
the app only answers.**

- **Reading and asking are two messages.** `GetPermissionStatus` never prompts. An app without it reads as
  "cannot say", which is not a refusal.
- **Nothing asks by itself.** Push registration reads the permission and gives up without it; home explains
  notifications before the first prompt, and the prompt follows the person's tap.
- **A refusal is kept on the device**, because Android reports the same state before the first question and
  after a first refusal. For notifications a grant is kept too: turned off in Settings they read the same.
- **A permission that is off is explained by a full-screen guide**, with a second way to the same goal.
  Straight after a refusal there is only a toast.
- **What is off looks off and stays tappable.** Its tap is the way to turn it on.
- **Coming back from Settings reads, and never prompts.** The guide shows the result and opens the feature.
- **An iPhone restart returns to the room and says the permission is on.** It does not open the feature.
- **The server's mute value does not follow the phone's setting**, so turning notifications back on restores
  what the person had chosen.

## Alternatives considered

- **A bottom sheet for the guide.** It would sit over the attach panel, itself a bottom surface, and leave
  no room to show what turning the permission on gives.
- **Asking the OS first and explaining after.** iOS asks once. An unexplained no can only be undone in Settings.
- **Reading a state with the request message.** On an older app that shows the prompt.

## Consequences

- The web must be released before the app. The new app stays silent at registration, and an older page
  would never ask for notifications.
- Older apps keep asking for notifications by themselves and show no state on the chips.
- A new permission is one more kind: its copy, its drawing and its row.
- The desktop apps answer that the message is not supported and are otherwise unchanged.
