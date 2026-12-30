# ADR-0484: A mini app needs a name and a link alone, and runs under its thumbnail

> Status: Accepted · Decided: 2026-12-30 · Implemented: `feat/mini-app-optional-details`
> · Follows: [ADR-0480](./0480-a-mini-app-is-registered-with-its-images-and-descriptions.md) (replaces decisions 1 and 3),
> [ADR-0465](./0465-a-registered-mini-app-runs-under-a-bar-with-its-name-and-a-menu-for-whoever-registered-it.md)
> · Scope: `apps/web/src/app/features/miniapps/` · `libs/runtime/core/src/api/avatar/avatarHost.ts`
> · The module doc is [apps/web miniapps](../../apps/web/docs/feature/miniapps/README.md#the-details)

## Context

Registration refused to finish without two images and two descriptions. The server requires only a name and an
address, and every screen already draws a mini app that has nothing more: the first letter for an icon, and no
line for a missing part.

A registered thumbnail was drawn on the web's screens but not over the running mini app. The bridge has taken an
icon address since ADR-0465 and nothing sent one, so the bar and its menu always showed the first letter.

## Decision

1. **Only the name and the address are required.** The thumbnail, the cover and both descriptions say
   "(optional)" in their labels, and an empty one is no error.
2. **A description may be emptied when editing.** An image can be replaced but not removed, as there is no
   control for it.
3. **Opening a mini app sends the address of its thumbnail** as `miniApp.icon`, read with `upload.read` at the
   press. The shell takes an https address, so neither the page's cached copy nor a data URL can be sent.
4. **The thumbnail never holds up or prevents an opening.** Without an address within a second, or with one the
   shell would refuse (not https, or over 2048 characters), the mini app opens with its first letter.

## Alternatives

- **Require the thumbnail alone.** The grid would look fuller. Somebody with a link and no picture still could
  not register.
- **Read the addresses with the list.** Pressing would not wait. It is one request per mini app each time the tab
  opens, for addresses that expire.

## Consequences

- An opening waits for one short request when there is a thumbnail, at most a second.
- The Studio tools cannot drive the file picker, which had blocked every scenario that registers a mini app.
  Those run again.
- A phone app or DoU Studio built before ADR-0480 still drops the image when it saves or reads a mini app, so
  the letter stays there until it is updated.
