# Share intake

What another app shares to Dou through the OS share sheet. The shell receives it and nothing more: it
copies the shared items into its own `attach-pick` folder (Android as the intent arrives; iOS at the
first `FetchShareIntake`, out of the inbox the share extension wrote), keeps any shared text beside
them, and opens the app on `<scheme>://share?id=<id>`. The web's share page asks for the items by that id, lets
the person pick where they go, and sends them as it sends a pick from the documents picker.

On iOS the share sheet sends by itself when it can, from what the shell keeps for it
([ADR-0456](../../../../docs/adr/0456-the-ios-share-sheet-sends-to-cached-rooms-and-falls-back-to-the-app.md)):
the web hands it the current place's rooms with `SaveShareDestinations`, and the shell stores them in
the App Group with a copy of the current cloud's credential in a shared keychain group. Anything the
share sheet cannot send whole still comes to the app as above. Android only receives.

## Files

| Layer             | File                                                                                                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Messages          | `libs/foundation/bridge-messages/src/types/model/share-intake.ts`                                                                                                                                            |
| WebView handler   | `src/app/webview/hooks/shareIntakeHandlers.ts`, `useShareIntakeHandler.ts`, `shareDestinationsHandler.ts`                                                                                                    |
| Credential read   | `libs/runtime/core/src/engine/session/shareCredential.ts`                                                                                                                                                    |
| TS native wrapper | `src/app/bridge/ShareIntakeBridge.ts`                                                                                                                                                                        |
| Android intake    | `android/…/share/ShareIntake.kt`, `share/core/ShareIntakeRules.kt`, `MainActivity.kt`                                                                                                                        |
| Android module    | `android/…/module/ShareIntakeModule.kt`, `bridge/ShareIntakePackage.kt`                                                                                                                                      |
| Android filters   | `android/app/src/main/AndroidManifest.xml` (`SEND`, `SEND_MULTIPLE`)                                                                                                                                         |
| iOS extension     | `ios/ChaticShareExtension/` — `ShareViewController.swift`, `ShareComposerViewController.swift`, `ShareSender.swift`, `ShareSocket.swift`, `ShareMedia.swift`, `ShareTheme.swift`, `Info.plist`, entitlements |
| iOS module        | `ios/Bridges/ShareIntake/ShareIntake.swift`, `ShareIntake.m`                                                                                                                                                 |
| iOS shared rules  | `ios/Bridges/ShareIntake/Core/ShareIntakeCore.swift` (app, extension, core tests); `ShareSendCore.swift` and `AttachmentPicker/Core/AttachmentPickerCore.swift` (extension, core tests)                      |
| Tests             | `android/app/src/test/…/share/core/ShareIntakeRulesTest.kt`, `ios/ChaticTransferCoreTests/ShareIntakeCoreTests.swift`, `ShareSendCoreTests.swift`                                                            |

## Messages

| Request                 | Reply                     | What it does                                                                      |
| ----------------------- | ------------------------- | --------------------------------------------------------------------------------- |
| `FetchShareIntake`      | `OnFetchShareIntake`      | The share's items, refusals and text, by id; waits while Android is still copying |
| `ReleaseShareIntake`    | `OnReleaseShareIntake`    | Forgets the share; with `discard`, deletes the copies too                         |
| `SaveShareDestinations` | `OnSaveShareDestinations` | iOS: keeps the rooms and the credential the share sheet sends with; `null` clears |

An item has the shape the documents picker answers with: a `file`, or a `video` that may still need
`PrepareVideo`. A photo is a `file` too, and the web reads its bytes with `ReadAttachment` at the send,
so a shared photo is resized and given a thumbnail like any other. Because each copy lives in a
folder of its own, `attach-pick/<uuid>/`, the upload's allowed roots, the video conversion and the day-old sweep take them
with no change of their own.

## The id is the only thing the web sends

The handler accepts an id only in the one shape the native side makes, a UUID, and refuses anything
else as `INVALID` before native code builds a folder path from it. The web is remote content; `../`
must never reach the file system.

Failures keep their meaning for the web: `GONE` for a share the shell no longer holds (released, or the
OS cleared the cache), `INVALID` for a malformed id, `INTERNAL` for the rest. Never `NOT_FOUND` — the
web reads that as "this app has no share intake" and stops asking.

## Release

