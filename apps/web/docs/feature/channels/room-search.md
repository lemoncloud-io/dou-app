# Room search — a mode of the room, not a page

The search button in a room's header turns the room into a search of itself. The room stays mounted:
the header becomes a search field, the composer's slot becomes a result bar, and every step is a jump
in the room's own feed. Searching other rooms is the home search screen ([search](../search/README.md)). Decided in
[ADR-0415](../../../../../docs/adr/0415-searching-a-room-is-a-mode-of-the-room-not-a-page.md); thread replies became
steps in [ADR-0417](../../../../../docs/adr/0417-a-room-search-steps-onto-thread-replies-through-their-root.md).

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
- **`steps`** — every hit with a `chatNo`, newest first, replies included. Each step has a `landingNo`: its
  own number, or for a reply the number of its root (`rootNo`), since the feed draws the root and not the
  reply. A reply whose root is before my join, or whose root id cannot be read, is not a step.

A reply in the list opens its thread on that reply. An unsent message is listed but cannot be picked: it has
no number to jump to. When no hit is a step, the result bar says how many are in the list only
(`chat.search.listOnly`) instead of saying nothing was found.

The search key (Enter) waits until the scan for the typed keyword has answered, then lands on the
newest step. Without that wait, a fast Enter jumped with the previous keyword's hits.

## Stepping

A step asks the jump store for the step's `landingNo`, with the keyword. The room's `useMessageJump` loads
older pages, scrolls and highlights, as it does for a mention pill, and marks the keyword in the landed row
(below). ∧ goes older, ∨ goes newer, and neither runs past the end. A list row that is a top-level hit
closes the sheet and steps to it.

### A reply step

When the current step is a reply, the root it landed on says why:

- the root's `ThreadFooter` takes `searchMatch`: an outline, the `chat.search.matchInThread` badge and the
  reply's text with the keyword in bold. Tapping that line opens the reply;
- the result bar adds `chat.search.threadReplyStep` after "k of N" and an **Open in thread ›** button
  (`chat.search.openInThread`).

Opening the reply, from either place or from the list, navigates to `thread?chatNo=<reply>&q=<keyword>`.
`ThreadPage` reads both once, asks the jump store for the reply inside the thread with the keyword, and
strips them from the URL. Before leaving, the room records the step (`holdStep`) so the hold carries it even
when the room unmounts in the same tick.

### The keyword mark

`utils/searchKeywordMarks.ts` finds the keyword in the landed row's message text — the elements tagged
`data-search-text` in `ChannelMessageRow`, never the sender name, time, badges or thread summary — and registers
the ranges as the `search-keyword` highlight (CSS Custom Highlight API); `styles.css` paints
`::highlight(search-keyword)` with the primary colour. It matches a case-insensitive pattern on the original
text, because lower-casing can change a string's length ("İ") and move the offsets. The markup is never changed,
so every message renderer gets it. A match split across two text nodes (half of it bold, say) is not marked.
Where `CSS.highlights` is missing, nothing is marked; Playwright's WebKit has the API but paints nothing, so a
WebKit screenshot never shows the mark. The mark is replaced by the next landing and cleared when the keyword
changes, the jump's screen unmounts or the mode closes. Closing the mode also drops a keyword jump of this room
that is still loading pages, so it cannot land and mark after Cancel.

### Motion

- Header and result bar enter with a spring (`ease-spring`, `cubic-bezier(0.34, 1.56, 0.64, 1)`, the
  `spring` motion token) and a short slide; the chips under the field zoom in. On Cancel, the room header and
  composer slide back in the same way. Only Cancel plays that return, and only in the room it was pressed in:
  a mode closed by a room change or an edit does not.
- "k of N" slides in from the side it moved toward: from above for an older step, from below for a newer one.
  The thread button and the thread-summary outline zoom in on the same spring.
- Every jump (search steps, mention pills, notifications) glides when its row is within two screens. A farther
  row that was already loaded is first reached without animation to three quarters of a screen away, then
  glided the rest, so a long jump still reads as movement; see [chat room](./chat-room.md). The quiet
  room-entry landing never glides.
- The row highlight scales in from 96% on the spring while it fades in.

Everything here is off under `prefers-reduced-motion`.

## Back

Native back closes the topmost open `role="dialog"` with an Escape keydown, so the order is:

1. the home search screen, if "Search other rooms" opened it;
2. the list sheet;
3. the keyboard;
4. search mode (the header's container is an open dialog and listens for Escape);
5. the room.

When the room unmounts while the mode is open — for the home search, a thread, settings, anything — it
holds the mode in `useRoomSearchStore` with the room, the history entry (`location.key`) it was open on and
the current step's hit id. Only a back return to that same entry reopens it, with the same keyword, and lands
on that step again once the scan answers. A new visit to the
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
npx jest --config apps/web/jest.config.js roomSearch useRoomSearch RoomSearchNavBar ThreadFooter useMessageJump ChannelRoomPage.profile
```

The scenario is `apps/web-e2e/src/specs/room-search.spec.ts`.
