# @chatic/host-mobile

**The shell side of the host capabilities in a React Native app.** When a web page inside the app
asks the host for something only the device can do — copy to the clipboard, pick a photo or a document,
read contacts, ask a permission, open the SMS composer, preview a link, follow a deep link, change the
app icon, check the store version, report a native error — a bridge handler in the app calls one of
these services ([ADR-0375](../../../docs/adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md)).
The web page asks through the bridge messages in
[`@chatic/bridge-messages`](../../foundation/bridge-messages/README.md); these services do the work.

Tags: `layer:adapter` · `platform:mobile` · `formfactor:any`.

```ts
import { ClipboardService, DeviceService, DynamicAppIconService } from '@chatic/host-mobile';
import { CUSTOM_SCHEMES, resolveDeepLink } from '@chatic/host-mobile/links';

const device = new DeviceService(logger);
const appIcon = new DynamicAppIconService(logger, keyValueStore, nativeIconSwitcher);
```

The mobile app builds every service once in `apps/mobile/src/app/services/provider.ts` and hands in
what is its own: the logger, its key-value store, and its native modules (`AppIconManager` for the
icon, `AppRestart` for the reload, Crashlytics for the previous-run crash). Crashlytics comes in from the app rather than
being imported here: the mobile app resolves its own `@react-native-firebase/crashlytics`, a different
version from the one the workspace root carries, and a library under `libs/` would load the root's
against the app's native module. An app that installs this package lists the native SDKs below in
its own `package.json` so React Native autolinks them.

| Export                                                                         | Does                                                                                                                           | Native SDK                                                                                       |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `ClipboardService(logger)`                                                     | writes text                                                                                                                    | `@react-native-clipboard/clipboard`                                                              |
| `DeviceService(logger)`                                                        | photo and camera picking, document picking, contacts, the share sheet, opening Settings                                        | `react-native-image-picker`, `@react-native-documents/picker`, `react-native-contacts`           |
| `PermissionService(logger)`                                                    | `check`, `status`, `request`                                                                                                   | `react-native-permissions`                                                                       |
| `SmsService(logger)`                                                           | opens the composer with recipients and body                                                                                    | React Native `Linking`                                                                           |
| `UnfurlService(logger)`                                                        | fetches a link's `og:` tags behind a public-host guard                                                                         | —                                                                                                |
| `VersionService(logger)`                                                       | the store's live version, cached, and opening the store page                                                                   | `react-native-device-info`                                                                       |
| `DynamicAppIconService(logger, store, switcher)`                               | lists, reads and changes the app icon, remembering the choice in `store`                                                       | the app's own icon module, as `switcher`                                                         |
| `DeepLinkManager(logger)` · `DeeplinkService(manager, logger)`                 | the cold-start URL, later URLs, and their resolution into a route or a push-tap path                                           | React Native `Linking`                                                                           |
| `BootSplashService(logger, splash)`                                            | decides when the launch splash lifts — the web's handshake, its first screen, or a load error — and tells listeners why        | the app's own splash module, as `splash`                                                         |
| `PreferenceService(logger, store)` · `ConfigKvService(logger, store)`          | the app's preferences, and `@chatic/config`'s shell lane under the `config:` prefix, on one key-value store                    | the app's MMKV store, as `store`                                                                 |
| `BootMetricsService(logger, store)` · `createNativeTelemetryRecorder(options)` | times each launch into a ring buffer of boot records, and writes native `boot` and `first_screen` traces into the upload queue | the app's MMKV store, as `store`; traces go to the backend the app registers with `@chatic/perf` |
| `NativeStorageService(logger, database, store, …)`                             | the debug panel's native storage inventory — rows and size per SQLite table, stored length per MMKV key — and the cache clear  | the app's SQLite database and MMKV store, as `database` and `store`                              |
| `PendingReportQueueService()`                                                  | error reports waiting for the web to collect them                                                                              | `react-native-mmkv`                                                                              |
| `installNativeErrorDetection(deps)` · `checkCrashOnPreviousExecution(deps)`    | queues uncaught JS errors, unhandled rejections and a crash of the previous run                                                | the app's Crashlytics and promise tracker, as `deps`                                             |
| `createAppRestart(deps)`                                                       | reloads the JS context and leaves the next one a note of why                                                                   | the app's own reload module, as `deps.reload`                                                    |

