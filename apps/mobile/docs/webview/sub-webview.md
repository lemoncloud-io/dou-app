# The sub WebView

A second WebView the shell shows over the main one, for a page on another origin. The web asks for
it with `OpenSubWebView`; the shell shows the page full screen under a small floating close control — or, for a page whose manifest asks for it, a bar with its title and a close
control, and tells the web with `OnSubWebViewClosed` when it is gone. The messages and their codes are
in `@chatic/bridge-messages` (`model/sub-webview.ts`). What a page and the shell say to each other —
the envelope, versions, errors, timing, every request and push — is specified in
[mini-app-protocol.md](./mini-app-protocol.md); this document is how the shell behaves.

It exists so the app can host pages it does not own the code of — a service of its own, a notice —
without
sending the user out to the OS browser and without letting that page near the app. It is not a
general in-app browser: an arbitrary site such as a search portal is never shown here (see
[Where it may go](#where-it-may-go)).

## What the page gets, and what it does not

**Nothing of the main WebView.** The sub WebView is its own component (`subWebView/SubWebView.tsx`),
not `AppWebView` with another URL:

- none of the main WebView's `window.CHATIC_APP_*` globals (device id, install id, Firebase install
  id, run id) and no `ChaticMessageHandler`. react-native-webview's own history shim on iOS still
  runs; it only reports navigation state to the shell;
- the platform's own user agent, without the `DOU_IOS` / `DOU_ANDROID` prefix the main WebView adds,
  so a server cannot mistake it for the app;
- none of the main WebView's handlers: its messages go to a host of its own (below).

**A context, defined before the page's scripts run.** `window.ChaticSubWebView` is a frozen
`SubWebViewContext`: `protocolVersion` (1), `viewId`, `platform`, `appVersion`, `locale` (the
language the user chose in the app), `theme` (the app's resolved theme, which can differ from the
OS's), `params` — what the web passed in `OpenSubWebView`, never put in the URL — and `appLink`,
the link that opens the page again (below). Nothing that
identifies the device, the install or the user. The script defines it only when the page's origin is
the one the view was opened on, so a page the view navigates to — another allowlisted one too —
finds
nothing (`subWebViewContextScript.ts`). A later theme or language change arrives as the push
`OnSubWebViewContextChanged`.

**A bridge of its own, with a subset of the vocabulary.** The page speaks the same message
vocabulary as the main web, through `window.ReactNativeWebView`, to a second `AppBridgeHost`
(`createSubBridgeHost.ts`) that registers only `SubWebViewRequestType` — and of that, the base set
and what the page's manifest permits (below):

| Request                       | What the sub WebView's host does                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `WebAppReady`                 | The handshake; lists the base set and the permitted rows of this table. No cache schema: nothing to store |
| `Ping`                        | Answered by the host itself                                                                               |
| `FinishSubWebView`            | Closes this view as `page`, handing `result` (JSON, at most 16 KiB) to the web                            |
| `SetSubWebViewTitle`          | Puts a title (1–100 characters) in the bar, over the document's own                                       |
| `CopyToClipboard`             | Writes text to the clipboard (permission `clipboard`)                                                     |
| `TriggerHaptic`               | Plays one short haptic, a tick, a tap or an outcome                                                       |
| `OpenURL`                     | Opens only what the view would hand to the OS — never the app's own links (`openUrl`)                     |
| `OpenShareSheet`              | Opens the OS share sheet with a message and an http(s) link — never a file (`share`)                      |
| `GetSubWebViewUserKey`        | This device's key for the page's origin — never the device id (`userKey`)                                 |
| `SetCanGoBack`                | The page claims Android back: presses are pushed to it as `OnBackPressed`                                 |
| `SetSubWebViewCloseGuard`     | The user's close is pushed to the page as `OnSubWebViewCloseRequested` first                              |
| `ReportSubWebViewError`       | Writes the page's error to the app's log under its origin, 20 per page load                               |
| `GetSubWebViewStorage` …      | The page's own storage: get, set, remove, clear, and what it holds (the five storage requests)            |
| `GetSubWebViewPermission`     | Where DoU stands with the OS for the camera or the microphone, asking nothing                             |
| `RequestSubWebViewPermission` | Asks the OS for the camera or the microphone, so its prompt does not arrive mid-capture                   |
| `OpenSettings`                | DoU's page in the OS settings, for a permission the OS will not ask for again                             |
| `RuntimeHello` …              | The app's own data, read through its runtime — only where the runtime gate opens them (below)             |

**The page's manifest decides the gated four** (and the runtime reads, below). Before it loads a hub or reviewed page, the screen
reads `/.well-known/chatic-app.json` from the opened origin — never from an `external` site, which
always gets the base set and the bar (see [Where it may go](#where-it-may-go)) (`subWebViewManifest.ts` in [`@chatic/mini-app-host`](../../../../libs/mini-app/host/README.md)). Each permission it
declares — `clipboard`, `share`, `openUrl`, `userKey` — adds one request; without a manifest, or with
one the shell cannot read, the page gets the base set only, and `permittedSubBridgeHandlers` leaves
the rest unregistered, so they answer `NOT_FOUND` as an older app would. The manifest also names the
page, and sets its display (`titled` asks for the bar; the default, `clean`, has none; `immersive` is
`clean` without the safe-area padding, see below) and orientation. The display names say what the user
sees; the first apps called `titled` `standard` and `clean` `fullscreen`, and those names are still read
(`subWebViewDisplayOf` in [`@chatic/mini-app-protocol`](../../../../libs/mini-app/protocol/README.md), which the desktop reads with too). It is fetched with a
3-second limit, kept in memory per origin for the run of the app, and refreshed behind each later
open; failures fall back to the defaults and are logged. The strict default is deliberate: pages
are written by people outside the app's team, who submit a bundle and ask for permissions in its
manifest; an administrator approves them at review, and the manifest deployed to the allowlisted
origin is that approval. What a page may reach is then one file a reviewer signed off, not
something every page gets by default.

**The runtime reads (2.26.0).** A reviewed page whose manifest declares a runtime permission —
`session`, `cloud`, `place`, `channel`, `chat`, `user` — may read the current cloud through the four
runtime requests, on a launch whose session the app's runtime holds; with `chatSend` (2.27.0) it may
also post plain text in the user's name to a room of the place the view opened on, and with `chatReact`
(2.32.0) set or remove one emoji reaction on a message of such a room. Three pieces decide
it:

- **The gate, once as the view opens** (`subWebViewRuntimeAccess.ts`, `subWebViewRuntimeGate.ts`): the
  session owner must be `native`, the page `reviewed`, a cloud selected (Home included: the session reports Home as no cloud on the relay's place, which
  `cloudOfSession` and `placeOfSession` read as the cloud `default` on that place), the
  manifest must declare one of the seven, and the WebView must report a frame's message under the
  frame's own origin (`subWebViewFrameOrigin.ts`). Otherwise the four requests are not registered at all.
  That last one is the Android module `SubWebViewFrames`, which answers with the check
  react-native-webview itself makes before it picks its messaging channel: without web message
  listeners the library reports the top-level page's URL for a message from any frame, so a frame of
  another site would pass the origin check. iOS reports the posting frame's own URL (`WKScriptMessage.frameInfo`) and needs no module; an
  app without the module, or a WebView that cannot be asked, counts as no. The
  cloud selected then is the one the view is bound to, for every page load in it. The runtime module
  is required only past the cheap checks, so a launch the page owns never loads it.
- **The whitelist** (`checkSubWebViewRuntimeRequest` in `@chatic/runtime`): methods that only
  read, of the `data` target only, by permission. Nothing that writes — a refresh that writes what it
  fetched into the cache included, since the page's arguments would decide where its rows land —
  nothing that moves a cursor or reaches another cloud, and nothing that switches the cloud or the
  place: those are session commands, and `session` is closed. Three cloud reads pass only for the
  current cloud's id, `cloud.getCloud` only with `{ cache: false }`, the one form of it that writes
  nothing; the member list only for the place the session is on, in the server's page size. Everything
  of a place is held to the place the view opened on, while the session is still there: a list by its
  query's `sid`, a place profile by its `<place>@` key, a room's reads by the room (checked by the
  bridge, below), a message by its id by the room it answers with; a user row by its id is closed
  (`otherPlace`), since it is the cloud's, not a place's. The two
  writes: `chat.sendChat` under `chatSend` passes only `{ channelId, content }` with text in both, the
  content at most 1,000 characters — no attachment, mention, reply or system row; `chat.setReaction`
  under `chatReact` passes only `{ chatId, emoji, action }`, the emoji one character and the action
  `on` or `off`.
- **The bridge, one per page load** (`subWebViewRuntimeBridge.ts`): its own runtime bridge host over the
  app's engine, so the page's streams are apart from the main web's and end with the load. It checks,
  in order, that the cloud is still the one the view opened on, the whitelist, the user's consent
  (`subWebViewRuntimeConsent.ts`, asked with a system alert and kept per user, page, cloud and place in
  its own MMKV file, every permission in one question; the text says what is read, that a place's
  rooms, messages and members come from this place only and another place asks again, with `user` that members come with what their accounts carry, and with `cloud`
  that an owned cloud comes with its owner, account, subscription and server; with `chatSend` or
  `chatReact` the alert's title and text say the page sends messages or adds and removes reactions —
  the user's own included — and an earlier yes without it does not count; a yes is kept with the wording's revision, and one given before the
  text said what members or an owned cloud carry is asked again if it covered `user` or `cloud`), for
  a reaction that the message is one the device holds (read from the cache, since the reaction names
  no room), for a message, a reaction and every read of a
  room that the room is one the device holds in the view's cloud and the place the view opened on, with
  the session still there (read from the cache through the page load's host, a failed read answering
  its own error; for `chat.cacheRead`, the room of the message it answered), and the view's
  budget
  (`subWebViewReadBudget.ts`: server reads at one per 250 ms and 60 a minute, messages apart at one per
  500 ms and 30 a minute, reactions apart at one per 250 ms and 60 a minute, cache reads apart at 600 a
  minute, all per view so a reload cannot reset
  them; each room check the bridge reads for a page spends the cache budget too, so neither a long
  list of rooms nor a loop of sends reads the cache for free). While the app is in the background
  (`AppState`), each stream keeps only
  its latest event and delivers it on return: every stream the whitelist opens sends its whole state
  each time, and on Android nothing reaches a page in the background anyway, so the events would
  otherwise pile up and arrive at once. Then the request goes to the
  runtime unchanged — unless the view closed or its cloud changed while the checks waited, which
  nothing is sent past. A
  page with `session` gets the current cloud's part of the session (`sessionForPage`), never the
  account's other clouds or the device's guest id. Pushes go only to the page load they belong to.

Once the session's cloud is not the view's, every open stream ends with `CLOUD_CHANGED` and nothing
answers again — the page cannot cause that, but a deep link handled under the view can. Why a page may
read the user's data at all, and why the boundary is which requests rather than which fields, is the
decision recorded in ADR-0320. In short: a page's purpose is the cloud's data, so it gets the rows DoU's
own screens get, and what keeps it safe is that every method it can reach only reads, only this cloud
— but for `chatSend`'s text message and `chatReact`'s reaction, which reach only a room of the place
the view opened on (ADR-0325, ADR-0357).

Everything else — cache, preferences, push tokens, purchases, files, `SendLog` — answers `NOT_FOUND`.
The handshake reply also carries the page's context as `subWebView`, and a message over 64 KiB is
answered `TOO_LARGE` before any handler sees it (`SUB_WEBVIEW_MESSAGE_LIMIT`).
The handlers are written for this host (`subBridgeHandlers.ts`), not borrowed from the main
WebView's: the boundary forbids that, and the main ones assume the main web is asking — its
`OpenURL`
opens the app's schemes. The table is typed by `SubWebViewRequestType`, so a request outside the
subset does not compile there — locally: CI does not type check `apps/mobile`. What CI does run is
`createSubBridgeHost.test.ts`, which checks the handshake lists exactly the subset.

**What a page may share.** `OpenShareSheet` goes through the same `DeviceService.openShareSheet` as the
main web's, but its own handler decides what reaches it. The link must be `http:` or `https:`
(`LINK_NOT_ALLOWED` otherwise): on iOS the share sheet treats a `file:` URL as the file itself, so a
page could otherwise hand another app a file from DoU's container. The app's own links are not
refused, unlike `OpenURL`'s: a shared link is text the user sends on, not a navigation, and the
message is free text that could carry the same link anyway. The check parses by hand (`originOf`),
not with `URL`, which React Native implements differently from the Node `URL` the tests run on.

There has to be a message that is not blank, or a link. A title is at most 100 characters, a
message 4,000 and a link 2,048; a field that is present but not a string within its limit, and an
empty link, are `INVALID`; a `null` field counts as left out. Only those three fields pass. What
reaches the OS differs by platform: Android hands the title to the receiving app as a subject (an
email's subject line, say) and appends the link to the message; iOS ignores the title. The reply carries React Native's `ShareAction`, which means
little on Android: it answers `sharedAction` as soon as the chooser opens, whatever the user then
does, and never an `activityType`; only iOS reports `dismissedAction` and the activity chosen. A
page that would rather copy than fail checks the handshake for `OpenShareSheet` first: apps built
before it answer `NOT_FOUND`.

**A key for the page's own server, not an identity.** `GetSubWebViewUserKey` answers `{ key }`, 64
lower-case hex characters, so a page's server can keep a user's data — a save game, progress — under
something stable, without an account and without the app telling it who the user is. The key is
HMAC-SHA-256 keyed by the device id over a fixed label and the page's origin
(`subWebViewUserKey.ts`):

- **Same device and origin, same key**, on every launch and in every view. **Another origin, another
  key** — `foo.apps.chatic.io` and `foo.apps-dev.chatic.io` too. Two pages' servers comparing keys cannot tell they
  share a user, and neither can work back from its key to the device id.
- **The origin is the shell's record** — the origin of the URL the view was opened on — never
  anything in the request, so a page can only ever get its own origin's key.
- **The device id is the one the main WebView is given** as `CHATIC_APP_UNIQUE_DEVICE_ID`
  (`DeviceInfo.getUniqueIdSync()`); no new id is made. With none — `null`, empty, or the library's
  `unknown` — the reply is `UNAVAILABLE` rather than a key every such device would share.
- **The label is the salt, and it is not a secret.** It is a constant in this public repository, so
  it only keeps this use of the device id apart from any other. What makes the key unlinkable is the
  device id, which a page never sees; whoever does hold it — DoU's own logs and crash reports carry it
  — can recompute any page's key. A secret salt built into the app would not change that much (it can
  be read out of the app binary) and would re-key every page if it were ever lost or changed.
- **The label never changes.** Changing it, or anything else in the derivation, changes every key and
  orphans every page's data kept under the old ones; `subWebViewUserKey.test.ts` pins two keys so
  that cannot happen unnoticed. A different key would be a new request.

How long a key lasts is how long the device id lasts:

| Event                         | iOS                                                                                                                                                                             | Android                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| What the id is                | react-native-device-info's own: the vendor id (IDFV, or a random UUID without one) when first read, then kept in the keychain (this device only) and in the app's user defaults | `Settings.Secure.ANDROID_ID`: one per app signing key, user and device on Android 8+; on 7.x one per user and device |
| Reinstall                     | The same key: the keychain entry outlives the app                                                                                                                               | The same key, for a build signed with the same key                                                                   |
| Erase or factory reset        | A new key, unless restored from a backup (below)                                                                                                                                | A new key                                                                                                            |
| A new phone                   | A new key, unless restored from a backup of the old one (below)                                                                                                                 | A new key                                                                                                            |
| Another user on the phone     | —                                                                                                                                                                               | A new key                                                                                                            |
| A build signed with a new key | —                                                                                                                                                                               | A new key on Android 8+: a locally signed build and the store's build see different ids                              |

The iOS rows are read from the library's code (`DeviceUID.m`), not checked on a device: an id is
looked up in the keychain first, then in the user defaults, and written back to both. A backup carries
the user defaults but not a this-device-only keychain entry, so a phone erased or replaced and then
restored from a backup keeps its key.

**What the key is not:**

- **Not the DoU account.** Two accounts on one phone get the same key; one account on two phones gets
  two. Signing out changes nothing.
- **Not proof of anything.** The page's server receives the key from the page's own script, and
  anyone can send it any 64 hex characters. A key is as good as a long random bearer value: it cannot
  be guessed, but whoever learns one (from that server's logs, say) can use it. A server that must know
  a request came from the app on that device needs a token the app signs, which does not exist yet.
- **Not secret from the page.** The page may keep it and send it where it likes; it means something
  only to that origin.

A page asks once its handshake lists `GetSubWebViewUserKey`; an app built before it answers
`NOT_FOUND`, and the page falls back to a sign-in of its own (an anonymous one keeps working until the
WebView's storage is cleared or the app reinstalled).

**Storage on the device, one file per origin.** The five storage requests keep a page's JSON values in
an MMKV file of its own (`subWebViewStorage.ts`, opened by `subWebViewStorageFile.ts`). The file is
opened on the page's first storage request, not when the view opens, so a page that never stores
leaves no file; once open it is kept for the run of the app, one per origin, because every MMKV
instance registers a memory-warning listener that an engine without `FinalizationRegistry` never
removes. The file's id
is `subwebview.` plus the first 32 hex characters of the origin's SHA-256, so it is the same on every
open, holds only characters a file name can, and is apart from the app's own files. Like the user key,
it is chosen from the shell's record of the opened origin, never from the request, so a page can reach
no other page's file. Pages are isolated by origin alone: an origin is never handed to a second page,
so nothing finer is needed.

- **It is the device's, not the account's.** The app's sign-out clears only its default MMKV file, so a
  page's data survives a sign-out and another account on the phone sees the same data — the same terms
  as the user key. It goes with an uninstall. Data that must follow the user belongs on the page's own
  server, under the key.
- **1,048,576 characters per origin**, counted as every key's length plus its value's JSON: what the
  page put there, not the file's size, which includes MMKV's reserve and the space removed keys left.
  The count is worked out on the first request and kept up to date after. A write past it is
  `QUOTA_EXCEEDED`; a write is all or none.
- **Keys are 1–200 characters**, and `__proto__` is refused: as a property of a reply it would set the
  object's prototype. One request is also held to the host's 64 KiB message limit, so a page writes
  more than that over several requests, and one value stays under it.
- **Only a clear trims the file.** MMKV does not shrink by itself, but its `trim` also drops the
  memory cache, so the next read loads the whole file again; removing keys leaves the space for the
  next write.
- **All or none, as far as the device lets it.** A write past the limit or with one bad entry changes
  nothing. A write the device itself refuses part way (a full disk) keeps what it wrote, is answered
  `INTERNAL_ERROR`, and the count is taken afresh on the next request.
- **In the base set.** Keeping its own data reaches nothing outside the view, so a page needs no
  manifest permission for it. The alternative a page already has, `localStorage`, is the WebView's
  and goes whenever the WebView's data is cleared.
- A file that cannot be opened is logged, and every storage request is answered `UNAVAILABLE`.
- No screen lets the user see or clear a page's data yet; that, and letting the user reset a page's
  user key, would come together.

**Only the origin the view was opened on is answered.** Every message is checked against that origin
before the host sees it; a page the view navigated to, or a frame elsewhere, gets no answer at all.
One caveat: on an Android System WebView too old for web message listeners, react-native-webview
reports a frame's message under the top-level URL, so a cross-origin frame inside the opened page
passes. There the runtime requests are not registered (the gate below), so such a frame reaches only
the base set and the manifest's four capabilities — the page's own storage, key, clipboard and share
sheet — and none of the user's DoU data. Current WebViews report the frame's own origin.

**Each page load gets a fresh host.** A host stays ready after its page's first message, so a
reloaded
page would be sent pushes before it listens; a new host holds them until the new page's handshake.
A title the last page asked for is dropped at the same moment, and so are its claim on back and its
close guard. A reply the old host sends after that still reaches the WebView, but cannot set either:
the load counter is bumped in `onLoadStart` itself, before the state that rebuilds the host.
`SubWebView.test.tsx` pins the context, the origin check and the user agent.

**Device features are left open.** Camera, microphone, file pickers and downloads behave as the
WebView and the OS make them behave; nothing is switched off for this view, and no manifest
permission is needed for them. The app does not limit or judge a page's use of a device: the person who
makes the page answers for it, and neither a setting nor the review that deploys a page to the
allowlisted domains is asked to stand in for that. The same holds for an `external` site — a link a
cloud's owner saved, which no review saw: its owner answers for it. What each feature does today, given the permissions the app declares:

| Feature     | iOS                                                                   | Android                                                                                            |
| ----------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Camera      | The OS asks, under DoU's name and DoU's camera purpose string         | Granted without a prompt once the app holds `CAMERA`                                               |
| Microphone  | The OS asks, under DoU's name and DoU's microphone purpose string     | Granted without a prompt once the app holds `RECORD_AUDIO`; asked for at run time when it does not |
| Location    | The app declares no location purpose; not usable                      | `geolocationEnabled` is off by default and no permission is declared                               |
| File picker | The OS picker                                                         | The OS picker                                                                                      |
| Downloads   | Not handled: the view sets no `onFileDownload` (unverified on device) | react-native-webview's default saves to the device's Downloads                                     |

Every prompt says "DoU", not the page: to the user, a page's use of a feature is the app's. The
microphone was added for voice messages, and a page gets it on the same terms as the camera: nothing
here refuses an audio capture, and react-native-webview offers no way to refuse audio alone — its iOS
grant setting answers the camera and the microphone with one value, and its Android client turns an
audio request into the app's `RECORD_AUDIO`. Adding location still needs a purpose string or
permission in the app, so an app release, and is done when a reviewed page needs it.

**Asking first, and the two WebView settings.** `GetSubWebViewPermission` and
`RequestSubWebViewPermission` (`subBridgeHandlers.ts`) are in the base set: they go through the
`PermissionService` the main web already uses, so a page can learn where DoU stands with the OS and ask
when the user reaches for the feature, instead of meeting the prompt in the middle of a capture. A kind
the OS refused and may still ask for reads `prompt`; one it will not ask for again reads `blocked`, and
`OpenSettings` takes the user to DoU's settings page. It also fixes what the table's Android row
cannot: a `<input capture>` on a device where DoU lacks `CAMERA` opens nothing, so a page that asks
first gets the permission before it opens one. Two settings keep the OS prompt the only one on iOS:
`allowsInlineMediaPlayback`, so a `<video playsinline>` preview plays in the page as in the main
WebView, and `mediaCapturePermissionGrantType="grantIfSameHostElseDeny"` on the hub and reviewed pages,
which answers a capture from the page's own host without WebKit asking a second time after the OS, and
denies one from a frame on another host. An `external` view uses `prompt` instead (below). A page that was granted nothing separately is not limited either: a page asks for a
kind, and the OS's answer to DoU is the answer for every page, because the OS prompt names DoU — a
limit per page would need patching the library (see [ADR-0289](../../../../docs/adr/0289-a-sub-webview-page-asks-the-os-for-the-camera-and-microphone-with-no-limit-of-its-own.md)).

### For a page's author

Pages talk to the shell through [`chatic-apps-sdk`](../../../../libs/mini-app/sdk/README.md)
(`libs/mini-app/sdk`, published as `@lemoncloud/chatic-apps-sdk`), or by hand following
[mini-app-protocol.md](./mini-app-protocol.md), which is the contract either way: the envelope,
the handshake, every request and push, errors, timeouts and limits. Three things from it that a page
most often gets wrong:

- Take the context from the handshake reply's `subWebView`, not from `window.ChaticSubWebView` while
  the first script runs: on Android the global can be defined after it.
- Hold request timeouts while the page is hidden: on Android nothing reaches the page while the app
  is in the background.
- Do not turn on the bridge logger forwarding (`setupBridgeLogger`): `SendLog` is not in the subset
  and every line would come back `NOT_FOUND`.

### A link back to a page

A page's context carries `appLink`, `https://app.chatic.io/apps/<appId>` for the app id the web
opened it as (`OpenSubWebView`'s `appId`), on the link host of this build — never from the page, so a
page cannot point it elsewhere. Opened without an id — by an older web, or from a page's own address tapped in a chat — the page's
label stands in. A
page shares `appLink` plus a query of its own; a tap opens the page in the app, at its root with that
query, through the main web, which resolves the id — see
[../system/deeplink.md](../system/deeplink.md#sub-webview-page-links). The shell only checks the link's
shape: which page an id is, it leaves to the web, so a page can move without its links changing.
Where the app is not installed, the landing site offers the app and the store, never the page in a
browser. A link opens any page the web resolves and the allowlist takes, whatever debug mode
says: the allowlist and the review are the gate, not where the link came from.

## A registered mini app's bar, and the loading and failure screens

When `OpenSubWebView` carries `miniApp` (`name` up to 100 characters, an optional https `icon`, `mine`, `detail`, `favorite`),
the screen draws `SubWebViewRunBar` whatever the page's `display`: back, the icon or the name's first
letter, the name, a menu when there is anything to offer in it, and close. The name is the web's; the host, the document title and
`SetSubWebViewTitle` do not reach this bar, and the page's context says `titled`. A malformed `miniApp`
is refused as `INVALID`. Back follows `decideSubWebViewBack`, as Android's button does, and close goes
through the page's guard.

The menu (`SubWebViewMoreSheet`) offers the details when `detail`, adding to or removing from favorites when
`favorite` is there at all (its value is how it stands), and edit and delete when `mine`. Details, edit and
delete close the view as `user` with `action` in `OnSubWebViewClosed`, past the close guard; delete asks first.
The favorite only turns in the menu: `SubWebViewService.setFavorite` keeps it, and whatever closes the view
carries it as `favorite` when it differs from the one the view opened with. The web does all of the work.

`SubWebViewLoadCover` covers every sub WebView, with or without `miniApp`. It says the page is loading
until the first load ends, and does not come back for a navigation inside the page. It says the load
failed on a network error at any time, since the library drops the page then, and on an HTTP status of
400 or more for the first page only. **Try again** makes a new WebView on the opened address. The close
control stays above the cover. See
[ADR-0465](../../../../docs/adr/0465-a-registered-mini-app-runs-under-a-bar-with-its-name-and-a-menu-for-whoever-registered-it.md).

## Where it may go

**A sub WebView opens any plain https site, in one of three tiers**, decided by the rule both shells
and both webs share (`@chatic/mini-app-protocol` `subWebViewTrust.ts`, `subWebViewTrustOf`).
`SubWebViewService.open` records the tier on the view, and the screen shows each one differently:

| Tier         | What                                                                      | Manifest          | Bar                                    |
| ------------ | ------------------------------------------------------------------------- | ----------------- | -------------------------------------- |
| `firstParty` | The hub, `https://apps.chatic.io` / `https://apps-dev.chatic.io`, exactly | read and applied  | as the manifest says                   |
| `reviewed`   | One label under those domains (`https://foo.apps.chatic.io`)              | read and applied  | as the manifest says                   |
| `external`   | Any other plain https site — a link a cloud's owner saved                 | **never fetched** | **always shown, titled with the host** |

The `reviewed` tier is what this shell's allowlist always was (`SUB_WEBVIEW_DOMAINS`,
`isAllowedSubWebViewUrl` in `@chatic/mini-app-host`, now a delegate of the shared
rule). The app's review pipeline is the only thing that deploys there, so the pattern means "a
reviewed page", and a new page needs a deploy rather than an app release.

An `external` site was never reviewed, so it gets no manifest permission. No request goes to its
`/.well-known` — a manifest there would be the author's word alone — so it claims no permission, and
`GetSubWebViewUserKey`, `CopyToClipboard`, `OpenShareSheet` and `OpenURL` answer `NOT_FOUND`. Device
features are a different matter: they are left open on every tier, an external site's included (see
[Device features are left open](#what-the-page-gets-and-what-it-does-not)). On Android the camera and
microphone are granted to the page shown without a prompt of its own once DoU holds the permission. On
iOS an external view asks with WebKit's prompt, which names the requesting host
(`mediaCapturePermissionGrantType` `prompt`): the view follows the site to origins the owner never
chose, so "the owner answers for it" no longer covers the origin asking. The other tiers keep the
silent grant below. The desktop shell refuses every
device request instead, so the two shells differ here. Its
display is `titled`: the bar is always there and shows the host of the page last committed in it, ahead of any title the
page sets or the web passes, so a third party under DoU's chrome cannot name itself DoU or draw a
full-screen copy of it. It loads at once, with no manifest to wait for.

The main WebView's handshake says `subWebViewOpenScope: 'anyHttps'`. The web ships before the
shell, so it offers an owner's own link only where the handshake says so; an app that predates this
says nothing and opens the reviewed pages alone. A push or a deep link still reaches only the
reviewed pages — the wider scope is for a link the owner saved, opened by the web. How the desktop
shows the same tiers is [the protocol's desktop section](./mini-app-protocol.md#the-desktop-shell).

It is a subtree on purpose, not `*.chatic.io`. That would take in the web app itself
(`dou.chatic.io` boots a second copy of the app in the view, and the storage the two WebViews share
is
kept apart by origin alone), the deep-link domain the main WebView's bridge trusts
(`app.chatic.io`),
every internal tool, and every subdomain created later — including one whose DNS record outlived its
service and that someone else now serves.

**A URL that parsers could read two ways is refused** as `NOT_ALLOWED`: userinfo, a port, a
backslash (Android reads it as `/`, so `https://evil.example\@foo.apps.chatic.io` would load
`evil.example`), whitespace, control characters and an IP literal. `SubWebViewService.test.ts` and
`subWebViewTrustTiers.test.ts` hold these cases.

**Inside the page**, every navigation is decided by `decideSubWebViewNavigation`. The view's
`originWhitelist` is `['*']` so that every one of them reaches it: react-native-webview checks that
list first and hands whatever fails it straight to the OS, the app's own schemes included.

| Navigation                                                                           | Top level      | Inside a frame |
| ------------------------------------------------------------------------------------ | -------------- | -------------- |
| The origin the view was opened on, `about:blank`                                     | Loads          | Loads          |
| Any other `https`, a reviewed page included — in a hub or reviewed page's view       | The OS browser | Loads          |
| Any other plain `https` but DoU's own hosts — in an `external` site's view           | Loads          | Loads          |
| `http`                                                                               | The OS browser | Dropped        |
| `mailto:`, `tel:`, `sms:`, `itms-apps:`, `market:`                                   | The OS         | Dropped        |
| The app's links: `chatic://`, `chatic-dev://`, `app(-dev).chatic.io/i`, `/s`, `/s/*` | Dropped        | Dropped        |
| `intent:`, `javascript:`, `file:`                                                    | Dropped        | Dropped        |
| `data:`, `blob:`                                                                     | Dropped        | Loads          |

In a hub or reviewed page's view only the opened origin loads, because the tier belongs to it: a
reviewed page that linked to another reviewed page, or to any other site, would otherwise carry the
view into an origin the shell never judged. An `external` site's view was never judged in the first
place, so it follows the site wherever plain `https` takes it — `www.naver.com` answers a phone with
a redirect to `m.naver.com`, and a sign-in goes through a host of its own; handed to the OS, both
left the view blank and the user in another app ([ADR-0408](../../../../docs/adr/0408-an-external-sites-sub-webview-follows-it-across-https-origins.md)).
DoU's own hosts are the exception: any `*.chatic.io` and `*.eureka.codes` origin (the app, the hub, reviewed pages, the
sign-in relay) still goes to the OS, because the two
WebViews share storage kept apart by origin alone, and a third party's link to the web app's host
would otherwise boot a second, signed-in copy of the app on a route it picked. The bridge does not
follow: the page's host answers the opened origin alone (`onMessage` drops everything else), the
context script defines nothing on another origin, and storage is the opened origin's. The bar names
the last committed top-level page (`onPageUrlChange`, from `onLoad` once loading
ends — not `onNavigationStateChange`, which on iOS also receives the start event, with the target URL
and `loading` false) and nothing while a load toward another origin has not committed, so a navigation that never
commits — a 204, a download, a stalled server — leaves no foreign host over the page on screen; a long
host is cut at its start. `http`, a port, an IP literal and the app's own links are decided as before. A request with no `isTopFrame` — Android reports none — is decided as a top-level one. The app's own
links are dropped because the web that opened the view owns the app's routing; a page under it must
not drive it. Loaded in the view, the universal-link paths would show the invite bounce page, and
handed to the OS they would re-enter the app on Android. `target=_blank` and `window.open` load in
the same view — `setSupportMultipleWindows={false}` on Android, and on iOS react-native-webview
loads a
request with no target frame in the view it came from — so they go through the same check. A login
that runs in a popup and answers through `window.opener` therefore does not work in a sub page.

## Lifecycle

One view at a time; a second `OpenSubWebView` is refused with `ALREADY_OPEN`.

```mermaid
sequenceDiagram
    participant Web as Web (main WebView)
    participant Handler as subWebViewHandlers
    participant Service as SubWebViewService
    participant Routing as routeSubWebViewEvents
    participant Screen as SubWebViewScreen

    Web->>Handler: OpenSubWebView { url, title? }
    Handler->>Service: open()
    Service-->>Routing: opened
    Routing->>Screen: navigate('SubWebView')
    Handler-->>Web: OnOpenSubWebView { viewId }
    Note over Screen: the user taps close, or Android back with no history
    Screen->>Service: close(viewId, 'user')
    Service-->>Routing: closed → goBack()
    Service-->>Handler: closed (notifyHost)
    Handler-->>Web: OnSubWebViewClosed { viewId, reason: 'user' }
```

| Reason   | Who closed it                                                                                      |
| -------- | -------------------------------------------------------------------------------------------------- |
| `user`   | The close control (the bar's, or the floating one), or Android back with no page to go back to     |
| `host`   | The web, with `CloseSubWebView`                                                                    |
| `system` | The shell, before a deep link or a tapped push navigates the web, or after the page's process died |
| `page`   | The page, with `FinishSubWebView` — the only reason that carries a `result`                        |

**A page whose process died closes the view** as `system` (`onContentProcessDidTerminate` on iOS,
`onRenderProcessGone` on Android), with no reload: the OS reclaims a heavy page's memory, and a page
that did it once would do it again. The main WebView reloads instead, since it is the app. The
exception is iOS ending the process while the app is in the background, which WebKit does to any page:
the view reloads once, and closes only if it happens again.

**A deep link or a tapped push closes the view first.** `useDeepLinkNavigation` closes a showing
view
as `system` before it sends `OnNavigate` (or resets the navigator for a native route), so the web
hears why the view went before it hears where to go, and what it opens is not hidden underneath.

**The web reloading under the view closes it without a word.** `MainScreen` calls
`resetForNewHost()` on every `WebAppReady`: a handshake after the first is a page that reloaded, and
the page that opened the view is gone. The view is dismissed and no `OnSubWebViewClosed` is sent.

**The user's close can be asked of the page first.** A page with something to lose turns on its close
guard (`SetSubWebViewCloseGuard`); the close control and an Android back press that would close then
push `OnSubWebViewCloseRequested` instead, and the page closes with `FinishSubWebView` or stays. A
second close within three seconds of the first closes anyway (`subWebViewCloseGuard.ts`), so a page
that hangs cannot keep the user in. Only `user` closes are guarded; `host`, `system` and `page` are not.

**A `clean` page — the default — has no bar but keeps a close control**, floating over its top-right corner,
so a page cannot leave the user without a way out. Until the manifest is in the screen shows that
control alone and no page, so even a manifest that never answers leaves the user a way out. The
manifest's orientation is applied with react-native-screens' `orientation` screen option once the
manifest is in (not yet checked on a device for a full-screen modal).

**The screen pads every edge by the safe area**, unless the page asked for `immersive`. The page lies
wholly inside it and needs no insets
(that `env(safe-area-inset-*)` then reads 0 is not yet checked on a device):
top and bottom under the status bar (and the page's bar, if it asked for one) and above the home indicator, and the sides too, for the notch in
landscape. The padding takes the theme background.

**An `immersive` page gets no padding at all** and draws under the system bars, which stay visible,
with the floating close control where `clean` has it. The theme background was the problem: a page with its own full-screen
scenery showed it as a band above and below, and a single colour for the padding would only have moved
the seam, since a page's own edge is rarely one flat colour. Such a page is told the insets instead, so
it can keep its own controls clear: the screen hands them to `SubWebView`, which sets
`--chatic-safe-area-inset-*` on the page's `<html>` with every load and again on each change
(`subWebViewInsetScript.ts`). `env(safe-area-inset-*)` cannot carry this alone — WKWebView reports it
only under `viewport-fit=cover`, and an Android WebView before M136 not at all — which is also why the
main WebView is told its insets as custom properties. `SubWebView` pins `contentInsetAdjustmentBehavior`
to `never`, react-native-webview's default: an inset the scroll view applied itself would be one WebKit
then stopped reporting to `env()`. The desktop has no system bars and shows `immersive` as
`clean`.

**The page is also told its display and the insets as values**, for a page that draws on a canvas
and cannot read CSS: the screen hands `SubWebView` the display it shows, and the context carries it as
`display` with the insets as `safeArea` — the very values the custom properties carry
(`subWebViewSafeAreaOf`), 0 on every edge for a padded page. They come from the app's own safe-area
measurement, which the screen has before the view mounts, so the global and the handshake carry them
from the first load even where the custom properties trail the page on Android. A change is pushed as
`OnSubWebViewContextChanged` only once the insets have stayed put for 200 ms
(`SUB_WEBVIEW_SAFE_AREA_SETTLE_MS`): a rotation moves them several times on its way, and the custom
properties follow every step while the push carries where they came to rest.

**The screen cannot be swiped away.** It is a `fullScreenModal` with gestures off, so every close
goes through the close control or Android back, and the web always hears of it. If the screen leaves
some other way anyway, its unmount closes the view as `user`; once the service has closed it, that
call answers `NOT_OPEN` and does nothing. The other way round, a close control pressed on a screen
the
service no longer knows leaves by itself, since nothing else would take it down.

**Android back** goes to the page first when it claimed back with `SetCanGoBack` (pushed as
`OnBackPressed`, and nothing else happens), then to the page's own history, then closes the view
through the close guard (`decideSubWebViewBack`). The main WebView's back
listener (`useAndroidBack`) passes the press on while a view shows: listeners run newest first, and
that one is re-added whenever the web's `canGoBack` changes, so it can end up above the sub
WebView's.

## The boundary

The main WebView (`webview/`) and the sub WebView (`subWebView/`, `features/subWebView/`) never
import
each other. They meet only in the `SubWebViewService` of `@chatic/mini-app-host/mobile` (one instance, from `services`), which holds the allowlist and the view that is
showing and tells two listeners about each change: `routeSubWebViewEvents`, which shows and
dismisses
the screen, and the main WebView's handler, which tells the web. `apps/mobile/eslint.config.mjs`
enforces it with `no-restricted-imports`, both ways; the one path let through is
`webview/hooks/appEventContract`, test support with no runtime that every event's colocated test
uses. `useAndroidBack` and `useDeepLinkNavigation`
reach the view only through that service too.

The reason is what a shortcut would carry across: an import from `webview/` into the sub side is how
the main WebView's injection or handlers would end up in front of a page that must not have them,
and
an import the other way ties the main WebView to a screen it should only know through the service.

## Files

| File                                                   | Role                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------- |
| `libs/mini-app/host/src/mobile/SubWebViewService.ts`   | Validates, records the view, reports opened/closed                      |
| `libs/mini-app/host/src/subWebViewAllowlist.ts`        | `SUB_WEBVIEW_DOMAINS`, `isAllowedSubWebViewUrl` (the `reviewed` tier)   |
| `src/app/webview/hooks/subWebViewHandlers.ts`          | `OpenSubWebView` / `CloseSubWebView`, and the `OnSubWebViewClosed` push |
| `src/app/subWebView/SubWebView.tsx`                    | The second WebView: its context, its host, the origin check             |
| `src/app/subWebView/createSubBridgeHost.ts`            | The sub WebView's own `AppBridgeHost`, with the subset only             |
| `src/app/subWebView/subWebViewRuntimeAccess.ts`        | The runtime gate as the view opens, and the cloud it binds the view to  |
| `src/app/subWebView/subWebViewRuntimeGate.ts`          | The gate's rule, kept free of the runtime module                        |
| `src/app/subWebView/subWebViewRuntimeBridge.ts`        | The four runtime requests: cloud, whitelist, consent, room, budget      |
| `src/app/subWebView/subWebViewRuntimeConsent.ts`       | The user's yes per user, page and cloud; `…ConsentPrompt.ts` asks it    |
| `src/app/subWebView/subWebViewReadBudget.ts`           | A view's budgets: server reads, and messages sent                       |
| `src/app/subWebView/subBridgeHandlers.ts`              | The page-facing handlers, typed by `SubWebViewRequestType`              |
| `src/app/subWebView/subWebViewUserKey.ts`              | The page's key, from the device id and its origin                       |
| `libs/mini-app/host/src/mobile/subWebViewStorage.ts`   | A page's storage: the limits, the count, all-or-none writes             |
| `src/app/subWebView/subWebViewStorageFile.ts`          | Opens an origin's MMKV file                                             |
| `src/app/subWebView/subWebViewCloseGuard.ts`           | Whether the user's close asks the page first, and the forced second one |
| `src/app/subWebView/useSubWebViewBack.ts`              | Android back: the page's claim, then history, then close                |
| `src/app/subWebView/chaticAppsSdk.contract.test.ts`    | `chatic-apps-sdk` run against this host and its handlers                |
| `src/app/subWebView/subWebViewContextScript.ts`        | `window.ChaticSubWebView`, for the opened origin only                   |
| `libs/mini-app/protocol/src/subWebViewTrust.ts`        | The 16 KiB data, 64 KiB message and 100-character title limits          |
| `libs/mini-app/host/src/subWebViewManifest.ts`         | Reads, checks and caches a page's manifest                              |
| `libs/host/mobile/src/deeplinks/deeplinkUtils.ts`      | Checks a page's app link and hands it to the web as `/apps/<appId>?…`   |
| `libs/mini-app/protocol/src/subWebViewLink.ts`         | Reads a page link and builds `appLink` — shared with web                |
| `src/app/subWebView/subWebViewNavigation.ts`           | Load, hand to the OS, or drop                                           |
| `src/app/features/subWebView/SubWebViewScreen.tsx`     | The manifest, then the bar or the floating close control, orientation   |
| `src/app/features/subWebView/routeSubWebViewEvents.ts` | Navigates to the screen and back as the service reports                 |

## Checking it by hand

Any page deployed on a subdomain of `apps-dev.chatic.io` (or `apps.chatic.io`) will do — nothing else
opens. The game `https://dou-raise.apps.chatic.io/` is the page kept for trying it: the web's
mini app tab lists it for everyone (in the mini app home, or on the tab itself where it is a grid). The debug screen's
URL field starts at its development host, `https://dou-raise.apps-dev.chatic.io/`, and takes any other
page. The allowlist takes `apps-dev.chatic.io` in every build, so an unlocked store build opens a
development page too. A page reaches
`CopyToClipboard`, `OpenShareSheet`, `OpenURL` and `GetSubWebViewUserKey` only when its deployed
manifest grants them; without one, those four answer `NOT_FOUND`.

The camera and microphone requests (2.20.0) need no manifest. To try them, open a page that captures
and have it call `apps.permissions.request('camera')` (`chatic-apps-sdk`), or send
`RequestSubWebViewPermission` with `{ kind: 'camera' }` from its own script. Expect the OS prompt once,
under DoU's name; then `getUserMedia` should show a preview inside the page on iOS. Refuse it and ask
again to see `prompt`; choose "don't ask again" on Android and ask once more to see `blocked`, then
`OpenSettings`.

A page link can be tried without a page sharing one, by handing the OS the link (a dev build claims
the `app-dev` host):

```bash
adb shell am start -a android.intent.action.VIEW -d https://app-dev.chatic.io/apps/dou-raise
```

```bash
xcrun simctl openurl booted https://app-dev.chatic.io/apps/dou-raise
```

The page opens over whatever the app shows. On the simulator a universal link needs the association
file deployed and fetched; until then Safari opens the landing page, which offers the app or the store.

Open it from the web's debug panel → **Sub WebView (app)**: a URL, an optional title and `params`, and
a log of how the view closed, with the `result` the page handed back. A URL a sub WebView does not
open (userinfo, a port, an IP literal, …) answers `NOT_ALLOWED`. The screen hears the close only while it is the one showing in the panel: switch to
another screen while the view is open and that close is not logged. The Bridge screen's
`OpenSubWebView` preset sends the same request but shows no close event.

In a development build the sub WebView is inspectable like the main one (`webviewDebuggingEnabled`):
Safari's Develop menu on iOS, `chrome://inspect` on Android.
