# chat room — the surface a conversation is read on

[`ChannelRoomPage`](../../../src/app/features/channels/pages/ChannelRoomPage.tsx) is the container:
it owns data, derivation and orchestration (send, read, scroll, gestures) and nothing visual.
Everything drawn comes from the mobile design system (`@chatic/design-system-*-mobile`) primitives, assembled here — `ChatRoomHeader`,
`DateDivider`, `SystemNotice`, `SystemMessage`, `MessageRow`, `MessageBubble`, `ReadReceipt`,
`MessageInput`, `FloatingDateChip`, `JumpPill`.

This document covers the room's own surface. Reactions, the action sheet and the thread page are in
[reactions-and-threads.md](./reactions-and-threads.md); the hooks feeding this screen are in
[data-layer.md](./data-layer.md); the 1:1 footer and composer lock are in
[dm-and-self-chat.md](./dm-and-self-chat.md).

## Responsibilities

The page decides **what the room means**: which stereo it is, who the participants are, what is
read, what may be sent. It does not decide how a bubble looks. The rule that keeps this honest is
that a stereo branch lives in a component, not in the page: `ChannelRoomPage` derives `isSelfChat`
/ `isDmChat` / `isGroupChat` and then passes a `variant` or a gate down. `RoomIntro` is the model —
one component, three variants, one call site.

## The header

The header takes its `kind` from the channel's stereo, which picks the fallback glyph; its title from
`useChannelTitle` (with my join nick, the peer's profile nick and, for a cloud 1:1, their cloud-profile
name as overrides); and its avatar from
`resolveChannelAvatar` — the room's own `channel.thumbnail` in a self chat, else my place-profile
photo; the peer's in a DM; and
`channel.thumbnail` otherwise.

The ⋯ button opens the room's settings directly (`onMore`, labelled "room settings"), with
`state: { roomDistance: 1 }`, in every kind of room — self, 1:1 and group. There is no dropdown:
Settings would be its only item, so a menu would cost a tap and offer no choice. A second action that
belongs behind ⋯ is the point to bring the dropdown (`moreMenu`) back; its items can navigate with the
plain hook, which lets a closing menu leave first.

Every person photo in the header is the **place profile's only**. A profile is per-place, and the
member's user row carries an account-wide avatar nobody chose for this place; falling back to it put
a face in the header that the home row, which never had it, did not show. No profile photo means
the placeholder, not the account avatar.

The participant stack is `orderMemberIdsOwnerFirst(roomOwnerIdOf(channel, joins), activeMemberIds, 5)` —
the owner by join role ([channel-settings.md § Who owns the room](./channel-settings.md#who-owns-the-room)) leftmost,
then active members, capped at five. Each photo is the site profile's (default avatar without one);
the name used as alt text still falls back to the member's user row. The count beside it is the full
`memberCount`, not the five.

Self and DM headers stay single-line: no `meta`. Neither reads `channel.thumbnail`, because neither
room has a photo of its own and the row stands for a person.

**Tapping the header.** In a 1:1 the avatar and title are one button that opens the peer's profile
(see **Opening a person** below). In a group only the participant stack is a button, and it opens
settings, the screen that lists the members, the same way the ⋯ button does
(`state: { roomDistance: 1 }`). The title stays inert there, because a group's name and photo stand
for the room, not a person. A self chat gets neither. `ChatRoomHeader` takes these as
`onIdentityClick` and `onMetaClick`. The identity button wins when both are set, because a button
cannot contain another button.

`loading` renders placeholders while the channel is unresolved. Without it the title falls back to
the "unnamed channel" label for a beat, which reads as having opened the wrong room.

## The stream

The list is `flex-col-reverse`, so `scrollTop: 0` is the **bottom** and scrolling up is negative.
Every scroll rule below follows from that.

Messages are grouped by calendar day into a `DateDivider` per day. Consecutive messages collapse
into one visual group only when `isSameGroup` holds: same owner, same minute (of the send,
`data.messageGroupTime`), both failed or neither, both stuck or neither (`isStuckText`: a text
pending for over a minute, left by a closed app), and neither is a system row. Whether a fresh row is
still pending and how many have read it are left out deliberately: both change moments after a send,
and a group that split or merged with them moved the whole feed by a meta line each time. So a
group's time, "Sending…" and a 1:1's unread number show on its newest row only, and speak for that
row. A failed or stuck row always shows its own line: of several left behind, all but the last would
otherwise read as sent. `useStuckTextNow` redraws the room the moment a text turns stuck, so an open
room with nothing else arriving shows it too.

In a room with several members the readers line hangs under my newest message, a pending one included.
A pending row draws "Sending…" in that line's place, at the same height, so the answer changes what
the line says and not where anything stands. A text pending for over a minute is passed over
(`receiptRowOf`): one left behind by a closed app would keep the line from every later message.

`RoomIntro` is pinned at the start of the thread, under the oldest date divider, and stays there
once messages exist. The gate is `rawChats.some(chat => chat.chatNo === 1)`: holding row 1 is proof
the thread's beginning is loaded, where "oldest loaded group and nothing more to fetch" was an
inference that flipped as pages landed and walked the intro down the history.

**A message I send stacks in.** Its row mounts pending and grows from zero height to its own over
220ms, so the rows above are pushed up rather than jumping (`useStackIn`, through `StackInRow`). The
height it grows to is the content's live height, not one measured at mount — see [chat-room-ui.md §
The list](./chat-room-ui.md#the-list). It animates layout, not a transform: at the bottom of a
reversed list, only a growing row moves its neighbours, and the sender is always pinned to the bottom
while it runs, so the WebKit history correction in **Scrolling** never measures a row mid-growth. A
row of mine that mounts pending plays it unless motion is off (reduced motion, a hidden page). A send
still in flight when I left and came back mounts pending too and plays it again on return — rare
enough to leave alone. Rows are keyed by `tempId ?? id` (`messageRowKey`), because the server's answer
replaces the optimistic id and a key that changed with it would remount the row and play the entrance
again. The row above usually hands its meta line over in the same commit, so the entrance starts at the
height that row gave up (`useNewestRowHeight`): from zero, the feed dropped by a line and then rose. The decision is read at mount, so a retried failed row does not replay it.

**A message that arrives while I am at the bottom stacks in too.** Someone else's message, or mine
from another device, plays the same entrance when all of these hold (`useStackInArrivals`, read in
`ChannelRoomPage`):

- It lands after the newest numbered row already drawn. An older page loading above appears at once,
  and so does a room switch. A pending or failed send of mine has no `chatNo` and sorts last, so the
  walk anchors on the newest row that has one and steps over mine.
- It was created within `ARRIVAL_FRESH_MS` (30 s) of now. The room re-reads its newest page on entry
  and on return to the foreground ([data-layer.md](./data-layer.md)); those rows were sent while I was
  away and appear at once, even though they land after the cached rows. A device clock far off the
  server's only turns the motion off.
- The room is live: the feed is not loading, the entry landing is decided and no jump is pending, so
  the first page and a cache restore appear at once.
- No more than ten new rows came together (`STACK_IN_MAX_ARRIVALS`), so a reconnect catch-up lays out
  at once.
- The reader is pinned to the bottom (`readingHistoryRef`, the flag `useChatScroll` keeps) when the
  row first renders. While I am reading history the list holds my view, the row appears without
  motion, and the jump pill is the only sign.

The same freshness and bulk rule, applied to every new raw row (`useCalmFeed`), gates the status
fade and the reaction pops through `motionGate`, a ref the page sets each render, so a catch-up page
full of reactions does not pop every chip.

**The send status changes quietly.** When a row of mine goes from sending to sent or failed, the
status beside the time fades in over `fast` with `standard` (`useStatusFade`). It animates opacity
only, so the line keeps its height, and it plays only for a change after the row was drawn, never
for a row that is drawn already sent. It follows the same live gate and reduced motion as the
entrance.

While the list is scrolling, `FloatingDateChip` shows the date of the group crossing the top edge
and fades once scrolling stops.

## A message row

[`ChannelMessageRow`](../../../src/app/features/channels/components/ChannelMessageRow.tsx) renders
the body and then, as separate rows in the same column, its images when it has text too (pressed
like the body — see **Long press**), then the things that comment on it: the link preview the client
derived, then the reaction chips, then the thread footer. Those three sit **outside** the long-press
target, or the gesture would eat taps on them.

**Rows redraw only when their data changes.** The room re-renders on every keystroke in the composer,
so the room draws rows through `MemoChannelMessageRow`. Its comparator (`sameRowData`) compares the
read receipt field by field and every other prop by identity, except the row actions listed in
`ROW_ACTIONS`, whose identity it ignores. Those actions come from `useLatestHandlers`: each is a
stable function that calls the page's latest handler, and the closure a row gets captures only its own
message. A new row prop that is a handler and captures anything else stays out of `ROW_ACTIONS`, so it
is compared by identity and a change redraws the row.

**Block Kit or a bubble.** A webhook send arrives as a `stereo: 'webhook'` chat carrying Block Kit
in `blocks$`, or as JSON in `content`. Only a webhook send is a card: a person who pastes a Block Kit
payload into the composer wrote text, and a card from them would look exactly like an integration's
alert, so `resolveChatBlocks` reads no blocks from any other `stereo` and their message stays the
bubble they sent. `resolveChatBlocks` + `hasDrawableBlocks` (both from `@chatic/design-system-chat-core`, so the
row and the renderer cannot disagree) decide whether the row draws
a `BlockKitMessage` card instead of a bubble. Nothing drawable falls back to the plain body in a
bubble. Three states never reach the card: a tombstone, a pending send and a failed send — the
bubble draws those states, and a card would show a finished-looking message for a send that has not
landed. The card's links (a Slack `<url|label>` such as a webhook's source link) go to the row's
`handleUrlClick` through `BlockKitMessage`'s `onLinkClick`, the same path as a link in a bubble.
The lib's own default is a plain `target="_blank"` anchor, which the iOS shell's WebView answers by
loading the page over the app itself. The card is as wide as what it holds, up to the row — a
short attendance note is a small card and a stack trace fills the row. Its links take the card's
accent colour when the sender gave one, and otherwise the `--link` token, which this app sets to the
design's purple.

**Type badge, accent colour and source link.** These come from the message's `source$`, which the
server stores on every webhook message beside `blocks$`: the sender's alert channel name (`key`), the
full report's address (`url`) and the sender's `color` exactly as sent. The row hands `source$` to
`BlockKitMessage`; a person's message is never a card, so a `source$` on one is never read, and a
hidden message's `source$: null` reads as none. Messages stored before the server wrote it (10
November 2026) have neither badge nor accent.

