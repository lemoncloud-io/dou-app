# WebView

The WebView is the message boundary between the web client and the native shell: the web posts a
typed message, and a handler hook answers it through a service.

> To inspect webview console output and errors at the code level (Safari Web Inspector /
> `chrome://inspect`), see [webview-debugging.md](./webview-debugging.md).
>
> The second WebView the shell shows over this one, for a page on another origin, is in
> [sub-webview.md](./sub-webview.md). It shares none of what follows: its own host, a subset of the
> vocabulary, none of this injection. What a page in it and the shell say to each other is
> [mini-app-protocol.md](./mini-app-protocol.md).

## Key files

| File                                                         | Role                                                                                                         |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `src/app/webview/AppWebView.tsx`                             | Renders the `WebView`, wires the injected runtime scripts, tracks ready state                                |
| `src/app/webview/hooks/useBaseBridge.ts`                     | Builds the `AppBridgeHost` (`@chatic/bridge-host`) and its `onMessage` handler                               |
| `src/app/webview/hooks/useAppBridge.ts`                      | Thin wrapper exposing `{ bridge, onMessage }` to `MainScreen`                                                |
| `src/app/webview/hooks/useWebMessageRouter.ts`               | Central message router; dispatches to 34 handler hooks (`useVersionCheckHandler` is mounted by `AppWebView`) |
| `src/app/webview/hooks/*Handler.ts`                          | 35 domain handlers, one per capability group                                                                 |
| `src/app/webview/hooks/useWebMessageRouter.contract.test.ts` | The bridge contract: what this shell answers, and what it leaves unsupported                                 |
| `src/app/webview/utils/injectionScripts.ts`                  | Builds the scripts injected before the WebView loads                                                         |

`webview/core/bridge.ts` (`createBridge`, `postAppMessage`, `receiveWebMessage`) has no importer
anywhere in `apps/mobile/src` — the bridge actually in use is `AppBridgeHost` from `@chatic/bridge-host`,
assembled in `useBaseBridge.ts`.

```bash
grep -rln "from '.*core/bridge'" apps/mobile/src
```

## Trust boundary

Only the web the WebView was pointed at may reach native features. `useBaseBridge`'s `onMessage` drops
a message — with a `BRIDGE` warning in the log and no reply — unless its page URL is on the origin of
the resolved base URL (release web, debug override, or custom-zip server) or on one of the app's own
web hosts (`DEEP_LINK_DOMAINS`). A new web host the base URL redirects to has to be added there, or the
bridge goes silent. The check lives in `webview/utils/urlTrust.ts` and parses origins by hand, because
React Native's `URL.origin` keeps userinfo, query and fragment while Jest's does not.

`OpenURL` opens only `http`, `https`, `mailto`, `tel`, `sms` and the app schemes (`chatic`,
`chatic-dev`); anything else answers `LINK_NOT_ALLOWED` without reaching the OS.

`SendSms` opens the SMS composer through `Linking`, after a `canOpenURL('sms:…')` check. On Android
that check needs the `<queries>` entry for `sms` in `AndroidManifest.xml`: from Android 11 package
visibility hides any app the manifest does not query for, and without the entry the composer never
opened — every invite fell back to the clipboard. The reply is `success: true` with
`data: { success }` saying whether the composer opened; a failed reply is kept for a call that threw.

