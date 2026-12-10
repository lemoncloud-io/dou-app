# search — one screen over the local cache

`apps/web/src/app/features/search` is a single page at `/search`: a keyword box, recent keywords,
and four sections of results — clouds, places, channels and messages. Tapping a result takes you
there, switching cloud and place on the way when it belongs to somewhere you are not.

**It searches the cache, never the server.** There is no search API; what is searchable is what this
device has already cached, and every rule below follows from that.

## Responsibilities

This feature decides **what a match means and where it leads**. It decides nothing about how rows
are stored or scanned — the global cache search source is
[`@chatic/data-*`](../../../../../libs/core/data/README.md)'s — and nothing about the room or thread a message
result opens into, which is [channels](../channels/README.md).

It also refuses to pull. A result row is a plain model and calls nothing: no observer, no sync
registration, no fetch. That is the constraint the whole design is arranged around, because a list
that re-registers per row would re-register on every keystroke.

## The shared contract

### One cloud at a time, except for cloud names

The cache search source can scan every partition, and this screen asks for one. Cache rows are
partitioned by `(cid, uid)`, and `uid` comes from the **active** session token — so a cloud's rows
are written under that cloud's uid and are filtered out when read from any other session. Searching
"everywhere" therefore returned a set that was partial in a way no user could predict. One cloud at
a time is honest about what is searchable (ADR-0033).

Cloud **names** are the exception, and they are matched across every known cloud: they come from the
catalog, the invited list and the cached-name map rather than from a cache scan, so the partitioning
does not touch them — and matching them is what lets someone jump to another cloud from here.

Three name sources are merged, cached name last so it wins, mirroring how home resolves a cloud
name. The cached one is load-bearing on its own: the relay catalog is a REST read gated on
`isAuthenticated`, so logging out of a cloud session empties it, and without the cache the cloud
section and every row's cloud label went blank while the names sat in local storage.

### The join window applies here too

The cache keeps a channel's messages after I leave it — the chat sync plan has no `onRemove` — and
the global scan reads the chat table whole. Without a filter, messages from rooms I am no longer in
surface as results, historically with no channel name attached (ADR-0067).

So `isInJoinWindow` is applied three times, against the same `joinedNo`: to drop message rows, to
drop a channel row's stale preview, and to skip the sender-profile read for a message that is about
to be dropped. A message from before my current membership is not a result, and must not cost a
round trip either.

### Context is one batch read, arriving after the matches

A matched row cannot name its own surroundings: a chat row has no `sid`, and a channel row does not
carry its place's name, my unread count or the newest message. One `resolveContext` batch fills all
of that in, keyed by the cids and channel refs the matches mention.

**Rows render before it lands.** The match's own fields (name, thumbnail, member count) draw
immediately and the context-dependent fields fill a beat later. A failed resolve leaves those fields
blank rather than discarding results the reader is already looking at — losing a place name is a
smaller failure than losing the results.

Both this effect and the sender-profile one key off a **serialized** request key rather than the
arrays themselves. The search hook rebuilds its arrays on every render, so depending on identity
re-ran the effect, which set state, which re-rendered: results flickered and re-searched in a loop.
For the same reason cloud-name matching runs during render instead of inside the search effect.

### A message's author is addressed by place, not by account

`senderName` and `senderThumbnail` are the author's **place profile** — the identity that place
actually shows for that person. There is no fallback to the account name: that is a different,
private label, and an unresolved author simply reads as unnamed.

A profile sync is registered per member only while a room is open, so a result from a room the user
has never opened has nothing cached. `useSenderProfiles` (app-wide in `app/hooks`, since the
notification inbox reads its authors' photos the same way) therefore goes through `ProfileRepository`
— observing the cache for what is there and fetching the rest — with **one subscription per place**
rather than per row, and it registers **no sync target**: search shows a snapshot, and a poll per
author would keep running for people whose rooms are not even open.

### Navigation switches first and reports failure

A result in another cloud needs a session switch before the route means anything. `useSearchNavigate`
awaits the socket handshake, switches cloud, awaits the handshake **again** — `switchSite` is a
socket call on the freshly bound connection — then switches place, then navigates (twice, for a
reply: see the next section).

The place switch is not optional. A place result lands on home, and home renders the session's
`selectedSiteId` rather than anything in the URL; a channel result switches too, so backing out of
the room lands on the home of the place that room belongs to. After a cloud switch the place switch
is unconditional, because `selectedSiteId` no longer describes the new session.

Two rules on failure: it **toasts rather than navigating anyway** — the user clicked a result and is
waiting, so a silent wrong destination is worse than being told it did not work — and a cloud switch
that succeeded is **not rolled back** when the place switch fails. Rolling back is another
failure-prone round trip, and it would leave the session in a less certain state than stopping.

A ref guards against a second result being tapped mid-switch.

### A message result opens where it is drawn

A message result opens the room with `?chatNo=`, which the room converts into a jump request and
then strips from the URL so a reload does not re-jump. The scroll, the highlight and the older-page
load belong to [channels](../channels/README.md).

A thread reply is a result too, but the room's feed never draws one, so a jump there could only end
in "couldn't find that message". A reply opens straight on its thread instead, with `?chatNo=` on the
thread route and **no room under it**, so back goes thread → search. The reader came from a result
list, and back is expected to return to that list with its keyword, not to a room they never opened.
This is where search differs from a push tap into a reply, which stacks the thread over the room. The
row carries the reply's `parentId` for this, and `resolveThreadTarget` (the push path's) turns it into
the thread route.

