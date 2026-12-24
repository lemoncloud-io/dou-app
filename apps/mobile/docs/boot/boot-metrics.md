# Boot metrics

`BootMetricsService` (`@chatic/host-mobile`, [`src/perf/BootMetricsService.ts`](../../../../libs/host/mobile/src/perf/BootMetricsService.ts)) times the app launch, from
process start to WebView interactivity, on both the native and web sides, and persists one record per
boot into an MMKV ring buffer. See also [../webview/README.md](../webview/README.md) and [../native/service.md](../native/service.md).

## Timeline

```
[Native — BootMetricsService, baseline: provider construction (≈ JS entry)]
provider-ready       DependencyProvider's synchronous init completes (MMKV, SQLite, services)
app-mount            root component tree commits
main-screen-mount    the WebView screen mounts (network starts right after)
load-start           WebView onLoadStart
load-end             WebView onLoadEnd
web-app-ready        WebAppReady bridge message received → totalMs

[Web — bootMarks, baseline: page load start (timeOrigin)]
main-start · app-render · session-initialized (router unblocked)
+ Navigation Timing (TTFB, DOMContentLoaded, load)
+ per-bundle cache-hit heuristic for /assets/ (transferSize + duration)
```

The two timelines share no clock — native `load-start` and web `0ms` (timeOrigin) are the point where
they line up for reading side by side.

## Data flow

1. Once the router unblocks, the web waits 3 seconds (to let late resource entries land) and sends one
   `SendBootMetrics` snapshot (`reportBootMetrics.ts`; skipped when running standalone in a browser).
2. Native's `usePerfHandler` receives it and calls `BootMetricsService.attachWebMetrics()`.
3. The record finalizes once both the `web-app-ready` mark and the web snapshot have arrived; if the
   snapshot has not landed within 5 seconds of `web-app-ready`, the record finalizes anyway with
   `web: null`.
4. The record is prepended to MMKV key `bootMetrics.records`, capped at the newest **50**.

## The Firebase `boot` trace

The same span is also recorded as a Firebase Performance trace named `boot`, through
[`@chatic/perf`](../../../../libs/foundation/perf/README.md). This is what the 1.5-second target (judged at p95)
is watched on.

- **It opens in the constructor, with the baseline.** Firebase times the trace itself, so its duration
  covers the same span as `totalMs`. The Firebase backend is configured in `DependencyProvider`
  immediately before this service is constructed. A trace is recorded on the backend configured when
  it starts, so the order matters.
- **It stops at `web-app-ready`, not when the record finalizes.** Finalizing can wait five more
  seconds for the web snapshot, and Firebase would count that wait as boot.
