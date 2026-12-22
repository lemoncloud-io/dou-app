# notifications — where a tapped push lands

A push notification is assembled and drawn by the native shell. The web app's share begins the
moment someone taps it: take the path the shell hands over, put the session in the state that path
needs, and land the reader on the right screen without wrecking the back button.

**There is no `features/notifications/` folder.** This group documents code that lives in four
places, and the entry point is a bridge folder rather than a feature:

```text
apps/web/src/app/
├── bridge/navigation/          6 sources, 4 tests — the whole tap path
│   ├── pendingNavigationStore.ts    holds a pre-mount OnNavigate and replays it
│   ├── resolvePushNavigation.ts     pure: raw path → { target, cid, sid, chatId }
│   ├── resolveThreadTarget.ts       pure: notified (or searched) chat → thread route, or null
│   ├── usePushNavigate.ts           the primitive both entry points converge on
│   ├── useHandlePushNavigation.ts   native OnNavigate entry point
│   └── index.ts
├── hooks/useInAppPushMessage.tsx    foreground banner + tap → usePushNavigate
├── utils/resolveInAppPushRoute.ts   foreground payload → raw path, plus the field extractors
└── features/home/CloudActivatedRunner.tsx   the one notification that arrives over the socket
```

Device token registration is the other half of the story and has its own document —
[device-token](./device-token.md).

## Responsibilities

This group decides **where a push lands and in which session context**. It decides nothing about how
a push looks in the notification shade, nothing about whether a push is sent, and nothing about
badges.

**Out:**

- Banner assembly and delivery on the device, permission prompts, notification channels, and the
  deep-link plumbing on the native side — [apps/mobile](../../../mobile/README.md).
- Registering this install's token — [device-token](./device-token.md), and the policy behind it in
  [runtime engine push](../../../../libs/runtime/core/docs/engine/push.md).
- The cross-cloud unread dot a background push marks — [home](../feature/home/README.md).
- Per-device push mute, which is an account setting — [mypage](../feature/mypage/README.md).

## The shared contract

### One path, four fields

The shell sends `OnNavigate { path, replace? }`. `path` is a web route (but for a sub WebView page link, below), and the interesting part is
its query string. `resolvePushNavigation` splits it into four:

| Field    | Source                     | Why it is not part of the route                                                         |
| -------- | -------------------------- | --------------------------------------------------------------------------------------- |
| `target` | pathname + surviving query | What the router is actually given                                                       |
| `cid`    | `?cid=`                    | Session context — which cloud's repository holds this channel                           |
| `sid`    | `?sid=`                    | Session context — which site's token is needed                                          |
| `chatId` | `?chatId=`                 | A routing hint consumed **after** landing, not a route param (see the thread leg below) |

All three are stripped from `target`. They have to be: `navigateNormalized` compares the target
against the live location to avoid re-navigating, and a target still carrying context params would
make two taps on the same room look like two different destinations.

`replace` is logged and then ignored. History normalization supersedes it either way.

