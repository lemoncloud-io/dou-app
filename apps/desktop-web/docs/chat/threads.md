# Thread panel loading

The thread panel shows one root message and the replies under it. Nothing on the server lists a
thread: the backend knows a reply only by its `parentId`, and the feed (`chat.feed`) takes a channel,
a cursor and a page size, never a thread. So the panel works from the same message window as the
channel and finds its thread inside it. This page is about the case where that window does not reach
the thread, which is the normal case for a thread opened from a mention, a saved item, a notification
or a jump. `useThreadRoot` (`features/chat/hooks/useThreadRoot.ts`) owns it.

## The window

`ThreadPanel` reads the channel through its own `useChats`. That hook observes only the newest
messages and widens the window one page at a time. A thread whose root is older than the window has
no root in it, and its replies are only the newest ones.

The panel's `useChats` is a second instance beside the channel pane's, with its own window. Paging it
back does not move the pane: the pane keeps showing the page it was reading, and the scroll position
there is untouched. Both instances read and write the same cache. The panel starts from the depth the
room remembers but does not save its own (`persist: false`), so a thread's paging never widens the
room the next time it opens.

What the room remembers (depth, and whether older history ran out) is keyed by cloud, account and
channel. One account in two clouds can show the same uid, and each cloud's Self Channel has the same
id; without the cloud in the key, a short channel that ran out of history in one cloud told the other
there was nothing older, and a thread's replies never paged.

## Finding the root

When the root is not in the window, the panel asks for that one message by id (`<channelId>:<chatNo>`,
through `chat.get`). It does so only after the window has finished loading, so a thread whose root is
in the window costs no extra request. The repository writes the fetched row to the cache; the feed
observer reads only the newest rows, so a lone old row does not show up in the channel.

What the panel says while it has no root:

| State        | When                                                   | Shown                                          |
| ------------ | ------------------------------------------------------ | ---------------------------------------------- |
| `loading`    | the window or the fetch is still on its way            | a spinner and "Loading thread…"                |
| `beforeJoin` | the root's number is at or below my current `joinedNo` | "from before you joined", nothing is requested |
| `gone`       | the server answers not found or not allowed            | "can't be shown here", no retry button         |
| `failed`     | any other failure (network, timeout)                   | "Couldn't load", with "Try again"              |

`beforeJoin` is decided from the number alone, with `isInJoinWindow`. The server windows reads by the
same cursor, so the message can never arrive, and asking would leave a spinner that never ends. A
fetch that answers after the panel moved to another thread or channel is dropped.

The server answers a read from the place the session is in, so "there is no such message" and "it is
out of reach from this place" look the same on the wire. A Self Channel reply saved in another place,
which every place lists, can be opened from a place that cannot fetch it: the saved item, the mention,
the notification and the return bar all switch to its place first, so what is left is a reply whose
place is unknown. The wording says "here" for that reason,
and a `gone` or `failed` verdict is keyed by the place it was asked from: when the place changes the
panel asks again, and a fetch still in flight from the old place is dropped. A root that arrived stays.

"Changes" means the switch has finished, not that the selection moved. The selected place flips at the
start of a switch and the socket session follows when `auth.switch` returns, so a read sent in between is
still answered from the old place, and its refusal would pin the panel on the text above. The panel
therefore sends nothing while the runtime reports a place or cloud switch in flight (the
`SWITCH_SITE_MUTATION_KEY` / `SWITCH_CLOUD_MUTATION_KEY` signal that background sync also pauses on),
shows "Loading thread…" for that stretch, and asks once when it ends.

## Finding the replies

A root fetched from outside the window leaves every message between it and the window's oldest one
unloaded, and the replies among them. The panel pages the feed back (`loadOlder`, 50 messages per
page; a stretch of deleted messages is walked past within the same call) until the window reaches the root's number or there is nothing older.

It does not do that without limit. One batch is `REPLY_PAGES_PER_BATCH` pages. When a batch ends
before the root, the panel stops and puts a "Load earlier replies" row right under the root. Each
press loads one more batch and then stops again; nothing resumes by itself. The row is gone once the
window reaches the root or `hasMore` is false.

The next page is asked for only after the previous one has shown up in the window, because the
window re-reads the cache after a fetch lands. A page that fails, or lands without bringing anything
older, turns the row into "Couldn't load earlier replies" with "Try again". Whatever is already on
screen stays: the root, the replies so far and the composer. A reply can be sent in any of these
states, and a new reply appears at once, since it arrives in the newest part of the window.

## Leaving the channel

The thread store records the channel a thread was opened in, because the root id is a bare `chatNo`
and means nothing without it. `useTrailingPanelOwners` hands the panel the thread only while that
channel is the one the pane is showing, and closes the thread as soon as they stop matching. The close
runs in an effect after the render that first sees the new channel, which is why the match is checked
in the hook's return value as well; a panel drawn in that one render would otherwise fetch the old
thread's number in the new channel.

