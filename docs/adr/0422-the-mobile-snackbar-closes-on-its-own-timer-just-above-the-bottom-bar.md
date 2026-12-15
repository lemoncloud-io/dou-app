# ADR-0422: The mobile snackbar closes on its own timer, just above the bottom bar

> Status: Accepted · Decided: 2026-12-14 · Amends: decisions 1 and 2 of
> [ADR-0160](./0160-the-mobile-snackbar-sits-at-the-bottom-and-screens-lift-it-over-their-bars.md) and the
> timer consequence of [ADR-0418](./0418-the-mobile-snackbar-is-one-grey-and-an-error-stays-until-read.md)
> · Scope: `libs/design-system/primitives/src/components/ui/toaster.tsx` ·
> `libs/design-system/patterns/mobile/src/navigation/SelectionActionBar.tsx` ·
> `libs/design-system/patterns/mobile/src/layout/ScreenLayout.tsx` ·
> `apps/web/src/app/features/place/pages/PlaceChannelManagePage.tsx` ·
> `apps/web/src/app/features/invite/pages/InviteWaitingPage.tsx`

## Context

The snackbar sometimes stayed on screen until it was swiped away. Its timer belonged to Radix Toast,
which pauses it on the viewport's `pointermove` and `focusin` and on the window's `blur`, and resumes on
`pointerleave`, `focusout` and the window's `focus`. In the app's WebView those resume events do not
reliably arrive: a touch on the snackbar can end with no `pointerleave`, and a native sheet (share,
picker) or a desktop host losing focus blurs the window without a `focus` to follow. Each leaves the
timer paused for good.

It also floated high on screens without a tab bar. The offset added `max(--toast-lift, 80px)` to the
inset, so a screen with nothing pinned to the bottom still kept the snackbar 96px up, mid-screen over
whatever was there.

## Decision

1. **The toaster runs the close timer itself.** Radix gets `duration={Infinity}`, so it never starts
   one; each snackbar closes after its own duration (3s; 4s for an error or a snackbar with an action, which is tapped rather than read; a caller's
   `duration` wins, and 0 closes at once),
   counted from when it appears. Nothing pauses it. A new snackbar replacing the one on screen starts a
   fresh timer, and swiping still closes it early.
2. **It rests 8px above the tallest bottom bar, or 16px above the inset when there is none.** The offset
   is `max(--safe-bottom, --keyboard-height) + max(--toast-lift + 8px, 16px)`. The 80px floor
   (`TOAST_MIN_LIFT_PX`) is gone; bars publish their height with `useToastLift`. The bars that had
   been relying on the floor now publish too: the notifications selection bar, `ScreenLayout`'s footer
   (the link-clouds and purchase-done screens; the others hold a `FloatingButton`, which already
   published), the channel-manage read and leave row, and the
   invite-waiting screen's disabled composer. A bar whose measured height includes its bottom-inset
   padding publishes it through `useToastLiftOverInset`, which takes the inset off (only `--safe-bottom`
   for the selection bars, which do not pad for the keyboard), so the inset is not
   counted twice.
3. **An error stays 4 seconds, not ADR-0418's 6.** With nothing pausing the timer, 6 seconds read as
   stuck; 4 seconds still gives an action button time to be reached.
4. **It slides in over 200ms, not 320ms.** Resting lower, it has less distance to travel, and at 320ms a
   three-second snackbar spent a tenth of its life arriving. The curve and the 220ms slide out stay.

## Consequences

- A snackbar a person is touching or reading can close under their finger, and a timed close in the
  middle of a swipe slides out from its resting place. Three seconds is the time ADR-0160 already chose
  for reading a sentence and pressing an action; an error has six and a close button. When focus is on
  the snackbar's action or close button as it closes, focus moves to the toast region, as Radix's own
  close does.
- A snackbar raised just as a native sheet opens (share, SMS composer, picker) counts down behind the
  sheet and can be gone before the sheet closes. The WebView suspends timers when the app goes to the
  background, so leaving the app does not use the time up.
- A bar pinned to the bottom that forgets `useToastLift` is now covered by the snackbar instead of
  being hidden by the floor. `layout-shell.md` lists every bar that publishes one.
- Desktop's `AppToaster` keeps Radix's timer: a desktop browser delivers `focus` and `pointerleave`.

## Alternatives

- **Keep Radix's timer and re-send the resume events ourselves** (a `pointerup` or `visibilitychange`
  listener that fires `pointerleave` or `focus`). Rejected: it depends on Radix's private event wiring,
  and a missing `focus` after a native sheet has no event of ours to hook either.
- **Keep Radix's focus pause and drop only the pointer and window pauses.** Rejected: it means keeping
  Radix's timer and re-wiring its private listeners; handing focus to the region on close keeps a
  keyboard user's place without it.
- **Pause only while a finger is down.** Rejected for now: it adds a second set of listeners for a case
  nobody has asked for, and brings back the stuck state if `pointerup` is lost.
- **Keep the 80px floor so the snackbar sits at one height everywhere.** Rejected: on screens with no
  bar it hangs mid-screen; the person asked for it just above the bar.