Cancelling on the share page releases with `discard`, which deletes the copies at once. A send releases
without it: the uploads that were just started are still reading the files. The `attach-pick` sweep
removes the folder later — it runs before the next pick, and takes folders untouched for a day. A
release for an id the shell does not hold succeeds — it already happened. A discard that leaves a copy
on the phone fails with `INTERNAL` and the handler logs it; the sweep removes it a day later. A discard
deletes the copies even if a `FetchShareIntake` for the same share is still on its way back, so the page must not discard
a share it is about to send.

## Android

`MainActivity` declares `SEND` and `SEND_MULTIPLE` for photos, videos, `audio/*`, `application/*`
documents and plain text. An audio file comes through as a `file` under the type the sending app
declared; the web normalises the aliases (`audio/x-m4a`, `audio/x-wav`) and lists a format the server
refuses (AAC, AMR, FLAC) as not sent. When one arrives — at launch or while the app is open — `ShareIntake.take` gives it an id,
starts copying its streams on a background thread, and hands the screen a `VIEW` of
`<scheme>://share?id=<id>` in its place. React Native reads the launch URL from the screen's intent, so
at launch the swap happens before the React host starts; while open, `onNewIntent` passes the swapped
intent on and it arrives as any tapped link does.

The copy starts at once because the read grant belongs to this delivery of the intent, and the web asks
only once it has loaded. `FetchShareIntake` waits for a copy still running; the web's request allows ten
minutes for a large video.

What is taken:

- **Only `content://` streams of other apps.** The filter is exported, so any app can send the screen an
  intent. A `file://` path, or a `content://` URI of one of this app's own providers, would have Dou copy
  its own private files and upload them — those are refused by name. The provider is judged without a
  `<userId>@` prefix, which the resolver drops before it finds the provider, so `content://0@<own>/…`
  is refused too. If the system will not list this app's providers, no stream is taken at all.
- **Only streams the sender granted.** A stream is copied only when the intent carries a read grant
  (`FLAG_GRANT_READ_URI_PERMISSION`) and the stream is among the URIs it covers. The system refuses to
  deliver a grant the sender could not give, so this keeps an app with no permissions from handing Dou
  a contacts or photos URI that Dou would read with its own permissions. A normal share always has the
  grant: the system adds it, with the streams, when the sender starts the share.
- **One item's failure is that item's.** An item that cannot be read, or fails in a way the copy did not
  expect, is refused by name; the others are still copied.
- **Ten items**, one message's worth. The rest are named as not sent rather than copied.
- **Each item held to the limit its format implies** — 20 MB for one of the server's photo formats,
  300 MB for an MP4, 50 MB for anything else — as the documents picker holds a pick. The web is not asked
  for its ceilings because the copy runs before it exists; the numbers mirror the web's.
- Every item is reported as a `file`, as a documents pick is; the web tells a photo or a video by its
  type, and reads a photo's bytes at the send. A photo name made of a media id is replaced with one from
  when it was taken, as a pick's is.
- The shared text (`EXTRA_TEXT`) is kept beside the items. A share with neither a stream nor text is not
  a share, and the app opens as it would.

**Not taken twice.** The system hands the screen its first intent again when the app is reopened from
Recents, or when the screen is restored after the process died. That intent is left alone; taking it
again would copy with a grant that may have lapsed and open the share page over whatever the person was
doing.

**One at a time.** A new share discards any earlier one still pending — its page is replaced by the
new share's anyway — so an app sending share after share cannot pile copies up in the cache.

**Held in memory.** The pending shares live in the process. A share the process did not live to hand
over is lost: the screen restored afterwards does not take its intent again (see above), so the app opens
as it would, and the copies wait for the sweep. A page that still asks for it gets `GONE`. Every share sweeps before it copies, as every
other writer of `attach-pick` does.

## iOS

The `ChaticShareExtension` target is Dou in the share sheet. It first copies what it was given into the App Group's inbox, `<group>/ShareIntake/<app bundle id>/<id>/`, one folder per item, and writes the share's `manifest.json` last — the same entry the app reads. Then it decides where the share is composed
([ADR-0456](../../../../docs/adr/0456-the-ios-share-sheet-sends-to-cached-rooms-and-falls-back-to-the-app.md)):

