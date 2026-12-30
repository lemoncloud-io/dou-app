# boot — what runs before the first pixel

Boot in this shell is serial: the WebView is the entire product surface, so every native step ahead
of WebView instantiation is time the user spends on a blank screen. This category owns **what is
allowed on that critical path, and how the cost is measured on-device.**

A document belongs here if it is about work happening _before_ the WebView is interactive. Once the
WebView is loading, the subject moves to [../webview/README.md](../webview/README.md); the services
that boot constructs are described in [../native/service.md](../native/service.md).

| Document                                       | Owns                                                                                                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [boot-optimization.md](./boot-optimization.md) | The critical path, what is deferred and why, and the rules that keep new work off it                                                   |
| [boot-metrics.md](./boot-metrics.md)           | `BootMetricsService` — the timeline marks, the MMKV ring buffer, the Firebase `boot` / `first_screen` traces, and how to read a record |
| [boot-splash.md](./boot-splash.md)             | What covers the screen until the first web screen paints — the held launch splash, the web handoff, the crash-reload cover             |

The first two are a pair: `boot-optimization.md` states the budget, `boot-metrics.md` is how you find
out whether you are still inside it. `boot-splash.md` is what the user is looking at meanwhile.

## Reopened after Android ended the process

Android ends a backgrounded app to reclaim memory, then hands `MainActivity` its saved state when the person comes
back. That state names the `react-native-screens` fragments behind every native-stack screen, and the library throws
if one is rebuilt from it: React renders those screens again itself. So `MainActivity.onCreate` sets
`RNScreensFragmentFactory` on the fragment manager **before** `super.onCreate`, which is where the restore happens;
the factory puts a self-removing placeholder in place of each saved screen. Set after `super.onCreate`, or not at
all, the app crashes on that reopen and starts normally on the next one, because the crash discards the state.

The saved state itself still goes to `super.onCreate`, so any other fragment keeps its own.

To check it on an emulator: wait for the first screen, go Home, `adb shell am kill io.chatic.dou.dev`, and reopen from
Recents. `am kill` keeps the saved state; `am force-stop` and swiping the app away discard it, so neither reproduces this.