A place switch is not leaving the channel. The channel list is replaced under an unchanged selection
(a Self Channel is in every place, so the reader is still looking at it), and the lookup of the
selected channel finds nothing for a moment. `useHeldChannel` keeps the last channel resolved for the
same id while the list is loading, so the panel stays mounted and nothing is fetched again; once the
list has loaded, the lookup is the truth, and a channel that is not in it closes the thread. A
different selection never borrows the old channel.

A thread opened while the list is still loading and no channel has been resolved yet (a saved or
mentioned reply clicked right after start, in the restored selection) is held: not drawn and not
closed until the list answers. It shows if the channel is there and closes if it is not.

## The reply count

While older replies are still out, the "N replies" divider says "N replies loaded" ("불러온 답글 N개"),
because the number is what the window holds, not the thread's size. It goes back to "N replies" once
the window reaches the root.

## Reply ids and what counts as a reply

The backend models a thread with nothing but `parentId`; the client derives everything else from the
messages it holds (`utils/buildThread.ts`), so counts are best effort and bounded by what is loaded.

- **Sending takes the root's full id** (`<channelId>:<chatNo>`) and the server answers 404 to a bare
  number, so the panel and the Threads page cards send `root.id`, to the channel's own cloud.
- **Stored and broadcast replies carry `parentId` as the root's `chatNo` string** (`"1"`); the full id
  survives only in `parent$.id`. An optimistic reply carries the full id as sent until the persisted
  copy replaces it. Matching therefore accepts both encodings, which keeps one thread one entry (and the
  footer count exact) through the optimistic-to-persisted swap. The open-thread store and the footer key
  threads by the `chatNo` string.
- Threads are flat: the server folds a reply to a reply onto the root.
- **A deleted reply still counts**, because the panel still shows it as a tombstone and the footer's job
  is to say how many rows are behind it. A "2 replies" footer above three rows would be wrong the other
  way. Reaction events are never counted, since they arrive as replies to the message they are on and
  would turn every reacted-to message into a thread. A reply that has been deleted does not count as new,
  though: it is not something to go and read.
- A reply's author is listed in the footer's avatar stack in first-seen order, at most three. A reply
  with no `ownerId` is counted but not listed, and an optimistic one has no `owner$`, so its thumbnail is
  filled in once the persisted copy lands.
- The server windows reads by my join, so a root from before it can never arrive and is not asked for.
- A thread belongs to the channel it was opened in: the root id alone is a bare `chatNo`, and ids repeat
  across channels. A thread open in another channel says nothing about this one's roots.

## New replies in the feed

A reply takes a number in the channel's message sequence, so it raises the channel's unread count
and its sidebar dot, but the main feed never shows it (`isFeedVisible`). Left at that, opening the
channel cleared the dot over a feed with nothing new in it, and no "new messages" divider either,
since the divider only sits above a message the feed draws.

So the root's footer says it instead. Under the root, "N new replies" ("새 답글 N개") with an unread
dot takes the place of the last-reply time. A reply counts as new when it is above the read cursor the
channel opened with (the same cursor the divider uses), is not mine, is not deleted, and is above the
newest message that was loaded while the thread's panel was open (`useNewReplyRule`). Opening a thread
is what clears its mark; the channel's own read cursor moves on open, as before, so the mark is held
for the visit and forgotten when the channel changes. With no read cursor known, nothing is marked.
That is the rule the divider follows, so a fresh channel does not flash every reply as new.

A channel opened with a request to land at the bottom (a notification click) still lands there.
Otherwise the feed opens on the divider when it has one. When it has none and a root has new replies,
it opens on the oldest such root, centred; otherwise at the bottom. Opening the thread itself is left to the
reader. More than one thread may have news, the channel may have news of its own, and the panel takes
width from the feed, so the feed only shows where the news is.

Opened from that footer, the panel draws a "New messages" divider above the same replies the footer
counted as new; [read-counts.md](./read-counts.md#the-thread-panel) has the rule.

This mark is not the Threads page's unread dot ([my-threads.md](./my-threads.md)), and the two are
kept apart on purpose. That one holds only the threads I take part in, survives a reload, and a card
on the Threads page marks it seen. This one covers every thread in the room, lasts one visit, and is
measured from the channel's own read cursor. So a thread read on the Threads page can still be marked
here until the channel is next opened, by which time the cursor has moved past it. Making one follow
the other would tie a per-visit rule to a per-device store, for a mismatch that ends on the next visit.

The count covers the replies in the loaded window. A new reply to a root above the window cannot show
until that root is loaded.

## What this does not do

- It does not ask the server for a thread. A thread buried under thousands of messages costs a batch
  of requests per press until a thread-scoped query exists.
- It does not page the replies of a root that is already in the window: all of them are newer than
  the root and so already loaded.
