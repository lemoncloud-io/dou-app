# reactions and threads — two features the server barely models

The backend stores neither a reaction nor a thread as a thing of its own. A reaction is a chat row
with `subType: 'reaction'` carrying `reaction$`; a reply is a chat row carrying `parentId`. Both
arrive mixed into `chat.feed` / `chat.sync` like any other message, and everything a reader sees —
the chips, the counts, the reply list, the unseen dot — is derived on the client from the cache
window that is already loaded.

Two consequences run through this whole document. **Derived numbers are best-effort**, bounded by
what is loaded, so nothing here may be presented as authoritative. And **the derivation has to read
the unfiltered window**, because the rows it needs are exactly the rows the feed filters out.

## Layout

Five pure modules carry the derivations — `foldReactions.ts`, `buildThread.ts`, the curated
`emoji.ts` set (nine categories), `searchEmoji.ts` and `longPress.ts`, whose single threshold is shared by bubbles, image
tiles and chips — plus `messageActions.ts`, which decides whether the action sheet opens at all. Everything else is presentation: the chip row, the reactor sheet, the action sheet, the
picker, the thread footer and the thread page. `useRecentEmojiStore` holds the device-local recents.

## Responsibilities

These modules decide **what the loaded rows mean**. They decide nothing about identity: a folded
tally holds user ids, and a thread's repliers hold whatever `owner$` thumbnail came embedded on the
row. Resolving those into a name and a face is the displaying component's job, through
`resolveUserName` / the profile map. Injecting the caches into the derivation would make it
impure and its tests heavy; the cost is that the precedence chain is applied at each display site —
today the message row, the thread footer and the reactor sheet.

## Fold first, filter second

`rawChats` is the cache window before the feed filter. Derive from `messages` instead and the
material is gone — reaction events and replies are precisely what the filter removes, and my own
reaction event is also dropped by `isOwnSystemChat`, so the fold's input has to be the completely
unfiltered list.

The predicates that do that filtering (`isFeedVisible`, `isNotifiableChat`, `isPreviewableChat`,
`compareByChatNo`, `pickPreviewChat`) are **not owned here**. They live in `@chatic/data-*`
(`domain/chatPreview.ts`) because the home preview's fast path needs the same judgement, and
`apps/web/src/app/utils/chat.ts` only re-exports them. Their definitions and reasoning belong to
[libs/core/data](../../../../../libs/core/data/README.md); what this feature does is apply them at the two
points above.

## The fold

`foldReactions(rawChats, myUserId)` returns `Map<targetId, ReactionTally[]>`.

- **The fold key is `NFC` minus variation selectors** — the same `normalizeEmoji` the server
  applies. It has to be: bucket differently and a reaction turned on from one client cannot be
  turned off from another. Skin tones and ZWJ sequences are left alone, because those are genuinely
  different emoji.
- **A tally carries both forms.** `emoji` is the string the event carried, which is what gets
  displayed; `key` is the normalised bucket, which is what callers compare. Comparing display
  strings misjudges `❤️` against `❤`.
- **Last action wins**, per `(targetId, userId, key)`, ordered by `chatNo || MAX_SAFE_INTEGER - index`
  — an event still in flight has no `chatNo`, and the fallback puts it last, which is where an
  optimistic write belongs.
- `hasMyReaction(tallies, emoji)` answers "am I currently reacting with this" on the fold key.

## Toggling

The server does not toggle. `action` is the **target state**, so the caller has to know the current
one — which is why `useReactions().toggleReaction(chatId, emoji, isMine)` takes `isMine` from the
fold rather than looking it up.

The tap resolves to `on` or `off` against the fold, `setReaction` writes the returned event straight
into the chat cache so the chip updates without waiting for the broadcast, and the `chat.sync` echo
carries the same id — an idempotent write, no flicker. A rejection rolls the cache back and sets
`failedId`.

