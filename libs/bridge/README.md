# bridge — the WebView bridge family

**The transport that carries a message across the WebView boundary, and the bookkeeping that gets
the reply back to whoever asked.** It holds the web-side client, the native-side host, the two
channel adapters under the client, the JSON framing between them, and the listener that relays web
log entries into the native runtime.

## Packages

The code lives in two packages, split by which side of the boundary runs it, and a consumer imports
the side it is on. This folder also holds [`@chatic/fake-shell`](./fake-shell/README.md), the fake
native shell behind web-e2e.

| Package                                       | Side                           | Holds                                                                                                                            |
| --------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| [`@chatic/bridge-host`](./host/README.md)     | the shell, which answers       | `AppBridgeHost` · `IAppBridgeHost`, `JsonProtocol`, `MessageQueue`, the message and adapter-neutral types, `BRIDGE_VERSION`      |
| [`@chatic/bridge-client`](./client/README.md) | the page, which asks the shell | `WebBridgeClient` · `webClient`, both adapters, `isNative()`, the host profile, `BridgeStorageChannel`, the web→native log relay |

The client imports the host package (the framing, the queue, the version, and `IAppBridgeHost` for
`InMemoryAdapter`); the host package never imports the client, and a spec in it fails if it does. The
host profile reads the globals a shell injected into the page, so despite its name it is page code and
sits in the client.

Each sentence below that says "this lib" means the two packages together.

[`@chatic/bridge-messages`](../foundation/bridge-messages/README.md) is the other half of the boundary. **That package
declares what a message is; this one decides what happens to it.** Every cross-boundary type —
including `BridgeError`, which this lib constructs on both sides but does not declare — lives over
there, because the installed native shell has to be able to build one and it compiles against the
vocabulary alone. Everything here is behaviour: matching a reply to its caller, buffering until the
channel exists, giving up on a timeout, answering a message nobody handles.

## Contract

