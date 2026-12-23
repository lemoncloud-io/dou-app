# @chatic/bridge-messages

**The vocabulary the web and the native shell both compile against.** It declares every message that
can cross the WebView boundary — 122 web→app request types, 136 app→web message types, the payload
shape of each, and the one map that says which reply a request is owed. It carries no transport and
almost no runtime code: the reply map, a few constant tables — the chat media kinds, the User-Agent
prefixes the phone app stamps on its WebView — and types either side of them.

[`@chatic/bridge-*`](../../bridge/README.md) is the other half of the boundary. **This package declares
what a message is; that one decides what happens to it** — matching a reply to the caller waiting for
it, buffering until the channel exists, giving up on a timeout, reporting a message nobody answers.
The two are separate packages because their build graphs are: the installed app compiles against the
vocabulary, and it must be able to do that without a browser transport coming along.

The package was called `@chatic/app-messages` until it was renamed to match `@chatic/bridge-*`.
"App message" is one direction of the bridge in this package's own vocabulary (`AppMessage` is
app→web), and in a chat app "messages" alone reads as chat messages. ADRs and changelog entries
written before the rename keep the old name.

## Purpose

Consumers see the `@chatic/bridge-messages` barrel and nothing else. `tsconfig.base.json` maps
`@chatic/bridge-messages` alone — there is no `@chatic/bridge-messages/*` entry, so a deep import does not
resolve, and the command that proves nobody writes one:

```bash
grep -rn "@chatic/bridge-messages/" --include='*.ts' --include='*.tsx' apps libs | grep -v node_modules
```

