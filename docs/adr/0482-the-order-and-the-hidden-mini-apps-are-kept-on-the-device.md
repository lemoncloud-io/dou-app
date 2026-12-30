# ADR-0482: The order and the hidden mini apps are kept on the device

> Status: Accepted · Decided: 2026-12-30 · Implemented: `feat/mini-app-arrange`
> · Scope: `apps/web/src/app/features/miniapps/` · `libs/foundation/config/src/registry/ui.ts`
> · The module doc is [apps/web miniapps](../../apps/web/docs/feature/miniapps/README.md#arranging--miniappsarrange)

## Context

The tab lists every mini app of the open cloud, newest first, and each person's favorites
([ADR-0481](./0481-a-mini-app-has-a-detail-screen-and-each-person-their-favorites.md)). People want their own order
and to put away what they do not use. The server keeps which mini apps are favorites, not an order, and nothing
about hiding.

## Decision

1. **The order, the hidden ones, the favorites order and whether the favorites card shows are one config row on the
   device**, `ui.miniAppArrangement`, with an entry for each cloud.
2. **An order is kept only once it was changed.** Until then the tab keeps its own, and hiding is not a change of
   order. A mini app the kept order does not know comes first.
3. **Arranging is a draft until Done.** Undo returns one mini app to its place without touching later changes.
4. **A touch drag starts after a hold**, so the grid still scrolls under a finger. It uses `@dnd-kit`, which the
   desktop web already ships.
5. **The search still finds hidden mini apps**, in the same order.

## Alternatives

- **Keep it on the server.** It would follow the person to another phone. The server has no place for it, and the
  product decision was the device.
- **Key it by the account as well.** Two accounts on one phone would not share it. The other per-place rows
  (`ui.pinnedChannels`) are not keyed so either.
- **Store a position for each mini app.** A new one would need a number between others; a list of ids says the same.

## Consequences

- Another device, or a reinstalled app, starts from the default order with nothing hidden.
- A favorite removed and added again on another device returns to the place this device had for it.
- The device's own back button leaves the screen without asking, as on the registration and edit screens.
