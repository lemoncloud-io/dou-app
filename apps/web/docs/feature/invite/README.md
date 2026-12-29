# invite — issuing a 1:1 invitation, and accepting one

**`apps/web/src/app/features/invite` owns both ends of a relay 1:1 invitation.** One person types a
phone number, the app issues a relay invite and hands the deeplink to the SMS composer;
the other person opens that link, proves the number is theirs, and lands in a DM room that did not
exist a moment earlier.

It also issues the **place invite**: a cloud place's owner brings someone into the place with no
room ([place-invite.md](./place-invite.md)). It is a Lab experiment, off until the owner turns it on.

The two ends share almost nothing but the code shape, so each has its own document. This one holds
what both obey.

## Scope

**In**

- Issuing a relay invite (`invite.create`), handing the deeplink to SMS, and the waiting screen that
  watches for an acceptance.
- Retiring an invite: cancel, reject, reissue, and the local dismiss that hides a row the server
  will never clear.
- The `/invite/accept` route, which is the single destination for **every** invite link — relay and
  cloud alike.
- The relay acceptance orchestration: re-read, phone verification, place profile, accept, and the
  three-tier hunt for the room the accept creates, raced against the room's `join.sync` push.
- The place invite: the room invite's contact invite with no room, at `/invite/place/:placeId`, and
  the accept screen's `place` target kind.
- The cloud acceptance pipeline: the invite login, entering the cloud with its answer, caching the
  cloud and who accepted it, and the place, place-profile and room entry after it.
- Behind two flags, the phone step before a cloud invite is accepted, a sign-in card on home after entry,
  and saving clouds joined without sign-in to the account — [cloud-invite-and-save.md](./cloud-invite-and-save.md).

**Out**

- **Group-room "add a friend"**, which uses a different packet (`user.invite`) and is bound to a
  channel — [channels](../channels/README.md).
