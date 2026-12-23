# ADR-0451: Old messages are backfilled slowly by an engine that knows no chat

> Status: Accepted · Decided: 2026-12-22 · Implemented: `feat/message-backfill`
> · Scope: `libs/runtime/core/src/engine/backfill`, `useBackfill` in `@chatic/runtime-react`, the `meta` marks in
> `@chatic/data-local`, the `sync.backfill.*` config keys, `apps/web`, `apps/desktop-web`
> · Builds on: [ADR-0206](./0206-the-chat-cache-is-read-first-and-a-feed-page-vouches-for-its-whole-range.md)
> (what a feed page proves), [ADR-0448](./0448-the-web-message-search-reads-packed-per-room-text-shards.md)
> (a search cheap enough for a full cache)

## Context

Message search reads the device's cache, and the cache holds only what a person opened or what arrived while
the app ran. A message from a room nobody scrolled up in is not found, and the screen cannot tell that from
a message that does not exist. There is no server search.

## Decision

**The app fetches the newest 1,000 messages of each room in the background, a page at a time, and remembers
which range of each room it holds.**

- **The existing feed request, at a low rate.** Pages of 50, five seconds apart, 20 a run, a run every ten
  minutes in front, 300 a day for each device, cloud and user. All are config keys the server can change.
- **It yields to the person.** It stops while a room's feed or a send is waiting, during a place or cloud
  switch, in the background, and without a verified socket. The open room is left to its own feed.
- **Progress is a range per room**, stored in the cache's `meta` rows beside the messages and forgotten when
  they are cleared. It is separate from the sync cursors, which mean "changes received up to this time".
- **The engine is generic and its policies are parts**: order, depth, gates, budget, progress and schedule
  are interfaces. The engine never asks what kind of thing it fills.
- **The desktop search moves to the shared cache search**, limited to the newest 200 matches of the cloud, as the
  web's is. A search in one room has no limit, as the web's room search has none.

## Alternatives

- **Fetch on search.** The first search would wait for hundreds of pages, and would send them all at once.
- **Fetch everything at sign-in.** It competes with the first screen for the socket and loads the server when
  many people sign in together.
- **Use the sync cursor as progress.** It is a time, not a range of numbers, and it expires; both meanings
  would break.
- **Work out progress from the cached rows.** A deleted message leaves a missing number, so a room with
  deletions would look unfinished for ever.

## Consequences

- A search finds old messages only as far as the backfill has come. With 300 pages a day, that is at most
  15,000 messages a day in one cloud.
- Caches grow to about 1,000 messages a room.
- Rooms of other places are filled when their place is selected.
- The desktop search no longer reads each room in turn, so its limit on the number of rooms is gone; a match
  older than the newest 200 is not listed. Those 200 are matched against the stored content, so matches in other
  places and in the markup of block messages use some of them up.
