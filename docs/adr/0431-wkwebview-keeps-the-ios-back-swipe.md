# ADR-0431: WKWebView keeps the iOS back swipe, and the page fills the screen it returns to

> Status: Accepted · Decided: 2026-12-16 · Supersedes: [ADR-0430](./0430-the-page-draws-the-ios-back-swipe.md) ·
> Scope: `apps/mobile/src/app/webview/` · `apps/web/src/app/navigation/`

## Context

ADR-0430 turned WKWebView's swipe off and had the page draw one, to get rid of two faults: a white screen
in dark mode and an old screen held over the page for up to 3 seconds. On a device the page's swipe did
not feel like iOS: nothing of the previous screen is under the finger, the release follows a fixed curve,
and the gesture is not UIKit's.

The 3-second hold was then measured on the simulator, reading WebKit's `ViewGestures` log. After a swipe,
WebKit keeps its snapshot over the page until every one of its removal events has arrived, or until a
3-second watchdog. For a same-document back (`popstate`) the one that was missing was
`RenderTreeSizeThreshold`: the page's render tree must reach half the size it had when it was left. A
screen left with 3,000 elements and drawn again with a few dozen was held for 3,003 ms. The same screen
with invisible elements added for a moment on return released in 398 ms, the length of the swipe's own
finishing animation. A screen that comes back at its size releases in about 450 ms.

The white placeholder appears for an entry WebKit has no snapshot of, and WebKit records none while an
earlier swipe's snapshot is still on screen, so most of it followed from the 3-second hold.

## Decision

1. **The phone app keeps WKWebView's swipe on iOS** and declares `backSwipe: 'shell'` on both platforms.
2. **The page keeps a screen from coming back smaller than WebKit waits for.** When the app shell on iOS
   owns the swipe, it counts the elements of each screen as it is left, by a push or a `popstate`. When a
   `popstate` the page did not start itself lands on an entry whose screen is now under three quarters of
   that count, it adds the missing number of hidden elements outside `#root` and takes them away a second
   later. The forward swipe, which WKWebView turns on with the back swipe, is covered the same way.
3. **The page-drawn swipe stays only for a host that declares `backSwipe: 'browser'`**, 0.32.8,
   released to the dev app only. It can be removed once no installed build declares `'browser'`.

## Consequences

- The swipe is UIKit's again: the previous screen is under the finger and the release follows it.
- After a swipe to a screen that has shrunk, the page carries up to 20,000 hidden elements for one
  second. They are not drawn and take no input.
- The rule is WebKit's and not public. If WebKit changes its threshold, the measurement in
  `page-transitions.md` is how to check it again.
- An entry with no snapshot still slides in white. That now needs a new swipe while a snapshot is held,
  which the fill makes short, or WebKit evicting the snapshot.
- The web fix needs no app release: builds that never declared `backSwipe` already use WKWebView's swipe.

## Alternatives

- **Keep the page-drawn swipe and tune it.** Rejected: the previous screen still cannot be under the
  finger, which is what made it feel unlike iOS.
- **A native swipe drawn by the app with its own snapshots.** Rejected for now: it duplicates WebKit's
  controller in the app and needs a snapshot per pushed screen from the page.
- **Bring every screen back at its old size** (restore the loaded message pages, keep screens alive).
  Rejected as the only fix: it has to be done for every screen that pages or loads, and one missed screen
  brings the 3 seconds back. Screens can still do it; the fill covers the rest.