The bridge carries no port of its own: it is how a page's host ports reach a shell (see
[`libs/host/`](../host/README.md)). What it carries is checked in two places: most payload types are aliases of
the port types in `@chatic/ports`, and `libs/runtime/core/src/api/host/contractShapes.spec.ts` pins the two that are
composed instead; and `apps/desktop-studio/scripts/check-bridge-contract.mjs` (CI's `checks` job) checks that the
desktop shells answer the messages the phone shell does.

## Purpose

Consumers see the two barrels and nothing else. `tsconfig.base.json` maps `@chatic/bridge-client` and
`@chatic/bridge-host` with no `/*` entry, so a deep import does not resolve:

```bash
grep -rnE "@chatic/bridge-(client|host)/" --include='*.ts' --include='*.tsx' apps libs | grep -v node_modules
```

Besides each other, the two packages import exactly two workspace packages, and the command that
shows it is the whole dependency statement:

```bash
grep -rhoE "from '@[a-z-]+/[a-z-]+'" --include='*.ts' libs/bridge/*/src | sort | uniq -c
```

It lists `@chatic/bridge-messages`, `@chatic/logger`, and `@chatic/bridge-host` (from the client).

260 files import this barrel, and **the single most imported name through it is `logger`** — 162 of
the named imports, none of which this package owns. `src/index.ts` re-exports the whole of
`@chatic/logger` so that consumers written before the logger split keep compiling. Of the imports that do
resolve to symbols declared here, `isNative` (69) and `webClient` (28) are almost all of them.

What this lib does **not** own: message names, payload shapes and the request→reply map
([`@chatic/bridge-messages`](../foundation/bridge-messages/README.md)); the log entry contract, the hub, masking and
the upload queue ([`@chatic/logger`](../foundation/logger/README.md)); the handlers that answer messages
(`apps/mobile/src/app/webview/hooks/useWebMessageRouter.ts`,
`apps/desktop/src/main/bridgeHandlers.ts`); and the injection that puts a channel on `window` in
the first place — each shell does that for itself.

`AppBridgeHost` has one host outside a shell, through
[`libs/bridge/fake-shell`](./fake-shell/README.md): `apps/web-e2e` runs it in a Node test process as the
fake native shell its browser tests talk to. That is why it must stay free of React Native
dependencies, and must not assume a DOM — the e2e host has none.

## Design principles

1. **The vocabulary is read, never extended.** `WEB_MESSAGE_RESPONSE_TYPE` is consulted twice —
   `WebBridgeClient` to learn which reply to wait for, `AppBridgeHost` to build the handshake's
   supported-message lists — and this lib adds nothing to it. A new message is an
   `@chatic/bridge-messages` change plus a handler in a shell; it is never a change here.
2. **One client per web runtime, constructed at module scope.** `webClient` in `provider.ts` is the
   entry point, and it is a singleton because two clients would both bind the DOM `message` listener
   and both try to match the same `refId` — the second one resolves nothing and leaks every promise
   it holds.
3. **Readiness is polled, not announced.** The shells put their channel on `window` during WebView
   load and fire no event, so the client checks at construction and then every 50ms until a deadline
   (`bridgeReadyTimeoutMs`, 10s). Waiting on a handshake instead would deadlock: the handshake is
   itself a bridge message.
4. **A request's timeout starts when it is dispatched, not when it is called.** A request issued
   before the channel exists sits in the readiness buffer with no timer; `dispatchRequest` arms it as
   it goes out. Starting the clock at the call would spend a 15-second budget waiting for a channel
   that has its own 10-second deadline, and every cold-start request would time out instead of
   answering.
   **And it counts only while the page is visible.** A hidden page is one whose replies may not
   arrive until it shows again, so a timeout that kept counting would report a wait as a fault —
   [scenario 7](#7-another-app-in-front-of-this-one) is the case that forced it.
5. **The reply type is re-checked at runtime.** `@chatic/bridge-messages` makes the pairing a compile
   error, but the two sides are different release trains — a web build and an installed shell are not
   necessarily the same generation of that map. A successful reply whose `type` is not the expected
   one is rejected as `RESPONSE_TYPE_MISMATCH` rather than handed to a caller that would read the
   wrong payload.
6. **The outbound path must not use `logger`.** `NativeBridgeAdapter.postMessage` diagnoses with
   `console`, because in a hybrid run `createNativeForwarder` calls that method once per log entry —
   a `logger` call there recurses through log → forwarder → postMessage → failure → log. The inbound
   path has no such loop and uses `logger` deliberately, so a throwing receiver still leaves a
   breadcrumb.
7. **A handler that returns nothing sends nothing.** A reply costs a main-thread hop
   (`evaluateJavascript` on Android, `evaluateJavaScript` on iOS) on the same thread the cache path
   contends for, and a reply to a fire-and-forget message has no pending caller to match — it falls
   through to the event path and is discarded by a listener set that is empty.
8. **No listener in this lib holds an entry.** `createNativeForwarder` keeps a repeat-counter table,
   not a buffer: a suppressed entry is dropped, not deferred. Scheduling machinery inside a log
   listener is the thing that design keeps out.

## Scope

**In** — `WebBridgeClient` and its readiness/pending/event bookkeeping; the two `BridgeAdapter`
implementations; `AppBridgeHost` with handler routing, the `WebAppReady` handshake and the event
buffer; `JsonProtocol` and `MessageQueue`; `isNative()`; the host profile (`hostProfile()`) and the
shell's boot globals and capability declaration it is built from; the protocol version constants; and the
web→native log relay (`setupBridgeLogger`, `createNativeForwarder`, `appLogInfoCodec`).

**Out** — the message vocabulary and every cross-boundary type
([`@chatic/bridge-messages`](../foundation/bridge-messages/README.md)); the logging core this package re-exports
([`@chatic/logger`](../foundation/logger/README.md)); the handlers (`apps/mobile`, `apps/desktop`); the channel
injection (each shell's preload or injected script); and the console listener, which moved to
`apps/web` because choosing which sinks run is an app decision, not a bridging one.

## Structure

```mermaid
flowchart TD
    classDef ext fill:#ffffff,stroke:#d9d9d9,stroke-width:2px,color:#595959,stroke-dasharray: 5 5;
    classDef web fill:#e6f7ff,stroke:#91d5ff,stroke-width:2px,color:#003a8c;
    classDef app fill:#fff7e6,stroke:#ffd591,stroke-width:2px,color:#873800;
    classDef com fill:#f6ffed,stroke:#b7eb8f,stroke-width:2px,color:#135200;

    Caller["apps/web · desktop-web · admin"]:::ext
    Shell["apps/mobile · apps/desktop<br/><i>registerHandler × N · pushEvent</i>"]:::ext
    Msgs["@chatic/bridge-messages<br/><i>WEB_MESSAGE_RESPONSE_TYPE</i>"]:::ext
    Log["@chatic/logger<br/><i>logHub · LogEntry</i>"]:::ext

    WC["webClient — WebBridgeClient<br/><i>refId map · readiness buffer · timers</i>"]:::web
    NA["NativeBridgeAdapter<br/><i>window.* postMessage · DOM message</i>"]:::web
    IM["InMemoryAdapter<br/><i>loopback — mobile contract suite</i>"]:::web
    Host["AppBridgeHost<br/><i>handler map · event buffer · handshake</i>"]:::app
    Com["common/<br/><i>JsonProtocol · MessageQueue · isNative</i>"]:::com
    Fwd["logger/<br/><i>setupBridgeLogger · createNativeForwarder</i>"]:::com

    Caller -->|"request · post · onEvent"| WC
    WC --> NA
    WC -.-> IM
    IM -.->|"the one web→app edge in the lib"| Host
    NA <-->|"JSON over the WebView channel"| Host
    Host --> Shell
    WC -.->|"reads the map"| Msgs
    Host -.->|"reads the map"| Msgs
    Fwd -->|"one SendLog per entry"| NA
    Log -.->|"hub subscription"| Fwd
```

The web half and the app half do not import each other — with one exception, drawn dashed:
`InMemoryAdapter` imports `IAppBridgeHost` so a loopback can drive a host with no WebView. **Its one
consumer is a test outside this lib** — `apps/mobile`'s bridge contract suite
(`useWebMessageRouter.contract.test.ts`), which puts a real `WebBridgeClient`, this adapter, a real
`AppBridgeHost` and the real router in one process to assert what a web caller receives. This lib's
own specs use a hand-rolled `jest.Mocked<BridgeAdapter>` instead. No product code constructs one.
`setAdapter` is exercised by the specs and called by nobody else; `destroy()` is also called by that
suite, to drop its client between cases. The client has no simulation knobs — no injected delay,
drop rate or forced failure: a test that needs a misbehaving peer builds it as an adapter, the way
these specs mock one.

```bash
grep -rn "InMemoryAdapter\|setAdapter(" --include='*.ts' --include='*.tsx' apps libs | grep -v node_modules | grep -v '^libs/bridge/'
```

### A request that outruns its channel

The cold-start path is the one worth drawing, because three mechanisms meet on it — readiness
polling, the pending buffer, and a timer that must not start early.

```mermaid
sequenceDiagram
    participant C as caller
    participant W as WebBridgeClient
    participant A as NativeBridgeAdapter
    participant H as AppBridgeHost
    participant N as handler

    C->>W: request({ type: 'FetchBadgeCount', data: {} })
    W->>W: refId = generateRefId(); pendingRequests.set(refId, …)
    Note over W: not ready — buffer the message, arm NO timer
    W->>W: poll every 50ms for window.ChaticMessageHandler / webkit / ReactNativeWebView

    alt the channel appears before bridgeReadyTimeoutMs
        W->>W: flushBuffer() → dispatchRequest() → timeoutMs starts HERE (held while the page is hidden)
        W->>A: postMessage(JSON)
        A->>H: handleMessage(string)
        Note over H: first message that is not a boot-time one (SendLog, storage, the runtime requests)<br/>marks the web ready and flushes the host's own event buffer
        H->>N: handler(message)
        N-->>H: { type: 'OnFetchBadgeCount', success: true, data }
        H->>A: re-attach the request's refId and version, encode, sendToWeb
        A-->>W: DOM 'message' event → decode
        W->>W: refId hits pendingRequests; type must equal the expected reply
        W-->>C: resolve(AppSuccessMessage&lt;'OnFetchBadgeCount'&gt;)
    else the deadline passes first
        W->>W: clear the buffer, set availabilityFailed
        W-->>C: reject(BridgeError 'NATIVE_NOT_SUPPORTED')
    end
```

Once `availabilityFailed` is set it is never cleared. Every later `request` rejects immediately, and
every later `post` is dropped with one `debug` line — `debug` and not `warn` because outside a native
shell having no channel is the normal state, and a warning per `post` would dominate the upload
batch in a plain browser.

### The two ends

|                | `WebBridgeClient` (web)                                                   | `AppBridgeHost` (native)                                   |
| -------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Outbound       | `post` (no reply) · `request` (awaits the mapped reply)                   | `pushEvent` (unsolicited) · replies returned from handlers |
| Inbound        | `refId` in the pending map → reply; anything else → `onEvent` listeners   | `handleMessage` → the handler map                          |
| Buffers until  | the channel is detected                                                   | the first message outside the boot set                     |
| Gives up after | `timeoutMs` per request, `bridgeReadyTimeoutMs` for the channel           | never — it has no timers at all                            |
| Teardown       | `destroy()` clears timers, unsubscribes, rejects pending with `DESTROYED` | none; the shell drops the instance                         |

The asymmetry in the "buffers until" row is the subtle one. The host has no readiness signal to wait
for, so it treats **any** inbound message as proof the web is listening — except the ones a page
sends before it can listen: `SendLog`, because the web logger relays from the earliest
module-evaluation phase; the storage requests (`StorageGet`, `StorageSave`, `StorageClear`), because
the web loads the device vault before its runtime boots; and the runtime requests (`RuntimeHello`,
`RuntimeCall`, `RuntimeSubscribe`, `RuntimeUnsubscribe`), because a page asks a shell that owns the
session for the handshake at the same point and its runtime calls and subscribes while it boots. Counting any of them as readiness would flush
buffered events (a cold-start `OnNavigate`, for instance) into a page with no listeners, where they
vanish.

### Acked app events

A push is fire-and-forget: if the page that receives it dies before handling it, it is gone. For the
few events whose loss the user would see, the push becomes a request the page answers, in the other
direction from every other request. The list is `ACKED_APP_EVENTS` in `@chatic/bridge-messages`;
today it holds `OnNavigate` only, because a lost navigation leaves a notification tap on home.

```mermaid
sequenceDiagram
    participant H as AppBridgeHost
    participant P1 as page (dies)
    participant P2 as next page
    H->>P1: OnNavigate { ackId }
    Note over P1: content process reclaimed before the handler ran
    P2->>H: WebAppReady { ackedAppEvents: ['OnNavigate'] }
    H->>P2: OnNavigate { ackId, redelivered: true }
    P2->>H: AckAppEvent { ackId } once the router has it
    H-->>P2: OnAckAppEvent
```

- **Host.** `pushEvent` gives an event on the list an `ackId` and keeps it, the latest one per type,
  until an `AckAppEvent` with that id arrives. The latest `WebAppReady` decides: one that lists the type
  in `ackedAppEvents` gets the kept event again with `redelivered: true`; one that leaves it out, or
  sends no list at all (a page from before this contract), drops it, and nothing of that type is kept
  while that page is the current one. So a page that does not acknowledge an event is never sent it
  twice, by itself or by the next page. Before the first handshake everything on the list is kept. No
  timer is involved: what triggers a resend is a new page, not elapsed time. A page that handshakes
  again must send its list again.
- **Shell.** `dropUnackedEvents()` forgets every kept event. The mobile shell calls it from the
  `AppState` listener itself as the change to `background` arrives, not from a render effect, so it
  always runs before the push of a tap that wakes the app. Anything pushed before then went into a page
  that was alive, so a navigation the user never saw handled (a tap while signed out, say) does not
  resurface hours later in another page.
- **Client.** `WebBridgeClient` hands an event with an `ackId` to listeners once per page and drops a
  repeat, so a resend to a page that already had it does nothing. `ackAppEvent(message)` posts the
  `AckAppEvent`; the consumer calls it when the event is handled, not when it arrives, so a page that
  dies between the two still gets it again.
- **Every main-page host answers `AckAppEvent` itself**, like `Ping`: the phone shell, Electron, the fake
  shell and the Tauri host. A sub WebView's host unregisters it, since nothing acked is pushed to a sub
  page and the mini-app protocol stays as it was. The Tauri host answers the ack but still pushes
  `OnNavigate` without an `ackId`, so its notification taps are not resent.

### The channel

Three runtimes, and `isNative()` is the one predicate that separates them. It lives in
`common/utils.ts` rather than beside the client so a caller can branch on it without pulling the
client in — 69 files do. `WebBridgeClient` uses the same function as the default for its injectable
`isBridgeAvailable`, so the client's readiness and a caller's branch cannot disagree.

| Shell                                | web → app                                                                                                                    | app → web                                                                                     |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `apps/mobile` (React Native WebView) | injected script defines `window.ChaticMessageHandler` (and the WebKit alias) as a shim over `ReactNativeWebView.postMessage` | `webViewRef.postMessage` → DOM `message` event                                                |
| `apps/desktop` (Electron)            | preload exposes `ChaticMessageHandler` through `contextBridge` → `ipcRenderer.send`                                          | main sends over IPC; preload re-dispatches a `MessageEvent` with `webFrame.executeJavaScript` |
| plain browser / SSR                  | nothing is injected                                                                                                          | nothing                                                                                       |

`NativeBridgeAdapter.postMessage` tries `ChaticMessageHandler`, then
`webkit.messageHandlers.ChaticMessageHandler`, then `ReactNativeWebView`, in that order. On mobile
the first branch normally answers, because the injected shim claims that name; the
`ReactNativeWebView` branch is what catches a message sent before the injection has run.

The adapter listens for `message` on **both** `window` and `document`, because the WebView containers
do not agree on which target the event fires at. Listeners are attached on the first `onMessage`
subscription and torn down when the last one leaves, so a client that never subscribes leaves nothing
bound to the page.

### The host profile

What the page knows about the host it runs in is one frozen object, `hostProfile()`, built the first
time it is read — at boot, in each app's entry point, before the first render — and the same object
for the rest of the page's life. It holds:

| Field          | From                                                                   |
| -------------- | ---------------------------------------------------------------------- |
| `bridge`       | which channel the shell put on `window`, named by kind, or `null`      |
| `globals`      | the boot globals listed in `host/shellGlobals.ts`, exactly as injected |
| `storageMedia` | `CHATIC_APP_STORAGE_MEDIA`, the media the shell keeps                  |
| `runtimeOffer` | `CHATIC_APP_RUNTIME`, a shell's offer to own the session, untouched    |
| `capabilities` | `CHATIC_APP_CAPABILITIES`, the shell's declaration                     |

**It is fixed at boot because a host does not change under a running page.** A profile that moved
after the first paint would be a screen switching between two hosts. The storage choice made at
boot already depended on the shell having set its channel and globals by then; the profile makes that
one moment the source for every reader. Globals a shell writes again while the page runs — the log
upload hold, the theme, the config bag — are not host facts and are not in it. The phone also runs
its boot script once more after load, which can rewrite the device ids and the version check; the
profile keeps the first values. Two readers here serve the code that has to see the later ones:
`liveShellGlobals()` reads the same names off `window` now (the device store, the version floor
(`runtime/shellVersion.ts`) and the language preference in `apps/web`, and the session's device id), and `liveShellValue(name)` reads a value the shell writes while the page runs —
the config bag, the debug switch (read through `diagnostics.debugMode.enabled()` in the phone shell's
port), the log upload hold, the run id — untyped, for its reader to check.
With them, this package is the only code outside the debug overlay and the two entry points that reads
a `CHATIC_APP_*` global. `buildHostProfile`
is the pure half, from any object, for tests; `resetHostProfileForTests` forgets the built one.

**A shell that declares nothing is described exactly as before.** `bridge` is found with the same
three checks, in the same order, as `isNative()`, so `bridge !== null` and `isNative()` agree on
every host — `host/hostProfile.spec.ts` holds that per channel. Its kind also tells the phone app's
WebView (`react-native-webview`, the one shell with SQLite behind its bridge) from the others.
`isNative()` itself is unchanged and still read live, by the client's readiness among others.

**The capability declaration is one versioned object**, so a missing value means one thing:

| What the shell set                                            | Answer for a capability                                 |
| ------------------------------------------------------------- | ------------------------------------------------------- |
| nothing                                                       | the capability's legacy rule                            |
| something that is not an object with an integer `version` ≥ 1 | unavailable, logged once                                |
| a `version` older than the one that introduced the key        | the legacy rule — that shell never knew the key         |
| a `version` that carries the key, and no key                  | unavailable, logged — a bug in the shell, never guessed |
| the key                                                       | what it says                                            |

`resolveCapability` applies that table. Keys the page does not know, from a newer version, are
ignored. Every capability has a legacy rule, and where nothing the page did before declarations
existed can be reproduced its legacy rule answers "unavailable", so a new key never needs a guess
written for it. The keys and their versions — `checkout` 1, `media` 2, `files` 3, and `links`,
`appShell`, `signIn`, `diagnostics`, `push` 4 — are read into the host ports by
[`@chatic/runtime-hybrid-web`](../runtime/adapters/hybrid-web/README.md#the-host-ports-a-page-publishes).

### Directories

```text
libs/bridge/host/src/            @chatic/bridge-host
├── index.ts       barrel — common · app · version
├── version.ts     BRIDGE_VERSION · BRIDGE_VERSION_INFO
├── common/        JsonProtocol, MessageQueue, the message/protocol/queue types
└── app/           AppBridgeHost + IAppBridgeHost

libs/bridge/client/src/          @chatic/bridge-client
├── index.ts       barrel — common · web · provider · logger · storage · host
├── provider.ts    webClient: the one WebBridgeClient, timeoutMs 15000
├── common/        isNative
├── web/           WebBridgeClient + adapters/ (NativeBridgeAdapter, InMemoryAdapter)
├── logger/        the web→native relay
├── storage/       BridgeStorageChannel (StorageGet · StorageSave · StorageClear), shellKeepsStorageMedium
└── host/          hostProfile · buildHostProfile, the boot globals, the capability declaration
```

Names you would not find by guessing at a filename:

- **`PendingRequest` and `WebBridgeClientConfig` are in `web/types.ts`**, not beside the class.
  `IWebBridgeClient` is there too.
- `BridgeAdapter` and the `Window` global augmentation for the three injected channels are in
  `web/adapters/types.ts`.
- `AppBridgeHostConfig` is in `AppBridgeHost.ts`; `IAppBridgeHost` has its own file.
- `toAppLogInfo` and `toLogEntry` are both in `logger/appLogInfoCodec.ts`, deliberately neighbours so
  the context tuple cannot be listed differently per direction. Both also copy the structured fields
  (`kind`, the statistics fields, `httpStatus`, `errorCode`) from one `STRUCTURED_FIELDS` list, typed
  with `satisfies` against both `AppLogInfo` and `LogEntry`. `AppLogInfoLogContext` is in the same
  file and is an assertion, not a type anyone uses: `Pick<AppLogInfo, keyof LogContext>` fails to
  compile the moment the two drift, which is the only place that can be caught.
- **There is no `errors.ts`.** Every error this lib produces is a `BridgeError` literal built inline —
  `createNativeNotSupportedError` and `createResponseTypeMismatchError` in `WebBridgeClient`,
  `createErrorResponse` in `AppBridgeHost`.

### Failure vocabulary

| Code                     | Built by          | When                                                                                                                                                  |
| ------------------------ | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NATIVE_NOT_SUPPORTED`   | `WebBridgeClient` | no channel appeared before `bridgeReadyTimeoutMs`, or `window` did not exist at construction (SSR). `request` rejects; `post` logs `debug` and drops. |
| `TIMEOUT`                | `WebBridgeClient` | no reply within `timeoutMs` — 15s through `webClient`, 10s for a bare `WebBridgeClient`. Counted from dispatch, while the page is visible.            |
| `RESPONSE_TYPE_MISMATCH` | `WebBridgeClient` | a `success: true` reply arrived whose `type` is not the one the map names.                                                                            |
| `DESTROYED`              | `WebBridgeClient` | `destroy()` ran while the request was pending. `recoverable: false`.                                                                                  |
| `NOT_FOUND`              | `AppBridgeHost`   | no handler is registered for the request type.                                                                                                        |
| `INTERNAL_ERROR`         | `AppBridgeHost`   | a handler threw. A thrown `error.code` is passed through instead of this.                                                                             |

Two things about that table are worth knowing before you write a `catch`.

`BridgeErrorCode` (declared in `@chatic/bridge-messages`) lists six literals and then `| string`, which
is why `DESTROYED` type-checks without appearing in it. The reverse also holds:
**`MALFORMED_RESPONSE` is in that union and nothing in the repo produces it.** It stays declared
because the union is the wire contract a peer reads, not a list of what this lib builds today.

And **every rejection is a plain object, not an `Error`.** `pending.reject({ code, message, … })` is
what the client does, and a host failure rejects with the `BridgeError` off the wire. There is no
stack, and `err instanceof Error` is `false` — read `err.code`.

## Usage

The web entry point is the singleton. Callers name the message type and nothing else; both payload
types come from the map.

```ts
import { isNative, webClient } from '@chatic/bridge-client';

// Awaits the mapped reply. Rejects with a BridgeError — a plain object, not an Error.
const { data } = await webClient.request({ type: 'FetchBadgeCount', data: {} });

// Fire and forget. Buffered if the channel is not up yet, dropped once it has timed out.
webClient.post({ type: 'SetBadgeCount', data: { count: 0 } });

// Unsolicited pushes. Returns its own unsubscribe.
const off = webClient.onEvent('OnReceiveNotification', message => show(message.data.notification));
```

A reply to a `post()`ed message is **not** silently thrown away: with no pending `refId` to match, it
is routed to `onEvent` listeners of the reply type. That is what makes `post` + `onEvent` a working
pair for messages whose answer arrives late or more than once.

The native side constructs a host and registers handlers against the same map:

```ts
import { AppBridgeHost } from '@chatic/bridge-host';

const host = new AppBridgeHost({
    sendToWeb: message => win.webContents.send(TO_WEB_CHANNEL, message),
});

host.registerHandler('FetchBadgeCount', async () => ({
    type: 'OnFetchBadgeCount', // any other string does not compile
    success: true,
    data: { count: await getBadgeCount() },
}));

host.pushEvent({ type: 'OnReceiveNotification', success: true, data: { notification } });
```

### Timing requests

`setRequestObserver` hands one `BridgeRequestSample` to a callback as each request settles: its
type, its outcome (`ok` or the error code), how long it waited for the channel (`queuedMs`), its
round trip from dispatch (`roundTripMs`), how many other requests were in flight when it left, and
the length of the request and reply payloads.

`roundTripMs` is wall-clock time. A request whose timeout was held while the page was hidden
([scenario 7](#7-another-app-in-front-of-this-one)) and settles after it shows carries the whole time
away, so a long sample from a backgrounded run is the user being elsewhere, not a slow host.

```ts
webClient.setRequestObserver(sample => record(sample)); // one observer; a later call replaces it
webClient.setRequestObserver(undefined); // and nothing is timed again
```

- **Off costs nothing.** With no observer the client reads no clock and counts nothing, and a
  request already dispatched before an observer was attached is never reported — it has no
  dispatch time to measure from.
- **Only requests that settle on the wire are reported.** One rejected before it left (no channel)
  says nothing about the bridge, and neither does one rejected by `destroy()`, in flight or not.
  `post` is never timed: it has no reply to end on. A request called before the observer was
  attached reports no `queuedMs`, since its wait cannot be known.
- **Lengths come from the adapter, not from re-encoding.** `NativeBridgeAdapter.postMessage`
  returns the length of the string it sent, and passes the raw inbound length beside each decoded
  message. A sample therefore costs no second `JSON.stringify` of a payload that may be a
  megabyte. They are UTF-16 code units, which is what the WebView copies; an adapter that reports
  none (`InMemoryAdapter`) leaves them undefined.
- **The observer cannot break a request.** A throw is caught and logged, and the caller's promise
  settles exactly as it would have.

`apps/web` is the one caller, and it records these as Firebase `bridge_request` samples for a
sampled run — see its `docs/observability/performance.md`.

This exists instead of a priority channel. Splitting the bridge looks like a way to let urgent
messages overtake bulky ones, but in the mobile shell every message, on whichever channel, crosses
the app main thread and the React Native JS thread in arrival order, and `AppBridgeHost` starts each
message as it arrives rather than holding a backlog it could reorder. What can make one message wait
for another is size — serializing and copying a large payload is synchronous on both ends — and that
is what these samples measure, before anything is built to prevent it (ADR-0167).

### Wiring

```text
web runtime                             apps/web · apps/desktop-web
  └─ webClient                          libs/bridge/client/src/provider.ts — module singleton
       ├─ new NativeBridgeAdapter()     binds window+document 'message' on first subscribe
       ├─ version  BRIDGE_VERSION ('2.38.0')
       ├─ timeoutMs 15000               overrides the class default of 10000
       └─ pendingBuffer new MessageQueue()
  └─ setupBridgeLogger()                apps/web/src/main.tsx — no-op unless isNative()
       └─ logHub.subscribe(createNativeForwarder())

native runtime
  apps/mobile   useAppBridgeHost()      new AppBridgeHost({ sendToWeb, onAppReady,
                                          cacheSchemaVersion, supportedCacheTypes,
                                          resolveCacheDomainVersions })
                useWebMessageRouter()     registerHandler per domain hook
  apps/mobile   SubWebView              new AppBridgeHost({ sendToWeb, subWebViewContext,
                createSubBridgeHost()     maxMessageLength }) — a second host, for the sub WebView
                                          page: the SubWebViewRequestType subset only
  apps/desktop  createWindow()          new AppBridgeHost({ sendToWeb: IPC })
                registerHandlers(host, deps) · startUpdater(host, …)
```

`AppBridgeHost` registers two handlers in its own constructor. `WebAppReady` is not a readiness
ping but a capability handshake, and the answer has to come from the host's config and handler
table rather than from a shell that might forget to wire it. `Ping` is the liveness probe the web's
debug overlay sends; it is answered with a `Pong` carrying the payload back, the same in every shell,
so a round trip that reaches any host comes back as an answer rather than as `NOT_FOUND`. A shell does
not register either itself: its own cleanup would unregister the host's. The mobile host passes three
cache-capability fields into it; the desktop host passes none, has no local cache DB, and is read by
the web as legacy. The sub WebView's host passes the other two options: `subWebViewContext`, which
the handshake reports as `subWebView`, read when the reply is built, and `maxMessageLength`, past
which a message is answered `TOO_LARGE` (as an `ERROR`, with its `refId`) without reaching a handler.
It still counts as the page's first message and releases held pushes. The main hosts set no limit. The negotiation those fields feed is
[`runtime-hybrid-web`'s](../runtime/adapters/hybrid-web/docs/cache/README.md).

## Scenarios

### 1. Cold start, web ahead of the channel

Every `post` and `request` issued before the shell injects goes into `pendingBuffer`. When the 50ms
poll sees a channel, `flushBuffer` walks the queue and splits it: a message whose `refId` is in
`pendingRequests` goes through `dispatchRequest` (which arms its timer), everything else straight to
`adapter.postMessage`. Nothing is reordered.

### 2. The handshake

`apps/web` calls `request({ type: 'WebAppReady', data: { holdsBootSplash: true } })` — a request, not
a post, so the capability report resolves to the caller. The host hands the request's `data` to its
`onAppReady(payload)` callback; that declaration is how the mobile shell tells a web build that will
later post `FirstScreenReady` from an older one that never will. The host answers with its protocol
version, the requests it has a handler for as `supportedWebMessages` and their paired replies from
`WEB_MESSAGE_RESPONSE_TYPE` as `supportedAppMessages`, plus whichever cache-capability fields it
declares. This is also the message that most often flips the host's readiness flag and flushes its
event buffer.

The two lists are read off the handler table when the reply is built, so they say what this host
answers, not what it compiled against. That makes registration order part of the contract: a shell
registers its handlers before the page can send `WebAppReady` — mobile in the router's mount
effect, desktop while it creates the window, both long before the page has loaded far enough to
send anything — and a handler added after a handshake is answered but not advertised until the next
one. A host from before `2.6.0` names the whole map instead; `apps/web` no longer meets one, because
its version floor (app 0.30.0, bridge 2.9.0) is above it, but any other web on this contract still
needs its `NOT_FOUND` fallback for anything it decides from these lists. `supportedAppMessages` covers replies only; the pushed events
(`OnNavigate`, `OnUpdateStatus`, …) are not listed, as they never were.

### 3. An event that arrives before anyone is listening

`pushEvent` before the web has sent anything goes into the host's `eventBuffer`. A cold-start
deep link (`OnNavigate`) is the case this exists for: the shell knows the target URL before the
bundle has finished evaluating. The buffer drains on the first inbound message outside the boot set,
in order. An event that a page dies before handling is covered by [acked app events](#acked-app-events)
instead.

### 4. A message this shell does not implement

`AppBridgeHost` answers `NOT_FOUND` with a `traceId`, the `requestType` and the
`expectedResponseType` it looked up, so the failure can be followed across two log systems. The web
deploys ahead of the app, so this is an ordinary outcome and not an incident — the web degrades or
hides the feature, and `apps/desktop-web` swallows the messages the desktop shell leaves out.

Which messages a shell leaves to this answer is a decision, not an accident. Each shell has a
contract suite beside its handlers — `apps/mobile`'s `useWebMessageRouter.contract.test.ts` and
`apps/desktop`'s `bridgeHandlers.contract.test.ts` — that fails until every request in
`WEB_MESSAGE_RESPONSE_TYPE` is either registered or listed as unsupported there, with a reason, and
that its handshake advertises exactly the registered ones — the vocabulary minus that list.

### 5. A plain browser

`isNative()` is false, nothing is ever injected, and after 10 seconds every request rejects
`NATIVE_NOT_SUPPORTED`. Callers are expected to branch on `isNative()` first rather than pay the
deadline; `useDesktopNotifications` in `apps/desktop-web` does exactly that, and skips the round trip
entirely. That branch is now the entry point's to make: a feature asks a host port
([`@chatic/runtime`](../runtime/core/docs/api/README.md#the-host-ports), read as `runtime.<port>`), and `@nx/workspace-host-facts` reports `isNative()` outside the
entry point and the files on its allow-list.

### 6. A web log crossing to the native console

`setupBridgeLogger()` subscribes `createNativeForwarder` to the hub, but only when `isNative()` — on
plain web it attaches nothing, and the console listener that used to live here belongs to `apps/web`
now. The forwarder maps each entry through `toAppLogInfo` and sends one `SendLog` per entry, carrying
the entry `id` and the occurrence-time context so the server upserts rather than storing the same log
twice.

Two gates sit in front of that send. `debug` crosses only when the shell injected
`CHATIC_APP_CONSOLE_ENABLED` — both of the app's durable sinks drop `debug`, so in a release build
the hop would buy nothing and cost the most, `debug` being the highest-volume level. And identical
lines (same level, tag and message) are folded past 5 within a 1s window, with the swallowed count
reported on the next occurrence; a stalled network otherwise produces one `postMessage` per timing-out
request on the very thread the cache path needs. **A statistic is never folded**: a burst of samples
is a burst of different measurements, and folding would drop the very values being collected.
Statistics are sampled and capped where they are made, so they cannot storm the bridge the way an
error loop can.

### 7. Another app in front of this one

The SMS invite opens the SMS composer, and from then on the user is in another app. On Android the
host still answers at once — `OnSendSms` is built a few milliseconds after the request — but the
answer does not reach the page. `apps/mobile` replies through `webViewRef.postMessage`, a WebView
command, and React Native's renderer runs WebView commands only from its frame callback, which it
removes while the activity is paused. The page itself keeps running: its timers fire, and its own
messages to the host still arrive. So every reply waits for the user to come back, and then they all
land together, just before `visibilitychange` reports the page visible. Measured on an Android 16
emulator: a reply built at +0.01 s reached the page at +58.8 s, 0.46 s after the app was brought back.

A timeout that counted through that wait failed every request in it. The SMS request timed out at
15 s, its clipboard fallback timed out at 30 s, and the invite was reported undelivered, while the
composer it had opened sat in front of the user with the message filled in. Native cache reads in the
same window took 15 s and up for the same reason.

So the client holds its timeouts while `document.visibilityState` is `hidden`. On `visibilitychange`
to hidden it clears each running timer and keeps what was left of its budget, measured on the
monotonic clock so a wall-clock correction on wake cannot shrink or stretch it; on visible it re-arms
each with that remainder, never less than 2 s, so a request whose budget had nearly run out still has
time for the held replies to land. A request dispatched while hidden starts its countdown only when
the page shows. Only the page can make this call: the host cannot see that its reply is stuck, and
nothing it does sends the reply any sooner.

**Any message from the host also ends the hold**, whether or not the page reads visible yet. A
message that arrives proves the host can reach the page, so nothing held is waiting on a delivery,
and the hold no longer rests on the visible edge alone: a visibility state that lags the app's real
one cannot keep a lost reply from timing out once anything else comes through. On Android nothing
arrives while the app is paused — every message rides the same stopped WebView command — so this
changes nothing about the case above.

What it costs, and what it does not cover:

- A request whose host really is gone waits while the page is hidden and times out only after it
  shows, or after the next message from the host. Periodic requests the page sends while the Android
  app sits in the background (its timers keep running) accumulate until the user returns, then
  settle together.
- **Hidden is not paused.** React Native stops the frame callback on any activity pause, including
  one where another activity only partly covers the app — the chooser shown when several SMS apps
  exist and none is the default, a permission dialog, the share sheet. The page stays visible
  through those, so the timeout keeps counting there, as it always did. Once the user picks an SMS
  app, the page hides and the rest of the wait is held.
- **Desktop never holds.** Its window turns off `backgroundThrottling`, which also keeps the Page
  Visibility API reporting `visible` while the window is minimised or occluded, and its replies keep
  arriving then anyway.
- **On iOS** the whole app is suspended in the background, timers included, so little runs while it
  is away. What the hold changes there is a timer that fell due during the suspension: it used to
  fire on return, possibly ahead of a reply still on its way, and now gets its remainder instead.
  Not measured on a device.

`visibility` in `WebBridgeClientConfig` replaces the document as the source, which is how the specs
hide and show the page.

## How to verify

```bash
for p in libs/bridge/host libs/bridge/client; do npx tsc -b $p/tsconfig.json --force; done
for p in libs/bridge/host libs/bridge/client; do (cd $p && npx jest); done
```

- Type checking must be `tsc -b`. Inside the lib, `tsc --noEmit` checks zero files and succeeds, so
  passing it proves nothing. `nx typecheck @chatic/bridge-client` (and the other two) runs
  `tsc --build --emitDeclarationOnly` in the package directory, which builds the same `tsconfig.json`.
- **`tsconfig.json` references both sub-projects on purpose.** Jest does not type check — the base
  sets `isolatedModules` and ts-jest transpiles — so without the spec reference a mock that has
  drifted from the interface it imitates surfaces only as `… is not a function` at runtime, if at
  all. The sub-projects also reference `bridge-messages` and `logger` (and the client references
  the host); a new workspace dependency needs `nx sync` or the build fails downstream, not here.
- Each package's `tsconfig.lib.json` emits to its own `dist/`, and its specs to
  `dist/out-tsc/bridge-<side>-spec`. A stale copy produces phantom errors after a file moves or is
  deleted, because `tsc -b` does not clean orphaned `.d.ts` files. `rm -rf` them and look again.
- **A jest config that maps `@chatic/*` by name needs one more line.** The generic
  `'^@chatic/(.*)$'` mapper looks for `libs/<name>/src`, and the packages sit one folder deeper, so a
  consumer whose tests load `@chatic/bridge-*` maps `'^@chatic/bridge-(client|host)$'` to
  `libs/bridge/$1/src/index.ts` ahead of it. Configs built from `tsconfig.base.json` paths
  (`apps/mobile`, `apps/desktop`) and the Vite apps need nothing. The desktop main and preload
  bundles resolve no package names, so `apps/desktop/electron.vite.config.ts` aliases both packages
  next to `@chatic/bridge-*`.
- The specs run under `jsdom` and reach into `window` directly, deleting `ReactNativeWebView`,
  `ChaticMessageHandler` and `webkit` in `beforeEach` and `afterEach`. A spec that adds a channel and
  forgets to remove it changes which branch a later one takes, and `WebBridgeClient` polls on a
  timer, so fake timers are load-bearing rather than an optimisation.
- `setupBridgeLogger` keeps module state — a `handle` that makes it idempotent. A spec that does not
  call `teardown()` leaves the forwarder subscribed to the hub for the next one.
- Downstream: files across `apps/web`, `apps/desktop-web`, `apps/mobile`,
  `libs/db`, `apps/desktop` and `apps/block-kit-builder` import this
  barrel. `.github/workflows/verify.yml` type checks all of those except `@chatic/mobile` and `block-kit-builder`,
  and excludes `web` from the test run — those are the ones to check by hand.

```bash
npx nx run-many -t typecheck --exclude=block-kit-builder,@chatic/mobile,chatic-deferred-link-cleanup
```

## Versioning

`BRIDGE_VERSION` in `version.ts` is `2.38.0` and `package.json` says `2.1.0`. They are different
numbers on purpose: the package version is npm's, and `BRIDGE_VERSION` is the runtime protocol the
WebView contract speaks. There is one protocol constant; `BRIDGE_VERSION_INFO` carries it twice, as
`bridgeVersion` and `protocolVersion`, because the web's debug screen prints both rows.

Bump `BRIDGE_VERSION` when the wire contract or the capability surface changes. A desktop-only
feature routed around the message map — `electronAPI.customUi`, `electronAPI.loginItem` — is
deliberately not a reason to: that contract is shared with mobile, and bumping it there would make
every shell look newer than it is. The value reaches the wire through the handshake, through the
`version` field this lib stamps on every outgoing message, and through `protocolVersion` on the
errors it builds — `DESTROYED` being the one exception, since a client that has been torn down is not
reporting a protocol problem.

The version is a record, not a switch: no caller decides what a peer can do by comparing it. `2.3.0`
opened `StartFileTransfer` to downloads and added `SaveToPhotoLibrary` and `ShareFile`; a web build
that needs those asks whether the handshake's `supportedWebMessages` lists the message names, which
says what the installed shell actually handles. `2.5.0` added `KeepLibraryVideo` and `ReadVideoFrame`
and the opt-in `mediaTypes` on the photo-library lists; the web learns a shell without them from
`NOT_FOUND`, and a shell that predates the field simply ignores it. `2.6.0` made the handshake's
lists truthful — a shell lists only what it has handlers for — and answers `Ping`. `2.7.0` removed
six requests no web build sent and no shell answered (`OpenModal`, `CloseModal`, `ShowLoader`,
`HideLoader`, `SyncCredential`, `PopWebView`): a web build that still sends one gets the same
`NOT_FOUND` as before. `2.8.0` removed six the phone shell still answered but no web build sends any
more (`FetchSafeArea`, `FetchBackgroundStatus` and the four `*AppLogBuffer` requests): a shell loads
the deployed web rather than a copy it was installed with, so once the web sources stop sending a
message no production shell receives it, and the handshake stops listing them. A custom bundle loaded
on purpose (the phone's non-PROD web zip, the desktop custom UI) can be older and still send one; it
gets `NOT_FOUND`, which is accepted (ADR-0226). `2.37.0` added `GetPermissionStatus`, which never shows a
prompt, `target` on `OpenSettings` and `prompt` on `FetchFcmToken`; a web build asks the handshake's list
before it draws a permission's state. `2.38.0` added `ClearRoomNotifications`, which the web sends without
waiting for an answer: a shell without it answers `NOT_FOUND` and keeps the read room's notifications.

## Constraints worth knowing

- **A message that fails to decode is logged at `debug`.** In a WebView an extension or other script can
  inject a malformed `message` event, so most of these are noise that is not ours. `debug` is dropped by
  both persistent sinks and is visible only in a dev console; if one of our own messages breaks here, it
  shows up separately as its caller never getting a reply.
- **The handshake's cache fields are measured, and the measurement may fail.** `resolveCacheDomainVersions`
  is a thunk the host awaits inside the `WebAppReady` handler, so it must settle promptly and the
  implementing side bounds its own slow work. If it rejects or resolves nothing, the per-domain field is
  omitted and the reply is exactly what a host from before measurement sent. When it does answer,
  `supportedCacheTypes` is derived from its keys instead of the static list: a domain the host could not
  actually materialize must not be reported as supported, or the web's name-based fallback (a listed type
  counts as version 1) would cancel the measurement. A host with no local cache DB reports neither.
- **The profile copies a shell's JSON with a JSON round trip, not `structuredClone`**, which Hermes lacks.
  A value that cannot be copied (a cycle, a `BigInt`) is kept as it is and left unfrozen; its reader
  treats it as untrusted either way.
- **A storage read waits five seconds** (`BridgeStorageChannel`): the shell answers from memory, so a
  slower one is not answering. The timer is the bridge's own, which holds while the page is hidden, so a
  boot that starts in the background is not timed out by its own pause. A rejected write reads as
  "not confirmed", never as success; a rejected read is left to the caller as unavailable.
- **The forwarder's repeat table holds at most 64 lines** and is cleared when full rather than evicted
  cleverly: restarting suppression is harmless, an unbounded map in the log path is not.
- **A statistic kind this build does not know is dropped on the way in**, which turns the entry into a
  plain log. Carried on as an unknown statistic it would be judged and uploaded under a kind the server
  may refuse, taking the logs in the same batch with it.
