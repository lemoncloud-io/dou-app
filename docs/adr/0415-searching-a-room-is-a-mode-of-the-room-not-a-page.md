# ADR-0415: Searching a room is a mode of the room, not a page

> Status: Accepted (decision 2, steps only through top-level messages, is Superseded by [ADR-0417](./0417-a-room-search-steps-onto-thread-replies-through-their-root.md), which steps onto replies through their root; the rest stands) · Decided: 2026-12-10 · Scope: `apps/web/src/app/features/channels/`, `apps/web/src/app/features/search/`, `apps/web/src/app/stores/useRoomSearchStore.ts`

## Context

The room header's search button opened the home search page with a room scope (`/search?channel=<id>`). A hit
then had to get back into the room: a top-level message asked the jump store and went back, a reply replaced
the page with its thread, and a fresh tab pushed `room?chatNo=`. The page also carried a second mode of its own,
with its own scope line, "search all chats" chip, staggered rows and tests. Finding a word in the room you are
reading took two screens, and walking from one hit to the next meant going back to the list each time.

## Decision

1. **The search button turns the room into a search of itself.** The header becomes a search field with Cancel,
   the composer's slot becomes a result bar ("k of N" with older and newer), and the feed stays mounted. Every
   step is a jump in the room's own feed through the jump store, as a mention pill is.
2. **The steps are only the hits the feed draws.** Top-level messages with a `chatNo` are stepped through. A thread
   reply is listed in the list sheet and opens its thread, because the feed has no row to land on for it; an
   unsent message is listed but cannot be picked.
3. **Two chips sit under the field.** "Search other rooms" is always shown and opens the home search screen with
   the keyword. "List N" appears once there are hits and opens them as a sheet inside the mode.
4. **Back peels one layer at a time:** the home search screen, the list sheet, the keyboard, the mode, the room.
   The mode is an open dialog to the native back handler. Leaving the room for another page while in the mode
   holds it open in memory for that history entry, and only a back return to that entry reopens it with the
   same keyword.
5. **The home search page loses its room scope.** `?channel=` is gone, with its scope line, chip and the room-only
   handling of results.

## Alternatives

- **Keep the room-scoped search page.** Each hit costs a back and a re-entry, and the page keeps two modes.
- **Open the room-scoped page from the first keystroke.** Still a second screen, and stepping between hits
  still goes through the list.
- **Step through replies by opening their threads.** Each step would leave the room, and the next step would
  have to come back to it.
- **Persist the held mode in config.** A relaunch would reopen a room in search mode nobody remembers starting.
