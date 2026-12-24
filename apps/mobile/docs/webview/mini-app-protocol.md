# The mini app protocol

> `protocolVersion` 1, `BRIDGE_VERSION` 2.36.0. This document states the protocol as it stands. Which
> bridge version brought each part is in [Version history](#version-history) at the end; an app built
> before a version lacks what it brought, which a page learns from the handshake rather than from a
> version number.

What a mini app — a page shown in the app's mini app view — and the shell say to each other, stated as
rules. The shell
side is this app; the page side is whatever runs on an allowlisted origin, normally through
[`chatic-apps-sdk`](../../../../libs/mini-app/sdk/README.md), the library page authors use
instead of speaking this protocol by hand. Both sides
are held to this document: the SDK may hide it from authors, but it may not disagree with it.

How the app builds that view, where it may go and how it closes are in [the view's own doc](./sub-webview.md).
The app calls the view the sub WebView, and the message names below keep that name (`FinishSubWebView`,
`window.ChaticSubWebView`); `chatic-apps-sdk` wraps them under mini app names, so a page built with it
never meets them. This document covers only the conversation.

The words **MUST**, **MUST NOT**, **SHOULD** and **MAY** are used in their usual sense: a page or a
shell that breaks a MUST is wrong, one that ignores a SHOULD needs a reason.

## Terms

| Term          | Meaning                                                                             |
| ------------- | ----------------------------------------------------------------------------------- |
| page          | The document loaded in the sub WebView, on an allowlisted origin                    |
| opened origin | The origin of the URL the view was opened on — the only one the shell answers       |
| shell         | The native app hosting the view                                                     |
| host          | The sub WebView's own `AppBridgeHost`, one per page load                            |
| opener        | The main web, which asked for the view with `OpenSubWebView` and hears its close    |
| request       | A message from the page that the host answers once                                  |
| reply         | The host's answer to one request, matched by `refId`                                |
| push          | A message from the host that answers no request                                     |
| subset        | The requests the host answers: `SubWebViewRequestType` in `@chatic/bridge-messages` |
| manifest      | The page's own declaration of what it needs, served from its origin                 |
| base set      | The requests every page gets, with or without a manifest                            |

## Features

Everything a page can do, by what it is for. **Opened by** is what the phone shell needs before it
answers: _base_ is every page, a permission name is one the [manifest](#manifest) declares. The
desktop column is the [desktop shell](#the-desktop-shell); the last column is what
`chatic-apps-sdk` calls it.

| Feature                    | Means                                                                                                 | Opened by                                                  | Desktop shell                                   | `chatic-apps-sdk`             |
| -------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------- | ----------------------------- |
| Connecting, starting state | [Handshake](#handshake) (`WebAppReady`, `Ping`); the [context](#context)                              | base                                                       | Answered                                        | `connect`, `context`          |
| Theme, language, safe area | Push `OnSubWebViewContextChanged`                                                                     | base                                                       | Never pushed: the context stays the opening one | `onContextChange`             |
| Closing, with a result     | `FinishSubWebView`                                                                                    | base                                                       | Answered                                        | `finish`                      |
| Title                      | `SetSubWebViewTitle`                                                                                  | base; shown with `display: titled`                         | Answered                                        | `setTitle`                    |
| Haptics                    | `TriggerHaptic`                                                                                       | base                                                       | `NOT_FOUND`                                     | `haptic`                      |
| Back                       | `SetCanGoBack`, push `OnBackPressed`                                                                  | base; only Android has a back button                       | `NOT_FOUND`                                     | `onBack`                      |
| Asking before a close      | `SetSubWebViewCloseGuard`, push `OnSubWebViewCloseRequested`                                          | base                                                       | `NOT_FOUND`                                     | `onCloseRequest`              |
| Error reports              | `ReportSubWebViewError`                                                                               | base                                                       | Answered                                        | `reportError`                 |
| Storage on the device      | The five [storage](#storage) requests                                                                 | base                                                       | `NOT_FOUND`; the page's own web storage works   | `storage`                     |
| Camera and microphone      | The three [device](#device-permissions) requests                                                      | base                                                       | `NOT_FOUND`                                     | `permissions`, `openSettings` |
| Clipboard                  | `CopyToClipboard`                                                                                     | `clipboard`                                                | `NOT_FOUND`                                     | `copy`                        |
| Share sheet                | `OpenShareSheet`                                                                                      | `share`                                                    | `NOT_FOUND`                                     | `share`                       |
| Opening outside the app    | `OpenURL`                                                                                             | `openUrl`                                                  | `NOT_FOUND`                                     | `openUrl`                     |
| User key                   | `GetSubWebViewUserKey`                                                                                | `userKey`                                                  | `NOT_FOUND`                                     | `getUserKey`                  |
| Display                    | The manifest's `display`: `titled`, `clean`, `immersive`; the context's `display` ([Layout](#layout)) | The manifest                                               | Always with the bar; not in the context         | `context.display`             |
| Safe area                  | The shell pads `titled` and `clean`; `immersive` gets the CSS properties and the context's `safeArea` | `display: immersive` (0 on every edge otherwise)           | No system bars; not in the context              | `context.safeArea`            |
| Orientation                | The manifest's `orientation`                                                                          | The manifest                                               | Not applied: a window                           | None                          |
| Links to the page          | The context's `appLink` ([Links to a page](#links-to-a-page))                                         | base                                                       | Not in the context                              | `link`                        |
| Reading the cloud's data   | The four [runtime](#runtime-reads) requests, pushes `OnRuntimeEvent`, `OnRuntimeSessionChanged`       | A runtime permission, and [six conditions](#runtime-reads) | `NOT_FOUND`                                     | `data`                        |
| Sending a text message     | `RuntimeCall` of `chat.sendChat`                                                                      | `chatSend`, and the same six conditions                    | `NOT_FOUND`                                     | `data.sendMessage`            |
| Reacting to a message      | `RuntimeCall` of `chat.setReaction`                                                                   | `chatReact`, and the same six conditions                   | `NOT_FOUND`                                     | `data.react`                  |

**Every other write is closed** — editing or deleting a message, attachments, mentions, replies,
making a room. Whatever a page reaches through the runtime is listed in
[What each permission hands over](#what-each-permission-hands-over).

## Versions

Three version values travel, and only one of them decides anything.

| Value                                               | What it is                                                | Decides                                                    |
| --------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------- |
| `supportedWebMessages` in the handshake reply       | The requests this host answers                            | **Everything a page may send.** The only capability signal |
| `ChaticSubWebView.protocolVersion` (an integer)     | This protocol's major version. 1 today                    | Whether the page understands the shell at all              |
| `BRIDGE_VERSION` (semver, shared with the main web) | The version of the message vocabulary both WebViews speak | Nothing at run time; it dates a change                     |

- **`protocolVersion` changes only on a breaking change** (see [Compatibility](#compatibility)). A
  page MUST refuse to run against a major it does not know, and SHOULD tell the user which side
  needs updating: the page, when the app's major is newer (its author updates `chatic-apps-sdk`), or
  the app, when it is older. A new request or field is not breaking and does not change it.
- **A page MUST decide what to send from `supportedWebMessages`, never from a version number.** An
  app built before a request answers `NOT_FOUND`; the handshake lists only what this host has a
  handler for, so a request it lists is one it answers.
- **A page SHOULD send its `BRIDGE_VERSION` as the envelope's `version`.** The host copies it into
  the reply and its logs and makes no decision on it.
- **The handshake reply's `appVersion` is the shell's `BRIDGE_VERSION`, not the app's version.** The
  name predates this protocol and is kept for the main web. The app's version is the context's
  `appVersion`.
- **The handshake reply's `protocolVersion` is not the major either.** It is the request's
  `version` echoed back, a semver string such as `2.15.0`. A page MUST check the major against the
  context's `protocolVersion`, never against the reply's field of the same name.

## Transport

Every message is a JSON string.

- **Page → shell:** `window.ReactNativeWebView.postMessage(JSON.stringify(message))`.
- **Shell → page:** a `message` event whose `data` is the JSON string. It is dispatched on `window` on
  iOS and on `document` on Android. A page MUST listen on both; each message arrives on one of them,
  once.
- A page MUST ignore a `message` event whose `data` is not a string or does not parse to an object
  with a string `type`. Other scripts and frames post messages too.
- Messages are not queued on the shell side: requests run concurrently, and two replies MAY arrive in
  a different order from their requests.

## Envelope

### Request

```json
{ "type": "SetSubWebViewTitle", "data": { "title": "Quiz" }, "refId": "k3j9x2", "version": "2.15.0" }
```

| Field     | Rule                                                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------- |
| `type`    | MUST be a request name                                                                                                    |
| `data`    | MUST be an object; `{}` for a request with no payload                                                                     |
| `refId`   | MUST be a string unique among this page load's pending requests. A request without one gets a reply the page cannot match |
| `version` | SHOULD be the page's `BRIDGE_VERSION`                                                                                     |

### Reply

A reply carries the request's `refId` and `success`. **A page MUST match a reply to its request by
`refId`, and MUST read the outcome from `success` and `error.code` alone** — not from `type`, which
takes one of two shapes on failure:

```json
{ "type": "OnSetSubWebViewTitle", "success": true, "data": {}, "refId": "k3j9x2", "version": "2.15.0" }
```

```json
{ "type": "OnSetSubWebViewTitle", "success": false, "error": { "code": "INVALID", "message": "…" }, "refId": "k3j9x2" }
```

```json
{
    "type": "ERROR",
    "success": false,
    "refId": "k3j9x2",
    "error": { "code": "NOT_FOUND", "message": "…", "traceId": "…", "requestType": "…", "recoverable": true }
}
```

- A refusal by the request's own handler has `type` `On<Request>` and `error: { code, message }`.
- A refusal by the host itself — no handler (`NOT_FOUND`), a handler that threw (`INTERNAL_ERROR`), a
  message over the size limit (`TOO_LARGE`) — has `type` `ERROR` and more fields in `error`, which a
  page MAY log and MUST NOT depend on.
- `Ping` is answered with `type` `Pong`, not `OnPing`.
- `error.message` is English for a developer. A page MUST NOT show it to the user or branch on it.

### Push

A push has `type`, `success: true`, `data` and a `refId` the host made up, which matches no request.
A page MUST treat any message whose `refId` matches no pending request as a push, route it by
`type`, and ignore a `type` it does not know.

## Handshake

1. The page sends `WebAppReady` with `data: {}` before any other request.
2. The host answers `OnWebAppReady`:

    | Field                  | Meaning                                                            |
    | ---------------------- | ------------------------------------------------------------------ |
    | `supportedWebMessages` | What this host answers: the base set and what the manifest permits |
    | `supportedAppMessages` | The replies paired with them. Pushes are not listed                |
    | `appVersion`           | The shell's `BRIDGE_VERSION` (see [Versions](#versions))           |
    | `protocolVersion`      | The request's `version`, echoed                                    |
    | `subWebView`           | The same `SubWebViewContext` as `window.ChaticSubWebView`          |

3. The host holds every push until the page's first message, then sends them in order. The hold
   has no ceiling, and needs none: before its first message a page can be pushed only a context change
   (a theme, a language, a settled safe area), since every other push answers something the page sent. Any message
   but `SendLog` releases them, not only `WebAppReady`; a page that sends something first may receive
   pushes before it has the handshake's answer.

**The handshake reply carries the context.** On Android, `window.ChaticSubWebView` can be defined
after the page's first script runs, so a page that reads it early finds nothing and cannot tell "not
yet" from "not in the app". The reply arrives at a known moment, so a page SHOULD take the context
from the reply and nowhere else. When the reply has no `subWebView` (an app before 2.15.0), the page
reads the global after its `load` event.

**Whether the page is in the app at all** is `window.ReactNativeWebView`, which the WebView defines
before any script of the page runs. A page that finds none is in a browser tab: it has no bridge, no
context and no `params`. A page that finds one but gets no handshake reply was navigated to from the
opened origin, and is not answered (see [Timing](#timing)).

## Context

`window.ChaticSubWebView`, and the handshake's `subWebView`, is a frozen `SubWebViewContext`:

| Field             | Type                                 | Meaning                                                                                |
| ----------------- | ------------------------------------ | -------------------------------------------------------------------------------------- |
| `protocolVersion` | `1`                                  | This protocol's major version                                                          |
| `viewId`          | string                               | The view; opaque to the page                                                           |
| `platform`        | `'ios' \| 'android' \| 'desktop'`    | The OS, or `desktop` for the desktop app (see [The desktop shell](#the-desktop-shell)) |
| `appVersion`      | string                               | The app's own version (`0.31.0`)                                                       |
| `locale`          | string                               | The language the user chose in the app (`ko`, `en`)                                    |
| `theme`           | `'light' \| 'dark'`                  | The app's resolved theme, which can differ from the OS's                               |
| `params`          | object                               | What the opener passed, `{}` when nothing; JSON, at most 16 KiB                        |
| `appLink`         | string                               | The link that opens this page: see [Links to a page](#links-to-a-page)                 |
| `display`         | `'titled' \| 'clean' \| 'immersive'` | The display the shell **shows** the page in, not the one the manifest asked for        |
| `safeArea`        | `{ top, right, bottom, left }`       | How far the system bars reach into the page, in CSS px; see [Layout](#layout)          |

- It is defined only on the opened origin. A page the view navigated to finds nothing, even on
  another allowlisted origin.
- What the shell puts in it identifies nothing — not the device, the install or the user. `params`
  are the opener's, not the shell's: DoU's own web opens a mini app with
  [launch params](#launch-params) that name the user within one cloud. A later change of `theme`,
  `locale` or `safeArea` arrives as `OnSubWebViewContextChanged`; the global keeps its first values,
  and the handshake reply carries the values as they are when the page asks.
- `display` and `safeArea` are absent from an app before 2.30.0 and from the desktop shell. A page that
  finds no `safeArea` reads the `--chatic-safe-area-inset-*` properties, then `env()`, as before; one
  that finds no `display` cannot tell its display, as before. Their presence is the only signal: they
  are fields, not requests, so the handshake does not list them.

## Launch params

When DoU's own web opens a mini app — the hub, or one of the links a cloud's owner registered — `params` is a
`MiniAppLaunchParams`:

| Field          | Type                     | Meaning                                                                |
| -------------- | ------------------------ | ---------------------------------------------------------------------- |
| `cloud`        | `{ id, name }`           | The cloud the user has open                                            |
| `place`        | `{ id, name }` or `null` | The place the user has open, `null` when none                          |
| `user.id`      | string                   | The user's id **in that cloud** — another cloud gives another id       |
| `user.name`    | string                   | The nick in the open place, else the cloud profile's name; may be `''` |
| `user.isOwner` | boolean, the hub only    | Whether the user owns the cloud. Absent for every page but the hub     |
| `miniApps`     | array, the hub only      | The cloud's mini apps, `{ id, name, host }` each, in the owner's order |

- It carries nothing that authenticates: no session token, relay token or cloud token, and no key
  named for one. A page's server MUST NOT treat these values as a sign-in — any page can be opened
  in a browser tab with whatever `params` its author types.
- `user.isOwner` and `miniApps` are sent to the hub (`https://apps.chatic.io`,
  `https://apps-dev.chatic.io`) alone: the first for it to offer the owner the link settings, the
  second for it to list the cloud's mini apps. No other page is told who owns the cloud or which
  other sites it uses, and no mini app can sit on those hosts: an owner's address there is refused
  when saved, so a page on them is always the hub.
- The hub is the way into a cloud's mini apps. It hands its choice back as its `finish` result:
  `{ action: 'openMiniApp', id }` opens the mini app with that id, which the web looks up in its own
  list (so the hub never names an address), and `{ action: 'openMiniAppLinkSettings' }` takes an owner
  to adding one. A result counts only while the cloud the hub was opened for is still the active one.
- Names are cut to 200 characters. A page opened some other way may get other `params`; a page reads
  them as unknown until they have this shape.

## The desktop shell

The desktop app shows a sub WebView as a modal over its window. What it opens, and how far it trusts
it, is one of three tiers, decided by one shared rule (`@chatic/mini-app-protocol` `subWebViewTrustOf`):

| Tier         | What                                                                      | Manifest             | Bar title                   |
| ------------ | ------------------------------------------------------------------------- | -------------------- | --------------------------- |
| `firstParty` | The hub, `https://apps.chatic.io` / `https://apps-dev.chatic.io`, exactly | read (name, display) | the page's, as on the phone |
| `reviewed`   | One label under those domains (`https://quiz.apps.chatic.io`)             | read (name, display) | the page's, as on the phone |
| `external`   | Any other plain https site — a link a cloud's owner registered            | **never fetched**    | **its host, always**        |

- The main window's handshake says `subWebViewOpenScope: 'anyHttps'`, as the phone shell's does. A
  shell that reports no `subWebViewOpenScope` opens the reviewed pages only, as it always has.
- A URL a parser could read two ways is not opened: userinfo, a port, a backslash, whitespace, a
  control character, an IP literal.
- The page's host answers `WebAppReady`, `Ping`, `FinishSubWebView`, `SetSubWebViewTitle` and
  `ReportSubWebViewError`, on every tier, and nothing else — every other request is `NOT_FOUND`,
  whatever the manifest declares. A manifest gives the bar its fallback name and the display
  (`titled` by default here; `clean` fills the window and keeps the bar; `immersive` is shown as
  `clean`, since a window has no system bars). An external site is always `titled`. The display
  names are the phone's, earlier names included (see [Layout](#layout)).
- Only the opened origin loads in a hub or reviewed page's view. Another https URL — a link, a
  redirect, `window.open` — goes to the OS browser and the view stays. An `external` site's view
  follows any plain https URL but `*.chatic.io` and `*.eureka.codes`, and its bar shows the host of the page last committed. Other schemes are
  dropped.
- Esc and the bar's close control close the view as `user`. There is no close guard and no
  `OnSubWebViewContextChanged`: the context is the one the view opened with.
- Each origin gets storage of its own, kept across launches; every device permission is refused.
- The transport is the phone's, `window.ReactNativeWebView.postMessage` and `message` events on
  `window`, so a page built with `chatic-apps-sdk` runs unchanged.

## Manifest

A page declares what it needs in a manifest, served from its own origin at
`/.well-known/chatic-app.json` — for `https://quiz.apps.chatic.io/`, at
`https://quiz.apps.chatic.io/.well-known/chatic-app.json`:

Only the hub and a reviewed page have one read. On the phone as on the desktop, an `external` site —
any other https site, a link a cloud's owner saved — is never asked for a manifest: it gets the base
set, the bar, and its host as the bar's title whatever it sets (the tiers are in
[the desktop section](#the-desktop-shell)).

```json
{
    "manifestVersion": 1,
    "name": "DoU Quiz",
    "permissions": ["share", "userKey"],
    "orientation": "portrait"
}
```

| Field             | Values                                                                                                                                                                             | Without it                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `manifestVersion` | `1`                                                                                                                                                                                | No manifest at all         |
| `name`            | 1–100 characters; the bar's title when nothing else names the page                                                                                                                 | No title from the manifest |
| `permissions`     | Any of `clipboard`, `share`, `openUrl`, `userKey`; the runtime's `session`, `cloud`, `place`, `channel`, `chat`, `user`, `chatSend`, `chatReact` ([Runtime reads](#runtime-reads)) | The base set only          |
| `display`         | `titled` (the bar), `clean` (no bar) or `immersive` (no bar, no safe-area padding); see [Layout](#layout) for the older names                                                      | `clean` (no bar)           |
| `orientation`     | `any`, `portrait`, `landscape`                                                                                                                                                     | `any`                      |

**Every page gets the base set**: `WebAppReady`, `Ping`, `FinishSubWebView`, `SetSubWebViewTitle`,
`TriggerHaptic`, `SetCanGoBack`, `SetSubWebViewCloseGuard`, `ReportSubWebViewError`, the five
[storage](#storage) requests, and the three [device](#device-permissions) requests. None of them
reaches more than the page already could: storage holds only what the page itself put there, and the
device requests only ask the OS what `getUserMedia` would. **The rest is declared**, one capability
per request:

| Permission  | Unlocks                | Why it is declared                                        |
| ----------- | ---------------------- | --------------------------------------------------------- |
| `clipboard` | `CopyToClipboard`      | Writes over whatever the user had copied                  |
| `share`     | `OpenShareSheet`       | Hands text and a link to another app                      |
| `openUrl`   | `OpenURL`              | Leaves the app for the browser, mail, phone or a store    |
| `userKey`   | `GetSubWebViewUserKey` | A stable identifier the page's server can keep data under |

The runtime permissions open the four runtime requests together, under conditions of their own; see
[Runtime reads](#runtime-reads).

A request whose permission the page did not declare is not registered: the handshake does not list
it, and the host answers it `NOT_FOUND`, exactly as an app that predates it would. So a page decides
from `supportedWebMessages` as it already must, and a missing permission and an older app look alike.
**The author asks; an administrator grants.** A page is submitted as a bundle with its manifest, and
the permissions in it are a request. An administrator approves them when the bundle is reviewed, and
only what was approved is deployed: the manifest on an allowlisted origin is the grant, since nothing
but the review deploys there. The shell trusts that file and nothing else — it does not ask the page,
and a page cannot widen its permissions at run time.

**How the shell reads it:**

- Before it loads the page. The view shows only a close control until the manifest is in, so its
  display, orientation and bridge are settled before the page's first script runs.
- From the opened origin only. A redirect elsewhere, a non-2xx status, a body over 16 KiB, anything
  that is not a JSON object with `manifestVersion: 1`, and no answer within 3 seconds each mean no
  manifest: the page opens with the defaults above, and the app's log says why.
- Field by field. An unknown field, an unknown permission and a wrong value are dropped; the rest of
  the manifest stands.
- Once per origin per run of the app, then from memory: a later open uses the copy read before and
  fetches a fresh one behind it, so a deploy that changes a manifest takes effect one open later. A
  relaunch always reads it again: the request bypasses the HTTP cache, so a withdrawn permission does
  not outlive the launch.
- A failure to reach the origin (no network, the timeout) never replaces a manifest already read in
  this run. With none read yet, the page opens with the defaults and the next open tries again. The
  origin's own answers — no file, a redirect elsewhere, a body that is not a manifest — do replace it.
- The redirect check relies on the response naming its URL, which React Native's networking does on
  both platforms.

## Links to a page

A page shares a link to itself as the context's `appLink` — `https://app.chatic.io/apps/<appId>`,
naming the app the web opened it as (`app-dev.chatic.io` from a dev build) — followed by a query of
its own. A link is an app id and a query, nothing else: no path, no fragment.

```text
https://app.chatic.io/apps/quiz?level=3&seed=7  →  https://<where quiz is hosted>/?level=3&seed=7
```

- **The page is opened at its root**, with the link's query. It MUST read what a link carries from
  `location.search`, and MUST NOT depend on a path: none ever reaches it from a link.
- **Where the app is installed**, the OS opens the link in it, the web resolves the id to the page
  and opens it in a sub WebView over whatever it shows, as it would with `OpenSubWebView`: the page gets
  no `params`, and its manifest applies as on any open. Which URL an id opens is the web's to say, so a
  page can move without its links changing.
- **Where it is not**, the link reaches the landing site, which tries the app and otherwise offers the
  store. **It never opens the page in the browser.** A link opened in an in-app browser that does not
  hand links to the OS (a messenger's) gets the same page, which tries the app from there.
- **A page MUST build links from `appLink`**, never from a hard-coded host or its own label: the id need
  not be the label. When the context has no `appLink` (an app before 2.17.0, or the desktop shell) the
  page shares its own root with the query instead. Opened without an id — by a web before 2.19.0 —
  `appLink` takes the page's label for the id.
- Only `https` links on the app-link hosts, and the app's custom scheme carrying the same path, are page
  links.

## Timing

**A reply can take as long as the user does.** `OpenShareSheet` answers when the sheet closes, and
`RequestSubWebViewPermission` and `RuntimeHello` once the user has answered. A page MUST NOT time out a
request that waits on the user.

**Every other request SHOULD time out**, after 10 seconds by default. Some requests get no reply at
all, by design:

- a message from a frame or a page that is not on the opened origin;
- a message that is not JSON or has no string `type`;
- a request sent after the view started to close.

**A page MUST hold its timeouts while `document.visibilityState` is `hidden`.** On Android the shell
cannot deliver anything to the page while the app is in the background: a reply built then reaches
the page only when the user returns, all at once. The page keeps running meanwhile — its timers fire
and its requests still reach the host — so a timeout that counts through the wait fails a request
that succeeded. The main web's client does the same; its reasoning and measurements are in
[`libs/bridge`'s README, scenario 7](../../../../libs/bridge/README.md#7-another-app-in-front-of-this-one).

## Limits

| What                                         | Limit                           | Over it                 |
| -------------------------------------------- | ------------------------------- | ----------------------- |
| One message from the page, serialized        | 64 KiB (string length)          | `TOO_LARGE`, as `ERROR` |
| `params` (from the opener), `result` (to it) | 16 KiB serialized, JSON only    | `INVALID`               |
| Title in the bar (`titled` display)          | 1–100 characters after trimming | `INVALID`               |
| Share sheet title / message / link           | 100 / 4,000 / 2,048 characters  | `INVALID`               |
| A storage key                                | 1–200 characters                | `INVALID`               |
| One origin's storage, in all                 | 1,048,576 characters            | `QUOTA_EXCEEDED`        |
| Runtime streams per page load                | 16                              | `INVALID`               |
| Server reads per view                        | One per 250 ms, 60 a minute     | `RATE_LIMITED`          |
| Cache reads per view                         | 600 a minute, no spacing        | `RATE_LIMITED`          |
| Messages sent per view                       | One per 500 ms, 30 a minute     | `RATE_LIMITED`          |
| A message's text / its room id               | 1–1,000 / 1–200 characters      | `RUNTIME_NOT_ALLOWED`   |
| Reactions set per view                       | One per 250 ms, 60 a minute     | `RATE_LIMITED`          |
| A reaction's emoji / its message id          | One character, ≤ 16 / 1–200     | `RUNTIME_NOT_ALLOWED`   |

Lengths are string lengths (UTF-16 code units), not bytes.

## Errors

A page MUST treat a code it does not know as a failure of that request and nothing more.

| Code                    | Raised by                                                         | Meaning                                                                                                                                    |
| ----------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `NOT_FOUND`             | the host                                                          | Not in this host's subset, or not in the page's manifest. Expected from an older app                                                       |
| `INTERNAL_ERROR`        | the host                                                          | A handler failed unexpectedly. Retrying MAY work                                                                                           |
| `TOO_LARGE`             | the host                                                          | The message is over 64 KiB                                                                                                                 |
| `INVALID`               | most requests                                                     | A field is missing, of the wrong type, or over its limit                                                                                   |
| `INVALID_KIND`          | `TriggerHaptic`                                                   | `kind` is not one of the listed values                                                                                                     |
| `NOT_OPEN`              | `FinishSubWebView`                                                | The view already closed                                                                                                                    |
| `LINK_NOT_ALLOWED`      | `OpenURL`, `OpenShareSheet`                                       | The link is not one this request may open or share                                                                                         |
| `OPEN_URL_FAILED`       | `OpenURL`                                                         | The OS could not open an allowed link                                                                                                      |
| `CLIPBOARD_WRITE_ERROR` | `CopyToClipboard`                                                 | The OS refused the write                                                                                                                   |
| `SHARE_ERROR`           | `OpenShareSheet`                                                  | The OS share sheet failed                                                                                                                  |
| `UNAVAILABLE`           | `GetSubWebViewUserKey`, the storage requests, the device requests | No device id to derive a key from; the page's storage could not be opened; or the OS reports the permission unavailable (no such hardware) |
| `QUOTA_EXCEEDED`        | `SetSubWebViewStorage`                                            | The write would take the origin's storage past its limit; nothing was written                                                              |
| `SETTINGS_ERROR`        | `OpenSettings`                                                    | The OS would not open the settings                                                                                                         |
| `RUNTIME_NOT_ALLOWED`   | the runtime requests                                              | Not a method this page may use, a cloud id that is not the current cloud's, or a message's shape or room; `details` says why               |
| `CLOUD_CHANGED`         | the runtime requests                                              | The session's cloud is no longer the one the view opened on; final for the view                                                            |
| `CONSENT_REFUSED`       | the runtime requests                                              | The user did not allow this page to read this cloud                                                                                        |
| `RATE_LIMITED`          | `RuntimeCall`, `RuntimeSubscribe`                                 | Over the view's budget of server reads, of cache reads, of messages sent, or of reactions set; `details.retryAfterMs`                      |

`INVALID_KIND` is `INVALID` under an older name; it stays, since renaming a code breaks a page that
reads it. The codes are `SubWebViewPageErrorCode` in `@chatic/bridge-messages`. The runtime requests
also pass the runtime's own codes through, as the main web gets them.

## Requests

Each request's reply is `On<Request>` unless stated. Only the fields listed are read; anything else
in `data` is ignored.

### `WebAppReady`, `Ping`

`WebAppReady` is the [handshake](#handshake). `Ping { payload: string }` is answered `Pong { payload }`
by the host itself.

### `FinishSubWebView`

Close this view and hand `result` to the opener.

| Request                      | Reply | Errors                |
| ---------------------------- | ----- | --------------------- |
| `{ result?: JSON ≤ 16 KiB }` | `{}`  | `INVALID`, `NOT_OPEN` |

The opener receives `OnSubWebViewClosed { viewId, reason: 'page', result }`. The page SHOULD expect
to stop running soon after the reply, possibly before it is delivered.

### `SetSubWebViewTitle`

| Request             | Reply | Errors    |
| ------------------- | ----- | --------- |
| `{ title: string }` | `{}`  | `INVALID` |

When the page shows the bar (`display: titled`), it shows, in order of precedence: the title set here, the document's `<title>`, the opener's
`title`, the manifest's `name`. A title set here lasts until the next page load in the view.

### `CopyToClipboard`

Needs the `clipboard` permission.

| Request            | Reply              | Errors                             |
| ------------------ | ------------------ | ---------------------------------- |
| `{ text: string }` | `{ copied: true }` | `INVALID`, `CLIPBOARD_WRITE_ERROR` |

### `TriggerHaptic`

| Request                                                                  | Reply | Errors         |
| ------------------------------------------------------------------------ | ----- | -------------- |
| `{ kind: 'selection' \| 'impact' \| 'success' \| 'warning' \| 'error' }` | `{}`  | `INVALID_KIND` |

`selection` is the lightest tick, `impact` a short tap; `success`, `warning` and `error` are the
outcome of something the user did. On iOS they are the system's notification feedback; on Android 11
and later `success` and `error` are the system's confirm and reject effects, and `warning`, which
Android has no effect for, is the long-press one; before Android 11, `success` is the key-press effect
and `error` the long-press one. An app before 2.16.0 answers the three with `INVALID_KIND`. The OS
honours the user's own touch-feedback setting; a reply does not mean the device moved.

### `OpenURL`

Needs the `openUrl` permission.

| Request           | Reply | Errors                                |
| ----------------- | ----- | ------------------------------------- |
| `{ url: string }` | `{}`  | `LINK_NOT_ALLOWED`, `OPEN_URL_FAILED` |

Opens only what the view would itself hand to the OS: an `https` or `http` page that is neither the
hub nor a reviewed page, `mailto:`, `tel:`, `sms:`, `itms-apps:`, `market:`. The app's own links
and schemes, the hub or a reviewed page (the opened origin included), and anything else answer
`LINK_NOT_ALLOWED` — as does a `url` that is not a string. Navigating to another origin, a reviewed
page included, hands it to the OS browser: only the opened origin loads in a hub or reviewed page's
view. (`OpenURL` is never registered for an `external` site, whose view follows plain https itself.)

### `OpenShareSheet`

Needs the `share` permission.

| Request                                              | Reply                                                                           | Errors                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------- |
| `{ title?: string, message?: string, url?: string }` | `{ action: 'sharedAction' \| 'dismissedAction', activityType: string \| null }` | `INVALID`, `LINK_NOT_ALLOWED`, `SHARE_ERROR` |

- There MUST be a `message` that is not blank, or a `url`. `null` counts as absent.
- `url` MUST be `http:` or `https:`. The app's own links are allowed: the link is shared, not opened.
- Android shows `title` as a subject to the receiving app and appends `url` to the message; iOS
  ignores `title`.
- Android replies `sharedAction` when the chooser opens, whatever the user then does, and never an
  `activityType`. Only iOS reports `dismissedAction` and the activity chosen.
- The reply waits for the user: no timeout (see [Timing](#timing)).

### `GetSubWebViewUserKey`

Needs the `userKey` permission.

| Request | Reply             | Errors        |
| ------- | ----------------- | ------------- |
| `{}`    | `{ key: string }` | `UNAVAILABLE` |

`key` is 64 lower-case hex characters: the same on the same device and origin every time, different
on every other origin. It is not the DoU account and proves nothing — whoever learns one can send it.
How it is derived, how long it lasts and what it is not are in
[sub-webview.md](./sub-webview.md#what-the-page-gets-and-what-it-does-not).

### `SetCanGoBack`

| Request                  | Reply | Errors    |
| ------------------------ | ----- | --------- |
| `{ canGoBack: boolean }` | `{}`  | `INVALID` |

The page claims Android's back button. While the claim is `true`, a back press is pushed to the page
as `OnBackPressed` and does nothing else; see [Back](#back-android). The claim ends at the next page
load. iOS has no back button and ignores the claim; its edge swipe goes back in the view's history.
`includesHistory`, which DoU's own web sends with the same message, is not read for a mini app: its
claim is about the page alone, and the view's history and its close follow it as described in Back.

### `SetSubWebViewCloseGuard`

| Request                | Reply | Errors    |
| ---------------------- | ----- | --------- |
| `{ enabled: boolean }` | `{}`  | `INVALID` |

While enabled, the user's close is asked of the page first; see [Closing](#closing). The guard ends
at the next page load.

### `ReportSubWebViewError`

| Request                               | Reply                   | Errors    |
| ------------------------------------- | ----------------------- | --------- |
| `{ message: string, stack?: string }` | `{ recorded: boolean }` | `INVALID` |

Writes the error to the app's own logs under the page's origin, so a page that breaks on users'
devices can be found and withdrawn. `message` must not be blank. The first 1,000 characters of
`message` and 4,000 of `stack` are kept, not refused: a report is most wanted when the page is least
able to fix it. A page load records 20; after that the reply is `recorded: false` and nothing is
written. A page SHOULD report from `window.onerror` and `unhandledrejection`, which
`chatic-apps-sdk` does. The report reaches the app's logs and nothing else: a page MUST NOT put
the user's data in it.

### Storage

Five requests over one store per origin, in the base set: a page needs no permission to keep its own
data.

| Request                    | Data                           | Reply                             | Errors                      |
| -------------------------- | ------------------------------ | --------------------------------- | --------------------------- |
| `GetSubWebViewStorage`     | `{ keys: string[] }`           | `{ entries: { [key]: JSON } }`    | `INVALID`                   |
| `SetSubWebViewStorage`     | `{ entries: { [key]: JSON } }` | `{ used, limit }`                 | `INVALID`, `QUOTA_EXCEEDED` |
| `RemoveSubWebViewStorage`  | `{ keys: string[] }`           | `{ used, limit }`                 | `INVALID`                   |
| `ClearSubWebViewStorage`   | `{}`                           | `{}`                              |                             |
| `GetSubWebViewStorageInfo` | `{}`                           | `{ keys: string[], used, limit }` |                             |

- **One store per opened origin.** Every page load on an origin, and every view opened on it, sees the
  same store; no page on another origin can name it, read it or count it. The store belongs to the
  origin, not to a URL path: two pages on one origin share it.
- **Kept on this device, across launches and sign-outs.** It is not the user's account data: it does
  not follow them to another device, and it is gone when the app is uninstalled. A page that needs data
  to outlive the device keeps it on its own server, under the [user key](#getsubwebviewuserkey).
- **Values are JSON.** A key is 1–200 characters, and not `__proto__`. `used` and `limit` count
  characters — every key's length plus its value's, serialized — and `limit` is 1,048,576.
- **A write is all or none.** One entry that is not JSON, one key out of range, or a total past the
  limit refuses the whole request and changes nothing. The device itself can still fail part way —
  a full disk — and that is answered `INTERNAL_ERROR` with what was written kept. One request is also
  held to the [64 KiB message limit](#limits): a page writes more than that across several requests,
  and a single value, which goes in one request, stays under it.
- `GetSubWebViewStorage` leaves out a key with nothing stored, and `RemoveSubWebViewStorage` passes
  over one; neither is an error.
- The reply to a write is the usage after it, so a page that keeps close to its limit need not ask.
- Every storage request MAY also fail `UNAVAILABLE`: the shell could not open the store.

### Device permissions

A page captures with the WebView's own `getUserMedia`, and the OS asks the user the first time, under
DoU's name. Three requests, in the base set, let a page ask well; none limits it:

| Request                       | Data                                 | Reply                                           | Errors                   |
| ----------------------------- | ------------------------------------ | ----------------------------------------------- | ------------------------ |
| `GetSubWebViewPermission`     | `{ kind: 'camera' \| 'microphone' }` | `{ state: 'granted' \| 'prompt' \| 'blocked' }` | `INVALID`, `UNAVAILABLE` |
| `RequestSubWebViewPermission` | `{ kind: 'camera' \| 'microphone' }` | `{ state }`, once the user decided              | `INVALID`, `UNAVAILABLE` |
| `OpenSettings`                | `{}`                                 | `{}`                                            | `SETTINGS_ERROR`         |

- **The state is DoU's with the OS, not the page's.** `granted` means `getUserMedia` for that kind asks
  nothing further; `prompt` means the OS has not been asked, or was refused and may be asked again;
  `blocked` means it will not ask again, and `OpenSettings` is the user's way back. **The answer to
  `RequestSubWebViewPermission` is the authority**: on Android the OS does not say a permission is
  blocked until a request has been refused for good, so a `Get…` can read `prompt` for one it will no
  longer ask for, and a page MUST route `blocked` from a request to `OpenSettings`. If the OS call itself
  fails, the request reads `prompt` too.
- **`UNAVAILABLE` is what the OS reports**, which on iOS includes a device with no camera (the
  simulator); Android does not report a missing camera or microphone that way.
- A page that asks twice at once gets one answer: the shell puts the OS prompt up once per kind.
- **`RequestSubWebViewPermission` waits for the user**, so a page MUST NOT time it out. A refusal
  answers `prompt`, since the OS may ask again.
- **The answer is for every page.** The OS prompt names DoU, so what the user allows for one page they
  have allowed for all; there is no limit per page, and the app does not judge a page's use of a device:
  its author answers for it.
- A page MAY skip these and call `getUserMedia` directly; it then meets the OS prompt mid-capture.

### Runtime reads

A page may read the app's own data — the current cloud's places, rooms, messages and members — through
the app's runtime, exactly as DoU's own screens read it. It speaks the main web's four runtime
requests to its own host, which passes only a whitelist of the runtime's **read** methods — and two
writes: with `chatSend` one text send, with `chatReact` one reaction — by the runtime permissions its
manifest declares. What an allowed method
answers crosses unchanged: a page granted `channel` gets the whole channel row.

| Permission  | Opens                                                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `session`   | The current cloud's part of the session in the hello's answer, and `OnRuntimeSessionChanged`                                       |
| `cloud`     | `cloud.observeItem`, `cloud.cacheRead`, `cloud.getCloud` — the current cloud's id only; `getCloud` as `({ id }, { cache: false })` |
| `place`     | `place.observeList`, `observeItem`, `cacheReadList`, `isPlaceDeleted`                                                              |
| `channel`   | `channel.observeList`, `observeItem`, `cacheRead`, `cacheReadList`, `fetchList`; `join.observeList`, `join.cacheReadList`          |
| `chat`      | `chat.observeList`, `observeLastList`, `observeFeedCoverage`, `cacheRead`, `cacheReadList`, `listPendingImageChats`                |
| `user`      | `user.observeList`, `cacheReadList`, `listPlaceMembers`; `profile.observeList`, `observeItem`, `cacheRead`, `cacheReadList`        |
| `chatSend`  | `chat.sendChat` — a write: plain text to a room of the place the view opened on                                                    |
| `chatReact` | `chat.setReaction` — a write: one emoji added to or removed from a message of a room of that place                                 |

The table is the runtime's (`SUB_WEB_VIEW_REPOSITORY_WHITELIST` in `@chatic/runtime`, which says
why each other method is closed). Nothing else is open: no method that writes on the server or in the
device cache — a refresh that writes what it fetched included, since the page's arguments would decide
where the rows land — none that moves a sync or read cursor, none that reaches another cloud, and no
target but `data`: the cloud and place switches are session commands, and `session` is closed. The one
exceptions are `chatSend`'s message and `chatReact`'s reaction, below. So a page reads what the app has cached, the server's room
list (`channel.fetchList`), the member list and the server's view of the current cloud
(`cloud.getCloud`, which writes nothing with `{ cache: false }`), and fetches nothing into the cache on
its own.

**When the host answers them.** The four requests are registered only when all of these hold, and
otherwise answer `NOT_FOUND` as in an app that predates them:

- the phone shell — the desktop shell answers the base set only;
- the launch's session is held by the app's runtime, not by the main web;
- the page is `reviewed` — an `external` site has no manifest, and the hub needs none of this;
- a cloud was selected when the view opened — Home counts as one: a page opened there reads Home's
  places and rooms, and its session names Home as the cloud `default` on Home's place;
- the manifest declares at least one runtime permission;
- the WebView reports a frame's message under the frame's own origin — always on iOS, and on Android
  where the WebView supports web message listeners. An older Android WebView reports every frame as the
  page, so a frame of another site could pass as it.

| Request              | Data                                              | Reply                                                         | Errors (besides the runtime's own)                                                   |
| -------------------- | ------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `RuntimeHello`       | `{ contracts: number[] }`                         | `{ sessionOwner: 'native', contract, seq, session, allowed }` | `CLOUD_CHANGED`, `CONSENT_REFUSED`                                                   |
| `RuntimeCall`        | `{ target: 'data', method, args }`                | `{ value }` — what the method resolved with                   | `RUNTIME_NOT_ALLOWED`, `CLOUD_CHANGED`, `CONSENT_REFUSED`, `RATE_LIMITED`, `INVALID` |
| `RuntimeSubscribe`   | `{ subscriptionId, target: 'data', topic, args }` | `{}`; then `OnRuntimeEvent`                                   | the same as `RuntimeCall`; `INVALID` past 16 streams                                 |
| `RuntimeUnsubscribe` | `{ subscriptionId }`                              | `{}`                                                          | `INVALID`                                                                            |

- **The hello settles nothing.** The main web settled who holds the session; the page's hello is
  answered `native` with the contract both speak; `session` with the `session` permission and `null`
  without; and `allowed`, the `<repository>.<method>` names this page may call and subscribe to. A page
  MUST decide from `allowed`. `session` is the current cloud's part of the snapshot, under its own
  paths — `context.cloud` (`cloudId`, `siteId`, `isActive`), `context.identity` (`userId`,
  `isAuthenticated`) and `committedSiteId` — never the account's other clouds, the relay, a token or a
  guest id.
- **Arguments are the runtime contract's**, as the main web sends them. A stream's listener is marked
  `{ $listener: true }` where the method takes its callback; each `OnRuntimeEvent` carries the
  callback's arguments as an array, and a stream the app ends carries `{ $ended: { code, message } }`
  as its last event.
- **Checks, in order**: the request's shape, and for a subscribe room for one more stream (`INVALID`);
  the view's cloud is still the session's (`CLOUD_CHANGED`); the target, the method, the way it is
  asked, the permission, and the entry's argument guards (`RUNTIME_NOT_ALLOWED`,
  `details: { target, method, reason }`); the user's consent (`CONSENT_REFUSED`); for a read of the
  device cache — a call or a stream — the view's cache budget of 600 a minute (`RATE_LIMITED`,
  `details: { retryAfterMs }`); a room's reads checked for their room (`RUNTIME_NOT_ALLOWED`, `guard`),
  each room's check one more read of the cache budget, a message's included, so a long list of rooms
  or a loop of sends to rooms that are not there is held to it too; for a read that asks the
  server, the view's budget of one per 250 ms and 60 a minute (`RATE_LIMITED`,
  `details: { retryAfterMs }`). The three budgets are apart: none spends another's. The reason is the whitelist's for a closed method, `notGranted`,
  `guard`, `otherPlace` for a read that would reach past the opened place, or `unknown` for a name it
  does not have or a method asked the wrong way. A message is checked twice more, after consent: its
  room (`RUNTIME_NOT_ALLOWED`, `guard`), and a send budget of its own, one per 500 ms and 30 a minute
  (`RATE_LIMITED`), which spends nothing of the reads'.
- **Bound to the place the view opened on.** What belongs to a place is read only in that place, and
  only while the session is still on it; once the user moved, every read of a place is refused
  (`RUNTIME_NOT_ALLOWED`, `guard`) until a new view opens there. A list names the place: `channel`'s
  `observeList`, `cacheReadList` and `fetchList`, and `profile`'s `observeList` and `cacheReadList`,
  answer only with the query's `sid` the opened place's. A room names it through the room:
  `channel.observeItem` and `cacheRead`, `join`'s lists, `chat.observeList`, `cacheReadList`,
  `observeFeedCoverage` and `listPendingImageChats`, `chat.observeLastList` (every id) and `user`'s
  lists answer only for a room the device holds in that place, checked as a message's room is. A
  message by its id (`chat.cacheRead`) names no room, so its answer's room is checked instead, and
  `null` passes. A place profile (`profile.observeItem`, `cacheRead`) answers only for a key
  `<opened place>@…`. A user row by its id (`user.observeItem`, `cacheRead`) is the cloud's, not a
  place's, and is closed (`otherPlace`): a page names a place's members by their place profiles and
  lists them with `user.listPlaceMembers`. The places themselves (`place`) and the cloud's own row
  (`cloud`) are not a place's and stay open.
- **Argument guards.** `channel.observeList`, `join.observeList` and `place.observeList` answer only
  for their query and their listener: a third argument, which would name another cloud's cache
  partition, is refused (`guard`). `cloud.observeItem` and `cloud.cacheRead` answer only for the current cloud's
  id. `cloud.getCloud` answers only as `({ id }, { cache: false })`, with `id` the current cloud's and
  no `cid`. The cache holds an owned cloud only after the app read it from the server, and then only
  its name, so `cloud.cacheRead` often answers `null` for the cloud the user owns; `getCloud` is the
  read for it. It answers the relay's view of the cloud, unfiltered, as the app gets it (see
  [What each permission hands over](#what-each-permission-hands-over)). The page needs the cloud's id
  for it: the session's `context.cloud.cloudId` with the `session` permission, or `params.cloud.id`
  when DoU opened the page from the cloud's mini app list. `user.listPlaceMembers` answers only with
  `placeId` and `sessionPlaceId` both the place the session is on, and no `pageSize`.
- **Sending a message.** With `chatSend`, `chat.sendChat` answers only for
  `[{ channelId, content }]` — one argument, a plain object with those two fields and no other, each a
  string with something besides white space in it, the room id at most 200 characters and the content
  at most 1,000. Attachments, mentions, replies, a content type, system and webhook rows are all
  refused (`guard`). The room must be one the device holds, in the cloud **and the place the view
  opened on**, with the session still on that place; one in another place, one the user is not in, or
  any room once the user moved to another place, is refused (`guard`) before anything is sent. A
  message whose checks were still waiting when the view closed, or when its cloud changed, is not
  sent. The message goes out exactly as the user's composer sends it, in the user's name and
  unmarked, and the reply is the sent message's row. A send that fails leaves what the composer's
  failed send leaves: a failed row in the room, in the user's name, on this device. None of the read
  permissions opens it, and it opens no read: a page that needs a room's id reads it with `channel`.
- **Reacting to a message.** With `chatReact`, `chat.setReaction` answers only for
  `[{ chatId, emoji, action }]` — one argument, a plain object with those three fields and no other:
  `chatId` a message id of at most 200 characters, `emoji` one character as a person sees it, at most
  16 UTF-16 code units, `action` `on` or `off`. One character is one emoji however many code points it
  is built of — a pictograph with its variation selector and skin tone, pictographs joined by zero-width
  joiners, a flag of two regional indicators or a black flag spelled in tags, a keycap — or one
  precomposed letter with at most two combining marks. Two emoji, a word (letters joined by zero-width
  joiners included), and invisible, direction, filler, surrogate and private-use characters are refused
  (`guard`), as is anything else. The message names no room, so the shell reads the message from the
  device cache first and checks its room as a send's: a message the device does not hold, one in another
  place, or any message once the user moved, is refused (`guard`) before anything is set — and so is a
  message the user's own screen offers no reaction on: one deleted, still sending or failed, or a row
  that records an edit or a reaction. The emoji is not held to the ones DoU's own picker offers. `off`
  removes the user's reaction with that emoji whoever set it — a reaction the user added by hand
  included, since nothing tells the two apart. The reaction goes out exactly as the user's own tap sends
  it, in the user's name and unmarked, and the reply is the message's row with the reaction applied. It
  has a budget of its own, one per 250 ms and 60 a minute (`RATE_LIMITED`), apart from the reads' and
  the messages', spent before the message is read, so a refused reaction counts too. None of the other
  permissions opens it, and it opens no read: a page reads the message ids it reacts to with `chat`.
- **Consent.** Before the first answer, the app asks the user whether this page may read this cloud's
  place, naming what it reads; with `channel`, `chat` or `user`, saying that they come from this place
  only and that another place asks again; with `user`, saying that members come with what their
  accounts carry; with `cloud`, saying that an owned cloud comes with its owner, linked account,
  subscription and server (see [What each permission hands over](#what-each-permission-hands-over));
  and, with `chatSend` or `chatReact`, saying in the title and the text that the page sends messages,
  or adds and removes reactions (the user's own included), in the user's name — a yes given before a
  page asked for either does not cover it. The hello's reply waits for
  that answer, so a page MUST NOT time it out (see [Timing](#timing)) and SHOULD send it before any
  `RuntimeCall` or `RuntimeSubscribe`, which would otherwise wait on the same question. A yes is kept
  per user, page, cloud and place, for every permission at once (`cloud` included), with the permissions
  it covered: the first open in another place of the same cloud asks again — on Home, Home's own place
  is the place — and a page that later asks for more is asked again. A yes is also kept with the question's
  wording: one given before the question said what members or an owned cloud carry is asked again,
  until it is answered yes, if it covered `user` or `cloud`. So a page MUST expect a `RuntimeHello` to
  wait on the user even where it was allowed before. A no is kept for the view only, so the next open
  asks again.
- **The view is bound to its cloud.** Once the session's cloud is not the one the view opened on, every
  open stream ends with `CLOUD_CHANGED` and every later request fails with it, even if the cloud comes
  back. Reads of a place and a message alike are held to the place the view opened on (above).
- **Streams belong to the page load.** At most 16 are open at once, counting subscribes still being
  admitted; a new page load, a hello and the view's close end them all, and nothing of one load is
  pushed to the next.
- **Every stream sends the whole of what it watches, each time.** A list stream's event is the list as
  it now stands (`{ list, … }`), an item stream's the row or `null`, `chat.observeLastList` every room's
  last message, `chat.observeFeedCoverage` every covered range — never a change against the event
  before. A page MAY drop any event but the latest; it MUST NOT expect consecutive `seq` numbers.
- **While the app is in the background, a stream keeps only its latest event.** The shell holds one event
  per stream, the newest, and a stream's end replaces whatever it held; once the app is in front again
  it delivers them in the order they last changed. Since each event is whole, nothing is lost but the
  steps in between, which on Android would otherwise all arrive at once on return. A stream the page
  closed meanwhile delivers nothing.
- **One event, or one answer, is at most 4 MiB** of JSON (4,194,304 characters). An answer over it
  fails, and a stream event over it ends the stream with `{ $ended }` carrying
  `RUNTIME_PAYLOAD_TOO_LARGE`. It is a safeguard, not a budget: a page reading a large room reads a
  page of it at a time.

#### What each permission hands over

**Nothing is filtered.** An allowed method answers the rows the app's runtime holds, every field they
carry, and its names and arguments are the runtime contract's. A page's permissions are weighed by
whoever approves them, and the user is asked before the first answer; this table is what they are
weighing. It names what a row carries beyond the obvious, not every field.

| Permission  | What reaches the page                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `session`   | The current cloud's part of the session: its `cloudId` and `siteId`, the user's id in that cloud, whether the user is signed in, and later changes of the same. Never the account's other clouds, the relay, a token or a guest id                                                                                                                                                                                                                                                   |
| `cloud`     | The current cloud's row from the cache — for a cloud the user owns, often nothing, and at most its name. With `cloud.getCloud`, the relay's view of it: for a cloud the user owns, its name and status, its owner (`ownerId`, `owner$`), the verified email, the linked account (`accountId`, `account$`), the subscription id, the cloud server's AWS account id (`accountNo`) and its service endpoints (`$envs`); for any other cloud, the relay's minimal `{ id, name, status }` |
| `place`     | Every place of the cloud the device has cached, and whether one was deleted                                                                                                                                                                                                                                                                                                                                                                                                          |
| `channel`   | The rooms the device holds in the place the view opened on, that place's room list from the server, and the joins of those rooms: who is in which room                                                                                                                                                                                                                                                                                                                               |
| `chat`      | The messages the device holds in the rooms of the place the view opened on, with their authors' ids, and those rooms' image messages still waiting to upload                                                                                                                                                                                                                                                                                                                         |
| `user`      | The users of a room of the opened place and that place's profiles, as cached, and its member list from the server. A user row carries the account's `loginId` and `identityId`, and any field the server adds to it                                                                                                                                                                                                                                                                  |
| `chatReact` | Nothing to read: the reply is the reacted message's row, which `chat` reads anyway                                                                                                                                                                                                                                                                                                                                                                                                   |
| `chatSend`  | Nothing to read: the reply is the sent message's row                                                                                                                                                                                                                                                                                                                                                                                                                                 |

**The rows are a public surface.** Their shape is the runtime contract's, which the hello negotiates
as `contract`: a field added to a row does not break a page, and a field removed or given another
meaning moves to a new contract (see [Compatibility](#compatibility)).

## Pushes

| Push                         | Data                               | When                                                                              |
| ---------------------------- | ---------------------------------- | --------------------------------------------------------------------------------- |
| `OnSubWebViewContextChanged` | `{ theme, locale, safeArea }`      | The theme or language changed, or the safe area settled after a change            |
| `OnRuntimeEvent`             | `{ subscriptionId, seq, event }`   | An open runtime stream's event; its last is `{ $ended }`                          |
| `OnRuntimeSessionChanged`    | `{ seq, signals, session }`        | The session changed, with the `session` permission                                |
| `OnBackPressed`              | `{}`                               | Android back, while the page's `SetCanGoBack` claim is `true`                     |
| `OnSubWebViewCloseRequested` | `{ trigger: 'control' \| 'back' }` | The user asked to close while the guard is on: the close control, or Android back |

A page learns that a push can come from the request it pairs with: `OnBackPressed` from `SetCanGoBack`
in the handshake, `OnSubWebViewCloseRequested` from `SetSubWebViewCloseGuard`.

## Lifecycle

### Opening

The opener sends `OpenSubWebView { url, title?, params?, appId?, miniApp? }` — `appId` naming the app it
resolved `url` from, `miniApp` a mini app registered in the open cloud, which runs under the shell's
bar whatever its `display` and is told `titled` — and the shell shows the view full screen, reads the page's
[manifest](#manifest), and then loads the page under a floating close control alone — or, for a page
whose manifest sets `display: titled`, under a bar with the title and a close control. Each page
load — the first, a reload, a navigation — gets a fresh host, and the previous load's claims (title,
back, close guard) are gone: the shell drops them when a load starts, and a request the previous load
sends after that cannot set them again. A request the previous load left pending may still be
answered, into the new document: its `refId` matches nothing there and its `type` is a reply's, not a
push's, so a page that follows [Push](#push) ignores it.

**A page MUST set its claims again after its handshake and on every `pageshow`.** The shell drops
them when a load starts, and the page cannot always tell that one did: a document restored from the
back-forward cache keeps its script state but its claims are gone, and a navigation that starts and
never commits (a link that turns out to be a download) leaves the old page on screen with its claims
dropped. Setting a claim again is harmless; `chatic-apps-sdk` does it for the page.

### Closing

| Reason   | Who                                                                                                | Guarded |
| -------- | -------------------------------------------------------------------------------------------------- | ------- |
| `user`   | The close control, or Android back with nothing else to do                                         | Yes     |
| `page`   | The page, with `FinishSubWebView`                                                                  | No      |
| `host`   | The opener, with `CloseSubWebView`                                                                 | No      |
| `system` | The shell: before a deep link or a tapped push navigates the app, or after the page's process died | No      |

The opener hears every close as `OnSubWebViewClosed { viewId, reason, result? }`, except when the
opener itself reloaded under the view: then the view goes with no event.

**The close guard.** While a page has the guard on, a `user` close does not close: the shell pushes
`OnSubWebViewCloseRequested` and waits. The page then either closes with `FinishSubWebView` (and MAY
hand a `result`), or does nothing and stays. A second close by the user within 3 seconds of the first
closes the view as `user` without asking, so a page that hangs or never answers cannot keep the user
in; a close after those 3 seconds asks the page again. The guard is for a page with something to
lose — an unsaved form, a game in progress — and a page MUST NOT turn it on for anything else.

**A page whose process dies is closed**, as `system`, and not reloaded. The OS ends a WebView's content
process when the device runs short of memory — a heavy game is the likely cause — and the view would
stay blank; on Android a WebView whose renderer is gone cannot be used again. A page that runs the
device out of memory would only do it again on a reload. One exception: when iOS ends the process
while the app is in the background, which it does to any page for the system's memory, the page is
reloaded once — a new page load, with the opening `params` — and closed only if it happens again.

`page`, `host` and `system` closes are never guarded and give the page no notice: the view is gone
when the shell decides. A page MUST keep anything it cannot lose saved as it goes, and SHOULD save
on `visibilitychange` to `hidden` (below).

### Back (Android)

A back press is decided in order:

1. The page's `SetCanGoBack` claim is `true`: push `OnBackPressed` and stop. The page closes its own
   dialog, or navigates, or calls `SetCanGoBack(false)` and lets the next press through.
2. The view has history: go back in it.
3. Otherwise: close as `user` — through the close guard if it is on.

The press never reaches the main web underneath. A claim cannot trap the user: the bar's close
control is always there.

### Background

The shell sends no push when the app goes to the background or returns. **A page MUST use
`document.visibilitychange`** (and MAY use `pagehide`), which fires inside the page itself. A push
would be useless on Android: nothing reaches the page while the app is in the background, so a
"going to background" message would arrive only after the user came back. That the event fires on
Android is measured; on iOS it is not yet checked on a device (see the last section).

## Layout

**The displays are named by what the user sees: `titled`, `clean` and `immersive`.** The first two
were `standard` and `fullscreen` before 2.29.0. Those names are still read and mean what they did, so
a page deployed with one keeps its look; a new page uses the new names. An app released before 2.29.0
knows only the old ones and shows any new name with its default — on the phone no bar, inside the
safe area — so a page that needs the bar on such an app says `standard` until its users have updated.

**The page's viewport lies inside the safe area on every edge**, for `titled` and `clean`. The shell
pads the view by the device's insets on all four sides — top and bottom under the bar and above the
home indicator, left and right in landscape — and fills the padding with the app's theme background.
A page needs no inset handling; `env(safe-area-inset-*)` is expected to read 0 in the view, which is
not yet checked on a device (see the last section). `immersive` is the one exception, below.

**`display: clean` has no bar, and it is the default.** An app released before the default changed
shows the bar when the manifest says nothing. No bridge version marks the change and the handshake
does not report it, so a page cannot tell which default its app has: one that needs the bar, or needs
none, says so in its manifest rather than relying on the default. The shell draws a floating close
control over the page's top-right corner instead of the bar, always, so a page cannot leave the user
without a way out; a page SHOULD keep that corner clear. The padding stays: a `clean` page still
cannot draw behind the status bar or the home indicator.

**`display: immersive` is `clean` without the padding.** The view spans the whole screen and the page
draws under the status bar, the home indicator and, in landscape, the notch; the padding and its theme
colour are gone. The system bars themselves stay visible. The floating close control stays where
`clean` puts it, below the status bar and clear of the notch. The page then owns the safe area:

- **The shell tells the page how far each system bar reaches**, as `--chatic-safe-area-inset-top`,
  `--chatic-safe-area-inset-right`, `--chatic-safe-area-inset-bottom` and `--chatic-safe-area-inset-left`
  on `<html>`, in `px`. They are set before the page's scripts where the document has a root element by
  then (or as soon as it has one, on Android), again when the load ends, and again whenever the insets
  change (a rotation). Only an `immersive` view gets them.
- **The page MUST set `viewport-fit=cover` in its viewport meta.** Without it WebKit keeps the layout
  out of a landscape notch by itself, so a page that also pads by the shell's properties pads that
  side twice, and `env()` reads 0.
- **`env(safe-area-inset-*)` says the same where the WebView supports it**: on iOS under
  `viewport-fit=cover` (the shell keeps WKWebView's scroll view from insetting the
  content, which is what lets WebKit report the safe area); on Android from WebView M136 for a WebView
  that fills the screen, and from M144 for any. An older Android WebView reports 0.
- **The context carries the same values** as `safeArea`, for a page that lays out in script (a canvas
  game): `{ top, right, bottom, left }` in CSS px, from the one measurement the properties are set from.
  A padded page's `safeArea` is 0 on every edge. The values are the app's own measurement, which it has
  before the view mounts, so the global and the handshake reply carry them from the page's first load —
  unlike the properties, which can trail the page on Android. After a rotation the properties follow
  every step at once, and `OnSubWebViewContextChanged` carries the new `safeArea` once the insets have
  stayed put for 200 ms, with `theme` and `locale` beside it as always.
- **A page SHOULD read the property first and fall back to `env()`**:
  `padding-top: var(--chatic-safe-area-inset-top, env(safe-area-inset-top, 0px))`. Its controls and
  anything tappable stay clear of the insets; its scenery runs under them.
- **A phone app released before 2.29.0 reads `immersive` as a wrong value and shows the page with no
  bar, padded**, as `clean`. The properties are then never set and `env()` reads 0, so a page written
  as above lays out correctly on both. An older desktop shows it with the bar, as it does any page
  whose manifest it cannot read a display from.
- The status bar's icons keep the app's theme; a page cannot change them.

**The manifest's `orientation` holds the view** `portrait` or `landscape`, or lets it follow the
device (`any`). It applies to the view only; the app underneath returns to its own when the view
closes.

## Security invariants

These hold in every version; a change that breaks one is not a protocol change but a different
feature, and needs its own decision — as the runtime reads did, which changed the one about the user.

- **The host answers only the opened origin.** A message from another origin, a frame on one, or a
  page the view navigated to gets no reply. One exception: an Android WebView without web message
  listeners reports a frame's message as the page's, so there a frame of another site reaches the base
  set and the manifest's capabilities. The runtime requests are not registered on such a WebView (see
  [Runtime reads](#runtime-reads)).
- **Nothing the page receives identifies the device or the install**: not the device id, not a value
  that maps to it one to one (a plain hash of it included). **Nor the DoU user, unless the user allowed
  it:** a page with a runtime permission, once the user said yes, gets the cloud's data as the app
  holds it — ids in that cloud, names, profiles, messages, members, whatever fields their rows carry,
  and with `cloud` the relay's view of the cloud, which for a cloud the user owns includes its linked
  account, subscription and server details (see
  [What each permission hands over](#what-each-permission-hands-over)) — and never a token, a guest id
  or the device id. With `chatSend` and the user's yes, a page also posts plain text in the user's
  name to the rooms of the place the user is on, and with `chatReact` adds and removes reactions on
  their messages — the two changes to the app's data a page can make, and other members cannot tell
  either from the user's own. The device id is treated as a credential, not
  only as an identifier: DoU's own sign-in relies on it. The one identifier a page gets, the user key,
  is an HMAC over the page's origin keyed by the device id: one-way, different on every origin, and
  only for a page whose manifest declares `userKey`.
- **A page's storage is its origin's alone.** The shell picks the store from the opened origin;
  nothing a page sends names one.
- **The page cannot reach the opener** except through `params` in and `result` out, and cannot drive
  the app's routing: the app's own links are dropped or refused.
- **Every request is answered by a handler written for the sub WebView**, never one borrowed from the
  main WebView, whose handlers assume the main web is asking.

## Compatibility

Within a `protocolVersion`:

- A request, a push, a reply field, a context field or an error code MAY be added. A new request
  field MUST be optional, and its absence MUST mean what the request meant before.
- Nothing is removed or renamed, and no field changes its meaning or type. A request leaves the
  subset only with a new `protocolVersion`.
- A page MUST ignore fields and pushes it does not know, and MUST decide what to send from
  `supportedWebMessages`.

A breaking change raises `protocolVersion`. The shell then serves the new major; whether it also
keeps the old one for a while is decided with that change.

**The runtime requests carry a second contract inside the first**: the runtime's, whose version the
hello negotiates as `contract`. The methods `allowed` names, their arguments and the rows they answer
belong to it. A method or a row field MAY be added; one removed, renamed or given another meaning
moves to a new runtime contract, and the runtime keeps answering the older ones it lists; a page that
speaks none of them gets `RUNTIME_CONTRACT_MISMATCH`. That covers what the runtime shapes: a field the
server stops filling is simply absent, which is why a page decides from `allowed` and from the fields a
row actually has.

## What this protocol does not provide

| Not provided                                                | Instead                                                                |
| ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| Notice before a `page`, `host` or `system` close            | Save as you go; `visibilitychange`                                     |
| A background or foreground push                             | `visibilitychange`                                                     |
| Safe-area insets on `titled` and `clean`                    | Not needed: the viewport is inside the safe area (`safeArea` is all 0) |
| A colour for the safe-area padding                          | `immersive`, which has no padding to colour                            |
| The status bar's icon colour                                | Not provided: it follows the app's theme                               |
| Talking to the opener while open                            | `params` and `result`                                                  |
| Data that follows the user to another device                | The page's own server, keyed by `GetSubWebViewUserKey`                 |
| Files, purchases, push                                      | Not yet                                                                |
| Proof to the page's server that a request came from the app | Not yet: a token the app signs would need a key and a way to verify it |
| A popup login answering through `window.opener`             | A redirect login in the same view                                      |

## Not yet checked on a device

These follow from how WebKit and the Android WebView are documented to behave, and from the unit
tests, but have not been watched on a device:

- that iOS WKWebView reports `visibilitychange` to `hidden` when the app goes to the background
  (Android's is measured: the main web's client depends on it);
- that `env(safe-area-inset-*)` reads 0 in the padded view, in portrait and in landscape, on both
  platforms;
- that in an `immersive` view `env(safe-area-inset-*)` reads the bars' reach on iOS (with
  `viewport-fit=cover`) and on Android (WebView M136 and later), that the `--chatic-safe-area-inset-*`
  properties are in place before the page's first paint on Android, where the first injection can
  trail the page, that they follow a rotation, and that a focused input near the bottom stays above the
  keyboard in the unpadded view on Android;
- that the context's `safeArea` matches the bars on both platforms at the start and after a rotation,
  and that one push arrives per rotation;
- that a focused input near the bottom of the page stays above the keyboard in the padded view on
  Android, which runs edge to edge;
- that iOS and Android hand an `/apps/…` link to the app (the association file and the intent filter),
  and that a cold-start link opens the page once the web is up;
- that the landing page's custom-scheme launch opens the page in the app, from Safari, Chrome and a
  messenger's in-app browser, and offers the store where the app is missing;
- that a page's storage survives an app update and a relaunch, and is gone after an uninstall, on both
  platforms;
- that iOS plays a `<video playsinline>` camera preview in the page, that WebKit shows no second prompt
  after the OS's (`grantIfSameHostElseDeny`), and that `RequestSubWebViewPermission` answers `granted`,
  `prompt` and `blocked` as described on both platforms, after a refusal and after "don't ask again";
- that a reviewed page reads the runtime on a launch the app's runtime holds, on both platforms: the
  consent alert, a call, a stream's events, and a stream ended by a cloud change under the view (a
  deep link);
- that a page whose content process is killed closes the view as `system` on both platforms, and
  that on return from the background each stream delivers one event;
- that a manifest's `orientation` holds a full-screen modal on both platforms (it is
  react-native-screens' screen option, set once the manifest is in), and that the outcome haptics feel
  distinct on a device.

## Version history

What each bridge version brought to this protocol. An app built before a version lacks what it brought:
a page learns that from `supportedWebMessages` for a request and from a field's absence for a field;
for the rest, the section that describes it says how a page copes.

| `BRIDGE_VERSION` | What arrived                                                                                                                                                                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2.15.0           | The context in the handshake reply (`subWebView`); the 64 KiB message limit and `TOO_LARGE`; `SetCanGoBack` and `OnBackPressed`; the close guard (`SetSubWebViewCloseGuard`, `OnSubWebViewCloseRequested`); the viewport padded on every edge — before, on top and bottom only, so in landscape a notch could cover a side; the error codes as `SubWebViewPageErrorCode` |
| 2.16.0           | The manifest — `name`, `display`, `orientation`, and `permissions` `clipboard`, `share`, `openUrl`, `userKey`, with `NOT_FOUND` for a request not declared; `ReportSubWebViewError`; `TriggerHaptic`'s `success`, `warning` and `error`; the bar-less display, then named `fullscreen` (it became the phone's default later, with no version of its own)                 |
| 2.17.0           | `appLink` and links to a page                                                                                                                                                                                                                                                                                                                                            |
| 2.18.0           | The five storage requests, the storage limits, `QUOTA_EXCEEDED`, `UNAVAILABLE` from storage, and the invariant that a page's storage is its origin's alone                                                                                                                                                                                                               |
| 2.19.0           | A link is an app id and a query; `OpenSubWebView`'s `appId`                                                                                                                                                                                                                                                                                                              |
| 2.20.0           | The three device requests, `SETTINGS_ERROR`, and `UNAVAILABLE` from them                                                                                                                                                                                                                                                                                                 |
| 2.22.0           | The desktop shell and `platform: 'desktop'`; the three trust tiers and `subWebViewOpenScope: 'anyHttps'`, with no manifest read for an `external` site; launch params; a navigation to another origin handed to the OS browser                                                                                                                                           |
| 2.26.0           | Runtime reads: the permissions `session`, `cloud`, `place`, `channel`, `chat`, `user`; the four runtime requests and their two pushes; `RUNTIME_NOT_ALLOWED`, `CLOUD_CHANGED`, `CONSENT_REFUSED`, `RATE_LIMITED`; the stream and server-read limits; the security invariant about the user amended                                                                       |
| 2.27.0           | `chatSend` and `chat.sendChat`; the send limit and the message length limits; `RUNTIME_NOT_ALLOWED` and `RATE_LIMITED` extended to a message; consent kept per place with `chatSend`; the security invariant about the user amended again                                                                                                                                |
| 2.29.0           | The displays renamed `titled` and `clean` (`standard` and `fullscreen` still read); `immersive` and the `--chatic-safe-area-inset-*` properties; the desktop showing `immersive` as `clean`                                                                                                                                                                              |
| 2.30.0           | The context's `display` and `safeArea`; `safeArea` in `OnSubWebViewContextChanged`, pushed once the insets settle                                                                                                                                                                                                                                                        |
| 2.32.0           | `chatReact` and `chat.setReaction`: one emoji on or off a message of the opened place, checked through the message's cached room; the reaction limit; consent kept per place with `chatReact`; the security invariant about the user amended again                                                                                                                       |
| 2.33.0           | The cache-read limit and `RATE_LIMITED` for it; a stream holding only its latest event while the app is in the background; a page whose process died closed as `system`; the 4 MiB event and answer limit stated                                                                                                                                                         |
