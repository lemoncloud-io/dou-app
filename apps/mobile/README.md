# @chatic/mobile

**The React Native shell that hosts the Chatic web client in a WebView and answers the messages it
sends.** It boots the app, mounts the WebView (and, when the web asks, a second one for a page on another
origin), and stands behind it as the only thing in the product
that can reach the operating system — push tokens, deep links, the local SQLite and MMKV stores, file
uploads, permissions, native sign-in SDKs, the status bar and the app icon.

The screens are not here. Everything the user reads, taps and navigates is `apps/web`, running inside
the WebView. When you are looking for a list, a chat room, a setting or a debug panel, you are in the
wrong project. This one owns the parts of those features that the browser cannot do.

This document covers the **overview and structure** only. The per-topic detail is under
[`docs/`](#documents).

## Purpose

There is one boundary and it is a message. The web client never calls a native API; it posts a typed
message and waits for the reply. The shell never renders product UI; it answers the message and
posts back.

The vocabulary of those messages is not declared here, and the command that shows it is the whole
dependency statement:

```bash
grep -rhoE "from '@chatic/[a-z-]+'" --include='*.ts' --include='*.tsx' apps/mobile/src \
  | sort | uniq -c | sort -rn
```

Twenty workspace packages, and `@chatic/bridge-messages` is imported about as often as the rest together.
[`@chatic/bridge-messages`](../../libs/foundation/bridge-messages/README.md) declares every message name and payload;
[`@chatic/bridge-*`](../../libs/bridge/README.md) owns the transport, the reply matching and the
timeouts on both sides of the boundary; [`@chatic/logger`](../../libs/foundation/logger/README.md) owns the log
entry contract and the upload queue; [`@chatic/perf`](../../libs/foundation/perf/README.md) the performance
traces; [`@chatic/mini-app-protocol`](../../libs/mini-app/protocol/README.md) and `@chatic/chatic-apps-sdk` supply the small
shared pieces, [`@chatic/format`](../../libs/foundation/format/README.md#store-links) the store links, and the User-Agent prefixes this app stamps on its WebView are declared in
`@chatic/bridge-messages`. [`@chatic/runtime-mobile`](../../libs/runtime/adapters/mobile/README.md) and
[`libs/db`](../../libs/db/README.md) are the runtime the app declares on its own storage (`src/config/mobile.ts`,
`services/runtime/`), and `@chatic/data-*` is read by tests and by `subWebViewRuntimeGate.ts` (below). The app's call part
follows the same import lint as the web apps, generated from its `layer:app` tag, except that its own adapter and
cache engine (`@chatic/runtime-mobile`, `@chatic/db-sqlite`, `@chatic/db-sqlite-op`) stay open to it until its
runtime and storage wiring moves into `src/config/`. `subWebViewRuntimeGate.ts` still reads `RELAY_CLOUD_ID` from
`@chatic/data-model`, on the rule's allow-list: no package open to the call part exports it, and re-exporting it
from `@chatic/runtime-mobile` would put React Native in the gate's module graph.
The store purchases and push services are their own packages, each pulling its native
SDK: [`@chatic/checkout-store`](../../libs/checkout/store/README.md) and
[`@chatic/push-mobile`](../../libs/push/mobile/README.md); social sign-in is the
[`@chatic/host-mobile/signIn`](../../libs/host/mobile/README.md) subpath, which only its importers load. The app chooses and configures them
in `src/config/families.ts` and builds them in `services/provider.ts`. The device capabilities the
web asks the shell for (clipboard, contacts, photo and document picking, permissions, SMS, link
previews, deep links, the app icon, the store version, error reports and the restart note) are
[`@chatic/host-mobile`](../../libs/host/mobile/README.md); the app hands it its own native modules
and storage in `services/provider.ts`. The key-value storage is
[`@chatic/storage-mmkv`](../../libs/storage/mmkv/README.md) and the device vault
[`@chatic/storage-keychain`](../../libs/storage/keychain/README.md); `services/provider.ts` opens both.
The SQLite schema, data sources and cache services live in [`@chatic/db-sqlite`](../../libs/db/sqlite/README.md);
[`@chatic/db-sqlite-op`](../../libs/db/sqlite-op/README.md) opens the file.

What this app does **not** own: product screens, routing between them, data fetching and the debug
panel UI (`apps/web`); the message vocabulary (`@chatic/bridge-messages`); the framing and the request
bookkeeping (`@chatic/bridge-*`); the desktop shell's answers to the same messages (`apps/desktop`).

`@chatic/config` is a special case: one file imports it, and only that file may. The runtime's
declaration (`src/config/mobile.ts`) hands it the build's values, and the runtime's start calls
`config.init` with them on a launch the runtime owns ([docs/runtime/](./docs/runtime/README.md)).
Everywhere else the app only persists the library's shell lane — `ConfigKvService` and
`useConfigKvHandler` — and its name appears in the rest of the tree only in comments.

## Design principles

1. **A handler decodes and delegates; it never decides.** Every hook under `webview/hooks` reads the
   payload, calls a service, and shapes the reply. Domain behaviour in a handler is the failure mode
   this rule exists to catch — it becomes unreachable from anything but a WebView message, so the
   native side of the same feature cannot use it.
2. **Services are the execution boundary, and they look only downward.** `services/` imports nothing
   from `webview/` or `features/`, and the grep that shows it is in [How to verify](#how-to-verify).
   A service that reaches up into a handler has made the feature untestable without a WebView.
3. **One shared instance per service, assembled in `services/provider.ts`.** The provider is a
   singleton with lazy getters, so a second SQLite handle or a second upload manager cannot exist.
4. **Native parity is a three-way contract.** A native capability is a TypeScript module under
   `bridge/`, a Kotlin implementation under `android/`, and a Swift one under `ios/`. Shipping two of
   the three leaves one platform failing at runtime with no type error.
5. **The shell renders chrome, never content.** The only components in `features/` are the system
   bars, a full-screen loader, a resume overlay, a deep-link error view and the sub WebView's bar.
   Anything with product meaning belongs to the web client — the sub WebView shows a page from
   another origin, never a screen of the shell's own.
6. **Boot order is load-bearing.** `App.tsx` seeds safe-area insets synchronously from
   `initialWindowMetrics` and the navigator hosts `MainScreen` directly, so the WebView starts loading
   before any async round-trip can delay it. Reordering these is a measurable regression, not a
   refactor — see [docs/boot/boot-optimization.md](./docs/boot/boot-optimization.md).

## Scope

**In** — the WebView host and the message router; the 31 handler hooks that answer web messages; the
21 service domains behind them; the 14 native bridge modules and their Android/Kotlin and iOS/Swift
counterparts; the local SQLite and MMKV stores; push registration, notification channels, badge
counts and push-tap routing; deep links and universal links; large-file upload and download, and saving or sharing a downloaded
image; receiving what other apps share to Dou (the iOS share extension and the Android share intent);
boot metrics; theme
and system bars; the build, run and store-deploy pipelines.

**Out** — screens, navigation between them, data fetching, product state and the debug panel UI
(`apps/web`); message names and payload shapes
([`@chatic/bridge-messages`](../../libs/foundation/bridge-messages/README.md)); the transport and reply bookkeeping
([`@chatic/bridge-*`](../../libs/bridge/README.md)); log entry shape, masking and the upload queue
([`@chatic/logger`](../../libs/foundation/logger/README.md)); the same messages answered on desktop
(`apps/desktop`).

## Structure

```mermaid
flowchart TD
    Web["apps/web<br/>(in the WebView)"]:::ext
    Msgs["@chatic/bridge-messages<br/>@chatic/bridge-*"]:::ext
    NativeSrc["android/ Kotlin<br/>ios/ Swift"]:::ext
    OS["iOS · Android"]:::ext

    Boot["main.tsx → App.tsx<br/>RootNavigator"]
    Screen["features/main<br/>MainScreen"]
    WV["webview/AppWebView"]
    Router["webview/hooks<br/>useWebMessageRouter"]
    Handlers["webview/hooks<br/>31 handlers"]
    Services["services/<br/>21 domains"]
    BridgeTS["bridge/<br/>14 native modules"]
    Store["@chatic/db-sqlite<br/>SQLite"]

    Boot --> Screen --> WV
    Web -- "WebMessage" --> WV
    WV --> Router --> Handlers --> Services
    Services --> Store
    Services --> BridgeTS --> NativeSrc --> OS
    OS -- "push · deep link · lifecycle" --> NativeSrc
    NativeSrc -- "events" --> Services
    Services -- "AppMessage" --> WV -- "post" --> Web
    Msgs -.-> WV
    Msgs -.-> Web

    classDef ext stroke-dasharray: 5 5;
```

The arrow the diagram does not draw is the one that is forbidden: **nothing under `services/` points
back up at `webview/` or `features/`.** A service is callable from a handler, from a native event
listener and from a test, and it stays that way only while it knows about none of them.

### Boot, and the first message

```mermaid
sequenceDiagram
    participant RN as React Native
    participant App as App.tsx
    participant Nav as RootNavigator
    participant Screen as MainScreen
    participant WV as AppWebView
    participant Web as apps/web

    RN->>App: register 'Chatic', mount
    App->>App: createNotificationChannel()
    App->>App: bootMetrics.mark('app-mount')
    App->>Nav: NavigationContainer + single native stack
    Nav->>Screen: host directly (no intermediate route)
    Screen->>Screen: resolve base URL from debugSettingsStore
    Screen->>WV: render with { uri: baseUrl } and the bridge
    WV->>Web: injectedJavaScriptBeforeContentLoaded (device, safe area, flags)
    Web->>WV: WebAppReady
    WV->>Web: OnWebAppReady
```

`AppWebView` injects the same script twice — as
`injectedJavaScriptBeforeContentLoaded` and as `injectedJavaScript` — because only the first runs
before the web client's own pre-paint code, and only the second survives a reload.

### Directories

```text
apps/mobile/
├── src/
│   ├── main.tsx           AppRegistry.registerComponent('Chatic', App) — four lines, nothing else
│   ├── config/            the session runtime's declaration (mobile.ts) and its app-only adapters;
│   │                      families.ts picks and configures the store, push and sign-in packages
│   └── app/
│       ├── App.tsx        safe-area provider, system bars, navigation container, version check,
│       │                  startup theme handed to the native splash
│       ├── webview/       101 files: AppWebView, the router, 31 handlers, injection
│       ├── subWebView/    the second WebView, for a page on another origin — its own host, answering a
│       │                  subset of the vocabulary
│       ├── services/      80 files across 11 domains, assembled in provider.ts
│       ├── bridge/        14 modules onto native: app icon, attachment picker, back nav, badge sync,
│       │                  boot splash, file manager, haptics, media export, photo library,
│       │                  push marks, share intake, shared language, system bars, file transfer
│       ├── features/      core chrome, features/main (MainScreen) and features/subWebView (its bar)
│       ├── stores/        zustand stores, including debugSettingsStore (resolves the WebView URL)
│       ├── hooks/         useServices, useResolvedTheme, useAppVersionCheck
│       ├── customZip/     the static server that serves a locally unpacked web bundle
│       └── utils/
├── android/               Kotlin: MainActivity, bridge, handler, module, push, service, worker
├── ios/                   Swift: Chatic, Bridges, ChaticNotificationServiceExtension, ChaticShareExtension
├── app-icons/             the logo master every app icon is generated from — docs/native/app-icons.md
├── fastlane/              store upload lanes
└── docs/                  8 categories, 24 topic documents — see Documents
```

There is no `screens/` directory to open beyond `features/main` and `features/subWebView`, and no `api/` directory at all —
network calls belong to the web client. `webview/core/bridge.ts` holds `createBridge`, the twenty
lines that turn a `WebView` ref into a post/receive pair; there is no `Bridge.ts` class.

## Usage

The shell is not imported by anything — it is run. Every script lives in the **root**
`package.json`, not in `apps/mobile/package.json`, which declares only `test` and `upload:server`.

```bash
# Local run: web dev server + Metro + simulator, from one command. Needs apps/mobile/.env.
yarn mobile:ios:local
yarn mobile:android:local

# Metro on its own, against apps/mobile/.env
yarn mobile:start

# Simulator builds against the deployed web
yarn mobile:ios:dev          # scheme "Chatic Dev"
yarn mobile:android:dev      # mode devDebug, appId io.chatic.dou.dev

# After changing native dependencies
yarn mobile:pod
yarn mobile:sync             # nx sync-deps mobile

# A feature's device scenario, built, booted and run in one command (opt-in, never a gate)
yarn mobile:verify home/open-room --platform ios
```

`yarn mobile:local:check` is the guard the local-run scripts call first: it fails with a copy-paste
fix when `apps/mobile/.env` is missing. See [docs/release/local-run.md](./docs/release/local-run.md).
`yarn mobile:verify` and its scenarios under `e2e/` are
[docs/release/device-verify.md](./docs/release/device-verify.md).

### Wiring

```text
main.tsx
└── App.tsx
    ├── notificationService.createNotificationChannel()
    ├── bootMetricsService.mark('app-mount')
    ├── useAppVersionCheck(true)          → update alert
    └── RootNavigator
        └── MainScreen
            ├── useAppBridge(webViewRef)  → createBridge + onMessage
            ├── debugSettingsStore.getResolvedWebviewBaseUrl()
            └── AppWebView
                └── useWebMessageRouter({ bridge })
                    └── 31 handler hooks → useServices() → provider
```

`provider.ts` builds `LogService` first, because almost every other service takes it as its first
constructor argument. SQLite and its data sources are lazy — the database opens on the first cache
call, not at boot.

## Scenarios

### 1. The web client asks for something native

`webClient.request(...)` in the web posts a typed message. `AppWebView`'s `onMessage` drops it unless
the page is on a trusted origin ([docs/webview](./docs/webview/README.md#trust-boundary)), then hands it
to `useWebMessageRouter`, which dispatches it by type, without queueing, to one handler hook. The handler calls a
service and returns a response object; the router posts it back with the original `refId`, and
`@chatic/bridge-*` resolves the caller's promise. A message with no handler still gets a reply — that
is the bridge's job, not this app's.

### 2. Adding a native capability

Declare the request and response types in
[`@chatic/bridge-messages`](../../libs/foundation/bridge-messages/README.md). Write the service under
`services/<domain>/` (or in [`@chatic/host-mobile`](../../libs/host/mobile/README.md) when another
mobile app could use it), register it in `services/provider.ts`, and add a handler hook under
`webview/hooks/` wired into `useWebMessageRouter`. If it needs the OS, add the TypeScript module under
`bridge/` and both native implementations — Kotlin under `android/app/src/main/java/io/chatic/dou/`
and Swift under `ios/Bridges/`. See [docs/native/README.md](./docs/native/README.md) and
[docs/native/service.md](./docs/native/service.md).

A new message has to be decided in every shell, not only this one: each shell's bridge contract
suite fails until the request is handled there or listed as unsupported with a reason — step 5 of
[adding a message](../../libs/foundation/bridge-messages/README.md#adding-a-message), and
[docs/webview/README.md](./docs/webview/README.md#the-bridge-contract) for this shell's suite.

### 3. A push arrives

Firebase delivers to native. In the background the native side increments the badge and marks the
push; on a tap, `DeepLinkManager` and `DeeplinkService` resolve a route and hand it to the web client
as a message rather than navigating natively. The web client owns the destination; the shell only
knows which one it is. See [docs/push/README.md](./docs/push/README.md),
[docs/push/badge.md](./docs/push/badge.md) and [docs/system/deeplink.md](./docs/system/deeplink.md).

### 4. The web client reads or writes the cache

`useCrudCacheHandler` and `useSearchCacheHandler` route to `CacheCrudService` and `CacheSearchService`
over the SQLite data sources in `@chatic/db-sqlite`. The web client holds no rows of its own — this is the only
durable store on the device besides MMKV. See [docs/storage/cache.md](./docs/storage/cache.md).

### 5. A log entry crosses the boundary

The web posts `SendLog`, one entry at a time, and `useLogHandler` puts it into the logger hub, where
the store's subscription picks it up like any native entry. `useLogStoreHandler` is read-only:
`FetchLogUploadQueue` is non-destructive by contract, and `ack` is what releases entries. Entries leave
in the wire form (`toWireLogEntry`: masked, each field cut at 2,000 characters), because the bridge is JSON
and an `Error` left as an object would lose its message and stack. The queue in memory keeps the original entries.
The Crashlytics subscriber shares those entry objects, so it records a copy of the error named after the
tag instead of renaming the logged one. See
[`@chatic/logger`](../../libs/foundation/logger/README.md).

### 6. Shipping a build

`yarn mobile:version` bumps, `scripts/deploy-mobile.sh` builds and uploads, and `fastlane/` carries
the lanes. There are four store apps — iOS and Android, each dev and prod. See
[docs/release/deploy.md](./docs/release/deploy.md).

## Documents

The detail lives under [`docs/`](./docs/README.md), in eight categories. Each category folder has a
`README.md` that is either its lead document or a short index.

| Category                                  | What it covers                                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| [docs/webview/](./docs/webview/README.md) | The message boundary in detail — handlers, the injected runtime, the router, remote debugging, and the sub WebView |
| [docs/boot/](./docs/boot/README.md)       | Why the WebView mounts early, what is deferred, and the boot timeline that proves it                               |
| [docs/native/](./docs/native/README.md)   | The three-way native parity contract, and the execution boundary in `services/`                                    |
| [docs/push/](./docs/push/README.md)       | FCM/APNs registration, notification channels, click routing, and the app icon badge                                |
| [docs/storage/](./docs/storage/README.md) | SQLite and MMKV persistence, the local data sources, the device vault, and resumable file upload                   |
| [docs/runtime/](./docs/runtime/README.md) | The session run by the app itself — the per-launch owner, the runtime's boot and what it keeps running             |
| [docs/system/](./docs/system/README.md)   | OS-level state shared with the web — theme sync and deep links                                                     |
| [docs/release/](./docs/release/README.md) | Store builds, the launch-time update check, and running against a local web dev server                             |

Those are the detail, and this README is the map.

## How to verify

```bash
npx jest --config apps/mobile/jest.config.js     # 122 spec files
npx tsc -b apps/mobile/tsconfig.json             # the app sources
```

The traps here, some of which differ from the libraries:

- **The type check does not cover the specs.** `apps/mobile/tsconfig.json` references
  `tsconfig.app.json` alone, and that project excludes every `*.test.ts(x)`. `tsconfig.spec.json`
  exists but nothing references it, so a broken fixture surfaces as `… is not a function` when jest
  runs, never as a type error.
- **CI does not type check this project.** `.github/workflows/verify.yml` names `@chatic/mobile` in
  the `typecheck` exclusion list. `lint` and `test` do cover it. Run the type check by hand and read
  the result against what the branch changed, not against zero.
- **A stale `dist` or `out-tsc` produces phantom errors** after anything moves. `rm -rf` and look
  again; `apps/mobile/tsconfig.tsbuildinfo` is worth deleting with them.
- Check the two import rules the structure depends on — both print nothing when they hold:

    ```bash
    grep -rn "from '.*webview" apps/mobile/src/app/services
    grep -rn "from '.*features" apps/mobile/src/app/services
    ```

    The third rule, that the main WebView and the sub WebView never import each other (one
    test-support path aside), is lint (`no-restricted-imports` in `eslint.config.mjs`) — see
    [docs/webview/sub-webview.md](docs/webview/sub-webview.md#the-boundary).

- **Native code is not checked by any of this.** Kotlin and Swift compile only in a real build:
  `yarn mobile:android:dev` and `yarn mobile:ios:dev`. A bridge changed on the TypeScript side alone
  passes every command above and fails on the device.
- Changing anything under `@chatic/bridge-messages` or `@chatic/bridge-*` reaches `apps/desktop` and
  `apps/web` as well. Neither is covered by this app's commands.