The package imports **no workspace package but the contract's types** (`@chatic/ports`, all `import type`
or `export type`, so erased): the React Native and Electron bundles still pull in nothing from the workspace.
A payload a host port also carries, and every part of it, is an alias of that port's domain type (`OnPickAttachmentsPayload =
PickedAttachments`, `export type { HapticKind }`), so the wire and the contract cannot drift apart.

```bash
grep -rn "from '@chatic/" --include='*.ts' libs/foundation/bridge-messages/src | grep -v "@chatic/ports"   # must print nothing
```

That is the whole reason this lib exists apart from `@chatic/bridge-*`. The native shell in
`apps/mobile` and the Electron main process in `apps/desktop` need the message shapes and nothing
else; an edge to a sibling here would drag a WebView client into a React Native bundle and an
Electron main process, neither of which has a `window`.

What this package does **not** own: delivery, request/reply matching, readiness buffering and
timeouts ([`@chatic/bridge-*`](../../bridge/README.md)); the handlers that answer these messages
(`apps/mobile/src/app/webview/hooks/useWebMessageRouter.ts`,
`apps/desktop/src/main/bridgeHandlers.ts`); the storage engines behind the cache messages
([`libs/db`](../../db/README.md)); which cache domain is routed to which engine
([`@chatic/runtime`](../../runtime/core/README.md)); the `LogEntry` contract that `AppLogInfo`
mirrors on the wire ([`@chatic/logger`](../logger/README.md)).

## Design principles

1. **No workspace dependency.** The grep above is the rule. Where a type here has to agree with a
   type elsewhere, the agreement is asserted from the other side — `@chatic/bridge-*` declares
   `Pick<AppLogInfo, keyof LogContext>` in `appLogInfoCodec.ts` precisely because this package cannot
   import `LogContext` to derive it.
2. **Types, with one message value.** `WEB_MESSAGE_RESPONSE_TYPE` is the only runtime export that
   describes messages; the other three (`CHAT_MEDIA_KINDS` and the two User-Agent prefixes) are constant
   tables, and everything else erases at build. A second message value would be a second thing to keep
   in step between two release trains.
3. **A request names its reply once, and the compiler checks it.**
   `as const satisfies Record<WebMessageType, AppMessageType>` makes the map total: add a request to
   `WebMessagePayloadMap` and omit its row here, and the package stops compiling. The other check
   is downstream, in each shell's contract suite (step 5 below); nothing else in the procedure fails
   on its own.
4. **A message goes once deleting it changes no reply anyone receives.** Deleting the type deletes
   the handler, which answers `NOT_FOUND`, which surfaces as a failure on a screen that used to
   work — so the question is always whether something still sends it. Either no web build sends it
   any more, or no shell handles it, so a build that still sends it already gets `NOT_FOUND` and a
   handshake that lists only handled requests never named it. The first case is a grep, not a wait:
   a shell loads the web from its server rather than from a copy it was installed with, and the web
   deploys ahead of the app, so the web a shell runs is the deployed one. Once the web and
   desktop-web sources stop sending a message, no production shell receives it. The one exception
   is a custom bundle someone loads on purpose — the phone's custom web zip on a non-PROD build
   (`apps/mobile`'s `customZipGate.ts` allows it only while `VITE_ENV !== 'PROD'`), or the desktop
   shell's custom-UI bundle. Such a bundle can be older than the deployed web, and if it still
   sends a removed message it gets `NOT_FOUND`. That is accepted — a deliberate override is not a
   reason to keep a handler for everyone (ADR-0226).
5. **Where both sides must declare independently, share the type and not the value.**
   `CacheDomainVersions` is `Partial<Record<CacheType, number>>` and there is deliberately no shared
   constant of version numbers: if both sides imported one, the handshake would be an identity
   rather than a negotiation. The app reports what it implements, the web compares against what it
   requires, and only the shape is common.
6. **Optional fields are the compatibility mechanism.** A field an older peer may not send is
   optional, and the receiver decides the fallback. `SendLogPayload.timestamp` is optional because a
   pre-ADR-0097 web build does not stamp one, and the receiver substitutes its arrival time rather
   than dropping the entry.
7. **Every import is a type import.** One external appears — `react-native` — and it is
   `import type`, so it erases and no runtime API is ever reached. That is what lets a browser
   bundle include this package while `react-native` is nowhere in its dependency tree.

## Scope

**In** — the three maps (`WebMessagePayloadMap`, `AppMessageDataMap`, `WEB_MESSAGE_RESPONSE_TYPE`);
the envelopes around them (`BaseMessage`, `WebDefaultMessage`, `AppDefaultMessage`,
`AppSuccessMessage`, `AppFailureMessage`); the native handler signatures (`WebMessageHandler`,
`WebMessageHandlerResponse`, `WebMessageHandlerMap`); the bridge failure taxonomy (`BridgeErrorCode`,
`BridgeError`, `BridgeErrorResponse`); and 28 payload files under `model/`.

**Out** — everything that runs. Transport, matching, buffering, timeouts and teardown are
[`@chatic/bridge-*`](../../bridge/README.md). The handlers are the shells (`apps/mobile`,
`apps/desktop`). The cache engines the cache messages reach are [`libs/db`](../../db/README.md), and
the routing decision in front of them is [`@chatic/runtime`](../../runtime/core/README.md).

## Message catalogue

What each message does, which way it goes and the payload notes the types do not show is in
[`docs/messages/`](./docs/messages/README.md), grouped by area.

## Structure

```mermaid
flowchart TD
    classDef ext fill:#ffffff,stroke:#d9d9d9,stroke-width:2px,color:#595959,stroke-dasharray: 5 5;
    classDef map fill:#e6f7ff,stroke:#91d5ff,stroke-width:2px,color:#003a8c;
    classDef env fill:#f6ffed,stroke:#b7eb8f,stroke-width:2px,color:#135200;

    Model["model/ × 28<br/><i>XPayload · OnXPayload</i>"]
    WM["WebMessagePayloadMap<br/><i>126 request types</i>"]:::map
    AM["AppMessageDataMap<br/><i>140 message types</i>"]:::map
    RT["WEB_MESSAGE_RESPONSE_TYPE<br/><i>the only message value</i>"]:::map
    Env["BaseMessage · WebDefaultMessage · AppDefaultMessage<br/>AppSuccessMessage · AppFailureMessage"]:::env
    Err["BridgeError · BridgeErrorCode · BridgeErrorResponse<br/>WebMessageHandler · WebMessageHandlerMap"]:::env

    Web["apps/web<br/><i>webClient.request · onEvent</i>"]:::ext
    Shell["apps/mobile · apps/desktop<br/><i>registerHandler · pushEvent</i>"]:::ext
    Br["@chatic/bridge-*"]:::ext

    Model --> WM
    Model --> AM
    WM --> RT
    AM --> RT
    WM --> Env
    AM --> Env
    RT --> Err
    Br -.->|"reads the map at runtime"| RT
    Web -.->|"types only"| Env
    Shell -.->|"types only"| Err
