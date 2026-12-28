# relay-invite-accept — the recipient's lane

Someone taps a link in an SMS. Several minutes later they are in a DM room with the person who sent
it, having proved a phone number and picked a name along the way. Everything between those two
moments is one hook, `useRelayInviteFlow`, and one screen that switches on its phase.

This is the relay half of `/invite/accept`. The route also carries cloud invitations, but that lane
is a different backend contract — REST, and a room that already exists — and it is described in
[README § Cloud invites](./README.md#cloud-invites-the-profile-comes-after-the-place). See [README](./README.md) for how a link reaches the route at all.

## Responsibilities

`RelayInviteAccept` holds no decisions — it is a list of `if (flow.phase === …)` returns. Every
judgement is in `useRelayInviteFlow`, which is why the phases below are the whole feature. The third
tier of the room hunt is the one piece outside the folder: `useAwaitInviteChannel` sits in
`apps/web/src/app/hooks/`, because the sender's waiting screen watches for a channel the same way
and neither lane owns it.

This lane decides **when it is safe to accept**, and what to show when it is not. It decides nothing
about how a phone number is proved, nothing about how a place profile is saved, and nothing about
what a DM room looks like once entered — all three are screens it mounts and hands control back
from.

## The shared contract

### Phases

`useRelayInviteFlow(code)` exposes a `phase`, an `invite`, a `notice`, a countdown, and the handlers
that move between them.

| Phase             | What is on screen                                                     |
| ----------------- | --------------------------------------------------------------------- |
| `loading`         | The entry `invite.get` is in flight                                   |
| `review`          | The accept screen: who invited you, what you are joining, a countdown |
| `declining`       | The decline-confirm dialog                                            |
| `submitting`      | Re-validating, and possibly accepting — the CTA spins                 |
| `verifying`       | `PhoneVerifyScreen`, on the same full-screen surface                  |
| `profiling`       | `PlaceProfileCreateDialog`, only when the place has no profile        |
| `awaitingChannel` | Accepted; hunting for the room that the accept created                |
| `notice`          | Terminal: a dialog explaining why this invitation is over             |
| `closed`          | Terminal: we navigated away                                           |

### Notices

Eight terminal notices, each keying its copy at `inviteAccept.dialog.${notice}`: `expired`,
`alreadyJoined`, `inviteCanceled`, `rejected`, `notFound`, `wrongNumber`, `taken`, `generic`.

Four arrive as a **state**, not an error — `expired`, `accepted`, `canceled` and `rejected` are
answers to a successful read, and both the entry read and every re-validation branch on them
identically. The rest come from `resolveNotice(status, stage)`:

| Status | Reading (`get`) | Accepting (`accept`) | Rejecting (`reject`) |
| ------ | --------------- | -------------------- | -------------------- |
| `404`  | `notFound`      | `notFound`           | `notFound`           |
| `409`  | `taken`         | `taken`              | `alreadyJoined`      |
| `400`  | `notFound`      | `expired`            | `notFound`           |
| `403`  | `notFound`      | `wrongNumber`        | `notFound`           |
| other  | `generic`       | `generic`            | `generic`            |

The stage parameter is the whole point. A `400` reading is a malformed code; a `400` accepting is
the invitation lapsing between the check and the accept. A `409` accepting means someone claimed it
first; a `409` rejecting cannot mean that — a relay 1:1 code is bound to one phone hash, so the only
party who could have accepted it is this same person on another device, already in the room. Telling
them "someone else got there first" would be false and would hide the one thing they need to know.

`generic` is the only notice offering a retry, because it is the only one that might not be true.

The four terminal states that arrive as a `state` slip past every catch in the hook, so they are
logged explicitly, at `warn` and not `error`: a lapsed or already-used invitation is an ordinary
ending, not a malfunction. They are recorded with the stage they were seen in (entry read or
re-validation).

### `advance()` re-validates, structurally

`review` is the only phase a user acts from, and both actions leave it through one function:
`decline()` opens the confirm, `accept()` calls `advance()`. `advance()` re-reads the invite, then
branches to `verifying`, `profiling`, `awaitingChannel`, `closed` or a terminal `notice` — and the
handlers for verification and the profile call `advance()` again rather than continuing on their own.

That loop is the contract: **`advance()` re-reads `invite.get` before it branches anywhere.**
Verification takes minutes, and in that window the inviter can cancel, the link can lapse, or the
recipient can decline from another device. Re-validation is not something a caller remembers to do;
it is the first decision the only path forward makes.

That is also why abandoning a step is safe. Backing out of verification returns to `review` without
accepting, and pressing accept again simply runs the chain from the top. The profile dialog has no
way back to `review`: its exit, once a save has failed, goes on into the accept, and once the accept
itself has failed, goes home (below).

### Wait for the relay handshake before the first read

`invite.get` is a relay-pinned packet, and an invite deeplink is the one entry that lands during
boot: guest login, relay token, connect, `device.save` and `auth.update` are all still running while
this flow mounts. Firing early fails with something `resolveNotice` cannot map — no relay slot
bound, `503 SOCKET NOT CONNECTED`, `401 UNAUTHORIZED` — and the reader gets a useless `generic`
dialog on a perfectly good invitation.

So both the entry read and `advance()` await `runtime.connection.waitUntilVerified(RELAY_SLOT, 10s)`
before the read. **Pinned to the relay slot, not the active one** (`waitUntilVerified` with no slot):
the active slot is the cloud whenever a cloud session is up, and would wave a relay request through mid-handshake. The wait is
best-effort — a timeout proceeds anyway, so a genuinely broken socket surfaces the server's own
error instead of being swallowed as a wait.

The page holds `InviteAcceptLoading` until `isAuthenticated`, for the same reason from the other
direction.

### A socket that closes under the request is retried once

The wait cannot catch a socket that is already dead but does not know it yet. The common case is an
SMS link that brings the iOS app back from the background. iOS dropped every socket while the
WebView was suspended, but the close is only delivered after the resume, so for that first moment
the relay slot still reads verified. The wait lets `invite.get` through, together with the app's own
resume refresh. The close then arrives and fails everything in flight with
`499 CLIENT CLOSED REQUEST - socket closed`. The relay is verified again about a second later.
Production logs show exactly this sequence on every entry that failed this way, and the reader got
the `generic` dialog for a socket that was already coming back.

So `invite.get` (entry and `advance()`) and `invite.accept` run through `retryAfterRelayReconnect`
(`accept/lib/`). On `499` — the socket closed with the request in flight — or `503` — sent while it
was down — it waits for the relay slot again with the same 10 s wait, then sends the request
**once** more. Unlike the first wait, this one is not best-effort: when it times out, the socket is
still gone, so the original failure is reported without sending again. Anything else, and a second
lost socket, goes to `resolveNotice` as before. A second failure means the socket did not come back,
and the reader's own retry is the better judge of when to try again. The retry is skipped when the
run is stale by the time the wait ends, and each retry logs a `warn` naming the stage. The cost is
on the path where the socket never comes back: that now reaches `generic` after two waits, up to
about 20 s, rather than one.

Retrying `invite.accept` cannot accept twice. The first attempt may have reached the server with
only its answer lost, and the server answers a second accept from the **same account** as
`accepted`: it checks for its own earlier accept before any expiry or terminal-state check, and asks
for the DM room again. Without the retry, that lost answer ended at `generic`. The reader's Try again
then re-read the invite as `accepted` and showed `alreadyJoined`, and they were sent home without
the room.

A `408` is not retried: it already waited 30 s for an answer, and it stays `generic`.

### Accepting from inside a cloud

A relay invite is accepted on relay. When the reader presses Accept while a cloud is open — a guest
who earlier accepted a cloud room invite, say — `advance` returns the session to relay
(`logoutCloudSession`) as soon as the re-read says the invite can still be accepted, the same move a
relay push tap makes. An invite that has lapsed or been canceled ends at its notice with the reader
still in the cloud. Leaving keeps the cloud's cached session and its background socket, so the cloud
stays in the switcher while that session lasts; after a `login` proof promotes the relay identity, a
re-issue for an invited cloud can be refused (see [README](./README.md#where-the-backend-still-has-gaps)).

Only Accept moves the session; opening the link, reading the invite and declining leave it where it
is. Once moved it stays moved: backing out of the verification step returns to `review`
on relay, not to the cloud the reader came from. The active server and the place are read when each
step runs, not off the last render, because the return has only just moved them.

Every later step depends on it. Inside the cloud, the profile precondition looked up the cloud place's
profile rather than the relay one, so it could wave through an invitee with no relay name; and the room
hunt's tier 3 watched the cloud's channel list for a relay room, timed out after 20 s and sent the
invitee home in the cloud with the room nowhere in sight. A return that fails is logged and the accept
goes on: `invite.get` and `invite.accept` are relay-pinned and work either way.

### Verification: `login` or `link`, and why it matters

`verifyMode` is `login` for a guest and `link` for someone who is already a main user but has no
phone number on the account. Sending `login` to the latter is refused by the server
(`@mode[login] is for device session`), and sending `link` to a guest cannot open a session.

**The role is the relay account's** (`useIsAccountGuest`, read off the relay token), not the active
session's (`useRuntimeProfile`). No relay account at all reads as a guest, so an unknown role starts at
`login`. The proof is `auth.link-account` on the relay slot and the invite is a
relay one, so the relay identity is the subject. The active token is the cloud's whenever a cloud is
open, and a guest who had accepted a cloud invite read there as that cloud's member: the flow chose
`link`, the relay server answered `403 main user only` to the code request, and the verify sheet
could only say "Failed to send the code".

Two corrections sit on top of that:

- **A server `403` beats the role read.** When the accept is refused because the server does not
  see a main user, the flow pins the proof to `login`. A token that has not caught up with the
  server can still disagree with it, so the server's answer is the truer one. Without this pin the
  flow re-derives `link` from a stale `isGuest: false` and the send `403`s again with no way out.
- **`link` refuses to start without `last4`.** A `link` confirm binds the number to the account
  **irreversibly** — the backend has no unlink and answers `type-linked` forever after. The server's
  own invite cross-check only exists on `login` (`link-account.ts` reads the code only in that
  mode), so on the `link` path `last4` is the sole thing that can catch a wrong number. With no
  `last4` there is nothing to check against, and the flow fails to `generic` rather than let an
  unverifiable number be written permanently.

Verification is a **one-shot** step. The server derives `needVerify` from whether this account owns
the invited number, so proving a _different_ number leaves it true. Without the guard the flow
bounces straight back and remounts the verify screen as a blank form with no error, forever; with
it, a second pass through `needVerify` ends at `wrongNumber`, which is the honest answer.

### The profile is a precondition, not a gate

The place profile is asked for **immediately before** `invite.accept`, and after the verification
branch. The order cannot be swapped: a device user has no site to write a profile to, and
verification is what promotes them.

That is the entire reason the step sits where it does. Put the profile _after_ the accept and
someone who force-quits in between is left, irreversibly, in a DM with no name. Here the profile save
and the accept are links in one `advance()` chain, and leaving the app breaks the chain.

**The accept does not wait for the done step.** `onProfileSaved` runs `advance()` as soon as the save
succeeds, with the phase left at `profiling` so the done step stays up. It resolves true once the
accept went through and the room is known — the hunt runs under the done step, not in
`awaitingChannel` — and `enterAcceptedRoom` opens that room when the dialog
says so: 1.3 seconds after the save, or at once from its button. The dialog sends one request at a
time and enters once, so the button and the timer cannot accept twice. A failure that may pass
(anything `resolveNotice` calls `generic`) sets `acceptFailed` and keeps the done step with an error;
its button sends the accept again, and X goes home. If the first accept had reached the server and only
its answer was lost, the re-read says `accepted`; the retry then asks for the accept again, which the
server answers the same way, instead of telling the invitee they had already joined. A refusal that a retry cannot change — expired,
taken, not found, wrong number — shows its notice as from anywhere else, and a `403` still goes to
verification.

**Required, but not a trap — the cloud invite's rule.** The dialog has no X until a save has failed
once (`dismissible` follows a failed `onSubmit`, tracked by the view). After that, X is
`skipProfile`: it records the skip (`profileSkippedRef`) and runs `advance()`, which lets the accept
through without a profile. If the server will not take the save, being held on a form that cannot
succeed is worse than entering without a name; the missing-profile prompts elsewhere (home's banner,
the room-settings nudge) pick the name up later. X used to return to `review` like an abandoned
verification, which left an invitee whose save kept failing with no way into the room. The skip
survives a later verification, unlike a saved profile: it records a decision, not a row the identity
swap could orphan.

Two rules keep the step from misfiring:

- **`isPlaceProfileAbsent` is awaited and fails open.** It answers true only when `nick` is missing
  _and_ `active === false`, because `profile.get-mine` is get-or-create and always answers — so
  `active: 0` is the server confirming an absence. A failed or ambiguous read proceeds to the
  accept. Blocking on the other side would turn a profile-lookup outage into an un-acceptable
  invitation, and the user's goal wins on the abnormal path. Reading a reactive hook instead of
  awaiting would be worse still: `null` there means both "loading" and "absent", and a one-frame
  false positive opens a create form with `initialNick=""` that overwrites a real profile.
- **No `sid` skips the step entirely.** `setMyProfile` asserts a site id, and nothing on this route
  establishes one — the relay sid is written only by an explicit place switch on home, and in a
  browser `storage` is `sessionStorage`, so an SMS link opened in a fresh tab has no sid even for a
  long-standing user. Running the step there would throw inside the dialog and leave the invitation
  permanently unacceptable. `useAwaitInviteChannel` defends the same way.
- **`profileSavedRef` stops it asking twice.** `profile.set` is not guaranteed to be visible to the
  next `get-mine`, so re-asking could bounce the user into the same form again.

### The validity card

`InviteExpiryCard` prints the time left on the link, the same card for a relay and a cloud invite. More
than ten minutes out it reads in words from the first unit that is not zero — `1일 2시간 5분 남음`,
`3시간 20분 남음`, `45분 남음` — and `useInviteCountdown` (`@chatic/design-system-components`) ticks it by the
minute (`tick: 'minuteUntilImminent'`).
The last ten minutes switch to a spaced clock counting by the second, `00 : 09 : 05 남음`, in red,
and an expired link stays on `00 : 00 : 00 남음` in red. The lifetime is the record's `expiredAt`:
links this app issues live 24 hours, and so does the server's own default, so the day unit shows only for a
link issued by an older server.

Three details keep the countdown from lying. Seconds round **up**, so `00 : 00 : 00` is reserved for a
link that has really expired and a live link with 400 ms left reads `00 : 00 : 01`. "Imminent" is
compared in milliseconds, not in floored minutes, since `totalMinutes <= 10` would also hold at
10:59, which shows now that the card counts by the second. And each tick is scheduled onto the instant
the displayed value next changes, not on a fixed interval, so a late timer cannot freeze the seconds
for two ticks and then jump by two; a minute tick never sleeps past the imminent edge, where the
second tick takes over. Nothing ticks after expiry, and a missing `expiredAt` hides the card.

### Declining

Decline is final and cannot be undone, so it takes a confirm dialog. `decline()` only moves to
`declining`; `confirmDecline()` sends `invite.reject`.

**The phase stays `declining` while the request is in flight** and `isRejecting` carries the
pending state into the dialog's own `isPending`. Moving to `submitting` instead would be wrong in a
visible way: `submitting` is shared with the accept path and has no dialog branch, so the confirm
would vanish and be replaced by the accept screen spinning — the reader taps decline and watches
something that looks like an acceptance.

Declining needs **no phone verification**. It works straight from the device-user state a deeplink
lands in. Reopening the same link afterwards ends at the `rejected` notice; the server remembers, so
nothing is written locally.

### Finding the room the accept created

The room is created asynchronously, so `invite.accept` may or may not answer with its id. Rather
than assume either way, `useResolveInviteChannel` reads what is in hand and only then falls back:

| Tier | Source                                              | Cost                           |
| ---- | --------------------------------------------------- | ------------------------------ |
| 1    | `channelId` on the accept response                  | None — the spinner never shows |
| 2    | `invite.get` probes at `[0, 1500]` ms               | Up to 1.5s                     |
| 3    | `useAwaitInviteChannel` — watch for a new `dm` row  | Up to 20s                      |
| push | the room's `join.sync`, raced against tiers 2 and 3 | About 1s after the accept      |

Tier 2 is **two probes on purpose**. Each delay is paid before its probe, so a third both postpones
the answer and postpones tier 3, which watches actual channel rows and is the more robust mechanism
— and it polls every 3 seconds on its own, covering what a `+4s` probe would have caught.

**The push is what usually answers.** On the dev server neither the accept nor any probe carried
`channelId`, so tiers 1 and 2 never resolved and every room came from tier 3's first pull, 1.75 s
after the accept. Tier 3 also needs an active place, and a relay link opened in a fresh browser tab
has none — it gave up at once and the invitee went home to wait. Meanwhile the relay socket pushes
`join.sync` for the inviter's join row in the new room about a second after the accept, carrying the
room's id. So while the tiers run, the resolver listens on the relay slot for that push and takes the
first one that is **the inviter's join to a room whose id names the inviter** — a 1:1 room's id is its
two members' ids joined by `@`, and the inviter may be joined to other rooms the reader shares. When
the push wins, the probes stop and tier 3 is never started; when it does not come, the tiers answer as
they always did. When the push wins while tier 3 is polling, tier 3 is stopped too (its `signal`).
When the tiers give up first — at once, with no active place — the push is still waited for until
`ROOM_PUSH_WAIT_MS` (5 s) from the start of the hunt, and a throw inside a tier counts as a room not
found, so the resolver keeps its never-rejects contract. The flow passes the inviter from its
re-read; with no inviter, nothing is watched.

Tier 3 observes the cloud-wide channel list (`sid: ''`) and matches a `dm` row by the shared place rule
(`isInPlaceList`), not by comparing `sid`. The relay keys a 1:1 by its pair and hands back the room the
same two people already had when they meet again, still stamped with the place of the session that
first opened it, so its `sid` need not be the reader's place — and the cache wakes only the observers of
the place a write files a row under, so an observer keyed by the active place would never see such a
row. A room this device had already cached is not a new row, so tier 3 does not name it; the flow then
ends on "the room is on its way", and the room is in the list, because no list in this app filters a
relay 1:1 by place.

Which way the room was found goes on the accept trace as `room` (`response`, `push`, `probe`,
`list`, `none`) — see [performance.md](../../observability/performance.md#invite_accept).

The resolver **never rejects**. Unresolved is `null`, which becomes "the room is on its way" and a
trip home; the accept is already on the server, so the next background sync brings the room. A tier-2
error is swallowed for the same reason — the accept succeeded, so a failed probe is not the reader's
problem.

The probe reads only `channelId` and deliberately ignores `state`. It runs after a successful
accept, so `state` is `accepted` — the very value the _entry_ read treats as "already joined".

When the room resolves, the flow hands it over with `setPendingChannel(id)`; when it does not, it
toasts that the room will appear in the list shortly. Either way it then leaves the accept screen by
the stack's deeplink rule, as every exit of both lanes does, and the layout opens a handed-over room
on whatever screen that lands on — see
[README](./README.md#leaving-the-accept-screen-and-opening-the-room).

## What not to do

- **Do not skip `advance()` and call `acceptInvite` directly.** The re-validation is the only thing
  standing between a several-minute verification and accepting an invitation that no longer exists.
- **Do not move the profile step after the accept.** That is precisely the failure it exists to
  prevent.
- **Do not offer the profile dialog's X before a save has failed**, and do not point it back at
  `review`. Before a failure the step is required; after one, X continues into the accept.
- **Do not make `isPlaceProfileAbsent` fail closed**, and do not read the reactive profile hook in
  its place.
- **Do not start a `link` verification without `last4`.** The binding cannot be undone.
- **Do not put `confirmDecline` into `submitting`.** There is no dialog branch there.
- **Do not route a packet through `retryAfterRelayReconnect` unless sending it twice is safe.** A
  `499` does not say whether the first attempt reached the server.
- **Do not parse error messages.** `getSocketErrorCode` plus the stage is the whole contract.
- **Do not let the notice dialog's own dismiss navigate during a retry** — `retry` reopens the entry
  read, and the dialog fires `onOpenChange(false)` on its way out.

## Notes for implementers and tests

- A generation counter (`runIdRef`) plus an `aliveRef` means a response that arrives after the flow
  moved on writes nothing. Every `await` in the hook is followed by an `isStale(run)` check; a new
  `await` needs one too.
- Latest values (gateways, navigation) are read through a `latest` ref so callback identity stays
  fixed across renders.
- `useResolveInviteChannel` exposes `probeDelaysMs` so tests can shrink the cadence, the same idiom
  as `awaitChannel`'s `timeoutMs` / `pollMs`. Neither should be exercised against real time.
- `PlaceProfileCreateDialog` pulls in `@chatic/runtime-react`, whose config barrel the jest transform
  cannot parse. Import it by file path rather than through a barrel, and stub it in consuming
  suites the way `PhoneVerifyScreen` is stubbed.
- A number-derived account's server display name is `*<last 4 digits>` — it has no other name. That is
  why the heading reads `inviter$.nick` (the inviter's nickname in their personal place) and never
  `inviter$.name`: an inviter with no nickname gets the nameless line, not a masked account name. The 1:1
  card reads the same nickname. See [What the accept screen names](./README.md#what-the-accept-screen-names).
- `channelDeleted` copy exists in the accept screen but nothing in the relay lane triggers it; the
  relay backend has no matching signal.

## Further reading

- [README](./README.md) — how a link reaches this route, and the rules both lanes share
- [relay-invite-sender.md](./relay-invite-sender.md) — the other end, including what the inviter
  sees when this flow declines
- [auth](../auth/README.md) — phone verification, and the cloud lane this route also carries
- [channels](../channels/README.md) — the DM room this flow ends in
- [`@chatic/data-*`](../../../../../libs/core/data/docs/repositories/README.md) — the invite and channel
  repositories behind every packet named here