A newer shell also sends `perfTrace { id, syncId, startedAt, entry, coldStart }` when the navigation came
from a notification tap or an OS link. It is the `chat_room_open` trace the native side started at
the tap (only for a room target), and the handler adopts it, so the trace covers the handshake and
router gate the web waited behind — not the launch itself, which is the `boot` trace's. It has no
effect on routing. See
[observability/performance.md](../observability/performance.md#chat_room_open).

`OnNavigate` is an acked app event. `pendingNavigationStore` acknowledges it (`webClient.ackAppEvent`)
when it hands the message to the mounted handler, not when it arrives, so a page that dies while the
navigation waits for the router gets it again after the reload. A redelivered one (`redelivered: true`)
loses its `perfTrace` there, because the trace started before a whole reload. See
[`libs/bridge/README.md`](../../../../libs/bridge/README.md#acked-app-events).

Two shapes are accepted beyond the canonical one. `channel?channelId={id}` is normalized to
`/channels/{id}/room` — the context params are read _before_ that branch, because it rebuilds the
target from `channelId` alone and would otherwise drop them. Anything unparseable passes through
untouched rather than being dropped; an empty path goes to the root.

### Two entry points, one primitive

```mermaid
flowchart TD
    N["native tap / deep link<br/>OnNavigate"] --> S[pendingNavigationStore]
    S --> H[useHandlePushNavigation]
    F["foreground push<br/>OnReceiveNotification"] --> B[useInAppPushMessage]
    B -- "banner tap" --> R[resolveInAppPushRoute]
    R --> P
    H --> P[usePushNavigate]
    P -- "a sub WebView page link" --> SW2[openSubWebView]
    P -- "a /share link" --> SH[useShareSheetRequest.open]
    P --> RES[resolvePushNavigation]
    P --> SW["switch: relay return / cloud / site"]
    SW --> CL[useShareSheetRequest.close]
    CL --> NAV[navigateNormalized]
    NAV --> T["hopToThread, when chatId is present"]
```

`UnifiedLayout` mounts `useHandlePushNavigation()` and `useInAppPushMessage()`. Both need the router
tree — they rely on `useNavigate`.

**Two kinds of path are not routes.** A sub WebView page's app link reaches the web as its own path,
`/apps/<appId>?<query>`, which names an app rather than a page. `usePushNavigate` checks for it first
(`@chatic/mini-app-protocol`'s `readSubWebViewLinkPath`), resolves the id with `bridge/subWebViewApps.ts` for this
build's stage (through `bridge/subWebViewLink.ts`, which a tapped link in a chat message shares), and opens `<the app's origin>/?<query>` with `openSubWebView` — passing the id, which
the page's share link is built from — over whatever the router shows instead of navigating, so closing
it returns the user to where they were. The list there is static for now and asynchronous already, so
the server's list replaces it behind the same call; an id it does not know is logged and nothing opens.
**A page link opens in the app or not at all**: in an app whose handshake does not list
`OpenSubWebView` (or a plain browser), the link is logged and dropped, because `openSubWebView`'s
fallback there is the OS browser or a new tab.
An app built on the earlier mapping hands `/sub-webview?url=<page URL>` instead, which is opened as
given, without an id, and only for a page on a sub WebView origin: that path can arrive through the
app's custom scheme from any website. A refusal (`NOT_ALLOWED`, `ALREADY_OPEN`) is logged and the
screen stays. Being in `usePushNavigate`, the check covers an in-app banner as much as an OS tap.

**A share link opens a sheet, not a screen.** `/share?id=…` (with the share sheet's hints) hands its
query to `useShareSheetRequest`, which `ShareSheetHost` in the private shell shows over the current
screen; nothing is pushed onto the history and no switch is waited for. Every other landing closes an
open share sheet first, so a notification never opens its room under it. See
[`feature/share`](../feature/share/README.md).

**Everything routing-related goes in `usePushNavigate` and nowhere else.** That is the rule the
diagram exists to make visible: a branch added there applies to an OS tap and an in-app banner tap
at once, and a branch added anywhere else applies to one of them and quietly not the other.

### The switch must complete before the navigation

Channel data is read from the _active_ server's repository. Navigate first and the room page looks
for a channel the active repository has never heard of. So every transition is awaited, in this
order, and only then is the route changed:

```
wait for the socket handshake (10s ceiling)
  → recover an evicted invited cloud (native only)
  → logoutCloudSession()   if this is a relay push and a cloud is active
  → switchCloud(cid)       if the push names a different cloud
  → switchSite(sid)        if the push names a different site
  → navigateNormalized(target)
  → hopToThread(chatId)    if the push named a chat
```

A cloud/site switch re-issues tokens against the active server, so attempting one over a half-open
socket races the connection and rolls the selection back. Hence the handshake gate. If it times out,
the switch is skipped and the route is attempted anyway — **every failure path here is best-effort**,
because stranding someone on the screen they were already on is worse than landing them somewhere
that may not load. The one exception is the cloud-ready push, whose failed cloud switch stays put
([below](#the-cloud-ready-push-tap)).

`switchCloud` clears the selected site, which is the whole reason site comes second.

Overlapping pushes are dropped rather than queued. A rapid second event arriving while the first is
still awaiting a switch would interleave two switches and double-navigate, so an in-flight ref
processes one at a time.

### The relay sentinel

The backend marks a relay-origin push with the literal `cid` `'#'`. It names the relay — the server the
session layer calls `'default'` (`RELAY_CLOUD_ID`) — but it is a payload marker, not a cloud id. Each
push reader either branches on it (`usePushNavigate`) or translates it to `RELAY_CLOUD_ID` with
`pushCloudIdOf` (`resolvePushCloudId`, `InvitedCloudDurabilityRunner`), and none forwards it to a session
or relay API. Getting this wrong means calling `switchCloud('#')`, or `delegate-cloud` with `target: '#'`.

The sentinel and its translation live once, in `@chatic/data-*` (`RELAY_ORIGIN_CID`, `pushCloudIdOf`), and
apps/desktop-web reads its pushes through the same function. It is not renamed to `'default'` on the wire:
apps already shipped branch on `'#'`. Nor does the app adopt `'#'` as its id: `'default'` keys stored
caches and selections, and a `#` in a link's query would start the URL fragment.

Leaving a cloud for relay does not need a re-login: relay auth underpins the cloud session through
delegation-token exchange, so relay is still valid while a cloud is active and `logoutCloudSession()`
is enough to land back on it.

| Currently in | Push origin (`cid`) | What happens                                       |
| ------------ | ------------------- | -------------------------------------------------- |
| relay        | relay (`'#'`)       | Nothing to switch — navigate                       |
| relay        | cloud `c1`          | `switchCloud('c1')` → navigate                     |
| cloud `c1`   | cloud `c2`          | `switchCloud('c2')` → navigate                     |
| cloud `c1`   | relay (`'#'`)       | `logoutCloudSession()` → navigate, still signed in |
| anywhere     | no `cid`            | Nothing to switch — navigate                       |

The guard that makes row 1 and row 5 safe is structural rather than a special case:
`needsCloudSwitch` is `!!cid && !isRelayPush && cid !== selectedCloudId`, so `'#'` has no path to
`switchCloud` at all. The invited-cloud recovery step is narrowed the same way — `'#'` is not a cloud
to recover. So is the recovery a foreground push triggers on receipt (`InvitedCloudDurabilityRunner`):
it reads `'#'` as the relay and skips it, because `delegate-cloud` serves only real clouds and answers
`'#'` with a 404. That runner also issues one recovery per cloud at a time, so a burst of pushes from
one room asks the relay once.

"Is a cloud active" is read from `useGlobalSession().activeServer.kind`, not from
`selectedCloudId !== 'default'`. The former is committed session truth; the latter is a selection
that can be ahead of it.

A `sid` alongside `'#'` takes the ordinary `switchSite` branch afterwards. Whether relay pushes ever
carry one is unsettled in the payload spec, and no special handling is added for a case nobody has
observed.

### History: only a room is disposable

Repeated push taps used to stack `[home, roomA, roomB, …]`, so back walked through dead rooms
instead of leaving the chat. `navigateNormalized` has three rules:

1. **Already at the exact target** (pathname _and_ query) — skip. Re-navigating would remount the
   page and stack a duplicate entry for the same screen. The query has to participate: an invite
   deep link lands on `/` with its whole meaning in the query string, and a pathname-only comparison
   silently swallows it when the reader is already at home.
2. **Leaving a channel room** — replace it. Rooms are peers a push hops between.
3. **Anywhere else** — push, so the screen underneath survives.

Rule 2 is the narrow one on purpose. It once read "anywhere but home", which meant a push tapped
from `/mypage` replaced mypage and back skipped it — and when mypage was the only entry, back had
nowhere to go at all. Every screen that is not a room is one the reader chose.

Rule 3 means a tap from home leaves `[home, room]`. When the room turns out to be one the reader has
since left, the room closes itself, and it does so as an eviction that rewinds onto that home rather
than overwriting the room with a second copy of it — see
[dm-and-self-chat.md](../feature/channels/dm-and-self-chat.md).

### The thread leg

A push names a channel, so a tap lands on the room. But a thread reply is an ordinary chat that
raises its own push while being hidden from the main feed — landing in the room would show the
reader everything except the message they were notified about.

So when `chatId` is present the room is the first stop, not the destination. `hopToThread` reads the
chat (cache first, `getChat` as the cold path), asks `resolveThreadTarget` whether it has a
`parentId`, and pushes the thread route on top if it does. `null` is the common and correct answer.

Both entry points supply `chatId`. The in-app banner reads it off the push data; an OS tap gets it in
the query, merged there by the shell — natively on Android, in `resolvePushTapPath` on iOS — for every
chat push, reply or not, since deciding is this leg's job.

Three things about it are deliberate. The hop is **pushed**, never routed through
`navigateNormalized`, which would replace the room it was just placed on top of. It is **ordered
after** the room, so back reads thread → room → wherever the reader came from, and so the room's own
load warms the cache this lookup reads. And it is **silent on every failure**, including a location
check before and after the awaits: the reader is already on a screen that makes sense, and hijacking
one they navigated to themselves in the meantime is worse than no hop.

Search uses `resolveThreadTarget` too: a reply found by search opens on its thread, but straight from
the results, with no room pushed under it, so back returns to search (see
[feature/search](../feature/search/README.md)). The route contract serves both doors, so a change
made here for push changes where a search result opens as well; push's room-then-thread stacking does
not apply to search.

### Cold start

On cold start the shell flushes its buffered tap as soon as the web app sends _any_ bridge message —
long before the session initializes and the router tree mounts. The bridge client drops events with
no listener, so the tap used to vanish and the app booted to home.

`pendingNavigationStore.start()` runs in `main.tsx` before render, subscribes there, and holds the
event until `useHandlePushNavigation` registers. Only the latest unconsumed event is kept: repeated
taps during boot should land on the last one. The held event is cleared before delivery so a
StrictMode remount cannot replay a navigation that already happened.

While an event is held the store also holds the boot cover, and so the app's launch splash, until the
replay has navigated — after the cloud switch, for a push into another cloud. A cold-start tap lands
on its room without home showing first; see [../shell/boot-cover.md](../shell/boot-cover.md).

### The foreground banner

A push arriving while the app is open does not reach the shade. `useInAppPushMessage` draws it as a
toast card and routes a tap through `usePushNavigate`, so it behaves exactly like an OS tap.

Payload fields are read through a **merge of `payload` over the top-level `data`**, never off `data`
directly. Senders nest these fields, and Android's foreground path overwrites top-level `channelId`
with the OS notification channel, which matches no room route. Reading directly is what silently
disarmed both suppression rules below.

Three suppressions, each recorded rather than swallowed — a `PUSH_EVENT` log entry per receipt
carries the verdict, never the title or body, because a push body is message content:

| Verdict           | When                                                       |
| ----------------- | ---------------------------------------------------------- |
| `silent`          | No title and no body — a data-only push the badge consumes |
| `own-message`     | `ownerId` is my own id: my own send echoed back            |
| `viewing-channel` | Already reading that channel, in the room **or a thread**  |

The thread counts as the same room seen from a different angle — and it is where your own send
round-trip would otherwise raise a banner while you type.

The headline is the push's own title, falling back to the channel name when there is none. The title
is what the lock screen shows: the room's name for a group, and for a 1:1 the sender as this reader
knows them — the name they gave the peer, else the peer's profile in the room's place. `channelName`
is the room record's name when the message was sent, which for a 1:1 need not be the person at all.
(The headline used to prefer `channelName`, from a time when the title was the sender's account name
rather than their name in the place.) The name is shown as-is, with no `#` prefix — that is a
public-channel convention this product has no equivalent of, and the payload carries no stereo, so it
was landing on 1:1 and self rooms too.

The body is the copy the shell assembled, drawn as it arrives — a group's body names the sender
(`Sunny : hi`), a reply is marked (`[Thread] …`). The avatar is the sender's place-profile photo from
the local profile cache (`sid@ownerId`, read with `cacheRead`, no network), else `thumbnail` in the push
data, else the default avatar glyph — the same order and the same glyph as the native banner. The card
shows at once and fills the cached photo in when the read settles; a push from another cloud than the
open one usually has no cached row and keeps the fallback.

A tap registers the push's id against the channel before navigating, so the room's own log entry
joins the receipt under one correlation key. One push can cross app runs when the app was killed,
which puts receipt and entry under different run ids; the sender-assigned id is the only thing that
survives that.

## Cloud activation arrives over the socket, not as a push

When a cloud first goes active the server sends **one** notification and the delivery layer picks
the transport: websocket while the owner is connected, push otherwise. Because it picks one, a
connected owner gets **no push**. Without a socket subscription, an owner with the app open learns
nothing until they happen to look at the cloud list.

`CloudActivatedRunner`, mounted under `AppRuntime` beside `CloudPushMarkRunner`, is that
subscription. It listens for the `cloud.activated` envelope, whose `data` carries `{ id, name }`.

**It pins to the relay slot.** The unicast targets a user and is delivered by the relay deployment,
so it arrives on the relay socket even while a cloud socket is active. `runtime.connection.onServerEvent`
without a slot binds to the _active_ slot, which would miss this exactly when it matters most —
sitting inside cloud A while cloud B finishes provisioning is the common case, not the edge one.
`onServerEvent(type, listener, { slot: RELAY_SLOT })` is what fixes it, and the slot model behind it is in
[transport socket](../../../../libs/core/transport/docs/socket/README.md).

Two effects, independent on purpose:

- **The cache invalidation always runs**, turning the provisioning row into an active one. For
  someone looking at the list, that alone is the whole notification.
- **The banner renders only when its copy resolves.** Web i18n is served remotely, so the key can be
  absent on a client whose bundle predates it, and a banner reading
  `notifications.cloudActivated.title` is worse than no banner. The list still updates underneath.
  The key is in both bundles — `[클라우드 알림] {{name}} 생성이 완료되었습니다.`, the push title's
  sentence — and was missing from both until then, so the banner never showed.

The banner has no click action: it reaches an owner who is already in the app, where the switcher
shows the cloud as ready. The push tap, which reaches an owner who was not, opens that cloud (below).
Its toast id is fixed, so an upgrade that provisions several clouds replaces the banner instead of
stacking them.

### The cloud-ready push tap

The push carries no link, only `data.cid`, and the shell turns its tap into `/?cid=<cid>` — the main
screen of the cloud that just became ready (`resolvePushTapPath`, in the mobile app). Here that is an
ordinary cloud switch with the root as its target, with one difference from every other push: **a
failed switch does not land best-effort.** Landing on the root would show the cloud the user was
already in as if it were the one the push named — most often because that cloud has been released
since. `usePushNavigate` stays where it is and shows `cloudSessionSheet.switchFailed` instead, and does
the same when the socket never verified for the switch to run (a cold start from a closed app is the
usual case). A failure after the cloud switched (the place switch) is still best-effort.

The envelope type is a string the backend picks, enforced by no shared type. A rename there goes
silent here.

## What not to do

- **Do not add a routing branch outside `usePushNavigate`.** It will apply to one entry point and
  not the other, and the bug report will say "works from the notification but not the banner".
- **Do not forward `'#'` to a session or relay API** (`switchCloud`, `delegate-cloud`). It is a
  payload marker, not a cloud id.
- **Do not navigate before awaiting the switch.** The room will not find its channel.
- **Do not widen the replace rule past channel rooms.** That is the bug it was narrowed to fix.
- **Do not read push fields off `data` directly.** Use the extractors in `resolveInAppPushRoute.ts`,
  which all share one merge rule.
- **Do not route the thread hop through `navigateNormalized`.** It would replace the room underneath
  it.

## How to verify

```bash
npx jest --config apps/web/jest.config.js --testPathPatterns "bridge/navigation|useInAppPushMessage|resolveInAppPushRoute|CloudActivatedRunner"
npx tsc -b apps/web/tsconfig.json
```

`useHandlePushNavigation.test.ts` is where `usePushNavigate`'s behaviour is specified — the hook is
driven through its entry point rather than directly, so the relay-sentinel rows, the recovery guard,
the best-effort paths and the follow-on site switch are all covered from there.

What a test cannot reach: the shell's own tap paths. Android and iOS get from a banner tap to
`OnNavigate` by different routes — one through the native intent and `Linking`, the other through
the notification-open callback — and they converge on the same contract only on a real device. Both
are documented in [apps/mobile](../../../mobile/README.md). Confirm the crossover by hand: enter a
cloud session, receive a relay DM push, tap it from the shade and from the in-app banner, and check
that you reach the relay room with no re-login and with the cloud session closed.