**No reply reaches the page while the Android app is in the background.** Replies go out through
`webViewRef.postMessage`, a WebView command that React Native's renderer runs only from its frame
callback, which it stops while the activity is paused. A request answered while the SMS composer (or
any other app) is in front lands when the user comes back. The web side holds its request timeouts
while the page is hidden for exactly this reason — see
[`libs/bridge` scenario 7](../../../../libs/bridge/README.md#7-another-app-in-front-of-this-one).

The page is always served over http(s), so file-URL pages get no extra reach
(`allowFileAccessFromFileURLs` / `allowUniversalAccessFromFileURLs` are off).

An https page loads nothing over http. On Android that is `mixedContentMode="never"`; WKWebView has
no such prop and blocks http scripts on an https page by itself. The risk being closed is an http
script swapped in transit: it would run as the page, with the page's storage — the session tokens
included — and the bridge. Two layers stand in its way, and they are separate:

- **The OS cleartext policy** (`network_security_config.xml`, iOS ATS) refuses plain http to every
  host but `localhost` (and `10.0.2.2` on Android) — `net::ERR_CLEARTEXT_NOT_PERMITTED` — whatever
  the WebView's mixed-content setting.
- **The mixed-content rule** stops the request before it reaches the network, so the first layer is
  not the only one: with `always`, an http script from a cleartext-allowed host ran inside the https
  page, and a host added to that allowlist later would have reopened the hole. Measured
  on an API 35 emulator against the dev web: a script from `http://10.0.2.2` ran with `always` and is
  blocked with `never`. `http://localhost` still loads under `never`, because Chromium treats it as a
  trustworthy origin; that host is the machine the app runs on.

Nothing the app shows depends on http: link previews already drop http `og:image`s, and pages served
over http themselves — the local run's `http://localhost` web — are not mixed content at all.
`originWhitelist` and navigation are still open: narrowing them needs a device pass over sign-in and
payment.

## Structure

```mermaid
flowchart TD
    WebApp["Web App"] --> RNWebView["AppWebView"]
    RNWebView --> Router["useWebMessageRouter"]
    Router --> FCM["useFcmHandler"]
    Router --> Transfer["useFileTransferHandler"]
    Router --> Media["useMediaExportHandler"]
    Router --> Cache["useCrudCacheHandler / useSearchCacheHandler"]
    Router --> Device["useDeviceHandler / usePermissionHandler"]
    Router --> Other["OAuth / IAP / Log / AppIcon / SMS handlers"]
    FCM --> Services["services/*"]
    Transfer --> Native["TransferManagerBridge (native)"]
    Media --> Export["MediaExportBridge (native)"]
    Cache --> Services
    Device --> Services
    Other --> Services
```

## Message flow

```mermaid
sequenceDiagram
    participant Web as Web App
    participant WV as AppWebView
    participant Router as useWebMessageRouter
    participant Handler as Domain Handler
    participant Service as Service

    Web->>WV: window.ReactNativeWebView.postMessage(...)
    WV->>Router: parsed typed message
    Router->>Handler: dispatch by message type
    Handler->>Service: execute domain action
    Service-->>Handler: result
    Handler-->>Web: bridge response or event
```

Messages are not queued. `useBaseBridge` hands each one to `AppBridgeHost.handleMessage` without
waiting for the previous one, so handlers run concurrently and a slow one holds up nothing else.
Some rely on that: `ShareFile` on iOS answers only when the share sheet closes, minutes later if the
user lingers — see [../native/media-export.md](../native/media-export.md). Two requests of the same
kind can therefore finish out of order; a handler that needs ordering has to provide it itself.

A message is registered only where this build can answer it. The photo-library messages are added to
the routing map only when the native `PhotoLibrary` module exists, so a JS bundle run over a native
build without it leaves them unregistered and `AppBridgeHost` answers `NOT_FOUND` — the answer the
web falls back to its file input on ([../native/photo-library.md](../native/photo-library.md)). The
same holds for `PickAttachments`, `PrepareVideo` and `ReadAttachment` (the native `AttachmentPicker` module,
[../native/attachment-picker.md](../native/attachment-picker.md)), and for `OpenFile` and `SaveFile`,
each registered only when the installed `MediaExport` module has that method
([../native/media-export.md](../native/media-export.md)), and for `StartAudioRecording` and
`StopAudioRecording` (the native `AudioRecorder` module,
[../native/audio-recording.md](../native/audio-recording.md)) — the web draws its microphone only
when the handshake lists them. A handler that exists but fails would take
that fallback away.

`StorageGet`, `StorageSave` and `StorageClear` (the device vault,
[../storage/device-vault.md](../storage/device-vault.md)) are registered always, and on this host
only: the sub WebView's host never answers them, and this one already drops messages from an
untrusted origin.

## The bridge contract

`useWebMessageRouter.contract.test.ts` pins this shell to the vocabulary in `@chatic/bridge-messages`.
It mounts the router and `useWebViewNavigation` (which registers `SetCanGoBack`) on a real
`AppBridgeHost`, with every domain hook stubbed and every native module reported present, and reads
what got registered — `WebAppReady` and `Ping` included, since the host registers those itself.
Then:

- **Every request in `WEB_MESSAGE_RESPONSE_TYPE` is decided.** Each has a handler or a line in
  `MOBILE_UNSUPPORTED`, with a one-line reason. A message added to `@chatic/bridge-messages` fails the
  suite until this shell makes that call.
- **Nothing stale survives.** A handler for a request no longer in the map fails it, and so does an
  unsupported line for a request that has since gained a handler or left the map. The list's
  `satisfies` type also catches a line whose request left the map, but only to `tsc`, and CI does
  not type check this project — the runtime check is the one that runs.
- **The round trip behaves as the web expects.** A real `WebBridgeClient` over `InMemoryAdapter`
  (`@chatic/bridge-*`) talks to that host and router in one process: a request resolves with its
  handler's reply, a fire-and-forget `SendLog` reaches its handler, a throwing handler rejects as a
  `BridgeError`, a reply of the wrong type rejects as `RESPONSE_TYPE_MISMATCH`, and every
  unsupported request gets `NOT_FOUND`.
- **The handshake says the same thing.** The `WebAppReady` reply over that loopback lists exactly the
  registered requests — the vocabulary minus `MOBILE_UNSUPPORTED` — and their paired replies, since
  the web decides photo save and share and where performance traces go from that list. On a launch the
  app's own runtime owns, it lists the four runtime requests too, and every build lists the two session owner requests,
  which answer outside production or while debug mode is on and refuse with `NOT_ALLOWED` otherwise.

The suite mounts only the router and `useWebViewNavigation`, so it also fails if any other source
file calls `registerHandler` — a handler there would be invisible to the checks above. Register
through the router. Three other callers are allowed. The sub WebView's own host
(`subWebView/createSubBridgeHost.ts`) is a different host whose handshake its own test pins to the
sub WebView subset — see [sub-webview.md](./sub-webview.md). `useRuntimeBridgeHandler` registers the
runtime requests (`RuntimeHello`, `RuntimeCall`, `RuntimeSubscribe`, `RuntimeUnsubscribe`) only on a
launch the app's own runtime owns, so the suite, which mounts a launch the page owns, counts them
among `MOBILE_UNSUPPORTED` — see [../runtime/README.md](../runtime/README.md). `useSessionOwnerHandler`
registers the owner switch (`FetchSessionOwner`, `SetSessionOwner`) on every build, answered outside
production or while the app's debug mode is on, and the page's default (`SetDefaultSessionOwner`),
answered on every build. The suite does not mount it, so it counts all three among `MOBILE_UNSUPPORTED` — see [The switch](../runtime/README.md#the-switch).

The handlers registered only where a native module exists (photo library, attachment picker,
`OpenFile`, `SaveFile`) count as handled here: they are, on a build that has the module, and
`useWebMessageRouter.test.ts` holds the rule for a build that does not. The desktop shell has its
own contract suite beside its handlers, `apps/desktop/src/main/bridgeHandlers.contract.test.ts`,
with the same exhaustiveness and handshake checks; it also runs each desktop handler and checks its
reply against the type the map pairs with it.

```bash
npx jest --config apps/mobile/jest.config.js useWebMessageRouter
npx jest --config apps/desktop/jest.config.js bridgeHandlers
```

## The WebAppReady handshake

`WebAppReady` is not one of the routed messages — `AppBridgeHost` (`@chatic/bridge-host`) answers it
internally, inside `handleMessage`, before a message ever reaches `useWebMessageRouter`. It is a
capability handshake, not a plain ready ping: the reply reports the app's local-cache schema version
and supported cache types (read from the SQLite install, warmed in parallel with the WebView's bundle
load) so a web build newer than this app can route unsupported cache domains to its own storage
instead of a silent void. `useBaseBridge.ts` passes an `onAppReady` callback into `AppBridgeHost`;
`MainScreen` uses it to mark the `bootMetricsService` `web-app-ready` timestamp and to hand the
web's declaration to `bootSplashService` — a web build that does not declare `holdsBootSplash` is
revealed on the handshake itself, since it will never send `FirstScreenReady`. `DismissResumeOverlay`, by contrast, is a normal
routed message — `useAppStateHandler` answers it like any other handler — that fires when the web's
own repaint animation after a resume has finished, and is what actually hides `ResumeOverlay`.

| Message                          | What it does                                                                                                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WebAppReady`                    | Handshake, answered inside `@chatic/bridge-*`; buffers and flushes any push events queued before it                                                            |
| `Ping`                           | Liveness probe, answered inside `@chatic/bridge-*` with a `Pong` carrying the payload back                                                                     |
| `DismissResumeOverlay`           | Routed handler (`useAppStateHandler`); clears the resume overlay after the web's repaint                                                                       |
| `FirstScreenReady`               | Routed handler (`useBootSplashHandler`); lifts the launch splash and the crash-reload cover — see [../boot/boot-splash.md](../boot/boot-splash.md)             |
| `SavePreference` with `theme`    | Routed handler (`usePreferenceCacheHandler`); updates the native theme store — see [../system/theme.md](../system/theme.md)                                    |
| `SavePreference` with `language` | Routed handler (`usePreferenceCacheHandler`); validates `system`/`ko`/`en` and updates the language store — see [../system/language.md](../system/language.md) |

## Events the shell pushes

The other direction has no request behind it. A hook calls `bridge.pushEvent(...)` when something
happens on the device, `AppBridgeHost` holds the event until the `WebAppReady` handshake and then
sends it, and the web reads it through `webClient.onEvent`. Nothing answers an event, so nothing on
the web side notices one that never comes or arrives in the wrong shape — which is why this
direction has its own contract tests.

| Event                                   | Pushed by                   | When                                                                                                                                                                                      |
| --------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OnBackPressed`                         | `useAndroidBack`            | Android back press, only while the web's last `SetCanGoBack` makes the press the web's (§ Android back below) and no sub WebView shows; otherwise the press goes on                       |
| `OnBackgroundStatusChanged`             | `useAppStateHandler`        | On mount and on every `AppState` change, except while the state is `unknown`                                                                                                              |
| `OnNavigate`                            | `useDeepLinkNavigation`     | A deep link or a notification tap, warm or cold start, that resolves to a web path; a room path carries a `perfTrace`                                                                     |
| `OnReceiveNotification`                 | `useFcmHandler`             | A push received in the foreground — from the notification library, or relayed by Android's native service                                                                                 |
| `OnUpdateDeviceInfo`                    | `useVersionCheckHandler`    | When the store version check finds a newer version — iOS only for now, since Android's check reports none                                                                                 |
| `OnFileTransferState`                   | `fileTransferHandlers`      | Every state change the native transfer manager reports; the payload is passed through                                                                                                     |
| `OnPurchaseSuccess` / `OnPurchaseError` | `useSubscriptionIapHandler` | The store's outcome of a `Purchase`, which was already answered when the flow started                                                                                                     |
| `OnSubWebViewClosed`                    | `subWebViewHandlers`        | A sub WebView closed — by the user, by `CloseSubWebView`, or by the shell before a deep link or a push tap; not when the web reloaded under it; `action` when a mini app's menu closed it |
| `OnSubWebViewContextChanged`            | `SubWebView` (its own host) | Pushed to the sub WebView page, never to the main web, when the theme or language changes, or the safe area settles after a change, while it shows                                        |
| `OnRuntimeEvent`                        | `runtimeBridge`             | Only on a launch the app's runtime owns: each event of a stream the page subscribed to after its hello                                                                                    |
| `OnRuntimeSessionChanged`               | `runtimeBridge`             | Only on a launch the app's runtime owns: each change of the session, once per JS turn, after a page's hello was answered `native`                                                         |

`OnUpdateStatus` is a push-only message this shell never sends: the desktop updates itself, the
phone through the store. `OnOpenURL` is not an event despite the name — it is the reply to the
web's `OpenURL` request.

### Its contract tests

`appEvents.contract.test.ts` is the inventory. `MOBILE_APP_EVENTS` decides every push-only message
in `@chatic/bridge-messages` — every type `AppMessageDataMap` declares that no request in
`WEB_MESSAGE_RESPONSE_TYPE` is answered with — as either pushed (by which file, triggered by which
test) or never pushed, with a reason. The suite fails when:

- a push-only message is added to the vocabulary and nobody decided it here;
- a line names a message the vocabulary no longer declares;
- the `pushEvent` calls in `src/` disagree with the list — a new call site, a listed file that
  stopped pushing, a reply type pushed unprompted without a line, or a call whose `type` is not a
  string literal and so cannot be read;
- a listed test does not exist, or never names its event and `pushedEventErrors` — a pointer, not
  proof; that the test triggers the event is its own assertion.

Each pushing hook's own test then drives the native trigger — a mocked `BackHandler`, `AppState`,
deep-link and notification services, the store callbacks — and hands what the shell pushed to
`pushedEventErrors` (`appEventContract.ts`). That runs the TypeScript compiler over each message as a
literal assigned to `AppMessageData<its type>`, after the JSON round trip the bridge puts it through:
the envelope and the payload together, with excess-property checks, against the vocabulary itself.
A renamed type, a dropped required field and an unknown extra field each come back as a compiler
message, and the test fails on it; so does an empty list, so a trigger that stopped pushing cannot
pass on nothing. A payload declared as an empty object (`OnBackPressed`) has only its envelope to
check. The helper also refuses to run when the vocabulary itself has type errors — an unresolved
import there would turn a payload type into `any` and let everything through.

A compiler rather than `satisfies` because jest transpiles each file alone (`isolatedModules`), so
no type annotation in a test is ever checked, and CI does not type check this project. The first
compile in a file takes about 300 ms; later ones reuse the parsed vocabulary and take a few.

`OnUpdateDeviceInfo` is pushed without the envelope's `success` and without the payload's required
`webVersion`. Its test pins that gap rather than fixing it, and asserts everything else conforms;
when the hook is fixed the pinned test fails and is replaced by a plain check.

What these tests cannot see: the native side of `OnFileTransferState` (its payload comes from the
Kotlin and Swift transfer managers, and the hook only relays it), and what the web does with an
event — that is for the web E2E suite in a fake native shell. The desktop shell has the same inventory and helper in
`apps/desktop/src/main/` (`appEvents.contract.test.ts`, `appEventContract.ts`).

```bash
npx jest --config apps/mobile/jest.config.js appEvents.contract useAndroidBack useAppStateHandler \
  useDeepLinkNavigation useFcmHandler useVersionCheckHandler fileTransferHandlers useSubscriptionIapHandler
npx jest --config apps/desktop/jest.config.js appEvents.contract shellEvents updater
```

### Android back

`OnBackPressed` goes to the web only when the press is the web's to spend; otherwise it goes on to
`MainActivity`, which shows the "press back again to exit" toast and leaves the app on a second press.
`useWebViewNavigation` decides which, with `resolveCanGoBack`:

- **A page that sends `includesHistory: true`** (bridge 2.34.0) is the only judge. Its `canGoBack` is
  true while an overlay is open or the page's router has an entry behind the current screen — the
  exact negation of the page dropping the press — so the WebView's own history is not asked.
- **An older page** reports open overlays only, and the WebView's `canGoBack` (from
  `onNavigationStateChange`) is added for the history half, as before.

The WebView's `canGoBack` cannot carry the history half for a current page because it does not follow
the router's pushState entries: it is read as Android reports the history update, and on an API 36
emulator it stayed false on every pushed screen — back offered to exit from a pushed screen. Where it
reads true on the page's first screen — after the two-entry rewind a sign-in by code ends with — the
press went to a page with nothing to do with it, and back did nothing at all.

Each `SetCanGoBack` replaces the last one whole, so a reload into an older build (a custom bundle)
falls back to the WebView's history on its first report. A document load starting (`onLoadStart` with
`loading` true — Android also calls it for the page's own history moves, with `loading` false) drops
the last report too: it belonged to the page being replaced, and the next page reports only once it
has booted, over a second later on a dev build. In that window the WebView's history decides, as it
does for a page that never reports. An error view replacing the WebView (a failed load, crash recovery giving
up, a deep-link error) drops it as well, and the WebView's history with it: nothing is left to spend
the press.

While a sub WebView shows, the press is armed for React Native whatever the page says, because the
view's own back listener runs there and Android reaches it only while armed; `useAndroidBack` steps
aside for it, as before.

## Injection

Before the WebView loads, `injectionScripts.ts` assembles one script (`getSyncInjectionScript`) that
sets these globals, guarded so a runtime failure reports itself through `SendLog` (tag `INJECTION`)
instead of surfacing as an opaque "Script error.":

- safe-area insets and keyboard height, as CSS variables — and `AppWebView` injects them again
  whenever either changes, which is how a keyboard opening reaches the web. `--keyboard-height` is
  how far the keyboard reaches up from the WebView's bottom edge, which is the screen edge on both
  platforms (Android runs edge-to-edge). Android's `Keyboard` event reports the height with the navigation bar subtracted,
  so `useKeyboardHeight` adds the safe-area bottom back there — without it, anything padded by the
  variable (the chat composer) sits behind the keyboard by exactly the navigation bar.
  **The shell owns the side insets; the web owns top and bottom.** `AppWebView` pads its container
  by the left and right insets and reports 0 for them in `--safe-left`/`--safe-right`
  ([`webViewGeometry.ts`](../../src/app/webview/utils/webViewGeometry.ts)'s `toWebViewInsets`). A side inset is a strip nothing should be drawn in: iPhone Duo's outer display
  keeps its status bar and Dynamic Island on the trailing edge, and a phone in landscape has the
  notch on one side. Padding the WebView keeps every web surface clear of it, `position: fixed` and
  portalled ones included, without each one reading a variable; reporting the real value as well
  would pad the same strip twice wherever a component does read it. Top and bottom stay with the
  web, which draws behind the status bar and home indicator on purpose. The strip takes the theme
  background colour.
- device info: run id, platform, stage, app/OS version, build number, language, device model
- `CHATIC_APP_CONSOLE_ENABLED` — whether relaying `debug` logs to native is worth it in this build.
  The legacy `__console__` relay script it replaced is gone; `SendLog` is now the only web→native log
  channel (ADR-0097).
- device identity: `CHATIC_APP_UNIQUE_DEVICE_ID` (raw device id) and
  `CHATIC_APP_FIREBASE_INSTALLATION_ID` (empty until the async Firebase lookup resolves), plus two
  `@deprecated` globals kept for older web bundles — `CHATIC_APP_DEVICE_ID`
  (`uniqueDeviceId:firebaseInstallId`, built by
  [`buildInjectedUniqueId.ts`](../../src/app/webview/utils/buildInjectedUniqueId.ts)) and
  `CHATIC_APP_INSTALLATION_ID` (confusingly named — it is the bare device id, not a Firebase id)
- the persisted theme (`CHATIC_APP_THEME`), read by the web's pre-paint script — see
  [../system/theme.md](../system/theme.md)
- `CHATIC_APP_CONFIG_BAG` — `@chatic/config`'s shell-lane KV bag, so `config.init()` can hydrate
  synchronously before the web's first paint
- `CHATIC_APP_STORAGE_MEDIA` — the storage media this shell keeps (`['nativeSecure']`). The web
  decides from this list alone whether to ask for the device vault, so it is set before the page runs;
  a shell without it keeps none. `AppWebView` passes the same script as both the before-content and
  the post-load injection, so the list is in both
- `CHATIC_APP_CAPABILITIES` — what this build declares it can do (`utils/hostCapabilities.ts`): version
  5, with `checkout: ['apple']` on iOS and `['google']` on Android — never the website, which a
  store-distributed app may not point a buyer at — `'shell'` for `media`, `files`, `links`, `appShell`,
  `signIn`, `diagnostics`, `push` and `backSwipe`, since this app does each of those itself: on iOS
  `AppWebView` keeps WKWebView's own swipe on, and on Android the system back is the app's
  ([web `page-transitions`](../../../web/docs/shell/page-transitions.md#the-edge-swipe-on-ios)). Only 0.32.8,
  released to the dev app, declared `'browser'` on iOS, with the swipe off. The web chooses its host ports (`runtime.<port>`) from it
  before its first render; a build without it gets the web's rule for an app that declares nothing,
  which gives the same answer. Builds up to 0.32.x declared these keys as `'app'` (and `'page'`), from
  before the values were renamed; the web keeps reading those, since installed builds go on sending
  them. Set early in the script, beside the storage media, so a later snippet
  that throws cannot skip it
- `CHATIC_APP_RUNTIME` — the offer to own the session, `{ sessionOwner: 'native', contracts }` (with
  `held: true` once the runtime holds the session in this process), only on
  a launch the app's own runtime owns; absent otherwise, so a page asks for the runtime handshake only
  when the app will answer it — see [../runtime/README.md](../runtime/README.md)

**A throw skips everything after it in the block, so no snippet may throw on a page that has not
started yet.** Android can run the before-content injection before the document has a root
element. The safe-area snippet used to throw there, and the snippets after it were lost: the web
then booted without the config bag (and showed onboarding to someone who had finished it) and
without the storage-media list (so it booted on the tab, then reloaded once the shell answered).
The safe-area snippet now returns early instead, since the post-load injection and the inset effect
set the variables again, and the storage-media assignment comes first in the block.

All string values are `JSON.stringify`-interpolated rather than quoted directly: an unescaped quote
or backslash from native data (a localized app name, an odd Android device-model string) would
otherwise break out of the literal and throw inside a script with no `<script src>` to attribute the
error to.

**The web's E2E suite runs this file too.** [`apps/web-e2e`](../../../web-e2e/README.md) loads
`injectionScripts.ts` by path at run time and injects `getSyncInjectionScript`'s output into the page,
so the page under test boots with the globals the app sets. Three things are therefore a contract with
it: the file's path, the export's name, and the file having **type-only imports** — a value import
would pull the app's runtime into a Node test process. There is deliberately no dependency edge from
that project to this app, whose typecheck is excluded; instead the `e2e` job in `verify.yml` names
this file by path and runs when it changes. Moving or renaming it breaks both the suite and that
trigger, so a move updates the two paths (`apps/web-e2e/src/support/fake-shell/appInjection.ts` and
the workflow) in the same change.

## Camera

`OpenCamera` is answered by `useDeviceHandler` through `DeviceService.openCamera`. The handler passes
on the capture options the page sent — only the fields of `OpenCameraPayload` (`mediaType`,
`quality`, `maxWidth`, `maxHeight`, `includeBase64`, `cameraType`); anything else on the message,
such as `saveToPhotos`, stays the service's decision. A request with no options opens the camera with
the service's defaults, as it did before the options were read. Earlier builds dropped the options
entirely, so `includeBase64` never reached the picker and the page got only a `uri` it cannot read —
the web has to expect an asset without `base64` from an app that has not updated.

The page can also open the camera itself, with no bridge message: the pairing QR scanner reads a live
`getUserMedia` stream. That rests on three things the shell already has, and removing any of them
breaks it without a compile error — the `CAMERA` permission in `AndroidManifest.xml` (react-native-
webview's Android client grants the page's camera request only when the app holds it, and asks for it
when it does not), `NSCameraUsageDescription` in `Info.plist`, and `allowsInlineMediaPlayback` (without
it iOS hands the `<video>` to its full-screen player). `mediaCapturePermissionGrantType` is left at its
default, so iOS asks the person once per page load.

The microphone is declared too (`RECORD_AUDIO`, `NSMicrophoneUsageDescription`), for voice messages,
but the page never captures audio itself: the shell records with the OS recorder and hands back a file
([native/audio-recording.md](../native/audio-recording.md)), and the permission is asked for by
`PermissionService` (`MICROPHONE`) at the first recording — on iOS that needs the `Microphone` handler in the
Podfile's `setup_permissions`, without which react-native-permissions answers `unavailable`. The same
defaults mean a page that did ask for audio through `getUserMedia` would get the OS prompt under DoU's
name on iOS, and on Android a grant with no prompt once the app holds `RECORD_AUDIO` — the main web
does not ask, and the sub WebView's terms are in [sub-webview.md](./sub-webview.md).

## Device contacts

`GetContacts` is answered by `useDeviceHandler` through `DeviceService.getContacts`, which returns
the list together with `permission` (`granted` or `denied`) so the web can tell a refusal from an
empty address book. The list is read **without photos**: with them iOS writes a PNG into Caches for
every contact that has one, and the web shows none of them.

The two platforms settle the permission at different moments:

- **Android** checks, then requests, `READ_CONTACTS` before reading; a refusal returns an empty
  `denied` result without touching the provider.
- **iOS** reads first and lets the read raise the system prompt. It never calls
  `Contacts.checkPermission()`: in react-native-contacts 8.0.10 the new-architecture implementation
  never settles on iOS 18+ while the status is not yet determined or limited — its iOS 18 branch
  tests `Restricted` where it means `Limited`. Called before the read it hung the request before any
  prompt appeared; called after a read that followed partial access it never returned. A refusal is
  read from the read's own rejection instead — the library rejects with the message `denied`
  exactly when the status is denied or restricted — and any other rejection is a real failure.

The cost is that partial access is reported as `granted`: the list is real, only shorter.
Reporting it separately needs a status call that settles — a patched or upgraded library — and a
new `permission` value the web can adopt without breaking older builds, since the field is optional
on the wire.

## Handler rules worth knowing

- **`SavePreference` is an allowlist.** The message comes from page JavaScript, so a key is writable
  only if it is `theme` or `language` (each validated before it reaches storage) or one of
  `blurLastMessage`, `isFirstRun` and `pushRegistration` (`BRIDGE_WRITABLE_PREFERENCE_KEYS`). System
  keys are refused, above all `debugSettings`, whose `webviewBaseUrlOverride` decides the WebView
  origin on the next launch: one crafted message could otherwise redirect the app for good.
  `pushRegistration` is an inert record the web reads back; it lives here rather than in the page's
  storage so that clearing the page's cache does not trigger a new registration.
- **A purchase that never answers is failed after 15 seconds.** `useSubscriptionIap` sets `loading`
  while the store sheet is up and clears it on the store's own success or error event. If neither
  comes (a hung StoreKit or Play Billing round trip), a timer clears `loading` and relays an unknown
  error to the web; a request that throws before reaching the sheet is relayed the same way. Without
  that, the "processing payment" overlay would stay up and every later tap would hit the `loading`
  guard and do nothing.
- **Contacts are normalized to the declared shape.** `toContactInfo` only fills defaults, because the
  platforms disagree about empty fields: iOS leaves a key out (no first name means no `givenName`
  key at all) and never sends `displayName`, `backTitle`, `isStarred`, `prefix`, `suffix` or
  `department`, while Android sends them, derives `displayName` from the structured name (falling
  back to the organisation) and copies it into an empty `givenName`. It does not invent a display
  name: which name part leads is a presentation rule the web owns in one place. A birthday without a
  year (iOS omits the field) is why `Birthday.year` is optional on the wire.
- **`FetchUrlMetadata` answers `success: true` even without a preview.** `data.success` carries
  whether the page had one. The web must tell "this page has no og tags" from a bridge failure,
  because the latter is exactly what a shell without the handler returns (`NOT_FOUND`), and the two
  deserve the same quiet outcome for different reasons.

## Change checklist

- Is a new WebView message type reflected in `@chatic/bridge-messages`, and does this shell either
  answer it (a handler wired into the router) or list it in `MOBILE_UNSUPPORTED` with its reason?
  The contract suite fails until it does — and the desktop one does the same for that shell.
- Does a handler only call a service, without carrying its own domain logic?
- Is it safe to call before and after WebView ready?
- Do the bridge response/event names match the web contract?
- Does a new `pushEvent` call have a line in `MOBILE_APP_EVENTS` and a test that triggers it and
  checks the result with `pushedEventErrors`?
