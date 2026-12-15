# ADR-0424: An open sheet lifts the snackbar above it, or to the top of the screen

> Status: Accepted · Decided: 2026-12-14
> · Amends: [ADR-0160](./0160-the-mobile-snackbar-sits-at-the-bottom-and-screens-lift-it-over-their-bars.md) — a
> bottom sheet is one more surface that lifts the snackbar, and the snackbar now stops below the status bar
> · Scope: `libs/design-system/primitives/src/components/ui/toaster.tsx` ·
> `libs/design-system/patterns/mobile/src/overlay/BottomSheet.tsx`
> · The module docs are [primitives](../../libs/design-system/primitives/README.md),
> [patterns/mobile overlay](../../libs/design-system/patterns/mobile/docs/components/overlay.md) and
> [apps/web layout shell](../../apps/web/docs/shell/layout-shell.md#snackbar-clearance---toast-lift)

## Context

The snackbar rests 16px above the bottom edge, or 8px above the tallest bar that asks for a lift
([ADR-0422](./0422-the-mobile-snackbar-closes-on-its-own-timer-just-above-the-bottom-bar.md)), in front of everything. A bottom sheet fills the
bottom of the screen with rows of its own, so a snackbar raised from inside the sheet sat on one of those rows. In
the cloud list, a link that failed raised a six-second error snackbar ([ADR-0418](./0418-the-mobile-snackbar-is-one-grey-and-an-error-stays-until-read.md)) right over the row's Link button:
a retry tapped in that time landed on the snackbar and did nothing. The same holds for any sheet whose action
reports its result in a snackbar.

## Decision

1. **A shown `BottomSheet` publishes its own height through `useToastLift`**, less its safe-area padding, so the
   snackbar rests 8px (`SNACKBAR_BAR_GAP_PX`) above the sheet's top edge, over the dimmed backdrop. The lift goes once the sheet's panel has
   left the screen, not when it starts closing, so a snackbar raised by the action that closes the sheet appears above
   the closing sheet and settles afterwards instead of popping up mid-screen. A sheet shown as a centred panel in the
   desktop shell's wide column publishes nothing, and a sheet that lifts the snackbar from its own content passes
   `liftsSnackbar={false}`: `PhotoGridSheet` keeps it above its pick footer, since the top of that sheet is the album
   row.
2. **The snackbar never rises past the status bar.** The toaster measures what it is showing (`--snackbar-stack`)
   and the visible height (`--snackbar-room`, from `innerHeight`, so a browser toolbar is left out), and caps its
   offset at `SNACKBAR_CEILING`: that height less `--safe-top`, 16px and the stack. A sheet too tall to leave room
   above it therefore puts the snackbar at the top of the screen.

## Consequences

- No action row inside a sheet is covered by the snackbar it raised, so retrying right away works.
- On a tall sheet the snackbar covers the top of the sheet for its time, or until it is swiped away or closed: the
  title and its close button, or the first content row of a `hideHeader` sheet. The close button stays reachable by
  swiping the snackbar away or closing it, and the rows a sheet's actions live on stay clear, which is the trade this
  decision makes.
- The cap protects every lift, not just sheets: a tall lift that once pushed the snackbar off the top edge now
  stops below the status bar.
- The snackbar still slides in from the bottom, so on a tall sheet it travels across the sheet to reach the top.

## Alternatives

- **Show a sheet action's error inside the row instead of a snackbar.** Rejected: it fixes one screen and leaves
  every other sheet with a covered row.
- **Put the snackbar at the top whenever a sheet is open.** Rejected: a short sheet has room above it, and there
  the snackbar covers nothing of the sheet.
- **Shorten the error snackbar while a sheet is open.** Rejected: [ADR-0418](./0418-the-mobile-snackbar-is-one-grey-and-an-error-stays-until-read.md) keeps an error up long enough to read,
  and a shorter one still blocks the first tap.
