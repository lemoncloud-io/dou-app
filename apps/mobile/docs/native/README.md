# native-module — the three-way parity contract

A native capability the WebView cannot reach on its own — OS permissions, background execution, or
a value only the native side ever observes — is a TypeScript wrapper under `bridge/`, a Kotlin
implementation under `android/`, and a Swift/Obj-C one under `ios/`. Shipping two of the three leaves
one platform failing at runtime with no type error, since `NativeModules.<Name>` resolves to
`undefined` rather than a compile failure.

## Layout

| Layer                        | Path                                                            |
| ---------------------------- | --------------------------------------------------------------- |
| TypeScript wrapper           | [`src/app/bridge/*Bridge.ts`](../../src/app/bridge/) — 16 files |
| Android package + module     | `android/app/src/main/java/io/chatic/dou/bridge`, `.../module`  |
| Android push delivery        | `android/app/src/main/java/io/chatic/dou/push`                  |
| Android file transfer        | `android/app/src/main/java/io/chatic/dou/transfer`              |
| Android share provider       | `android/app/src/main/java/io/chatic/dou/media`                 |
| iOS bridge                   | [`ios/Bridges`](../../ios/Bridges)                              |
| iOS app/scene delegate setup | `ios/Chatic/AppDelegate.swift`                                  |

## Responsibilities

This layer normalizes a native call or event into a plain TypeScript surface — a `Promise` that
resolves or rejects, or an emitter a service subscribes to. It does not decide _when_ to call native
code or what to do with the result; that is a service's job (see [service.md](./service.md)). A
bridge file also owns the platform branch: `Platform.OS !== 'android'` guards inside
`BadgeSyncBridge.setBase` and `SystemBarsBridge`/`BackNavigationBridge`, so a caller never has to
know which platform implements a given capability.

## The shared contract

Seventeen TypeScript wrappers — sixteen in `bridge/`, and the sub WebView's frame check in
`subWebView/` — one native counterpart per platform where the feature exists on that
platform:

| Feature            | TypeScript                                      | Android                                                                                                                                                                  | iOS                                                                                                                                                            |
| ------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File transfer      | `TransferManagerBridge.ts`                      | `transfer/` — `TransferManagerModule.kt`, `TransferService.kt`, `TransferRegistry.kt`, `core/`                                                                           | `Transfer/` — `TransferManager.swift`, `TransferManager.m`, `TransferSessionOwner.swift`, `Core/` — see [file-transfer.md](./file-transfer.md)                 |
| Media export       | `MediaExportBridge.ts`                          | `MediaExportModule.kt`, `media/ShareFileProvider.kt`                                                                                                                     | `MediaExport/` — `MediaExport.swift`, `MediaExport.m` — see [media-export.md](./media-export.md)                                                               |
| Attachment picker  | `AttachmentPickerBridge.ts`                     | `AttachmentPickerModule.kt`, `attach/PickedCopies.kt` — the pickers, the copies into `attach-pick`, the video check and poster, a received video's frame                 | `AttachmentPicker/` — PHPicker, the documents picker, the conversion and poster, a received video's frame — see [attachment-picker.md](./attachment-picker.md) |
| Audio recorder     | `AudioRecorderBridge.ts`                        | `record/` — `AudioRecorderModule.kt`, `AudioRecorderPackage.kt`, `core/` — `MediaRecorder`, into `attach-pick`                                                           | `AudioRecorder/` — `AudioRecorder.swift`, `AudioRecorder.m`, `Core/` — `AVAudioRecorder` — see [audio-recording.md](./audio-recording.md)                      |
| Share intake       | `ShareIntakeBridge.ts`                          | `ShareIntakeModule.kt`, `share/` — the `ACTION_SEND` intake on `MainActivity`, copies into `attach-pick`                                                                 | `ShareIntake/` (host) and the `ChaticShareExtension` target — see [share-intake.md](./share-intake.md)                                                         |
| Photo library      | `PhotoLibraryBridge.ts`                         | `PhotoLibraryModule.kt`, `photo/core/` — MediaStore                                                                                                                      | `PhotoLibrary/` — `PhotoLibrary.swift`, `PhotoLibrary.m`, `Core/` — see [photo-library.md](./photo-library.md)                                                 |
| File               | `FileManagerBridge.ts`                          | `FileManagerModule.kt`                                                                                                                                                   | `FileManager.m`                                                                                                                                                |
| App icon           | `AppIconBridge.ts`                              | `AppIconManagerModule.kt`, `LauncherAliases.kt` — one `activity-alias` per icon                                                                                          | `AppIconManager.m` — see [app-icons.md](./app-icons.md)                                                                                                        |
| Boot splash        | `BootSplashBridge.ts`                           | `BootSplashModule.kt` (+ `splash/BootSplashState.kt`, held in `MainActivity.kt`)                                                                                         | `BootSplashModule.swift`/`.m`, `BootSplashOverlay.swift` — see [../boot/boot-splash.md](../boot/boot-splash.md)                                                |
| System bars        | `SystemBarsBridge.ts`                           | `SystemBarsModule.kt`                                                                                                                                                    | no-op — `Platform.OS !== 'android'` short-circuits                                                                                                             |
| Back navigation    | `BackNavigationBridge.ts`                       | `BackNavigationModule.kt`, `BackNavigationHandler.kt`                                                                                                                    | no-op — same guard; on iOS WKWebView's own edge swipe goes back                                                                                                |
| Push marks         | `PushMarksBridge.ts`                            | `PushMarksModule.kt` (+ `PushMarkStore.kt`)                                                                                                                              | `PushMarksModule.m`                                                                                                                                            |
| Badge sync         | `BadgeSyncBridge.ts`                            | `BadgeSyncModule.kt`, `push/BadgeStore.kt`                                                                                                                               | none — base captured natively in `AppDelegate` from the live icon badge, not reachable from JS                                                                 |
| Shared language    | `SharedLanguageBridge.ts`                       | `SharedLanguageModule.kt`, `push/LanguagePreferenceStore.kt`                                                                                                             | `SharedLanguageModule.m` — see [../system/language.md](../system/language.md)                                                                                  |
| Haptic             | `HapticBridge.ts`                               | `HapticModule.kt` — `performHapticFeedback` on the window, no VIBRATE permission; outcomes are `CONFIRM`/`REJECT` on Android 11+, `LONG_PRESS` for warning and before 11 | `HapticModule.m` — `UISelectionFeedbackGenerator` / light `UIImpactFeedbackGenerator` / `UINotificationFeedbackGenerator` for success, warning, error          |
| App restart        | `AppRestartBridge.ts`                           | `AppRestartModule.kt` — the React host's `reload`                                                                                                                        | `AppRestartModule.m` — `RCTTriggerReloadCommandListeners`                                                                                                      |
| Settings page      | none — `DeviceService` in `@chatic/host-mobile` | `AppSettingsModule.kt`, `SettingsPage.kt` — clears the Settings task first                                                                                               | none — iOS opens the app's page itself                                                                                                                         |
| Sub WebView frames | `subWebView/subWebViewFrameOrigin.ts`           | `SubWebViewFramesModule.kt` — a constant, `WebViewFeature.WEB_MESSAGE_LISTENER`; see [../webview/sub-webview.md](../webview/sub-webview.md)                              | none — the JS answers yes on iOS, which reports each message's own frame                                                                                       |
| Push delivery      | none                                            | `push/ChaticFirebaseMessagingService.kt`                                                                                                                                 | `AppDelegate.swift` forwards APNs callbacks to `RNCPushNotificationIOS`                                                                                        |

`TriggerHaptic` is answered only when it is asked as a request. The web sends its first haptic that
way, to tell this shell from one built before the message (which answers `NOT_FOUND`), and every
later one as a post with no `refId`; the handler plays those and returns nothing, so no reply crosses
back on the UI thread mid-gesture. A kind this build does not know is refused with `INVALID_KIND`
when a reply is owed and dropped silently otherwise. A build whose JS has the handler but whose
native side predates the `Haptic` module answers success and plays nothing — `HapticBridge` is
silent rather than warning, because it is asked on every swipe and pull.