- The **badge** is a 12px bold pill at the top of the card saying the channel name in capitals
  (a style — the text stays the name), with hyphens and underscores read as spaces, cut to one line
  and printed as text. No `key`, no badge.
- The **accent** is read the way the server reads `color` for the emoji it puts before the title, so
  the two agree: `danger`/`red`, `warning`/`orange`/`yellow`, `good`/`green` in any case take the
  design's ERROR red, an amber, and the ATTENDANCE green; a 3- or 6-digit hex keeps its hue; anything
  else, and any grey, is the neutral card — a grey badge and the plain `--link` colour. What the card
  paints is always computed from the input, never the input itself, and each colour is moved in
  lightness until it clears 4.5:1 in each theme against a reference ground a step past every
  client's card (light `#F7F7F7`, dark `#333333`). This app's `--card` has to stay lighter than the
  first and darker than the second for that to hold on its cards; no spec here checks it. The emoji before the title stays as the
  server wrote it.
- The **source link** is a "View source" (`chat.room.attachment.openSource`) line at the foot of the
  card, after everything else it draws; the title stays plain text. `takeSourceLink` reads the address
  from `source$.url` first, and for an older message from the server's `<url|원문 보기>` element at the
  end of the card's last line, which it takes off either way so the link shows once. Only an
  `http`/`https` address is linked. It opens through `handleUrlClick` like any other card link. When
  the address is the sender's own Block Kit Builder page (`isBlockKitBuilderUrl`), the line is a hint
  (`chat.room.attachment.builderHint`) and an "Open in builder" link (`chat.room.attachment.openBuilder`)
  instead.

**Truncation is the bubble's affordance.** Over 200 characters the bubble cuts, appends an ellipsis
outside the tokenizer's output, and offers "view all" → `MessageDetailDialog`. A card never
truncates because it has no bubble to cut. The cut also suppresses linking a URL that runs into it
— it may be a fragment — and closes a code fence left dangling, so the unfurl agrees with the
bubble about what is literal text.

**Status.** A pending row shows a clock, a failed row shows the failure line with retry and delete
(mine only; that delete is a cache delete — it clears the row from this screen and the server never
heard about the message. The server delete lives in the action sheet and is a different action with
different wording). Otherwise, if `read.show`, the row draws
`ReadReceipt` — or a spinner until `read.isReady`, meaning the join cursors have synced.

The receipt's gates are set by the page: shown when `!isSelfChat && activeMemberIds.length >= 2`.

- **A 1:1** (`mode: 'dm'`) prints the single unread badge beside the time of each message, and
  nothing once it is read.
- **A group room** (`mode: 'readers'`) prints one line, and only under **my newest message**
  (`lastMineChatNo`), after its reactions and thread footer (Figma 5978:37669): how far the room has
  caught up with me, instead of a count beside every bubble. Counted over the other active members
  (`getReaders` from the join cursors, me left out): `읽음 N` with the first three readers' faces and
  a `+N` pill while some have read; `미확인 N` while nobody has yet; `모두 읽음` once nobody is left.
  A message still sending or failed has none; a spinner holds the line until the cursors sync.
- A self chat never shows one.

The kit's `count` mode (`read N • unread M` beside the time) is no longer drawn by the room.

**Editing.** A message of mine is edited from the action sheet, **in the composer**: the composer
becomes the editor. A strip above the field (`ComposerEditBar`) names the edit, quotes the message
being changed, and holds the cancel; the field holds the draft; the send button saves. The edited
row stays as it was in the list, outlined, and is scrolled back into view once when the edit opens,
since the keyboard it raises can bury it; the list's bottom pins hold off meanwhile (`holdBottomPin`,
below). While it is being edited the row opens no action sheet — offering Edit again would re-seed the
field and drop what was typed — and does not show its edited mark. Enter saves wherever Enter sends.
The `@` list is off for the edit's duration. `useMessageEditing` owns the state for both this page and
the thread page — one hook, because two copies would be two chances to answer the same question
differently.

The edit used to happen inside the bubble. The composer won because a bubble is often narrow and
sits wherever the message happens to be, and two text fields on one screen leave you guessing which
one the keyboard is feeding. Editing is **text only**: while it lasts, the photos waiting to be sent,
the `@` list and the attach button step aside. Whatever new message was typed before the edit is
kept aside untouched and is back in the field when the edit closes. The room's input lock and the
empty-1:1 lock do not apply to the edit field — they stop something new from being sent, and an
edit sends nothing new.

Pressing save **locks the field and waits**; only the server's acceptance closes the edit. A
rejection comes back to a field that still holds what was typed, the strip says so, and it can be
saved again. Desktop closes immediately instead; mobile is the side that fails more often, and there
closing on the press means a failure has nowhere to return to. Cancelling with unsaved changes is
confirmed. While the save is in flight the strip says so; a failure puts the caret back in the field.

The edit is seeded from `message.content`, **never from what the bubble drew**. The bubble
truncates at 200 characters, and seeding from the rendered string would destroy everything past the
cut on the first save. A test pins this.

**Edited marker.** `isMessageEdited` from `@chatic/data-*` decides it. A server that records edits
stamps `editedAt` when the text changes, and that is the answer there. An older server has no edit
flag, and there it is an inference — what it really detects is that the row was written again. It
excludes tombstones, unsent rows and missing timestamps. Marking early is deliberately not done — it
would mean un-marking on failure.