**`@chatic/host-mobile/links` loads no native SDK but `react-native-config`.** It holds the deep-link helpers
(`resolveDeepLink`, `CUSTOM_SCHEMES`, `DEEP_LINK_DOMAINS`, `isChannelRoomPath`, …) so the WebView's URL
trust check and the router can use them without pulling the picker or contacts SDKs into
their module graph. The custom scheme (`chatic` or `chatic-dev`) is read from `react-native-config`'s
`VITE_ENV`.

The link helpers and the store links come from the platform-free
[`@chatic/format`](../../foundation/format/README.md) and `@chatic/mini-app-protocol`.

**`@chatic/host-mobile/signIn` holds social sign-in: Google and Apple through their native SDKs**
(`@react-native-google-signin/google-signin`, `@invertase/react-native-apple-authentication`). It is a subpath
of its own so that importing the other services does not load either SDK. The result is `@chatic/ports`'
`SignInToken`, the same shape the shell hands the web for a provider sign-in. An app that imports this subpath
lists both SDKs in its own `package.json` so React Native autolinks them; an app that does not import it needs
neither ([ADR-0458](../../../docs/adr/0458-social-sign-in-is-a-subpath-of-host-mobile.md)).

```ts
import { OAuthService } from '@chatic/host-mobile/signIn';

const signIn = new OAuthService(logger, { googleWebClientId });
const token = await signIn.login('google'); // null when the person cancels
```

| Export                          | Does                                                                   |
| ------------------------------- | ---------------------------------------------------------------------- |
| `OAuthService(logger, options)` | configures Google sign-in once, then `login` and `logout` per provider |
| `OAuthServiceOptions`           | `googleWebClientId`, the OAuth client the id token is issued for       |

The mobile app reads the Google web client id in `apps/mobile/src/config/families.ts`.

- **`login` resolves `null` only when the person cancels** (Google's cancelled result, Apple's
  `CANCELED` code). Every genuine failure throws, so the bridge reports it as `success: false`
  (`OAUTH_LOGIN_ERROR`) instead of the cancel-shaped `result: null` that the web reads as a dismissal.
  A new provider must keep that split: a failure that returns `null` is invisible to the web.
- **Google signs out before every sign-in.**
- **Apple's sign-out is a no-op**: Apple has no session on the device to end.

## Log

**`@chatic/host-mobile/log` holds the shell's log services**: the logger every service takes, the upload
queue the web drains over the bridge, the run id and device context stamped on every entry, and the
bridge that brings pure-native lines onto the hub. It is a subpath of its own so the log SDK wiring stays
apart from the device services; the app re-exports it from `services/index.ts`.

```ts
import {
    LogService,
    LogUploadQueueService,
    MmkvLogUploadQueuePersistence,
    attachNativeLogContext,
    attachNativeLoggerBridge,
} from '@chatic/host-mobile/log';

const logger = new LogService();
const queue = new LogUploadQueueService(new MmkvLogUploadQueuePersistence(), __DEV__);
attachNativeLogContext();
queue.init();
attachNativeLoggerBridge(NativeModules.ChaticNativeLogger);
```

| Export                                                                                     | Does                                                                                                    | Native SDK                                      |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `LogService()`                                                                             | `ILogService`: the `@chatic/logger` calls plus `subscribe` on the hub                                   | —                                               |
| `LogUploadQueueService(persistence, keepDebug)`                                            | collects hub entries until the web fetches and acks them; restores them after a restart                 | —                                               |
| `MmkvLogUploadQueuePersistence()`                                                          | the queue and its last-log time in MMKV                                                                 | `react-native-mmkv`                             |
| `attachNativeLogContext()` · `readNativeLogContext()` · `setLogSessionOwnerSource(source)` | stamps the run id (`NATIVE_RUN_ID`), the device and the session owner read from `source` on every entry | `react-native-device-info`                      |
| `attachNativeLoggerBridge(nativeLogger)`                                                   | subscribes to the app's `ChaticNativeLog` events and signals `ready()`                                  | the app's own native logger module, as argument |

- **The persistence builds its own `MmkvStorage` wrapper, on the default MMKV store, instead of taking the
  app's.** The app's wrapper reports its failures through the logger, and a failed queue write that
  published a log entry would be collected, written again and fail again; this wrapper only reaches `console`.

How each service behaves where the reason is not visible in the code (permission states, the SMS URL
per platform, the unfurl guard) is in
[`apps/mobile/docs/native/device-services.md`](../../../apps/mobile/docs/native/device-services.md);
the restart note in [`apps/mobile/docs/native/`](../../../apps/mobile/docs/native/README.md); error
reports in [`apps/mobile/docs/native/logging.md`](../../../apps/mobile/docs/native/logging.md).
