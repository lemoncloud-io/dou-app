# ADR-0462: The agent event source says its scope and state in the event sequence

> Status: Accepted · Decided: 2026-12-24 · Implemented: `feat/agent-events-scope-and-status`
> · Scope: `libs/features/agent-tools` (`runtimeBackend.subscribe`, the event log, `events_list`, `events_wait`),
> `apps/cli` (the `rooms` event stream, `dou events`)
> · Builds on: [ADR-0459](./0459-the-agent-event-source-reports-the-message-numbers-it-did-not-deliver.md) (coverage gaps in the same sequence),
> [ADR-0418](./0418-the-dou-command-owns-profile-folders-engine-lifetimes-and-event-subscriptions.md) (event subscriptions)

## Context

The engine hands a reader the new messages of the signed-in person's rooms. It read the cloud and the person
only when it rebuilt its room watch, at most once a minute, and it never told the reader about either.

- A read started in one cloud could finish after a switch to another and be delivered as if it belonged to
  the new one. The per-room numbers of the old cloud stayed and were compared with rooms of the new one.
- A sign-out, a switch of cloud or account, and a room the person left were silent. So was a closed
  connection: a reader could not tell a quiet room from a source that was not receiving.
- A message did not say which cloud it came from.

A reader that acts on what it receives, such as a program that answers mentions, has to know which of its
messages came before a break and which after, and when what it holds no longer applies.

## Decision

**The source reports its scope and its state as events in the same sequence as the messages, and drops
everything that belongs to a scope that ended.**

- **The scope is `{ cloudId, userId }`**, the active cloud and the person's id in that cloud. Every cloud
  gives an account its own id, so the id is read for the cloud, not from the active token. A message event
  and a coverage gap name their `cloudId`.
- **A status event is `{ seq, kind: 'status', status: { state, scope, reason?, channelId? } }`.** The states:
    - `catching-up`: the source started for this scope, or its connection came back; it has not listed the
      rooms since, or a read is in flight. It is said before the rooms are asked for, so a listing that
      keeps failing leaves the source here.
    - `ready`: the rooms were listed since then and no read is in flight.
    - `disconnected`: the active cloud's chat connection is not connected and verified.
    - `invalidated`: the scope ended. `reason` is `signed-out` when nobody is signed in and the cloud is the
      same or fell back to the relay, as a sign-out leaves it; else `cloud-changed` when the cloud differs;
      else `account-changed`. The next scope starts with its own `catching-up`, once the new cloud has an
      id for the person.
- **A room that left the list is an `invalidated` with `reason: 'room-left'` and its `channelId`.** It ends
  that room only and does not change the state. It is said only when two listings in a row from the room
  sync lack the room: the fallback listing can miss rooms, and one synced listing can be read from a cache
  that was just cleared. A listing with no rooms at all is answered by the fallback, so leaving the last
  room is not reported. A room still being created is not listed. The room's
  number is kept, so a room that comes back is followed from where it was, under the gap rule. A return is
  not announced; its messages arrive again.
- **A scope change discards the old scope's work.** The per-room numbers are dropped, and a read or delivery
  in flight is thrown away: every result is checked against the current scope before it is handed on. The
  new scope takes each room's newest number as its start. The event log drops the ended scope's messages
  and gaps and keeps the status events, so `events_list` does not show them to whoever signs in next. The
  `rooms` stream keeps its own lines: a reader that was behind still gets them, in order, before the
  `invalidated` line.
- **The scope and the connection are checked on every arrival and every second.** The connection is the
  runtime's state of the active socket.
- **Only a start, a reconnect, a disconnect and an end of scope change the state.** A message that arrives
  while the source is `ready` does not move it to `catching-up`, however many reads overlap.
- **Status events are for every reader**, whatever rooms it may read, except a `room-left`, which follows
  the room's read permission. They count toward the 500 the log keeps and toward `lost`. They never raise a
  Claude channel notification.
- **Whose message it is follows the scope.** The log asks who is signed in when a message arrives, the
  room-join ids are kept per scope, and the room sync continues per cloud and person.

## Consequences

- A reader can order a break against its messages by `seq` alone, on both ways out, with no second call.
- `ready` after a reconnect says the rooms were listed again and nothing is being read. The engine's own
  catch-up of a room can still land after it; those messages arrive as usual, under the gap rule.
- A break, a sign-out or a switch is reported up to a second late when no message arrives, and a break
  shorter than a second can go unreported; so can a sign-out followed within the second by the same person
  signing in. A message that arrives in that window for the old scope is dropped, not delivered.
- After an end of scope, `events_list` no longer returns that scope's messages, and the ones dropped at
  that moment are not counted as `lost`.
- Only changes are reported. A reader that attaches later is not told the current state: the stream starts
  at the next event, and the log keeps the last 500. An engine that starts signed out says nothing until
  someone signs in. Telling a new subscriber the current state belongs with the subscription that names
  its rooms and start numbers.
- A room is reported as left one listing, a minute, after it first goes missing.
- `seq` 1 and 2 of a run are now the first `catching-up` and `ready`.
- A reader built before this change sees a `kind` it does not know. The stream and the tools already carry
  `gap` the same way.

## Alternatives

- **A status tool the reader calls.** It answers for the moment it is asked; a break that came and went
  between two calls is missed, and it cannot be ordered against the messages.
- **A separate `status` stream.** `dou events` already has `state` for the socket. A second sequence cannot
  be ordered against `rooms`, which is the point.
- **Stamp the scope on events and report nothing.** A reader would notice a switch only at the next message,
  and a sign-out never.
- **Read the connection from the engine's socket record.** Built first and dropped in review: the record
  calls every close the client library makes "by the client", a dial timeout included, and it never hears
  a connection torn down during a backoff, so the source said it was up while down, or down for good.
- **Subscribe to the session and the connection.** The runtime's public surface offers reads for both; a
  poll of three reads a second needed no new port.
- **Report a room as left from any listing, or drop its number.** One failed sync would report live rooms
  as left, and a room missing from one listing would restart at its newest number and skip what arrived
  between, silently.
- **`catching-up` on every read.** Every live message would flip the state twice.
