# Place rail

The lower part of the left rail, under the cloud switcher and a divider, lists the places of the
active cloud (`PlaceRail`). The active place's tile fills with the brand lime (`bg-primary`); the
others stay on the rail until hovered. A tile showing the place's logo cannot show the fill (the logo
covers it), so the open one wears a ring instead. A place is a site inside a
cloud; selecting a tile moves the socket session into it (`useSelectPlace`), and the sidebar then
lists that place's channels. On Home, and for a guest, the rail shows a single Home tile: the
default cloud has no places to choose between.

The tiles come from the place cache (`usePlaces`), which the runtime's background sync keeps
current. Nothing on the rail fetches. Shift+1…Shift+9 select a tile by the position it is drawn in
([`../chat/keyboard.md`](../chat/keyboard.md#cloud-and-place-by-number)).

## Order

The place tiles can be dragged into any order (`SortableList`, the same drag the sidebar's channel
rows use). A press that moves less than 5px is still a click, and the click that ends a drag selects
nothing. No drag starts while a switch is in flight. The order is this device's own, as the cloud
order is (see [`cloud-rail.md`](./cloud-rail.md) § Order). The **New place** tile stays after the list and is not one of the tiles that move,
and Home's single tile has nothing to be ordered against.

The order is kept per cloud, in the same local record (`ui.railOrder`, `usePlaceOrder`): a place
id means nothing outside its cloud, and the rail lists one cloud's places at a time. A place the
stored order does not name yet is drawn after the ones it does. A stored place that is not on the
rail keeps its position through a drag, because the place cache can be behind for a moment.

Only the rail reads the order. The place the session enters when its own is gone
(`placeToEnter`) is still the one last open in that cloud, and failing that the first one the
cache lists, not the first tile.

That move tries each place once. A switch the server refuses leaves the session where it was —
still outside every listed place — so the home page remembers the places it has already tried and
moves on to the next one instead of sending the same switch again. Once the session settles in a
listed place the memory is dropped, and so it is when the socket comes back after dropping, or the
cloud or account changes — a switch sent over a dead socket fails without saying anything about the
place, so the move also waits while the socket is down. When every place has been refused it stops
there, after one failure toast per place; a tile click still tries again.

## Tiles

A tile is a 48px icon box with the place's name under it, in the rail's own ink; the lime fill, not the
label colour, marks the open place. Its unread signal is a dot, never a count: a count would sum
messages across rooms that the rest of the app only dots, so "12" would point at nothing a row inside
would admit to. The dot sits on the tile's corner. A ringed tile (one wearing a logo) moves it out past
the ring's rounded corner, which covers less of the logo, and the scrolling list is padded so the dot is
not clipped (`overflow-y: auto` clips the x axis too).

The tile's right-click menu sits on a plain `display: contents` wrapper. Composing the context-menu
trigger onto the tooltip's own trigger drops `onContextMenu`, so the wrapper is what makes the menu
open. A tile without menu items has no menu at all.

The hidden debug gesture is seven taps on the divider, each within 1.5 s of the last; the seventh
toggles debug mode and says so in a toast.

## While a switch is running

A switch shows the new place at once: the session's place id is applied before the socket session
has moved, so the sidebar already lists the new place's channels. Until the switch lands, the server
still answers for the place being left, and a write that names no place is filed there. A channel
made in **New channel** in that window went into the place being left: it did not stay in the list it
was made from, and so it did not open.

Writes the server files under the session's place therefore wait for every place or cloud switch to
settle before they go out (`switchesSettled`), and go out only if the session landed in the place they
were asked from (`liveSelection`); otherwise the write is refused. Both come from
`runtime.data.useSwitchGuard()`, which apps/web uses the same way. Starting a 1:1 (`useStartDm`),
creating a channel (`useDesktopChannelMutations`) and applying a place's notification setting
(`usePlaceNotifyApply`) do this. apps/web creates channels through the same hook, so it waits too. The wait sits in the hook, so no button has
to be locked during a switch: the dialog reads "Creating..." until the switch lands and the channel
is made.

## Making a place

After the last place tile there is a **New place** tile, when the account can make one here.
`canCreatePlace` decides that, from three things:

- **The account's role allows it.** A guest may not make a place, and neither may a session that is
  not active in a cloud. Both come from the session (`useRuntimeProfile`), which reports the role of
  the cloud user while a cloud is connected.
- **The cloud is the account's own, and open.** Home has no places to add to, and a cloud joined by
  invite is its owner's to arrange. A suspended or expired cloud cannot be entered, so nothing can
  be made in it.

- **The account manages places.** `readPlaceManageAccess` answers that, and the section below says
  how.

The first two are the rule the mobile app applies; the third is the desktop's own. All of it only
decides whether the tile is drawn: the server still refuses a create it does not allow, and the
dialog says so.

## Who manages places

Making, editing and deleting a place on the desktop are for one kind of account for now: an
administrator. `canManagePlaces` is the rule, and all three actions read it, so they cannot drift
apart.

- **The role is the relay account's**, read from the relay token (`getRelaySessionUser`), not from
  the session. Inside a cloud the session reports the cloud user, who has a role of their own there;
  read from that, the answer would change from cloud to cloud for the same person.
- **A development build also lets the team's two shared sign-ins through**, by email
  (`developer@lemoncloud.io` and `app@lemoncloud.io`, read from the token's `email` or, for an email
  sign-in, its `loginId`), so the feature can be exercised on the
  development server without an administrator account. The list is applied only when the stage baked
  into the bundle (`VITE_ENV`) names `LOCAL` or `DEV`. A production build never reads it, and
  neither does a build whose stage is missing: the value is read raw for that reason, since the
  config registry takes a missing stage for `LOCAL`.

An owner who is not an administrator sees no **New place** tile and no place menu on the desktop,
and still makes places in the mobile app. The rule hides entries; it is not what protects a place.
The server decides what an account may do, and a refusal is shown where the action was started.

A cloud holds up to 10 places (`PLACE_MAX`; a relay subscription row in the list is not counted).
At the cap the tile stays, and clicking it says so and points at the mobile app, where another
cloud is made — a tile that disappeared would only raise the question of where it went.

The tile opens `CreatePlaceDialog`, which asks for a name of up to 20 characters and, optionally, a
photo. A photo over 10 MB is refused before it is read; one that cannot be encoded is refused after.
Either way the dialog says so and keeps whatever photo was picked before. While a photo is being
read the submit waits, so a place is never made without the photo the form goes on to show. The
photo is resized the way a profile photo is (`prepareImage` with `AVATAR_IMAGE`) and is uploaded
when the form is submitted, so the create call carries its upload id
([avatars](../../../../libs/core/data/docs/uploads/avatars.md)).

Submitting does two things in order, and they can fail apart:

1. **Create.** `useCreatePlace` asks the place repository to make the place. The repository writes
   the new row into the place cache before it answers, so the tile appears on the rail without a
   refetch. A failure here is shown in the dialog by kind: a refusal says the account cannot make
   places here, an unreachable server says to check the connection, and anything else asks to try
   again. The same sentence is raised as an error toast with the server's words under it
   (`failure-toasts.md`).
2. **Enter.** The dialog then switches the session into the new place and waits for the switch. Only
   when it lands does the dialog close.

If the switch fails, the place already exists. The dialog stays open, says the place was made but
could not be opened, and locks the name and photo: the place already carries them. Submitting
again only retries the switch, so a retry never makes a second place. Closing the dialog at that
point is fine too — the new tile is on the rail and can be clicked like any other.

While either step runs, Escape, the close button and the backdrop do nothing, so a failure message
always has someone to read it.

Once the session is inside the new place, the dialog closes and the home page opens the place
profile dialog (`EditPlaceProfileDialog`) for it — the name and photo the person goes by in that
place, and the work email people in their rooms see. It opens only after the switch has landed, because a place profile is written into the place
the session is in; opened earlier it would have edited the profile of the place being left. Unlike
the mobile app, which holds the person on that step, it is the ordinary edit dialog and can be
closed to keep the account profile.

How the form protects itself:

- A **generation counter** counts the times the dialog has closed. A submit remembers the count it
  started under and stops when it reads another, so a request that answers after a close (including the
  host closing it on a cloud change) does nothing more. The dialog clears its form, error and any
  half-made place on every close, whoever closed it.
- A place made but not entered is kept as what the next submit retries; it belongs to the cloud the
  dialog was open in, so it is dropped on a close and never retried from another cloud.
- The file input is cleared after every pick, so choosing the same file again after a failure or a
  removal still fires a change.
- The failure is classified before the checks that return, because that is where it is logged. Only the
  failures a second try can fix say "try again"; a refusal says what it is.

### Why the switch goes through the rail's own hook

The dialog does not call the session's site switch itself; the home page hands it `enterPlace` from
the same `useSelectPlace` the rail uses. The "a switch is in flight" flag belongs to one mutation
observer, so a switch started from a second observer would leave the rail's tiles unlocked and the
home page's idle auto-select running against a selection that is still moving. `enterPlace` differs
from the tile's `switchPlace` in one way: it rejects on failure instead of raising a toast, because
the dialog is still open and is where the failure belongs.

`enterPlace` also joins a switch into the same place that is already running, and does nothing when
the session is already there. That case is real: in a cloud with no place yet, the home page
auto-selects the first place to appear, and a new place appears in the cache before its create call
returns. Without the join, one new place sent two switches.

The home page closes the dialog when the active cloud changes, and the dialog forgets everything on
every close — a place it made but could not enter belongs to the cloud it was made in. That holds for
a create still in flight when the dialog closes too: its answer is dropped, so the session is not
moved into a place of the cloud that was just left. The place itself is made, and is on that cloud's
rail the next time it is opened. A close that lands after the switch was sent cannot call it back;
only the dialog's own follow-up, the notice or the failure line, is dropped then.

## Editing a place

Right-clicking a place tile opens its menu, for an account that manages places in a cloud where a
place could be made (the same `canCreatePlace` answer that draws the **New place** tile). The Home
tile has no menu, and neither does the relay subscription row that shares the list: it is not a
place anybody made (`isManagedPlace`).

**Edit place** opens `EditPlaceDialog` on that place, with its name and photo as they are. The name
keeps the 20-character cap and the photo the 10 MB one, read and resized the same way as in the
create form. Save stays off until something differs from the place, and while a photo is being read.

Only what changed is sent (`runtime.data.useUpdatePlace`, shared with web): a name left alone is not written again, and a removed
photo goes out as an empty one, the value the web app sends for the same edit. The repository writes the change
into the place cache before the server answers, so the tile changes at once, and puts the old row
back if the server refuses. A refusal keeps the dialog open with what was typed and says whether
trying again can help.

The form is not the create form with a mode. Making a place has a second step, entering it, and a
retry state between the two; folding an edit into that would put a branch through every part of it.

The dialog names a place by id, and that place belongs to the cloud it was opened in. So it closes
when the place leaves the rail, which a cloud change does too since the rail lists the active
cloud's places only, and an answer that arrives after that is dropped.

The dialog also edits the place's description, up to 100 characters. An emptied description goes out as
an empty string, not as an absent field, because the empty string is what clears the stored one. Changes
are judged against the trimmed stored values, so a name saved with spaces around it is not a change to
send back. The form starts from the place as it is each time the dialog opens, keyed on the place id
alone: the row itself changes while a save is in flight, and that must not wipe what is being typed. A
counter of opens and closes plays the same part as in the create dialog, so an answer for a form that is
gone does nothing. When the place is no longer on the rail, the dialog clears the stored id so a place
with that id cannot reopen the form later. Escape, the close button and the backdrop are ignored while
the save runs, so a failure message always has someone to read it.

## Deleting a place

**Delete place** is the second item of the same menu, under the same rule. It asks first
(`ConfirmDialog`), naming the place, because a delete removes the place for everyone in it and
cannot be undone. While the delete runs the confirmation stays up with its buttons locked: the
confirm button would otherwise close the dialog in the same click, leaving the menu free to start a
second delete over the first.

The order is the reverse of an edit: the server is asked first, and the tile leaves the rail only
once it has agreed (`PlaceRepository.deletePlace`). Removing the tile first would be wrong for the
place the session is in. The home page moves the session to another place as soon as the selected
one is missing from the list, and a refusal that then put the tile back would not bring the session
back with it. A refusal says so in a toast, by kind, and the tile never moved.

When the deleted place is the one the session was in, that same move takes over (`placeToEnter`):
the place last used in this cloud if it is still there, otherwise the first one. When it was the
cloud's last place there is nowhere to move, and the session still names the deleted place. The home
page stops reading that name once the list is empty, so the cloud's direct messages are shown, as
for any cloud with no place, rather than the deleted place's cached channels.

The menu is locked while a switch is in flight, with the tiles, since deleting the current place
ends in a switch of its own. The confirmation is withdrawn when its place leaves the list, as a
cloud change makes it: the id it holds belongs to the cloud it was opened in.
