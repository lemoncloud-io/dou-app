# data — the React surface over the repository graph

The graph itself — `DataManager`, the factories, the scoped graphs, the outboxes, invited and paired
clouds, the cache clear — is the runtime's assembly and lives in the engine (`src/engine/`): see
[docs/engine/data](../engine/data.md). What stays here is what React
reads it through, and the `data` group of the `runtime` facade that sells both. All of it goes through
the engine (`runtimeEngine().data`, in `src/api/data/dataCommands.ts`), never the data manager: on the phone the
repositories and their cache may live in another process.

The graph a screen gets is the **page's graph** (`PageRepositories`): every repository, minus what
answers with a session's token — the auth repository's token issuers (`login`, `registerDevice`,
`delegateCloud`, the token exchanges, the invite login; `confirmPhoneCode` outside `link` mode) and the
pairing claim — and minus the lifecycle of the graph and of each repository (`withContext`, `dispose`).
Those are left out of the type and refused at run time (`PAGE_REPOSITORY_REFUSED`); the session commands
do the same work and keep the token. The same view comes back for the same graph, so a repository in an
effect's dependencies does not re-run it.

| Function                                                                                       | Does                                                                  |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `getCloudRepositories(cid)`                                                                    | the page's graph of one named cloud, whichever is selected            |
| `sendChatInCloud(cid, payload)` · `waitForCloudSocket(cid, ms?)`                               | a send held on its cloud's socket; a wait for that socket             |
| `recoverInvitedCloudIfMissing(cid)` · `syncInvitedCloudName(cid)` · `syncPairedCloudName(cid)` | by cloud id alone — the engine uses the live scope's cloud repository |
| `clearLocalCaches()` · `requestSyncCursorReset()`                                              | the settings clear; the next-boot cursor retirement                   |
| `setStateOutboxObserver(observer)`                                                             | one state-write observer at a time                                    |
| `getCacheMetricsSource()`                                                                      | `{ read, reset }` over the cache's counts — both asynchronous         |
| `getAcceptorId()`                                                                              | the id an invited cloud row records, read from the session view       |

`holdCloud(cid)` — the engine's hold on a cloud's socket, until the returned release is called — is
not on the package's surface: it is what `useSendImages` holds a cloud with, through the app API's
`withCloudHold(cid, work)`, which takes the hold, runs `work` against that cloud's chat repository and
releases the hold when `work` settles. The two cloud-name hooks below are React triggers over
the app API's once-per-cloud gates (`createInvitedCloudNameSync`, `createPairedCloudNameSync`). Sending media
reaches the session only through the engine: the hold, the upload targets, the completion and the send.
The files stay in the page, which uploads their bytes itself, so nothing that cannot cross a bridge is
handed to the engine ([image-send.md](./image-send.md)).

## The hooks

