# ADR-0450: A chat range is complete only when the returned cursor reaches its floor

> Status: Accepted · Decided: 2026-12-22 · Implemented: `fix/payload-size-limit-feed-walk`
> · Scope: `libs/core/data/repositories`, `libs/runtime/core` (`runtime.sync`), `libs/runtime/react` (`useChatFeed`), `apps/web`'s chat catch-up,
> `apps/desktop-web`'s room feed, `libs/agent-tools`
> · Builds on: [ADR-0206](./0206-the-chat-cache-is-read-first-and-a-feed-page-vouches-for-its-whole-range.md) (what a page proves)

## Context

`chat.feed` answers by counting chat numbers down from a cursor and returns the lowest number it counted,
or 0 at the start of history. Every caller that wanted a range of numbers asked once and took the answer
for the whole range, because the server always counted as many numbers as it was asked for.

A server may also bound an answer by its size. Such an answer carries the newest part of the range and a
cursor above the range's lowest number, and the rest has to be asked for. Read as a whole range, it loses
messages with no error: a gap fill reports success with the older half missing, a catch-up leaves a hole
under the newest page, an agent asking for 50 messages gets 12.

A missing run of up to 10 numbers is not drawn as a gap, because most such runs are deletions. So a small
loss would also be invisible.

## Decision

**A caller that needs a range follows the returned cursor until it reaches the range's floor.** One
function does it, `walkFeed` in `@chatic/data-repositories`, and the gap fill, the re-check, the desktop's
hole fill, the web catch-up and the agent tools all use it.

- **Only the cursor decides.** Neither the number of rows nor the `limit` in the answer ends a walk; a page
  is short because of deletions too. A cursor of 0 is the only end of history.
- **The request does not change.** No new field is sent or expected. A server that answers whole ranges
  gets exactly the requests it got before, so the app can ship ahead of the server.
- **A walk is bounded**: 50 requests, a cursor that must go down, and a caller that can call it off.
- **A range left open is recorded and shown.** `unfinishedFeed` keeps the numbers a stopped walk did not
  reach, in memory, and a hole that holds one is drawn whatever its size.
- **The record is kept by the walk, not by the repository.** On the phone the repositories run in another
  process behind a fixed contract; a method for it would have changed that contract for a note only the
  screen reads.
- **The web catch-up is bounded by numbers, not by pages**: 250 below the newest page. Its older pages ask
  for 52 numbers, not 50, so a remainder of up to 10 numbers, which no divider would show, is closed
  within the same five requests.
- **The desktop fetches holes by itself** (`fillHoles`), because it draws no divider to press. The record
  of holes asked for and the limit of 50 requests belong to the room, not to a screen: a room and its open
  thread read the same holes.
- **A room's newest page is followed down behind the screen** when it is fetched on entry, on a return to
  the foreground, when the channel's head moves and at the tap on home: to the 20 numbers it asked for, and
  to the cache when 10 numbers or fewer would be left between them. "The cache" is its newest number from
  before the page was written; read after, it is the head and hides the hole. The first request does not wait
  for that read, and the caller gets the first page as soon as it lands.
- **That walk runs in the page, not in `fetchRoomFeed`.** On the phone `fetchRoomFeed` runs in the app's
  process and the screen in the web view, so a record of an interrupted walk kept there would never be
  drawn. Running it in the page needs no field added to the contract between them, and it works behind an
  app shell already installed, which a new web version cannot update.
- **The agent tools fail rather than list a hole**: a read whose walk did not finish is an error.

## Alternatives

- **Hide it in `ChatRepository.refreshList`.** Every caller would get whole ranges with no change, but
  scrolling up would wait for a full page where a part is enough, and a caller could not stop a walk or
  see that one had stopped.
- **Walk in `fetchRoomFeed` and send the interrupted range to the page.** It needs a new optional field, and
  an installed app shell would neither walk nor send it until it is updated.
- **Judge by the row count.** Wrong in both directions: deletions make a full answer short, and hidden
  rows make a cut one look full.
- **Lower the threshold for drawing a gap to one number.** Every deletion would flash a divider.

## Consequences

- Against a server that cuts, a range costs as many requests as it was cut into. Against one that does not,
  the count is unchanged, except where a hole used to be left: on the desktop, and on a room entry that
  stops just above the cache.
- A walk that fails on its first request records nothing: nothing new is known about the range.
- The record is lost on relaunch, as the answered ranges are. A hole of up to 10 numbers left by a stopped
  walk is then hidden until a re-check or a fill passes over it.
- An answer of a fixed length already left a hole of up to 10 numbers when the head was 21 to 30 numbers
  past the cache; a room entry now sends one more request in that case.
- The sync library's own reconnect catch-up already follows the cursor of every page that carries rows, down to its own
  floor, and is not changed.
