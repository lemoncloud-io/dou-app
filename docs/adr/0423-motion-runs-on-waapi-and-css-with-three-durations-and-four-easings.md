# ADR-0423: Motion runs on WAAPI and CSS, with three durations and four easings

> Status: Accepted · Decided: 2026-12-14 · Scope: `libs/design-system/tokens/src/motion.css` ·
> `libs/design-system/tokens/src/tailwind.cjs` · `libs/design-system/patterns/mobile/src/motion/` ·
> `apps/web/tailwind.config.js`

## Context

The mobile web moved in only a few places, and each wrote its own values: `duration-200` and `duration-300`
dozens of times, four hand-written `cubic-bezier`s (the send entrance, the sheet slide, the room-search
spring, the snackbar), and a `prefers-reduced-motion` check copied into five files. Received messages,
room-list reorders, banners, badges and reactions are about to start moving, and each would have added
its own numbers again.

The motion that exists is already written without a library: `useStackIn` and the jump highlight use the
Web Animations API, the sheets and panels use CSS transitions through `useSlidePresence`. The two things
the new motion needs that these do not cover are keeping an element mounted until its exit finishes
(banners) and animating a list reorder (the room list).

## Decision

1. **Motion is WAAPI and CSS, with no motion library.** Two hooks in
   `@chatic/design-system-patterns-mobile` fill the gaps: `usePresence` keeps an element mounted until its
   exit animation finishes, and `useFlipList` animates a reorder by measuring each row before and after
   (FLIP) and playing the inverse offset back to zero. `prefersReducedMotion()` is the one reduced-motion
   check, and under it both hooks change instantly.
2. **Three durations and four easings.** `fast` 150ms, `base` 220ms, `slow` 320ms; `standard`
   `cubic-bezier(0, 0, 0.2, 1)`, `emphasized` `cubic-bezier(0.2, 0.8, 0.2, 1)`, `spring`
   `cubic-bezier(0.34, 1.56, 0.64, 1)`, `sheet` `cubic-bezier(0.32, 0.72, 0, 1)`. They were taken from the
   values already on screen, so moving a caller onto them changes little. They live once, in
   `libs/design-system/tokens`: CSS custom properties (`--motion-duration-*`, `--motion-ease-*`), Tailwind
   keys (`duration-fast|base|slow`, `ease-standard|emphasized|spring|sheet`) that read those properties,
   and TypeScript constants (`MOTION_DURATION_MS`, `MOTION_EASING`) for WAAPI callers, which a test holds
   equal to the Tailwind preset and the CSS.
3. **A reorder does not animate off screen or in bulk.** `useFlipList` lays out at once on the first
   render, while the page is hidden, when the list has no box on screen, under reduced motion, and when
   more than ten rows change place together (out of order, added or removed). A reconnect that syncs
   dozens of rooms then lands as one jump instead of a list in motion.

## Consequences

- A caller whose value is not one of the seven keeps its literal until its screen is reworked; the
  values that differ today are listed in `libs/design-system/patterns/mobile/docs/components/motion.md`.
  The sheet slide stays at 300ms (the tokens' `slow` is 320ms) and only its easing moved onto `sheet`.
- The Tailwind keys resolve to `var(--motion-…)`, so a class works only in an app that imports the mobile
  token entry. `apps/desktop-web` does not yet.
- `useFlipList` measures every row each time the list's keys change, one layout read per row. Lists that
  can hold hundreds of rows pay that read on every reorder; the room list's change is to be measured with
  a load run when it adopts the hook.
- A test that mocks the whole `@chatic/design-system-patterns-mobile` barrel loses `prefersReducedMotion`
  and the motion constants; a module that reads a constant at import time fails there. Callers read them
  where they animate.

## Alternatives

- **framer-motion** (`layout`, `AnimatePresence`). Rejected: tens of kilobytes more in a single WebView,
  a measurement per animated element on every render, and a second way of animating beside the WAAPI and
  CSS code that already works.
- **View Transitions for the list reorder.** Rejected: every row needs its own `view-transition-name`,
  the API is shared with the page transitions so a reorder during a navigation would collide with it,
  and WebKit has broken `backdrop-filter` under it before.
- **react-flip-toolkit.** Rejected: a dependency for one hook's worth of work.
- **Five or more duration steps.** Rejected: 100, 150, 200, 300 and 500ms already sit side by side, which
  is the drift this replaces.
- **Per-screen values with no tokens.** Rejected: that is the state described in the context.
