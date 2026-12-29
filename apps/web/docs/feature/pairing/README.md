# pairing — signing a device in from another device that is already signed in

`apps/web/src/app/features/pairing` is device pairing on the web: a browser (or a phone that is not
signed in) shows an eight-digit code and its QR, and a signed-in app approves it. Every entry sits
behind `feature.auth.devicePairing`, which is on in every stage; turning it off hides every entry again.

The flow itself is `@chatic/runtime-react`'s (`runtime.session.usePairingRequest`, documented in its
session docs); this feature is the screens around it. What desktop-web shares with it — the approval
controller, the code rules, the approvable targets (the `everyCloudTargets` module) and the list keys — is
[`@chatic/feature-pairing`](../../../../../libs/features/pairing/README.md).

## Layout

```text
features/pairing/
├── pages/
│   ├── PairingCodePage.tsx     the requesting device's QR screen — /mypage/login/pair
│   ├── PairingApprovePage.tsx  the approving app's screen — /mypage/pairing/approve
│   └── PairingDevicesPage.tsx  one list of signed-in devices — /mypage/devices
├── components/
│   ├── PairingDoneView.tsx     the requesting device's done screen
│   ├── PairingInfoTip.tsx      a label with an ⓘ that opens one "why" sentence
│   └── QrScannerSheet.tsx      the full-screen live scanner the approve screen opens
├── hooks/                      useNow (a countdown's clock) ·
│                               usePairingApproval (the package's approval controller as a hook) ·
│                               usePairingDevices (the two lists and their removals)
└── lib/
    ├── liveQrScanner.ts        the camera stream in the page → a code (LiveQrScanner)
    ├── scanPairingQr.ts        the camera bridge's photo → a code, or why there is none
    ├── deviceRows.ts           kind labels; QR sign-ins newest first, unclaimed marked; "3 days ago"; device numbers
    └── pairingQr.ts            pixels (a photo or a frame) → the eight-digit code, or null
```

The routes are registered in `routes/PrivateRoutes.tsx`, not in `features/mypage`: the addresses sit
under `/mypage`, but a static path outranks `mypage/*`, and one feature does not import another. For the
same reason the flag hook, `useDevicePairingEnabled`, lives in `src/app/hooks`: every entry — the login
screen, My page, settings, the home switch sheet and these pages — reads the flag through it.

The scope words a QR sign-in is shown with — "my account", "all clouds", "only Lemon" — come from
`src/app/utils/pairingScope.ts`, shared by the devices list and My page's sign-out confirm.

## The code screen

`/mypage/login/pair`, "Sign in with another device" (a QR or a code), opened from the login screen. The login screen
hands its location state on, so leaving after a sign-in goes back past both screens to wherever the user
started (`navigate(-2)`), or home when the app has nothing behind them.

- **Signed-out devices only.** The device asking for a sign-in must not hold one. The relay accepts a
  code request from a guest session alone, so the screen sends anyone else to My page — deciding at
  mount, because a successful pairing turns this very session into an account. A guest inside a cloud
  it entered on its own invite is signed in there too (`runtime.session.isInOwnCloudSession`): the
  screen asks it to sign out of that cloud first and shows the code once it has, because an approval
  of the same cloud would give the browser a second identity in it. DoU Home and a paired cloud are
  fine; "Add a cloud with another device" opens the screen from either.
- **What it shows per state:** a spinner while requesting or applying; the QR, the eight digits for a
  device with no camera (`0734 4168`) and "new number in m:ss" while waiting. An expired code is
  replaced by a new one on its own; after five replacements in a row nobody used, it stops, strikes the
  code through and offers "get a new QR", so an open tab does not ask the relay for codes forever. A
  decline on the approving device says so with a new QR; lost and failed offer a fresh start. A card at the bottom
  says the approving device decides how much opens, and that signing out there signs this device out too.
