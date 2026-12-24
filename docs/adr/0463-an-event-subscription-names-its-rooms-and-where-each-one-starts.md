# ADR-0463: An event subscription names its rooms and where each one starts

> Status: Accepted · Decided: 2026-12-24 · Implemented: `feat/agent-events-room-subscription`
> · Scope: `libs/features/agent-tools` (`runtimeBackend.subscribe`, the event log, `createAgentTools`),
> `apps/cli` (`dou/events/subscribe`, the `rooms` event stream, `dou events`)
> · Builds on: [ADR-0459](./0459-the-agent-event-source-reports-the-message-numbers-it-did-not-deliver.md) (coverage gaps),
> [ADR-0462](./0462-the-agent-event-source-says-its-scope-and-state-in-the-event-sequence.md) (scope and state),
> [ADR-0418](./0418-the-dou-command-owns-profile-folders-engine-lifetimes-and-event-subscriptions.md) (event subscriptions)

## Context

A connection that subscribed to `rooms` got every readable room, from the moment it subscribed.

- A reader that follows one room had to receive and drop the rest.
- A reader that was away, or whose engine restarted, had no way to say where it had stopped. `seq` starts
  again at 1 with every engine run and counts events, not messages, so it cannot be carried across a
  restart. What the reader missed it had to work out and read by itself.
- A reader that attached after the source had settled was not told the state it was in.

The message number of a room is the one position that survives a restart and that the reader, not the engine,
knows: the engine can tell what it sent, only the reader knows what it handled.

## Decision

**`dou/events/subscribe` takes the rooms to follow and, for each, the last message number the reader handled.
The engine answers with what came after it, under the gap rule, and then continues live above that number.**

- **`follow` is a list of up to 100 rooms**, each named once, as a room id or `{ roomId, after? }`. With it
  the connection gets the `rooms` lines of those rooms only, and every status line that names no room.
  Without it nothing changes. It needs the `rooms` stream; on a connection without it the call is refused.
- **`after` is a message number.** The engine takes the room's head, the number its live delivery continues
  from, and reads the messages above `after` up to the head: the newest 50, and a `capped` or `unread` gap
  for the rest, as for a live jump. With `after` at or above the head nothing is replayed.
- **Replayed lines go to that connection only**, as `{ stream: 'rooms', replay: true, at, profile, data }`
  with no `seq`: they are not events of the stream and never enter the log or reach another reader. `data`
  has the shape of a live line. Read permission is checked again when each is written.
- **Replay and live meet without a hole or a repeat.** The connection's `rooms` lines are held while its
  rooms are read, and the replayed lines are written first. A live message or gap of a followed room is then
  sent only when its number is above that room's floor: the higher of the head and `after`. A live gap is
  placed by its last number, since a jump lies wholly below the head or wholly above it.
- **A room named without `after` is only filtered by room.** Nothing was replayed, so nothing can repeat,
  and its live lines are sent as they would be without `follow`.
- **The answer says what happened**: `followed: [{ roomId, head, replayed, reason? }]`, where `replayed`
  counts messages, and `status`, the source's current state. `events_list` and `events_wait` return
  `status` too. `head: null` comes with a reason:
    - `not-ready`: the source has not listed its rooms for this scope. A replay waits up to 10 seconds for
      that; past it the room is on the list but nothing of it is sent, and the reader sends `follow` again
      when the `ready` status line arrives. `dou events` does.
    - `not-watched`: not a room of this cloud for this user.
    - `not-readable`: the profile's settings do not allow reading it, or its tier is `off`.
- **The engine stores no position.** A reader that wants to continue keeps the highest message number it
  handled per room and sends it again: after a restart, and after a status line that ends the scope
  (`invalidated` with no room), since the source starts the next scope at its newest numbers.
- **`dou events --follow <room>[=<number>]`**, repeatable, is the same from the command line. The number is
  set off with `=` because the id of a 1:1 room is two user ids joined by `@`. Against an
  engine that does not know `follow` it stops instead of printing every room.

## Consequences

- A reader that restarts, or whose engine restarted, continues with one call and no arithmetic over `seq`;
  when it calls before the engine has listed its rooms, the call waits for the listing.
- A replay is bounded like a live jump: at most 50 messages a room, the rest as a gap the reader fills with
  `messages_read`. A subscribe that names 100 rooms far behind makes up to 100 reads of 50, one after
  another, and the connection's other calls wait behind it. The call is not metered: the socket belongs to
  the profile's owner, and the read limit of the tools would refuse a legal list of rooms.
- Lines can reach the connection before the answer to the call; `replay: true` marks them.
- Own messages are replayed only for a connection that asked for own messages.
- A second `follow` on the same connection replaces the first, its waiting replayed lines included, and
  replays again; a call without `follow` leaves it. To go back to every room, unsubscribe and subscribe
  again.
- A room the profile joins later is not followed until the reader names it.
- `events_list` and `events_wait` do not take rooms or a start: their cursor is the log's `seq`, and a reader
  of them fills from a gap or from `messages_read` as before.
- A replay the scope outlives is dropped for the room being read (`not-ready`); lines already read for
  earlier rooms of the same call are still written, before the `invalidated` line.

## Alternatives

- **Store the reader's position in the profile folder.** What the engine sent and what the reader handled
  are different facts; a stored `seq` would vouch for lines the reader may have dropped.
- **Make `seq` survive a restart.** It would still count events of every room and every kind, not what a
  reader of one room handled, and it would need the log on disk.
- **Replay everything above `after`.** A reader away for a week would get thousands of lines and as many
  reads at once; the bound and the gap already exist.
- **Put replayed messages into the stream.** Every other subscriber would receive old messages as new.
- **A separate replay call.** The reader would have to order two answers against the live lines itself; the
  hole between them is what the call is meant to close.
