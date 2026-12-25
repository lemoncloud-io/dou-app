# ADR-0464: The mobile emoji sheet is one searchable list that rises with its scroll

> Status: Accepted · Decided: 2026-12-24 · Implemented: `feat/emoji-sheet-search`
> · Scope: `apps/web` `EmojiPickerSheet`, `searchEmoji` and `public/locales/*/emoji-keywords.json`,
> `RisingSheet` in `libs/design-system/patterns/mobile`, `scripts/generate-emoji-names.js`
> · Extends: [ADR-0291](./0291-emoji-pickers-name-each-emoji-from-generated-cldr-tables.md)

## Context

The mobile picker split 894 emoji over nine tabs in a sheet fixed at half the screen, with no search.
Finding one meant guessing its category and scanning 20px glyphs. The recents were a tab of their own, one
more tap away. Picking an emoji already reacted with withdraws the reaction, and nothing in the sheet said
which those were. The grid also scrolled in a container `BottomSheet` was not told about, so its drag to
dismiss always believed the list was at the top.

The names from ADR-0291 are not enough to search. In Korean, `축하` (congratulations), `박수` (applause), `최고`
(best), `감사` (thanks) and `커피` (coffee) match no short name at all.

## Decision

**The sheet is one list — a row of recents, then every category — with a search field above it, and it rises
with that list's scroll.**

- **Keywords come from the same generated source as the names.** `emojibase-data` carries CLDR's keywords for
  each emoji; `yarn generate:emoji-names` now writes them for `apps/web` as an `emoji-keywords` namespace. The
  five words above then find 17, 2, 2, 4 and 1 emoji. Search runs on the device; no query leaves it.
- **The rise is native scrolling.** `RisingSheet` puts a transparent spacer above the surface inside a single
  scroller. The sheet follows the finger and the list continues in the same gesture, with the platform's own
  momentum and no height animated from script.
- **A new component, not a mode of `BottomSheet`.** `BottomSheet` moves by a transform and scrolls inside; this
  one moves by scrolling. Its pull down needs touch events for the same reason. They share the dismissal rules in
  `sheetDrag.ts`.
- **Scrolling never re-renders the grid.** Only the header follows the current category.
- **The sheet marks my reactions**, from the tallies the page already holds.

## Alternatives

- **Keep the tabs and enlarge the glyphs.** Leaves the guessing, which is the slow part. Rejected.
- **Snap between two heights with a drag handle.** Two gestures for one intention, and the list stops dead at the
  boundary. Rejected.
- **An emoji picker package.** Brings its own data, styling and curation, against ADR-0093 §7. Rejected.
- **Write search words by hand.** Two languages by 894 emoji, when CLDR's are reviewed and already licensed here.
  Rejected.
- **Virtualise the grid.** `content-visibility: auto` skips painting what is off screen without breaking the
  smooth scroll to a section. Kept in reserve.

## Consequences

- The first opening downloads about 20 KB more per language (gzip), then uses the local cache.
- CLDR keywords are broad: `축하` also returns fireworks and bouquets. Ranking puts exact terms first.
- The desktop picker is unchanged; the script writes no keywords for it.
