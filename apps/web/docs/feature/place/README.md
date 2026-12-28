# place — one place, read and edited

`apps/web/src/app/features/place` owns the screens for a **single place**: its settings hub, its
read-only information screen, the owner's edit screen, the per-place user profile, channel
management, and its member list — one of the two places the owner removes a member from. The information
screen is where a member leaves the place and where its owner deletes it. A place is a `site` in the backend model — the two words name the same entity, and the
session axis for it is `sid`.

Everything plural belongs to [home](../home/README.md): the place list, creating a place, switching
between places. This group never renders more than one place at a time, and it always takes that
place from the URL rather than from the active session.

## Layout

Seven screens; eight components — the channel-sort bottom sheet, `PlaceMemberRow`, the place confirm
`PlaceConfirmDialog` (leave, remove) and the delete confirm built on it, `PlaceDeleteDialog`, the
one-button `PlaceNoticeDialog`, `PlaceDeletedNotice`, which the private shell mounts above every
screen, and `WorkEmailSection` and `WorkEmailField`, the work email read and edited; two hooks (`usePlaceOwnerProfile`, `usePlaceMembers`) and a `lib/` of two pure functions:
`orderPlaceMembers` (the member screen's order) and `placeActionFailure` (which sentence a failed
leave, delete or removal gets). The dialogs set Korean so a line wraps between words, never inside
one, and keep the line breaks the copy carries (`PLACE_DIALOG_TEXT`). There is no `types/`: the edit path reuses `runtime.data.useUpdatePlace`, the profile form is the shared
`ui/components/PlaceProfileForm`, and the place record is typed by `MySiteView` from the backend
package.

## Responsibilities

This group decides **what a place looks like on screen** and **what an owner may change about it**.

It decides nothing about who may change it — `place.isOwner` comes from the server and is the only
authority. It decides nothing about the place list, and it holds no cache of its own: every read is
an `observeItem` on the place repository owned by [`@chatic/data-*`](../../../../../libs/core/data/README.md).

It also refuses to invent. A fact the server did not send is not rendered — no placeholder dash, no
value inferred from the session. That rule is what makes the information screen trustworthy, and it
is why several rows simply do not exist on the relay's default place.

## The shared contract

### Screens

`edit` writes and `detail` reads — apart from its one action row at the foot, below. The word `info` is not used anywhere — in a file name, a route, or
an i18n key — because it reads as both.

| Page                     | Route (`ROUTES.place.*`)                | Who can open it                  |
| ------------------------ | --------------------------------------- | -------------------------------- |
| `PlaceSettingsHubPage`   | `/place/:placeId/settings`              | Anyone in the place              |
| `PlaceDetailPage`        | `/place/:placeId/settings/detail`       | Anyone — leave / delete at foot  |
| `PlaceDetailPage`        | `/place/:placeId`                       | Same page, `ROUTES.place.detail` |
| `PlaceEditPage`          | `/place/:placeId/settings/edit`         | Owner only                       |
| `PlaceProfilePage`       | `/place/:placeId/settings/profile`      | Anyone — reads their own profile |
| `PlaceProfileEditPage`   | `/place/:placeId/settings/profile/edit` | Anyone — nick, photo, work email |
| `PlaceChannelManagePage` | `/place/:placeId/settings/channels`     | Anyone in the place              |
| `PlaceMembersPage`       | `/place/:placeId/settings/members`      | Anyone in the place              |

The hub holds two cards — **Settings** (my profile, place profile, place information, members) and
**Chats** (sort, manage). The design also draws a place-notifications switch; place push has no
backend, so the hub leaves the card out rather than show a switch that can never be turned on. Channel sort is a bottom sheet opened
from the hub, not a page. Leaving and deleting are not here: they sit at the foot of the information
screen, as the design draws them.

A channel-management row previews the room's last message with the home list's own line
(`lastChatPreview`): a deleted message as `chat.room.deletedMessage`, composer markup and a Block Kit
body as text rather than backticks or JSON, and a photo-only message as "Photo" rather than a blank
line.

