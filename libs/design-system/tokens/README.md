# @chatic/design-system-tokens

The font, colour, radius, density and motion values the mobile and desktop chat surfaces draw with, as CSS custom
properties (colours as HSL channels, read as `hsl(var(--token))`), plus the Tailwind maps that turn them into classes.

Three projects, one per form factor:

| Project                                | Folder     | Tags                                           | Holds                                                            |
| -------------------------------------- | ---------- | ---------------------------------------------- | ---------------------------------------------------------------- |
| `@chatic/design-system-tokens`         | `.`        | `layer:ui` `platform:web` `formfactor:any`     | desktop's shared base, and the Block Kit group every app imports |
| `@chatic/design-system-tokens-mobile`  | `mobile/`  | `layer:ui` `platform:web` `formfactor:mobile`  | `apps/web` (the phone-class surface)                             |
| `@chatic/design-system-tokens-desktop` | `desktop/` | `layer:ui` `platform:web` `formfactor:desktop` | `apps/desktop-web` (the desktop shell)                           |

What stays the same across form factors is brand, behaviour and accessibility; what differs is
density and layout. Mobile declares its whole set itself, because a mobile theme derives every value from its knobs
(below); the common `light.css`/`dark.css` are desktop's base. `blockKit.css` is the one file every app shares.

## Files

```text
src/light.css            common :root (desktop only since ADR-0421)
src/dark.css             common .dark
src/blockKit.css         the Block Kit card group, --bk-*, imported by every app
src/fontStack.css        --font-ui, the UI font stack, imported by both entries
src/pretendard/          the Pretendard 1.3.9 files, unmodified: the full variable file and its 92 parts
src/motion.css           the motion durations and easings, --motion-*, imported by both entries
src/tailwind.cjs         hsl(), blockKitColors, commonColors, radius, motionDurationMs, motionEasing, motion
mobile/src/light.css     mobile :root: the eighteen theme knobs, the derived tokens, the host's --bk-* greys
mobile/src/dark.css      mobile .dark, the same names
mobile/src/scale.css     mobile text sizes and shadows, --text-* and --shadow-*, the same in light and dark
mobile/src/primitives.css  the ten names the shared primitives use, as var() aliases of the mobile tokens
mobile/src/fonts.css     DoU Pretendard, one rule per part and Unicode range
mobile/src/tokens.css    the entry: fontStack → fonts → blockKit → motion → scale → light → dark → primitives
mobile/src/tailwind.cjs  mobileColors = themeColors + primitiveColors + blockKitColors, fontSize, radius, boxShadow, motion
desktop/src/…            fonts (DoU Pretendard, the full file), light, dark, tokens (common + desktop, plus fonts and
                         blockKit), tailwind (desktopColors)
```

An app imports one entry and one colour map:

```css
/* apps/web/src/styles.css — first line, before any other rule */
@import '../../../libs/design-system/tokens/mobile/src/tokens.css';
```

```js
// apps/web/tailwind.config.js
const {
    mobileColors,
    fontSize,
    radius,
    boxShadow,
    motion,
} = require('../../libs/design-system/tokens/mobile/src/tailwind.cjs');
// theme.extend.colors = mobileColors, theme.extend.borderRadius = radius,
// theme.extend.fontSize = fontSize, theme.extend.boxShadow = boxShadow,
// theme.extend.transitionDuration / transitionTimingFunction = motion.*
```

The imports are relative paths, written when `libs/design-system/*` was outside the yarn workspaces
and had no `node_modules/@chatic/…` link for Vite's CSS resolver or `require` to follow. The family is
in the workspaces now (`libs/*/*`, `libs/*/*/*`), so the links exist and the imports can become package
names; until they do, a move of the family has to move these paths with it. Nx still sees the
dependency through the `require` in the Tailwind config, so a token change marks the app affected.
The colour maps are `.cjs` so that the apps' Tailwind content globs (which take in every dependency's
`.js`) do not read their token names as class names.

## Mobile: knobs, derived tokens and custom themes

The mobile set is self-contained ([ADR-0421](../../../docs/adr/0421-mobile-colours-are-eighteen-theme-knobs-and-block-kit-keeps-its-own.md)):
eighteen knobs a theme sets, and the tokens derived from them. `apps/web/src/app/ui/theme/buildTheme.ts` holds the
knob list, the default values, the derivation and the layer merge (default preset, chosen preset, cloud brand,
person). Its test reads these CSS files and requires `buildTheme(defaults)` to equal them in both modes, every
alias and Tailwind colour to resolve, the default pairs to clear their contrast floors, and random knobs to stay
readable. A derived value is therefore changed in `buildTheme.ts` and copied into the CSS, never the CSS alone.

