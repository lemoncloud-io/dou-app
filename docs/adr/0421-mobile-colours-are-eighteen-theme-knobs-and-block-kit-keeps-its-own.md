# ADR-0421: Mobile colours are eighteen theme knobs, and Block Kit keeps its own

> Status: Accepted · Decided: 2026-12-14 · Scope: `libs/design-system/tokens/mobile/src/`,
> `libs/design-system/tokens/src/blockKit.css`, `libs/design-system/chat/core/src/`, `apps/web/src/app/ui/theme/`

## Context

The mobile web had 74 colour tokens in one flat layer: shadcn names, Figma swatch names (`point-blue`, `alert-red`)
and component names (`chip-ink`, `notify-ink`). Five navies, eight near-identical light greys and seven borders held
the same role under different names, and 26 tokens kept their light value in dark. One navy, `--brand-ink`, served as
a fill, as an icon colour and, through `--bubble-mine-foreground`, as the text on that fill, so dark mode could not lift
the icon without lifting the fill: the composer's `+` sat at 1.01:1. Block Kit cards borrowed app tokens
(`--link`, `--primary-ink`), so the mobile card showed a purple link and a blue mention while the Block Kit builder,
which exists to preview the card, showed blue and lime.

Custom themes are planned from three sources: presets made in Studio, a cloud's brand and a person's own choice. Any of
them may set any colour, including the delete, warning and unread colours.

## Decision

1. **Eighteen knobs, the rest derived.** A theme sets `background`, `card`, `foreground`, `brand`, `brand-glyph`,
   `primary`, `bubble-mine`, `bubble-other`, `link`, `destructive`, `warning`, `notice`, `mention`, `toast`,
   `media-tile` and the three attach-menu glyphs. Twenty-three more tokens (surfaces, text steps, borders, ring, the
   text on every fill, `bk-well`) are computed from them by `buildTheme()`. No app colour is fixed; only the three
   Block Kit hues (decision 5) are.
2. **Fill and glyph are separate knobs.** `brand` is the navy fill (avatars, send, audio), `brand-glyph` the navy that
   draws icons and text (the composer `+`, the bottom tabs). The bubble follows `brand` until a layer sets it.
3. **Layers merge, then one pass guards the result.** Default preset, chosen preset, cloud brand, person: a later layer
   overrides an earlier one knob by knob, per mode. `buildTheme()` then picks white or ink for text on each fill
   (white when it clears 3:1, or 4.5:1 for the bubble, which carries body text; button and badge labels on the
   other fills stay at 3:1, which keeps white on the default delete red), lifts body text and the lime ink to
   4.5:1 and links, glyphs and the delete colour to 3:1, reports every
   knob it moved, and warns when the delete or unread colour sits within reach of the brand, primary or bubble colour.
   It does not refuse a choice.
4. **The default theme stays in CSS** for first paint. A test holds `buildTheme(defaults)` equal to the CSS, both modes.
5. **Block Kit has its own group.** `--bk-link`, `--bk-mention` and `--bk-code` carry the builder's values in every app;
   `--bk-text`, `--bk-label`, `--bk-description`, `--bk-hairline` and `--bk-well` follow the host's ground. App themes
   do not reach the card's colours.
6. **Old names stay as aliases until their uses are renamed.** `legacy.css` maps each merged name to its new token, so
   this change moves no component class except where the old meaning was the defect.

## Alternatives

- **One owner per knob** (the cloud sets the brand, the person the bubbles). Clear, but a person could not fix a signal
  colour that clashes with a red brand. Rejected for layered override.
- **Fixed signal colours.** Safe, but a cloud whose brand is red could not tell its delete button apart.
- **Derive everything in CSS** with `color-mix()` and relative colour. Keeps one source, but cannot pick white or ink
  by contrast, and the 276 `bg-x/50` uses need HSL channel tokens.
- **Rename every use in the same change.** 713 class edits mixed with value changes make a visual regression
  impossible to review; the aliases split it.

## Consequences

- Dark mode is tuned by eighteen values in `mobile/src/dark.css`. The chat composer (`RichMessageInput`,
  `MessageInput`), the `+` attach glyph and the glass headers now follow the theme in dark.
- Light mode moves where names merged: secondary text 54% → 48% (now 4.5:1 on white); notification body
  (`notify-ink`) lighter and its context (`notify-muted`) darker; idle tabs 57% → 48%; the focus border navy instead of
  grey; chip and nav ink `#1C274C` → `#102346`; chip fill, secondary fill and borders on hue 220; the verified check
  `#007AFF` → `#2A7EF4`; the unread pill `348.6 100% 58.8%` → `350 100% 62%`; snackbar error text 74% → 75%.
- Mobile `primary-ink` means a lime ink at 4.5:1 on the page, card and muted grounds (`76 93% 24%`), close to desktop's; mobile link buttons and the
  checked switch edge turn from blue to lime.
- Block Kit cards in every app show the builder's link, mention and code colours; on desktop the mention moves from
  `76 80% 26%` to `76 62% 27%` (light) and `76 87% 49%` to `76 61% 48%` (dark).
- Renaming the 713 legacy uses and deleting `legacy.css` is follow-up work, as are the remaining hard-coded `dark:`
  colours outside the composers and headers.