```

Every arrow crossing this package's boundary is dashed, and every one of them points **in** — the
solid arrows are internal. `@chatic/bridge-*` is the one
consumer that reads `WEB_MESSAGE_RESPONSE_TYPE` as a **value** — twice, in `WebBridgeClient` to know
what reply to wait for and in `AppBridgeHost` to pair the handshake's handled requests with their
replies.
Everyone else takes types.

### What governs each hop of a round trip

The runtime mechanics of this exchange belong to [`@chatic/bridge-*`](../../bridge/README.md). What is
drawn here is only which declaration constrains each step, because that is what breaks when a
message is added wrong.

```mermaid
sequenceDiagram
    participant C as web caller
    participant M as this package
    participant H as native handler

    C->>M: { type: 'FetchBadgeCount', data }
    Note over M: WebMessagePayloadMap['FetchBadgeCount']<br/>pins `data` to FetchBadgeCountPayload
    M->>H: WebMessageRequest&lt;'FetchBadgeCount'&gt;
    Note over M,H: WEB_MESSAGE_RESPONSE_TYPE maps the request<br/>to 'OnFetchBadgeCount' — once, for both sides
    H-->>M: WebMessageHandlerResponse&lt;'FetchBadgeCount'&gt;<br/><i>type pinned, data still unknown</i>
    Note over M: AppMessageDataMap['OnFetchBadgeCount']<br/>pins the reply payload
    M-->>C: AppSuccessMessage&lt;'OnFetchBadgeCount'&gt;
```

The asymmetry in the middle is deliberate. A handler's declared return type fixes the reply **type**
but leaves `data` as `unknown`: at that point `refId` and `version` have not been injected yet, and
several domain payloads lose their union correlation when narrowed through a generic. The strict
alternative is `WebMessageAppHandler<K>`, which pins the payload too, and individual handlers opt
into it where the correlation survives.

### Directories

```text
libs/foundation/bridge-messages/src/
├── index.ts                      public barrel — re-exports ./types, nothing else
├── testing/                      test support only, `@chatic/bridge-messages/testing` — the room media index
│                                 contract table both stores' suites run (`chatMediaContract.ts`)
└── types/
    ├── index.ts                  re-exports model/ and the four files below, flat
    ├── types.ts                  BaseMessage — refId · version · nonce, on every message
    ├── web-message.ts            WebMessagePayloadMap (126), joined from web-message/, + the WebMessage envelopes
    ├── web-message/              one map per catalogue area: system, files-and-media, cache,
    │                             session-and-storage, sub-webview, notifications-and-purchases, diagnostics
    ├── app-message.ts            AppMessageDataMap (140), joined from app-message/, + the AppMessage envelopes
    ├── app-message/              the same seven areas, replies and pushes
    ├── area-map.ts               JoinAreas, SharedKeys — join the area maps; a key in two areas fails to compile
    ├── web-message-response.ts   WEB_MESSAGE_RESPONSE_TYPE, handler types, error types
    └── model/                    29 files — 28 payload files, grouped by domain, and their barrel;
                                  cache.ts is the entry for model/cache/ (five files)
