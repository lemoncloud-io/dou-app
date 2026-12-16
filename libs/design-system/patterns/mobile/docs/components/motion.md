# Motion

The motion tokens, the reduced-motion check and the two hooks every mobile screen animates with. The reasoning is
in [ADR-0423](../../../../../../docs/adr/0423-motion-runs-on-waapi-and-css-with-three-durations-and-four-easings.md):
WAAPI and CSS, no motion library.

## Tokens

| Name         | Value                               | CSS property               | Tailwind          | TypeScript                 |
| ------------ | ----------------------------------- | -------------------------- | ----------------- | -------------------------- |
| `fast`       | 150ms                               | `--motion-duration-fast`   | `duration-fast`   | `MOTION_DURATION_MS.fast`  |
| `base`       | 220ms                               | `--motion-duration-base`   | `duration-base`   | `MOTION_DURATION_MS.base`  |
| `slow`       | 320ms                               | `--motion-duration-slow`   | `duration-slow`   | `MOTION_DURATION_MS.slow`  |
| `standard`   | `cubic-bezier(0, 0, 0.2, 1)`        | `--motion-ease-standard`   | `ease-standard`   | `MOTION_EASING.standard`   |
| `emphasized` | `cubic-bezier(0.2, 0.8, 0.2, 1)`    | `--motion-ease-emphasized` | `ease-emphasized` | `MOTION_EASING.emphasized` |
| `spring`     | `cubic-bezier(0.34, 1.56, 0.64, 1)` | `--motion-ease-spring`     | `ease-spring`     | `MOTION_EASING.spring`     |
| `sheet`      | `cubic-bezier(0.32, 0.72, 0, 1)`    | `--motion-ease-sheet`      | `ease-sheet`      | `MOTION_EASING.sheet`      |