- **In the sheet**, when the app left a fresh room list and a credential for the same cloud and place
  (see "Destinations for the share sheet"), and every item is something the web would send as it is:
  one of the server's formats by extension, within its kind's size limit, a name of at most 255 bytes,
  and no video — a video always goes to the app, which converts it and makes its poster frame. HTML is
  not taken, as the web's share page does not take it. The extension's own
  view is all but clear (iOS passes touches through a fully clear one) and presents a system bottom sheet (`UISheetPresentationController`, medium and large
  detents, a grabber). iOS already puts an extension in a full-height sheet of its own, whose detents no
  public API reaches, so the extension clears the background of the views around its own and hides their
  siblings (the sheet's shadow); otherwise that empty sheet shows behind ours. Our sheet adds no dimming,
  since the system already dims the other app and a second one is cut to the hidden sheet's shape; a tap
  outside closes the share as a swipe down does, except while it sends. It is drawn in the mobile design tokens, which `ShareTheme` copies as light and dark
  colours, and follows the theme chosen in the app, not the phone's: `BootSplashOverlay.setStartupTheme`
  also writes the app's `light` / `dark` / `system` to `<group>/ShareDestinations/<app bundle id>/theme`
  on every start and change, and the extension overrides its interface style with it. `system`, or an app
  not opened since this was added, follows the phone. The sheet's title is the snapshot's place with a chevron: tapping it keeps the typed message
  in the manifest and hands the share to the app's share screen, where another cloud or place is
  chosen. Below it are a search of the place's rooms, All / Groups / 1:1 filters and the snapshot's
  rooms as the web's `SelectableUserItem` draws them; up to five rooms, a sixth shakes, plays `warning`
  and shows a toast. With nothing picked, the bar at the bottom is a Self Chat shortcut that sends at
  once; with rooms picked, it is the first item's thumbnail, a message field prefilled with any shared
  text, and Send.
- **In the app**, otherwise: the extension opens `<scheme>://share?id=<id>`, with `why=video` when the
  share holds a video (`mp4`, `mov`, `m4v`, …), as before.

The app's bundle id and scheme come from the extension's build settings (`HOST_BUNDLE_IDENTIFIER`,
`APP_URL_SCHEME`), so the dev and store builds on one phone each read only their own inbox, snapshot and
credential.

**Sending from the sheet.** The extension opens its own socket to the credential's address with the
app's user agent and device id: `device.save`, `auth.update` with the cloud token (a `validating`
answer is asked again every 1.5 seconds for 15 seconds, as the app's socket waits), and a signed `auth.switch` to the snapshot's place, signed
as `LemonHmacSigner` signs. Then for each room in turn: `upload.start`, a `PUT` of each file, `upload.complete`,
and `chat.send` with the message and the stored upload ids — each room its own upload, as the web does.
Photos go as stored, with their pixel size and, except GIFs, a 512-pixel JPEG thumbnail made with
ImageIO and put to the ticket's `thumbnailTransfer` (a thumbnail that fails to upload does not fail the
send). The socket sends `system.ping` every 30 seconds while it is open, as the app's does, so a long
upload does not leave it idle. While it sends, the sheet cannot be swiped away. It shows progress over
all rooms in the bar and a mark per room; when every room has its message it deletes the inbox entry and closes.

**Any failure hands the rest to the app.** Only `auth.update` answering a failed or expired state, or
`auth.update` / `auth.switch` refused as unauthorized, counts as a refused credential (`why=auth`).
Anything else — a refused `device.save`, a server still validating after 15 seconds, a dropped or
timed-out socket, a room the server refuses an upload or a message for — is `why=partial`. Either stops
the sends, writes the typed message into the share's `manifest.json` as its text, and opens
`<scheme>://share?id=<id>&why=<why>&to=<rooms left>&sent=<rooms done>`; the web's share sheet starts
from those rooms with that message. A room is counted as sent only once `chat.send` answered, so no
room is skipped. A room can be sent twice: when the socket drops or the answer times out after the
server took the message, the app offers that room again.

The server renews the token during `auth.switch`; the extension keeps no token it answers with, and
reads nothing but the snapshot, the credential and the theme. Swiping the sheet away, or a tap outside it, cancels and deletes the inbox entry, also while the items are still being copied. A refused credential
is also deleted from the keychain, so the next share goes straight to the app until the app writes a
new one. When the app cannot be opened after a failed send, the sheet drops the composer and shows why,
with Done.

What the extension takes:

- **Up to ten photos, videos or files**, as the sheet's activation rule says; the rest of a larger
  share are named as not sent.
- **A web link and plain text become the share's text.** A file is never read as text, even a text
  file — it goes as a file — and a file URL is never sent as text, since it would be a path on this
  phone. Text that cannot be read is named as not sent. When no attachment carries text, the text an app
  put on the shared item itself (`attributedContentText`) is taken instead — beside a link it is usually
  the page's title, so it is not added then.
- **Photos in a format the server takes**, as stored. Any other photo — HEIC from the camera — is asked
  for as JPEG, which the photo's provider converts; if it cannot, the photo goes as it is and the share
  page names it as not sent.
