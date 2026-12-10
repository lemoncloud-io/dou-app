# Room search — a mode of the room, not a page

The search button in a room's header turns the room into a search of itself. The room stays mounted:
the header becomes a search field, the composer's slot becomes a result bar, and every step is a jump
in the room's own feed. Searching other rooms is the home search screen ([search](../search/README.md)). Decided in
[ADR-0415](../../../../../docs/adr/0415-searching-a-room-is-a-mode-of-the-room-not-a-page.md).

## What the mode looks like

| Slot          | Normal room      | Search mode                                                   |
| ------------- | ---------------- | ------------------------------------------------------------- |
| Header        | `ChatRoomHeader` | `RoomSearchHeader`: the field, Cancel, and two chips under it |
| Feed          | as is            | dimmed until the first step lands, then as is                 |
| Composer slot | the composer     | `RoomSearchNavBar`: "k of N" with older ∧ and newer ∨         |
| Jump pills    | as the room asks | hidden                                                        |

The chips under the field:

- **Search other rooms ›** (`chat.search.otherRooms`) — always shown. Opens the home search screen with the keyword.
- **☰ List N** (`chat.search.showList`) — shown only once the keyword has hits. Opens `RoomSearchResultsSheet`, the hits as a list.

Header and nav bar fade in over 200 ms, and the feed's dim fades the same way. Each turns off under
`prefers-reduced-motion`.

## Where the hits come from

`useRoomSearch` runs the device cache scan (`runtime.data.useGlobalCacheSearch`) for the room's own
cloud, debounced by 300 ms and from two characters on, and keeps only this room's rows. A hidden row or
a reaction event is not a hit. `roomSearchHits` then drops what is outside my join window and flattens
markup for the highlight. It returns two lists:

- **`all`** — every hit, newest first. The sheet lists these, thread replies included, with a badge.
- **`steps`** — top-level hits with a `chatNo`, newest first. These are what ∧ and ∨ walk, because the
  feed draws only these. A reply or an unsent message has no place in the feed to land on.

A reply in the list opens its thread. An unsent message is listed but cannot be picked: it has no
number to jump to. When every hit is a reply or unsent, the result bar says so and points to the list
(`chat.search.listOnly`) instead of saying nothing was found.

The search key (Enter) waits until the scan for the typed keyword has answered, then lands on the
newest step. Without that wait, a fast Enter jumped with the previous keyword's hits.

## Stepping

A step asks the jump store for the hit's `chatNo`. The room's `useMessageJump` loads older pages,
scrolls and highlights, as it does for a mention pill. ∧ goes older, ∨ goes newer, and neither runs past
the end. A list row that is a top-level hit closes the sheet and steps to it.

## Back

Native back closes the topmost open `role="dialog"` with an Escape keydown, so the order is:

1. the home search screen, if "Search other rooms" opened it;
2. the list sheet;
3. the keyboard;
4. search mode (the header's container is an open dialog and listens for Escape);
5. the room.

When the room unmounts while the mode is open — for the home search, a thread, settings, anything — it
holds the mode in `useRoomSearchStore` with the room and the history entry (`location.key`) it was
open on. Only a back return to that same entry reopens it, with the same keyword. A new visit to the
same room is a new entry, so it opens plain even while an older entry's hold is still stored. Cancel or
back out of the mode releases the hold.

The page stays mounted when it is reused for another room (a push tap, a 1:1 from a profile). All mode
state resets when the channel id changes, and a search key still waiting for its scan is dropped
rather than jumping the new room. Editing a message from the long-press menu closes the mode first,
because the edit bar lives in the composer's slot.

## The keyword

The last keyword of each room is kept in memory per cloud, account and room
(`useRoomSearchStore.lastQueryByRoom`). Opening the mode again shows it. Only a keyword long enough to
search is kept, and a relaunch starts empty.

## Tests

```bash
npx jest --config apps/web/jest.config.js roomSearch useRoomSearch ChannelRoomPage.profile
```

The scenario is `apps/web-e2e/src/specs/room-search.spec.ts`.
