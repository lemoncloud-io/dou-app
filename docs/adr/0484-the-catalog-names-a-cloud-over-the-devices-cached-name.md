# ADR-0484: The catalog names a cloud over the device's cached name

> Status: Accepted · Decided: 2026-12-30
> · Scope: `apps/web/src/app/features/home/` · `apps/web/src/app/utils/cloudNameHold.ts` ·
> `apps/web/src/app/hooks/useUpdateCloudProfile.ts` · `libs/runtime/react/src/data/hooks/useCloudSessionCatalog.ts`
> · Amends: [ADR-0221](./0221-cloud-get-and-update-go-to-the-relay.md) — the cached name no longer wins on web home

## Context

Web home named a cloud by the device's cached name first and the relay catalog second, so that a rename
showed at once while the relay's list still answered with the old name. The cost was that an owned cloud's
cached name was never refreshed: after a rename on another device, this one kept the old name for good,
and only logged that the two differed.

## Decision

1. Once the catalog has answered, its name wins in home's header and switcher. The cached name is used until then.
2. A rename made on this device is held while it saves, and against any catalog read that **started** within five
   seconds of the save. The start of the read decides, not its answer: a slow answer can carry the old name.
3. When the names differ and nothing is held, home writes the catalog's name into the cache. Screens that read the
   cached name (cloud management, search) are corrected by that write and keep their own order.
4. The divergence warning is sent only when the names still differ after the write.

## Consequences

- A rename on another device shows here with the next catalog read.
- The hold is kept in memory. A reload within the relay's lag can show the old name until the next read.
- Desktop web keeps the cached name first.

## Alternatives considered

- **Keep the cached name first and refresh it on entering a cloud.** Rejected: a cloud that is listed but not
  entered would keep its old name.
- **Let the catalog win with no hold.** Rejected: the old name would come back for a moment after every rename.