- **A video as stored.** The app judges it as a picked video, so one that is not yet an H.264 `mp4` is
  converted by `PrepareVideo` at the send.

An extension may not call `UIApplication.open`. The application object is reached through the responder
chain and asked to open the URL by selector. If that does not work — the system refuses, or a future
iOS removes the path — the sheet says DoU could not be opened and the share was not received, and
closes on Done. That share is not recovered: the app never learns its id, and the inbox entry is deleted
a day later, before the next share is taken.

The sheet also stays open, with its own message, when the share could not be written to the inbox (no
App Group container, a full disk) and when nothing handed over is something Dou can send. The extension
logs which step failed, never what was shared.

`FetchShareIntake` reads the manifest, moves each item into a pick folder of its own under
`attach-pick` and judges it as the documents picker does: held to the limit its format implies, reported
as a `file`, or as a `video` with `needsExport` when it must be converted. The manifest is deleted
before anything moves, so a share is never taken twice; the rest of the inbox entry goes once the items
have. The answer is kept in memory so a page reload gets the same items until the release. A manifest
path that is not `<slot>/<name>` inside the share's own folder is not read, and a manifest that cannot
be read at all — malformed, or of a version this app does not know — answers `GONE` and is deleted,
since asking again cannot help.

**Held in memory, as on Android.** Once fetched, the share lives in the process: if iOS ends the app
before the page sends or cancels, a reload gets `GONE` and the pick folders wait for the day-old sweep.
That sweep runs before every pick and every share, so a share page left open for more than a day can
find its files gone at the send; the upload then fails as any upload of a missing file does.

The rules both sides must agree on — the id, the manifest and the paths it may name, what an item is
taken as, its name, and what counts as text — are `ShareIntakeCore`, one file compiled into the app and
the extension and tested without either.

## Destinations for the share sheet (iOS)

`SaveShareDestinations` carries a snapshot — `{version: 1, cid, siteId, placeName, savedAt, rooms}`,
each room `{id, cid, kind, title, avatarUrl?}` — or `null`. The handler is registered only when the
native module has `saveDestinations`, so Android, and an iOS build older than this, answer `NOT_FOUND`
and the web stops asking.

- **The snapshot is checked before it is stored.** Version 1, at most 300 rooms, ids and titles of a
  bounded length, a known kind, an avatar only as an `https` address; anything else is `INVALID`. Fields
  the type does not name are dropped, so the web cannot park other data in the App Group.
- **The credential is read here, not sent by the web.** `readShareCredential` returns the cloud token,
  `authId`, `accountId`, `identityId`, the user id in that cloud, the socket address, the user agent and
  the device id — the inputs of the signed `auth.switch` — but only when the selected cloud and place are
  the snapshot's, and never for the relay. It reads the native session, so it works when native owns the
  session. A snapshot without a matching credential is stored without one, and the old credential is
  deleted.
- **Where it goes.** The snapshot is `<group>/ShareDestinations/<app bundle id>/snapshot.json`, written
  atomically, readable after first unlock. The credential is one generic-password item, service
  `<app bundle id>.share-credential`, in the access group named by the `ChaticShareKeychainGroup`
  Info.plist key (`$(AppIdentifierPrefix)<app bundle id>.share`, one per build), accessible after first unlock on this
  device only.
- **The app's vault does not move.** The app's `keychain-access-groups` list its own group first, which
  keeps it the default group for every keychain call that names none — the vault among them — and the
  shared group second. The extension lists only the shared group.
- **`null` clears both**, which the web sends when its signed-in shell goes away. That message rarely
  outlives a sign-out, because the session end restarts the JS context at once, so the shell clears both
  itself first: `restartOnSessionEnd` awaits `saveDestinations(null, null)`, for at most two seconds,
  before the restart. A write whose keychain step fails answers `INTERNAL`; the web logs it and writes
  again on the next change.
- **One write at a time.** A save reads the user agent from the WebView before it writes, so a `null`
  sent right after it could otherwise land first; the handler runs the requests in the order they came.
- **Every room must belong to the snapshot's cloud.** A row of another cloud could not be sent with this
  credential, so it makes the snapshot `INVALID`; the web leaves such rows out before it writes.

The extension treats a snapshot older than 30 days, or a credential whose cloud and place are not the
snapshot's, as missing (`ShareIntakeCore.isFresh`, `credentialMatches`).

## Logging

The handler, and the Android intake in logcat, log counts only — how many items, how many refused,
whether there was text, how many rooms a snapshot held and whether a credential went with it. What someone
shares can say more about them than a log should hold.