```

58 files, 3,041 lines, **no specs and no jest config**. There is nothing to run here; `tsc -b` is the
whole gate. `testing/` is data and a runner other projects' suites import; it has no runtime caller.

The payload files, with what is in each:

| File                   | Lines | What it declares                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `system.ts`            | 226   | Device & System payloads, app icons, permissions, contacts, media — plus `Ping`/`Pong`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `cache.ts`             | 32    | The entry for the cache vocabulary. The rows and queries the db port stores and answers (the nine `Cache*View` models, `PendingUploadSlot`, `CacheModelMap`, `CacheModelOf`, the per-type query options, `CacheQueryMap`, `CacheQueryOf`) are declared in `@chatic/ports` and re-exported here; `cache/` holds the rest, one file per part: `domain.ts` (`PagingMeta`, and `CacheType`, `CacheDomainVersions`, the TTL meta and `CacheViewBase` from `@chatic/ports`), `messages.ts` (the eleven row messages, and `LastChatItem` from `@chatic/ports`), `media-entry.ts` (`CHAT_MEDIA_KINDS`, and `ChatMediaKind`, `ChatMediaEntry`, `ChatMediaCounts` from `@chatic/ports`) and `chat-media.ts` (the three room media index messages). `base-payload.ts` holds `CacheBasePayload`, which the entry does not re-export |
| `common.ts`            | 116   | `AppLogInfo`, the upload queue, `PendingReportInfo`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `file-transfer.ts`     | 86    | The native file-transfer contract — start (upload or download), cancel, list, ack, temp file, state event                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `media-export.ts`      | 48    | A downloaded file to the photo library, the share sheet, the OS preview or the device's downloads — `SaveToPhotoLibrary`, `ShareFile`, `OpenFile`, `SaveFile`, codes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `attachment-picker.ts` | 57    | What the shell picks and keeps — `PickAttachments`, `PrepareVideo` (conversion and poster), `ReadAttachment` (one kept photo's bytes), `ReadVideoFrame` (a received video's frame)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `audio-recording.ts`   | 24    | The voice-message recorder — `StartAudioRecording`, `StopAudioRecording`, `OnAudioRecordingStarted`, `OnAudioRecordingEnded` (a reply, and pushed when the shell ends a recording itself), codes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `photo-library.ts`     | 47    | The in-app photo picker — albums, a page of previews (sized to the tile, by cursor or `offset`), a picked photo's bytes, `KeepLibraryVideo`, iOS limited access                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `device.ts`            | 46    | `DeviceInfo`, `VersionInfo`, the debug panel's dummy test file                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `iap.ts`               | 47    | The store messages' payloads; the product, purchase and error they carry are `StoreProduct`, `StorePurchase` and `StorePurchaseError` from `@chatic/ports` (`IapProductSubscription` names the product)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `notification.ts`      | 58    | FCM token, badge count and base, push marks, OS notification                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `perf.ts`              | 76    | Boot timeline, `SetDebugMode`, `StartPerfTrace`/`StopPerfTrace`, `HandedOverPerfTrace`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `auth.ts`              | 36    | `OAuthLoginProvider`, the Google/Apple token results, and the relay code only the virtual shell answers with                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `test-record.ts`       | 47    | The native DB scenario harness — five messages, used by the debug panel only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `custom-zip.ts`        | 22    | Apply/disable/status for the custom web-bundle override                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `preference.ts`        | 31    | `PreferenceKey` — a closed union of six keys                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `update.ts`            | 15    | Desktop auto-update: status push, download, restart                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `app-update.ts`        | 14    | Mobile store update: version check, open store                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `config.ts`            | 18    | The shell's opaque KV bridge (ADR-0079)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `unfurl.ts`            | 7     | URL metadata lookup                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `clipboard.ts`         | 7     | Copy to the native clipboard                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `haptic.ts`            | 9     | `HapticKind` and the one short haptic the web asks the shell to play                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `native-storage.ts`    | 26    | The debug panel's Storage screen — `FetchNativeStorageSummary` (rows and sizes per SQLite table and MMKV key), `ClearNativeCache`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `sub-webview.ts`       | 223   | The phone shell's second WebView — `OpenSubWebView`, `CloseSubWebView`, `OnSubWebViewClosed`; the page-facing `FinishSubWebView`, `SetSubWebViewTitle`, `GetSubWebViewUserKey`, `SetSubWebViewCloseGuard`, `ReportSubWebViewError`, the five storage requests, `GetSubWebViewPermission`, `RequestSubWebViewPermission`, `OpenSettings`, `OnSubWebViewContextChanged`, `OnSubWebViewCloseRequested`, `SubWebViewContext`; the page manifest (`SubWebViewManifest`, `SubWebViewPermission`); codes, `SubWebViewPageErrorCode`                                                                                                                                                                                                                                                                                            |
| `storage.ts`           | 32    | A storage medium the shell keeps for the web — `StorageGet`, `StorageSave`, `StorageClear`, `StorageMedium` (`nativeSecure`, the device vault), `StorageUnavailableReason`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `share-intake.ts`      | 30    | What another app shared into this one — `FetchShareIntake`, `ReleaseShareIntake` and their replies                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `runtime.ts`           | 63    | The runtime across the bridge, for a shell that owns the session — `RuntimeHello`, `RuntimeCall`, `RuntimeSubscribe`, `RuntimeUnsubscribe`, `OnRuntimeEvent`, `OnRuntimeSessionChanged`, `RuntimeOffer` (`window.CHATIC_APP_RUNTIME`); bodies are JSON (`RuntimeWireValue`) whose meaning `@chatic/runtime` declares                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `session-owner.ts`     | 26    | The owner switch for who holds the session on the phone — `FetchSessionOwner`, `SetSessionOwner` (records the owner and restarts the shell's JS); answered outside production, or by a production shell while its debug mode is on. `SetDefaultSessionOwner` (2.28.0): the page's default for installs nobody switched, recorded for the next start on any build                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `index.ts`             | 28    | The barrel for the payload files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

`CacheChatView.upload$$` holds two kinds of entry: the server's `UploadView` once a message is sent,
and a `PendingUploadSlot` (`{ localStatus, localThumbUrl }`, plus `localName` / `localContentType` /
`localSize` for a video or document) while an attachment message is still on its way. A reader tells them apart with `isPendingUploadSlot` from `@chatic/data-*`, never by probing for
the server's `status`, which a pending slot does not have. The shell stores chat rows as a JSON blob,
so the wider type asks nothing of it.

Names you would not find by guessing at a filename:

- **`SubWebViewRequestType` is in `web-message.ts`**, not `model/sub-webview.ts`: the requests a sub
  WebView page may send, written as a subset of `WebMessageType` that fails to compile when a name
  leaves the map. It is a type, not a list — the phone shell's sub WebView host registers those
  handlers and nothing else, and its own test checks the handshake against it.
- **`BridgeError`, `BridgeErrorCode` and `BridgeErrorResponse` live here**, in
  `web-message-response.ts`, not in `@chatic/bridge-*` — the native shell constructs error responses
  too, and this package is the only one it compiles against.
- **The native handler signatures are in `web-message-response.ts`**, beside the map they narrow
  against: `WebMessageHandler`, `WebMessageHandlerResponse`, `WebMessageHandlerMap`, and the strict
  `WebMessageAppHandler`.
- `AppLogInfo`, `AppLogLevel` and `AppLogOrigin` are in `model/common.ts`; `Platform` is there too,
  not in `model/device.ts`.
- **The file-transfer messages keep request and reply together** in `model/file-transfer.ts`, along
  with the `OnFileTransferState` event — unlike most domains, where replies sit in `model/system.ts`.
  `model/media-export.ts` does the same for `SaveToPhotoLibrary`, `ShareFile`, `OpenFile` and
  `SaveFile`, the messages that take a download's file onward, and `model/attachment-picker.ts` for
  `PickAttachments`, `PrepareVideo`, `ReadAttachment` and `ReadVideoFrame`, `model/audio-recording.ts`
  for `StartAudioRecording` and `StopAudioRecording`; `model/photo-library.ts`
  keeps `KeepLibraryVideo` beside the lists it picks from, and `model/share-intake.ts` keeps
  `FetchShareIntake` and `ReleaseShareIntake` with their replies.
- **`StartFileTransferPayload` is a union on `direction`.** An upload names the file it reads; a
  download names none — the shell decides where it writes, because a caller able to name the path
  could overwrite the app's own files — and gets the file back in the terminal event's `file`.
- `PingPayload` and `PongPayload` are in `model/system.ts`.
- **The voice recorder's replies are not `OnX`.** `StartAudioRecording` is answered by
  `OnAudioRecordingStarted` and `StopAudioRecording` by `OnAudioRecordingEnded`, because the second is
  also the push the shell sends when it ends a recording by itself (its limit, an interruption): one
  name for every way a recording ends, whether asked for or not.
- **There is no `errors.ts`, no `constants.ts` and no enum in the package.** Every union is a string
  literal union: an enum is a runtime value, and principle 2 spends the only one on
  `WEB_MESSAGE_RESPONSE_TYPE`.

## Usage

Callers import types. The message `type` string is the only thing they name — both payloads are
inferred from it.

```ts
import { webClient } from '@chatic/bridge-client';

