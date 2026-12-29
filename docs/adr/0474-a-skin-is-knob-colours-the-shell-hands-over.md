# ADR-0474: A skin is a file of knob colours the shell hands over and the web computes

> Status: Accepted · Decided: 2026-12-29
> Scope: `apps/web/src/app/ui/theme/**` · `apps/web/src/app/runtime/ThemeApplier.tsx` ·
> `apps/desktop-studio/src-tauri/src/studio/**` · `libs/design-system/**` (mobile)
> Related: [ADR-0421](./0421-mobile-colours-are-eighteen-theme-knobs-and-block-kit-keeps-its-own.md)

## Context

DoU Studio could draw over the design tokens, and a set of tokens could be saved by name. Three things kept that from
being a skin:

- The Studio wrote finished token values itself. `buildTheme`, which derives every colour from eighteen knobs and
  moves body text that cannot be read, was called by its test only.
- One set of values covered light and dark alike, so a dark skin in light mode left parts of the app light.
- Some screens wrote colours straight into class names. Of 3,811 drawn colours on 38 screens in both modes, 305 did
  not follow any token. Most came from a few shared parts: the tab bar, the default avatar, the switch.

## Decision

1. **A skin is a JSON file of knobs**, `.dou-skin.json`, with separate `light` and `dark` colours. It holds no token
   that `buildTheme` derives, and no CSS.
2. **The web computes and applies it.** A shell only sets `window.CHATIC_APP_SKIN` and dispatches `dou:skin`. Another
   source of skins, such as a cloud or a person, can use the same entry.
3. **The Studio stores, imports and exports skins** and checks the file before saving. Token edits stay a separate
   layer above the skin.
4. **Screens draw with tokens only.** Exceptions are listed with a reason and a count in a unit test, and an e2e test
   swaps every token and fails on a colour that does not move.

5. **A skin may set the corner**, `radius`, a whole number of pixels from 0 to 20 for both modes. The web writes it as
   `--radius`, which every corner step is computed from. Text sizes stay out: they are about reading, not looks.

## Consequences

- A skin made before a token exists still colours it, because the token is derived.
- Some default colours moved slightly where a fixed grey or lime became the nearest token.
- The knob list exists in the web and in the Studio's Rust code. A Rust test reads the web's list and fails when they
  differ.
- `main-accent` and `code-inline` joined the derived tokens, so no colour of the app's own sits outside a skin. Block
  Kit cards keep their link, mention and code colours.
- Shadows stay black in every skin, and colours over photos and video stay white and black.

## Alternatives considered

- **Compute the tokens in the Studio.** It would need a second copy of the contrast rules, and no other shell could
  use it.
- **Export the saved token sets.** About fifty finished values with no light and dark; a new token would be missing
  from every old file.
