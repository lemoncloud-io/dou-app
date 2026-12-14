# Boot splash

The launch splash is the **only** screen in the product that shows the logo, and it stays on screen
until the web has painted its first real screen. Everything else that covers the WebView — the web's
own boot cover, the resume overlay, the crash-reload cover — is the theme background and nothing
more.

This replaced a chain of four logo screens (OS launch screen → RN overlay → web `#splash` → web
`LoadingFallback`) with blank frames between them, which users saw as the same screen blinking twice
on every cold start. The rule that came out of it: a cover is only ever lifted onto something that
has already painted, and only one layer ever draws the logo, so there is nothing to line up pixel for
pixel between layers.

## What the user sees

| Entry                                      | Sequence                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------- |
| Cold start                                 | launch splash (logo) → first screen                                                 |
| Android warm start (Activity recreated)    | launch splash (logo) → first screen                                                 |
| Activity recreated with no system splash   | background → first screen (the hold blocks drawing; nothing to show but the window) |
| Boot slower than the native cap (5s)       | launch splash → web cover (background; dots after 1s) → first screen                |
| Cold start from a deep link or push tap    | launch splash → the target screen (home is never shown)                             |
| Back → foreground (iOS)                    | `ResumeOverlay` (background) → screen                                               |
| Back → foreground (Android)                | nothing covers it — Android does not flash                                          |
| WebView content process died               | `ResumeOverlay` (background) → first screen                                         |
| …and kept dying, or the page never came up | retry view ("Try again" remounts the WebView)                                       |
| WebView remount (debug reload, custom zip) | web cover (background) → first screen                                               |
| Plain browser                              | web cover (background) → first screen                                               |

## The handoff

```mermaid
sequenceDiagram
    participant N as Native splash
    participant RN as RN shell
    participant W as Web (index.html cover)
    N->>N: shown by the OS, then held (Android keep-on-screen, iOS overlay)
    RN->>W: WebView loads; #splash cover paints (theme background)
    W->>RN: WebAppReady { holdsBootSplash: true }
    Note over W: router mounts, holds clear, two frames pass
    W->>W: remove #splash
    W->>RN: FirstScreenReady
    RN->>N: BootSplash.hide — iOS fades 200ms, Android uses the system's exit
```

**Native holds, web releases.** `BootSplashService.onFirstScreenReady` calls `BootSplashBridge.hide`,
which releases the Android `setKeepOnScreenCondition` hold (`BootSplashState`) or fades out the iOS
overlay (`BootSplashOverlay`). The web decides when, because only the web knows when it has drawn a
screen; see `apps/web/docs/shell/boot-cover.md` for what "first screen" means there.

**Android sets no exit animation, on purpose.** `setOnExitAnimationListener` makes the system hand
its starting window over to the Activity as a copy, and on a busy start that handover times out
(`Activity transferring splash screen timeout` in logcat): the system then removes its splash with
its own animation — grey, then black — and the copy appears after it, so the splash showed twice.
Without a listener there is no handover; the system keeps its own splash until the hold is released
and removes it with its default exit. `hide`'s `fade` argument is honoured on iOS only.

**Version skew is negotiated, not assumed.** A web build that sends `FirstScreenReady` says so in the
handshake (`WebAppReady.holdsBootSplash`). Without that flag, `BootSplashService.onWebAppReady` lifts
the splash on the handshake itself — an older web build would otherwise sit under the splash until
the cap on every launch. A newer web on an older app gets `NOT_FOUND` for its `FirstScreenReady`
post, which nothing waits on.

**Every exit is capped.** Native lifts its own splash 5s after it was shown (per Activity on
Android, per launch on iOS) so a dead JS runtime cannot strand the user on the logo; the web lifts its
cover after 10s. A page load error and the deep-link error view reveal at once (`onLoadFailed`), so a
failure is never hidden behind a splash.

**Nothing raises an OS prompt under the splash.** The web asks for the FCM token as soon as it is
authenticated, which is mid-boot. `NotificationService.requestPermission` waits for the reveal
(`bootSplashService.whenRevealed`, capped at 5s) whenever a prompt would actually show: on Android a
permission activity opened over the held splash played its window transition onto the app's undrawn
window — black for over a second, then the splash a second time. An already-decided permission is
not delayed.

