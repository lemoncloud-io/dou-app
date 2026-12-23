# share — sending something on to other rooms

`apps/web/src/app/features/share` owns two sheets that end the same way — a few rooms picked, and
one send in each:

- **The share-in sheet** at `/share?id=<id>`. The phone app opens it after another app shared photos,
  videos, documents, text or a link to Dou through the OS share sheet: the shell has already copied
  the items into its own folder, and the page asks for them by the id in the URL, lets the person
  choose where they go, and sends them.
- **The message share sheet** (`MessageShareSheet`), opened from a message's long-press menu in a
  room or a thread, which sends that message on to other rooms of the place.

Both pick rooms with the same `DestinationPicker` over the same `useShareDestinations` list.

**The page composes what the share sheet could not.** On Android the share intent only receives. The
iOS share sheet sends to the session place's rooms by itself, from a snapshot this feature writes
(below), and opens this page for everything it cannot send whole
([ADR-0451](../../../../../docs/adr/0451-the-ios-share-sheet-sends-to-cached-rooms-and-falls-back-to-the-app.md)).
How the items reach the shell's folder is the shell's
[share-intake.md](../../../../mobile/docs/native/share-intake.md).

## Responsibilities

This feature decides **what the person sees between the share sheet and the room**: the shared items,
where they can be sent, and what happens when they leave. It owns nothing about how a file is uploaded
or a message is sent — that is the room's own send (`useSendImages`, the chat send), used unchanged —
and nothing about how the shell copies or keeps the items.

## The shared contract

### The id is what the URL carries

`/share?id=` holds a share id, and at most three hints beside it (§ Handed over by the share sheet). The page asks the shell for that share with
`FetchShareIntake` and reads the answer as one of four states:

| State     | When                                                                | What the page does                                              |
| --------- | ------------------------------------------------------------------- | --------------------------------------------------------------- |
| `loading` | The shell is still answering — Android may still be copying a video | The rooms, and "preparing" where the items go, for up to 10 min |
| `ready`   | The items, the refusals and any text                                | The rooms and the composer                                      |
| `empty`   | No id, or a share the app no longer holds                           | Home, with a notice when an id was given                        |
| `error`   | A timeout or the bridge dropping                                    | A retry                                                         |

`GONE` and `INVALID` read as `empty`: a share already released is simply over, and an id the app never
made has nothing behind it. Only a transient failure offers a retry.

### Items are shell files until the send

Every item arrives as a shell file — the same `ShellFileRef` the documents picker gives — so nothing
crosses the bridge until the person sends. A photo's bytes are read then, one at a time, which is also
what gives it the resize and thumbnail any photo gets. The person can drop an item before sending; the
share in the shell is left as it was.

### A sheet, over the session's cloud and place

The page draws a bottom sheet that reaches to 48 px below the top of the screen: its title, the
current cloud and place under it as a button, the count picked, and a close button; then the
search, the picked rooms as chips and the list; and at the bottom the shared items, the message and
"Send to n". The cloud and place button opens `ShareScopeSheet`, which lists DoU Home, the joined and
paired clouds, and the current cloud's places, and switches the session the way home does: picking a
cloud switches it and keeps the sheet open on its places, picking a place switches it and closes the
sheet. The rooms follow the session, so the list changes under the picks; a pick from another place drops
out of the send. The rooms offered are the ones home shows for the
session's cloud and place — the place's rooms and 1:1s, and the cloud's notes-to-self, in that order
with notes-to-self first — named and pictured by the same title and avatar rules, so a room reads here
as it does everywhere else. A send rides the session's selected place, so the rooms cannot span places,
and sending to another place means switching to it first, as anywhere else in the app. A session with
no place selected yet, as when the app opens straight onto a share, lists the place home would pick:
the room's place for a message shared from a room, otherwise the cloud's first place. The list comes
from the rooms already cached on the device; only the send goes over the socket.

The sheet opens over the screen the person was on — home when the share opened the app. A share link
from the shell arrives as `OnNavigate`, and the push navigation hands any `/share` path to
`ShareSheetHost` (`useShareSheetRequest`, mounted in the private shell) instead of navigating, so the
screen underneath stays mounted and nothing is pushed onto the history. A `/share` URL loaded
directly gives its query to the same host and gives way to home. Closing the sheet leaves the screen
underneath as it was. A notification opened while the sheet is up closes it — the share is discarded as
on any other way out — before landing in its room, so the room is never left under a sheet that may now
list another place's rooms. Signing out unmounts the host and clears the request, so a share never comes
back at the next sign-in.