`failedId` is keyed by message id, not a boolean: one hook instance serves the whole room, so the
flag has to say which row it belongs to. Without it the chip appears and vanishes on its own and
the reader is given no reason.

**Only persisted rows can be reacted to or replied to.** `canReact` / `canReply` are
`!!message.chatNo`: an optimistic row's id is temporary, so a reaction aimed at it 404s and orphans
once the persisted row replaces it.

## The gestures

One threshold for the whole chat surface — `LONG_PRESS_DELAY_MS = 450` in
[`utils/longPress.ts`](../../../src/app/features/channels/utils/longPress.ts) — because two values
would make the same gesture feel like two gestures depending on where the thumb landed.

| Target        | Tap                  | Press and hold                     |
| ------------- | -------------------- | ---------------------------------- |
| message body  | —                    | `MessageContextMenu`               |
| image tile    | `MediaViewer`        | `MessageContextMenu`               |
| reaction chip | toggle that reaction | `ReactionDetailSheet`              |
| chip row `+`  | `EmojiPickerSheet`   | — (not a toggle, no pressed state) |

A photo is a message, so its tiles open the same menu the bubble does; the menu leaves Copy and Edit
out for a message with no text (`hasText`). A photo can therefore root a thread, and the thread page
draws the root's images as its subject.

The chip splits its two gestures by frequency: toggling is common, so it gets the cheap gesture.
The `click` that follows a fired long-press is swallowed so one gesture cannot do both.

The add button exists so a _second_ reaction costs one tap instead of a long press plus a sheet. It
is deliberately not a general entry point: the chip row does not render without chips, so the button
only appears once a message has at least one — a strip reserved under every message would cost more
vertical rhythm than it earns.

### The lifted menu — `components/MessageContextMenu.tsx`

A long press lifts the message rather than sliding a sheet over it. The room dims, a copy of the
pressed bubble (`cloneNode` of the `data-message-bubble` span inside the row marked `data-message-key`,
or the whole row when it has none) is drawn in the bubble's own place with a shadow, the
quick reaction row sits above it and the menu, 240 px wide and 16 px inside the screen's edges, hangs
below it. Only the copy is drawn, so a room of hundreds of messages is not rendered again to open the
menu. A message too low for the menu to fit under it is lifted, message and all
(`layoutContextMenu`); the menu is never flipped above the message, because the reaction row already
lives there. A message taller than half the screen is clipped to half.

The menu holds a six-slot quick row (recents first, then the fixed `QUICK_REACTIONS`, then a fallback
set), a "more" button into the full picker, and the rows. Its pressed state mirrors the chips, so
tapping an emoji already reacted with sends `off`. **Who reacted is not in this menu** — this one
answers "what can I do to this message", the reactor sheet answers "who is in this reaction", and
faces need room this list has not.

