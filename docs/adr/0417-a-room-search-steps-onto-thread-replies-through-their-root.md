# ADR-0417: A room search steps onto thread replies through their root

> Status: Accepted · Decided: 2026-12-11 · Supersedes: decision 2 of [ADR-0415](./0415-searching-a-room-is-a-mode-of-the-room-not-a-page.md) · Scope: `apps/web/src/app/features/channels/`, `apps/web/src/app/stores/useRoomSearchStore.ts`, `apps/web/src/app/stores/useMessageJumpStore.ts`

## Context

ADR-0415 made room search a mode of the room and let the older and newer buttons step only through top-level
messages, because the feed has no row for a thread reply. A keyword that only appeared in replies was reachable
from the list sheet alone, and the result bar said so instead of moving. Stepping through a busy room skipped
every match inside its threads without a sign that they were there.

## Decision

1. **Every hit with a number is a step, replies included.** A reply's step lands on its root message in the
   feed, the row the reply hangs from. A reply whose root is before my membership, or whose root id cannot be
   read, stays in the list only, as an unsent message does.
2. **The root shows why it was landed on.** While a reply is the current step, the root's thread summary gets an
   outline, a "match in a reply" badge and the matching line with the keyword in bold. The result bar names the
   step a thread reply and offers "Open in thread".
3. **Opening the thread lands on the reply.** "Open in thread", the matching line and a reply picked from the list
   all open `thread?chatNo=<reply>&q=<keyword>`. The thread scrolls to the reply, highlights the row and marks
   the keyword in it.
4. **Back returns to the same step.** The mode's hold for a history entry keeps the step's hit id with the
   keyword, and a back return lands on that step again.
5. **The landed keyword is marked without touching the markup.** The jump store carries the keyword, and the jump
   marks it in the landed row with the CSS Custom Highlight API. Where the API is missing, nothing is marked and
   the row highlight still runs.

## Alternatives

- **Step through replies by opening their threads.** Rejected again for the reason ADR-0415 gives: every step
  would leave the room and the next one would have to come back.
- **One step per thread, however many replies match.** The "k of N" count would disagree with the list, and the
  matching line could show only one of the replies.
- **Wrap the keyword in a `<mark>` inside message bodies.** Every renderer of rich content would need a keyword
  prop; a highlight range over the rendered text reaches all of them at once.
