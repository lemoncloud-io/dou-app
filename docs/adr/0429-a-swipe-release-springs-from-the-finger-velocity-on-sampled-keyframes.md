# ADR-0429: A swipe release springs from the finger's velocity, on sampled keyframes

> Status: Accepted · Decided: 2026-12-15 · Scope: `libs/design-system/patterns/mobile/src/motion/spring.ts` ·
> `libs/design-system/patterns/mobile/src/list/` · `apps/web/src/app/features/home/`

## Context

The home room list's swipe actions (pin, mute, leave) settled with a 200ms `ease-out` CSS transition from
wherever the finger let go, and decided open or closed by position alone. A quick flick short of half the
width snapped back, a slow drag past half opened, and the settle ignored how fast the row was moving, so the
row visibly stopped and restarted at the release. The action tray widened with a `width` transition while
the row moved by `transform`; on iOS WebKit those two run a frame apart, because the transform is composited
and the width waits for layout.

ADR-0423 keeps motion on WAAPI and CSS with fixed easing curves. A fixed curve cannot start at the speed
the finger left at, and the swipe is the one place where that speed is known.

## Decision

1. **The release is decided by velocity first.** The last 100ms of the drag give a velocity. Past
   0.45px/ms it decides alone (a flick outward opens, a flick back closes); slower, the row opens when the
   position 120ms ahead at that velocity is past half the side's width. A finger that rested 60ms before
   letting go has no velocity.
2. **The settle is a damped spring that starts at that velocity.** `springTrajectory` integrates it once
   (stiffness 420, damping 36) into one position per 60Hz frame, and the row plays those positions as
   linear WAAPI keyframes. Opening may pass the width and come back; closing stops at zero, so the other
   side's tray never shows.
3. **One trajectory drives everything that moves.** The row content and every action get keyframes from
   the same positions, all `transform` and `opacity`, so they run on the compositor in the same frames.
   The tray has no width; each action is placed and scaled by `transform` from how far the row is open.
4. **A touch catches the row where it is drawn.** A new touch mid-spring reads the position from the
   animation's current time, cancels it and continues the drag from there. A touch that turns out to be a tap
   or a scroll springs it back to where it rests, so no half-open row is left with a live action.
5. **Reduced motion has no spring.** Under `prefers-reduced-motion` the row snaps and the actions fade
   without scaling.

## Consequences

- The release adds one spring integration (at most 48 frames) and one `animate()` per action on either side. A
  row has at most three.
- The spring values and the thresholds are constants in `swipePhysics.ts`, outside the motion tokens. The
  tokens stay the vocabulary for time-based motion; a gesture's settle is the exception.
- After a leave, the row slides out and its height collapses afterwards, never both at once. The two do
  not share a frame, so the WebKit desync cannot appear.

## Alternatives

- **The `spring` easing token.** Rejected: a fixed curve over a fixed duration, so a fast flick still slows
  down and speeds up again at the release.
- **CSS `linear()` easing built from the same samples.** Rejected for now: not available in WebViews on
  iOS before 17.2, and keyframes carry the same samples without that limit.
- **A `requestAnimationFrame` loop writing `transform` each frame.** Rejected: it runs on the main thread,
  so the settle stutters exactly when the list re-renders after an action.
- **A motion library's spring.** Rejected by ADR-0423.
