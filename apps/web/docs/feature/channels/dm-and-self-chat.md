# 1:1 and self chat — the rooms that stand for a person

Two of the three stereos have no room of their own to speak of. A self chat (`stereo === 'self'`) is
me alone; a 1:1 (`stereo === 'dm'`) is one other person. Neither has a name, a photo or a member
list worth the word, so both borrow their identity from a person — and four surfaces have to borrow
it the same way, or the same room wears two names.

This document owns those per-stereo rules: how a room is identified, how a self or DM room is
named, and what a 1:1 does when the other person leaves. The screens they appear on are
[chat-room.md](./chat-room.md) and [channel-settings.md](./channel-settings.md).

## The five surfaces

The room header, the settings screen, the home list, place channel management **and search results**
all name and draw the same channel. Two shared resolvers keep them from disagreeing:

Two shared resolvers answer "what is it called?" and "what does it look like?" — `lib/resolveChannelTitle.ts`
and `lib/resolveChannelAvatar.ts`, the only things in `lib/` other features may borrow, alongside
`lib/channelStereoPolicy.ts` (below).

Single-channel screens call them through `useChannelTitle`; list rows call the pure functions
directly, because the hook pulls in `useMyProfile` and would fetch once per row. **Search calls them
from `useSearchContext`**, which builds display-ready rows so the row components stay data-free.

> Search was missing from this list, and from the resolvers, until 2026-09. It rendered
> `channel.name` and `channel.thumbnail` raw, so a 1:1 result showed the server's generated name
> where every other surface showed the peer, and a self chat showed that name instead of its label.
> It also printed a DM's `memberNo` — always `2` — which the home list deliberately hides. Adding a
> surface means adding it here too.
>
> Taking _half_ a resolver counts as not taking it. `resolveChannelAvatar` answers a photo **and** a
> placeholder glyph, and search first kept only the photo — so every photo-less room fell to the
> one-person default and a group read as a person here while the home list drew the two-person
> glyph for that same room. The row carries `glyph` for this reason; do not re-derive it.

**Stereo, never member count.** `isSelfChat` is `stereo === 'self'` and a DM is `stereo === 'dm'`,
everywhere. A `memberNo === 1` test looks equivalent and is not: an empty group reads as a self
chat under it.

### `channelStereoPolicy` — one switch, not a pile of booleans

`channelKindOf(stereo)` folds the server's five `ChannelStereo` values into the three kinds this
client has rules for, and the per-kind rules hang off it:

| Function                                 | Answers                                  |
| ---------------------------------------- | ---------------------------------------- |
| `channelKindOf(stereo)`                  | `'self' \| 'dm' \| 'group'`              |
| `showsMemberCount(kind)`                 | whether a row prints the member count    |
| `removalActionFor(kind, isChannelOwner)` | `'leave' \| 'delete' \| 'none'`          |
| `isRoomOwner(room, join, userId)`        | whether a member owns the room           |
| `dmLineageOf(channel)`                   | `'relay' \| 'cloud'`, for a 1:1          |
| `hasDmInviteFlow(channel)`               | whether invite UI belongs in this room   |
| `profilePlaceOf(channel, activeSid)`     | which place's profiles name these people |

**Why a switch rather than `isDmChat`-style booleans.** Three separate defects came out of the
boolean form, and they are the same defect:

- The place's bulk "remove selected rooms" branched on `isOwner` alone and never asked whether the
  row was a DM, so it sent `channel.delete` at a 1:1 — the one thing a 1:1 must never do. **Omitting
  a condition compiles.** Leaving a `switch` arm empty does not go unnoticed the same way.
- `isGroupChat = !isSelfChat && !isDmChat` silently swallows `public` and `''`. The `default` arm
  now carries a `never` assignment, so a new stereo breaks the build instead of becoming a group.
- The home list hid the self chat's member count only because `memberNo > 1` happened to be false.