- **Issuing a cloud invitation**, apart from the place invite's page and target card. Accepting
  one is in scope — `/invite/accept` routes it to `CloudInviteAccept`, and its pipeline is
  [below](#accepting-a-cloud-invite).
- **Phone verification and country-aware number input.** The issue form and the accept flow both
  mount screens they do not own — [auth](../auth/README.md).
- **The 1:1 room itself**, including the "they left" footer that starts a re-invite —
  [channels](../channels/README.md).
- **The home list row** an in-flight invite renders as — [home](../home/README.md).
- **Where an invite row is stored and how it is read** — `invite.list` is cache-first, and the cache
  contract, including the `dismissedAt` field this feature writes, belongs to
  [`@chatic/data-*`](../../../../../libs/core/data/docs/repositories/README.md).

## Design rules

1. **An invite code is a credential.** It never reaches a log line, a query key, `localStorage`, or a
   route parameter. Routes are keyed by `invite.id`; the full `invt:<id>:<code>` is composed in the
   scope of the call that needs it (`composeInviteCode`) and discarded.
2. **Branch on the server's `state` and error code, never on message text.** The state union is five
   values — `pending`, `accepted`, `canceled`, `rejected`, `expired` — and a status comes from
   `getSocketErrorCode`. Substring matching on an error message is how a copy change becomes a
   routing bug.
3. **The same status means different things at different stages.** `resolveNotice(status, stage)`
   takes the stage for exactly this reason: a `400` reading an invite is a malformed code, a `400`
   accepting one is an expiry; a `409` accepting is "someone got there first", a `409` rejecting is
   "you already accepted it elsewhere".
4. **Final actions are idempotent, so the call succeeding is the verdict** — not the `state` that
   comes back. Cancel racing a reject returns `rejected`, and the old link is dead either way.
5. **Render the server's clock, never a hardcoded lifetime.** The countdown reads `expiredAt`. The
   app asks for `expiresDays: 1` when it creates an invite, but that number appears in no copy: if
   the server answers with something else, the screen follows the server.
6. **Gates render instead of the form, never on top of it.** An unmet precondition never leaves a
   submittable form underneath a dialog, not even for a frame.

`accept/types.ts` is the file whose name hides its importance: `parseInviteDeeplink`, `isInviteEntry`
and `isRelayInvite` decide whether a query string is an invitation at all and which lane it belongs
to. There is no `flags.ts` — the feature-flag file that once gated the unbuilt halves of this flow is
gone, along with every branch it protected.

## Every link ends at one route

Share links (`/s?code=…`), the landing page and the native converter all funnel into
`/?provider=invite&…`, and that address will keep arriving forever — it is baked into every
installed app build, and no store release changes it. `InviteEntryGate` catches it at the root of
**both** route sets and redirects to `/invite/accept` before home renders, so someone arriving on an
invitation never pays for the place list, channel list, unread aggregation and membership lookup
they are about to navigate away from. During first run, onboarding keeps the query instead.

**The absence of a backend address is itself the relay signal.** A relay link carries no address
because the relay server needs none, so `buildInviteEntryParams` detects that and always emits an
explicit `relay=1`. Everything downstream gates on the marker and never has to infer relay from a
missing `_backend`; `InviteAcceptPage` branches on it and does nothing else.

Two link formats reach that conversion, and they have two functions on purpose. `/s?code=…` spreads
the target across params: a cloud link carries `code` plus either `api` and `stage` (composed into
`https://<api>.execute-api.ap-northeast-2.amazonaws.com/<stage>`) or a ready-made `backend`, and a
half-specified address is an error. `/i?t=<token>` carries one opaque token with an explicit relay
flag inside it. They are not merged because the `/s` rule applied to a `/i` payload would read a cloud
invite that arrived without coordinates as "no address, so relay" and send it to the relay server;
in `/i` such a link is passed on unmarked and never guessed as relay. Both emit the same params for
the same invite, which `inviteEntryParity.test.ts` pins, so everything downstream sees one shape. Both
also carry through whatever they did not consume (`utm_*`, `ref`) so campaign attribution survives
the hop, and the debug panel's link converter calls both, picking by path as the routes do, so it
cannot drift from either.

Detection downstream is by presence, not value: emitters send `relay=1`, but a hand-typed bare
`&relay` parses to an empty string and still counts. `isInviteEntry` wants `provider=invite`, a
`code`, and either `_backend` or the relay marker; `isRelayInvite` is that plus the marker. Both
kinds share the `invt:<id>:<code>` shape, so the marker is the only discriminator available up
front, and a link that loses it on the way through the landing page or the native layer degrades to
the cloud lane rather than failing. A visit to `/invite/accept` with no usable invite goes to the
root, and the page calls no data hooks of its own, so a relay link never fires the cloud lookup.

`/invite/accept` is registered in `commonRoutes`, so it renders in both auth states and sits outside
`UnifiedLayout`. Both halves matter. An invite deeplink routinely lands before the background guest
login finishes, and a private path would fall to the `*` catch-all and take the query string with
it. No shell means no home data hooks and no bottom nav — but it also means the page mounts
`useBackHandler` itself, since that normally arrives with the layout.

The sender's screens are ordinary private routes: the issue form (`/invite/contact`, which route
state also puts into re-invite mode), the waiting screen (`/invite/:inviteId/waiting`), and the place
invite with its link screen (`/invite/place/:placeId`, `…/link`).

## Accepting a cloud invite

With `feature.auth.inviteAcceptPhoneVerify` on, the invitee proves the invited number before this
pipeline runs, and the invite login carries the accept token that proof earns; see
[cloud-invite-and-save.md](./cloud-invite-and-save.md). What follows is the pipeline either way.