**Edits and deletes made while a device was away.** A server that records edits also writes a
revision notice (`subType: 'edit'`) on the room's next chat number each time a message is edited or
deleted. The notice is never drawn (`isFeedVisible`); the data layer re-reads the message it points at
and writes its current state, so a device that was offline sees the edit or the tombstone once it
catches up. The two paragraphs below describe an older server, which has neither the notice nor
`editedAt`.

**On the editor's own screen the marker is late, and later than "after the server responds."**
Measured 2026-09-17 against the dev server: the server does advance `updatedAt` on an edit, but the
`chat.update` RESPONSE carries the pre-update value (observed `updatedAt === createdAt` right after a
successful edit, and `updatedAt > createdAt` for the same row once re-fetched). `updateChat` writes
that response verbatim, so the person who just edited sees no marker until that room's rows are
fetched again.

**The other party's screen is worse, and this part IS measured.** Two accounts in a 1:1 room,
2026-09-17: the edited TEXT reaches the peer over the socket within a second, but the marker never
appears there — not on arrival, not after leaving and re-entering the room, and not after a cold app
restart. The author, by contrast, does get it after a full reload. The likely reason is the one this
lane already knew about: a chat edit does not advance `chatNo`, so watermark-based delta sync has no
reason to re-pull that row, and the peer keeps the socket-pushed copy — which carries the same stale
`updatedAt` the update response does. In practice, then, an edited message currently shows no
"edited" marker to the person it exists for. Whether anything should be done here is undecided — do not "fix" it by
writing a client-side timestamp, which would assert an edit time the server never gave.

**Long press.** 450ms, or a right-click, opens the action sheet. `pointerdown`'s default is only
prevented for a mouse: cancelling it on touch kills the browser's own panning for that gesture, and
a thread is mostly bubbles, so scrolling died in bands down the screen. Selection is suppressed with
`select-none` instead. A drift past 10px cancels the hold, and the `click` that follows a fired
long-press is swallowed so a link does not also navigate.

The image tiles are the same target as the bubble, whether they replace it or sit under it: a photo
is the message, so it takes a reaction or a thread like text does. The swallowed `click` there is the
tile's own, so a hold does not open the viewer under the sheet. The viewer is portalled to the body
but is still the tiles' child in React, and React bubbles along that tree — so the gesture ignores any
event whose DOM target is outside its own element, or a hold on the open viewer would open the sheet.

What the sheet then holds is the page's call, through `utils/messageActions.ts`: text always has
Copy, so a text message opens even before it lands; an image-only message has no text to copy or
edit, so it opens only once persisted, when a reaction, a thread and delete apply.