// The reply type is never written down: WEB_MESSAGE_RESPONSE_TYPE maps
// 'FetchBadgeCount' to 'OnFetchBadgeCount', and the payload follows.
const { data } = await webClient.request({ type: 'FetchBadgeCount', data: {} });
//      ^? OnFetchBadgeCountPayload — { count: number }
```

The shell side names the same string and gets the handler signature back:

```ts
import type { WebMessageData } from '@chatic/bridge-messages';

bridge.registerHandler('FetchBadgeCount', async (_message: WebMessageData<'FetchBadgeCount'>) => ({
    type: 'OnFetchBadgeCount', // any other string here does not compile
    success: true,
    data: { count: await getBadgeCount() },
}));
```

### Adding a message

1. Declare `XPayload` (request) and `OnXPayload` (reply) in the `model/` file for the domain. A
   payload with nothing to carry is an empty object type, never `void` and never `never` — the
   envelope's `data` field is not optional.
2. Add `X: XPayload` to the area map in `web-message/<area>.ts` that `WebMessagePayloadMap` joins; the
   areas are the catalogue files in [`docs/messages/`](./docs/messages/README.md). A key in two areas
   fails to compile.
3. Add `OnX: OnXPayload` to the matching `app-message/<area>.ts`, which `AppMessageDataMap` joins.
4. Add `X: 'OnX'` to `WEB_MESSAGE_RESPONSE_TYPE`. **This is the step that fails to compile if you
   forget it**, and therefore the one that catches steps 2 and 3 having drifted.
5. Decide it in **every** shell: register a handler — `apps/mobile`'s `useWebMessageRouter`,
   `apps/desktop`'s `registerHandlers` (`bridgeHandlers.ts`) — or add it to that shell's unsupported
   list with a one-line reason (`MOBILE_UNSUPPORTED` in `useWebMessageRouter.contract.test.ts`,
   `DESKTOP_UNSUPPORTED` in `bridgeHandlers.contract.test.ts`). Each shell's contract suite fails
   until the message is one or the other, and fails again if a line outlives its message.

For an app→web push with no request behind it, do step 1 and step 3 only. Fourteen messages are in that
shape: `OnUpdateDeviceInfo`, `OnBackgroundStatusChanged`, `OnBackPressed`, `OnNavigate`,
`OnReceiveNotification`, `OnFileTransferState`, `OnPurchaseSuccess`, `OnPurchaseError`,
`OnUpdateStatus`, `OnSubWebViewClosed`, `OnSubWebViewContextChanged`, `OnSubWebViewCloseRequested`
(those two pushed to a sub WebView page, not the main web), `OnRuntimeEvent` and
`OnRuntimeSessionChanged` (from a shell that owns the session, which no shell does yet). Nothing here marks them as pushes: a push-only message is any `AppMessageDataMap`
key that no `WEB_MESSAGE_RESPONSE_TYPE` row maps to, and each shell's event inventory computes the
list that way: `MOBILE_APP_EVENTS` in `apps/mobile/src/app/webview/hooks/appEvents.contract.test.ts`,
`DESKTOP_APP_EVENTS` in `apps/desktop/src/main/appEvents.contract.test.ts`. Adding one fails both
suites until each shell names the file that pushes it and a test that triggers it, or says why it
never does. A reply a shell also pushes unprompted (`OnFetchFcmToken` on the desktop, `OnAudioRecordingEnded` on the phone) is listed in
that shell's inventory too.

The deploy order is part of the procedure, not a caveat: **the web ships before the app.** A web
build that sends a message the installed shell has no handler for gets `NOT_FOUND` back, so a new
message needs a fallback on the web side until the shell that answers it is everywhere.

## Scenarios

### 1. A request and its reply

`FetchBadgeCount` → `OnFetchBadgeCount`, above. All 122 request types work this way and each maps to
a distinct reply — no two requests share a reply type.

### 2. A push nobody asked for

`Purchase` resolves with `OnPurchase`, which is an **acknowledgement that the flow started**, not the
outcome. The outcome arrives later and unsolicited, as `OnPurchaseSuccess` or `OnPurchaseError`, and
the web reads it through `onEvent`. That split is why those two are among the fourteen app-only types:
there is no request they could be the reply to.

### 3. A message the installed shell does not implement

The shell answers `NOT_FOUND`, and the caller decides — the web degrades to an older path, or
treats the feature as absent. The web refuses to run in a phone shell older than app 0.30.0, so a
fallback kept only for a message every 0.30.0 shell answers is dead code and goes. This is the
direction the deploy order runs: a newer web meeting an older shell. The opposite case —
a shell that drops a message an older web still sends — does not arise in production, because the
web a shell loads is the deployed one (rule 4).

### 4. Retiring a message

The four `*AppLogBuffer` request/reply pairs read a ring buffer that the upload queue
(`FetchLogUploadQueue` / `AckLogUploadQueue`) replaced as the only log store. For a while after the
web stopped calling them the phone shell kept answering them with an empty result rather than
`NOT_FOUND`, and deliberately not from the upload queue: `PollAppLogBuffer` was destructive by
contract, so serving the queue through it would have let a caller drain entries the server had not
accepted yet. Once no web or desktop-web source sent them, the pairs and those answers went
together. `FetchSafeArea` and `FetchBackgroundStatus` went the same way, never having had a web
caller; `OnBackgroundStatusChanged`, which used to double as the second one's reply, stays as the
push it always also was.

### 5. Fire-and-forget

`SendLog` carries one log entry web→app, at a rate set by however much the web logs. It is declared
with a reply (`OnSendLog`) like everything else, but the shell's handler returns nothing, and
`@chatic/bridge-*` reads that as "no response" and sends none. The reply would have no caller waiting
for it and would cost a main-thread hop per log line.

### 6. Negotiating cache domains in the handshake

`OnWebAppReady` carries three overlapping capability fields, and they are not redundant.
`cacheSchemaVersion` is the physical SQLite version, kept for debugging and for web builds that
predate the rest. `supportedCacheTypes` is a name list, which a web build converts to "version 1 of
each". `cacheDomainVersions` is the measured per-domain contract version (ADR-0053) and wins when
present. A host with no local cache DB — the Electron main process — sends none of them and is read
as legacy. The full negotiation is
[`runtime-hybrid-web`'s](../../runtime/adapters/hybrid-web/docs/cache/README.md).

## How to verify

```bash
npx tsc -b libs/foundation/bridge-messages/tsconfig.json --force     # the whole gate
```

- Type checking must be `tsc -b`. Inside the lib, `tsc --noEmit` checks zero files and succeeds, so
  passing it proves nothing. `nx typecheck @chatic/bridge-messages` runs `tsc --build