The members row exists only for a member of a real place: not on the relay's own place
(`HOME_PLACE_ID`), which is a system place nobody joins, and not for a guest.

The owner gate sits only on the screens that write. The hub row for "place profile" is `disabled`
for a non-owner with an explanatory subtitle, and `PlaceEditPage` calls `navigate(-1)` on
`isOwner === false` as a backstop for a typed URL. `PlaceDetailPage` has no gate — a member is
entitled to see whose place they are in.

### Where the data comes from

The place record is an `observeItem` on the place repository; the owner's name comes from
`usePlaceOwnerProfile`; name, introduction and image are written with `useUpdatePlace`; my own nick
and photo with `useSetMyPlaceProfile`; and the channel sort is the `ui.channelSort`
config setting.

Two of those carry a rule worth stating.

**The owner is resolved through the profile domain, never from `owner$`.** The place row does carry
`owner$`, but its `name` is an internal identifier (`"LMN:1000051"`), not a person's name. A nick is
per-place anyway, which makes the profile the right source as well as the only correct one.
`usePlaceOwnerProfile` observes the cache and fetches only what is missing — the idiom
`useSenderProfiles` uses for chat authors, narrowed to a single subject. It returns `null` both
while loading and when there is no owner at all, so callers must read `null` as "no owner row".

**My profile can only be saved from inside its place.** The server writes `profile.set` to the site
the socket session is on and ignores the `siteId` the request carries, so no screen can set a profile
for a place other than the active one — a flow that needs one for a new place switches into it
first (the setup wizard does). Every screen saves through `useSetMyPlaceProfile`, which targets the
active place and refuses while a site switch is in flight: the switch pre-applies the selection
before `auth.switch` commits, so in that window the selection names a place the session is not on
yet. `setMyProfile` still names its site, and uses it to check the answer — see
[`@chatic/data-*`](../../../../../libs/core/data/docs/repositories/domains.md).

**My profile page shows two emails and never mixes them.** The work email is what people in my rooms
see; it belongs to the cloud, not to one place, and comes from `runtime.data.useMyWorkEmail`. The
sign-up email comes from the account and only I see it. My own row in the user cache is no source for
either ([ADR-0467](../../../../../docs/adr/0467-the-work-email-is-read-on-its-own-and-never-from-my-cached-row.md)).
Where the server has no work email the section and the field are absent. When the read fails, both
screens say so and offer a retry (`WorkEmailLoadError`), and the rest of the form stays editable.

**The edit page sends only what changed, the email first.** `PlaceProfileForm` takes the email as its
`extra` part. When the email is stored and the profile then fails, the page stays open and the retry
sends the profile alone. A malformed address blocks saving at once, but its message waits until the
field is left.

**The register row turns into the address after the way back.** `WorkEmailSection` keeps showing what
it last showed until the page transition is over, then swaps the two rows with `CollapsePresence`.

### What the server actually sends

The information screen branches on presence, so what arrives matters more than what the type says.
The relay's default place and a cloud place are shaped differently:

| Field       | Relay default place (id `0000`) | Cloud place             |
| ----------- | ------------------------------- | ----------------------- |
| `createdAt` | present                         | present                 |
| `name`      | `"default"` — branded on render | the user's own name     |
| `desc`      | optional                        | optional                |
| `stereo`    | `"domain"`                      | `"work"`                |
| `thumbnail` | absent                          | present when set        |
| `isOwner`   | absent                          | `true` for the owner    |
| `ownerId`   | absent                          | present                 |
| `owner$`    | absent                          | `{ id, name: "LMN:…" }` |

The relay default place is a system site: `stereo: 'domain'` with no owner concept at all. That is
why the owner section is absent there as a natural consequence of the data, not as a special case.

### The three branches on the information screen

The screen keys off one question — is this `HOME_PLACE_ID` (`'0000'`)? — and then off presence:
`isOwner` picks the name label, `ownerId` decides whether the owner section exists, `createdAt`
decides the date row, `desc` decides the introduction row.