Copy puts on the clipboard what was sent, markup included (a webhook's Block Kit body as its text),
and the expanded view draws it with `MessageText` like a text bubble — both read `chatPlainText`,
which reads the body as Block Kit only for a webhook send, the same rule the row follows. A person's
pasted payload is copied and expanded as the text they wrote. The thread root's body reads it too. The delete
confirmation only prints, so it quotes the message the way the home list previews it: markers
dropped, a link as its words, one line cut at 60 characters (`deleteConfirmQuote`). The thread
screen shares all three.

**Tombstones.** `message.hidden` is a message another client soft-deleted. The row keeps its place
— a message vanishing mid-read leaves no account of what happened — and renders the shared
`chat.room.deletedMessage` string in muted italic. The body, the unfurl, the chips and the action
sheet are all withheld; the sheet especially, since Copy would hand the deleted text back.
`apps/web` can render a tombstone and cannot create one.

**Mentions in a message.** In a group room every `@name` of a member — by the name every row in the
room draws them by, mine included — and every everyone word (`@all`, `@전체`, and the older
`@channel`, `@here`, `@everyone`) is drawn as a mention, on anyone's message: the row hands
[`MessageText`](../../../src/app/features/channels/components/MessageText.tsx) the room's words from
[`utils/mentionHighlight.ts`](../../../src/app/features/channels/utils/mentionHighlight.ts). Every
mention is drawn in DoU's brand colours. Anyone else's is coloured text with no chip, the way a phone's
chat draws one — semibold navy (`brand-ink`) on a light bubble, since lime text does not read on
white, and lime (`primary`) on a dark one: my own, and every bubble in dark mode. This says how the
text is written, not whom it calls. A mention **of me** is louder, a brand-lime highlight behind navy
text. Whether a message calls me is its record when it has one — the message's `mention$` names one of
my ids (my uid in the room's cloud, or the account's) or calls everyone (`isMentioningViewer`, from
`@chatic/data-*`), the record the push reads too, which is what the sender picked in their composer,
filtered to the room's members by the server. A message with no record — sent before mentions
travelled with the message, or while the socket service does not forward them — is read by its text
instead, in a group room only: my `@name` or an everyone word marks it. My names are every name a sender's list could have
shown me under — my place nick, my nick, my account name — since the text holds whichever one they
saw. My own message never calls me, even one calling everyone.

**A tap on a member's mention opens their profile** — the sheet their avatar opens
([Opening a person](#opening-a-person)), on anyone's message, mine included. The room's `@` list says
which member a name is (`MentionViewer.people`); an everyone word and my own name open nothing, and
like a link, a mention does not open after a hold that brought up the action sheet. Mentions are
marked in plain text only, never inside a link or a code span, by the rule the composer counts a pick
by (below), so `@레인님` marks `@레인`. A 1:1 and a self chat draw no mentions: they have no `@` list,
so an `@name` there is plain text. A thread's root follows the same rule, with one difference: it
is drawn on the page, not in a bubble, so every mention in it takes a pale lime chip behind navy text
— coloured text alone does not stand out from the body on white, and on my own root the lime meant
for my dark bubble would not read at all. A mention of me keeps its stronger chip there, so it still
reads louder.

## Opening a person

A sender's avatar and the name above it open that person's profile full-screen. This is
`MemberProfileDialog`, the same sheet the settings member list opens
([channel-settings.md](./channel-settings.md)). In a 1:1 the header opens the peer the same way.
In the room the sheet can **view and start a 1:1** — the last only where
`canStartDmFromProfile` allows ([dm-and-self-chat.md](./dm-and-self-chat.md)). `canKick` is always
false, because removing someone belongs on the settings screen, where you can see the member list it
changes. The owner
mark reads `isRoomOwner` with the member's join, as it does in settings — never in a 1:1.

The sheet shows the person exactly as the tapped element showed them. `ChannelMessageRow`'s
`onOpenProfile` receives the `{ id, name, avatar }` the row drew (`ownerDisplayName`,
`ownerAvatar`), so the row and the sheet cannot disagree about who someone is. The header hands
over the peer through `resolveUserName` and the peer's place-profile photo. The page keeps the last
person opened after the sheet closes, so the name stays on screen while the sheet slides away.

Only a row that shows its sender is tappable. My own rows, system notices and grouped follow-up rows
(which draw a spacer instead of an avatar) are inert, and so is a row with no owner id. So is a
webhook send's (`isWebhookChat` from `@chatic/data-*`): its sender is not a member, and its system
account has no profile to show. The avatar is
a real `<button>` labelled `chat.room.openProfile`, in the row's avatar slot, outside the bubble's
long-press target. A tap on it can't open the action sheet or the image viewer. The name is a second
target for the same action. It is left out of the tab order, so keyboard users reach the action
only once.

My own profile is never opened from the room. Its only action, "profile settings", needs
`PlaceProfileEditDialog` and `usePlaceProfileAbsent` (a `profile.get-mine` round trip), and the room
does not mount either. None of the room's tap targets can name me anyway, so `openMemberProfile`
just refuses my id. The thread page follows the same rules for its subject's author and its reply
rows.

## System notices

Joining and leaving leave one `stereo: 'system'` row in the channel, with `subType: 'join' | 'leave'`
and **an empty `content`**. The server stores no sentence, so the client composes one:
[`systemMessageSuffixKey`](../../../src/app/features/channels/utils/systemMessage.ts) maps the
subType to an i18n key holding only the trailing clause, and the actor's name is rendered separately
as a bold prefix. That split is what makes both languages read naturally — Korean puts the particle
after the name, English puts the verb after it.

The name comes from the site profile first, then the row's `ownerName`.

`subType` empty or unknown returns `null`, and the row falls back to the legacy path: older rows
stored the whole sentence in `content`, and a regex splits the name off it. The fallback does not
branch on tone, because without a `subType` there is no trustworthy way to tell a departure from an
arrival, and re-deriving it from the sentence is precisely what the fallback exists to avoid.

Tone is `default` (a tinted pill) everywhere except a **1:1 `leave`**, which draws as untinted red
text. A DM is one other person, so their leaving is not something the room can report neutrally.
Groups keep the pill for both events.

My own join and leave rows never render at all — `useChats` drops them, since they carry nothing for
their own subject. System rows are also excluded from grouping, and they never show a read receipt.

Unread badges count user messages only; the home list subtracts `channel.metaNo` (the non-counting
event total) for that, which is the home feature's concern.

## Legacy `attach$`

Before the server built `blocks$`, it stored a webhook's card as `attach$`, a Slack-style attachment
the row drew as a card of its own under the body. The server no longer stores it on new messages, but
still returns it on the old ones, and this row no longer draws it: an old message shows as its
`content` in a bubble. That text is whatever the sender sent as `content` — the server does not write
it — so an old message whose sender left `content` empty shows an empty bubble.

## Message text is the desktop's dialect

Message text is a small markdown-like dialect, the one the desktop composer writes: `**bold**`,
`*italic*`, `~~strike~~`, `` `code` ``, triple-backtick fences, `> ` quote lines, `- ` and `1. ` list lines and labelled links.
[`messageTokens.ts`](../../../../../libs/core/data/model/src/messageTokens.ts) in `@chatic/data-*` reads exactly that set,
with the desktop reader's rules for quotes and marks, so a formatted message reads the same on both.
Headings stay literal, and there is no escape syntax: a backslash is a backslash.

The formatting lives in `content` itself, not in a field beside it. A field of ranges would need a
server change, offsets that drift on Korean and emoji and on every edit, and `content` would still
have to carry the plain text for search, previews and pushes. Reading the dialect costs only this
file, and messages already sent read the same way as new ones.

The passes run in this order, and each only sees what the one before left as text:

1. **Fences** become `codeBlock`; their contents stay literal.
2. **Quotes** — consecutive lines that start with `> `, or are a lone `>`, become one `quote` token.
   The space is required, so `>_<` and `>.<` stay text; the composer always writes `> `. The line
   break beside a quote is dropped, since the quote is its own block — which also means a blank line
   left just above a quote does not show, as on desktop.
3. **Lists** — outside quotes, a run of lines that start with `- `, `* ` or one to three digits and
   `. ` becomes one `list` token, from an unindented first line to the first line without a marker.
   Each item carries its `depth`: indented further than the item above is one level deeper, at most
   three levels, so the composer's four spaces and two typed by hand read alike (ADR-0396). Numbers
   show as written. `MessageListBlock` draws it.
4. **Inline code** in backticks becomes `code`.
5. **Links and marks** in one leftmost-first pass: a labelled link, then `bold`, `italic`, `strike`,
   then a bare `url`. A mark stays on one line and needs its closing marker, so a lone `*` or a mark
   cut off by truncation stays text. Marks nest, because the desktop composer's format buttons stack
   them: `***x***` is bold around italic, `**a *b* c**` italic inside bold, and a mark token carries
   its words as `children`. Inside a mark only marks are read again, so an address inside `**…**` is
   not linked and is not unfurled, as on desktop. A mention inside one is still drawn, because the
   mention highlight works on the words.

The dialect's ambiguity is the desktop's too: text that only looks like a mark is one —
`2 * 3 * 4` reads `3` in italics.

Where the two readers still differ: they cut a bare address at different characters, and this file
draws a mention inside a mark, where the desktop shows the mark's words as plain text. Fences follow
the desktop's rule — see below.

A `url` token may carry a `label`: `[words](https://…)` — what the desktop composer's link dialog
sends — is drawn as the words linking to the address, the home preview shows the words, and the link
card unfurls the address. The words hold no brackets or line breaks and the address must be http(s),
start with a host and hold no spaces or parentheses, so `[x] done (see notes)` and
`[x](javascript:…)` stay literal. An `@name` is text too; the one thing drawn on top of it is the
mention highlight (see [A message row](#a-message-row)), which only marks words inside text and marks.

A quote is drawn as a block with a rule on its left, in the bubble's own text colour faded rather
than an accent, so the same style reads on the light bubble, the dark one and a thread root on the
page, in both themes. The home preview drops the markers and keeps the words.

Code takes its tint from the bubble it sits in. My bubble is navy in both themes, and a fixed dark tint
— right for the other person's light bubble — disappeared into it, taking the block's edge and every
inline code chip with it. `MessageBubble` marks its variant (`data-variant` on a `group/bubble`), and
the kit's `CodeBlock` and `InlineCode` switch to a light tint inside mine; outside a bubble (the expand
dialog, a thread root on the page) they keep the dark one. A fenced block also carries a thin border,
so its edge stays visible where the tint is close to the ground, and a header row ruled off from the
code with the language tag and an icon-and-label copy button.

An inline code chip carries a border and its own colour too (`code-inline` — a burnt orange on the
light ground, a lighter amber on the dark one), the way Slack sets one off: monospace on a tint alone
read as part of the sentence. Inside my bubble the chip keeps the bubble's white text instead, since
the light-theme accent sinks into navy.

Code resolves **before** URLs, so `https://…` inside a code span is neither linked nor offered to
the unfurl card. Trailing sentence punctuation and unbalanced brackets are trimmed off a matched
URL, so `…see https://example.com/a.` links to `/a`.

**A fence closes at a run of backticks at least as long as the one that opened it**, and that
closing run is consumed whole — the desktop reader's rule. It is what lets a code sample hold a
fence: the desktop composer wraps code containing ` ``` ` in four backticks, and closing at
the next three cut such a block short and spilled the rest of it out as text. An opening run that
is never closed stays text, every backtick of it — unless the bubble cut the message, in which case
the block runs to the cut and a shorter run inside it does not end it.

`useUrlMetadata` fetches the unfurl's metadata through the bridge and caches the answer — including
a null answer — in a module-level FIFO map of 500, so scrolling never re-asks and a page with no og
tags is not retried.

## The composer

`MessageInput` is a floating pill over the list, with no surface of its own, so messages scroll
behind it right to the screen edge. Its bottom inset is
`max(8px, --safe-bottom, max(--keyboard-height, --attach-inset) + 8px)` — a max, never a sum, or the
keyboard's own edge-to-edge height gets the safe inset added on top of it. `--attach-inset` is the
attach panel standing in the keyboard's place, which the panel writes on the composer itself, at once
or frame by frame as it slides; the larger of the two is what keeps the composer still while the
keyboard and the panel trade places
([layout-shell.md](../../shell/layout-shell.md#the-attach-panel-takes-the-keyboards-place)).

**The keyboard must not close between sends.** Three things together achieve that, and removing any
one of them breaks it:

1. An idle send button is `aria-disabled`, never really `disabled` — a disabled form control
   receives no pointer events at all, so step 2 would never run.
2. Both `pointerdown` and `mousedown` have their default prevented, on the whole bottom bar except
   inside the field itself. iOS WKWebView moves focus on `mousedown`, so cancelling `pointerdown`
   alone leaks. "Inside" is a `contains` check, not an equality: a tap on the rich field lands on a
   line inside it, and cancelling that would keep the field from taking focus. `touchstart` is
   left alone: cancelling it would kill the send `click` too.
3. `touch-manipulation` on the composer, so rapid taps are not read as a double-tap gesture.

**Enter sends where there is a hardware keyboard, and breaks the line where there is not.** Both the
room and the thread ask [`isSendKey`](../../../src/app/features/channels/utils/composerEnter.ts):
Enter without Shift, outside an IME composition, sends; Shift+Enter is a newline. A touch keyboard has
no Shift+Enter, so there Enter stays a newline and the send button sends. The user agent alone gets
this wrong — the iOS app running on a Mac, and an iPad on a trackpad, still report an iPad user agent
while typing on a hardware keyboard — so a mobile user agent only keeps Enter as a newline when the
primary pointer is not `(hover: hover) and (pointer: fine)`.

The composer is disabled outright when the DM peer is gone — see
[dm-and-self-chat.md](./dm-and-self-chat.md) — and while I have locked its input
([the input lock](#the-input-lock-a-lab-experiment)) — not while it is editing a message, which sends
nothing new (see Editing).

### The rich composer

The room and the thread use
[`RichMessageInput`](../../../src/app/features/channels/components/RichMessageInput.tsx) in place of
`MessageInput` (ADR-0406), for everyone. It is a Lexical field that draws the message dialect as it is typed.

- **The rules are the desktop's.** `COMPOSER_TRANSFORMERS` in `@chatic/design-system-chat-core`:
  `- `, `* ` or `1. ` at the start of a line makes a list at once, `**bold**`, `*italic*`,
  `~~strike~~` and `` `code` `` show when closed, and `> ` quotes. `+ a` and `2026. a` stay text, as
  readers draw them.
- **The value is still the markdown string.** Drafts, sending and editing are the same code.
- **Enter.** The page decides first, with `isSendKey`, through `onEnterKey`. Where Enter does not send,
  it continues a list, and Enter on an empty item leaves it. Shift+Enter in a list item starts the
  next item.
- **An empty line starts plain.** A new list item, or the field after a send, does not carry the style
  of the line before it.
- **The field answers the textarea reads.** `value`, `selectionStart` and `setSelectionRange` on the
  field's root count the caret in the markdown string, so the mention picker and the edit bar work
  unchanged. A caret at the end of a styled run reads inside its closing marks, so a pick there writes
  `**hi @name** `, the name still bold and the space after the marks; a pick keeps any closing marks
  it meets (`applyMentionPick`). Until a value the page sets has reached the editor, the field answers
  with that value and a caret at its end, so the edit bar's move to the end lands there.
- **Reads are cheap.** The mention picker reads `value` and `selectionStart` on every key, so the field
  works the answer out once per editor state and reuses it. A single plain line counts the caret
  straight from its text runs; only a styled line rebuilds the markdown to find it.
- **A send on iOS corrects the keyboard's next input.** The iOS Korean keyboard sends no composition
  events: it keeps the syllable it is building to itself, so after the field is emptied the next consonant
  joins the sent syllable (`가`, send, `ㄴ` → the keyboard deletes a character and inserts `간`). Dropping
  the focus and taking it back ends that syllable, but on a device the keyboard visibly drops for a frame
  on every send, so the field keeps the focus instead. After the send button sends, the field remembers the
  keystrokes of the last sent syllable (`utils/hangulCarry.ts`). While it does, it cancels the keyboard's
  `beforeinput` edits, tracks the text the keyboard believes is there, and shows only what was typed after
  the held keystrokes (`간` → `ㄴ`, then `가나` → `나`). On an empty field WebKit reports the keyboard's
  delete only as an `input` event, so that is handled too. It lets go once the keyboard's text has moved
  past the sent syllable, when the field holds something the keyboard did not type, on any other kind of
  edit, and when the field loses the focus. It does this only on iOS WebKit and only when the field had the
  focus and can be edited. Enter-to-send, which the phone keyboard never does, skips it.
- **Backspace after Hangul on iOS is the keyboard's.** The iOS Korean keyboard takes one jamo off the
  syllable it is building (`녕` → `녀`) and remembers the text before the caret. When the editor cancelled
  the Backspace key and deleted the whole character itself, the keyboard's memory and the field drifted
  apart: the next keys rebuilt the deleted text or its prediction came back. On iOS WebKit, with a
  collapsed caret right after a Hangul letter, the editor no longer cancels the key at keydown, so the
  keyboard's own delete, with its target range, reaches the editor. It stops the key at `KEY_DOWN_COMMAND`
  rather than `KEY_BACKSPACE_COMMAND`: a handled Backspace command makes the editor drop the next
  `insertText`, which is the keyboard's replacement syllable. Latin text, a selection and other
  platforms keep the editor's own Backspace.
- **The page's own changes are not undone.** A send that empties the field, an edit that fills it and a
  pick each clear the undo history, so undo never brings back a sent message.
- **No menu formatting.** The OS text-selection menu is left as it is; styles come from typing only.
- **Not yet.** An `@` right after an opening mark (`**@`) opens no list, as in the plain field; a
  pasted link keeps only its label, because the phone has no link rule yet.

### Mentions

A group room's composer looks people up as `@` is typed —
[`useMentionComposer`](../../../src/app/features/channels/hooks/useMentionComposer.ts) holds the state,
[`MentionSuggestions`](../../../src/app/features/channels/components/MentionSuggestions.tsx) draws the
list, and [`utils/mentionInput.ts`](../../../src/app/features/channels/utils/mentionInput.ts) holds
the rules. The room and the thread wire it the same way.

- **An `@` at the start of the text or after whitespace opens the list**, so an e-mail address does
  not. What follows it, up to the caret, filters the rows (case-insensitive, anywhere in the name); a
  space closes it, so a name with a space in it is found by its first word. A lone Hangul consonant or
  vowel at the end is left out of the filter: each syllable starts as one (`@민ㅅ` on the way to
  `@민수`), and matching it would empty the list at every other keystroke.
- **The list follows the caret, not only the typing.** A tap or an arrow key that moves the caret into
  an `@` word opens it and out of one closes it; leaving the field closes it. A pick is worked out
  again from where the caret is at the tap, and replaces the whole `@` word the caret is in, so a pick
  in `@Mi|nsu` leaves no `nsu` behind.
- **The list sits inside the composer bar, right above the field**, not in a sheet: a sheet would take
  the keyboard away while the name is still being typed. Inside the bar it rides up with the keyboard
  and the message list clears it by the bar's measured height, as it clears the picked-photo strip.
  Its rows cancel `mousedown`, so a tap keeps the field focused (in WebKit the focus moves there), and
  `pointerdown` for a mouse only: on touch, cancelling it would stop the list panning. The thread's bar
  does not cancel them itself.
- **The rows** are "Everyone" first, then the room's active members by the name every row in the room
  draws them by, sorted by that name, and me last. I am offered so a message can call me too — a note
  to myself that lands as a mention of me, as the desktop's list allows — and I sort last so a short
  query's first row is someone else. A member with no name yet is left out: there is
  nothing to write. The everyone row writes the UI language's word — `@전체` in Korean, `@all` in
  English (`chat.mention.everyoneWord`) — and is found by either word, by its title ("모두에게",
  "Everyone"), and by `channel`, `here` and `everyone`. Readers mark every one of those words in any
  language: the sender's language picked the word, not the reader's, and `@channel` is what the row
  wrote before. What a mention calls is the pick, not the word, so the change of word changes no
  notification.
- **A pick writes `@name ` and remembers who it means.** At the send, the picks whose `@name` is still
  in the text go with the message as `mention: { userIds, all }`; a name deleted before the send, and
  an `@name` typed by hand, call nobody. No pick left means no `mention` field at all. The server keeps
  what was picked, filtered to the room's members, as the message's `mention$` — the record a reader's
  phone is notified by when they set the room to "Mentions only" (see
  [channel-settings.md](./channel-settings.md)), and the one the row reads above.
- **A name is still in the text** when it follows an `@` that starts a word and does not run on into
  more of a name: a Latin letter, a digit, `_` or `-` after it runs it on (`@Min` is not in `@Minsu` or
  `@Min-jun`), anything else ends it — a Korean particle or honorific (`@민수님`, `@민수가`) or
  punctuation. Where one name in the room starts another (`민`, `민수`), the longest one the text holds
  is the one it names, so `@민수` never counts as a pick of `민`.
- **A backspace at the end of a picked name takes the whole name**, and forgets the pick, the way a
  chat app's mention goes in one keystroke: half a name would call nobody and read as a typo. It counts
  a plain backspace and a Korean keyboard breaking the last syllable back into its consonant (`@민수` to
  `@민ㅅ`), and only at the name's end: the space after a pick goes by an ordinary backspace first, and
  a name typed by hand is ordinary text (`removeWholeMention`).
- **A press reads the picks; only a send forgets them.** A press that sends nothing leaves them in
  place, and a caption that comes back to the field because its photos were all refused gets its picks
  back with it.
- **Not yet end to end.** Until the socket service forwards `mention` on `chat.send`, the field stops
  there: the message is delivered and calls nobody. The desktop's composer does not send it yet either,
  so a mention written on the desktop calls nobody on the phone. Nothing here changes when either
  starts.
- **Not in a 1:1 or a self chat.** A 1:1 notifies every message whatever its level, and has one person
  to call; a self chat has nobody.
- **A caption carries the mention** like the text: photos sent with the field's text take it on the one
  message that carries the text (`sendPicked(text, mention)`). A failed send keeps it on its row, so a
  retry sends it again.
- **The picks are not drafted.** They live with the open composer: leaving the conversation keeps the
  text (below) but forgets who its names meant, so a draft sent later calls nobody. Keeping them would
  mean storing member ids beside every unsent text, for a case that is rare and costs only the call.

### The composer's draft

Each conversation keeps what was left unsent in its composer (ADR-0183). The key is the room's channel
id, or `channelId#rootNo` for a thread, so a thread's draft is its own and not the room's.

- **The text** lives in `useComposerDraftStore` (`stores/useComposerDraftStore.ts`), persisted on the
  device as `chatic.composer.drafts`, so it outlives a restart. The rules (empty drops, the cap, held
  files never stored) are `createComposerDraftStore` in `stores/composerDraftStore.ts`;
  the app file only picks the device storage and the held-file type. The room and the thread read and write
  it through `useComposerDraft(scope)` in place of `useState('')`: opening a conversation shows its
  draft, and a route that moves to another room or thread without remounting the page (a push banner
  tapped mid-sentence) shows that one's. An empty draft is not kept, so clearing the field after a send
  — text or a caption — clears the draft. At most 50 conversations keep one, the oldest write dropped
  first; storage that fails costs the draft, never the composer.
- **The files waiting above the field** (the files entry, [image-send.md](./image-send.md)) are kept in
  the same store, per conversation, in memory only: a page `File` cannot be stored, and a file from the
  app is a copy it sweeps from its pick folder after a day — one kept that long can be gone at the send,
  which then fails as any gone shell file does. They come back with the conversation while the app runs.
- **The in-app photo pick is not drafted.** It goes, with the attach panel, when the conversation
  changes.
- **Editing a sent message is not drafted.** The edit borrows the composer's field but not its draft: the
  text being written stays in the draft, untouched, and is back in the field when the edit closes. What
  the edit types lives only as long as the edit.
- **Sign-out clears every draft** (`clearComposerDrafts`, registered in `main.tsx`), so the next account
  on the device never opens a room onto another person's unsent words.
- **The chat list shows a room's draft** in place of its last message — see
  [home/last-chat.md](../home/last-chat.md#a-rooms-draft).

### The input lock (a Lab experiment)

A person can lock the composer of a room they mostly read, so nothing goes out of it by accident. It
is behind the Lab switch `feature.chatInputLock` (default off) and is offered from the room's settings
([channel-settings.md](./channel-settings.md#the-input-lock)).

- **It locks my input, on this device, and nobody else's.** Other members, and my other devices, see
  no change. The server knows nothing about it either: the lock stops this composer from sending, it
  is not a rule about the room. A message that arrives still arrives.
- **A thread answers to its room's lock.** Both screens read `useChatInputLock(channelId)` with the
  room's channel id, so locking a room locks the replies under it, and one switch lifts both.
- **Locked, the composer is disabled the way a departed DM peer disables it** — the text field, the
  send button and the attach panel together — and its placeholder says it is locked. The attach
  button's slot holds a padlock (`ComposerLockButton`) instead, and a tap on it lifts the lock with a
  toast. A draft already in the field stays there, and is still there once the lock lifts.
- **What it does not cover.** Reactions, editing or deleting my own messages, retrying a failed send,
  and a share from another app into the room. Each is a deliberate act from somewhere other than the
  composer, which is where an accidental send happens.
- **Switched off in Lab, nothing is locked and nothing offers a lock.** The stored locks are kept, not
  cleared, and come back when the switch does. The rule lives in `useChatInputLock`, which takes the
  switch as an input, so no screen can enforce a lock the Lab has turned off.
- **The locks are `useInputLockStore`**, persisted as `chatic.composer.inputLocks` behind the same
  storage guard as the drafts, keyed by channel id. Sign-out clears them (`clearInputLocks`, registered
  in `main.tsx`), because they name the signed-in person's rooms.

## Scrolling

[`useChatScroll`](../../../src/app/features/channels/hooks/useChatScroll.ts) owns the container ref
and reconciles four behaviours in the reversed list:

- **Follow a new message down only for someone still at the conversation**: within 48px of the
  bottom, or the author of the message. A reader in history stays where they are: following every
  message pulled them out of history whenever anyone spoke, which in a busy room read as the room
  reloading under them. The author rule is per account, so a message I send from another device also
  brings this one down. A
  new message is recognised by the previous latest message still being in the list with something
  after it, not by the list growing: once the window is full, an arrival pushes the oldest row out
  and the length stays the same.
- **Keep a reader in history on the same rows when a message lands below them.** Blink (Chromium,
  and the Android WebView) does this itself: its scroll anchoring moves the offset by the new row's
  height. WebKit keeps `scrollTop`, so a row added at the bottom pushes the view up by that row's
  height. The hook notes where a row the reader is looking at sits — a row, found through
  `data-chat-no`, never the date group around it, whose top can stay put while its rows move — and
  after the commit takes back however far it moved. It leaves the offset alone where the engine has
  already moved it during that commit, which is Blink, and while the reader is still moving the list
  (a scroll event in the last 150ms, not counting the hook's own corrections): assigning
  `scrollTop` stops iOS momentum dead, and a one-row creep mid-fling costs less.
- **Ask for an older page once less than two viewports of history are left above the reader**,
  checked on every scroll event and again after every commit that changes the list or the paging
  state. A page
  takes a request's round trip — a few hundred milliseconds on devices — and the old check (200px
  from the top, behind a trailing debounce that never fired while the list was moving) only ever ran
  once the reader had stopped at the top, so every page was a visible stall. The after-commit check
  matters as much as the scroll one. A page that lands with the reader still inside the distance
  brings in the next one without another scroll event — a fling outran it, or most of its rows were
  reactions and replies the feed hides. A thread too short to scroll pulls in older pages until two
  viewports of history sit above the reader or there is nothing older, where before its older
  history could not be reached at all.
- **Re-pin** when the composer grows — a growing composer height is the only signal a native WebView
  gives that the software keyboard opened.

**An older page landing does not touch the offset.** Rows added at the top of a reversed list leave
what the reader sees where it is, in Blink and WebKit alike. (For a reader in history the anchor hold
below does run on that commit, and finds nothing to correct.) The hook used to restore the offset it
captured when it asked for the page. A reader who kept scrolling while the page was in flight was
thrown back by exactly the distance they had scrolled, and on iOS the assignment also killed the
fling.

Both engine facts were measured on 2026-10-02, in Chromium 152 and in iOS 26 Safari (the engine of
the app's WKWebView), on a plain reversed list: 50 rows added at the top moved a visible row by 0px
in both, while a 60px row added at the bottom moved it 72px up in WebKit (the row and its gap) and
0px in Blink.

`useChatScroll` also keeps `readingHistoryRef` current for `useChats` — whether the reader is away
from the bottom — which decides whether rows arriving may push the oldest rows out of the window
([data-layer.md](./data-layer.md)).

Per-channel offsets are remembered through `useScrollRestoration`: stashed on unmount, restored once
on the next mount. Restoration beats the bottom pin (the first page arriving otherwise reads as a
new latest message and overwrites it), and it is consumed exactly once.

The offset is counted from the bottom of a reversed list, so on its own it is only right if nothing
changed below the reader while they were away. A reader who opens a thread in a busy room comes
back to rows that arrived meanwhile, and the bare offset put them that many rows' height away from
where they left — a different thread every time, which read as a random jump. So the hook also
remembers the row at the centre of the view and how far it sat from the top of the list (the same
row `captureView` anchors on, kept per channel while the reader is away from the bottom and dropped
when they return to it). The restore applies the offset, then, if that row is drawn, moves the
list by however far the row ended up from where it was. A row no longer in the window keeps the
bare offset. Nothing is remembered before the room has drawn its first rows (`drawnRef`), so the
empty first render of the revisit cannot erase it, and a pin to the bottom forgets the row along
with the offset, so a room left right after a send or a jump to the latest comes back at the bottom.

**Where the room opens** (Figma 6170:26376, spec F-13/F-14). Entering from the home list, the room
works out once, from my read cursor as it stood on entry (`readCursorOf(readPositionOf(...))`, the
cursor the unread badge counts from), where my unread messages start: the first drawn message from
someone else past it (`unreadEntryOf`). If the drawn window may start after that, it widens the cached
window once (`loadUntil`) before deciding; a first unread row that is not cached at all is not worth a
network page here, and the oldest drawn one stands in.

- It is decided from the drawn rows, not from the badge alone: the channel row's head can lag the
  messages the chat sync has already cached, and a badge of 0 would hide unread rows on screen.
- A red `UnreadDivider` — "여기부터 안 읽은 메시지 n개", n the larger of the badge (`unreadOf`) and the
  unread rows drawn — sits above that row for the rest of the visit.
- The room lands there through the jump store with `{ highlight: false, block: 'start', quiet: true }`:
  the row at the top, the divider kept in view below the header by a scroll margin sized from the
  measured header (`:has(+ [data-unread-divider])`, `--unread-divider-margin`),
  no highlight, and no toast if it cannot get there. A few unread messages near the end leave the list
  at the bottom anyway — a row there cannot scroll to the top.
- When I have an unread mention at or after that row, the room lands on the oldest one instead, as an
  ordinary highlighted jump, and the mentions pill counts what is left.
- A back press onto a remembered offset (`POP` with a restore pending), or a visit that opens on a
  message someone asked for (a search hit, a notification, a push), keeps its own position; the
  divider still shows. A remembered offset alone does not: every room visited before has one, and
  coming back in from the home list is a fresh look at what is new.
- Until the room has decided, the first page's bottom pin is held (`suppressAutoScroll`): the pin is
  deferred to a frame after every effect and would undo a landing decided in the same flush. With
  nothing unread, the room pins itself to the newest message once it has decided (`landAtBottom`).
- That landing pin stands down for a reader who has already scrolled away from the bottom since the
  room drew its first rows, checked when it is asked for and again in the frame that would move the
  list. The decision waits for my join and the channel, which can arrive after the rows are on screen;
  a reader who started scrolling up in that gap was thrown back to the newest message, and an older
  page asked for at the top then landed off screen. A refused older page was never asked for again,
  because the retry after the backoff only fires while the reader is still near the top. A
  remembered offset put back on entry is the hook's own scroll, not the reader's, so it does not
  stand the pin down; and a pin asked for in one room is dropped if the page has moved to another
  before its frame runs.
- After landing — at the first unread or at a mention — the latest pill counts from the entry cursor
  for that first stay away from the bottom (`awayFromCursor`), so it says how many unread messages are
  below rather than none.

`suppressAutoScroll` stands the bottom pin down while a message jump is positioning the view;
`scrollToBottom` defers to a `requestAnimationFrame` that runs after every effect, so without it the
pin always won. It holds every way the pin fires — a new latest message, the composer growing, and
the resize/focus pin that otherwise follows the keyboard and the field taking focus. Only a jump into
the room holds it — a jump to one of its replies belongs to the thread page.

`holdBottomPin` is the narrower hold a message edit uses. Opening an edit focuses the composer and
grows it, and either pin would carry the list away from the message being changed, so it stands down
the focus/resize pin and the composer-growth pin. It leaves the new-message handling alone: rows still
arrive during an edit, and a reader up in history must still be held in place while they do, which
`suppressAutoScroll` would stop as well.

A jump lands on `[data-chat-no]`, so **every row the feed draws carries it**, system notices
included. A legacy notice stores its whole sentence in `content` ("…님이 들어왔습니다"), search matches
that text, and a notice without the anchor was a hit the jump could only answer with "couldn't find
that message" while the notice sat on screen.

### Gaps in the cached history

Where the cache skips history no page has fetched (`gaps`, see
[data-layer.md](./data-layer.md#gaps-cache-first-the-server-only-for-what-is-missing)), a `GapDivider`
stands above the first row the feed draws on the gap's newer side. Before it, the two runs met behind
nothing but a date divider, and nothing ever filled what was between them. It fills itself: once on
screen, with a socket that can carry a page, it asks for one page from the side the reader came from —
upper half of the viewport means the reader is below it, scrolling up. The parent keys it by the gap
and by how much of it is still unanswered, so any page that lands — even one of nothing but deleted
messages, which moves neither edge — mounts a new divider that asks again while it is still in view.
A tap does the same, and is the only retry after a failure. Two gaps with only undrawn rows (replies,
reactions) between them sit above the same row, and each gets its own divider.

Two more things serve the cache-first rule. `useChatScroll` reports the row the reader is reading
(`onReadingRow`) while they are away from the bottom, and the room re-checks that row's block against
the server (`revalidateAround`). And a list change that leaves the newest row alone — an older page at
the top, or a gap filled — goes through the same anchor hold as an arrival when the reader is in
history. Rows added at the top move nothing, but a gap filled below a reader who jumped into old
history pushes them up in WebKit, just as an arrival does.

The view is read again (`captureView`: the offset, whether the reader is away from the bottom, and
the row at the list's centre) only after a commit that changes the list, never on every render. The
room re-renders on each keystroke in the composer, and a hit test plus a forced layout per keystroke
buys nothing, since scroll events keep the reading current in between. The centre can land in the
12px gap between two rows, so a miss is probed again a little below and above it
(`ANCHOR_PROBE_OFFSETS_PX`).

## Jump pills

One floating pill sits centred above the composer when there is somewhere to jump
(`useRoomJumpPills`, the kit's `JumpPill`, Figma 6002:40133 · 6002:41749). Mentions win when both
apply.

- **Mentions** — the reader's unread mentions in this room, from the device's notification inbox
  (`app/stores/useNotificationStore`; [notifications](../notifications/README.md)), oldest first. A
  thread mention points at its root's row in the room. They are taken **when the room opens**:
  entering moves the read cursor, and the cursor reads the room's inbox items, so a later read would
  find nothing. A tap jumps to the oldest one left through `useMessageJumpStore` — the same scroll,
  older-page loading and highlight a search hit gets — and reads its items; a mention whose row
  scrolls into view by hand counts as reached too (checked on scroll and as the list changes).
- **Latest messages** — while the reader is away from the newest messages (`useChatScroll`'s
  `isAwayFromBottom`, the same slack that decides the bottom pin), how many messages from others have
  arrived since they left; a tap scrolls smoothly back to the bottom, and arriving there clears it.

Both play the selection haptic when tapped.

The page keeps the pill mounted and passes `shown` (false with nothing to jump to or while room search is
open), so it rises in when it appears and fades out when it goes, keeping the last label while it leaves.
It is keyed by the room and the last variant shown: switching between mentions and latest drops the old pill
with no exit and plays the new one's entrance, and moving to another room drops the pill the same way.
The mention snapshot is tagged with its room, so a room's first render never offers the previous room's
mentions.

**The highlight.** Every jump — a mention pill, a search hit, a notification, a push — lands the same
way (`useMessageJump`): the row scrolls to the centre and, for a little over two seconds, sits in a rounded
light-lime box 8px in from either edge, its light bubble turned to the page ground with a lime
outline (Figma 6002:40741). The box is a pseudo-element behind the row and the outline an inset
ring, so nothing in the row moves when it comes and goes; the bubble reads the row's
`data-highlight` attribute for it. Taking the highlight off removes only the classes it added.

The box fades in over 150 ms while it scales up from 96% on a spring, holds for 1.4 s and fades out
over 600 ms, animated on the pseudo-element alone, so the row's layout never moves. Each stretch carries its own
easing on its keyframe; one easing over the whole run would bend the 150/1400/600 split. The
`data-highlight` attribute comes off when the fade-out starts, and the bubble's ground and ring ease
back over the same 600 ms, so the whole highlight leaves together. A target found within two screens
of where the reader is, on the first look, is reached with a smooth scroll. One found further away on
the first look jumps without animation to three quarters of a screen from it, then scrolls smoothly the
rest, so the move still reads as movement. One that needed older pages first jumps there at once: a long
smooth scroll through pages still loading kept chasing a target that moved as rows arrived. The quiet
room-entry landing (`quiet`) never glides. With reduced motion asked for, the scroll is
instant and the box and ring simply appear and go.

A target the surface never got to — the reader left while it was still loading — is dropped when the
surface unmounts. Left in the store, it fired the next time the same room or thread opened and
flashed a message nobody had asked for that time. The drop waits one tick and a remount of the same
room or thread cancels it: StrictMode mounts every screen twice, and a target set before the room
opened (a home search result in that room) was dropped on the first, throwaway mount.

## What not to do

- **Do not add a stereo branch to the page.** Pass a variant into a component. Scroll anchoring,
  keyboard compensation, grouping, reactions, threads, read cursors and pagination are identical
  across all three stereos, and splitting the page duplicates all of it to serve seven branches.
- **Do not render a name inline.** `resolveUserName`
  ([`utils/displayName.ts`](../../../src/app/features/channels/utils/displayName.ts)) is the one
  chain — site profile nick, then the member row's nick and name, then the chat row's embedded
  `owner$.name`, then a label — and every candidate passes `isRawIdNick` first, because the server
  seeds an unnamed user's `name` with their account UUID. A fourth hand-copied chain is how the same
  person ends up with two names one line apart.
- **Do not open a URL with an anchor's default.** Everything outbound goes through
  `openExternalUrl`, or the native WebView navigates away from the app carrying the session and
  offers no way back.
- **A mini app link opens in the app, not the OS.** `openExternalUrl` hands every other address to
  the OS browser, but in an app whose handshake lists `OpenSubWebView` it opens a mini app's app link
  (`https://app.chatic.io/apps/<appId>?…`, or the dev host) or a page's own address
  (`https://<label>.apps.chatic.io/…`, or the dev domain) in the sub WebView, over the room. A mini
  app is meant to run with its bridge, and the OS would show its own address in a browser; whether the
  OS hands an app link back to the app that sent it is not this app's to decide. A page's own address
  counts too because a message sent before its page shared the app link carries one, but only on
  this build's own page domain: a page of the other stage would run against this build's session, so
  it goes to the OS. An app link names an app, resolved for this build's stage whatever its host; one
  naming an app this build does not know goes to the OS, so a tap always opens something. A refusal
  from the shell is logged and nothing opens. In an app without the sub WebView all of them go to the
  OS as before. The reading and the opening are
  `bridge/subWebViewLink.ts`, shared with the link the shell hands over
  ([push-navigation.md](../../bridge/push-navigation.md)).
- **Do not prevent `pointerdown` on touch** anywhere in the list. See the long-press note above.

## Notes for implementers and tests

- `ChannelRoomPage` is the largest file in the feature, and its test (`ChannelRoomPage.test.tsx`)
  renders it with every hook mocked, so it pins what the page draws, not the logic behind it. Logic
  added for this screen goes into a pure util, a hook or a component so it can be tested — that
  constraint is why `orderMemberIds`, `systemMessage`, `messageTokens` (now in
  `@chatic/data-*`, where the room media index reads links with it) and `displayName` exist as pure modules, and why paging and scrolling live in `useChats` and
  `useChatScroll`.
- A webhook card's badge, accent colour and source link are pinned by `@chatic/design-system-chat-core`'s
  `cardAccent.spec.ts`, `sourceLink.spec.ts` and `BlockKitMessage.spec.tsx`, and in this row by
  `ChannelMessageRow.test.tsx` (`source$` badge and accent, `source$: null`, the link as the last line,
  a builder source as the builder line, an `attach$`-only message read as its summary).
- The send entrance is pinned by `useStackIn.test.ts` (the keyframes, no height measured at mount,
  mount-only decision, reduced motion, clip release), `StackInRow.test.tsx` (only an entering row gets
  the content box), `web-e2e` `chat-stack-in.spec.ts` (five rapid sends, sampled per frame: no row is
  off its eased share of its content as it is now, or wider than the list) and by the stacking cases in
  `ChannelRoomPage.test.tsx` (only my pending row asks for it, and the optimistic-to-server id swap
  does not remount the row). The arrival rule is pinned by `useStackInArrivals.test.ts` (rows after the
  newest numbered row only, past my pending row, none on the first draw, an older page, a room switch or
  a stale catch-up row, a bulk catch-up laid out at once, nothing while not live), the `a message from
someone else` cases in `ChannelRoomPage.test.tsx` (fresh at the bottom plays; stale, before landing or
  while reading history does not), `useCalmFeed.test.ts` and `web-e2e` `chat-receive-stack-in.spec.ts` (a message from the relay
  animates while pinned and does not while scrolled up). The status fade is pinned by
  `useStatusFade.test.tsx`.
- Opening a person is pinned by the `opening the sender profile` cases in
  `ChannelMessageRow.test.tsx` (what the row hands over, which rows are inert),
  `ChannelRoomPage.profile.test.tsx` (the sheet's props, the 1:1 header, where the group stack and
  the ⋯ button navigate, never my own profile) and `ThreadPage.profile.test.tsx`. The header hooks
  themselves are covered in the kit's `ChatRoomHeader.test.tsx`.
- Mentions are pinned by `mentionInput.test.ts`, `mentionHighlight.test.ts`,
  `useMentionComposer.test.ts`, `MentionSuggestions.test.tsx`, the `mentions`
  cases of `ChannelRoomPage.test.tsx` and `ThreadPage.test.tsx`, and `mention.test.ts` in `libs/core/data`.
- A webhook message is indistinguishable from a user message for unread purposes, and for push in a
  room on All messages; it carries no `mention$`, so a room on Mentions only is not pushed for it
  ([channel-settings.md](./channel-settings.md#the-notification-level)). The client does nothing
  special for it; `isSystem` is `stereo === 'system'` alone, which is why it
  draws as an ordinary bubble.
- With debug mode unlocked, the room and the thread publish their channel and message lists to the
  debug panel's Room screen through `useDebugRoomMirror`, and a long-press points that screen at the
  message. Locked, the hook does nothing. What the screen shows and why is the debug feature's
  ([debug § The Room screen](../debug/README.md#the-room-screen-shows-what-the-open-room-holds-not-a-second-read-of-it)).
- The room suite:

```bash
npx jest --config apps/web/jest.config.js --runInBand --watchman=false apps/web/src/app/features/channels
```

## Further reading

- [data-layer.md](./data-layer.md) — where `messages`, `getReadCount` and the scroll hooks come from.
- [reactions-and-threads.md](./reactions-and-threads.md) — the action sheet, chips and the thread page.
- [dm-and-self-chat.md](./dm-and-self-chat.md) — the per-stereo title, avatar and footer rules.
