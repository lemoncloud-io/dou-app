# ADR-0475: Mobile sizes, corners and shadows come from one scale

> Status: Accepted · Decided: 2026-12-29 · Implemented: `feat/design-tokens` (the scale and its tests; screens follow)
> · Builds on: [ADR-0421](./0421-mobile-colours-are-eighteen-theme-knobs-and-block-kit-keeps-its-own.md)
> · Scope: `apps/web`, `libs/design-system/tokens/mobile`, `libs/design-system/*/mobile`

## Context

Mobile colours come from tokens. Sizes do not: mobile web wrote 781 text sizes in eighteen different values, 146
corners and 42 shadows straight into its classes. Two scales disagreed as well, `apps/web`'s Tailwind config with a
20px title and the `Text` component with a 21px one. A change of one role had to be made screen by screen, and nothing
outside a screen could change it.

## Decision

- **Text has nine sizes: 11, 12, 13, 14, 15, 16, 18, 20 and 24px.** A size between two steps moves by one pixel to a
  step. The names are the ones the desktop scale and the block renderer already use, plus `footnote` for 14px; `label`
  was not free, because it is a colour.
- **A step sets size and line height, not weight.** One size is drawn in several weights. Line height is a ratio, 1.5 up
  to 18px, which is what text without one already inherited.
- **Every corner is computed from `--radius`,** in the values the screens already had: 8, 10, 12, 14, 16, 18, 20, 24px.
- **There are five shadows,** `soft`, `float`, `raised`, `dock` and `popup`. `card` and `overlay` were not free names,
  because Tailwind would read them as shadow colours too.
- **The values are CSS custom properties,** so a theme can replace them the way it replaces colours.
- **A test counts the sizes still written by hand in each folder** and fails when a count changes either way. Folders,
  not files: a list per file would be hundreds of lines that parallel branches all edit.

## Consequences

- Screens move to the scale folder by folder, in later changes. Until then both ways of sizing are in the code.
- A new screen that writes `text-[15px]` or `text-sm` fails the test and has to use a step.
- Two branches that lower the count of one folder conflict in the test's table, and the second one recounts.
- Desktop web and the Block Kit builder keep their own scales.