- **After a sign-in** the screen becomes the done screen (`PairingDoneView`): a "signed in" chip, the
  account's name for an approval that includes the account (the approver's name — it is the same
  account), DoU Home and the clouds that opened, each named one marked "my cloud" or "invited cloud", an ⓘ saying
  it signs out with the device that signed it in, and "Get started", which leaves the way the toast used to. The clouds are
  the created ones from the catalog plus the clouds the approval named (the claim answer's `targets`),
  named through `useKnownPairingCloudName`. "My cloud" and "invited cloud" wait for the catalog to be read, so a
  created cloud is never marked joined while it loads. A cloud-only approval names its clouds instead and
  lists them without DoU Home, unmarked. With one cloud the title names it; with several it counts them
  ("3 clouds are linked") and the line below says which one the device entered first. The screen never shows a
  cloud's id. It opens as soon as the approval is applied, usually before the entered cloud's name is read, so
  until then the title, the line and the row use wording without a name ("Your cloud is linked"), and the name
  replaces it in place. Clouds with no known name share one last row that counts them ("2 more clouds"): the
  other clouds of a cloud-only approval stay there, because a name is read only on entering a cloud. A phone signed in this way gets the same screen;
  it replaces the old "secondary device" toast.
- Leaving the screen stops the polling. A pending pairing expires on the server after three minutes;
  there is no cancel call.

### A cloud approval

When the approver chose one of its clouds, the code screen's flow enters that cloud as a guest through
the ordinary cloud switch — the relay's delegation answers for the approving account in that cloud —
and adds the cloud to the paired-cloud list (the other clouds of a multi-cloud approval join the list when the flow finishes, without being entered, so the home switch sheet lists them too) (`runtime.session` docs). The tokens are re-issued through
the delegation before the switch, so a browser that holds older tokens for the same cloud (an invite
it accepted earlier, while on DoU Home) becomes the approver there at once, not silently at the next
check. The browser stays a relay guest. The home switch sheet then lists the cloud under "Approved
clouds" (home docs); with `feature.auth.guestCloudSave` on it sits under "Invited clouds" instead, tagged
"Only this one is linked", with no link button. "Add a cloud with another device" there opens this same screen for a second
cloud, leaving the current cloud session as it is.

**A revoked approval signs the browser out.** The approval was the sign-in, so when the relay stops
delegating the cloud — the paired-cloud check (`runtime/useCloudCredentialRenewal`), or a switch the
relay refuses with 403 — the browser says so and runs the ordinary session logout. It is also the only
way back in for the browser's own invites: the relay ties the revoked grant to the auth session that
claimed it and refuses that session's delegation into the cloud (`403 … pairing revoked`) even for an
invite it accepted there, until a new auth session replaces it. Every paired cloud ends with the
logout, not only the revoked one.

**It ends when the device next asks, not when the button is pressed.** The relay marks the session revoked at
once, but it leaves the device's open connection as it is, so nothing tells the device. The device learns of it from the
relay's answer to its next sign-in on the socket (a reload, a reconnect, the app coming back) or to its
next token renewal on a connection that stays up, and then signs out at once
([auth docs/socket](../../../../../libs/core/auth/docs/socket/README.md#ending-a-session)). A refusal that names no
revoke, or no answer at all, keeps the sign-in. The copy of the devices screen says "the next time it
connects" for that reason; it can say "right away" again once the relay closes the connection.

### A phone signing in through another phone

The same screen opens inside the app for a guest: phone B shows the code, phone A approves it. B then
holds a pairing session — a **secondary device** of A (`runtime.session.useIsPairedSession`): A signing
out or revoking the approval signs B out at its next connection or renewal, by design. Neither pushes
anything to B: the relay answers `403 … pairing revoked`, `… session revoked` or
`… approver session revoked`, and B signs out on that answer. So B's done screen says so,
My page carries a one-line "signed in as a secondary device" notice, and B shows neither the approval
entry nor the approved sign-ins — a secondary device never approves another. B introduces itself to the
approver as `iPhone` / `Android` (`client.platform` `ios` · `android`), and the approval screen calls it
a phone. A desktop app has no code screen; it already signs in by phone or Google.

## The approval screen

`/mypage/pairing/approve`, "Sign in on another device". Both the entry and the page require the flag, the
host's `signIn` port saying this device approves pairings (`approvesPairing`: an app, which holds the
account), an **account** (not a guest) and a session that is **not** itself a secondary device
(`runtime.session.useIsPairedSession`). Approving hands on a sign-in, so the approving device has to
hold one: the server would take an approval from a browser's phone login, and a guest app's approval of
its invited clouds, as well — keeping approvals in signed-in apps is this screen's rule, not the
server's. The relay refuses a guest's approval of the account in any case.

1. **The code.** One input keeps digits only (a pasted `0734-4168` or spaced code works) and looks the
   code up once it has eight. The same eight digits are not looked up twice in a row — a lookup claims
   the code for this account, so a repeat only earns a 403. A code cut below eight and typed again is
   looked up again, and so is the same code after "another code". Only the answer for the code in the
   field is shown: an answer that arrives after the code was edited, or after a newer lookup, is
   dropped. A lookup that failed with no reason from the relay (the network) offers "Try again". "Scan
   QR" fills the same input (below).
2. **The check.** A full screen with a close button: "Sign in this device?" — any device can show the
   QR (a computer, a tablet, another phone) — a card with the requester's kind of device and "the
   device that just showed a QR", and what it can use: DoU Home and "N clouds (created · joined)",
   with a zero count left out. Under the device the time left on the request counts down; once it is
   past, the line says the QR expired and "Sign in", the link and "Decline" turn off — closing still
   works. An ⓘ explains "Pick clouds to link" for a shared device. "Don't tap
   this unless you just showed this QR" sits right above the button. A developer tool (`purpose:
'debug'`) adds a warning and a checkbox, and approval stays off until it is ticked.
3. **Sign in.** The one button approves the account **and every cloud the account is in**, in one
   `approvePairing` call with an array of targets: the relay first, then the created clouds (relay
   catalog), then the joined ones — the server's joined list where `feature.auth.guestCloudSave` reads
   it, otherwise the invited clouds in this device's cache (`useInvitedClouds`). The server list wins
   because the cache can still hold a cloud the account has left, and one refused target would fail the
   whole approval. The button and the link stay off, with a spinner on the cloud line, until the
   catalog, the cache and the joined list have all been read, so an approval never goes out with clouds
   that were only not loaded yet; a joined list that fails to load is said under the line. The relay
   takes at most 20 targets: past 19 clouds the line counts the 19 that are sent and says how many are
   left out. An account session alone does not carry an invited
   cloud's membership, which belongs to the device user that accepted the invite; naming the cloud in
   the same approval is what lets the computer in.
4. **Pick clouds to link.** A link under the button, shown when there is a cloud, opens a sheet of checkboxes,
   one row per cloud, created ones first and then invited ones (the active cloud moves to the top — only
   the sheet is reordered). The account is not a row; "Sign in" is the way to hand it over. Only the
   active cloud starts checked. "Select all" and "Clear all" are one button, a line says how many are
   picked (at most 20), and once 20 are checked the other rows turn off. The button reads "Link" and stays
   off with nothing checked, names the cloud when one is checked and counts them from two up. One cloud
   goes as an object, several as an array: the active cloud first if it is checked, then the order of
   the sheet. The first target is where the computer first enters. The computer stays a relay guest
   with no account settings, and the clouds it did not get are added from its "Add a cloud with
   another device".
   A `403 … cloud[a,b] is not available` leaves the sheet open: `runtime.session.refusedCloudIdsOf` reads
   the ids, `usePairingApproval` keeps them as `refusedIds`, and those rows turn off, uncheck and say
   "Can't be linked right now" under a line above the list. Tapping again sends the approval only, without
   a new lookup, because the code is still waiting. A 403 that names no cloud keeps the old single error line.
5. **The answer.** Sign in or decline, a toast, and back to where the screen was opened
   (`navigate(-1)`, or My page when the app has nothing behind it). `usePairingApproval` hands the outcome to the screen (`onDecided`) and stays on its
   deciding step, so the buttons stay busy until the screen has gone. Errors come from
   `runtime.session.classifyPairingError` (404 not found, `400 … pairing expired`, 403 on the code or on
   the target, 409 already handled), each with its own sentence and what to do next.

**What the server does not do yet.** A cloud the account joins after the approval is not part of it:
the approval names the clouds of that moment, and there is no call that widens a standing approval.
The code screen only opens for a guest, so a computer already signed in with the account has to sign
out and scan again to reach a later cloud.

## Signed-in devices

`/mypage/devices`, "Signed-in devices". A browser guest has no account to list devices for and is sent
back. Everyone else gets one list, headed "if you didn't add a device yourself, sign it out":

- **Devices** — `UserRepository.listDevices()` on the active slot, so in a cloud the list is that
  cloud's. This device comes first and is marked "this device"; every other row has "Sign out". Each
  row: the kind of device, its system above the status (`deviceDisplayName`: `iPhone`, `macOS`,
  `Chrome · macOS`, a CLI's own name — never a raw user agent), online or how long ago it was active ("3 days ago", "yesterday",
  `Intl.RelativeTimeFormat`), and its device number (the first eight characters of a generated id, a readable id whole), so two devices of the same
  kind can be told apart. In a cloud the confirm adds that a device which signed in with another device can come
  back until its QR sign-in is signed out too. `closed` only says a close was sent, so the list is
  re-read rather than trusted. The list is asked for on every open (`devicesKeys`, per cloud), and a
  server that does not answer `user.list-device` shows an error with a retry — dev's customer clouds do
  not yet.
- **QR sign-ins** — inside the app, on an account that is not a secondary device — the devices that
  can approve. Standing approvals, newest sign-in first, each with the requester's kind of device, its name as for a device, "signed in with another device", the
  scope ("all clouds", "my account" for an older account-only approval, "only Lemon"), how long ago and,
  when the sign-in carries the requester's `deviceId`, its device number.
  An account approval no device finished signing in with yet reads "not signed in yet" in place of
  "signed in with another device", and can be signed out like the rest, so it is never left standing unseen.
  "Sign out" revokes it, and the confirm warns per scope: an account sign-in ends the next time that device connects, but cloud
  screens already open there may stay until that device reloads (the cloud sessions live on the
  customer cloud, which the relay's revoke does not reach); a one-cloud sign-in cannot come back, but an
  open screen may last until its tokens expire.

A failed sign-out says so in a toast; it is a security step, and closing the confirm as if it worked
would leave the person believing it did. With nothing in either list the screen says "No devices are
signed in".

A computer signed in with another device also registers itself as one of the account's devices, so it
would show twice. When a sign-in row carries the requester's `deviceId`, the device row with that id
is left out and the sign-in row says "online" while it is connected; its "Sign out" revokes the
approval, which a device unlink would not. The relay's `GET /pairings` does not return `deviceId` yet,
so until it does both rows still show.

A row's title is always the device's kind — phone, tablet, desktop, web or developer tool
(`src/app/utils/deviceKind.ts`) — never a model code or a user agent: `kind` and `platform` decide it,
and an iPad or tablet in the name or user agent makes it a tablet. The devices list adds two things
under it: `deviceDisplayName` (a stored user agent becomes the OS or `<browser> · <OS>`, a phone
becomes `iPhone`, `iPad` or `Android`, any other stored name such as a CLI's shows as it is) and the
device number. The approval card and the sign-out confirm name the requester by kind only.

## Signing out of an approving app

Settings' logout goes through `runtime.session.usePairingAwareLogout` while the
flag is on: an approving app with approvals still standing shows `mypage/components/PairingLogoutDialog`
("the N devices you signed in with another device are signed out too", each with requester and scope, plus a
caveat about open cloud screens when the approval included a cloud), revokes them all on confirm and then opens `/auth/logout` as before. With
nothing approved, in a browser, on a secondary device, or when the list cannot be read, the logout
happens at once. With `feature.auth.accountScreens` on, Settings shows mypage's `AccountLogoutDialog`
instead, which lists those devices in its summary and revokes the approvals it showed before logging out.

## Naming a cloud

The approval screen names a cloud through `useCloudName` (`src/app/hooks`): the cached name, then the
relay catalog's, then the id. The devices list and the sign-out confirm use
`usePairingCloudName` (same folder), which looks in the server's joined list and the invited cache
first, because a joined cloud is in neither the catalog nor the name cache until it is opened, and last,
before the id, in the names read for paired clouds (`runtime.session.usePairedCloudNames`). The done screen uses
`useKnownPairingCloudName`: the same sources, but an empty string instead of the id. The cache
comes first because an invited cloud is not in the catalog at all, and because an owned cloud's cached
name is the fresh one right after a rename. Naming is not narrowed to the clouds this session can
switch to — an approval made earlier can point at an invited cloud this session no longer lists, and it
still reads as that cloud's name.

## Reading a pairing QR

"Scan QR" opens a live scanner first and falls back to a photo.

### Live, in the page

`QrScannerSheet` covers the screen with the back camera and a guide square; `LiveQrScanner` behind it
opens the stream with `getUserMedia` (`facingMode: environment`, about 1280×720, no audio), and every
150 ms draws the current frame on a canvas at 640 px on its longest edge and reads it. The first frame
holding a pairing code fills the input and closes the sheet; a QR holding anything else shows "not a
DoU QR" for two seconds while scanning goes on.

- **It needs no newer app.** The camera stream is the WebView's own: Android's
  (react-native-webview) answers the page's camera request with the app's `CAMERA` permission, asking
  for it when it is not granted yet, and iOS's WKWebView asks the person once per page. Both app
  builds already declare the camera permission, so the scanner works on shells that predate it —
  unlike the photo path below, whose base64 answer needs a newer one.
- **Frames alternate between the image and its inverse.** A code on a dark-mode screen only reads
  inverted; decoding both on every frame would double the main-thread cost, so each frame tries one.
  jsqr 1.4's own `onlyInvert` throws (it never builds the inverted image), so `readQrText` inverts the
  pixels itself.
- **When the camera cannot be opened.** No `getUserMedia` (`canScanLive()` is false) goes straight to
  the photo. The camera's permission is settled before the scanner opens
  ([permissions](../permissions/README.md)); a refusal the stream still meets (`getUserMedia`'s
  `NotAllowedError`) is the person's answer: no photo camera is put up next, and the camera's guide
  opens with "enter the number" as the other way. While the camera is off a notice stays under the
  number input. Anything else — no camera, one in use, a stream whose `play()` is
  refused — falls back to the photo. A refused `play()` is never read as a refusal of the camera: the
  iOS WebView keeps `mediaPlaybackRequiresUserAction`, an autoplay rule, and by then the camera was
  already granted.
- **It lets go of the camera** on a code, on close, on unmount and when the page is hidden (iOS
  suspends the camera in the background, and returning to a frozen picture reads as broken).

### From a photo

The fallback takes a photo through the app's camera and reads the code from it in the page:

1. `runtime.media.camera.capture({ mediaType: 'photo', includeBase64: true, maxWidth: 1024, quality: 0.7 })`.
   Always send `maxWidth` and `quality` with `includeBase64`: an original-size photo is several MB of
   base64 crossing the bridge, and 1024 px is plenty for a QR code.
2. `decodePairingQr(asset.base64, { mimeType: asset.type })` draws the photo on a canvas — scaled to
   1024 px on its longest edge, so a photo sent without `maxWidth` still costs a bounded buffer — finds
   a QR code with `jsqr` (trying the inverted image too, for a code shown on a dark screen) and keeps
   its text only if it is exactly eight digits.

The contract of the reader:

- **A pairing QR holds the code and nothing else.** No link, no separator, so nothing in it is ever
  opened or followed — the digits only fill the input. Any other text is treated as "not ours".
- **`null` has two causes**, and `decodePairingQr` does not say which: no QR code in the photo, or a QR
  code holding something else. A screen that words the two differently calls `readQrText` (pixels →
  text) and `toPairingCode` (text → code) itself.
- **An old app returns no base64.** Before the mobile shell passed the capture options on, it dropped
  them and answered with a `uri` only — a path inside the app the page cannot read. The web ships ahead
  of the app, so the screen has to treat an asset without `base64` as "update the app to scan; type
  the code for now", not as a failed read.
- **Desktop has no camera bridge.** The desktop shell handles no `OpenCamera`, so the approval screen
  there offers typing only. Where `runtime.media.camera` is `null` (a browser, DoU Studio) the photo
  fallback throws, and the approval screen shows the same "no QR" note a refused camera request did.