Three of those decisions are worth separating, because they look alike and are not:

1. **The owner section and the created-at row on a cloud place follow the data.** No `ownerId`, no
   section. No `createdAt`, no row.
2. **On the relay place, the name label and the created-at row are policy, not data.** The label is
   fixed to the owner variant even though `isOwner` is absent — the relay has exactly one place, so
   nobody was ever "invited" into it — and the created-at row is suppressed even though `createdAt`
   does arrive. Both are explicit exceptions, and the code says so where it makes them.
3. **The introduction takes no branch at all.** It renders wherever it has a value, the relay place
   included. Empty string is falsy, so the "no value, no row" rule holds without a second check.

The display name comes from `resolvePlaceDisplayName(place, { isDefaultCloud: isHomePlace }, t)` —
note what is **not** passed: the session's `selectedCloudId`. The helper ORs `isDefaultCloud` with
the home-place id, so feeding it the session would brand a cloud place opened by direct URL as the
relay's home while a relay session is active. Passing the same `isHomePlace` the avatar uses is what
keeps the name and the illustration from disagreeing.

### Members and leaving

Both run on one server action, `place.leave`: with the place id alone I leave, with a member's id as
well the owner removes that member. The server takes the person out of every group room of the place
and answers with the rooms it took them out of. `@chatic/data-*`'s place repository does the cache side
for both — see its [domain notes](../../../../../libs/core/data/docs/repositories/domains.md) — so these
screens only decide who sees which button and what to say afterwards.

**The member screen** (`PlaceMembersPage`, `usePlaceMembers`) reads `place.list-user` through
`userRepository.listPlaceMembers` every time it opens and caches nothing. That list holds everyone
in the place, including people with no room and invitees who have not accepted, which a union of
my rooms' rosters cannot; so when the list fails the screen shows an error and a retry and never
substitutes that union. A `403` means I am not a member, and the screen goes back to the hub.

- Names and pictures follow the room's member list: the place profile in the cache first, then the
  member's own nick, name and picture from the list (`resolveUserName`). Profiles load along with
  the list only when the session is on this place; elsewhere the rows use the member's own name,
  and nothing on screen says so.
- The order is the owner, then me, then everyone else in the server's order. One badge per row,
  owner before "you" — the opposite of a room's member list, which puts "MY" first. The owner badge
  reads "소유자" (`placeMembers.badge.owner`), here and on the information screen's owner row: a place
  has an owner, and a room's "방장" is a different role in a different thing. The count is the rows received, not the server's `total`, which can count
  people the list then left out.
- An answer whose `{ cid, sid }` is not the screen's current scope is dropped, so a slow answer can
  never show another place's people.

**Removing** is the place owner's only — `place.isOwner`, the same flag as everywhere else here — and
every row but their own and the owner's gets a Remove button, behind a confirm. On success that row
is taken out of the list held on screen; the list is **not** read again, because the server's list
catches up late and a fresh read straight after could show the person again. Only the row being
removed is disabled while its request runs.

