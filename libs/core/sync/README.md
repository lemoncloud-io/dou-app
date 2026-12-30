# @chatic/sync

**What keeps a cache current.** The SDK ships a sync engine: a scheduler that polls, listens for
push, catches up after a reconnect, and hands the results to per-domain plans. `SyncManager` is the orchestrator around it. It
decides **how many engines exist** (one per bound socket slot), **which engine runs a target** (the
one of the cloud the target belongs to), **how long a target lives** (ref counting, with a grace
window), and **what a plan does with a frame** (write it into its own cloud's partition).

A screen never touches any of that. It mounts a hook — `runtime.sync.useChatSync` and its two
siblings, which live in `@chatic/runtime` ([its sync doc](../../runtime/core/docs/sync/README.md)).
This package was cut out of @chatic/runtime as the layer above `@chatic/transport` (ADR-0253).

Beside it, `BackgroundReceiver` keeps the clouds the user is **not** looking at current — their room
lists, last messages and read positions — with one delta a minute each. That is a different job from
a target's, and it is described under [Background receive](#background-receive).

## Who imports it

`@chatic/runtime` and `@chatic/runtime-react`, whose `sync` facade group and registration hooks are built on it. **Apps do
not**: they register through `runtime.sync`. The barrel sells the refusal writers
(`recordRefusedChannel`, `clearRefusedChannel`) and the manager itself, which an app must not reach
around the hooks; the root eslint config closes the package to apps and every other lib.

Production code imports the barrel only. A test in @chatic/runtime may name a file —
`jest.mock('@chatic/sync/runtime', …)` — because a mock has to replace the file every importer
reaches, this package's own modules included. This package reads `@chatic/session` and
`@chatic/transport` the same way.

## Layout

```text
libs/core/sync/src/                        12 source files, 9 tests
├── SyncManager.ts          436 lines  the class — 10 public methods
├── plans.ts                285 lines  createSyncPlans — the five app-domain plans
├── BackgroundReceiver.ts   322 lines  the receive loop of every bound slot that is not the active one
├── backgroundDeltas.ts                subscribeBackgroundDeltas — who hears that a background delta came back
├── types.ts                           SyncWatchEntry · SyncTargetListing · SyncRegisterOptions · SyncRuntimeOptions · SyncManagerDeps · ISyncManager · BackgroundReceiverDeps · BackgroundReceiveRepositories · BackgroundReceiveTrigger · BackgroundDelta
├── constants.ts                       UNREGISTER_GRACE_MS · BACKGROUND_RECEIVE_INTERVAL_MS · BACKGROUND_RECEIVE_DEBOUNCE_MS · BACKGROUND_PLACE_REFRESH_MS
├── refusedChannels.ts                 what the server refused, for a room to read
├── roomFeed.ts                        fetchRoomFeed · prefetchRoomFeed — one chat.feed per room entry, 2s reuse
├── dataGraph.ts                       syncDataGraph — the scoped repository graphs, handed down by createRuntime()
├── runtime.ts                         getSyncManager — the one creation point · startBackgroundReceive · refreshBackgroundClouds
├── unrefTimer.ts                      keeps a pending timer from holding a Node process (and jest) open
└── index.ts                           the package barrel
```

`perSlotSync.test.ts` drives the real manager and the real plans over faked slots and a faked data
runtime; it is the one test that shows a target staying with its cloud end to end.
@chatic/runtime's `socket/sync/backgroundReceiveScenario.test.ts` does the same for background
receive, with the real socket manager and the real data manager on IndexedDB — it stays there because
the data manager does: a burst of pushes on a cloud off screen becomes one
delta written into that cloud's partition, entering it continues from the cursor the loop left, and
a delta asked for by name is announced once the rows an unread count reads are in that partition.

`runtime.ts` is a separate file from the transport's `socket/runtime.ts` for one reason: an edge
from the socket manager to sync closed a cycle that ran back through the data layer. Sync now sits in
a package above the transport, so the package graph refuses that edge, and
[`importCycleAbsence.test.ts`](../../runtime/core/src/importCycleAbsence.test.ts) walks this package for
cycles inside it.

## Responsibilities

`SyncManager` owns: one `createDeviceRuntime` per bound slot; starting each cloud's targets on its
slot's runtime; the ref-counted target registry and its grace window; retiring targets when the
account changes; and a domain-agnostic `updateLocalSnapshot` pass-through.

It does **not** own: token refresh, socket bootstrap, repository merge policy, or chat prime. It does
not watch the active slot either — nothing here depends on which slot is active. (The receive loops
below do watch it: whether a cloud is on screen is exactly what decides whether its loop runs.)

### Runtimes follow the slot, and so do targets

- **A runtime is per slot** (`subscribeSlotClients`). It owns that connection's connect-driven `device.save` and its keepAlive / reconnect / rotation controllers, so it has to live as long as the slot — not as long as the slot is _active_. An active-only runtime stopped the relay runtime the moment a cloud came up, so a relay reconnect produced a connection with no device linked: relay-pinned writes failed with `400 no device linked`, and the auth gate, which waits for `device.save:ok`, stopped relay re-authentication with them.
- **A target runs on the runtime of its own cloud's slot**, and only there. When that slot binds, the cloud's registered targets start on the new runtime; when it is torn down, they go down with it and their registry entries wait for the next slot of the same cloud. The active pointer moving changes nothing: a switch from A to B does not stop A's targets or start them on B.

Targets used to follow the active slot: on every active change the outgoing runtime stopped all its
targets and the whole registry was replayed onto the incoming one. That only worked while a target's
cloud and the active slot's cloud were the same thing, and the switch window — selection flipped,
old slot still active — needed a guard at every step to keep one cloud's targets off the other's
socket. Once a target names its cloud and runs on that cloud's slot, there is no window to guard.

A slot binding drops that cloud's **grace-period** entries (refs 0) instead of starting them.
Starting one would restart polling for a screen that has already left; leaving it in place is worse —
a re-registration would take the merge path, which does not start, so that target would never run on
the new runtime.

**Plans are built per runtime, never shared, and built for that slot's cloud.** Two schedulers can
be live at once and a plan instance holds snapshot state; `buildSyncPlans(slot)` gets the slot's key
so its plans know which cloud they write for.

## The shared contract

### The registry

`register(target, { cid })` increments a ref and returns a one-shot dispose. The shorthands take the
same options as a third argument — `registerJoin(id, intervalMs?, { cid })` and its siblings — and the
apps' own registrations name their cloud and build their ids from that cloud's uid
(`session.useUidInCloud(cid)`), so none of them lands on whichever cloud is selected when an effect
happens to run. There is **no public
`startSync`/`stopSync`** — `startTarget` and `stopTarget` are private, and the ref count is the only
thing that calls them. The key is `${cid}|${type}:${id}`, so two screens watching the same channel of
the same cloud share one target — and the same channel id in two clouds is two targets, with their own
ref counts and grace, because ids are unique only inside one cloud.

Each entry is tagged with the `cid` and `uid` it was registered under:

- **cid** — the cloud the target belongs to: the partition its plan writes into and the slot whose runtime runs it. A caller may name it; the default is the cloud the **session has selected** at registration, because that is the cloud whose rows the registering screen renders. It is fixed for the entry's life. A switch pre-applies the selection before the incoming slot is bound, so the home screen registers the incoming cloud's targets while the outgoing slot is still the active one — those targets simply wait for their own slot (or start at once, when that cloud already holds a background slot). That default is only right if a screen never renders one cloud's rows under another's selection, so the apps' list hooks hand out only the selected cloud's rows, filtered at render: the observer reset that swaps the list runs in an effect, one render after the selection moves, and in that render a row would register its id under the incoming cloud — whose background slot is already up to receive it. (Tagged with the active socket's cid instead, a cloud place once ran `place.get` on the relay, which answers `404 not found @doGet(sites/…)` since the relay has no such site.) A word that is not a cloud id (`'relay'`, `'cloud'`, empty) throws before anything is recorded.
- **uid** — when the caller names the cloud, the uid this account has **in that cloud** (`getUidInCloud(cid)`: the relay token's for the relay, otherwise the token that cloud's socket signs with, falling back to the identity recorded when it was issued), because every cloud gives the account its own uid. When the caller names none, the **session's** uid: such a caller built the target from the session — `join` ids used to be `<channel>@<session uid>` in the apps, which now name the cloud instead — and the two agree whenever the selected cloud is the committed one. In a switch window they do not (the session still has the outgoing cloud's uid), and the session tag is what retires that registration at the commit instead of letting its stale id outlive it. An account change **retires** the targets whose cloud no longer knows the account by that uid, rather than merely refusing to restart them. Guest-to-social promotion re-authenticates the _same_ socket, so no slot notification fires and nothing else notices; the running targets keep polling ids built from the guest's uid and the server answers each with `403 not allowed to read join`. Waiting for the hook to unmount is not enough either, because the grace below holds for 30 seconds. The retirement is immediate and bypasses the grace on purpose — the grace exists to survive a screen transition re-registering the _same_ target, and after an account change the ids are different ones. A target with a null uid is never started, and the mismatch warning is logged once per instance, because a poll-rate log is a flood.

Remembered channel refusals (`refusedChannels`) are cleared when the **session's** uid changes; what clears a single one is in
[Constraints](#constraints-worth-knowing). A
refusal is keyed by channel id alone, and ids repeat across clouds and accounts; the session uid
changes with both, so it is the one signal that covers them.

`UNREGISTER_GRACE_MS` is **30 seconds**. A screen transition unregisters the old screen's target and
registers the next one's milliseconds apart, and stopping immediately makes the scheduler discard the
target **and its snapshot** — so every re-registration cost one immediate poll plus one
"everything changed" cache write, because there was no snapshot to compare against. That is what a
2026-08 audit found behind 228 `save:channel` and 632 `save:join` writes. Re-registering inside the
window merges into the live target through the ordinary `register` path: no restart, no re-poll. The
window is wide enough for a room-to-home round trip and narrow enough that a left channel does not
poll in the background for long — and a target in grace keeps its idle backoff, so the residual cost
is a request or two.

### The five plans

`createSyncPlans(slot)` returns exactly five, in this order: `ChannelSyncPlan`, `PlaceSyncPlan`,
`ProfileSyncPlan`, `ChatSyncPlan`, `JoinSyncPlan`. Each callback writes through a repository —
`cacheWrite`, `cacheWriteMany`, `cacheDelete` — of the **slot's own cloud's scoped graph**
(`syncDataGraph.get().getScopedRepositories(cid)`), under that graph's context: that cloud, and the uid
this account has there. Not the selected cloud's graph: a frame from a slot is data of that slot's
cloud whatever the screen is showing. The graph is assembled in @chatic/runtime's `data/`, a package above
this one, so `createRuntime()` hands it down through [`dataGraph.ts`](./src/dataGraph.ts) rather than
sync importing `data/runtime` ([Layers](../../runtime/core/README.md#layers)). See
[runtime engine data doc](../../runtime/core/docs/engine/data.md#scoped-repository-graphs) for what a scoped
graph is.

**A failed cache write is logged, not retried here.** The sync library advances its own snapshot
before it calls a plan's callback and ignores what the callback returns, so a write that rejects
cannot be handed back to the plan for another try. `plans.ts` routes every one of those writes
through one helper that catches the rejection and logs it (`logger.error('SYNC', …)`) instead of
leaving an unhandled promise. Only a new chat message has a way back, through paths that already
exist: the next `chat.feed` refetch, and the open room's freshness check (desktop and web), which
refetches the newest page when the channel record's newest `chatNo` runs ahead of the cache. A failed edit or delete
of an older message, and a failed channel, place, profile or join write, stay stale until the server
changes that record again. There is no retry queue.

**`DeviceSyncPlan` is not one of them.** `createDeviceRuntime` injects its own and owns
`device.save`; these five ride along as `extraSyncPlans`.

`ChatSyncPlan` is the shape apart. It has `onApply` (a new-message delta, ascending) and `onUpdate`
(a change to a `chatNo` already resolved — `hidden: true` is a deletion, anything else an edit) and
deliberately **no `onRemove`**: chat history is kept. From sockets-lib 0.7.1 the plan also consumes
revision notices (`subType: 'edit'`): after a catch-up it re-reads the messages they point at and hands
each to `onUpdate` like any other change, so a device that reconnects gets the edits and deletes it
missed. The plan is typed by the server's `ChatView`, since its own message shape is a looser minimum
the mappers cannot take. No plan-level failure policy is set, so the library's classification applies:
a 404 or 403 drops the read, anything else is read again on the next catch-up. Every other plan spreads
`resetSnapshotOnConnected: false`, so a reconnect resumes from its baseline instead of refetching
everything.

**There is no cross-cloud frame guard any more.** Plans used to write into the selected partition
and drop any frame whose socket's cloud disagreed with it — during a switch, with the selection
flipped and the outgoing socket still attached, that kept the outgoing cloud's rows out of the
incoming cloud's partition, but it also lost them, and it only worked while targets ran on the active
slot alone. A plan now writes through its own slot's cloud's graph, so a frame and the partition it is
written into cannot disagree. What keeps that true is the graph itself: `DataManager.test.ts` pins
that a scoped graph is never the app graph and that its context names its own cloud.

The slot's cloud arrives as `createSyncPlans`'s argument rather than an import — `plans.ts` reading
@chatic/runtime's old `socket/runtime` is what closed the cycle this module was split to cut.

### `updateLocalSnapshot` is the bridge, and it is domain-agnostic

A registered target and a direct gateway call are two different things, and the word "sync" is used
for both:

|                               | Who triggers it              | What it is                                                                    |
| ----------------------------- | ---------------------------- | ----------------------------------------------------------------------------- |
| `register*` / a sync plan     | the scheduler, automatically | Poll, push and reconnect catch-up, maintained for as long as it is registered |
| a gateway's `.sync` / `.feed` | the app, explicitly          | One cursor-based delta or page                                                |

They do not connect on their own. A manual fetch updates the cache; it does **not** move the plan's
baseline, so the next `onConnected` or push catches up from zero and writes everything again.
`updateLocalSnapshot(target, snapshot)` is what closes that. `SyncManager` passes it straight
through to the runtime of the target's cloud slot — `updateLocalSnapshot(target, snapshot, { cid })`,
the selected cloud by default, a no-op while that slot is not bound. At run time it knows nothing
about the snapshot's shape.

Per domain the baseline is `{ tick }` for device, an `updatedAt`-shaped value for
channel / place / profile / join, and `{ id, lastNo, minNo, messages }` for chat.

Send the chat baseline whole; a caller that only knows the cursor sends `minNo: 0, messages: []`. The
scheduler stores what it is given as the snapshot, and the chat plan reads `messages` off it to append the
next message, to apply an edit or delete below the cursor and to fill a gap within the cap. With the
field missing, that read throws, the scheduler swallows the error, and the push is not written; the
change waits for some later read of the room. The type holds this: `SyncSnapshotOf` asks for the whole
`ChatSyncSnapshot` when the target is a chat, or may be one, and leaves the other domains `unknown`.

A chat baseline never moves the cursor back. A caller reads `lastNo` from the cache or from a page it
fetched, and a push the plan has already taken may not be written yet, so an older number can arrive
after a newer push. `keepChatCursorForward` in `plans.ts` remembers the highest number the plan resolved
per room and account and keeps the snapshot at or above it; a read that ends after the account changed
writes nothing. The next push is then still the next one, not a gap that costs a `channel.get` and a
`chat.feed`. Lowering the baseline is therefore no way to ask for a refetch; fetch the feed for that.

## Background receive

A cloud the user is not looking at still has a socket (every joined cloud keeps one), but nothing on
it would otherwise ask the server anything: its screens are not mounted, so no target is
registered, and the app's own background sync only polls the cloud on screen. Its cache would stop
at the moment the user left it — the room list, the last message of each room, the read positions
an unread count is computed from.

`BackgroundReceiver` gives **every bound slot that is not the active one** a loop: the background
clouds, and the relay while a cloud is on screen. The active slot's loop exists but does nothing; the
app keeps that cloud current.

### What a loop asks

One thing: `channel.sync` since its cursor, through **that cloud's scoped graph**
(`getScopedRepositories(cid)`). `channel.sync` spans the whole cloud, and each room in its answer
carries the room's last message, its latest `chatNo` and this account's `$join` — which is
everything a room list and an unread count need. The rows land in that cloud's partition, under the
uid the account has there, and so does the cursor.

Beside it, at most once every ten minutes and on its first delta, the loop re-reads the cloud's
place list (`user.mysite`): a room is listed under its place, so a list that never learned a new
place would hide that place's rooms. A failed place read is retried on the next delta. The ten minutes
are counted per user: when a guest's cloud is re-verified as its owner, the guest's empty list does not
delay the owner's.

Nothing else. Not `user.profile`, not the profile delta, not per-room targets, and not chat bodies —
a room is read when it is opened, and opening it makes its cloud the active one. The `chat.sync`
payload is the message itself, but applying it would mean running the chat plan for rooms no screen
has asked for.

### When

| Trigger                                           | Why                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The slot turns verified (a rising edge)           | a new connection, a reconnect, or a re-authentication — whatever arrived while it was down is still owed                                                                                                                                                                                          |
| Every 60 seconds while verified                   | the same minute the apps' own background sync polls the cloud on screen at                                                                                                                                                                                                                        |
| A `chat.sync` push on that slot, debounced 300 ms | the server announcing a message; a burst of them is one delta                                                                                                                                                                                                                                     |
| The slot stops being the active one               | after the 300 ms debounce, if it was never on screen since its slot bound and has not received for a full interval — the relay a cloud boots over, say; otherwise on the next tick. Debounced because the binder moves the pointer off a cloud and tears down a slot it does not keep in one pass |
| `refreshBackgroundClouds()`                       | the app's foreground signal: timers froze while the app was suspended, and pushes went nowhere                                                                                                                                                                                                    |
| `refreshBackgroundClouds(cid)`                    | the app heard of a message for that one cloud another way — a push — which its socket was not sent (see below). Debounced like a push, and it re-reads the place list too; the others are not asked                                                                                               |

One delta runs at a time per cloud. A trigger that lands while one is in flight asks for exactly one
more once it finishes, so a push that arrives mid-request is not lost and a storm of them is not a
storm of requests.

**The cost** is one `channel.sync` per background cloud per minute, plus at most one per burst of
pushes, plus a `user.mysite` every ten minutes — against the ping the socket already sends. With the
cap of five background clouds and the relay, the timer sends at most six a minute per device, plus
one for each cloud held outside the cap for a write in flight. At boot every one of them verifies at
once and asks for its delta and its place list together: up to a dozen requests in the first second.
A loop whose slot is rebuilt mid-request drops that request's result instead of racing the new
loop's.

`refreshBackgroundClouds` and `subscribeBackgroundDeltas` are the app-facing pieces. apps/web calls
the first from its foreground wake kick, beside `recoverSocketsOnResume`, inside the same throttle,
and with a cloud id when a push names a cloud off screen. desktop-web does neither yet: its own
background sync has no foreground trigger either, and a desktop window is not suspended the way a
WebView is.

### Hearing that a delta came back

`subscribeBackgroundDeltas(listener)` hears every background delta that was answered, as
`{ cid, requestedAt }`. It exists for one kind of consumer: something that learned of a message
before that cloud's cache did, and holds a mark only the cache can retire. apps/web's cross-cloud
push mark is that consumer — a push arrives, the mark goes on, the app asks that cloud now, and the
mark comes off with the first delta that can be relied on to carry the message.

`requestedAt` is when the answered request was **sent**, not when it came back, because that is the
only moment that answers "can this delta hold the message?": a request sent before the push landed
may have been answered without it. A request folded into one already in flight (see above) goes
out afterwards with its own time, so a kick is never answered by the earlier request's reply.

An announcement is made under the same condition as the cursor write — the loop still owns its slot
and the account in that cloud has not changed. A failed delta announces nothing.

A delta asked for by name (`'kick'`) also re-reads the cloud's place list, outside its ten-minute
turn, and is announced only once **both** have answered — a failed place read means no
announcement. The reason is the consumer: a list filters out rooms whose place it does not know,
so a message into a place the cache has not learned yet would be in storage and on no screen, and
the mark waiting on the announcement would come off with nothing to show for it. A kick folded into
a run already in flight, or into a pending push debounce, keeps its kind. The listener set
lives outside the receiver, so a subscriber keeps hearing across the connection controller restarting the
receiver, and a listener that throws is logged rather than reported as a failed delta.

### Handing a cloud over

The loop and the app read **the same cursor** — `channel-sync:<cid>` in that cloud's own partition.
So a switch onto a cloud whose loop has been running finds its rooms already cached and its cursor
already advanced; the app's first delta there asks for what changed since the loop's last answer, not
for the whole list. The loop stops the moment the pointer arrives. Leaving a cloud starts its loop,
and the clock for its first tick starts at the moment it left: the app kept it current until then.

At the moment of a switch the loop's last delta and the app's first one can overlap. Both write the
same rows idempotently; the worst case is that the older answer writes the cursor last and the next
delta repeats a few seconds of changes.

The cursor has to reach the right partition for any of this to hold. The local data sources are
shared by every graph and, left to themselves, fall back to the selected cloud — which is why
`SyncMetaRepository` hands its own graph's `cid`/`uid` down on every call. Before it did, a cursor
written through cloud A's graph while cloud B was on screen landed in B's partition, and entering A
found none.

**Guards.** A loop with no uid in its cloud asks nothing: there is no partition to write into. If the
account changes while a delta is on its way, the rows are written (under the context the request
captured) but the cursor is left alone, and the next delta asks again. A failed delta leaves the
cursor where it was and is logged once per failing streak — at one request a minute, a cloud that is
down would otherwise log forever.

### What the server has not confirmed

Two backend questions decide how current this can be, and neither is answered by the protocol types:

- whether `chat.sync` is sent to a member who is not looking at that room — without it, a
  background cloud learns of a message on the next tick, within a minute;
- whether `channel.sync` carries a `$join` that another device's read has moved — without it, an
  unread count shrinks only when that cloud is entered.

The loop is correct either way; what changes is how soon.

**Measured on the dev servers (2026-09-29), one account on two devices.** With the receiving device
on another cloud, messages sent into a room of the background cloud from the account's other
device produced **no** `chat.sync` on the background socket: the receive log shows only `verified`,
`interval` and `foreground` triggers, never `push`, and each message reached the cache on the next
60-second tick (about 40–45 seconds after it was sent). The same deltas carried the room's `$join`
moved by the sending device. So for the account's own other devices the answer to the first
question is no and to the second is yes. Whether another **member's** message is pushed to a
background socket was not measured — that needs a second account in the same cloud — and until it
is, a minute is the latency to plan for.

## Usage

### Registering outside React

The screens register through the hooks in @chatic/runtime-react, and an app registers outside them through
`runtime.sync.registerSyncTarget`, which goes through the engine to the manager's `register`. Inside the
runtime, `getSyncManager().register*` registers and returns the dispose:

```ts
const off = getSyncManager().registerChannel(channelId, undefined, { cid: 'cloud-a' });
const offA = getSyncManager().register({ type: 'channel', id: channelId }, { cid: 'cloud-a' });
// No cid: the cloud selected when this runs — only for a caller that cannot know its cloud.
off();
offA();
```

The manager's ten public methods are `register`, the six typed sugars
(`registerDevice`/`Channel`/`Chat`/`Place`/`Profile`/`Join`), `updateLocalSnapshot`, `listTargets` and
`destroy`.

### One fetch per room entry

The first page goes through `fetchRoomFeed(cid, channelId)` ([`roomFeed.ts`](./src/roomFeed.ts)), and so does
the warm room's refresh in the web. A caller that finds that room's fetch in flight, or one that
finished within the last two seconds, gets its result instead of sending the same request again. A
failed fetch is forgotten at once, so `retryPrime` sends a new one. A caller that has to know the page
is from now passes `fresh` and always sends: the web's refresh on a foreground return does, because a
fetch still in flight may have been sent before the app was suspended.

`fetchRoomFeed` answers with one page and follows nothing below it. A page may stop short of the cache,
because the server cut it or because the room moved on by more than a page. The page side of the runtime
follows it down, in `runtime.sync`'s own commands (`libs/runtime/core/src/api/sync/roomFeedFollow.ts`,
[runtime data docs](../../runtime/core/docs/data/README.md#a-newest-page-that-stops-above-the-cache)): on the
phone this module runs in the app's process, where a record of what is still missing would not reach the
screen.

That is what lets the fetch start before the room exists. `prefetchRoomFeed(cid, channelId)` is called
at the tap that opens a room. If that cloud's slot is already verified, it starts the fetch at once,
while the page transition runs and the room page mounts. It reads the cache alongside, only to record
in the trace whether the room was cold or warm. The read is issued first, so it still sees the cache
from before the fetch writes to it, but the fetch does not wait for it: in a browser run, awaiting the
read first sent the request with the route change (41–49ms after the tap) rather than at the tap
(0–1ms).

Before the request it registers the room's chat target and disposes it at once. A `chat.sync` push
reaches only registered targets, so a message sent between the fetch's answer and the room page's own
registration would otherwise be dropped. The dispose leaves the target in its 30-second grace, live,
and the room's registration joins it. From the home list the target is usually there already (home
registers every channel of the active place), but `prefetchRoomFeed` does not rely on its caller.

The prime then joins that fetch when it gets there. The two-second reuse covers a fetch that already
finished by then; without it, the room's own sync would send the same request a second time.
`prefetchRoomFeed` never rejects. When it did not start, or it failed, the room fetches as it always
did. It resolves with the fetch's result, or `null` when it did not start or failed: a page that mirrors
a runtime in another process marks the room's trace from that result, since the fetch ran where the
trace is not.

`fetchRoomFeed` is also where the `chat_room_sync` trace's fetch phases are marked: the fetch that
starts takes the room's trace if no fetch has, and a caller that joined marks nothing. The exception
is a new room entry no fetch has taken — a second tap on the same room while its first fetch is out.
It waits on that fetch too, so it takes the trace for it. A new entry is never answered by a fetch
that finished before it began; it sends its own.

## Constraints worth knowing

- **A stop is a deletion.** After two consecutive 403/404 answers the scheduler declares a target gone
  and calls the plan's `onStopped`, which every library plan implements by calling the `onRemove` we
  passed: that tombstones the cache row, and for the account's own `join` also clears that room's
  cached messages. A removed join, or one that says somebody left (`joined: 0` with a `joinedNo` or a `reason`), also takes that person out of the room's cached members
  (`user.forgetChannelMember`; a 1:1 keeps its peer). A removed join is also how a kick, or a leave made on another device, reaches this
  one. `plans.ts` wraps `onStopped` once for all plans and logs it (with `kind` and `goneStreak`) before
  the original runs, so if the removal throws or the app dies partway, the reason is already in the
  log; `gone` (the server said 403/404) and `transient` (anything else) are different bugs.
- **The channel plan restates the stop rule so a refusal can be seen on the first answer.** `onStopped`
  comes a poll interval after the first `gone`, by which time a screen has already shown a load failure
  for something that was a refusal. The plan supplies `decide`, records the channel in `refusedChannels`
  on the first `gone`, and returns the library's own verdict unchanged (stop at `gone` twice in a row,
  otherwise retry). Supplying `decide` replaces the library default, so the default is reproduced
  beside `stopAfter`. A plan-level policy also wins over a scheduler-level one: if a scheduler-level
  failure policy is ever added, the channel plan would silently ignore it. Only `gone` is recorded; a
  dead socket says nothing about membership. A refusal is cleared when the channel answers (a re-invite
  makes the room readable again) and on a session uid change. An answer whose roster leaves this account
  out does not clear it: the server still answers `channel.get` for a group somebody left, and clearing
  there would undo the `403` of `channel.sync-users` whenever the channel answered second. No roster, an
  empty one, or one at the server's cap of 100, which may be cut short, says nothing about membership, so
  it clears; a poll that answers first can therefore keep a full group left elsewhere open until the next list sync. A refusal also
  goes when a cloud's last watch of the channel is retired, after its grace or at a slot rebind: nobody is asking about the room any
  more, so a re-invite could not correct it, and the next visit would be turned away before it could ask.
  The snapshot array it publishes is
  the same instance until the set changes so it can serve as a `useSyncExternalStore` snapshot.
- **An answer that leaves this account out never adds a room.** The target of a room just left keeps polling for the 30-second
  grace, and the server goes on answering `channel.get` for it. The channel plan writes such an answer only over a row that is
  still cached (a room left on another device), so it cannot put the room back in the list. With no row it records
  the channel as refused instead, which is how a screen opened on such a room (a push tap) learns to say so and leave. The rosters that say nothing about
  membership (none, an empty one, one at the cap) are still written, so they can bring a room back until the next list sync.
- **An incoming delete is a write, not a removal.** `hidden: true` is what a delete is, matching what
  the user's own delete does: removing the row would let it return on the next sync and the screen
  would show the message as gone and then as a tombstone a second time. The same change can arrive
  twice or for a message outside the window, so the write is keyed on id and repeats are harmless.
- **Polling plans keep their snapshot across a reconnect.** The library default resets it, so the first
  poll after a reconnect counts as changed and `onUpdate` fires. A reconnect happens on every
  foreground return, and that cost one identical-data cache write per registered target, then a rate
  limit and a refetch chain. Session boundaries are still covered because `stopAllSync` clears snapshots
  with everything else.
- **A slot that gets a new runtime drops its grace-period targets instead of starting them.** Starting
  one would poll for a screen that already left, on a socket it never ran on; keeping it is worse,
  because a re-registration would take the merge path, which does not start, and the target would
  never run on the new runtime. Dropped, the re-registration creates and starts it afresh.
- **An untagged target is not a wildcard.** A target registered with no uid in its cloud is never
  treated as matching the live account: its ids were built from whatever the store held then, and
  replaying them onto a real session is the 403.
- **A receive run can outlive its loop.** When a slot is rebuilt or torn down mid-request the run
  checks that its loop is still the slot's current one; past that point it must neither ask again (the
  next request would share the new connection with the new loop's own) nor move the cursor. A cloud
  that was never on screen since its slot bound asks soon rather than at once, because the binder moves
  the pointer off a cloud and tears down a slot it does not keep in one pass, and a request sent in
  between would go out on a socket that is going away. Everything in a run, the synchronous lookups
  included, is inside the `try`: the run is fire-and-forget, so an escaped throw would become an
  unhandled rejection.
- **Delta announcements outlive the receiver.** `backgroundDeltas` is separate from the receiver
  because the connection host restarts the receiver on a remount while an app runner that subscribed
  once must keep hearing from whichever one is running. A listener that throws is caught there: it is
  the subscriber's bug and must not reach the delta.
- **The data graph is read on every call.** It is built lazily and installed at boot, so a captured
  instance could pin one that does not exist yet; an uninstalled graph is a loud failure naming the
  call that was skipped.

## What not to do

- **Do not call `createDeviceRuntime` outside this package.** One runtime per slot is the contract, and a second one means two schedulers polling the same targets.
- **Do not build a plan instance and share it between runtimes.** Plans hold snapshot state and relay and cloud can both be live.
- **Do not write a frame through `getRepositories()`.** That graph follows the selection; a plan's frame belongs to its slot's cloud.
- **Do not fetch through a gateway and skip `updateLocalSnapshot`.** The next reconnect will refetch everything you just fetched.
- **Do not put domain knowledge into `SyncManager`.** Chat prime lives in the chat hook precisely because it needs a chat policy and a repository; the manager stays domain-agnostic so a new domain is a plan, not a branch.
- **Do not remove the grace window** to make a test deterministic. Advance timers past it instead — the window is the fix for a measured write storm.
- **Do not import `@chatic/bridge-*`.** Lint refuses the packages, type-only imports included; `logger` comes from `@chatic/logger`. Deciding what to fetch after a reconnect is not a WebView concern, and this package has to be able to run in a runtime that has no bridge.
- **Do not read a page.** The package compiles without the DOM's types (`lib: ["es2022"]` in `tsconfig.lib.json`) and the root lint refuses the page's globals: sync runs in the native process too.

## Notes for implementers and tests

- `SyncManagerDeps` is an injection seam for every collaborator: `buildSyncPlans`, `getUid(cid)`, `getSessionUid`, `getCid`, `subscribeSession`, `createRuntime`, `buildTargetKey`, `runtimeOptions`. `SyncManager.test.ts` builds one over fakes rather than mocking the SDK.
- The grace window uses real timers, wrapped in `unrefTimer` so a pending stop cannot keep a Node process (or a jest run) alive.
- `getSyncManager()` is a lazy singleton over `getSocketManager()`, with no reset seam. Construct `new SyncManager(fakeManager, deps)` in a test.
- `SyncManager` subscribes to two things in its constructor — slot clients and the session signal — and each has a matching unsubscribe held for `destroy()`. A third subscription needs the same treatment.
- `@chatic/data-*` pulls the socket lib in, which reads `TextEncoder`/`TextDecoder` at import time; the shared jsdom environment in `tools/jest/` provides them (ADR-0371). `__mocks__/assetsMock.js` stubs `@chatic/assets` (image URLs no test asserts on); it is a recursive proxy so any key of its growing maps answers with a usable placeholder. `uuid` is ESM-only and is transformed.
- The uids and the selected cid are read per call and never captured. The whole job of those readers is to notice a change.

## Documents

| Doc                                   | Covers                                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [docs/plans/](./docs/plans/README.md) | What the SDK scheduler does under the plans — the two plan families, the triggers, and source-only behaviour |

## Further reading

- [docs/plans/](./docs/plans/README.md) — what the SDK scheduler underneath does, and the behaviours only its source shows
- [@chatic/runtime docs/sync/](../../runtime/core/docs/sync/README.md) — the registration hooks and chat prime a screen mounts
- [transport docs/socket/](../transport/docs/socket/README.md) — `subscribeSlotClients` and slot keys
- [runtime engine data doc](../../runtime/core/docs/engine/data.md) — the scoped repository graph every plan writes through
- [`libs/core/data`](../data/README.md) — the repositories every plan callback writes through

## Testing

```bash
npx jest --config libs/core/sync/jest.config.js
npx tsc -b libs/core/sync/tsconfig.json
```