`useInviteAccept` runs one pipeline, in order: log in with the code (`runtime.session.useInviteFlow`),
enter the cloud, cache it, enter the place, ask for a place profile if there is none, leave for the
room. Each step no-ops when the invite carries no id for it, and a failure is named by the step it
happened in. The profile step and how the place is found are in
[§ Cloud invites](#cloud-invites-the-profile-comes-after-the-place).

**An invited cloud is entered per device, whatever the relay user is.** The invite login sends the
`delegatorId` — the device user registered on first launch, which a sign-in does not replace — and
answers with **the invitee's own cloud token**. That answer is what the cloud is entered with, so a
guest and an account the guest has since signed in to land on the same invitee. The screen never holds
it: `runInviteFlow` keeps the answer in the runtime and hands back a handle (`InviteLogin`), and
`switchCloud(cloudId, { inviteLogin: { handle, backend, wss } })` enters with the answer the handle
stands for. The runtime forgets the answer once the cloud is entered; a switch that failed on the
network is retried with the same handle and enters with the same answer. A handle the runtime does not
hold is refused (`INVITE_LOGIN_UNKNOWN`), never entered the ordinary way. The accept forgets the answer
(`runtime.session.forgetInviteLogin`) when it will not enter with it: an owner opening their own invite,
an invite without a cloud, an accept that failed. Re-issuing through `delegate-cloud` cannot stand in for it, and until
2026-10 it did. That call answers for the relay user as it is now, and two server rules, measured
against production, made that the wrong user:

- after a sign-in the relay user is the account, not the device user the invite was bound to;
- `delegate-cloud` into a cloud the relay user has never been in does not fail — it mints an **empty
  user**, a member of nothing, and the invite login cannot attach its member to a relay user that
  already has one.

Either way the session entered the cloud as a user with no rooms, and every room it was invited to
answered `403 not a member of channel`. What the pipeline keeps around that entry:

- **Entered before it is cached.** Caching lists the cloud, and the background sockets prepare a
  socket for every listed cloud by re-issuing it. A committed cloud is left out of that list, so
  nothing re-issues it under the entry.
- **An invite into the cloud already selected is still entered** — the user the session holds there
  may not be the invitee. The answer replaces that cloud's token rather than merging into it, and a
  background socket already up for the cloud is re-registered with it. **That entry also drops the
  selected place.** The answer is signed for the cloud's default place, so the socket lands there;
  a kept selection would still name the place the session just left, the place step would no-op as
  "already there", and the profile check and save would run against the default place — asking a
  member who already has a profile for one, then failing the save because the server wrote it to
  the default place.
- **Who accepted is written on the cached cloud** as `acceptedBy`, the `delegatorId` of every device
  user that accepted it here, and **`useInvitedClouds` leaves out a row other device users
  accepted.** The list keeps a row that records either of the session's two ids: the `delegatorId`
  the accept wrote, or `runtime.data.getAcceptorId()` (the relay uid), which a row rebuilt from a
  push is recorded under. For a guest the two are one id. A signed-in account keeps the device
  guest's `delegatorId` while its relay uid is the account's own, so matching the relay uid alone
  would miss every cloud the account accepted while signed in. The phone app runs this same page.
  Inside a shell the cloud cache is one partition per device, not per user, and a listed
  cloud is one the background sockets delegate into, minting the empty user above. In a plain browser
  tab the cache lives in the tab's `sessionStorage` and ends with the tab, so another tab's guest
  never reaches it; the filter is rarely load-bearing there but stays, because logout does not clear
  the tab's rows. A row with no `acceptedBy` was written before the field existed; it cannot be attributed and is kept
  (desktop-web, which now writes the field, treats such a row strictly and lists it for nobody), because invited clouds have no server
  list to refill from. A browser tab imports such a row from IndexedDB only if its session holds a uid
  in that cloud.
- **An invite into a cloud the account owns is entered as the owner.** The owner opening their own
  invite link still binds the device's guest as a member on the server, but the device keeps one
  token per cloud, so entering with the invitee's answer would hold the owner's own cloud as that
  member from then on: every later entry, the sheet's owned row included, replays it. The pipeline
  checks the owned catalog as it is at entry — read through a ref, since an app opened cold by the
  link resolves its catalog while the invite login is in flight — and enters through the ordinary
  `delegate-cloud` switch instead, which answers an owner as the owner. The invited row is still
  cached; `useInvitedClouds` hides it. A catalog that has not resolved even by then, a device that
  already holds an invitee token, and a guest that accepted and later signed in to the owning account
  are all caught by `BackgroundCloudsRunner`, which hands the owned catalog to
  `runtime.connection.useReclaimOwnedClouds`: an owned cloud whose held token came from an invite
  login is re-issued as the owner, socket included (`libs/core/auth` docs/socket, "An owned cloud
  held as its invitee"). The runner also hands over the owned clouds still cached as invited
  (`useInvitedClouds().ownedAlsoInvitedIds`). A guest who used the cloud for a while had its invite
  token renewed through `delegate-cloud` as the guest before signing in, and that token no longer
  carries the invite mark. The cached invited row is one trace left, and the role the relay signed into the
  delegation token is the other, so a cloud with either is re-issued once per signed-in account. The row itself is kept, hidden, so the guest can get back in after a
  sign-out.
- **An answer that cannot be entered with** (no identity token, no endpoint) falls back to the
  ordinary re-issued switch. That one is relay-signed, and an app opened cold by the invite link has a
  stale relay credential for its first seconds, so a switch that gets no HTTP answer is retried
  three times over seven seconds.
- **Failures are named by the step they happened in, and by message.** `resolveInviteErrorKey` checks
  a timeout and a network error first, since either can occur in any step. During the invite lookup
  and login, `grace-timeout` is `alreadyUsed`, `400`/`404` is `expired`, and `401`/`403` is an
  authorization failure; a failure in any later step is "could not enter". On the cloud lane, server
  errors arrive as HTTP-200 bodies such as `"400 INVALID - …"`, so this is the one place rule 2
  (never message text) cannot hold, and it matches the status code as a substring.
- **Dialogs are few.** Only two failures are told apart, from the backend's messages: `expired`
  and `alreadyJoined` (a link whose grace period has passed). The room-deleted and invite-canceled
  copy exists but nothing triggers it, because the cloud lane has no error code for them, so they
  read as `generic`. A missing device credential (`missingDelegator`) is its own dialog whose action
  logs out and keeps the URL; it is not a dismissal to home.
- **Dismissal is blocked while accepting.** X, escape and the overlay do nothing in flight, since a
  mid-accept dismissal would strip the URL and swallow a later failure dialog.
- **Accept stays busy for the whole pipeline**, not only while a step's own call is in flight — the
  place lookup and the profile check included — so a second press cannot start a second pipeline.
- **Accept is not offered until the invite has been read.** The pipeline takes the cloud, the place
  and the room from the invite lookup (`hello/invite-code`), and the invite login does not need it. A
  press before the lookup answered — easy on a cold start from the link — used to log in, enter
  nothing, and leave the invitee on home outside the cloud with the invite already spent. So the
  screen holds the loading view until the lookup answers, a lookup that fails shows the notice
  dialog (400 or 404 is `expired`, anything else `generic`; so is a lookup that can never run), and the pipeline itself refuses to start
  without the invite.

`cloudInviteAccept.integration.test.tsx` runs this pipeline through the real hooks against a fake
server that follows the rules above: a fresh device user, a signed-in one, one whose background
socket delegated first, another device user's cached cloud, and the cold-start fallback.

## Cloud invites: the profile comes after the place

The place profile is asked for **between the place switch and the room** of the pipeline above, and
only once the session is in the invited place.

**Which place.** An invite is issued with nothing but a `channelId`. The server does answer a room
invite with the room's `siteId` and `site$` (checked against the dev server), but the published
invite view does not declare `siteId` — only the stored model does — so the pipeline does not rely
on it alone. It takes, in order: the invite's `siteId`, its place card (`site$.id`), then the room
itself — one cloud-wide `channel.sync` and the room's row from the cache (`sid`) — a cloud 1:1's
included, since it lives in the place it was opened in. When none of these names one, the invitee
enters without the switch or the profile step and a warning is logged; the step used to be skipped
silently whenever `siteId` was absent.

It cannot move earlier the way the relay lane's precondition does. The server stores a profile on
the site the session is on and ignores any site the request names, and before the accept the
invitee is not a member of the place, so the session cannot be there. Right after the switch is the
first moment the profile can be written, and the last before the invitee is seen in a room.

- **Skipped when a profile exists.** `isPlaceProfileAbsent` decides, and fails open: a read that
  fails lets the invitee in rather than holding them at the door.
- **Required, but not a trap.** The form has no way out until a save has failed once. A save shows
  a done step for 1.3 seconds and then enters the room by itself; its button enters without the wait.
  Skipped, leaving it continues into the room too.
- **The accept is already committed.** Someone who quits on the form is a member with no name in
  that place. This flow does not recover that state; the missing-profile prompts elsewhere do (home's
  banner, and the room-settings nudge).

## What the accept screen names

The relay lane, and the cloud lane with the phone-check flag off, fill `InviteAcceptScreen` through the
same rules, and change together: a rule applied to only one lane just moves the difference to the
invite-kind axis. With the flag on, the cloud lane fills `InviteConfirmScreen` instead, described in
[the phone-check flow](./cloud-invite-and-save.md#accepting): one summary card that names the cloud by
`cloudName` (the place name when it is missing), a card for a place invite too, and the time left in its
largest unit. The heading's name and the room name follow the rules below there as well. The backend attaches the names when the invite
is **looked up**, not when it is issued, so an older invite carries them and an inviter who renames
themselves is followed. A key is left out when there is nothing to say, and a blank value is read the same.

- **The heading's name is `inviter$.nick` and nothing else.** That is the inviter's nickname in the
  invited place (the relay's personal place for a relay invite). Trimmed; when it is missing or blank the
  screen shows the nameless line. The account name `inviter$.name` is never a fallback — for a
  number-derived account it is not a name a person recognises.
- **The room card follows the invite kind.** A place invite leads to no room, so there is no card. A
  group-room invite names the room (`channelName`); a relay 1:1 names the inviter (the same nickname as
  the heading). With no name the card keeps its caption ("Group chat" / "1:1 chat") and draws no name
  line — never "You", never an empty line. `resolveCloudInviteTargetKind` still decides the kind.
- **The place card goes through `resolvePlaceDisplayName`, with the context taken from the invite kind**,
  not from what is selected when the link opens. A relay invite is the relay's personal place and reads
  "DoU Home"; a cloud invite is never the default cloud, even when the invitee has the relay selected, so
  its place name is shown as it is. A cloud's own default place has no display name yet.
- **A used link is not an expired one.** The invite login refuses a link whose grace period has passed
  with a `400` whose message contains the expiry message. `resolveInviteErrorKey` checks for the grace
  message **first**, before its generic `400` check, and the dialog is "already joined". Checked the other
  way round it would silently stay "expired". The backend cannot tell who used the link, so someone the
  link was forwarded to sees the same dialog.
- **The countdown counts the server's `expiredAt` and nothing else.** The backend's default lifetime is 24
  hours for every kind of invite, and the app still asks a relay invite for one day explicitly, so a
  backend that predates that default is not relied on.

The names exist only on a backend that has taken the change. A cloud that has not shows the nameless
heading and a caption-only card, which is complete rather than broken; the app ships after the backend.

## Constraints on the accept surface

- **No `backdrop-filter` on the invite surface.** The glass look is a green bloom, a tint and
  translucent cards; blurring any of it only blurs a few wide gradients and was measured at about 1%
  per channel difference on the simulator. On an iOS device the blur made opening an invite flash
  black down the right edge, because WebKit sizes a freshly mounted backdrop layer on a later
  composite than the one that paints its box, and this screen mounts a full-viewport one twice in a
  row (the loading surface, then the invitation).
- **Names are free text, so the heading and place card break anywhere.** `break-keep` alone refuses
  to split a Korean run, which makes the whole run the element's minimum width and lets it outgrow its
  column. They pair it with `overflow-wrap: anywhere`.
- **The loading view wears the same surface.** It is the first thing an invited person sees of the
  app, so it shares the accept screen's surface instead of being a neutral spinner.
- **The phone-verify step is lazy.** The accept page is eager (the invitee's first screen) and is the
  only eager consumer of `libphonenumber-js`; importing the verify step statically put roughly 35 kB
  gzip of number metadata into the initial chunk. `verifying` is never the first phase, so the
  fetch happens off the cold path.

## Leaving the accept screen, and opening the room

**Both lanes leave the accept screen the same way**, whatever the outcome: by the stack's deeplink
rule (`useStackNavigate('deeplink', ROUTES.home)`), which rewinds onto the entry underneath. On a
cold start that is home, because the shell loads home before the link arrives. On a warm start it
is the screen the reader was on — My, place settings, a thread — except a room: the link itself
arrived by the push rule, which replaced the open room, so the rewind lands on whatever was under
it. Replacing the accept screen with home instead would stack a second home over the one the shell
loaded, and back from it would look like it did nothing.

An accepted invite that resolved its room also stashes the id in `stores/usePendingInviteChannel`.
`hooks/useOpenPendingInviteChannel`, mounted in `UnifiedLayout`, opens the room on whatever screen
the rewind lands on, and enters it by the stack's **push** rule — the one a push tap into a room
follows:

| Landed on                               | Result                                          |
| --------------------------------------- | ----------------------------------------------- |
| home, at the bottom (cold start)        | `[home, room]` — back returns to home           |
| a screen the reader chose (My, a place) | the room stacks over it, and back returns there |
| another channel's settings or thread    | that channel's screens are put away first       |

Where the opener lives is what makes this work:

- **In the layout, not on a screen.** The landing can be any private screen. An opener on one of
  them would miss the others, and the id would wait in the store until that screen next mounted —
  then open the room out of nowhere. It sits in `app/hooks` rather than this feature because the
  layout may not import a feature.
- **Outside the accept screen.** `/invite/accept` is a common route outside `UnifiedLayout`, so the
  opener first runs on the landing itself. Its check against the accept path is a guard, not what
  makes it wait. The one gap this leaves is a landing outside the layout, which nothing produces
  today: push and deeplink handling live in the layout, and `/s` and `/i` redirect with `replace`.

The id is kept in sessionStorage, not only in memory. The shell reloads the WebView when the OS
kills its web process — easy to cause while the reader is in another app reading an SMS code — and
after that the entries behind the accept screen belong to a document that is gone. The rewind is
then a full page load, which would take an in-memory id with it.

## The documents

| Document                                               | What it covers                                                                                                             |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| [relay-invite-sender.md](./relay-invite-sender.md)     | The issue form and its three gates, SMS hand-off, re-invite detection, the retire rules, the waiting screen, list rows     |
| [relay-invite-accept.md](./relay-invite-accept.md)     | The accept state machine, the notice mapping, the profile precondition, decline, and the room hunt with its push           |
| [place-invite.md](./place-invite.md)                   | The cloud place invite: the session-site rule and its gate, what the server does with no room, and what it leaves open     |
| [cloud-invite-and-save.md](./cloud-invite-and-save.md) | The cloud invite's phone step, a sign-in card on home after entry, the save screen and the merged cloud list, behind flags |

## Where the backend still has gaps

The lanes are shaped around these absences, so they are stated once here:

- **No notification reaches the inviter** when an invite is accepted, rejected or canceled. The
  sender learns by re-asking `invite.list` — a background cadence on home, thirty seconds on the
  waiting screen. That is why the sender lane polls at all.
- **`invite.accept` may answer without a `channelId`.** The room is created asynchronously, and when
  the field is filled is a backend question. Both lanes therefore degrade instead of assuming: the
  recipient's resolver (three tiers raced against the room push) and the sender's `useAcceptedChannelSync` both end in "the room is
  on its way, check home" rather than an error.
- **A cloud token renewal answers for the relay user, not the invitee.** The credential guard
  renews a lapsing cloud token by re-issuing it through `delegate-cloud`, which — as above — answers
  for the relay user as it is now. For an invited cloud entered by a signed-in device that is the
  account, which the server refuses (`has no permission on cloud`). The relay session's identity
  token is meant to name the device user it started from (`did`), and after a sign-in it is empty.
  Until a renewal can name the device user, an invited cloud entered after a sign-in lasts as long
  as the invite login's credential or the cloud socket's own refresh keeps it.

A third limit is structural rather than missing work: `invite.list` is asked with `limit: 100` and
`InviteListInput` has no cursor, so there is no real paging. An invite outside that window is
invisible to re-invite detection, the list rows and the waiting screen alike.

## How to verify

```bash
npx tsc -b apps/web/tsconfig.json
npx jest --config apps/web/jest.config.js --testPathPatterns "features/invite|useRelayInvites|useSentInviteLog|useAwaitInviteChannel"
```

Both lanes reach into `libs/core/data` for the invite repository and its cache, so a change to the row
shape wants `npx jest --config libs/core/data/jest.config.js --testPathPatterns "Invite"` as well.

What no suite covers: the SMS composer hand-off and the deeplink round trip, both of which need the
native shell. Confirm those on a device with two accounts — issue, receive the SMS, open the link,
verify, accept, and check that both sides land in the same room.
