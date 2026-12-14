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

- `mounted` is true while `present` is, and after it turns false until the exit animation's `finish`.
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

## `useFlipList(listRef, keys, options)`

Animates a reorder. Mark each row with `data-flip-key={key}` (`FLIP_KEY_ATTRIBUTE`) and pass the keys in render
order; `listRef` is the element the rows are positioned in. Positions are taken against it and its own scroll
offset, so scrolling the list, or a scroller around it, does not read as movement.

When `keys` change, the hook measures each row against the list, plays the inverse of the change
(`translate(dx, dy)` → `none`, `slow` and `emphasized` by default) and stores the new positions. A row caught
mid-animation starts from where it is drawn. Rows outside the viewport before and after are not animated.

It lays out at once, with no animation:

- on the first render, and for rows that were not there before (an entrance is the caller's);
- under reduced motion, while the page is hidden, or when the list has no box on screen;
- with `enabled: false` (for a cache restore the caller knows about);
- when more than `maxMoves` rows (default `FLIP_MAX_MOVES`, 10) change place together. A change is a row that
  left the order the others kept, or a row added or removed. A room moving to the top of three hundred is one
  change, however many rows it pushes down.

Positions are measured when the keys change, so a row that grew between two reorders glides by that amount on
the next one.