`--brand` is the navy fill and `--brand-glyph` the navy that draws icons and text; `--bubble-mine` follows `--brand`
and `--bubble-other` follows `--muted` until a theme sets them. `--glass` is the ground of the
translucent bars: the composer draws it at 0.92, the glass headers (`ChatRoomHeader`, `ModalTopBar`) at
`--glass-veil` (0 in light, 0.8 in dark).

A mobile screen or component names the token itself. `libs/design-system/primitives` draws on desktop too, where
`popover`, `accent` or `input-border` have values of their own, so `primitives.css` gives it those names on mobile;
`colorNames.test.ts` fails when a mobile file uses one, or an old name that no longer has a colour.

## Mobile: sizes, corners and shadows

[ADR-0475](../../../docs/adr/0475-mobile-sizes-corners-and-shadows-come-from-one-scale.md). `mobile/src/scale.css` holds
nine text sizes and five shadows; every corner is computed from `--radius` in `mobile/src/tailwind.cjs`. The table of
steps is in [`DESIGN.md`](../../../DESIGN.md). A step added here is also registered in
`libs/design-system/primitives/src/utils/index.ts`, or `cn()` reads `text-footnote` as a colour and keeps two corners.

Two tests in `apps/web/src/app/ui/theme/` hold it: `scale.test.ts` checks the steps, their variables and their
registration, and `rawSizes.test.ts` counts the sizes still written by hand. The screens and the shared components have
moved. What stays on purpose is listed there by file with the reason, such as the round end of a three pixel bar. The
few headings of 22px and up and the two 32px corners still to be decided are counted by folder; never raise a number.

## Motion

Three durations (`fast` 150ms, `base` 220ms, `slow` 320ms) and four easings (`standard`, `emphasized`, `spring`,
`sheet`), [ADR-0423](../../../docs/adr/0423-motion-runs-on-waapi-and-css-with-three-durations-and-four-easings.md).
`motionDurationMs` and `motionEasing` in `src/tailwind.cjs` hold the values; `src/motion.css` declares them as
`--motion-duration-*` and `--motion-ease-*`; `motion.transitionDuration` and `motion.transitionTimingFunction`
are the Tailwind keys (`duration-base`, `ease-spring`), which read the custom properties. WAAPI callers use the
constants `MOTION_DURATION_MS` and `MOTION_EASING` from `@chatic/design-system-patterns-mobile`, whose test reads
both files here and fails when the three disagree (`patterns/mobile/project.json` lists both token projects as
implicit dependencies, so a change here runs that test). A value is changed in all three in one change. Motion is the
same in light and dark, so it has one file. How screens use it:
[patterns-mobile motion](../patterns/mobile/docs/components/motion.md).

## Block Kit

Block Kit cards take their colours from `--bk-*`; only the context line's `muted-foreground` still reads the host. `--bk-link`, `--bk-mention` and `--bk-code` carry the builder's values in every
app, so a card reads the same in the builder and in a channel. The greys follow the host: `blockKit.css` points them
at `--foreground`, `--label`, `--description`, `--hairline` and `--well`, and the mobile files point them at the mobile
names. An app theme does not change a card's colours.

## Why the light and dark files are separate

`:root` and `.dark` have the same specificity on `<html>`, so whichever comes later wins. On desktop a token can
be common in one theme and desktop-specific in the other; if one file held both themes, the desktop `:root` would
come after the common `.dark` and override it in dark mode. The entry files import every light block before any dark
block. Mobile's `primitives.css` comes last but only declares `var()` aliases in `:root`, which resolve against whichever
theme is active.

The same holds for anything layered on top: a host that overrides a token in `:root` after importing
an entry has to restate its dark value in a later `.dark` block.

## Adding or changing a token

1. Put the declaration in `light.css` and `dark.css` of the form factor that uses it, both themes. On desktop, a
   value both desktop themes share with the common base goes in the common file.
2. If a class should resolve to it, add it to that layer's colour map (`themeColors` on mobile, `desktopColors` or
   `commonColors` on desktop).
3. For desktop, `apps/desktop-web/src/tokenContrast.spec.ts` reads these files and checks every
   foreground/background pair against its contrast floor. For mobile, a new colour is a knob or a derived token in
   `buildTheme.ts` first; its test fails until the CSS matches.

Figma is the source for desktop values; the hex beside a desktop declaration is the Figma swatch it came from.
Mobile defaults come from `buildTheme.ts`.
`DESIGN.md` at the repository root maps the swatches to the tokens.

## Not here

- `apps/block-kit-builder` keeps its own palette in its `styles.css`; it imports only `src/blockKit.css`.
- The desktop settings preview rule (`.dark [data-palette-preview='mist']`) stays in
  `apps/desktop-web/src/styles.css`: it is a screen's rule, not a token.