**The hold is per Activity, not per process.** On an Android warm start the JS runtime survives while
the Activity is recreated and the splash is shown again. `BootSplashState.arm()` runs in every
`onCreate`, and `BootSplashService` forwards every reveal instead of remembering one — a remembered
"already hidden" would leave the second splash up until its cap.

**The first reveal of a boot is also a measurement.** `DependencyProvider` subscribes
`BootMetricsService.recordReveal` to the reveals, which records the `first_screen` sample once per
boot session — see [boot-metrics.md](./boot-metrics.md#the-firebase-first_screen-sample). A warm
start's second reveal records nothing.

## The crash-reload cover

When the WebView's content process dies (`onContentProcessDidTerminate` / `onRenderProcessGone`)
the page reloads into a full web boot with no launch splash available — both platforms only show one
at launch. `AppWebView` calls `useResumeOverlay().coverReload()`, and the cover lifts on the same
reveal (`bootSplashService.subscribe`) or after `RELOAD_COVER_CAP_MS`. It shares `ResumeOverlay` with
the iOS resume cover; the two causes are separate flags, so one clearing does not lift the other.

### A tap the dead page swallowed

iOS reclaims the content process of a backgrounded page and reports it when the app runs again. A
notification tap or a deep link that brings the app back then meets a page that is gone, in one of two
orders, and either way the reload used to boot to home with the tap lost. Production logs from
0.32.5–0.32.6 showed the first order on about one tap in fourteen; a simulator whose page was killed
while the app sat in the background shows the second.

- **The tap first.** The tap's `OnNavigate` goes into the dead page, and the termination arrives a few
  milliseconds later (1–27 ms in those logs). The crash reload re-sends the last `OnNavigate` that
  `useDeepLinkNavigation` sent if that was less than `NAVIGATION_REPLAY_WINDOW_MS` (10s) ago.
- **The termination first.** The reload has started but the new page cannot hear yet. The crash reload
  calls `AppBridgeHost.beginPageReload()`, and `useDeepLinkNavigation` sends through
  `pushEventAcrossReload`, which holds the navigation while a reload is under way.

Both go through `pushEventToNextPage`, which holds the event until the reloaded page sends its first
readiness message, so the page receives the tap the way a cold start does, through the web's
pending-navigation store (`prepareBridgeForReload` does the crash-reload half). Only navigation is held,
and only the latest one: the dead page's runtime subscriptions keep emitting until the new page's hello
ends them, and buffering those would replay a stale stream into the new page.

The replay is limited to a navigation that went into the page that died:

- The remembered navigation is forgotten when the app goes to the background. A tap sent before then
  reached a live page, and the tap that wakes the app is always sent after it.
- A page that died before it was ready still has the tap in the boot buffer, so nothing is replayed.
- Neither path carries a room-open `perfTrace`, because the room-open it would measure now includes a
  whole reload.

### When reloading stops

Reloading is the right answer to one death — the OS reclaiming a backgrounded page is ordinary — and
the wrong one to a page that dies every time it loads. `useWebViewCrashRecovery` owns both callbacks
and stops in two cases, replacing the WebView with the retry view (`WebViewErrorView`, `kind="crash"`,
whose message does not blame the network):

- **Crash loop.** `CRASH_LOOP_LIMIT` (3) terminations inside `CRASH_LOOP_WINDOW_MS` (60s). The first
  two are reloaded; the third is not. A first screen in between does not reset the count: the case
  that prompted this booted, reported its first screen, and died a moment later.
- **No first screen.** A page that has not reported a first screen (or, from an older web build,
  the handshake) within `FIRST_SCREEN_CAP_MS` (30s) — on every mount, and again after every crash
  reload. WebKit does not report every death: on an iOS simulator a content process that died while
  launching produced no `onContentProcessDidTerminate` at all, once for the process launched by a
  reload (the cover lifted at its cap onto the dead page's last frame, a loading spinner) and once
  for a fresh mount after "Try again" (a blank screen). The web lifts its own cover and reports at
  its 10s cap once its script runs, so the remaining 20s is for the page and its bundle to arrive.
  Only foreground time counts: a page loading while the app is in the background cannot paint, so
  the wait pauses there and starts over on return.

On Android the reload itself is suspect: Android documents that a WebView whose render process is
gone cannot be reused, so `reload()` is not expected to bring it back, and the first-screen rule is
what hands it to the retry — about 30s of a dead view rather than one that never recovers.
Recovering there by remounting instead needs the count and the watchdog to outlive the remount, and
has not been done.

"Try again" remounts the WebView by key (the same path a failed page load uses), so the retry gets a
new WebView and a new content process, and a fresh count. Every termination still goes into the
pending-report queue as `webview-crash`, and giving up adds one more entry naming the reason, so the
next page that boots relays both. Giving up also lifts the launch splash (`onLoadFailed`), which is
still up when the page died before its first screen.

## Theme

The splash background is `#FFFFFF` / `#121212` with a night variant on both platforms. Which variant
the **first** frame uses is not ours to choose: the OS draws the launch screen from a cached snapshot
before any app code runs, in the OS appearance. So for an OS-light, app-dark user:

| Platform     | First frame | Rest of the splash                                      |
| ------------ | ----------- | ------------------------------------------------------- |
| Android 12+  | app theme   | app theme — `UiModeManager.setApplicationNightMode`     |
| Android ≤ 11 | OS theme    | OS theme (the starting window cannot be re-themed)      |
| iOS          | OS theme    | app theme — `overrideUserInterfaceStyle` on the overlay |

`App.tsx` sends `themeStore`'s mode through `BootSplashBridge.setStartupTheme` on every start and
change, which is what the next launch reads. On iOS the override is set on the overlay view only:
setting it on the window would change what React Native's `useColorScheme` reports, and `'system'`
is resolved from that value. On Android `setApplicationNightMode` does change the app's
configuration, which is safe here because `android:configChanges` includes `uiMode` (no Activity
recreate) and `'system'` maps to `MODE_NIGHT_AUTO`, the OS scheme again.

The remaining colour switch is faded (200ms, iOS) rather than cut, which is as far as the platform lets
this go — every iOS app with an in-app theme has the same first frame.

## Code

| Piece                 | Location                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------- |
| JS bridge             | [`bridge/BootSplashBridge.ts`](../../src/app/bridge/BootSplashBridge.ts)                             |
| Reveal decisions      | [`services/bootSplash/`](../../src/app/services/bootSplash/)                                         |
| `FirstScreenReady`    | [`webview/hooks/bootSplashHandlers.ts`](../../src/app/webview/hooks/bootSplashHandlers.ts)           |
| Crash-reload cover    | [`webview/hooks/useResumeOverlay.ts`](../../src/app/webview/hooks/useResumeOverlay.ts)               |
| Crash reload, give-up | [`webview/hooks/useWebViewCrashRecovery.ts`](../../src/app/webview/hooks/useWebViewCrashRecovery.ts) |
| Android hold and exit | `android/.../MainActivity.kt`, `splash/BootSplashState.kt`, `module/BootSplashModule.kt`             |
| Android assets        | `res/drawable/splash_icon.xml`, `res/drawable-*dpi/splash_logo.png`, `values(-night)/`               |
| iOS hold and exit     | `ios/Bridges/BootSplashOverlay.swift`, `BootSplashModule.swift`/`.m`, `AppDelegate.swift`            |
| iOS assets            | `LaunchScreen.storyboard`, `BootSplashLogo-f09e2a`, `BootSplashBackground-f09e2a`                    |

The logo is `assets/src/logo/logo.png` (1115×983) drawn at 96×85 pt/dp, centred on the full window.
The splash PNGs are generated from it; regenerate them when the logo changes. On Android the icon
drawable is **not** declared at that size: the system lays the icon out in a 108dp box (the
adaptive-icon convention) and scales the box by 192/108 into the visible icon area, so
`splash_icon.xml` declares the logo at 54×48dp to land at 96×85dp. Declared at 96×85 it measured
about 170dp on screen.

## How to verify

```bash
yarn nx test @chatic/mobile && yarn nx test web
```

Unit tests cover the reveal rules (`BootSplashService.test.ts`), the handler, the crash-reload cover
(`useResumeOverlay.test.ts`), when reloading stops (`useWebViewCrashRecovery.test.ts`, and the
retry view in `MainScreen.test.tsx`) and the web side (`apps/web/src/app/runtime/bootSplash.test.ts`). The
handoff itself is only visible on a device: record the boot (`xcrun simctl io <udid> recordVideo`,
`adb shell screenrecord`) and step through the frames — no frame without the logo before the first
screen, and no frame where the logo moves. Do it for cold, Android warm (Developer options → "Don't
keep activities"), deep-link cold start, OS-light/app-dark, and a killed WebView process. On iOS the
simulator caches the launch screen: erase the simulator after changing the storyboard or its assets.