- **It carries each reached milestone as a metric** (`provider_ready`, `app_mount`, and so on, since
  Firebase metric names allow no dashes). It also carries `boot_type` = `cold` / `reload` / `restart`. The target
  is the cold number. A reload re-baselines on a content-process crash, and it happens most on
  memory-pressured devices, so the two must be told apart before the tail is read. Its log-pipeline
  copy (not Firebase's) also carries `session_owner` — `web` or `native`, the owner the page actually
  runs on this launch (`settledSessionOwner`): a launch set to the app's runtime that could not start
  it counts as `web`.
- **A session that never reaches `web-app-ready` leaves its trace unstopped.** Firebase does not
  record it. It is still persisted in the ring buffer above, because an aborted boot is worth keeping
  on the device, but it is not a sample of how long boot takes.
- **Every run is recorded.** The log-pipeline metric this replaced was sampled one run in ten,
  because it competed with diagnostic logs for the upload queue. Firebase traces do not.
- **The same trace also goes to the log pipeline**, as a `perf.boot` statistics entry in this app's
  upload queue (and `first_screen` as a `perf.first_screen` sample). Native code does not read the
  sampling policy, so the entry is written unjudged; the web judges it by its run id when it draws it
  for upload, and an unsampled run's entry is let go unsent. With the default policy that is every run.

The `Boot record persisted (…)` log line is unchanged. It is a sentence for whoever scans the log
monitor, and the trace does not replace it.

## The Firebase `first_screen` sample

`boot` ends at WebAppReady, which is the web saying it has started, not that anything is painted.
What a person waits for is the launch splash lifting onto a real screen (the reveal, see
`@chatic/host-mobile`'s `BootSplashService`). `BootMetricsService.recordReveal` records that moment as a `first_screen`
sample: `value_ms` from the same baseline as `boot`, and `web_app_ready` beside it when the session
reached it, so the stretch between the two — the web rendering its first route — is one subtraction.

- **A sample, not a later stop of `boot`.** The 1.5s target is defined on `boot`'s stop at
  WebAppReady. Moving that stop would change what an existing alert measures.
- **Attributes:** `boot_type` (`cold` / `reload` / `restart`, as on `boot`), `session_owner` on the log
  pipeline only (as on `boot`) and `reveal`, the signal that lifted
  the splash: `first-screen` (the web's `FirstScreenReady`), `handshake` (a web build that holds
  nothing, revealed on WebAppReady) or `load-error`. Read the launch on `first-screen`; the other two
  are fallbacks.
- **Once per session.** Android re-arms the splash on a warm start and reveals it again; that is not
  a launch. A content-process reload is a new session and records its own, with `boot_type` `reload`.
- **The provider wires it.** `DependencyProvider` subscribes `recordReveal` to the boot splash
  service's reveals. It ships with an app build, not with a web deploy.

## Boot types

| Type      | Meaning                                                                                                                                                                                                                                                                                                                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cold`    | a boot from process start                                                                                                                                                                                                                                                                                                                                                                          |
| `reload`  | the WebView's content process (iOS) or render process (Android) died and `reload()` restarted it — effectively a re-boot. `useWebViewCrashRecovery` starts a fresh session, first finalizing whatever the aborted session had recorded                                                                                                                                                             |
| `restart` | the app started its JS context over itself (`services/appRestart`) — after a session its runtime held ended, or after the owner switch. The provider and its metrics start over with the context, so the first session would read as `cold`; `MainScreen` marks it (`markRestart`) when it finds the restart note. Not a launch anyone tapped, and warm, so admin-v2's start-up goal leaves it out |

A foreground resume is a separate record: `useResumeOverlay` calls `recordForegroundResume()` with the
time from `active` until the overlay clears — either `DismissResumeOverlay` from the web or, on iOS
only, a 1.5-second cap if that message never comes (the flash this overlay hides does not occur on
Android).

## Reading the records

There is no native debug UI any more (removed under ADR-0080); the boot timeline is read from the web
debug panel instead:

- **Boot** screen (`apps/web/.../debug/overlay/screens/BootScreen.tsx`) — the _current_ web session's
  live timeline: navigation timing, paint vitals (FCP/LCP), and which `/assets/` bundles served from
  cache, polled once a second.
- **Boot Records** screen (`.../BootRecordsScreen.tsx`) — the persisted history the native side
  recorded, one row per finalized boot, fetched over the bridge (`FetchBootRecords`) and clearable
  (`ClearBootRecords`). This is the only place the native milestones and the matching web snapshot are
  shown together.

The two answer different questions: Boot is "how is this session doing right now"; Boot Records is
"how did the last N launches go".

## Opening the debug panel in PROD (one unlock)

The boot timeline is meant to be read on a PROD build, since that is where the problem it measures
actually reproduces:

1. Ten taps on the app version in the web My Page unlock web debug mode.
2. The web's `useDebugMode` sends `SetDebugMode` over the bridge; native persists it in
   `debugSettingsStore.debugModeEnabled` and re-injects `window.CHATIC_APP_DEBUG_MODE` on every load,
   so the flag survives an app restart and unlocks the web debug panel again without a second unlock.
3. Disabling debug mode from the web (`SetDebugMode: { enabled: false }`) locks it again.

Screens whose only job is to drive a native command (`requiresShell: true` in the debug panel's
catalog) render a "no shell" message instead of failing silently when opened outside the app — Boot
and Boot Records both work from a device build; only Boot Records needs the native bridge.

## Notes

- The boot path only does synchronous, minimal work (recording a timestamp); persisting and reporting
  happen asynchronously once the record finalizes.
- A milestone key is recorded only once per session — an SPA navigation re-firing a load event is
  ignored.
- WKWebView can report `transferSize: 0` for Resource Timing entries even on a real network fetch, so
  the cache heuristic also checks `decodedBodySize` and a `duration < 30ms` fallback — worth
  double-checking against a real device.
