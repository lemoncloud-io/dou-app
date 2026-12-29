# @chatic/design-system-assets

The icon set and the brand images, shared by every web surface. Tags: `layer:ui`, `platform:web`,
`formfactor:any`.

```text
src/icons/    Icon* aliases over lucide-react, plus the Figma-exported glyphs that have no lucide
              equivalent (duotone thread, pin, gallery, tier, nav, notify, swipe, file-kind…), one per file
src/images/   brand marks and illustrations, exported as bundler-resolved URLs
              (douLogo, douMark, douHomeAvatar); the DoU wordmark (IconDouWordmark), the cloud
              house (IconMyCloud) and the default place face (IconPlaceFace) are glyphs, so
              they take the theme's colours
```

| Import                                | Gives            |
| ------------------------------------- | ---------------- |
| `@chatic/design-system-assets`        | icons and images |
| `@chatic/design-system-assets/icons`  | icons only       |
| `@chatic/design-system-assets/images` | images only      |

The mobile components and `apps/web` import both entries directly. Not to be confused with `@chatic/assets` in the
repository's root `assets/` folder, which holds the images `apps/web` and
`apps/desktop-web` import directly.

## Rules

- `src/icons/index.ts` is the only file here or in the mobile design system that imports `lucide-react`.
  Mobile components import `Icon*` aliases, so swapping the icon library there touches that file and
  nothing else.
- A Figma-exported glyph is one component per file, fills `currentColor`, takes `size` in pixels, and
  gets a test next to it. `size` is the width, except for the wordmark, which is sized by its height.
- An alias with no current caller is the normal state of this barrel, not dead code.

## Tests

`jest.config.js` runs the glyph tests (`npx jest` in this folder, or `nx test
@chatic/design-system-assets`). Image imports resolve to a file stub there.

## Swipe glyphs

`SwipeActionGlyphs.tsx` draws the room list's swipe actions on a 24 grid: a 1.8 outline in `currentColor` over the
same shape filled at 22%, so on a tinted circle the glyph reads as one colour in two strengths. The "off"
variants (`IconSwipeUnpin`, `IconSwipeBellOff`) cut a gap around their slash with a mask, so the slash stays
legible over the outline whatever the background; each glyph takes its own mask id. They sit beside the lucide
aliases rather than replacing `IconBell`, `IconLeave` or `IconTrash`, which other screens keep.