**The other entry is a member's profile inside a room.** There the remove row asks for a scope —
this room, or the room's place — and the place scope sends the same `place.leave` with the member's
id ([channel-settings.md](../channels/channel-settings.md#memberprofiledialog--who-is-viewing-whom)).
Who sees it follows the same flag: the place scope is offered only to the place's owner, never on the
owner, and never in a 1:1. Its confirm, like this screen's, says the member leaves every **group**
room: `place.leave` leaves their 1:1s in place, and the app cannot end someone else's 1:1.

**Leaving and deleting** sit at the foot of the information screen, under a block divider, as one red
row: **Leave place** for anyone but the owner, **Delete place** for the owner. Neither exists on the
relay's own place or for a guest. The owner cannot leave their own place (the server refuses it);
there is no ownership transfer.

- **Leave** asks first ("leave this place?" — every chat room goes with it, and coming back takes a
  new invite); the confirm stays up with a spinner until the server answers. On success a one-button
  notice says it is done and that the user is going to DoU Home, and its OK leaves the cloud session
  (`logoutCloudSession`) and lands on the relay's home. The design sends the user there rather than
  to another of the cloud's places. The screen keeps showing the place under the notice even though
  the leave has already dropped its row.
- **Delete** asks with a card listing the place's group rooms and their member counts, then sends
  `place.delete`. The copy says what members lose — the place and its rooms are out of reach for
  everyone in it, for good — and not that the rooms are deleted: the server's delete is soft and
  leaves the rooms in place. On success a toast says so and the app goes home, where the deleted
  place has left the list and home moves to the cloud's next place.
- **When an owner deletes a place a member is in**, the server tells nobody. `PlaceDeletedNotice`,
  mounted once in the private shell above every screen, watches the selected place: when it drops
  out of the list it asks `place.get` about that one place, and only a deleted place (404, or a row
  stamped `deletedAt`) gets the "this place was deleted" notice, whose OK goes to DoU Home. A place
  the member left or was removed from still answers with its row and gets nothing; a place the user
  owned is never asked about. The notice arrives with the next list refresh, wherever the member is —
  home or a chat room.

A failure picks its sentence from `placeActionFailure`, by status only: `403` → "you can't" (an owner
leaving, a non-owner removing or deleting, anyone removing the owner), the socket client's own
`408`/`503` → check the connection, anything else → failed, try again. A leave the server half
finished — membership gone, some room clean-up failed — lands in the last group, and pressing again
finishes it.

### Editing rules

`PlaceEditPage` holds name, introduction and image in local state, seeds them once per place id, and
sends only what changed. Its chrome is the shared edit frame
([shell/create-and-edit-frames.md](../../shell/create-and-edit-frames.md)):
`EditScreen` as a page — back on the left, the save as a text button on the right of the top bar, a
leave guard when something changed — and `PhotoField` for the photo sheet (album, camera, remove). A
save toasts and goes back.

- Name is 1–20 characters (not blank) and gates the save button; introduction is clamped to 100 characters in
  `onChange` (`Textarea` deliberately has no counter and no hard cap of its own); an image is
  ≤ 10 MB of jpeg, png or webp and is resized to a 150 px square JPEG,
  uploaded when the form is saved ([avatars](../../../../../libs/core/data/docs/uploads/avatars.md)).
- `desc` and the image ride the payload **only when dirty**, so a partial update never erases the
  other field. Clearing the introduction is therefore an explicit `desc: ''`, which the server
  treats as a clear. A removed photo goes out the same way, as `avatar: null`, which empties
  both the upload id and the inline image.
- Seeding happens inside the same guarded block that latches the place id. Outside it, a background
  re-emit of the place row would overwrite what the user is typing.
- `id` is required on `place.update` and equals `sid` for a place. The repository normalizes a
  payload that carries only `sid`, so both the remote call and the optimistic cache write have one.
- Leaving with unsaved changes opens the exit guard; `isDirty` is the OR of the three fields, so
  editing only the introduction still arms it.

### Chat-room management and the profile screens

- **Removal is decided per row, not per place.** `PlaceChannelManagePage` asks `removalActionFor` for each
  selected room, the same function the room's own settings screen reads: a 1:1 is always left, never
  deleted, even when its owner id is me (that id is a by-product of creating the room, not a permission
  over it), and a group is deleted only by its own owner (my join's role) and left by everyone else. A place
  owner normally owns every group in the place but not necessarily every room. There is no bulk endpoint,
  so rooms are removed one by one; both repository calls evict the room from the cache optimistically and
  roll back on failure, so the observed list updates itself and a partial failure is counted and toasted.
- **The button's copy follows what the selection will do.** It says "delete" only when every selected row
  really is a delete, and speaks of leaving for a mixed selection, which is the milder and always-true
  half. The self chat can be neither deleted nor left, so it has no checkbox. Selections are dropped for
  rooms that left the list (removed here or by sync), so the count and the confirm dialog never name a
  room that is not shown.
- **Mark read advances the join read cursor to each room's head**, the same `chatNo` the room view marks
  on entry; with no selection it reads every unread room. Each read goes through its room's own cloud
  repository and the outbox, so the local cursor and every count on screen move at once and the server half
  is resent until it lands: the press is done when it is made, and only a read that cannot be sent at all
  is reported as failed.
- **The page reads the shared observations.** It takes rooms, previews and 1:1 peers from the same
  cloud-wide observation the home list uses (one place-level profile subscription for every DM), so a room
  sits in the position and carries the name the person expects; only the read-cursor sync is registered by
  the page itself. Sort and pins are scoped by `placeScopeKey`, whose cloud half comes from the session.
- **Sent relay invites** appear above the manageable rooms only on the default (relay) cloud, whose rooms
  are invited that way; a custom cloud invites through the cloud invite flow. The gate is on rendering,
  not on the fetch. They are outside the selection: an invite id is not a channel id and the delete-or-leave
  branch does not apply; tapping one goes to the waiting screen, which owns cancel and reissue.
- **`PlaceProfileEditPage` waits for what it seeds from.** The shared form seeds its fields exactly once, so the
  page renders the form only when the read has settled (`usePlaceProfileAbsent` is not `undefined`) and,
  when a profile exists, when its row has arrived. The absent flag resolves from a direct read while the row
  comes through the observer, whose re-emit after the cache write is debounced, so on a cold row the flag
  lands first; mounting then would latch a blank name over a real profile and let the person overwrite
  their nick without ever seeing it. An absent profile falls through to an empty form: creating one is
  allowed here.
- **`PlaceEditPage` makes room for the keyboard by folding the photo block's caption**, not by shrinking
  the photo (a photo that resized on every focus read as the screen changing under the person). The fold
  animates a `0fr`/`1fr` grid row instead of unmounting, because a removed node cannot animate and a `max-h`
  cap animates toward the cap rather than the caption's real height. The introduction box is 116 px tall (96 cut off the last line),
  sized so a full 100 characters still fits unscrolled in the worst case (all CJK wraps to four lines).
  The scaffold does not pad above the top bar, which frosts its own notch strip.
- **The information screen keys its name off the URL's place**, never the session's selected cloud.
  `resolvePlaceDisplayName` ORs its default-cloud flag with the id check, so passing the session's flag
  would brand any place row viewed while the relay is active, including a cloud place reached by direct
  URL, as "DoU Home". After a successful leave the row disappears from the cache, which would turn the
  screen into "not found" under the leave notice, so the row as it was is held while the notice is up.

### The channel sort preference

Sort is a client preference with no server side. It is stored as the `ui.channelSort` setting
(`persist: 'local'`, `writableBy: ['local']`) through [`@chatic/config`](../../../../../libs/foundation/config/README.md),
not in a bespoke store: one key holds a map from scope to method, and `setChannelSort` merges so
changing one place never drops another's.

The scope key is `placeScopeKey(cloudId, placeId)` — `${cloudId}:${placeId}` — because the same
place id can exist in more than one cloud. The sheet only knows the route's `placeId` and takes the
cloud half from the session. Two methods exist, `recent` (the default) and `unread`;
`app/utils/sortChannels.ts` applies them as a pure function that stable-sorts the unread group above
an activity-ordered base.

## Usage

### Getting to these screens

Every route here is reached from home's header avatar dropdown, which has one entry — place settings
— into the hub, and from there into the profile, edit, detail, members, sort and channel-management
screens. `/place/:placeId` reaches the detail screen directly.

The dropdown entry is disabled when no place is active, because every route here is keyed by a place
id. The per-place profile has two front doors and one implementation: this group's
`PlaceProfileEditPage` renders `ui/components/PlaceProfileForm` with `container="page"`, and channel
settings renders the same form as a dialog. State and validation live in the form and both callers
save through `useSetMyPlaceProfile`, so only the chrome differs. The form is edit-only and sits on
`EditScreen` with `PhotoField`: a save toasts and closes, a failure toasts and stays, and removing a
photo the profile had is sent as `avatar: null` (an untouched photo is not sent). Creating a first profile is a different component, the step flow
`PlaceProfileCreateDialog` ([home/place-profile](../home/place-profile.md)).

### Adding a field to the place record

The introduction (`desc`) is the worked example — the whole stack below the app was already open,
and the only thing in the way was one local type. Adding the next field follows the same five steps:

1. **Check the wire.** `PlaceBodyData` (request) and `MySiteView` (response) usually declare the
   field already. `DomainPlace` inherits it, the mapper spreads rather than whitelists, and the
   local cache stores whole JSON — so nothing in `@chatic/data-*` needs a change.
2. **Open the shared input type.** `UpdatePlaceInput` of `runtime.data.useUpdatePlace`
   (`@chatic/runtime-react`, shared with desktop-web) is the narrow point. A field missing there is a
   field neither app can send.
3. **Add it to `PlaceEditPage`** — state, a seed inside the existing latch block, a `isXDirty` flag
   folded into `isDirty`, and `...(isXDirty && { x })` in the payload.
4. **Add the row to `PlaceDetailPage`** with `InfoField`, guarded on a truthy value so an empty one
   renders nothing. Decide explicitly whether the relay place is an exception; the default is that
   it is not.
5. **Add the ko and en keys**, and follow the existing sentence shapes (`nameDescription` is the
   model for a character-limit hint).

### What not to do

- **Do not fill a missing fact with a placeholder.** An absent owner or date means the row is not
  rendered. A dash looks like data.
- **Do not pass the session into `resolvePlaceDisplayName`.** The subject of these screens is the
  place in the URL.
- **Do not add a fourth branch key.** `HOME_PLACE_ID` is the one lever that separates the relay's
  place from a cloud place; a second notion of "is this the default place" will drift from it.
- **Do not send an unchanged field.** A full payload turns a name edit into a thumbnail erase.
- **Do not build a new save path.** Place edits go through `useUpdatePlace`, profile edits through
  `useSetMyPlaceProfile`. Both already carry optimistic write and rollback.
- **Do not reach for `owner$`** for anything a human reads.

## Notes for implementers and tests

Ten test files:

```bash
npx jest --config apps/web/jest.config.js --testPathPatterns="features/place"
```

`PlaceDetailPage.test.tsx` is the one to read first — it covers all four owner/relay combinations,
including the two that a local preview cannot reach, and the regression that matters most: the
introduction row must **not** inherit the relay exception that hides the date and owner rows.

Traps:

- **The `ui` barrel cannot be imported in these tests.** `app/ui/index.ts` pulls in
  `PrivateLayout → CloudLogo → @chatic/assets`, which jest cannot parse. Mock it, or import the
  concrete module — `PlaceProfileForm` imports `EditScreen` and `PhotoField` by direct path for this
  reason.
- **An owner cloud session is not reproducible locally.** The photo avatar, the owner name label and
  the owner row only render with a real owner session; the unit tests are the coverage for those
  four combinations.
- **This group imports from other features.** The channel-management screen takes `ConfirmDialog` and `lastChatPreview`, and the member and
  information screens the profile hook, the room-title chain and the display-name chain, from
  `features/channels`. That contradicts the app rule that two features sharing something promote it
  to `app/hooks/` — treat it as debt, not as precedent.
- **Two routes render `PlaceDetailPage`.** Changing one URL without the other leaves a live screen
  behind.

## Further reading

- [relay-default-place-scoping.md](./relay-default-place-scoping.md) — why the relay's place must
  not reach a cloud's cache partition, how the place list reconciles itself, and why the account
  profile is read from the relay token instead of the cache.
- [home/README.md](../home/README.md) — the place list, creating a place, switching, and the channel
  list that consumes the sort preference.
- [mypage/README.md](../mypage/README.md) — the account-level profile, which is a different record
  from the per-place one edited here.
- [state/data-flow.md](../../state/data-flow.md) — the observe / refresh / sync
  contract these screens read through.
- [`@chatic/data-*`](../../../../../libs/core/data/README.md) — the place repository, the cache partition,
  and why `sid` travels as an argument.