Motion follows the design system's tokens and nothing else: the copy rises with `base · emphasized`
(FLIP from the row's rectangle), the dim fades in with `base · standard`, the reaction row and the menu
pop from `scale(0.9)` with `base · spring`, the menu 40 ms after the row, and closing runs the same
steps back with `fast · standard`. Only `transform` and `opacity` move. Under
`prefers-reduced-motion` everything only fades, at `fast`. Opening plays the `impact` haptic, which
reduced motion keeps. A row runs its action as the menu starts to close rather than after it.

Focus moves to the first row when the menu opens and back to the pressed bubble when it closes; a
focused composer is blurred first, since the menu can open over an open keyboard. The menu is a
`role="menu"` with `data-state="open"` (`closed` while it fades out), which is what the back handler looks for, so the system back
closes it as Escape does.

The menu also carries **edit and delete**, but only for a message of mine the server has settled —
`canModifyMessage` from `@chatic/data-*`, which the page computes so the room and the thread cannot
reach different verdicts about the same message. Authorship stays this app's own `isOwner`, the
value that already decides which side of the feed a bubble sits on.

Those two break the menu's constant row count, which existed so targets would not move under the
thumb between long-presses. That was given up knowingly: the alternative was a second
message-action surface on a phone. What the rule protected is kept as an **order** — thread, copy,
share, audio save and share, file share, edit, delete — with delete always last. A message with no text has no Copy and no
Edit, so on my own photo Delete takes the slot Copy holds on text; the confirmation in front of the
delete is what makes that acceptable (ADR-0136).

Delete here is the **server** delete, and it has its own wording (`chat.room.deleteMessage`) because
`chat.room.delete` already means clearing an unsent row from your own screen. The two never appear
on the same message, but one person meets both, and one word for both teaches that the earlier one
was hidden from the other side too. It goes through a confirmation that quotes the message, and it
is not optimistic — nothing on screen changes until the server answers.

`QUICK_REACTIONS` is two fixed emoji and is deliberately not reordered by recency: a button's value
is that the hand learns where it is. Recents are a device-local LRU of 16 in `useRecentEmojiStore`,
read by both the quick row and the picker's recents row (its newest seven), and persisted under a key
shared with desktop.

**`EmojiPickerSheet` is one list.** The recents row and the nine categories follow each other in a
`RisingSheet`: it opens at a little over half the screen and rises with the finger as the list is pushed
up, then the list scrolls on under the pinned header. The header holds the search field and the category
icons.

- **A category icon scrolls to its section; scrolling moves the mark.** The mark lives in the header's
  state only. `EmojiList` is memoised apart from it, so crossing into a category never re-renders the 894
  cells, and `content-visibility: auto` leaves sections off screen unpainted. While a tapped icon's scroll
  runs, the mark stays on that icon instead of passing through the ones between.
- **My reactions are ringed.** Picking an emoji I already reacted with withdraws it, so the pages pass the
  message's `tallies` and the sheet marks those cells (`aria-pressed`, the chips' accent).
- **Opening never raises the keyboard.** The search field is the first focusable element, so `RisingSheet`
  focuses its panel instead.
- **A tap on the search field raises the sheet first, then focuses.** Focusing first let iOS and the app's own
  scroll-into-view move the sheet while it was still rising. The emoji were then drawn in one place and tapped in
  another, so a tap on a result only dropped the keyboard.

**Search** (`searchEmoji`) runs on the device over the emoji's name and its CLDR keywords. Every word typed
must match. Hangul matches anywhere in a term, because Korean compounds have no spaces; other scripts match
the start of a word, or `ok` would find `book`. An exact term comes first, then a prefix, then the rest in
the curation's order. Jamo left after a syllable by an unfinished composition (`축ㅎ`) are dropped, and when nothing
matches, the last syllable is tried without its final consonant, which a Korean keyboard often borrows from
the next one (`컾` on the way to `커피`). A query of jamo alone (`ㅋㅋ`) is kept. Each change of the query puts
the scroll back to the first row, since the list and the results share one scroller.

**Holding an emoji in `EmojiPickerSheet` names it** — the touch stand-in for desktop's hover hint. After
the shared long-press threshold a bubble shows the emoji and its name above the finger, and the release
that follows does **not** pick it, so holding is a safe way to ask "what is this?". Each grid button also
carries the name as its `aria-label`.

- **A scroll is not a hold.** Drift past `MOVE_CANCEL_PX` (the same threshold the message bubble uses,
  in `longPress.ts`) cancels the hold. Android's WebView also sends `pointercancel` once the grid starts
  scrolling (measured ~70 ms into a slow drag), but a touch that captured the pointer may send neither
  `pointerleave` nor `pointercancel` until the finger lifts, so drift is the guard that does not
  depend on the engine.
- **The OS long press is a trigger too.** It arrives as `contextmenu`, which shows the name at once
  instead of opening a menu. On the Android emulator it came ~500 ms after pointer-down, just after the
  450 ms timer, but its timeout is a system accessibility setting, so it can come first.