While the shell is still preparing the items, the rooms are already listed and can be picked; the
items' place shows "preparing", and Send waits for them.

The list is searchable by room name and takes up to five rooms — each one is its own upload of
every file. Picking a room plays the `selection` haptic and pops its check (`fast · spring`); a sixth
shakes the row, plays `warning` and says the limit. The chips enter and move with `useFlipList`.

The preview names the items, as the documents picker's hold above the composer does; it does not draw
photo thumbnails. Drawing one means reading the photo across the bridge before the person has decided
anything, which is the cost that hold exists to avoid.

### Handed over by the share sheet

The phone's share sheet may try to send by itself and hand the rest over to this page. It says so in
the URL, beside the id:

| Hint   | Values                     | What the page does                                               |
| ------ | -------------------------- | ---------------------------------------------------------------- |
| `why`  | `partial`, `auth`, `video` | One line under the title saying why the app took over            |
| `to`   | Room ids, comma-separated  | Those rooms start picked, up to the five-room limit              |
| `sent` | Room ids, comma-separated  | Those rooms are listed as sent, cannot be picked, and leave `to` |

The hints are read, never trusted: an unknown `why` shows nothing, a room id that is malformed or not
in the list is dropped, each list stops at ten, and the person can change every pick. Only the id
names something the shell holds. A page opened with no hints is the page as it always was.

### What is sent

- The items are judged as a room's attachment pick is (`judgeChatAttachments`): the server's formats,
  each kind's size limit, ten per message. What does not pass — and what the shell refused to copy —
  is named under the preview before anything is sent; the rest is what goes.
- The message and the shared text go together as the caption, message first. With no items, they go
  as a plain message.
- Photos are read into the page at the send, once for every room, the way a documents-picker photo is
  (`attachmentPicker.readPhotos`) — so they are resized and given a thumbnail rather than going up raw.
  A photo that cannot be read is named and left out; a read that fails outright sends nothing and keeps
  the composer, so the person can try again.

### One send per room, started and left

Each picked room mounts the room's own attachment send (`useSendImages`, bound to that room) while it
is picked. Send starts every room's send and leaves at once — a file send resolves only when its uploads
finish, which can take minutes, and it carries on after the page is gone. One room failing does not
stop another; a failure lands as that room's failed row. A file send that fails before any row is
written leaves nothing in the room, so the page says so with a notice naming the room, with a **View**
that opens it. A text-only send that fails gets the same notice as well as its failed row: the person has
already left the sheet, and the row sits in a room they may not open. Every picked room must
have its send mounted before anything is read — otherwise nothing is sent and the composer stays. Like any send whose screen was left before it
settled, that row can be deleted but not retried: the runtime lets go of the files of a send nobody is
attached to once it fails, rather than holding them for a screen that may never come back. After one
room the page opens it — unless it is the room underneath, which is already on screen — handing over the room's row as the home list does — the room is on screen
before its cache answers, so a refusal the sync layer records in that gap does not evict the reader
from their own room until the cache has answered, and it opens on top of the screen underneath, so
back returns there; after several it closes the sheet, says how many, and offers **View**, which opens
the first room. Starting a send plays the `success` haptic.

### Leaving

Leaving the page without sending — Close, dragging the sheet down, the system back, or another share
arriving — releases the
share with `discard`, and the shell deletes its copies. Sending releases it without, because the uploads
just started are still reading those files; they stay until the `attach-pick` sweep — which runs at the
next pick — finds the folder a day old. A send under way keeps the copies even if the page goes, and
Close is disabled while the photos are being read, since discarding then would take the files out from
under the send.

A share that arrives while another is open starts a fresh page: the host keys the page by the share's
query, so no picks or message carry over, and the page it replaces is left — and its share discarded — like any
other.

### Guards that look redundant

- **The discard is deferred one tick, and counted per share.** Leaving runs the cleanup, which releases
  the share with `discard` only if, a tick later, no page for the same share is mounted and no send
  started. A development remount runs the cleanup and the effect again at once, and switching the cloud
  remounts the signed-in shell with a new page for the same share; discarding in either case would delete
  the copies the new page is about to send.