`removalActionFor` also moved the ownership question from the PLACE to the CHANNEL. A place owner
who has merely joined a room inside their place does not get to delete it, and the room's own
settings screen had always read it that way — the two screens disagreeing is what let the bug
through. Who owns a channel is `isRoomOwner`: the member's join role, only in a group (the rule is in
[channel-settings.md § Who owns the room](./channel-settings.md#who-owns-the-room)).

### A second axis inside `dm` — where the 1:1 came from

`stereo` says a room is a 1:1. It does not say **which kind**, and there are two.

A **relay** 1:1 is reached by inviting a phone number. It lives in the relay's one default place, and
it has an invite behind it — which is what the departure footer reads and what its re-invite CTA sends
another of. Its `sid` is **not** where it lives: the relay keys a 1:1 by its two members alone
(`<uidA>@<uidB>`) and returns the same room every time the same two people accept an invite again, still
stamped with the place of the session that first opened it — which can be another place, or none. A
place filter on that field hid a room the reader had just accepted, so every list that slices by place
(`isInPlaceList`, the reachable-place filter in `useActiveCloudChannels`, the channel sync's drop of
place-less rows) passes a relay 1:1 through (`isRelayDm`), and `profilePlaceOf` names its people by the
reader's place rather than the stamped one.

A **cloud** 1:1 is opened by naming a member directly (`channel.startDm`) — from desktop, or from
mobile's member picker and a member's profile. It belongs to the place it was opened in: the server opens a separate room
per place (a new room's id is `<sid>@<uidA>@<uidB>`) and never moves one, so two people who share
several places have one 1:1 in each. A room opened before the server worked that way keeps its
pair-key id and the place it was stamped with. Either way its `sid` is where it is listed
(`isInPlaceList`), like a group room's. There is no invite in its history and no number to send one to.

**`cid` is the mark — the cloud the room is in.** It is the server's own answer, it arrives on every
read, and nothing on the client derives or overwrites it. An unknown cloud reads as a subscription
one, which is the safe direction: the relay is a single known id, so only a genuine relay room can be
mistaken for a cloud one and never the reverse.

> **This used to read `sid`, and that failed.** The idea, from when a cloud 1:1 was read across the
> whole cloud, was that it belongs to no place, so a blank place field would mark it. Measured
> 2026-09-23: **the server assigns the room a place anyway** — whichever one its creator was standing
> in — and returns it on every read, so a client that blanks the field has it filled back in by the
> next sync. The room then changed lineage silently, taking the footer suppression and the naming
> rule with it. A blank field also meant two things at once ("no place" and "place not known yet"),
> and the write paths are built to resolve the second by guessing.

**Only the invite-attached parts split.** `hasDmInviteFlow` gates the departure footer, its CTA and
the `invite.list` poll that feeds them — nothing else. Read receipts, keeping a departed member on
the settings list, and the join/leave system messages are about a 1:1 as such and behave the same
for both lineages.

What a cloud 1:1 should show once its peer leaves the cloud is an open product question. Until it is
answered the room says nothing rather than borrowing a sentence written for a flow it does not have.

### `profilePlaceOf` — which place names the people in this room

A profile is per-place: the same person has a different nick and photo in each one, so naming anyone
means choosing a place first. Every room has already made that choice — it lives in a place, and
`channel.sid` is it. A cloud 1:1 is no exception: it lives in the place it was opened in. A relay 1:1
is: its `sid` is only the place of the session that first opened it (see above), so it is named by the
reader's place — the relay's one place, the same one home names its peer by.
`profilePlaceOf` returns that place, and the three screens that draw a name in a room —
`ChannelRoomPage`, `ThreadPage`, `ChannelSettingsPage` — all read it, or the header and the settings
list would disagree about who the room is with.

So **the 1:1s with one person in two places can name them differently**, each by that place's
profile, and opening a room from another place does not change its name. It used to be the other way
round — a cloud 1:1 was one room for the whole cloud and took the reader's place — until the server
began opening a separate 1:1 per place.

A room that names no place (`''`, or the server's `#` for "no place") falls back to the reader's
place, the only one left to look under: a 1:1 from before places keyed 1:1s may carry either. `null`
means "nothing to look under yet", which the profile hooks read as "do not subscribe". An unresolved
session must not collapse into an empty-string lookup that answers with nobody.

### Mobile lists a cloud's 1:1s in a section of their own, and starts them too

**A cloud's home lists its rooms under three tabs: `전체`, `그룹 대화`, `1:1 대화`.** (It had two
folding sections before; the heading above keeps its old words because other documents link to it.)
`useHomeChannels` slices the place's rooms with `isInPlaceList`, and `HomePage` splits that slice by
kind — `channelKindOf(stereo)`, the same rule every other 1:1 decision reads, so a group with two
members stays a group. Every tab is the same `ChannelList`, under the place's sort
(`channelSortMethod`) and pins (`pinnedChannelIds`). The relay has no group rooms, so its row has one
tab, `대화`, over its self chat and its 1:1s, and its ＋ goes straight to the phone-number contact
form. The lists that
read the same slice are unchanged: the invite candidates, the place's room management (where a 1:1's
bulk action is "leave", `removalActionFor`) and the place detail screen.

**Mobile starts a cloud 1:1 from two places, and both open the same hook.**

| Entry                                     | Who sees it                                    | Goes to                                    |
| ----------------------------------------- | ---------------------------------------------- | ------------------------------------------ |
| `1:1 대화` in the tab row's ＋ popover    | any member of a cloud place — owner or invited | `CloudDmPickerPage` (`/channels/start-dm`) |
| `1:1 대화하기` on a member's profile      | see `canStartDmFromProfile` below              | the room, directly                         |
| `1:1 대화` in the relay list's ＋ popover | relay only                                     | `ContactInvitePage`                        |

A 1:1 is between two people, not a room the place's owner hands out, so an invited member gets the
`1:1 대화` entry while `그룹방 만들기` is the owner's alone. The ＋ at the end of the tab row
(`ChannelCreateMenu`) holds whichever of the two the person may use; with only one, it runs that one
straight away, since a popover with one row is a tap spent on nothing. The 1:1 entry waits for a
selected place and a settled room list, because the picker lists that place's members and the room
will be filed under it.

**The picker lists the members of the place the session is on** (`usePlaceMembers`, `place.list-user`),
minus me — the list the place's member screen shows, and the one desktop's picker reads. A 1:1 belongs
to the place it was opened in, so a candidate from anywhere else would open a room here with someone
who is not in it. One tap opens the room; there is no multi-select and no confirm step, because the
server resolves a pair to one room per place and asking again just returns it, and the room
replaces the picker in history, so back from it returns home. Names come from `resolveUserName` under
that place's profiles. When the list cannot be had the screen shows an error and a retry, and never a
stand-in such as the union of my rooms' rosters — as the place member screen does, and unlike
desktop's picker: a roster spans places, and a wrong candidate opens a room here with someone outside
it. The route is reachable only where a cloud 1:1 can open; reached anywhere else (the relay, no
place) it goes home. No design exists for the screen yet, so it is built
from web-ui-kit primitives.

**`canStartDmFromProfile` decides where a profile offers the row.** A cloud room (the relay's 1:1 needs
a phone number a profile does not have), a group room (inside a 1:1 the peer is already the
conversation), in the place the session is on (from a room of another place, opened by search or a
push, the 1:1 would land in a place the person was not looking at — one the peer may not belong to),
and never me. The cloud is compared as well as the place: a place id is unique only within its cloud,
and during a cloud switch a room of the cloud being left can still be on screen. The room, thread and settings screens pass the row only then; the dialog checks `isSelf`
again so a host that forgets cannot offer a room with myself.

**`useStartDm` is the one way in, and it waits for a switch.** A 1:1 is filed under the place the
session is on when the server answers, for good. So a call made while a place or cloud switch is
running waits for it to settle before it goes out, and if the session ended up somewhere else — a
failed switch rolls back, a second one may follow — it sends nothing, because the place the person
asked from is gone. Both apps take the wait from `runtime.data.useSwitchGuard()`. A double tap
sends one request. On success it goes to the room — unless the screen that asked was left in the meantime, when the room is still
made but nobody is pulled into it; a room that names no place (an older pair-keyed 1:1) is not cached, so it asks for
the background sync at once rather than leaving home without the row until the next poll. A failure
is said once, by the hook, as a toast.

**A 1:1's unread counts like a room's.** `useChannelUnreads` counts it under its place, so the place
dot, the bottom-nav count, the other-cloud count and the app-icon number all point at a row that
clears them. A cloud 1:1 that names no place counts on its own row only, since no place lists it —
see [unread-dot.md](../home/unread-dot.md).

**A push lands on the room's place.** A 1:1 push names the place its sender wrote from, which need not
be the room's. `usePushNavigate` switches to the room's own place instead — the cached row's, else
the place a place-keyed id names, else the push's (`pushRoomPlace`) — for the native tap and the
in-app banner alike. The native shell passes the push's place on untouched; the correction lives in
the web, where a deploy reaches it.

### The cloud's self chat leads the 1:1 section

**The self chat belongs to the account rather than to a place**, so under a place it showed in
whichever one it was tagged with and in none of the others. `useCloudSelfChannels` reads the
cloud-wide observation for the room `isInCloudSelfSection` names, and `HomePage` puts it at the top of
the `전체` and `1:1 대화` tabs (`leadsWithSelf`), whichever place is open — the place it is tagged with drops
it from its own slice by the same rule, while keeping it in the place's join and chat sync
registration. A pin could not move a leading room, so it offers no pin swipe. On relay nothing moves:
its self chat shares its one place, which is the only list there. A self chat the cache filed under
the account (`ACCOUNT_CHANNEL_SID`, when the server named no place) passes the active cloud's
reachable-place filter, which would otherwise drop it as a row from a place no rail lists.

**With no place open, the tabs show only while there is a self room**, under the no-place guidance.
There is nobody to pick then, so the ＋ offers no 1:1, and with no self room either the tabs would
have nothing under them. A
cloud does not make the self room on its own, and mobile does not ask for it (`channel.get-self` runs
on the relay only), so a mobile-only member of a cloud may have none.

A cloud's lists no longer fold. The stored fold record may still hold the old `cloudDm` id; nothing
reads it.

### A cloud 1:1 skips step 1 of the title chain

The chain opens with `join.nick`, and the precedence is right — my own name for a room should beat
the name its occupant chose for themselves. **What fails is the premise that the field holds my
choice.** The server seeds it on rooms nobody has named, and `customJoinNick` can only reject the
seeded values that LOOK machine-made; a seeded value shaped like a person's name is
indistinguishable from a typed one.

Measured on dev: a cloud 1:1 opened from the (since removed) mobile picker came back with a
plausible human name in `join.nick`. The header showed it; the picker, the entry system message and
every other surface showed the place profile. Same person, two names.

So `resolveChannelTitle` drops that rung **for the cloud lineage only**. A relay 1:1 begins at an
invite form that has no name field any more: it sends the masked `***1234`, which `customJoinNick`
ignores, so the sender's `join.nick` stays empty for the title and the friend's own profile nick shows.
A name a re-invite already carries still reaches `join.nick` and must survive.

**The settings name row follows.** It edits `join.nick`, so for a cloud 1:1 it stays as the title and
stops being a button: an editor that saves a value no screen will show is worse than none.

This is a stopgap over a server behaviour. The client is inferring provenance from a string, which is
exactly what failed. It ends when the server stops seeding the field or marks whether a value was
user-set — then the rung and the editor come back together.

## Naming

```text
resolveChannelTitle
├── self   → customJoinNick(join.nick) → my place-profile nick → "self chat" label
├── dm     → customJoinNick(join.nick) → peer's place-profile nick → channel.name → unnamed-peer label
│            (cloud 1:1: no join.nick; the peer's cloud-profile name sits after the place-profile nick)
└── group  → channel.name → unnamed label   (owner and member alike — my join.nick is not read)
```

These rules hold that shape together.

**The DM branch intercepts before the group rule.** That rule is wrong for a 1:1: the inviter owns
the channel and the server sets its name, so it would ignore both the name I gave the room and the
peer's profile. That is exactly how the home list came to disagree with the
room header.

**A cloud 1:1 names a peer with no place profile by their cloud profile.** A 1:1 is named from its
own place's profiles (`profilePlaceOf`), and a cloud member need not set up a profile in every place
of the cloud — and the server no longer writes an alias into `join.nick` for a 1:1 the app opens. So
for a peer with no profile in that place (the server answers `404`) or a profile with no nick, the
chain used to fall straight to the unnamed-peer label. Measured on dev: the 1:1 picker listed the
person as `임마`, the room's join message said `임마 entered the chat room`, and the header and the
home row said "대화 상대". The picker, the message rows and the member list all read the user record;
the title was the one surface that did not.

The **cloud profile** is that user record — the row the cloud's user cache keeps for the person — read
`nick` first, then `name`, the same order `resolveUserName` reads a member in (`peerCloudNameOf`).
It is not a new stored thing. It sits below the place-profile nick, so a person who set up a profile
in this place is still named by it, and above `channel.name`. Desktop names a 1:1 peer the same way.

The values the server makes up for an account — its own id, `User_0101`, a masked `***0101` — are
not names and fall through (`isServerSeededNick`, the guard `join.nick` already passes). A plain phone
number that a batch invite stored as the name is shown: it is what the picker shows too.

**A relay 1:1 does not read it.** Its records are mostly the masked placeholder, and its room is
named at the invite form (`join.nick`, step 1) anyway, so the rung would buy little and the relay
behaviour stays as it was.

**Every surface gets the cloud profile, at a bounded cost.** This rung was once kept out of the chain
because a list had no cheap way to fill it, so the room would answer differently from the list. That
still decides how it is filled, not whether:

- the room, settings and the thread's source line take it from the members they already load (`useDmPeer`);
- a list — home, place channel management and search, which all read the selected cloud — takes it
  from the user cache (`usePeerCloudNames`), and loads a room's members (`syncChannelUsers`) only for a
  cloud 1:1 whose peer has neither a place nick nor a cached record, once per room per mount. The
  place profiles usually land just after the first render, so a row is checked for a place nick again
  after its cache read and is not loaded if one arrived. A warm cache costs no request, and the cache
  keeps the record across launches, so it is paid once per person rather than per visit.

The hook is scoped to the selected cloud and my uid in it, not to the repository object: the app
hands out one repository whose cloud is read at call time, so its identity cannot tell two clouds
apart. A switch drops the previous names and subscriptions, rows of another cloud are ignored, and a
load whose cloud moved during its cache read is not sent — it would carry the old cloud's room id
into the new cloud's session.

`resolveDmPeerName` is the one place the person-naming steps are written. The title reads it as its
second step, and the intro block ("`<name>` entered the chat room") reads it directly, so the header
and the first line of the body agree. A relay 1:1's intro still uses the place-profile nick alone.

The message rows are a little looser: they drop only a raw id, so a peer whose record is named
`***0101` reads that in a message row and the unnamed-peer label in the title.

**A server-seeded nick is not a name.** Both chains open with `customJoinNick` — trim, reject a
value the server put there, fall through. Sharing the whole step rather than just the guard is what
stops the two chains drifting on trimming or on argument order.

What counts as server-seeded grew once, and the reason is worth keeping. It started as "the raw user
id", which is what an unnamed join carries. Then a real report: the person who ACCEPTED an invite
saw the inviter's account name as the room title. Measured on 2026-09-18 — the server seeds the
recipient's `join.nick` with the inviter's auto-generated account name (`User_0101`, built from the
last digits of a phone number), and since `join.nick` is the chain's first and most trusted step,
that value walked in through the one door the chain never questions. `isServerSeededNick` now covers
that shape and the masked `***0101` alongside the raw id.

Two things it deliberately does NOT do. It does not touch `isRawIdNick`, which `displayName` reads
on a different axis. And it does not touch the SENDER's `join.nick`, which can hold a friend name
from before the invite form dropped its name field, and has to survive. The accepted cost: somebody who genuinely names a
room `User_1234` loses that name — a narrow pattern against every invited person seeing a number
where a name belongs.

**`channel.name` is a last resort in a DM, not evidence.** A group's name was chosen by its owner;
a DM's was generated by the server.

### The name I give a room is a channel alias

`join.nick` is "what I call this room", not "what I call this person". In a 1:1 the two readings
overlap, and the copy says "friend name" — but they are not the same thing, and the value must not
be reinterpreted as a per-person alias. The proof is the field's history: it serves the self chat and
a DM, and it used to serve a group member too, where it literally meant the room's name. Two DM rooms
with the same person keep two independent values.

A group no longer reads it. A group's push is built once for every recipient and so can only carry
the room's shared name; reading a member's own name in the app made the header and the lock screen
disagree. The value stays stored, unread.

Writing it is `JoinNickDialog` — see [channel-settings.md](./channel-settings.md). An empty save
clears it and the title falls back down the chain. The peer sees nothing of it, and my value keeps
winning even if they rename themselves.

## Avatars

`resolveChannelAvatar` returns both the image (an `AvatarRef`,
[avatars](../../../../../libs/core/data/docs/uploads/avatars.md)) and the placeholder glyph, because they
key off the same branch:

| Stereo | Photo                                             | Glyph  |
| ------ | ------------------------------------------------- | ------ |
| self   | the room's own image, else my place-profile photo | person |
| dm     | the peer's place-profile photo                    | person |
| else   | the room's own image                              | group  |

A self chat's own photo is set from its name dialog (`JoinNickDialog`, self variant) with
`channel.update`, the call a group room's photo uses; the room has one member, so nobody else sees it.
Until one is set the room shows my place-profile photo. A DM ignores the room's image entirely: no
UI sets one, and the row stands for the person on the other side. Deciding the glyph separately per
screen is how a group ends up with a one-person glyph in the home list and a chat-bubble
placeholder in settings.

## Finding the peer

`pickDmPeerId(memberIds, userId)` is the roster member that is not me, and it returns `undefined`
when my own id is unknown. Without that guard `id !== userId` is vacuously true and the first roster
entry — usually me, since the inviter owns the channel — becomes the "peer", so the room renders my
own name and face as the person I am talking to.

Two hooks wrap it, one per surface shape:

- **`useDmPeer(channel, members, profileMap, userId)`** for a single room. `profileNick` and
  `avatar` are both the place profile only; `cloudName` is the peer's member record, screened by
  `peerCloudNameOf`, which the title chain reads for a cloud 1:1 only. A profile is per-place, so the
  member cache's account-wide avatar is a photo the peer never chose for this place — showing it put
  a face in the room header and settings that the home row (which never had it) did not show. With no
  profile photo the placeholder glyph is drawn.
- **`useDmPeers(sid, channels, userId)`** for lists. It collects every DM row's peer off the roster
  and subscribes to profiles **once for the whole list**, deduped and sorted. Sorting is load-bearing:
  `useChannelProfiles` keys its registration effect on `ids.join(',')`, and a list ordered by recent
  activity would otherwise unregister and re-register every profile target each time a message
  arrived. It polls at `LIST_PROFILE_SYNC_INTERVAL_MS` (60s), not the room's 20s. For cloud 1:1 rows
  it also fills `cloudName` from the user cache through `usePeerCloudNames`, which observes each peer's
  record and loads a room's members only when nothing names the peer.

A room also adds the peer to its own profile targets explicitly, taking the id from the roster
rather than from `useDmPeer` (which consumes the profile map — reading it there would be circular).
`activeMemberIds` excludes a departed peer, so without that a cold cache leaves the header saying
"unnamed peer" while settings, which keeps departed members, shows the real name.

## The self chat

- One member, so no read receipts: `showReadReceipt` requires two active members.
- `RoomIntro` variant `self` — the note-to-self line, pinned at the top of the thread.
- Settings shows the name row and a single-member list, nothing else.
- **There is no way to create one here.** `apps/web` reads, names and uses a self chat that the
  server already created.
- A self chat belonging to _someone else_ is bounced out of the room (`isSomeoneElsesSelfChat`):
  only its owner can read it, so the screen would show nothing but refusals and would poll the
  owner's join on the way. It requires both ids to be known, so a legitimate room is never bounced
  while identity is still resolving.

## When the 1:1 peer leaves

A DM with nobody on the other side has to say so, refuse to send into it, and offer a way back.
Three pieces do that, all driven by one derivation.

### Two readings of "the peer is gone"

The peer's absence is read two ways, OR'd together, because the server states it two ways.

### `hasLeftChannel` — has this person actually left?

`join.joined === 0` cannot answer it: the server documents `0` as "not joined **or** withdrawn", one
value for two opposite states. `joinedNo` — the chat number the member entered at — is the
discriminator, since somebody who never entered cannot have one; `reason` counts too. With neither
field present it answers `false`, so nothing gets worse than before.

The same field windows the message feed after a re-join, so both readings agree on where my current
membership starts.

### `isDmPeerMissing` — is the peer on the roster at all?

`hasLeftChannel` needs a join row to read, and on a real departure there is none. Measured on
2026-09-18: when the peer leaves a DM the server drops them from `channel.memberIds` **and stops
returning their join row**. Nothing was left to judge, so `peerLeft` never became true and the room
stayed open with a live composer for a conversation nobody was on the other end of. That was the
reported bug, and `keepLeftMembers` could not help — it un-filters departed members from the join
list; it cannot restore a row the server never sent.

**This is not a member-count test.** A DM is two people by definition, so "the roster holds only me"
is the server's own statement that the other one is gone. The peer is looked for **by id**, exactly
as `useDmPeer` does; the count is never compared. An empty or absent `memberIds` means "not hydrated
yet" and deliberately does not count, or every healthy room would lock its composer for a beat on a
cold open.

### `resolveDmInviteState` — where does the invite stand?

A pure function over two independently-sourced inputs: whether the peer left (join rows, socket
sync) and the newest invite aimed at this channel (`invite.list`, focus refetch plus polling).
Neither waits on the other.

```text
present   peer is here            no footer, composer live
absent    gone, no live invite    "invite them to talk again"  + CTA
pending   a live invite           "invite sent" + HH:mm:ss left, no CTA
rejected  declined                "you can invite them again"  + CTA
expired   countdown hit zero      "send the link again" + 00:00:00 in red + CTA
```

- **`pending` + expired resolves to `expired`.** The server keeps answering `pending` until somebody
  re-asks, so the moment the link dies is the client's call, read off `expiredAt`.
- **`accepted` and `canceled` count as `absent`.** Every DM exists because somebody accepted an
  invite, and that row keeps pointing at this channel forever; reading it as "an invite is in
  flight" would hide the CTA permanently once the peer left.
- **`canReinviteDm` withholds the CTA while an invite is live** — a second code would leave two
  working links out there, which is the rule the sender flow already keeps.

### The composer lock and the footer

`state.kind !== 'present'` is one flag behind both the footer and `MessageInput`'s `disabled`, so
the two can never disagree about whether there is anyone to talk to. A message sent into an empty
1:1 would carry an unread badge of `1` forever.

`DmInviteFooter` is presentational — it renders the state it is handed and decides nothing. It sits
at the bottom of the stream and is **derived, not stored**: the countdown ticks, and the whole block
disappears the moment the peer returns. It is the room's current condition, not part of its history;
the in-stream join and leave notices remain the record. `HH:mm:ss` is the only format, with days
folded into hours, so a longer link would read `72:00:00` rather than collapse to zero.

The settings screen runs the same hook for the friend-info sheet, so the sheet and the footer cannot
say different things.

### Re-inviting

The CTA opens the contact-invite form directly — no confirmation step — prefilled with whatever this
device can recover. The name and number come from this device's own issue log, looked up across
**every** invite that ever pointed at this channel, not just the one the state refers to: the common
case is a room with no live invite, where the number is still recoverable from the founding
(accepted) one. The prefill is a function rather than a value, because the answer is wanted only at
the instant the CTA is pressed, on a screen that re-renders with every arriving message.

An empty prefill is a normal outcome — the server only ever returns a masked `last4` — and the form
then asks for the number. The invite itself, the retire-then-create rule and the SMS hand-off belong
to the invite feature: [../invite/README.md](../invite/README.md).

Two gates guard the CTA on both surfaces: not a guest (issuing takes a main user, and the server
answers 403 otherwise) and `canReinviteDm`. It notably does **not** require an active cloud, unlike
the group invite — a 1:1 lives on relay, so requiring one would disable the normal case.

### What settings shows

A departed peer stays in the member list with a "left the room" line, dimmed. That is DM-only:
`useChannelMembers({ keepLeftMembers })` is switched on for a 1:1 in both the room and settings,
because losing the peer from the roster loses the room's identity — the header would stop naming
them and `useDmPeer` would return `null`, taking the footer and the CTA with it. Groups keep
filtering departed members out.

A DM also has **no delete**, for either side — on the room's settings screen and on the place's bulk
remove alike. Both read `removalActionFor`, so they cannot answer it differently again. Being the
inviter is not an exception: `channel.ownerId` names whoever sent the invite and the server writes
`owner` on their join, but a 1:1 has no owner/member split, so both are by-products of how the room
was created rather than a permission over it — `isRoomOwner` answers false for every 1:1. Re-inviting needs the room to still be there, and letting one side erase it takes that
away. See [channel-settings.md](./channel-settings.md).

### Read receipts

`showReadReceipt` asks whether anybody can do the reading, and it is two different questions:
a self chat never has a reader (what the room IS), and a 1:1 whose peer left no longer has one
(where the room STANDS). Both used to be carried by `activeMemberIds.length` reading 1 — one number
standing for two unrelated facts, right for the wrong reason. They are now `channelKindOf` and the
same `state.kind !== 'present'` flag behind the composer lock. The count survives as what it
actually is: the denominator that picks binary-vs-counted mode.

## Going to a message from before I left

Leaving and coming back resets my read cursor, so the room hides everything below `joinedNo`
(ADR-0067). The notifications that named those messages do not disappear with them: a push sits in
the OS tray, a row sits in the in-app notification list, a reply points at its root, a search result
links to a chat number. Five entrances onto a window that has closed.

**They are not answered one by one.** All of them end up registering the same jump request, so the
rule sits on the request rather than on each door — `useMessageJump` checks `isInJoinWindow` before
it looks for the node.

- **Outside the window → the room opens, the jump is abandoned.** The reader asked to go to a room
  they are in, and that part works; only the scroll is given up. Abandoning is not a courtesy: the
  cache is windowed by the same cursor and the server stops serving anything at or below it, so the
  eight-page budget would be spent on requests that cannot come back with the target.
- **The notice says the message is from before the rejoin.** It must not say "deleted" — the message
  exists, it is on the other participant's screen, and it is invisible here only because I left.
  Copy that blurs the two teaches people that the other side erased their history.
- **No cursor means nothing is hidden.** An absent `joinedNo` can only ever decline to act, the same
  direction `hasLeftChannel` takes.

`ThreadPage` reads the channel through the same window. It did not, once — the room passed
`joinedNo` to `useChats` and the thread did not, so history the room had just hidden was still
reachable by opening a thread on it. One rule, every surface.

**A thread whose root is out of window says so and stops there.** A reply written after my re-join
to a root from before it is inside my window and shows a thread footer, so this is one tap away.
`rootNo` is the chat number, so the screen decides it without the row — the row is what never
arrives. The generic "not loaded yet" copy and its "load older" button are both wrong here, and the
composer closes with them: a reply needs the root's id, so `handleSend` would drop what was typed
without a word.

**A room I am not in says so.** The room redirects home when the channel row was there and
disappeared, and that redirect used to be silent, which looked exactly like the app dropping the
tap. It now leaves one line behind, once per room. No way back in is offered: returning to a 1:1
takes the other side's invite, so a button there would be one that cannot work.

The room leaves as an **eviction** through the history-stack policy rather than a plain `replace`.
A push tap pushes the room above the home the reader was on; replacing the room
with home there left home above home, so the first back press rewound into an identical screen and
looked like it did nothing. The eviction rewinds onto home when home is the entry directly
underneath and puts home in the place of the room everywhere else — a deep link or a reload that opened the room
first, or a room reached from search or a place. The rule itself is in
[routing.md](../../shell/routing.md). Once matters because a rewind lands asynchronously: a second
one issued before the first landed would rewind past home.

There is a path to the cold case too, through `useChannel`'s `isForbidden`. A room this device has
never cached sits on a skeleton until its resolve window closes and then shows a load error, because
the hook cannot tell a refusal from a fetch still coming. The sync scheduler can: it classifies a
failure the server answered 403/404 as `gone`, and the channel plan records that against the channel
id (`runtime.sync.isChannelRefused`). The room reads it and leaves with the same sentence.

A row handed over by the list (`location.state.channel`) does not outrank that refusal for good. The
browser keeps it in the history entry, so back onto a room since left or deleted used to draw the room
from it, with a feed that failed to load. The refusal waits only until the cache has answered: a cache
that holds no such room and a server that refused it together send the reader home. The channel read
still answers for a room I left (below), so the row can come back before the refusal does; then the
refusal together with a roster that no longer lists me sends the reader home, in a group too
(`isRefusedNonMember`). The roster on this device can be old, because a room that has been quiet is
polled only every few minutes, so `useChannel` reads the channel once as soon as a room it holds is
refused. If that read fails the room stays. A group roster alone never does, because it can be cut short. Without a refusal,
offline included, the row stays on screen.

**The refusal does not come from the channel read, because that one succeeds.** Measured 2026-09-21
with two accounts, from the one that had just left the 1:1: `channel.get` and the message read both
come back, so the scheduler never calls that target `gone` and the room renders history its reader
is no longer party to. The call that answers is `channel.sync-users` —
`403 FORBIDDEN - not a member of channel @verifyJoin(...)`, the server saying it in as many words —
and the gateway wrapper in `socketFactory` records it. 403 only: a 404 or a dead socket says nothing
about membership.

**And the room does not wait for it.** The row it already has carries the answer — a departed member
is dropped from `memberIds` — so `isNotMyChannel` reads it off the room itself, with no round trip
and nothing to arrive. Note how it differs from `isChannelMember`: that one answers "may I poll
other members' joins" and reads an unknown as no, because guessing wrong costs a server alarm. This
one decides whether to CLOSE a room somebody asked for, so an unknown reads as yes — **1:1 only**
(a DM roster is two people and never the truncated one; the server caps `memberIds` at 100, so a
group member can be legitimately missing from it and a group room is left alone), the roster must be
hydrated, and my own live join row still outranks it.

**What is still the server's to fix:** it serves the channel row and the messages to a non-member at
all. The client no longer shows them, but the data is being handed out, and a room the reader left
comes back into their list simply because the read succeeded.

Three properties to keep in mind before touching it. The record is made on the **first** refusal,
from the failure policy rather than `onStopped`, which needs two and arrives a poll later. A
successful view of the same channel **clears** it, so a re-invite that restores the join is not
fought by a stale "no", and an account change clears all of them. A view whose roster leaves me out
is no such success and keeps the record: a group I left on another device still answers the channel
read, and it used to stay open until the next list sync when that answer came after the refusal. (A roster of
100, the server's cap, may be cut short and still clears it.) The record also goes about 30 seconds
after the last screen watching the room is gone, its home row included, so somebody invited back later is
asked about afresh, not turned away. And it is **not** `isError`: a
device that is merely offline gets `transient`, records nothing, and keeps the load-error screen —
telling that person they are not in the conversation would be a lie.

## What not to do

- **Do not identify a stereo by member count.**
- **Do not re-derive a per-kind rule at a call site.** Add it to `channelStereoPolicy` and read it.
- **Do not add a surface that draws a channel without adding it to the five above.**
- **Do not read the peer's user record for a relay 1:1's title, or ahead of the place profile.** The
  cloud-profile rung is a cloud 1:1's, below the place-profile nick.
- **Do not load members per list row unconditionally.** `usePeerCloudNames` asks only for rows the
  place profile and the user cache both fail to name.
- **Do not read `channel.$join.nick` on a screen that must reflect a rename.** Use
  `useChannelJoins().myJoin`.
- **Do not put `join.nick` on a person.** It belongs to the channel.
- **Do not hardcode the invite link's lifetime in copy.** Every screen derives it: from `expiredAt`
  once a link exists, and on the issue form — where it does not yet — from `INVITE_EXPIRES_DAYS`,
  the value the client is about to ask for. The form read "3 days" while the two screens after it
  counted down from one, so the same flow contradicted itself and the first screen was the one that
  lied.
- **Do not decide "the peer left" from a member count.** Look the peer up by id; see
  `isDmPeerMissing`.
- **Do not gate a move into old history at the entrance.** There are five entrances and one rule;
  put it on the jump request.
- **Do not build the footer's state from an invite list in a component.** One derivation, two
  consumers.

## Notes for implementers and tests

- The invite read stands itself down (`enabled: false`) unless the peer has left, which is what lets
  `useDmInviteState` live on `ChannelRoomPage` — a page every stereo shares. Without it every group
  room entry would fire `invite.list`.
- Polling is keyed on `peerLeft`, not on "an invite is pending": pending is this hook's _output_,
  and feeding it back in is a render loop. `peerLeft` settles independently from the join rows.
- The pure pieces carry the tests — `dmTitle.test.ts`, `selfChatTitle.test.ts`,
  `dmInviteState.test.ts` (the whole state machine), `membership.test.ts`, `resolveChannelTitle.test.ts`,
  `channelStereoPolicy.test.ts`, `useDmPeer(s).test.ts`, `usePeerCloudNames.test.ts`, `dmPeer.test.ts`,
  `useDmInviteState.test.ts`,
  `nick.test.ts`, `useMessageJump.test.ts` (the join-window abandon) — plus
  `ChannelSettingsPage.test.tsx`, `PlaceChannelManagePage.test.tsx` (the DM-never-deletes case) and
  `JoinNickDialog.test.tsx` for the screens.
- Search resolves a DM peer's profile through `useSenderProfiles`, not `useDmPeers`: the latter takes
  a single `sid` and results span the places of the searched cloud. Peers ride along with the message
  authors so the page keeps one subscription. Their cloud-profile names come from the same
  `usePeerCloudNames` home uses.

```bash
npx jest --config apps/web/jest.config.js --runInBand --watchman=false apps/web/src/app/features/channels
```

## Further reading

- [chat-room.md](./chat-room.md) — the header, the intro and the composer these rules feed.
- [channel-settings.md](./channel-settings.md) — the name dialog, the member list and the leave row.
- [../invite/README.md](../invite/README.md) — issuing and accepting a relay 1:1 invite.