- **Only a pointer click is swallowed.** A keyboard or switch-control activation (`detail === 0`) always
  picks, even when a hold ended without a click and left the flag set.
- **Closing the sheet clears the hold**, so it does not come back on reopen.

The names are the Unicode CLDR short names (the ones iOS and Android use for emoji search), in the
app's language, from the `emoji` i18n namespace — `public/locales/{ko,en}/emoji.json`, keyed by the
emoji with U+FE0F removed (`emojiNameKey`). The search keywords sit beside them in `emoji-keywords.json`,
the `emoji-keywords` namespace, one `|`-separated string per emoji. Those files are **generated**, not
written: run `yarn generate:emoji-names` after changing the curation in `utils/emoji.ts`; `emoji.test.ts` and
`searchEmoji.test.ts` fail until every curated emoji has a name and keywords in both languages. The data's licences are in the root
`THIRD_PARTY_NOTICES.md`, and ADR-0291 records why the names come from CLDR; ADR-0464 covers the keywords and
the sheet. Both namespaces are fetched on first use without suspending, so the grid never blanks while they
load; until they arrive a hold shows nothing, a search finds nothing and a release picks as usual.

`ReactionDetailSheet` opens on the tab of the chip that was held, reads the **live** fold, and falls
back to the first remaining tab if the one being viewed disappears because someone withdrew their
reaction. Under the tab row it names the open tab's emoji, from the same `emoji` namespace the picker
uses, and each named tab's accessible label is its name and count (the chip hides its glyph from
assistive tech). A reaction from outside the curation has no name, so the line is left out rather
than showing a blank.

## Threads

### The `parentId` encoding contract

Three encodings for one relationship, and matching has to accept them all:

| Where                    | `parentId` holds                                                         |
| ------------------------ | ------------------------------------------------------------------------ |
| a send                   | the root's **full id** `<channelId>:<chatNo>` — a bare chatNo 404s       |
| a stored / broadcast row | the root's `chatNo` as a string; the full id survives in `parent$.id`    |
| an optimistic reply      | whatever the payload carried, i.e. the full id, until the persisted swap |

`threadRootId` normalises to the chatNo string, which is what the route
(`ROUTES.channels.thread(channelId, rootNo)`) and the footer key off. Threads are flat: the server
folds a reply-to-a-reply back onto the root, so the action sheet inside a thread offers no reply.

### What is derived

`buildThreadIndex(rawChats)` produces one `ThreadMeta` per root — the loaded reply `count`,
`lastReplyAt`, `lastReplyNo`, `lastReplyOwnerId`, the newest reply itself (`lastReply`), the unique
`repliers` in first-seen order, and `entries` (every loaded reply as `chatNo` + author + its mention
record). `buildThread(rawChats, rootNo)` assembles one root plus its replies for the thread page.

`entries` exists because the footer prints **how many** replies are new, and no aggregate can answer
that: the read baseline is per-viewer and arrives long after the derivation runs. Subtracting
`lastReplyNo` from a cursor would be wrong too — reaction rows and ordinary messages consume the
same `chatNo` sequence.

### The unseen dot

Replies are `stereo: 'user'`, so they count toward the unread badge, but they never appear in the
feed. Entering the room would therefore clear the badge for replies nobody has read. The footer
answers that with `countUnseenReplies(meta, baselineReadNo, userId)`, where `baselineReadNo` is my
read cursor **snapshotted on entry**: the live cursor is useless here, since the read marker
advances it to the channel head within a beat of entering. My own reply never dots my own thread.
Leaving and re-entering takes a fresh snapshot, so a thread visited in between loses its dot —
exactly the semantics the read cursor already has.

### The footer