- **A send runs once.** The first send sets a flag that stays set while the page leaves, because a second
  tap would otherwise send everything twice. Every way out that sends nothing resets it and hands the
  composer back as it was.
- **One notice per send.** The toaster shows one notice at a time, so the first room to fail is named,
  and a second turns it into one "some rooms failed" notice rather than a notice each that would
  replace the last at once. Its **View** stays on the first room that failed.
- **Closing clears only its own share.** The sheet closes after its exit motion; if another share
  opened the host in that time, the late close leaves the newer one alone.
- **Intake is read once per id and kept for the page's life.** The answer is the same until the page
  releases it, and a refetch on focus would only ask the app again for copies it already holds. A missing id
  is someone typing the address and says nothing; a share that went missing is worth a message, and a
  transient failure (a timeout, the bridge dropping) is offered a retry instead of a silent exit.

## The snapshot for the iOS share sheet

`ShareSnapshotRunner`, mounted in the signed-in shell only when the shell supports
`SaveShareDestinations`, hands the shell the list this page would offer — `useShareDestinations`, in
its order — so the iOS share sheet can show the same rooms without the web running.

- It writes two seconds after the list settles, and only when the rooms, the cloud, the place or its
  name changed (`snapshotKey` leaves `savedAt` out). A list still loading, or no place selected, writes
  nothing.
- It writes again whenever the page goes to the background, even unchanged: that is when someone opens
  another app to share from it, and the shell copies the credential it holds at that moment.
- It keeps at most 300 rooms, only the session cloud's, each with an id the shell accepts and a title cut
  to 200 characters, and an avatar only when it is an `https` address the extension can load.
- Unmounting — signing out — writes `null`, and the shell deletes the snapshot and the credential. The
  shell does not rely on it: a session end restarts the app, so the shell clears both itself first.

The snapshot carries no token: the shell reads the credential itself. A failed write is logged and
left for the next one.

## The message share sheet

A message's long-press menu offers **Share** for a sent message (`chatNo`) that has text or at least
one ready attachment (`canShareMessage`). The menu closes and `MessageShareSheet` comes up in the same
frame: the current cloud's name, a preview of the message — author, room, time, up to four lines of
text, the attachments' thumbnails and count — the same rooms as the share-in sheet, the room the
message came from included, an optional note, and "Share to n". It lives only in the current cloud;
sharing into another one would need a cloud switch.

### What is sent

Each room gets ordinary new messages through the room's own send — the same `useSendImages` and
`sendChatInCloud` a person's own message goes through. Nothing marks the message as shared: the
original text is sent as it is, and a note, when there is one, goes first in each room. The text is
sent without the `mention` field, so an `@name` stays as letters and pings nobody in a room the
author never wrote to.

Attachments are uploaded again in every room, never linked: a room gets its own upload, so the share
outlives the original being deleted. The ready attachments are judged as a room's pick is
(`judgeChatAttachments`); the sheet says how many will be left out before anything is sent. The rest
are fetched into the page first (`fetchForResend` beside the room's file downloads), with the
progress on the button. It is the page's `fetch` in the app too: the shell uploads only what it put
down itself (`attach-pick/` or `transfer-temp/`), never a finished download, so a page `File` is the
one source both the shell upload and the page upload take. A large video is therefore held in page
memory while it goes up again. Only once every attachment is down do the sends start; a failed fetch sends
nothing — not even the text — and the button offers to try again.

The sends are started and left, as on the share-in sheet: the sheet closes with "Shared to n" and a
**View** that opens the first room, and a room that fails is one "some rooms failed" notice without
stopping the others. Closing the sheet while attachments are still coming down cancels the fetch.

### Reaching into `channels`

The room send, the title and avatar rules, the 1:1 peer lookup, the room-kind rules and the file
download live in `features/channels`, and this feature imports them as home and search do rather than
keeping a copy that could drift. The message share sheet is the one import the other way: the room and
thread pages mount it from their long-press menu. Moving them to `app/` is the placement check's own refactor (see the web docs' import
check), not something a share should do on the side.

## Further reading

- [share-intake.md](../../../../mobile/docs/native/share-intake.md) — the shell's side: the copies, the
  id rule and the release.
- [channels](../channels/README.md) — the room send this page hands the items to.
- [reactions-and-threads.md](../channels/reactions-and-threads.md) — the long-press menu that opens
  the message share sheet.