--emitDeclarationOnly` in the lib directory, which resolves to the same program.
- **`tsconfig.json` references `tsconfig.lib.json` only.** Every other lib in `libs/` also references
  a `tsconfig.spec.json`; this one has no specs to reference, and no `jest.config.js`. There is no
  `test` target — `nx test @chatic/bridge-messages` does not exist, and CI's `run-many -t test` skips
  the project rather than failing it.
- The compile-time checks that matter are assertions, not tests: the `satisfies` clause on
  `WEB_MESSAGE_RESPONSE_TYPE`, and `AppLogInfoLogContext` over in `@chatic/bridge-client`. Both fail the
  type check and neither produces a test failure, so a green jest run says nothing about them.
- The map is exercised at run time from the shells' side: `apps/mobile`'s
  `useWebMessageRouter.contract.test.ts` and `apps/desktop`'s `bridgeHandlers.contract.test.ts` read
  it to require every request be handled or listed as unsupported. They run under
  `nx test @chatic/mobile` and `nx test @chatic/desktop`, not under this package.
- A stale `dist`/`out-tsc` produces phantom errors after a file moves or is deleted — `tsc -b` does
  not clean orphaned `.d.ts` files. `rm -rf dist/out-tsc` and look again.
- Downstream: about 300 files in 16 projects import this barrel, most of them in `apps/mobile` and
  `apps/web`. `git grep -l "from '@chatic/bridge-messages" -- apps libs` lists them. `libs/foundation/config` names
  the package in comments only; it declares its own `Stage` and `Platform` rather than importing them.
  `.github/workflows/verify.yml` type checks the importers except `@chatic/mobile` — that one is for you
  to run by hand.

```bash
npx nx run-many -t typecheck --exclude=block-kit-builder,@chatic/mobile,chatic-deferred-link-cleanup
```

The app → web direction has no compile-time check here at all: a shell pushing a payload that
misses a required field compiles fine wherever the call site casts, and the mobile project is not
type checked in CI. Each shell's event tests close that gap by handing what the shell actually
pushed to the TypeScript compiler, read as `AppMessageData<its type>` against this package's
sources (`pushedEventErrors` in each shell's `appEventContract.ts`). Changing a push-only payload
here is therefore checked by `nx test @chatic/mobile` and `nx test @chatic/desktop`, not by this
package's own gate.
