# ADR-0430: The page draws the iOS back swipe

> Status: Superseded by [ADR-0431](./0431-wkwebview-keeps-the-ios-back-swipe.md) · Decided: 2026-12-15 · Scope: `apps/mobile/src/app/webview/` · `apps/web/src/app/navigation/` ·
> `libs/contracts/ports` · `libs/host/web/mobile-shell` · `libs/runtime/adapters/hybrid-web`

## Context

On iOS the back swipe was WKWebView's own (`allowsBackForwardNavigationGestures`). The page heard of it
only as a `popstate` once the swipe ended. Two faults came from it, both inside WebKit's swipe controller:

- In dark mode the swipe sometimes slid a white screen. WebKit slides a snapshot it took when the screen
  was left; an entry with no snapshot gets a hard-coded white placeholder. It records no snapshot while an
  earlier swipe's snapshot is still on screen, and it can fail to take one.
- After the swipe the old picture stayed over the page for up to 3 seconds. WebKit removes the snapshot
  once the page's render tree is half the size it had when it was left, or when a 3-second watchdog fires.
  A chat room left with a long history loaded comes back with one page of messages, so the watchdog decided.

WebKit has no public API for the placeholder colour or for when the snapshot is removed.

## Decision

1. **The phone app turns WKWebView's swipe off on iOS** and declares `backSwipe: 'browser'` in
   `CHATIC_APP_CAPABILITIES`, now version 5. Android declares `'shell'`: its system back stays the app's.
2. **The page learns it through the app shell port.** `ShellBackGesture.edgeSwipe` says who draws the
   swipe. A declaration older than version 5 reads as `'shell'`: those builds still swipe natively, so the
   page leaves the edge alone and the two never run together.
3. **The page's swipe moves the whole screen with the finger** and, past 35% of the width or on a flick,
   goes back with the same View Transition as the back arrow, shortened to the distance left. The
   transition captures the screen where the finger left it, so the slide continues from there.

## Consequences

- No snapshot is involved, so the swipe cannot show white or hold a stale screen.
- During the drag the area the screen uncovers is the theme's background, not a preview of the previous
  screen, which the page does not have.
- A new build on an old web loses the edge swipe until the web is deployed; the web ships first.
- Mini app pages (`SubWebView`) keep WKWebView's swipe: their history is their own.

## Alternatives

- **Keep the native swipe and paint the gap.** Rejected: the placeholder and the snapshot are private to
  WebKit.
- **Scrub a View Transition with the finger, with the previous screen live underneath.** Rejected for now:
  cancelling means going forward again after the history has moved, which remounts the screen being kept
  and loses its state.
- **Make every screen come back at least half as large.** Rejected: it ties every list's paging to a WebKit
  heuristic, and an entry with no snapshot would still be white.