The values are declared in `libs/design-system/tokens/src/tailwind.cjs` and `src/motion.css` (see the
[tokens README](../../../../tokens/README.md#motion)); `src/motion/tokens.ts` mirrors them for WAAPI, and
`tokens.test.ts` fails if any of the three drift. A CSS class uses the Tailwind key; a WAAPI call passes the
constant. Read the constants where the animation starts, not at module load: tests that mock the whole package
barrel leave them undefined.

`standard` is for a colour, opacity or small position change; `emphasized` for something that enters or moves a
row's length; `spring` for a pop that overshoots (a badge, a chip, the search header); `sheet` for a panel
sliding over the screen.

### Values not on the tokens yet

These were left as they are rather than moved onto the nearest token, because the nearest token would change
how they look or the value cannot read the custom properties:

- The sheet and panel slide (`SLIDE_MS`, `SLIDE_TIMING`) and the tab bar's label (`FloatingTabBar`): 300ms, not
  `slow`'s 320ms; their easing is `ease-sheet`.
- The viewer shell (`VIEWER_MOTION`): 300ms with the sheet curve written as two arbitrary properties, because
  its Radix `animate-in`/`animate-out` keyframes and its transition each need their own timing function, and the
  order a named `ease-sheet` lands in against tailwindcss-animate's shorthand was not checked.
- The primitives' dialog (`slide-up` variant): the sheet curve as a literal, because `apps/desktop-web` shares the
  file and does not load `--motion-*`.
- The snackbar: in over 200ms with `cubic-bezier(0.2, 0.9, 0.3, 1)`, out with `cubic-bezier(0.4, 0, 1, 1)`. The
  out duration is `--motion-duration-base`.
- The `slide-*` (300ms) and `fade-*` (200ms) keyframes in `apps/web/tailwind.config.js`, and `cloud-bounce`
  (600ms).
- `duration-300` beside `ease-spring` in room search and the thread footer.
- The jump highlight's 150ms fade-in: it equals `fast` but sets the keyframe offsets, which are module constants.

`PullToRefresh`'s fill pop moved onto `slow` and `spring`, which it already was.

`cn` (`@chatic/design-system-primitives`) knows the new keys, so `cn('duration-base', 'duration-300')` keeps only
the later one, as it does for Tailwind's own steps.

## `prefersReducedMotion()`

The one reduced-motion check: `true` when `(prefers-reduced-motion: reduce)` matches, `false` without a window
or `matchMedia`. Call it when a change starts, not once per mount, so a setting flipped while the app is open
applies to the next animation. CSS-only motion can keep `motion-reduce:` variants; anything that waits for a
`transitionend` or an animation's `finish` asks this first, because with no motion those never fire.

## `usePresence(present, options)`

Keeps an element mounted until its exit animation finishes.

```tsx
const { mounted, exiting, ref } = usePresence<HTMLDivElement>(visible, {
    enter: element => [
        { height: '0px', opacity: 0 },
        { height: `${element.scrollHeight}px`, opacity: 1 },
    ],
    exit: element => [
        { height: `${element.offsetHeight}px`, opacity: 1 },
        { height: '0px', opacity: 0 },
    ],
    duration: MOTION_DURATION_MS.base,
    easing: MOTION_EASING.emphasized,
});
return mounted ? (
    <div ref={ref} aria-hidden={exiting}>
        …
    </div>
) : null;
```

- `mounted` is true while `present` is, and after it turns false until the exit animation's `finish`. A
  `cancel()` from outside does not end it: the element stays, which is how a spec holds a mid frame
  (`commitStyles()`, `cancel()`, shoot, then `finish()`).
- `enter` plays when `present` turns true. It does not play on the first render (a banner already there when the
  screen opens does not slide in) unless `appear` is set.
- `exit` plays with `fill: 'forwards'`, so the last frame holds until the element unmounts. Unmount it (or hide
  it) when `mounted` is false; a kept element drops the held frame on the next change of `present`.
- Keyframes can be a function of the element, for a height measured when the animation starts.
- Defaults: `base` and `standard`.
- Instant, with no animation: under reduced motion, with no `exit`, or when the element has no `animate`.
- Turning `present` back on mid-exit cancels the exit; the element stays and the enter plays from its own first
  frame, so an element half faded out jumps to the enter's start. Hiding it mid-enter does the same with the exit.
- Under StrictMode the double mount does not swallow an `appear`.
- There is no fallback timer: unmounting waits for the exit's `finish`, so keep exits short.

## `CollapsePresence`

A banner, card or notice that appears and leaves inside a column, so what is below slides instead of jumping.

```tsx
<CollapsePresence show={isVisible} ready={!isLoading}>
    <div className="px-4 py-2">
        <PromoBanner … />
    </div>
</CollapsePresence>
```

- Appearing, the wrapper grows from 0 to its height, fades in and drops `8px` (`COLLAPSE_SLIDE_PX`); closing,
  the reverse. `base` and `emphasized`, through `usePresence`, so reduced motion and the first render do not
  animate. Put the gutter inside it: the padding is part of the height that collapses.
- `ready` is for a banner decided by data that arrives after the screen opens. Until it is first true the
  wrapper renders nothing and decides nothing, so a banner the data turns on at load is simply there, not slid
  in. Later, while `ready` is false (a refetch), it holds the last decision instead of flickering.
- While it closes it keeps the children it last showed, so a caller can render nothing once the condition is
  gone (a switch that returns `null`, a count that is now zero). The closing wrapper is `aria-hidden` and
  `inert`.
- In a flex column or grid with a row gap, the collapsed frame also takes the gap off (a negative margin on
  the side that has a neighbour), so the gap closes with it instead of jumping when the wrapper unmounts.
- While `ready` is false the children stay as they were when it last was true, so a label or handler can
  lag through a refetch.
- The social-sign-in shortcut on phone verification has no `ready`: it shows while the linked state is still
  unknown, as it did before, so a profile that turns out linked collapses it once that arrives.
- The six home and account banners use it: the cloud-move card, the place-profile and cloud promos on home,
  the social-sign-in shortcut on phone verification, the subscription status on cloud management and the
  held-clouds warning on the subscription screen. The contact invite's permission guide uses it too, inside its
  own scroll area, so it opens in place once the contacts read comes back refused.
- Animating `height` needs a wrapper sized by its content: give it no `flex-1` (a `flex-basis: 0` child keeps
  its full height throughout). Put a scroll area that fills the space outside the presence, not on it.

## `springTrajectory(options)`

A damped spring integrated once into one position per 60Hz frame (`SPRING_FRAME_MS`), for a settle that has to
start at a known speed — a gesture's release. Play the positions as linear WAAPI keyframes over `durationMs`.

```ts
const { positions, durationMs } = springTrajectory({
    from: -40,
    to: -144,
    velocity: -1.2,
    stiffness: 420,
    damping: 36,
});
element.animate(
    positions.map(x => ({ transform: `translateX(${x}px)` })),
    { duration: durationMs, easing: 'linear' }
);
```

- `velocity` is in px/ms, the unit a touch gives. The last position is exactly `to`.
- `overshoot: false` stops the spring on the target instead of letting it pass and come back.
- It ends when it is within 0.3px and 10px/s of the target, or at `maxMs` (800ms by default).
- `sampleTrajectory(trajectory, elapsedMs)` reads the position at a time between frames, for a touch that
  interrupts the settle.
- The swipe row is the only caller ([ADR-0429](../../../../../../docs/adr/0429-a-swipe-release-springs-from-the-finger-velocity-on-sampled-keyframes.md)).
  Time-based motion keeps the duration and easing tokens.

## `useFlipList(listRef, keys, options)`

Animates a reorder. Mark each row with `data-flip-key={key}` (`FLIP_KEY_ATTRIBUTE`) and pass the keys in render
order; `listRef` is the element the rows are positioned in. Positions are taken against it and its own scroll
offset, so scrolling the list, or a scroller around it, does not read as movement.

When `keys` change, the hook measures each row twice: during the render that brings the new keys, while the
page still shows the old order, and again after the commit. It plays the inverse of the difference
(`translate(dx, dy)` → the row's own transform, `none` for most rows; `slow` and `emphasized` by default). Because the first measurement is taken just
before the change, a row that grew, shrank or collapsed while the keys stayed the same does not glide by that
amount on the next reorder. A row caught mid-animation is measured where it is drawn, so it starts from there.
A row's static `transform` stays under the glide; one
that is itself animating is held at its value when the glide starts. Pass keys from an ordinary update, not a
transition: a render that waits frames before its commit measures rows that kept moving meanwhile. With
`enabled: false` nothing is measured. Rows outside the viewport before and after are not animated.

It lays out at once, with no animation:

- on the first render, and for rows that were not there before (an entrance is the caller's);
- under reduced motion, while the page is hidden, or when the list has no box on screen;
- with `enabled: false` (for a cache restore the caller knows about);
- when more than `maxMoves` rows (default `FLIP_MAX_MOVES`, 10) change place together. A change is a row that
  left the order the others kept, or a row added or removed. A room moving to the top of three hundred is one
  change, however many rows it pushes down.