The thread then says where it lives: every navigation from a result carries `state.fromSearch`, and
the thread page shows the room and the subject's day with a "View in chat" button that replaces the
thread with the room at the subject (see [reactions and threads](../channels/reactions-and-threads.md#the-thread-page)).
Back from that room is search again.

Because the room is never mounted on this path, reading a reply from search does not mark the room
read: the thread page only moves the read cursor when a reply is sent. The room's unread count clears
when the room itself is opened.

### One room, from the room's header

The room header's search button opens this same page as `/search?channel=<id>`, with the room's
title in the navigation state. The scan is the same one; the hook drops every message from another
room **before** the per-section cap, so a busy neighbour cannot push this room's hits out of the 30
rows, and it returns no clouds, places or channels. The scope line names the room and says the
search covers only what this device has cached, because that is narrower here than anywhere: a room
is cached only as far back as someone scrolled it. A "search all chats" chip drops `channel` and
keeps the keyword.

Leaving a result returns to the room the search was opened from instead of stacking another one:

- A top-level message asks the jump store for the hit, then goes back. The room remounts, sees the
  pending target before it decides where to land, and scrolls there. Pushing `room?chatNo=` instead
  left two copies of the room under each other and took two backs to leave.
- A reply replaces the search page with its thread, so the stack is room, thread, and back lands on
  the room. Unlike the cross-room search above, the reader did open that room.
- With nothing to go back to (the search page was the first entry: a fresh tab or a deep link), the room opens in
  place with `?chatNo=`.

The header button passes the room's own cloud (`cid`), and the search scans that cloud rather than
the selected one, since a room can be open in a cloud other than the selected one. The room's last
keyword is held in memory per cloud, account and room (`useRoomSearchStore`), so another account on
the device never sees it, and only a keyword long enough to search is kept. The header button opens
with it, so returning from one hit and tapping search again shows the same list. It is not
persisted: a relaunch starts empty, and the recents below stay the only stored keywords. Result rows
in this mode fade up in turn (30 ms apart, the first eight only) and drop the place and room
line, which would only repeat the room; a reply also carries a "thread reply" badge.

### The keyword lives in the URL, the recents in config

`/search?q=` carries the keyword so coming back from a result restores the search that led there;
page-local state alone was lost on unmount and dropped the user onto an empty box. Keystrokes mirror
with `replace`, so typing does not fill the history stack.

Recent keywords are the `ui.recentSearches` config row on the local lane, deduped
case-insensitively, newest first, capped. They are per device, like every other local-lane row.

### Rows are presentational, and the screen never goes blank

- **`ResultRow` takes every value as a prop.** A search result usually belongs to a cloud that is not the
  active one, and any data hook inside the row (`useLastChats`, `useChannelSync`) would query the active
  cloud's partition, come back empty and register sync targets on the wrong cloud's socket. Context is
  resolved once, in batch, by `useSearchContext`.
- **The channel row carries its placeholder glyph with the photo.** Both come from the same
  `resolveChannelAvatar` call, since both key off the room kind (a group gets the two-person glyph, a 1:1 and
  a self chat the one-person one). Dropping the glyph once made every photo-less group read as a person in
  search while home and the manage list drew the group glyph. A place without a photo shows the
  picture-placeholder disc, not the person glyph, like the invite's place card. The member count is hidden
  for a self chat and a 1:1, where it is always 1 or 2 and says nothing.
- **A skeleton row stands in while the first results are scanned.** Without it the page rendered an empty
  container, which read as "no results" and then flipped to results. The skeleton mirrors the home list's so
  the two settle into the same shape.
- **An unsent message (`chatNo` 0) is still a match** but has nothing to jump to, so the room opens without
  the query instead of leaving a no-op `?chatNo=0` in the URL.
- **The scope line is always shown**, because the scan covers one cloud and a missing result should not look
  like missing data.
- **The search effect depends only on the debounced keyword and the stable `search` callback.** Cloud-name
  matching runs during render, because both cloud sources return a freshly built array on every render;
  putting them in the effect's dependencies re-ran it on every render, and each run set state, which
  re-rendered, which re-ran it: an endless loop that made results flicker. The debounce is inlined rather
  than imported, which kept the old shared barrel's assets and components out of every test that imports
  the hook. A bridge failure of the cache scan (a SQLite error, a timeout, a very old app) is
  logged and the cloud-name matches still show instead of a blank screen.

### What a row shows

Rows are stamped with **date over time**, not the home list's clock alone: search reaches back
through history, and `14:32` cannot tell this year's message from last year's.

Location crumbs are joined with `›` and an unresolved crumb is simply dropped — **never replaced by
a raw id**. A row prints text and cannot draw markup, so a message body arrives flattened the way
the home list flattens it: a Block Kit payload as its text, the markup the reader understands
dropped (backticks and fences, and whatever else
[Message text](../channels/chat-room.md#message-text-is-not-markdown) lists) and a labelled link
read as its words. The two kinds of row flatten differently, on purpose:

- **A room row's preview** is `lastChatPreview` — the home list's own line for that room: a deleted
  last message as `chat.room.deletedMessage`, text with a fenced block cut to its first line, and an
  attachment-only message as what it carries ("Photo", "3 videos").
- **A message row** is `messageSearchText`, which keeps every line of a fenced block, because the
  row highlights the query inside it. A match on a code block's third line has to survive the
  flattening to be highlighted; the row is one line and truncates either way, and `HighlightText`
  trims the lead so the match stays in view.

**A deleted message is not a result.** The server's delete is soft — it sets `hidden` and keeps the
body — and the cache writes the row back the same way, so a deleted row still holds its words and both
cache scans (IndexedDB and the native SQLite `LIKE`) match on them. `useGlobalSearch` drops `hidden`
rows before the 30-message cap, so a deleted row never takes a live result's place. Printing them as
"Deleted message" instead was rejected: the row would tell the reader that a message they can no
longer read contained what they typed. The flag is read for truthiness, since the server sends it as
0/1. A message deleted while this device was offline is the one gap: `chat.sync` does not replay the
delete and `chat.feed` merely omits the row, so the cached copy can stay unflagged — and searchable.
The room closes it for history someone reads again — a re-check of old rows marks what the server
left out as deleted (see [channels' data layer](../channels/data-layer.md)) — but history nobody
reopens stays searchable. Closing that belongs to the sync layer, not to this filter.

**A reaction event is not a result either.** It is a chat row whose `content` is the emoji itself —
two UTF-16 units, so it passes the minimum query length — and the feed folds it into a chip instead
of drawing it, so opening one could only end in "couldn't find that message". It is dropped in the
same place, before the cap, and so is a revision notice (`subType: 'edit'`, both under `isEventChat`) —
it has no body to match, but it is not a message either.

The scan itself matches the raw stored body, not the flattened one. A query that only hits markup —
the address behind a labelled link, a backtick — still finds the message, and its row then shows the
body without a highlight rather than printing the markup back. Words split by a marker
(`` `yarn` deploy `` for `yarn deploy`) do not match; matching against the flattened body would be a
change to the cache scan, not to this screen. Desktop search differs here: it matches a labelled link by
its words, so a query on the address alone finds the message on web and not on desktop.

## What not to do

- **Do not let a result row fetch, observe or register anything.** Hand it a model. The batch reads
  above exist so it does not have to.
- **Do not put a cloud source into the search effect's dependencies.** Both cloud lists are new
  arrays on every render; that is the render loop.
- **Do not drop the join window from any of its three places.** A message I can no longer read is
  not a result.
- **Do not name a message's author from the account cache.** Place profile or nothing.
- **Do not navigate when a switch failed.** Toast, and stay.
- **Do not show a raw id as a location crumb.**
- **Do not widen the scan back to every cloud** without solving the `uid` partitioning first; the
  result set would be silently partial again.

## Notes for implementers and tests

Four hooks carry specs — the search itself, the context resolution, the navigation switch order and
the sender profiles. The page has one too.

```bash
npx jest --config apps/web/jest.config.js features/search
```

- **`useDebounce` is inlined here rather than imported.** It was written when the only shared copy sat in a
  barrel that also carried `ErrorFallback` and `@chatic/assets`, which this app's jest config could not
  resolve; `@chatic/runtime-react/react-utils` now offers it without that baggage.
- **The debounce, minimum query length and section caps match desktop-web's own search.** They are
  constants at the top of `useGlobalSearch`; keep the two in step when changing one.
- **A failed cache search still shows cloud-name matches.** Those are derived during render and are
  unaffected by the bridge call, so the screen degrades rather than going blank. The failure is
  logged under `SEARCH`.

## Further reading

- [channels](../channels/README.md) — the room or thread a result opens, and the message jump.
- [home](../home/README.md) — the header button that leads here, and the cloud-name resolution this
  screen mirrors.
- [`@chatic/data-*`](../../../../../libs/core/data/README.md) — the global cache search source, the
  partitioning, and the join window.
- [`@chatic/config`](../../../../../libs/foundation/config/README.md) — the lane the recent keywords are
  stored on.
