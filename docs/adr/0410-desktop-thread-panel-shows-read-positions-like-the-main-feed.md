# ADR-0410: Desktop thread panel shows read positions like the main feed

> Status: Accepted · Decided: 2026-12-08 · Implemented: `feat/thread-read-positions`
> · Scope: `apps/desktop-web/src/app/features/chat/` (`ThreadPanel`, `ChatPane`, `MessageList`, `ReadReceiptPill`,
> `useThreadStore`)
> · Supersedes decision 1 of [ADR-0284](./0284-desktop-thread-panel-shows-who-read-each-message.md)
> · The module doc is [apps/desktop-web chat/read-counts.md](../../apps/desktop-web/docs/chat/read-counts.md)

## Context

ADR-0284 gave the thread panel a read pill under every author block, with faces and `Seen N · Not seen M` written
out. In a thread with many members and short back-and-forth replies, every block showed the same counts, so the
panel was a column of identical pills that did not say how far anyone had read. The request was to show, as the
main feed does, where the other members stopped and where I stopped.

## Decision

1. **The thread panel places read positions.** Each other member's face sits on the last message of the thread
   (root or reply) their read position has reached, with the main feed's rules and the same Seen / Not seen card.
   The faces are the marker; the counts are its accessible name, not written out.
2. **My position is the "New messages" divider**, above the first reply not mine past where I stopped. However the
   thread was opened, the floor is the one the root's footer counts new replies from, so the two agree; the divider
   never sits above the root, and with no read cursor known, or no feed of that channel showing, there is none.
3. **The counted pill is removed.** `ReadReceiptPill` has one shape, the main feed's.

## Consequences

- In a thread everyone has read to the end, every face sits on the last reply and the root and earlier replies
  carry none. That is the reason ADR-0283's markers were taken out of the panel; it is accepted here because a
  marker that moves only when someone reads on says more than counts that are the same on every block. Who read a
  given reply is still one click away, on any marker below it.
- Read positions are still per channel: a member who read the main feed past a reply is placed past it, whether or
  not they opened the thread.
- The footer and the divider agree because `ChatPane` publishes the footer's floor to the thread store
  (`readFloor`) and opening a thread records it (`openReadNo`). The main feed moves my cursor past replies it does
  not draw as soon as the channel is shown, so the panel cannot work it out again after it opens. A thread opened
  while no `ChatPane` shows its channel gets no divider.

## Alternatives considered

- **Keep the per-block pill and add the divider.** Not chosen: the identical pills were the complaint.
- **Draw my own face as a marker too.** Not chosen: the main feed does not, and a face of mine on every thread says
  less than a divider above what I have not read.
- **Measure my position from the Threads page's per-device seen store.** Not chosen: it holds only the threads I
  take part in, so a thread opened from a footer would follow a different rule from the footer that sent me there.
