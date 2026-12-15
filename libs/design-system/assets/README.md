# @chatic/design-system-assets

The icon set and the brand images, shared by every web surface. Tags: `layer:ui`, `platform:web`,
`formfactor:any`.

```text
src/icons/    Icon* aliases over lucide-react, plus the Figma-exported glyphs that have no lucide
              equivalent (duotone thread, pin, gallery, tier, nav, notify, file-kind…), one per file
src/images/   brand marks and illustrations, exported as bundler-resolved URLs
              (douLogo, douMark, defaultPlaceAvatar, douHomeAvatar,
              myCloudIllustration); the DoU wordmark is the glyph IconDouWordmark, so it takes
              the theme's colour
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
