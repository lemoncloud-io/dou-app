# home

**The main screen at `/` — the row of places in the cloud you are connected to, the rooms of the
place you have selected under three tabs, and the sheet that moves you between clouds.** It also owns
the header identity, the unread marks for everywhere you are not currently looking, and the two
creation entries that open a new place or group room.

This document covers the **overview and structure**. The four topics with enough detail to stand
alone are listed under [Documents](#documents).

## Purpose

Home assembles screens out of runtime data; it owns no transport and no cache. Data is read through
repository `observe*` streams, refreshed by registered sync targets, and written through repository
commands — all of it reached through `runtime` from `@chatic/runtime-react`.

```bash
grep -rn "features/home" --include='*.ts' --include='*.tsx' apps/web/src | grep -v node_modules
```

**Home does not own** the subscribe-a-cloud flow ([subscription](../subscription/README.md)), the
place profile form and settings hub ([place](../place/README.md)), the room and its settings
([channels](../channels/README.md)), or invite issuing and acceptance ([invite](../invite/README.md)).
What it owns of each is the entry point and nothing behind it.

## Design principles

1. **Assemble from the mobile design system (`@chatic/design-system-*-mobile`).** Header, avatars, badges, rows, sections and sheets come
   from the kit. A colour hex or an icon written directly into a home component is the violation; a
   missing primitive is added to the kit and then used.
2. **The host owns state.** Kit components hold no product state. Open dropdowns and the selected
   row are held by `HomePage` or by the list that renders them. A `CollapsibleSection` can keep its
   own open/closed fallback, but home has no folding section any more: the chat tab is held in a store
   outside the page — see [Folded sections](#folded-sections).
3. **One active place.** Selecting a place switches the backend active site and the Chat section
   follows it. Channels of several places are never fetched at once.
4. **Relay hides places, it does not disconnect them.** The relay has exactly one place and it is
   auto-selected, so the list would add nothing — only the **render** is skipped.
   `useActiveCloudPlaces`/`useSwitchPlace` still run, because the Chat section depends on `selectedPlaceId`
   and a relay home without it is an empty screen.
5. **A limit never removes a button.** `＋` entries stay visible at their cap and the attempt
   explains the refusal. "Why is this gone" is a worse question than "why can't I".
6. **Marks, not counts, for another cloud.** A cloud you are not looking at is represented by a
   presence mark, never a number. It is counted underneath, from the cache: a cloud off screen is kept
   current by its background socket within about a minute, and one past the background cap, or with no
   tokens yet, is as fresh as your last visit. The mark is true for the whole of that lag; a number
   would be briefly wrong in it — and the design draws a mark. Places are different: every place of
   the cloud you are in is on the same socket and current, and the place row's design draws each
   place's unread count on its chip.
7. **Rendering never fetches.** The channel list is a pure cache read. Freshness is a separate
   registration the surface mounts, so scrolling a row into view cannot make a request.

## Scope

**In** — the header and its profile dropdown; the cloud promo banner; the missing-profile banner; the
card that offers sign-in to move a cloud joined without sign-in to the account (`HomeCloudMoveCard`,
owned by [invite](../invite/cloud-invite-and-save.md)); a
cloud's place row (`PlaceChipRow`); the room list — one list under the tabs All / Groups / 1:1 (the
relay: one Chats tab) with the create ＋ at the end of the tab row — with its previews, unread
badges and each row's unread mentions and thread replies from the device's notification inbox; the rows' swipe actions (pin, mute, leave or delete); pull-to-refresh on
the body; the cloud-switcher sheet; the place counts and cloud unread marks; the three app-global
runners that home exports.

**Out** — search itself (the header button only navigates to `/search`), the subscribe and IAP flow
([subscription](../subscription/README.md)), the profile form ([place](../place/README.md)), invite
issuing and acceptance ([invite](../invite/README.md)), and `apps/desktop-web`'s own switcher, which
is a different structure in a different app.

## Structure

The arrow that does **not** exist: home never imports `features/subscription`. The add-cloud button
raises a request on a store, and the private router mounts the flow's own host to answer it. That
keeps a feature that owns payment dialogs out of the screen that merely offers them.

### Boot and mount points

Three components live in this feature but are mounted by `AppRuntime`, not by the page, so they keep
working on every route: `UnreadBadgeRunner` (the app-icon badge total), `CloudPushMarkRunner`
(cross-cloud push marks, foreground and native drain) and `CloudActivatedRunner` (the
`cloud.activated` unicast → toast and catalog invalidation). The observations they read sit beside
them: the active cloud's channels and joins in `ActiveCloudDataProvider`, and every other cloud's
count in `OtherCloudUnreadProvider`.

`CloudActivatedRunner` is pinned to the **relay** socket slot, not the active one. The unicast
targets a user and is delivered by the relay deployment, so subscribing on the active slot would
miss it exactly in the common case — sitting in cloud A while cloud B finishes provisioning.

That unicast is the only way an owner with the app open hears of it: the server sends one
notification and the delivery layer picks the transport, so a connected owner gets no push. The
runner does two independent things with it. The catalog invalidation always runs; it is what turns
the provisioning row into an active one. The banner renders only when its copy resolves — web i18n
is served remotely, so a client whose bundle predates the key would otherwise show the literal key
(the runner also skips it when the event names no cloud) — and the list still updates underneath.
A burst (an upgrade provisions several clouds) replaces one banner instead of stacking, via a fixed
toast id. The banner has no click action: it reaches an owner already in the app, where the switcher
shows the cloud as ready, whereas the push tap, which reaches an owner who was not, opens that
cloud's main screen. An unnamed cloud is announced by its id, as the push copy does.

### Files whose contents the name does not give away

- `components/ChannelEmptyState.tsx` — two readings of "no rooms here", `invited` and `owner`,
  because what the user can do about it differs.
- `components/PlaceLimitDialog.tsx` — the place cap, offered as two actions rather than described
  in a toast.
- `components/cloud-session/shared.ts` — `isProvisioning`, `getCloudDisplayName` and
  `sortCloudsForSwitcher`; there is no file per helper.
- `components/cloud-session/CloudUnreadBadge.tsx` — the unread mark all three switcher row types
  share, so they cannot drift apart.
- `hooks/useAddCloudFlow.tsx` — 22 lines that raise a request on a store. It renders nothing and
  checks no quota; both belong to the subscription flow's host.

An `invited` cache row for a cloud the signed-in account owns is hidden by `useInvitedClouds`, never
deleted: the owned-cloud reclaim reads it, and a guest who signs out gets back in through it
([invite](../invite/README.md)). An unmounted hook that purged those rows was removed for that reason.

## Usage

The private router mounts `HomeRoutes`; `AppRuntime` mounts the three runners. Those imports are the
only things outside home that reach into it:

```bash
grep -rn "features/home'\|'\.\./\.\./home'" --include='*.ts' --include='*.tsx' apps/web/src
```

## The two homes

**Relay** (`selectedCloudId === 'default'`). The header is `kind="no-cloud"`. **No place row is
rendered** — the relay has one place and it is auto-selected, so the list would add nothing; the slot
goes to `CloudPromoBanner`, which appears only while the account owns no cloud and has not dismissed
it within the last 24 hours, and gives way to the missing-profile banner
([place-profile](./place-profile.md#the-banner--a-missing-profile-on-home)) while that one shows.
Both give way to the card that offers linking a cloud joined without sign-in, so home shows one of the
three at a time.
The promo is **off by default**: it is not rendered at all until the relay cloud catalog has answered
once (`hasCloudCatalog`). Before that the catalog's `clouds` is an
empty stand-in that reads as "owns no cloud", so gating on it alone showed an owner the pitch on every
cold start and pulled it away a beat later; a failed first fetch keeps it off for the same reason —
no answer is not "no cloud". The owned-cloud flag is computed in `HomePage` and passed in; the banner
never reads the cloud query itself. `useClouds` refetches on every mount, so a component that both
subscribes to it and is mounted only while it is fetching feeds itself — mounting starts a refetch,
the host swaps the component out, the fetch settles, it mounts again, an endless shimmer. Invited
clouds do not count as owned, since the pitch is "make a cloud of your own". The 24-hour dismissal is
measured against the device clock and re-evaluated on render only, which is acceptable for a promo.
The three banners are not decided until what could hide them has answered: the promo waits for the
catalog, the invited clouds read (`useHomeCloudMoveCard`'s `ready`) and the missing-profile verdict
(`isSettled`); the profile banner waits for the last two. A banner decided that way is simply there when
home opens; only one that appears or is closed while home is on screen slides (`CollapsePresence`). The
cost is that on a cold start the promo appears only after the socket is verified and the profile read
answers, and not at all while the socket stays unverified, where before it showed and could be pulled
away a beat later.
Both banners (`CloudPromoBanner`, `PlaceProfileBanner`) take their horizontal gutter as padding on a
wrapper, never as a margin on the card: the card is full width, and a margin on a full-width box
overflows the page into a horizontal scroll. The Chat section still fills normally, because place selection happens
invisibly — and until that resolves, the section holds the loading state described under
[Switching](#switching), which on relay is the only thing in the body.

The labels are the **product** nouns, not the domain's. Both homes list the place's rooms in one
list under three tabs — `전체` / `All`, `그룹 대화` / `Groups`, `1:1 대화` / `1:1` — each with the
number of rooms it holds (withheld while the rooms are still arriving). All and 1:1 lead with the
notes-to-self room — a cloud's belongs to the account, the relay's is one of its place's rooms; see
[dm-and-self-chat.md](../channels/dm-and-self-chat.md). The relay has no group rooms, so its row has
one tab, `대화` / `Chats`, over every room (the tab store does not carry a cloud's tab over); its ＋
goes straight to the phone-number contact form for a 1:1 and offers no group entry; and its sent 1:1
invites wait above its rooms. The tab is
held in `useHomeChatTabStore`, in memory: coming back from a room lands on the tab that was left,
and a relaunch starts on All. An empty tab says only that its kind is empty; an empty All is the
place's own empty state (create a room, or rooms arrive by invitation). `채널` is what
`DomainChannel` and `ChannelRepository` are called in code and it stays there; the screen says the
word a user would.

**Cloud** (anything else). The header is `kind="cloud"`: a `CloudAvatar` built from the cloud's
initials, since `CloudView` carries no image field, beside the cloud name — the relay catalog's once it
has answered, the locally cached one until then. The exception is a rename made on this device: the
catalog can answer with the old name for about a second after a save, so `useUpdateCloudProfile` holds
the name (`utils/cloudNameHold`) while it saves and against any catalog read started within five seconds
of the save, however late that read answers. When the two names differ and no hold applies, `useCloudNameRepair` writes the catalog's
name into the cache, which corrects every other screen that reads the cached name, and logs
`cloud name diverged` only if they still differ after that.

On a cold start with neither a catalog nor a cached name, the header shows a loading placeholder rather than a nameless circle. A catalog that failed — typically a
boot after more than an hour away, when the relay signing credential has expired and the handshake
has not yet re-minted it — is read again once the relay socket is verified
(`useCloudCatalogRelayResync`, mounted once under `AppRuntime`), so the name fills in by itself
instead of waiting for the switcher sheet's open-time refetch. The rule is desktop-web's: one re-read
each time the socket verifies with a failure standing, and one when a read fails with the socket
already verified. A re-read that fails again waits for the next verification, a pull, or the sheet.
A cloud this browser entered through a device pairing is in neither the catalog nor the cache, so its
name comes from a third place: `PairedCloudNameRunner` (mounted under `AppRuntime`, in a browser tab as
well as the shells) reads it from the relay once per entry, after the cloud's socket and the relay are
verified, and keeps it beside the paired-cloud list (`runtime.session.usePairedCloudNames`). Until that
read succeeds — or if it fails, silently — the header names the cloud by the end of its id
(`pairing.cloud.unnamed`). Below the header the place row (`PlaceChipRow`) holds one chip per place
on a horizontally scrolling line — the current place filled navy and named, every other place folded
to its initial disc, each with its unread count — and, for an owner who may add one, a ＋ at its end.
Relay subscription rows (`stereo === 'place'`) are not places a member switches between: the row
leaves them out, and so does the place cap. Switching place hands the name over: the old chip folds while the new one unfolds and takes the
fill. The row then scrolls itself so the current chip sits fully inside its padding — at once when
the row first appears (a place far down the list is otherwise off-screen), and smoothly once the
unfold has finished on a later switch, since only then does the chip have its final width. With no
place selected, the no-place guidance (or the loading state) leads, and the account's notes-to-self
room still lists below it.

Switching a tab or a place plays the selection haptic (not on a tap of the one already open), as
does opening the find-me sheet; the chips ease their colours, fold and unfold their names, and sink
a little when pressed (under reduced motion the fold and the row's scroll snap instead), and the
tab's underline grows out from its centre.

Under the tabs, "나를 찾는 알림 n ›" / "Looking for you n" counts the unread mentions of me, replies to my
messages and reactions to them where the session is (`findMe`), and is not drawn at zero. It opens
the find-me sheet, which the notifications feature owns: home raises
`app/stores/useFindMeSheetRequest`, and the private shell mounts the sheet's host
([notifications](../notifications/README.md#screens)).

Each cloud row carries, beside its unread count, the unread mentions of me and the unread replies in
my threads in that room, counted from the device's notification inbox (`useNotificationStore`,
[notifications](../notifications/README.md)) for the selected cloud only.

**The profile menu** holds "Place settings" and, for the owner of the active cloud place who has
turned on the Lab experiment, "Invite to place". Both act on the session's place — there is no
per-row action on the place list. That
matters for the invite: the server files it under the site the session is on, so the entry is held
(disabled) while a place switch is moving the session, and hidden outright where the user can never
invite (the relay, a place they do not own, a guest) or has not opted in. The rule and the page behind it — the room invite's contact invite, bound to the place — belong to
[invite](../invite/place-invite.md).

**The tier** is read in the profile menu — FREE on the relay always, the account's tier on a cloud.
The header carries no tier pill: the home redesign (Figma `5953:30571`) draws only search and the
profile there, on both homes, and subscription is reached from MY. The tier is FREE or PRO: PRO when
the membership is valid **or** the catalog holds an active cloud. PRO is final the moment either
source says so, but FREE needs both to have answered, since either could still make it PRO. Until
then the tier is undecided and the menu holds a pulsing placeholder of the pill's size
(`SubscriptionBadgeSkeleton`) — not a guessed FREE that flips, and not an empty slot the pill later
pops into. A failed catalog fetch counts as answered here, so the tier
falls back to membership alone rather than pulsing forever.

The membership half reads the server's `isValid`, which [subscription](../subscription/README.md)
warns is not entitlement: it goes false during a scheduled cancellation while the paid period still
runs. So a subscriber who has scheduled a cancellation and has no active cloud reads FREE here. That
is a known gap, not an intended rule.

## Folded sections

Nothing on home folds any more: both homes draw a tab row over one list. `useHomeSections` and the
`ui.homeSectionsCollapsed` config key it reads are no longer used by home; the stored record may still
hold `places`, `channels` and `cloudDm` from the former sections, and nothing reads them. Removing the
hook and the key is a cleanup of its own.

## Switching

A place switch is also a channel load. `useHomeChannels` slices the already-loaded cloud-wide
observation by site id, so the moment the switch pre-applies the new id the slice is empty while
`isLoading` is already false. `HomePage` therefore folds the switch into the Chat section's loading
state (`isChannelSectionLoading`); without it the section flashed its empty state on the way into
every place. The same holds with no place selected yet: when none can be auto-selected the user is
guided to one, and while the choice is still unresolved the section shows the loading state rather
than nothing, because a blank screen on a cold cloud reads as "this cloud is empty" exactly when it
is not. The relay draws no place row, so its loading state has no skeleton beside it.

Tapping a place chip calls `switchPlace(placeId)` → `switchSite`, which owns the optimistic apply, the
commit and the rollback. With no place active — right after a cloud switch — `useSwitchPlace`
auto-selects the first; with no place at all — once the list is actually known, see below — the
Chat section is replaced by an empty state.

**A stored selection whose place has been pruned falls back to the first place.** The selected
site id persists across launches (the native shell hands the session stores `localStorage`), so it
can outlive its place: one deleted or left while the app was closed keeps its cached row until the
next full list refresh prunes it, but nothing prunes the stored id. Left alone it kept the
auto-select off, and home rendered a place nobody is in — no selected row, an empty Chat section —
until the user tapped another.

`useSwitchPlace` treats "gone" as something it **observes**, not infers: the fallback fires only
once the selected id has been seen in the list and then dropped out of it while the selection stayed
put — what the prune looks like from the cache observer. Mere absence is deliberately not enough. A
flow that switches into a place this device has not cached yet (a push tap, an invite acceptance)
leaves a selection the list will not carry until the refresh brings the row, and reading
that as stale would switch the user straight back out. Three more guards: the fallback waits out any
site or cloud switch in flight anywhere (the global `useIsMutating` count, since the hook's own
`isSwitching` sees only its own mutation), it never runs on the relay (one place, auto-selected), and
it attempts once per stale id, because a rejected switch rolls the selection back to that id and
would otherwise retry on every settle. What it does not cover is a row that was never cached to
begin with — a cache wipe _and_ a deletion while the app was closed — which is left to the user's
tap, as before.

**A place that leaves the list for another reason** — the owner removed the user, or deleted it (the
list drops a row stamped `deletedAt`), or the owner deleted it from this device — goes through the
same fallback: the selected id was in the list and is not any more, so home switches to the first
place left. When none is left there is nothing to switch to: the selection is emptied with
`runtime.session.clearSiteSelection()`, which asks for no switch, and home shows the cloud with no
place (an empty place row, the no-place empty state and the cloud's notes to self). The same
seen-then-gone rule guards it, so an empty list nobody has seen a selection in clears nothing. A user
who leaves a place themselves does not take this path: the leave ends on a notice that sends them to
DoU Home (see [place/README.md](../place/README.md#members-and-leaving)), and so does the notice for
a place its owner deleted.

`CloudSessionSheet` has three collapsible sections: the synthetic relay row (selecting it calls
`logoutCloudSession`), owned clouds with the active one pinned to the top, and invited clouds. Add-a-
cloud is a **footer**, so it survives collapsing. A row either enters its cloud or explains itself,
never both: its badge is `resolveCloudRowState` from `app/utils` — the same mapping cloud management
draws — and a row with no session to switch to (provisioning, failed, held) opens the cloud's hub
under `/mypage/cloud-manage` instead, where the state is explained, a failed cloud is set up again or
released, and a held cloud is released. A cloud scheduled to end at the next renewal still enters; it is usable until then. While
the sheet is open and any row is provisioning, a 30-second poll refetches and a ready cloud raises a
toast. The switcher is open to everyone, guests included — it is the way to reach DoU Home, see
invited clouds, or subscribe.

With `feature.auth.guestCloudSave` on, the sheet is titled "Clouds" and its sections become
"Default", "My clouds" and "Invited clouds", each kind head carrying its ⓘ; "Create a cloud" moves under the
whole list, the clouds approved through a pairing fold into Invited clouds with an "Only this one is linked" tag,
and clouds joined without signing in carry a tag and a "Link" button. The kinds, the per-sign-in rules and
the link flow are in [invite/cloud-invite-and-save.md](../invite/cloud-invite-and-save.md#saving).

The sheet's lists follow a few rules worth knowing before changing it:

- **The skeleton shows on the first load only** (`isPendingClouds && isFetchingClouds`). The sheet
  refetches on open and `useClouds` refetches on mount, so keying it off any fetch replaced the list
  on every refetch — and for an account with no cloud, the promo banner, which then never stopped
  shimmering.
- **Invited clouds are not in the relay catalog.** They live in the local cloud cache
  (`cloudType === 'invited'`) and are observed separately; owned clouds are the catalog minus those.
  An owned row is named as the header is (`resolveCloudName`): by the catalog, or by the cached name
  while a rename made on this device is held, so a just-renamed cloud shows at once.
- **Order is view-only**: the selected cloud first, then newest `createdAt` first, a cloud with no
  `createdAt` (an invited row, whose cache does not keep it) last. Polling and logic keep the
  unsorted list.
- **A row that explains itself shows one caption for every state that needs a look**; the badge says
  which state. The record's own `error` is a server-side provisioning trace that names internals, so
  it goes to the log and never to the row. A live row has no second line: the recovery email is cloud
  management's business, so the switcher neither shows nor asks for it.
- **The add-cloud pill is always there**, whatever number of clouds is owned, and lives in the owned
  section's footer so a collapse does not hide it. The cap is explained by the flow, not by hiding the
  button. Its trailing PRO pill is a fixed marker ("adding a cloud is a PRO feature"), not a readout
  of the viewer's membership, and is a plain badge rather than a button: a button inside a button is
  invalid HTML and would punch a hole in the pill's tap target.
- **Failures are logged once.** A failed cloud switch is already logged, and rolled back, by the
  session service, so the sheet adds no entry of its own (a second one would double the error count
  and the log flush it advances). Disconnecting is the exception: `logoutCloudSession` has no catch
  of its own, so the sheet records that failure.

A **guest** gets a fourth section, "Approved clouds", between owned and invited: the clouds this
browser entered through a device pairing (`runtime.session.usePairedCloudIds`, see
[pairing](../pairing/README.md#a-cloud-approval)). A guest's own catalog is empty, so without this list
those clouds would not appear anywhere. Its footer, "Add a cloud with another device", opens the code
screen; the section is shown while the device pairing flag is on or a paired cloud exists, and never to
an account (a relay pairing included — an account has its catalog). A paired row's name is a cached
cloud name if the browser has one, else the name read from inside the cloud
(`runtime.session.usePairedCloudNames`, the same source as the header); until that read has succeeded
it shows the end of the cloud id.

A switch refused over a revoked approval signs the browser out with a toast ("the approval was
revoked"): a 403 on a paired cloud (`forgetRefusedPairedCloud`), or `403 … pairing revoked` on any
other cloud (`runtime.session.isRefusedForEndedPairing`) — the relay holds the revoked grant against
the auth session and refuses even an invite the same session accepted there, until a new session
replaces it ([pairing](../pairing/README.md#a-cloud-approval)). Any other refused switch stays quiet,
as before.

An invited row is titled by its cloud name with the owner caption ("sunny's cloud", else "Invited
cloud") under it. An invite can carry no cloud name, and the cached row has none until `cloud.get`
fills it in after the first connect; until then the caption becomes the title and the second line
goes, so the row never prints the raw cloud id.

## Scrolling under the header

The header stays put; everything under it — the banners or the place row, then the chat tabs and the
rooms — is one scrolling body. It draws no scrollbar (the app's `scrollbar-hide` utility), so no bar
runs down the right edge of the list: neither the one a desktop shell or a Mac with a mouse keeps on
screen, nor the brief one a phone shows mid-scroll. Wheel, trackpad, touch and keyboard scrolling are
unchanged; there is no thumb to drag. As it scrolls:

- **The place row scrolls away and the chat tabs pin under the header.** The tabs are `sticky`, so a
  reader far down a long list can still change tab or start a room without scrolling back up.
- **They pin 8px high.** The inline tab row carries 8px of padding above its labels; pinned at the
  header's edge that padding read as a gap between the header and the tabs, so the row sticks at
  `top: -8px` and the padding slides under the header instead. The 8px top gap of the list is padding
  on the list's content, not on the scroller, for the same reason: a sticky row stops at the
  scroller's padding edge, which left a strip of rows showing above the pinned tabs.
- **One divider marks the edge content passes under.** While the place row slides beneath the
  header, the header draws a hairline along its bottom; once the tabs pin, the header's goes and the
  tabs' own underline is the divider. Never both, and nothing at the top of the list. The header's
  border is always there and only changes colour, so it never shifts the layout by a pixel.

The app's `useScrollChrome` works out both states — scrolled, and pinned — from the scroll event,
measuring a zero-height anchor just before the tabs (the pinned row itself no longer moves, so it
cannot be measured). A scroll restore fires a scroll event too, so a return part-way down lands with
the tabs already pinned. The tabs sit above the rows (`z-10`): each row is positioned
(`relative`), and a later positioned sibling paints over a sticky row that has no z-index.

## Pull to refresh

The scrolling body under the header is the kit's `PullToRefresh`: from the top of the list, a drag
down reveals a small disc holding the DoU character, and the disc fills from the bottom in the accent
colour as the pull goes on — a gauge. The character grows, straightens and takes on its colour with
the fill. The gauge fills in eight steps: each of the first seven crossed on the way down plays a
light `selection` tick, so a pull is felt filling up as a run of ticks, and the eighth is the fill.
Pulling back and down again ticks again, but a step only re-arms once the pull is 3px clear of its
boundary, so a finger resting on one does not buzz with every tremble. At 64px (after the pull's
resistance halves finger travel) the gauge is full, and **the refresh starts right there, finger
still down** — the phone gives the stronger `impact` tap and the character pops, see
[Haptics](#haptics). It does not wait for the release: a full gauge that still needed letting go
would put the strongest feedback a beat before the thing it announces. The cost is that past the
fill there is no backing out — pulling back does not cancel the refresh. Once a touch has filled the
gauge it makes no more ticks. While the refresh runs the character wobbles in the full disc; on
release the list settles into the indicator's slot, or straight back if the refresh already ended,
and the disc keeps its reading as it rides up rather than emptying on the way out.

It is touch-only — a mouse drag does nothing — and a pull that starts below the top, or moves
sideways or up first, is an ordinary scroll. The first 6px of travel decide which it is, since iOS
reports one-pixel moves and the first alone is jitter. A second finger, or the system taking the
touch, drops a pull that has not filled; one that has keeps its refresh.
The release is heard on the element the finger landed on, not on the list, so a skeleton row that
gives way to real rows mid-pull still lets the list go back.

A pull adds **no fetch of its own**. It asks, sooner, for what the screen would get anyway:

- `requestBackgroundRefresh()` — one pass of the global background sync, the same one that runs on
  the verified edge: place snapshot, channel delta (which carries the cloud 1:1s as well), my
  profile, profile delta (skipped with no place), sent relay invites (relay only, and never for a
  guest), and the relay self channel. That sync is mounted once under `AppRuntime`, not by home, so
  the request goes through a registered handler rather than a second copy of the hook. A pull made
  while an earlier one is still running joins it.
- `refetchClouds()` and `refetchMembership()` — the two queries behind the header's cloud name and
  the tier, which the background sync does not own. The catalog is asked only with a session,
  because its query is disabled without one and `refetch` does not honour that. For a guest
  account neither reaches the relay: both hooks answer a guest themselves (no owned clouds, no
  membership), so a guest's pull refreshes them without a request.

The indicator stays up until all three have settled, or 10 seconds at most, and every part is
best-effort: a failure ends the pull just as a success does, with whatever the cache already held
left in place. The cap is for a socket that is dead but not yet known to be — right after a return
from the background — where a request would otherwise hold the indicator for its full 30-second
timeout. It stops the waiting, not the work. On a socket that is
not verified, or mid-switch, the background pass sends nothing and settles at once — it would be
answered by the wrong session — so the indicator only covers the two queries there.

A pull re-reads lists; it does not re-read message history. Rows' previews follow from the chat
sync home already registers, which catches a row up whenever the channel delta moves its head.

## Room rows

- **Someone else's self chat is not synced.** After a guest signs in with a social account the uid
  changes while the list still holds the guest's rows for one render, and that row would register
  its own channel sync under the new identity. The server refuses `channel.get` for another user's
  self chat (`403 NOT ALLOWED - denied by policy`), and because the sync tag now belongs to the new
  account the sync manager's scope guard cannot catch it — the id side is the stale one. The row
  therefore registers no sync, does not prefetch the room on tap (the room bounces out of it), and
  offers no swipe actions. Rows the server did not attach an owner to are not treated this way; that
  would leave a good room silently unsynced.
- **The member-count pill follows the room's kind**, not the number alone: it is for groups only. A
  1:1 is always two and a self chat always one, and neither number says anything.
- **A count under a skeleton is withheld.** While the list is still loading its number is unknown, and
  "0" beside a skeleton would claim an answer that has not arrived.
- **Sections that are not a place's room list pass their own empty body.** The place list's empty
  state nudges toward creating a room or explains an invited place; neither sentence is true of a
  section that simply has no room yet.

## Room list motion

When a message moves a room up, the rows glide to their new places instead of jumping
(`hooks/useRoomListMotion.ts`, on the shared `useFlipList`: `base` duration, `emphasized` easing,
see the [motion doc](../../../../../libs/design-system/patterns/mobile/docs/components/motion.md)).
The list is placed at once, with no motion, when:

- **It has not settled.** For 800 ms after rooms first appear, and again whenever the place or the
  set of listed rooms changes (a tab switch, a room joined or left), nothing moves. The cache draws
  first and its answers can reshuffle the list a moment later, and on a tab switch the new tab's
  last messages arrive after its rooms do; that is a first draw, not news. The window is a timer,
  not "the server has answered": a cold start whose socket takes longer than that to catch up can
  still glide a room that got its message while the app was closed.
- **More than ten rooms change place at once**, as after a resync on reconnect. One room jumping to
  the top of three hundred is one change.
- **It is not on screen**: the page is hidden, the list has no box, or the rows are outside the
  viewport before and after.
- **Reduced motion is on.**

The unread count on a row (`components/ChannelUnreadBadge.tsx`) follows the same window: it pops in
with the `spring` curve when the first unread message arrives, gives a small spring pop when the
count goes up, and shrinks away (still showing its last number) when it reaches zero. Before the list
settles, and under reduced motion, it appears and disappears at once. Every badge motion is a
transform, so nothing around it moves while it plays; the space it takes is given back when its exit
ends. A second message during the pop-in lets the pop-in finish rather than cutting it short.

## Row swipe actions

Every room row in the room lists — the relay's list and a cloud's tabbed list — slides sideways to reveal actions
behind it — the kit's `SwipeActionRow`, which owns the gesture and nothing else.

| Swipe | Actions                                                                   |
| ----- | ------------------------------------------------------------------------- |
| Right | Pin or unpin                                                              |
| Left  | Notifications off or on, then Leave — or Delete, for a group room you own |

- **Leave or delete is decided per row** by `removalActionFor`, the rule the room's settings screen
  and the place's bulk remove already share: a 1:1 always leaves, even for the person who opened it,
  and a group deletes only for its owner (my join role — `isRoomOwner`, see
  [channel-settings.md](../channels/channel-settings.md#who-owns-the-room)). Both ask first, with the settings
  screen's own confirmation and copy — a 1:1 has its own wording — and neither runs until confirmed.
- **Notifications** write my join row's `notify` — `none` to mute, `all` to unmute — the field the
  room's settings level writes. Only "Off" reads as muted here, so a room set to "Mentions only" offers
  "Mute", and muting then unmuting it from the list sets it back to "All messages". The write is
  a state write, so the bell-off glyph is the answer at once: a write waiting on the socket shows
  nothing and goes out on reconnect, and only a refusal from the server speaks, as a toast. A room on
  "Mentions only" draws an @ glyph beside its name instead, since a mention still rings; a 1:1 stored
  as `mention` draws nothing, as it is delivered as all messages (`notifyLevelOf`).
- **Pin** is the place's client-side pin list (`usePinnedChannels`, scoped to cloud and place). A pin
  moves the row, often out from under the finger, so it is confirmed with a toast. A cloud's self
  chat leads the All and 1:1 tabs whatever is pinned, so a pin could not move it and its row has no right
  swipe — and with no left side either, it does not swipe at all. A pin an older build stored for it
  is not drawn, since nothing could take it off.
- **A self chat** in a place's list (relay) has a pin and no left side — its settings offer neither
  notifications nor an exit. Someone else's self chat, which is only ever a row left over from the
  previous account, has no actions at all. Sent-invite rows do not swipe.

One row is open at a time: `ChannelList` holds which. A tap on an open row's content, a scroll that
starts on it and a touch anywhere else all close it, and none of them also does what the tap would
otherwise have done — the row does not open its room, the button elsewhere is not pressed. A drag
that crosses the point where letting go opens a side gives a `selection` haptic.

Each action is a tinted circle with its label under it, drawn with the swipe glyphs
(`IconSwipePin`/`IconSwipeUnpin`, `IconSwipeBellOff`/`IconSwipeBell`, `IconSwipeLeave`, `IconSwipeDelete`): the glyph
and label show what the tap will do, so a pinned room offers the struck-through pin and "Unpin". Letting go
settles the row on a spring that starts at the finger's speed, so a quick flick opens or closes however short it
was ([lists-and-sections](../../../../../libs/design-system/patterns/mobile/docs/components/lists-and-sections.md#swipe-actions)).

**Leaving keeps the row in view.** Leave and Delete keep their row open behind the confirmation (`held`), so it is
plain which room is going; cancelling closes it. The repository drops the room from the cache before the server
answers, so `useDepartingRows` starts holding the row at its place as soon as the action is picked, not when the
leave succeeds. Once the server confirms, the row slides out to the left and then collapses, and the rows below
close up; the hook keeps drawing it until the collapse is done and lets go of it once the data no longer has it,
so a room joined again later is drawn normally. A failed leave closes the row and lets the data decide whether it
stays. Holds belong to one list (`sid` plus `listKey`, the chat tab), so switching tab or place drops them.

The gesture is touch-only, like the pull, and decides at the pull's own 6px (the kit shares the
constant): the pull claims a touch leaning down, the row one leaning sideways, and judged on the same
move those cannot both hold, so the two never share a touch. Before that point a sideways-leaning
move is already held back, so the WebView cannot start scrolling the list under a row that is about
to slide. There is no keyboard or screen-reader path to these actions on home: the same actions
stay in each room's settings.

## Haptics

The page cannot make a haptic itself — WebKit implements no `navigator.vibrate` — so home asks the
shell, through `haptics.play(kind)` in `app/bridge/haptics.ts`. The kinds name a feel, not a gesture:
`selection` for a row reaching its actions and for each step of the pull-to-refresh gauge, `impact`
for the gauge filling and the refresh starting.

Every haptic is a one-way post that the shell plays without replying, so a gesture never waits on a
round trip; a browser is never asked. The shell honours the device's own touch-feedback setting.

## When an invite lands

Home draws neither the accept screen nor the room it leads to. An accepted invite opens its room
from the layout, on whichever screen leaving the accept screen lands — see
[invite](../invite/README.md#leaving-the-accept-screen-and-opening-the-room). Home adds no
place-profile gate of its own: the cloud accept pipeline asks for the profile between the site switch
and the room ([invite](../invite/README.md#cloud-invites-the-profile-comes-after-the-place)), and an
invitee who leaves that form fills it in later.

## Documents

| File                                                 | What it covers                                                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [last-chat.md](./last-chat.md)                       | The message preview — text, deleted or attachment kind — the list order, and why the server's summary is unused |
| [unread-dot.md](./unread-dot.md)                     | The unread formula, the place and cloud marks, cross-cloud push resolution                                      |
| [place-channel-create.md](./place-channel-create.md) | Creating a place or a group room — gating, caps, the two overlays                                               |
| [place-profile.md](./place-profile.md)               | Header identity tiers, the setup nudge and the missing-profile banner, the branded place name                   |

## How to verify

```bash
npx nx typecheck web
npx nx test web
```

Traps that apply here:

- `web`'s **test** target is in the `.github/workflows/verify.yml` gate (since 2026-09-17) and is
  expected fully green — no failure baseline is tolerated any more. Read the workflow's exclusion
  list rather than this note if in doubt; it shrinks as projects are fixed off it.
- `typecheck` is in the gate and is expected clean. It pulls the design-system packages, so a kit change
  can turn this red without a line of `apps/web` changing.
- A single suite is faster than the whole target:
    ```bash
    npx jest --config apps/web/jest.config.js --rootDir apps/web ChannelList HomePage CloudSessionSheet
    ```
- Home's three runners are mounted under `AppRuntime`. A test that renders `HomePage` alone gets
  none of them, and a badge or mark assertion there will pass for the wrong reason.
