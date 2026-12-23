# ADR-0451: The iOS share sheet sends to cached rooms and falls back to the app

> Status: Accepted · Decided: 2026-12-23 · Supersedes [ADR-0234](./0234-a-share-from-another-app-is-composed-in-the-app-not-in-the-share-sheet.md) on iOS
> · Scope: `libs/foundation/bridge-messages` (`SaveShareDestinations`), `libs/contracts/ports` (`ShareIntakeSource.saveDestinations`),
> `libs/runtime/core` (`engine/session/shareCredential.ts`), `apps/web/src/app/features/share` (`ShareSnapshotRunner`),
> `apps/mobile` (share intake: `shareDestinationsHandler`, `ShareIntake.swift`, `ShareIntakeCore.swift`, the
> `ChaticShareExtension` target and the keychain access groups)
> · The module docs are [share-intake.md](../../apps/mobile/docs/native/share-intake.md) and
> [feature/share](../../apps/web/docs/feature/share/README.md)

## Context

ADR-0234 kept the share sheet a receiver: the iOS extension copies what was shared and opens the app
on `/share?id=`, where the web picks rooms and sends. People still ask for Slack's sheet: pick rooms
and send without leaving the other app. Leaving costs a cold start of the app, and on iOS it rides the
responder-chain `openURL`, which an OS release may refuse.

ADR-0234 rejected composing in the extension because the extension would need its own copy of the
session, its own reads of the room lists and its own send, in Swift and in Kotlin. Two things change the
cost: the room list the extension needs is one list, the one the web's share sheet already builds
(`useShareDestinations`); and the send it needs is one path, the same signed socket the app uses, which
can be reached with the cloud token the app already holds. The rest of the reasons stand, so the
extension takes the simple path and hands everything else to the app.

## Decision

1. **The app keeps a snapshot of the destinations for the extension.** While signed in, the web writes
   the session cloud and place's rooms — the same list and order as its own share sheet, at most 300,
   with an avatar only when it is an `https` address — through `SaveShareDestinations`, two seconds after
   the list settles and only when it changed, and again whenever the page goes to the background. It
   sends `null` when the signed-in shell goes away; the shell also clears both itself when the session ends,
   before the app restarts. The shell writes it to the App Group as
   `ShareDestinations/<app bundle id>/snapshot.json`, so the dev and store builds on one phone keep
   their own.
2. **The shell copies the current cloud's credential beside it.** The web never sees the token: the
   mobile handler reads it from the native session (`readShareCredential`) only when the selected cloud
   and place are the snapshot's, and stores the cloud token, the identity ids, the socket address, the
   user agent and the device id as one keychain item in a group shared with the extension
   of its own build (`<app bundle id>.share`, so the dev and store builds never read each other's), readable after first unlock on this device only. The app's own vault stays
   in its private group, which is listed first so it remains the default. A snapshot with no matching
   credential is saved without one, and `null` deletes both.
3. **The extension sends only what it can send whole.** It lists the snapshot's rooms, takes up to five,
   a message and the shared photos and files, and sends over its own socket: `device.save`, `auth.update`,
   a signed `auth.switch` to the snapshot's place, then for each room the upload sequence and `chat.send`.
   It keeps no token the server answers with and reads nothing but the snapshot and the credential. Videos
   always go to the app, which converts them and draws their poster frame.
4. **Anything else goes to the app, as before.** No or stale snapshot (older than 30 days), a credential
   that does not match it, a refused token, no network, any video, a failed upload:
   the extension writes the ADR-0234 inbox and opens `<scheme>://share?id=<id>`, adding why it fell back,
   the rooms already picked and the rooms already sent to, so the app's sheet starts from there.
5. **iOS only.** Android keeps ADR-0234's intake; a sheet there is a separate decision.

## Alternatives

- **Keep ADR-0234 as it is.** Rejected: it is the behaviour people keep asking to change, and every
  share pays a cold start.
- **Read the room lists from the server in the extension.** Rejected: it needs the relay session and
  the per-cloud reads the web composes; a snapshot gives the same list in the same order with no reads.
- **Share the whole vault with the extension.** Rejected: the extension needs one cloud's token, not
  the relay credentials or the other clouds'. The copy is the least that can send.
- **Upload in the background after the sheet closes.** Rejected for now: a background `URLSession`
  cannot run the socket steps around the upload, so a large file keeps the sheet open with progress.

## Consequences

- A cloud token now exists outside the vault, in a keychain item the extension can read. It is
  replaced on every snapshot write and deleted on sign-out; it never leaves the device.
- The extension shows the rooms of one place: the one the app was last in. Another place or cloud
  means opening the app, as ADR-0234 already required for another cloud.
- The extension's socket is a second connection with the app's identity and device id. Whether the
  server tolerates it beside the app's is checked on dev before release; if it does not, the extension
  only falls back.
- `SaveShareDestinations` is a phone message: the desktop lists it as a phone surface, and the web
  writes nothing unless the shell supports it.