The footer (`ThreadFooter` over the kit's `ThreadSummary`, Figma 5978:37669) is two lines:

- **Always** — two replier faces, "답글 n개", and, while nothing is new, the last reply's time.
- **While replies are unseen** (`unseenReplies`) — a blue box with "새 답글 n개", "@나를 멘션" when
  one of those unseen replies calls me (`isMentioningViewer` on its mention record, the same rule
  as the row's @me and the inbox), and the newest reply as "Name: text" cut to fit; the last reply's
  time moves down beside the box. The preview reads the reply as a room message would
  (`lastChatPreview`), without the thread mark the box already implies. It is the thread's newest
  reply, so it can be my own answer after the unseen ones — the line says where the thread stands.

The whole footer is one button that opens the thread. My own message mirrors both lines.

### The thread page

[`ThreadPage`](../../../src/app/features/channels/pages/ThreadPage.tsx) derives everything from the
same channel window, so it composes like the room: one join subscription, the member roster, the
profile map.

- **The header names the screen, not the room.** Title `chat.thread.title`, no avatar. A thread is
  one conversation inside a channel; wearing the channel's name and face would read as having
  navigated to the channel. Back returns to the room.
- **A thread opened from search says where it lives.** Search opens a reply's thread with no room
  under it, so the reader has not seen the room. Under the header, `ThreadSourceBanner` names the room
  the way the room header does (`useDmPeer` feeds the 1:1 peer's nick and cloud name) and the day of
  the subject, with the year when it is not this year (`chat.thread.source`). "View in chat" replaces
  the thread with the room at `?chatNo=<root>`, with the page transition, so back still returns to
  search. The marker is `state.fromSearch`, which `useSearchNavigate` puts on every navigation it
  makes. It belongs to the history entry, not the mounted page: clearing `?chatNo=` passes the state
  along, so the line survives a push over the thread and back, and another thread opened inside this
  page (the mini player) carries no marker and shows no line. The line waits for the channel, so it
  never names an unnamed room. A thread opened from the room or a push has the room under it and
  shows no line. With the subject outside my join window the line stays and the button goes.
- **The root renders as the thread's subject**, not as another message: a 36px avatar and name on
  one line, then the body as plain text with no bubble and no side (when it has any), then its
  images, then its chips. A bubble would
  put the subject in the same visual class as the replies, and a right-aligned one would push it to
  the edge of the screen it opens. It carries no time and no receipt — the room row it was opened
  from has both.
- **A deleted root is a tombstone here too.** A root another client soft-deleted shows the shared
  `chat.room.deletedMessage` phrase in muted italic, the way the room row does, and none of the
  original: not its text (which the row often still carries), not its images, not its chips. The
  thread stays open, because the replies are still a conversation.
- A full-bleed 4px band separates the subject from the conversation about it.
- **A person opens their profile here as in the room.** The subject's author (unless it is me) and a
  reply's avatar and name open the same full-screen profile — view, and start a 1:1 where
  `canStartDmFromProfile` allows — see
  [chat-room.md](./chat-room.md#opening-a-person).
- **Sending** posts `parentId: root.id` (the full id) and then advances the read cursor with the
  returned `chatNo`, because a reply consumes a channel chatNo like any other row.
- **A root below the window is reached through the cache first.** The thread page reads the newest
  100 rows, so an old thread's root is usually outside them while the cache still holds it. Until
  the root is there, the page calls `loadUntil(rootNo)` — the room's jump widening (see
  [data-layer.md](./data-layer.md)) — and because the root is the thread's oldest row, a window that
  reaches it holds every reply too. No widening toward a root from before my membership: the cache
  is windowed by the same cursor, so it cannot be there.
- **A root in a gap is fetched by its own page.** When the window already reaches that far and the
  root is still missing, the cache never held it: it sits in a stretch nobody fetched. Older pages
  cannot reach it — `loadMore` asks only below the oldest cached row, and with row 1 cached it stops
  altogether — so the page asks for the 50 numbers starting at the root (`fetchThrough`), which also
  brings the replies right after it. It asks by itself once per thread — a failure retried on every
  arriving message would hammer a failing socket — and not at all when a page already answered for
  that number: then the root was deleted. Replies further into the gap than those 50 numbers are the
  next point's job.
- **A gap between replies gets the room's divider.** Every reply is newer than its root, so any
  stretch above the root that no page has answered for (`useChats` `gaps`, the room's rule — see
  [data-layer.md](./data-layer.md)) can hold replies the list does not show, and the reply count under
  it would under-report without a sign. Each such gap draws `GapDivider` with the room's
  `chat.room.gap.*` copy: above the first reply whose `chatNo` is at or past the gap's newer edge, or
  after the last reply when the gap runs past all of them — above my own reply still waiting for its
  number, which is the newest. Gaps that start below the root are not drawn — no reply can be there —
  and neither is a gap holding a root no page has answered for yet, which is the root's own page's
  job; once that page answers (the root was deleted), the rest of the gap is drawn. The divider is a
  sibling of the reply rows, never inside a `data-chat-no` wrapper, so a jump never lands on it.
    - **Why a divider with a budget, not a fill on open.** The feed has no "replies to this root"
      query, so finding a reply in a gap means paging the channel through it: one request per 50
      numbers, and a gap can be thousands of numbers wide. Filling every gap on open would spend that
      on each thread opened, read or not. In the room a divider's own fill is what stops it: each page
      draws its rows next to the divider and pushes it out of view. In a thread almost every row a page
      brings is not a reply and draws nothing, so a divider in a short thread stays on screen and would
      walk a gap of any width — a thousand requests, and a window grown by every row they brought. So
      the thread's dividers ask by themselves for 4 pages a visit (`THREAD_GAP_AUTO_PAGES`, 200
      numbers, shared by every divider on the page), then wait for a tap; each tap asks for a page and
      renews the 4. The near stretch — where replies usually sit — fills without anyone asking, a wide
      gap costs a request only when a person asks for it, and the divider stays as the sign that
      replies may be missing.
    - **The follow and the hold.** A divider appearing after the last reply is part of the bottom: the
      list follows down to it like a new reply. Its pages do not move the list — a page moves the gap's
      edge, not its height — so a reader who scrolls up while it fills stays where they are. A divider
      filled while the reader is more than 80px above the bottom holds the newest-reply follow, as a
      jump does, so replies it brings do not pull them away from where they are reading; the follow
      comes back the same way, at the bottom.
    - Holes of 10 numbers or fewer draw no divider, as in the room, and the thread does not re-check
      blocks (`revalidateAround`), so a reply in such a hole shows once a page answers for it.
- **A root that is still not there** shows `chat.thread.unavailable` and a "load older" button while
  there is something to load — an older page (`hasMore`), or the root's own page while no page has
  answered for its number. A press is a person asking, so it is sent at once
  (`loadMore({ immediate: true })`, or the root's page) rather than held behind a failed page's retry
  wait, and the button is disabled — with a spinner — while either is in flight or the socket cannot
  carry it (`canLoadMore`), so a press is never silently dropped.
- **A thread opens on one reply** when a search hit is a reply (`?chatNo=` on the thread route, the
  room's convention). The page turns it into a jump request scoped to its root
  (`threadRootNo` on `useMessageJumpStore`) and runs the room's `useMessageJump` over its own list,
  so the scroll, the flash, the budget and the toasts are the room's. Each reply row carries
  `data-chat-no` for it. The scope is what keeps the room from taking the request: the room never
  draws a reply, so a room that took one would page its whole budget and say the message was not
  found. While a jump is asked for, the follow-the-newest-reply scroll is held — rows still landing
  (the composer measuring itself, a reply arriving) would pull the list past the reply. It comes back
  when the reader scrolls back to the bottom, sends a reply, or the jump gives up (the thread then
  opens at its newest reply, as it does without a jump), and a move to another thread on the same
  mounted page starts clean. A gap divider filled from up in the list holds it the same way (see
  above), and so does an open message edit — opening it grows the composer and closing it shrinks it,
  and following either would carry the list off the message being changed. Closing the edit hands the
  follow back only to a reader already at the bottom. The jump does not page before the first cache read: with no rows there
  is no cursor, and a page that goes nowhere would still spend its budget.
- **Widenings in one commit keep the wider one.** The root's widening and the jump's (toward a reply
  below it) can be asked for in the same commit, against the same window. `loadUntil` keeps the
  larger ask; a plain set let the jump's narrower window land last, so the jump scrolled to the
  reply and the root, with every older reply, then loaded above it and pushed it out of place.
- The room hands the root across in navigation state (`state: { rootChat }`), because the cache's
  first emission is asynchronous even when warm and the thread would otherwise open on a spinner
  under a translucent header.

Scroll position in the room survives the trip through `useChatScroll`'s per-channel restoration —
see [chat-room.md](./chat-room.md).

## Chip motion

A chip that appears on a message already drawn pops in, and a chip whose count rose pops once
(`useReactionPop`, inside `ReactionChips`): a scale from 0.6 with a fade over `base` for a new chip,
a scale from 0.88 over `fast` for a raised count, both on the `spring` easing. A lowered count and a
removed chip do not move. Both are transforms, and the chip's height is fixed, so the row never
changes height for a pop. The first draw of a row is the baseline, so chips already there when the
message appears, after a cache restore or an older page, do not pop; `ChannelMessageRow` mounts
`ReactionChips` even with no chips so the first reaction on a message is a change, not a first
draw. In the room the pops follow the room's live gate (see [chat-room.md](./chat-room.md)) through
the `motionGate` prop, which is a ref so flipping it never re-renders the rows; it is also off for a
bulk or catch-up update. The thread page passes none and pops whenever a chip changes. Reduced motion
and a hidden page play nothing. Pinned by the `ReactionChips motion` cases and
`useReactionPop.test.ts`.

## What not to do

- **Do not derive from `messages`.** Fold and thread-index inputs must be `rawChats`.
- **Do not compare emoji as display strings.** Use the tally's `key`, or `hasMyReaction`.
- **Do not change the fold key or the `parentId` matching in one client.** Both are shared
  contracts: the fold key with the server's `normalizeEmoji`, the encoding with `getThreadRoot`.
  `apps/desktop-web` keeps its own copies of these files and the two must not drift.
- **Do not present a count as authoritative.** Reply counts and reactor lists are what the local
  window holds.
- **Do not offer a reaction or a reply on a row with no `chatNo`.**

## Notes for implementers and tests

- A reaction event (and likewise a revision notice) is invisible in the feed but still consumes a `chatNo`, so a burst of them can
  fill the newest rows of a window. Surfaces that read "the last real message" widen their window
  instead of filtering after the fact — that is the home list's concern, see
  [../home/README.md](../home/README.md).
- Reply pushes are ordinary message pushes, so a tap lands on the channel first and hops to the
  thread only if the pushed chat turns out to be a reply. That routing lives in
  [bridge/push-navigation.md](../../bridge/push-navigation.md).
- The derivations are pure and tested directly: `foldReactions.test.ts` (normalisation convergence,
  last-action-wins, optimistic ordering), `buildThread.test.ts` (both encodings, reactions excluded,
  `lastReplyNo` / owner), plus component tests for the chips, the sheets and the footer.
  `ThreadPage.test.tsx` also covers widening to an old root, opening on a reply (the jump, the
  follow hold and every way it is released), and a gap between replies (where the divider goes, the
  fill, and the follow around it).

```bash
npx jest --config apps/web/jest.config.js --runInBand --watchman=false apps/web/src/app/features/channels
```

## Further reading

- [chat-room.md](./chat-room.md) — where the chips and the footer sit in a row, and the long-press gesture.
- [data-layer.md](./data-layer.md) — `rawChats`, the observe window, and the reaction write.
- [libs/core/data](../../../../../libs/core/data/README.md) — the feed and preview predicates.
