# page transitions — how one screen gives way to the next

A screen change inside the app slides, on both platforms: the new screen slides in from the right
over the old one, which drifts left and dims. Going back runs the same motion in reverse. A tab
switch, a `replace`, and anything under the system's reduce-motion setting do not animate.

There is no native screen transition behind any of this. The whole app is one WebView, so every
animation is the web's own, drawn with the View Transitions API: the browser snapshots the screen
being left, lets the page render the next one, and animates the two pseudo-elements. iOS's edge swipe
is the exception: WKWebView draws it ([below](#the-edge-swipe-on-ios)).

## Who starts one

Every navigation that should animate goes through `useNavigateWithTransition`
(`src/app/navigation/usePageTransition.ts`) — nothing in apps/web calls `document.startViewTransition` itself. The hook takes react-router's
`navigate` arguments plus four of its own:

| Option          | Default                               | Effect                                                     |
| --------------- | ------------------------------------- | ---------------------------------------------------------- |
| `transition`    | `true`, except `false` with `replace` | whether to animate at all; the tab bar relies on `replace` |
| `direction`     | `back` for a negative history delta   | which way the motion runs                                  |
| `animation`     | the platform's                        | force `slide`, `lift`, `fade`, `zoom` or `none`            |
| `customization` | none                                  | per-navigation duration or easing                          |

The platform comes from `CHATIC_APP_PLATFORM`, which the shell injects at boot (read through
`@chatic/bridge-*`' host profile). In a plain browser there is none, and the package guesses from the user
agent.

It takes the same options and returns the same promise as `@lemoncloud/react-page-transition`'s hook, but
starts the transition itself through `@lemoncloud/page-transition-core`'s `executePageTransition`, because
the package's hook let the browser capture the incoming screen before it existed (next section).

- **A navigation made while one of its transitions is running goes through without a second transition,**
  after the running one has navigated. The package clears every class it set when a transition finishes, a
  newer running transition's included, so overlapping two would drop the second one's motion midway.
  `animation: 'none'` also skips the transition and the wait.
- **It puts `data-page-transition` on `<html>` for as long as a navigation runs,** cleared when the last
  overlapping one settles. That attribute is a DOM contract, not an import: WebKit paints no
  `backdrop-filter` inside a view transition's snapshots, and the glass header reads it to stay opaque
  through the slide instead of frosting in one frame at its end. The name is spelled out on both sides and
  pinned by both sides' tests. It is not set on Android — the WebView there is Blink, which paints the frost
  inside the snapshots (measured in Chrome 154), so holding a header opaque there would only delay its glass.

## An overlay leaves first

A dropdown item or a full-screen popup that changes screens closes itself and navigates from the same tap.
Radix plays the overlay's exit (about 150 ms for a menu, 300 ms for a `slide-up` dialog), and a view
transition captures the outgoing document when it starts, so a transition started at once would paint the
closing overlay into the old screen and slide it away with it. The hook therefore lets the overlay go first and
starts the screen change after it. Every caller gets this; nothing opts in (`overlayDismissal.ts` beside the
hook).

- **Only a page with an overlay waits.** With no element of role `menu`, `listbox`, `dialog` or `alertdialog`
  on the page, the navigation starts in the same tick, as it does in a hidden document, which runs no frames
  and takes no snapshot.
- **It waits two frames, then for every overlay marked `data-state="closed"` to unmount.** When the caller
  runs, Radix has not closed anything yet. A close made in the tap's own handler commits before the next frame;
  one made after an awaited request (create a room, then close and go to it) commits in a scheduler task that
  can land after the first frame, and on a loaded WebKit after the second as well, so such a caller commits its
  close itself (next point but one). An overlay still open then is its caller's to close, so it adds nothing more. The wait ends on the unmount,
  not on `animationend`, because Radix unmounts only after the exit has played, however the overlay was closed;
  an overlay that reopens ends it too.
- **There is a ceiling, `OVERLAY_EXIT_TIMEOUT_MS` = 450 ms,** armed before anything else, for an overlay that
  never unmounts (one kept mounted, or a change in how Radix's Presence unmounts): a tap that silently does
  nothing is worse than a transition that is slightly imperfect. It leaves room above the slowest Radix exit,
  the `slide-up` dialog's 300 ms, on a loaded device.
- **A caller closes its overlay before it navigates.** The wait only covers an overlay that is leaving: one left
  open is captured into the old screen and is still there when back slides that screen in again. So a dialog,
  sheet or menu that changes screens sets itself closed first (`setOpen(false)`, then `navigate`); a
  conditionally rendered one is dropped from state first. A close that runs after an `await`, outside the tap's
  handler, is committed with `flushSync` before the navigation (`CreateChannelDialog`), so the wait finds the
  overlay leaving and not still open. Nothing closes an overlay on a route change.
- **One wait at a time.** The closing overlay stays clickable through its exit, so a second tap on it returns
  the pending navigation instead of pushing the screen twice.
- **A navigation the reader has already left behind is dropped.** If the history entry changed during the wait
  (a push tap, the system back), the old target is not pushed on top of the new screen.
- The `data-page-transition` mark goes on only once the wait is over, when the navigation itself starts. A
  `replace`, which does not animate, waits as well, so every caller follows one rule.

## The capture waits for the destination

The browser captures the incoming screen as soon as the transition's update callback settles. A
navigation does not render synchronously: the router updates its state inside `navigate`, but React
renders that state in a later task, and a history move (`navigate(-1)`) does not even reach the
router until the browser has moved entries and fired `popstate`. A callback that only calls
`navigate` therefore settles while the old screen is still the DOM, and the "new" snapshot is the old
screen. That was the case for every back arrow until the hook waited: for the first frames the room
slid out over a copy of itself, and home snapped in underneath mid-way.

So the update callback now resolves on the first DOM change after the navigation, or after 300ms,
whichever comes first (`waitForDestination` in `@chatic/runtime-react/react-utils`). For a history move, "after" means
after the entry changed, which it reads from `history.state` rather than from `popstate`: the router's
own `popstate` listener runs first and React commits the route in the microtasks right after it, so a
listener of ours would arrive after the very change it was waiting for. React commits a route in one
pass and the change is reported after that pass, so what is captured is the committed destination —
unless something unrelated (a message arriving, a toast) changes the DOM first, in which case the
capture is as early as it always was.

Measured in Chrome with the guest's Self Chat: the back arrow's capture moved from 2ms after the tap
(the room, before `popstate`) to about 45ms (home, on its first commit); a push into the room captures
at about 90ms, as it already did when React won its race to the frame.

The page does not paint during that wait — the reader keeps seeing the screen they tapped on — so
300ms is a ceiling on a freeze, reached only by a navigation that renders nothing (`navigate(-1)` with
nothing behind it, a navigation to the screen already shown).

One case still captures early: a lazy route whose code has not loaded yet. React commits its Suspense
fallback first, the wait ends on that, and the fallback is what slides in; the screen fills when its
code arrives. `channels` is preloaded once the app goes idle ([routing.md](./routing.md)), so a room
rarely hits this; the other lazy groups can on their first visit.

## Back, by platform

| Back                             | Platform | What moves                                                          |
| -------------------------------- | -------- | ------------------------------------------------------------------- |
| The header's back arrow          | both     | the back transition, through the hook                               |
| The system back button / gesture | Android  | the same back transition: `useStackBack` rewinds through the hook   |
| The edge swipe                   | iOS      | WKWebView's own swipe; the page only fills the screen it returns to |

Android's system back reaches the page
as `OnBackPressed` instead (see [routing.md](./routing.md) for the judgement), and before it rewound
with a bare `navigate(-1)` — the screen switched with no motion while the arrow on the same screen
slid.

Two back presses in quick succession are ordinary on Android, and two things keep them sane:

- **A navigation that arrives while a transition is running does not start a second one.** It
  navigates without motion, under the running animation (whose incoming screen is live, so it shows
  the newer destination), and only after the running transition has itself navigated, so the two land
  in order. A second transition would break the first: the package clears every class it set when a
  transition finishes, including those of a newer one still running, so a back would lose
  `back-navigation` midway and finish its motion running forward.
- **A rewind is counted from the moment it is asked for.** `canGoBackInApp` subtracts rewinds that
  have not landed yet (`noteRewindStarted` in `app/navigation/stackDepth.ts`), because the transition
  moves the browser a frame or more after the press. Without it, two presses on the screen right above
  the first one both read "one entry behind", and the second stepped out of the app.

## The edge swipe on iOS

The swipe is WKWebView's (`allowsBackForwardNavigationGestures`): the previous screen is under the finger
and UIKit decides the release. The page hears of it as a `popstate` once the swipe has finished
([ADR-0431](../../../../docs/adr/0431-wkwebview-keeps-the-ios-back-swipe.md)).

WKWebView slides a snapshot it took when the screen was left, then keeps that snapshot over the page until
the page has drawn enough of the screen it went back to, or for 3 seconds. For a same-document back, the
event it waits for is `RenderTreeSizeThreshold`: the render tree must reach half the size it had when the
screen was left. A room left with a long history loaded comes back with one page of messages and missed
it, so the old picture stayed over the page for 3 seconds. A swipe made while a snapshot is held records
no snapshot, and the next swipe to that entry slides a white placeholder, even in dark mode.

`installSwipeSnapshotFill` (`src/app/navigation/swipeSnapshotFill.ts`) keeps the screen from coming back
that small. The router root (`src/app/routes/index.tsx`) installs it once for the app's lifetime, so the
counts outlive layout changes, and only when `fillsSwipeSnapshots` says so: `runtime.appShell.os` is
`'ios'` and `backGesture.edgeSwipe` is `'shell'`.

- **On leaving a screen** it notes the screen's element count under its history index: in a wrapper around
  `history.pushState`, before the push, and on `popstate`, for the entry being left. WebKit pairs its
  snapshot with that moment, and React has not rendered the next screen yet. The `popstate` count is what a
  forward swipe (the right edge, also WKWebView's) is compared with.
- **Two frames after a `popstate`** it compares the screen with the count noted for its index. Under three
  quarters of it, it appends `#swipe-snapshot-fill` to `<body>`: the missing number of hidden inline
  elements, each with a text node, in a 1px box (`visibility: hidden`, `contain: strict`, no pointer events,
  `aria-hidden`). Hidden elements still get renderers, which is what WebKit counts; a text node per element
  keeps the fill large enough when the left screen had more renderers than elements.
- **Not when the page started the back.** A back arrow or a rewind (`data-page-transition` on `<html>`, or
  `isRewindInFlight`) moves the history without WebKit's snapshot, so nothing waits.
- **A second later, or on the next `popstate` or push**, the fill goes. At most 20,000 elements are added.

Measured on the iOS 26 simulator with WebKit's `ViewGestures` log
(`xcrun simctl spawn <udid> log stream --level debug --predicate 'subsystem == "com.apple.WebKit" AND category == "ViewGestures"'`):
a screen left with 3,000 elements and drawn again with a dozen held the snapshot 3,003 ms
(`watchdog timer fired`, `RenderTreeSizeThreshold` outstanding); with the fill it was removed after 398 ms.
The home screen coming back at its own size took about 450 ms. Repeat that measurement if WebKit's
threshold is suspected to have changed.

A host that declares `backSwipe: 'browser'` (0.32.8, released to the dev app only, which turned WKWebView's swipe off) gets
the page-drawn swipe instead, `useEdgeSwipeBack`, and no fill:

- **It decides on the first 10px** of a touch that starts within 24px of the left edge. A rightward move
  engages it; a vertical or leftward one is left to the page.
- **The whole screen (`#root`) follows the finger**, over the dimmed theme background (`data-edge-swipe` on
  `<html>`), with `position: fixed` descendants shifted back to where they were drawn.
- **Release past 35% of the width, or a flick past 0.45px/ms after 40px, goes back** through the back
  transition, with `#root` named `edge-swipe` and `data-edge-swipe-leaving` on `<html>` so only the screen
  slides out. Anything else springs it back. It does nothing on the first screen, under an open dialog or
  menu, or during a transition.

## The animations

`@lemoncloud/page-transition-core/styles.css` holds the keyframes and is imported first in
`main.tsx`; `src/pageTransitions.css` is imported right after it and replaces the Android rules.

- **Both platforms — the package's slide.** New screen in from 100%, old one out to -30% and to 93%
  brightness, 350ms on `cubic-bezier(0.32, 0.72, 0, 1)`. Neither screen fades.
- **Why Android needs an override at all.** The package's own Android animation is a vertical "lift":
  both screens move 30px and fade at once. A 30px offset under a fade does not read as motion on a
  phone — it reads as the screen fading out and the next one fading in — and the shared axis X that
  replaced it for a day (30px sideways with a fade-through) read the same way. The override points
  the `.android` rules at the slide's keyframes and `--pt-slide-*` variables, so `customization`
  still applies, and leaves the package's `.android` stacking alone: it already puts the screen
  moving in on top, as the slide does.

The override uses the package's own selectors, so it is the import order in `main.tsx` that makes it
win, not specificity. Keep it directly after the package's stylesheet.

## Reduced motion

The package's stylesheet turns every view-transition animation off under
`prefers-reduced-motion: reduce`, with `!important`, which also outranks the Android override. The
navigation still runs through the transition, so it still waits for the destination; it just swaps
the screens in one frame.

## Not covered

- **iOS before 18** has no View Transitions; navigation there switches screens with no motion.
- **Android's predictive back** (the preview while the gesture is held) is not wired. The page is
  told about back only once the gesture has finished.
- **Tabs** switch with `replace` and do not animate, as tabs do not natively.

## Verify

```bash
../../node_modules/.bin/jest -c jest.config.js --no-watchman src/app/navigation/usePageTransition.test.ts src/app/navigation/overlayDismissal.test.ts src/app/navigation/useStackBack.test.ts src/app/navigation/edgeSwipe.test.ts src/app/navigation/useEdgeSwipeBack.test.ts   # in apps/web
```

What the tests cannot show is the capture itself. To see it, wrap `document.startViewTransition` in a
page script that records `location.pathname` and the DOM when `ready` resolves — the moment the new
state has been captured — and tap a room's back arrow: the record must show home, not the room. The
pane of the desktop app's browser cannot run this while it is hidden (a hidden document skips view
transitions); a headless Chrome over CDP can.