`AppRestartBridge.reload` starts the JS context over in every build: the bundle runs again, every JS
module starts empty and the React tree — the WebViews with it — is mounted anew, while the process and
what the native modules keep on disk stay. `DevSettings.reload` does the same only in a debug build. The
module answers before it reloads, since the context that asked does not survive the reload. Nothing calls
it directly: `services/appRestart` leaves the next context a note of why it began (see
[../runtime/README.md](../runtime/README.md#when-a-session-ends)).

`AppSettings.open` shows the app's notification page or its app page. Android keeps the Settings pages a
person left open, and asking again for the page that task began with only brings the task forward, with
whatever was last on top. So the module clears that task and opens the page anew. `DeviceService` goes
back to `react-native-permissions` and `Linking` when the module is missing or fails.

`PushMarksBridge.drain()` is a read-once call: it reads every pending mark recorded by a background
chat push (Android's FCM service, iOS's Notification Service Extension) and clears native storage in
the same call. It is consumed by `useFcmHandler`, one of the webview handlers, rather than by a
service — the mark data has no processing beyond forwarding it to the web.

One native module falls outside this table: `NativeLoggerModule` (Android and iOS) is an
event-emitter the native side pushes logs through, wired directly in
[`@chatic/host-mobile/log`'s `nativeLoggerBridge.ts`](../../../../libs/host/mobile/src/log/native/nativeLoggerBridge.ts)
rather than as a `bridge/*Bridge.ts` command wrapper — there is nothing for JS to call, only a
`ChaticNativeLog` event to subscribe to.

## Usage

### Adding a native capability

1. Define the request/response shape the wrapper exposes (an interface in the same file is enough;
   this is not the WebView message contract — that lives in `@chatic/bridge-messages` and is a separate
   step, described in [service.md](./service.md)).
2. Implement the Kotlin module and register its package under `android/app/src/main/java/io/chatic/dou/`.
3. Implement the Swift or Objective-C counterpart under `ios/Bridges/` and register it with RN's
   bridge export macros.
4. Write the TypeScript wrapper in `src/app/bridge/`, guard the platform that lacks an
   implementation, and warn rather than throw when `NativeModules.<Name>` is `undefined` — a missing
   module should degrade, not crash a screen that never needed it.
5. Add both platforms in the same change. A one-platform bridge is the failure mode this contract
   exists to catch.

### What not to do

- Do not call `NativeModules.<Name>` outside `bridge/`. Every wrapper already guards the missing-module
  case; a second call site has to repeat that guard or crash on an old install.
- Do not let a bridge decide business logic (retry policy, when to persist, what counts as
  "authoritative"). That belongs to the service that calls it — `BadgeSyncBridge` only carries the
  count across the boundary, it does not decide when to sync it.
- Do not assume feature parity. `SystemBarsBridge` and `BackNavigationBridge` are Android-only by
  platform behaviour (iOS has no equivalent system chrome to hide, and no back button to intercept);
  document the asymmetry in the wrapper's own comment, as both already do, rather than leaving a
  silent no-op unexplained.

## Notes for implementers and tests

- A `console.warn` on a missing module is the intended failure mode for a build where native code has
  not been recompiled yet — it lets JS-only changes still pass `yarn mobile:test` without a native
  build. It is not a substitute for shipping both platforms.
- None of this is checked by `tsc` or `jest`. Kotlin and Swift only compile inside a real build
  (`yarn mobile:android:dev`, `yarn mobile:ios:dev`); a bridge that references a method neither native
  side implements passes every JS-side command and fails only on device.
- `BadgeSyncBridge.getBase()` returning `null` versus `0` is deliberate (ADR-0099) — `0` is a valid
  badge count, so treating "unknown" and "zero" as the same value would let a caller apply a base that
  was never actually read.

## Further reading

- [service.md](./service.md) — the layer that calls these wrappers and owns the behaviour around them.
- [file-transfer.md](./file-transfer.md) and [media-export.md](./media-export.md) — downloading a file
  and handing it to the photo library, the share sheet, the preview or the device's downloads.
- [attachment-picker.md](./attachment-picker.md) — picking a chat's videos and documents, the copies
  the shell keeps for their upload, preparing a video to send, and the first frame of a received one.
- [audio-recording.md](./audio-recording.md) — the voice-message recorder: the OS recorder into
  `attach-pick`, its limit and interruptions, the microphone permission and the iOS audio session.
- [share-intake.md](./share-intake.md) — what another app shares to Dou through the OS share sheet,
  copied into `attach-pick` and handed to the web's share page by id.
- [photo-library.md](./photo-library.md) — the in-app photo picker's library reads (photos and videos),
  PhotoKit and MediaStore, and keeping a picked video for its upload.
- [logging.md](./logging.md) — the log hub and its three listeners, the upload queue, Crashlytics, the
  reports the shell queues for the web to relay, and native performance traces.
- [device-services.md](./device-services.md) — the rules behind the permission, sign-in, SMS,
  link-preview and in-app purchase services.
- [app-icons.md](./app-icons.md) — the icons a user can pick, generated from one logo master, how
  switching keeps exactly one launcher entry on Android, and how Android push banners follow the
  active icon.
- [../push/badge.md](../push/badge.md) — the badge-count flow `BadgeSyncBridge` and `PushMarksBridge` both feed.
- [../push/README.md](../push/README.md) — the push-delivery path with no TypeScript wrapper of its own.