| Hook                               | Returns                                                                                                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useRuntimeRepositories()`         | The page's graph (`PageRepositories`), bound to the current scope                                                                                                                                             |
| `useChannelMutations()`            | Create, update, delete, leave or kick, invite and my notify setting for a channel, with a pending flag per action and `isMutating`                                                                            |
| `useChatFeed(params)`              | One room's message window, offline first: cached rows at once, older pages, gaps, jumps, and a cold room held loading until its first page                                                                    |
| `useChatMutations(options?)`       | Send, retry, discard and the cache delete of unsent rows, and the server edit and delete of sent ones, with their pending flags                                                                               |
| `useBackfill(input)`               | Mounted once per app: fetches old messages in the background, for search ([backfill](../engine/backfill.md))                                                                                                  |
| `useBackfillStatus()`              | For the debug screens: each room's confirmed and target range, and the pages used today                                                                                                                       |
| `useCreatePlace()`                 | `{ createPlace }` — creates a place in the selected cloud; `createPlace` keeps one identity per repository graph                                                                                              |
| `useSwitchGuard()`                 | `{ switchesSettled, liveSelection }` — a write waits for a running place or cloud switch, then checks the session landed where it was asked                                                                   |
| `useGlobalCacheSearch()`           | `{ search, resolveContext }` — a search across every cloud's partition                                                                                                                                        |
| `useInvitedCloudNameSync()`        | Fills in an invited cloud's name once its socket verifies. Native only                                                                                                                                        |
| `usePairedCloudNameSync()`         | Reads a paired cloud's name once per entry. Browser and shells alike                                                                                                                                          |
| `useMyProfile()`                   | `{ profile, isLoading, load }` — my profile in the selected place, observed from the cache and read once the socket verifies                                                                                  |
| `useSaveMyProfile()`               | `{ save, isSaving }` — writes my profile in the place selected at the moment of the save                                                                                                                      |
| `useMyWorkEmail(options?)`         | `{ status, email, save, retry }` — my work email in the selected cloud, asked for only while `enabled`; `unavailable` where the server or the installed app has none. `isValidWorkEmail` is the server's rule |
| `useCloudSessionCatalog()`         | The relay catalog of owned clouds, empty for a guest; `isCloudsError` (settled failure) and `isLastReadFailed` (held through a retry)                                                                         |
| `useCloudCatalogRelayResync()`     | Re-reads a failed catalog once per relay verification. Each app mounts it once                                                                                                                                |
| `useStartDm(options?)`             | `{ startDm, openSelf, isStarting, isAvailable, canOpenSelf }` — starts a cloud 1:1 or opens the self chat; the app navigates in `onOpen`                                                                      |
| `useRegisterDeviceTokenMutation()` | Push registration by hand, for apps/web's push debug screen — sold through the `push` group; the runtime's own registration does not use it                                                                   |

`useSwitchGuard()` is for a write that must land in the place it was asked from. `switchesSettled()`
resolves once no place switch (`SWITCH_SITE_MUTATION_KEY`) and no cloud switch (`SWITCH_CLOUD_MUTATION_KEY`) is
running in the page's react-query client; `liveSelection()` then reads the session's cloud and place as they are
now, not as the last render saw them. The caller compares that with where the write started and refuses it when
the selection moved. Starting a 1:1 and creating a channel do this in both apps; desktop-web also guards
applying a place's notification setting.

`useChannelMutations` is both apps' channel writes. `createChannel` waits on `useSwitchGuard` and files the channel
under the place the call started in. `leaveChannel` with a `userId` is a kick: after the server accepts it, the hook
marks that member's row `joined: 0, reason: 'kicked'` in the local join cache, since the server pushes no join
update to the person removed; a failed mark fails the call. `setChannelNotify` resolves once the join write is
delivered. Each action checks its required fields before anything goes out and logs a failed write before it
rethrows; a notify refused after the local write reaches the caller unlogged.

`useChatMutations` sends to the cloud the caller names and retries and discards in the message's own cloud
(`sendChatInCloud`, `getCloudRepositories`); it edits and deletes sent messages through the page's graph. Two
app parts come in as options: `traceSend`, which times each send (apps/web's `chat_send` trace), and `outbox`, a getter for the app's automatic
resend queue (desktop-web's). A retry and a discard retire the row's outbox entry before they delete the row, so the
queue cannot send a message the person already resent; a retry then deletes the failed row, awaited, and sends a
payload rebuilt from it (thread target, content type, mention). With no outbox the retire step is skipped. A
second retry of a row whose retry is still out, from the same screen or another, gets the first one's answer
instead of sending again; the key is the cloud and the row's id (else its temp id), and it is dropped when the
first settles, so a retry after a failure goes out anew. A row with neither id is not held back.

Both name hooks read the name from the relay, so each waits for the relay slot to be verified as well as the
cloud's own: the active slot being verified says nothing about the relay, and the run is spent once it starts,
so starting on the cloud's socket alone would leave the name unsynced for the whole visit. A failed paired-cloud
read waits for the next entry into the cloud instead of retrying in a loop. The invited-cloud hook runs only in
the phone app, decided by the injected `ReactNativeWebView` handle (can the page reach the shell?) rather than a
user agent, so a browser tab and the desktop shell's message handler leave the name alone; `isNativeApp()` asks
the same question.

`cloudsKeys` is the only query key left here, and it lives in the headless `data` group
(`src/api/data/queryKeys.ts`), because the runtime is one of the things that invalidates it — the login
rule in the session group names it, and `useLogin` applies it right after a login — while the apps
invalidate it after their own
cloud-changing actions. The other REST hooks went down to the app layer, where their only
consumers were screens and react-query was the whole cache; keeping a catalogue copy per app is
deliberate duplication, and what is shared is the repository call.

`useMyProfile` is a read the screen does not have to start: it observes `<place>@<user>` in the profile cache
and, once the socket verifies, sends one `getMyProfile` for every consumer mounted together. `load()` is the
same read on demand, answering `null` on a failure so a caller falls back to the account; writing is the
separate `useSaveMyProfile`.

`useCloudSessionCatalog` reads the whole catalog (`cloudsKeys.list({ limit: -1 })`). A guest account, or no
relay account, owns no cloud, so it gets an empty list under a key of its own without asking the relay. The
hook never retries: the catalog read can go out before the relay socket has renewed its credential, and
`useCloudCatalogRelayResync`, mounted once per app, re-reads any failed catalog query when that socket
verifies, so the number of components reading the catalog does not change how many re-reads go out.

`useStartDm` waits on `useSwitchGuard` before a 1:1 and drops the start when the place or cloud moved;
`requirePlace` makes a selected place a condition of `isAvailable`, which apps/web sets and desktop-web does
not. What happens to the room is the app's: `onOpen` gets the room, the cloud it was started in, the caller's
`replace` and whether the caller is still mounted, and `onError` gets the failure after the hook has logged it.

### The room feed — `useChatFeed`

`useChatFeed({ channelId, limit, joinedNo?, readingHistoryRef?, includeUnsent?, windowMemory?, pagePastEmpty?, headChatNo?, fillHoles? })` is the room feed both apps/web
and desktop-web build their room on. It observes the room's rows in the cache and answers from them first; the
server is asked only for what the cache cannot show.

- **Offline first.** `chats` is the cache window (rows the join window hides are dropped, so a member who
  joined again does not see history from before). It shows at once, whatever the network says.
- **A cold room is not an empty room.** An empty window waits on the room's prime (`sync.useChatSync`);
  `isLoading` holds until the prime is ready and the list had 600 ms to read its page back, and a failed
  prime, or a cloud socket that does not verify within 4 s, gives `loadFailed` with `retryLoad`. The wait
  reads the slot of the cloud the prime runs on, and the prime's answer belongs to the account in that cloud.
  Pages and gap fills go through the app graph, which uses the active socket, so they wait on that one
  (`canLoadMore`). A page that fails resolves `loadMore` to `false` and sets `loadMoreFailed` until the
  next attempt starts. With `waitForSocketMs`, a page the cache cannot show waits that long for the socket
  to verify before asking the server; a change of room, cloud or account meanwhile drops it. The window re-subscribes when the cloud or the account changes under the same channel id.
- **Policies an app picks.** `includeUnsent` also observes rows still waiting to be sent, for a feed that
  draws its outbox in place. `windowMemory` (`'read'` or `'readWrite'`) starts a room from how far back it
  was paged on an earlier visit, per cloud, account and channel, and with `'readWrite'` keeps its own depth
  for the next. Everything the window holds starts over when the cloud or the account changes, though the
  channel id stays. `pagePastEmpty` walks past pages that hold only deleted messages in one call,
  starting from `headChatNo` when no row is shown and from the cursor the server named after that; without
  it an empty page ends the history and the gap UI covers the rest. `fillHoles` fetches the unanswered
  numbers between two rows of the window by itself, newest first, for an app that draws no gap: 50 requests at
  most per room visit, shared by every screen showing the room. apps/web uses none of them;
  desktop-web uses all four.
- **Older pages** (`loadMore`) come from the cache when a page there was already answered, from the server
  otherwise, with a doubling back-off after a failure. `gaps`, `fillGap`, `revalidateAround`, `fetchThrough`
  and `isFetched` work on the feed coverage, the record of which numbers a page has answered for.
- **What the app keeps.** Naming the senders, hiding rows the app does not draw and turning a row into its
  view are the app's (`apps/web` `useChats`). So are the signals that only the app sees: its foreground
  return and the channel record it reads (`cachedNewestNo` and `isCacheRead` are returned for that).
  `isCacheLoading` is the window's first read, for whatever measures the cache itself.

### A newest page that stops above the cache

A room's newest page is fetched on entry, on a return to the foreground, when the channel's head moves past
the cache, and at the tap on home. It can stop above the newest row the cache held, because the server cut
the answer by size or because the room moved on by more than a page. A hole of 10 numbers or fewer draws no
gap, so it must not be left there. `fetchRoomFeed` and `prefetchRoomFeed`
(`src/api/sync/syncCommands.ts`) hand back the first page as soon as it lands, and
`src/api/sync/roomFeedFollow.ts` follows it down behind the screen.

- **Where it stops.** At the 20 numbers the page asked for, or at the cache if that is higher. When 10
  numbers or fewer would be left between the two, it closes those as well, unless another page has already
  answered for them. More than 10 shows as a gap, which fills when it is scrolled to.
- **What the cache held** is `knownNo`, its newest number from before the page was written. Read after, it is
  the head, and the hole is hidden. A screen that has already read it passes it; a tap reads it alongside the
  request, never before it. With no `knownNo`, or an empty cache, nothing is followed: a room the cache
  holds nothing of has history, not a hole. When the tap's read fails, only the 20 numbers asked for are
  completed.
- **One at a time per room.** A tap and the entry that joins its fetch are followed once. When two pages of
  one room overlap, whichever lands first, the hole between them is judged by the same rule. A request that
  never answers holds nothing up.
- **It runs in the page.** On the phone the fetch itself runs in the app's process, where a record of an
  interrupted walk would not reach the screen. A walk stopped by a failure, an account change or a lost
  socket records what is left in the page, and the room shows it as a gap however small.

## Policy editions

The terms of service and the privacy policy are not in the repository graph: the subscription website's
repository publishes them as JSON on its host, and the screens read that. `readPolicyEdition(document,
language)` (`src/api/data/policyEditions.ts`) reads `<net.policy.baseUrl origin>/policy-data/v1/index.json`,
picks the newest edition of the document whose effective date is on or before the device's local date, and
reads `<document>/<effective>.<language>.json`. When the index does not list the language for that edition,
it reads the Korean original. `policyEditionQuery` is that read as query options, and
`runtime.data.usePolicyEdition(document, language)` runs it.

- **The page reads it itself.** No repository and no session: on the phone a repository call crosses to the
  native runtime, and an installed shell older than the method would refuse it. The files are public, so the
  read sends no credentials.
- **Nothing read is trusted.** Only the `https` origin of the config value is used, and nothing may write
  the key. An edition's address is built only from `terms` or `privacy`, a `YYYY-MM-DD` date and `ko` or
  `en`, so an index entry cannot reach another path or host. Each of the two reads gives up after 10 s, a
  file declared over 1,000,000 bytes or read back longer than 1,000,000 characters is refused, and an edition whose titles, contents and dates are not strings is refused. A failure is a
  `PolicyReadError` naming what failed (`config`, `network`, `timeout`, `status`, `too-large`, `shape`,
  `missing`); the screens show one retry for all of them and draw the text as React text, never as HTML.
- **One retry, none after a timeout.** The query retries a failed read once, but not one that timed out, so a
  host that never answers shows the retry after about 20 s.
- **Picking is by date first.** The newest edition in effective is the one shown; when it has neither the
  language nor Korean the read fails rather than show an edition it replaced.
- **No bundled copy.** The query keeps an edition in memory only, so a device that cannot reach the host sees
  the retry unless it read the edition in the last few minutes. A screen already showing the text keeps it
  when a later refetch fails.
- The folder compiles without the DOM's types, so the reader declares the little of `fetch` and
  `AbortController` it uses and takes them from `globalThis`; tests hand in a `fetch` and a clock.

## Further reading

- [docs/engine/data](../engine/data.md) — the graph these hooks read
- [image-send.md](./image-send.md) — `useSendImages`: the pending row, the file memory, retry, leftovers and upload progress
