# ADR-0459: The agent event source reports the message numbers it did not deliver

> Status: Accepted · Decided: 2026-12-24 · Implemented: `feat/agent-events-coverage-gap`
> · Scope: `libs/features/agent-tools` (`runtimeBackend.subscribe`, the event log, `events_list`, `events_wait`),
> `apps/cli` (the `rooms` event stream, `dou events`)
> · Builds on: [ADR-0450](./0450-a-chat-range-is-complete-only-when-the-returned-cursor-reaches-its-floor.md) (when a range is complete),
> [ADR-0418](./0418-the-dou-command-owns-profile-folders-engine-lifetimes-and-event-subscriptions.md) (event subscriptions)

## Context

The engine tells a reader about new messages by watching each room's newest message number. When the number
moves, it reads the messages after the last number it saw and hands them on in order. It reads at most the
newest 50 of them, and then counts the room as seen up to the newest number.

So a room that gained 120 messages while the socket was down produced 50 events and no sign of the other 70.
A read that failed part of the way produced whatever the cache held and no sign of the rest. A reader that
keeps its own position, such as a program that acts on every mention, took the highest number it had received
for a range it had covered.

The 50 was also applied loosely: when the cache lacked one of the newest 50, an older cached message was
delivered in its place and the missing one was never asked for.

## Decision

**The engine keeps its bound of 50 messages per jump and reports every message number it did not deliver;
the reader fills what it needs.**

- **A gap is `{ channelId, from, to, reason }` in message numbers.** `capped` is the run below the newest 50.
  `unread` is the run a read did not reach. When a read stops or fails, the engine delivers the unbroken run of
  messages it holds down from the room's newest number, joined with what the walk did read, and reports
  everything below.
- **A number is delivered or inside a gap, never both, never neither.** Messages the cache holds inside an
  unread run are left to the gap, so a gap is one run the reader can fill by number, without comparing ids.
- **A gap takes a place in the event sequence.** The event log gives it a `seq` like a message, before the
  messages above it, so `events_list`, `events_wait` and the `rooms` stream show it in order and apply the same
  room permission to it.
- **Claude channel notifications carry no gap.** A notification is one message for a person to answer; a run
  of numbers is not. A client that only listens to notifications therefore does not learn that a mention lay
  in a gap, and has to read events to find out.
- **The reader fills a gap with `messages_read`**, the read path that already has the room permission and the
  rate limit: `before: to + 1`, then `before` lowered by `limit` until it reaches `from`. Each call reads the
  `limit` numbers below `before` to the end or fails, and the reader keeps the messages whose numbers are among
  those and inside the gap.
- **`events_list` and `events_wait` also report events the log dropped**, as `lost: { from, to }` in `seq`,
  which the `rooms` stream already did for its own buffer. Only events of rooms the reader may read count, and
  a wait returns a loss at once.

## Alternatives

- **Read every missed message and deliver them all.** The reader stays simple, but a profile started after a
  week away would send up to 50 requests per room and push thousands of events through a 500-event log, which
  then needs a loss notice anyway. Most readers want the newest messages and a way to know what they skipped.
- **Raise the bound.** Any bound is passed by a long enough absence; the silence is the defect, not the number.
- **A separate tool that answers what was skipped.** It reports the state at the time of the call, so a reader
  cannot tell whether a message it holds came before or after the skip.
- **Deliver cached messages that lie inside an unread run.** Nothing known is held back, but a gap stops being
  one run, and a reader has to compare ids to fill it.

## Consequences

- A reader that ignores gaps behaves as before, apart from one event kind it did not know.
- A gap can span numbers that hold no message for the reader: deleted messages, reactions, edits, the reader's
  own messages. Filling it can return fewer messages than it spans.
- A message the engine holds below a missing number is reported, not delivered, and the reader reads it
  again when it fills the gap.
- `messages_read` tops a page up with older cached messages where numbers were deleted, so a page can hold
  messages below the numbers it read, some of them again on the next page. A reader steps by `limit` and keeps
  by number; a later change may return the number a page read down to.
- `lost` never covers an earlier run of the engine. A cursor above the newest `seq` starts again from 0; an old
  cursor at or below it is not noticed, and a later change may add a run id to the page.
- Gaps are kept in memory with the event log and are lost on restart, as the events are.
