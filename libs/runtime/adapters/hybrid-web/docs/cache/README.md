# cache storage routing

> Where runtime-hybrid-web's `webLocalCachePorts(tab)` (`src/localCache/`) puts each cache domain in a web page that may run in a shell. A browser-only page (runtime-web's `webLocalCachePorts`) keeps rule 0 and rule 1 alone. The
> runtime asks the port once per domain per session and keys its sync cursors on the answers; that
> assembly side is [the runtime engine's data doc](../../../../core/docs/engine/data.md).

Three stores exist for a cached row. Inside a native shell there is the app's SQLite, reached over the
bridge, which survives the OS clearing WebView data. Everywhere else — and sometimes inside the shell
too — there is the WebView or browser's own IndexedDB. And for one domain in a plain browser tab there
is the tab's `sessionStorage`, which ends with the tab. **One function decides which, for every type,
and nothing else may branch on it.**

```ts
export const CACHE_DOMAIN_CANDIDATES = {
    default: [nativeBackend, webBackend],
    domains: { invitecloud: [sessionBackend, nativeBackend, webBackend] },
};
// session: no bridge — lives as long as the tab's guest (0)
// native:  the phone app's bridge, not pinned, and the shell can be trusted with the type (2, 3, 4)
// web:     IndexedDB, everywhere else (1)
```

Each domain takes the first candidate in its list whose `supports` holds (`chooseCacheBackendFor`,
`src/localCache/routing.ts`), and the choice carries its reason — the chosen candidate's, then why each
earlier one was passed over. `resolveCacheBackendFor` is that choice's backend. The numbered rules below
are the conditions those candidates check. When the data graph is built, `routed` writes one boot-log line
(`app.runtime_port`, `[hybrid] cache domains → chat → native, … (bridge …)`) with every domain's reason in
its data, before the fallback line described below.

The host — the bridge channel and the shell's report — is handed in; a page's cache hands in its host
profile's bridge and a reader of the report `setNativeCacheSupport` recorded, read at each decision.
[`routedCachePorts`](../../src/localCache/routedCachePorts.ts)' `storage()` materializes that verdict
with one of three stores and does nothing else: `web` asks `indexedDbCache` (an IndexedDB adapter
carrying the chat cap, which the adapter ignores for other types), `native` asks `shellSqliteCache`
(the bridge adapter), and `session` asks `webStorageCache` (a `sessionStorage` adapter wrapped in the
one-time import described below). `webLocalCachePorts(tab)` is that composer over the page's own three. Global cache search follows
the environment directly — on native it searches SQLite, because that is the source of truth and web
storage there holds only the exceptions.

## The pin table is empty, and it is a stopgap

`WEB_PINNED_CACHE_TYPES` has no entries today. `profile` was in it while the native writer stamped
the scope's `uid` over the profile _owner's_ `uid`, collapsing every member of a place onto one key so
a list read returned a single profile and everyone else lost their name and photo. The serializer was
fixed, that release shipped, and the entry came out — **an entry leaves this table when its reason
ships a fix.**

Pinning trades native durability for a store the OS can clear, so it only ever applies to data the
server can re-derive. That rules out the local-authority domain outright: sending those rows to web
storage is not a downgrade, it is a loss.

## Check 3: the web ships before the app

The web bundle deploys ahead of the installed app, so **the web can know a `CacheType` the app has
never heard of.** Writing one anyway is worse than an error: the native handler's `default:` arm
answers `success: true` with `null`, which reads as a cache that is simply always empty — forever, and
silently.

The negotiation that prevents it is a version per domain, declared independently on each side:

- **The app reports the editions it has actually implemented.** Measured, not intended: it reads the `user_version` its migrations actually reached and includes only the domains whose table exists at that version. Migrations run in a single transaction, so one failing step rolls everything back and the reached version alone determines which tables exist — no table-by-table query is needed.
- **The web declares the edition it requires**, in `REQUIRED_DOMAIN_VERSION`. Empty in production: unspecified means "edition 1 is enough".
- **The web compares.** `appVersion(type)` is the **maximum of three sources** — the reported domain version, 1 if the type was reported by name at all, and 1 if it is in the frozen legacy set. Native is used when that reaches the required version.

Types, not values, are shared between the two sides. If both imported one constant the comparison
would be an identity rather than a negotiation.

**The legacy set is a floor, not a default.** Eight types — `channel`, `chat`, `user`, `join`, `site`,
`invitecloud`, `profile`, `meta` — are in every shipped app, so a wiring bug or a truncated payload
that omits them must not push them off native storage. Reporting can add; it cannot subtract.

Versions **only go up**. Excluding a domain means raising the required version, never removing it from
a list — a list an entry can leave and re-enter produces an on-off-on transition, and a user stuck on
the first edition is then indistinguishable from one on the third.

## One domain is exempt from the check entirely

`invitecloud` has no server list API, so the cache _is_ the record. For every other domain a wrong
verdict costs durability and a re-sync; for this one it costs the data. It is excluded at the type
level: `REQUIRED_DOMAIN_VERSION`'s key type subtracts it, so naming it there does not compile, and
the lookup always falls through to "edition 1 is enough". The pin lever must not be pointed at it
either.

Moving that domain's storage at all requires writing a migration bridge **first**. The
web-to-native one was removed once it had run for weeks and exhausted its active users. The move to
`sessionStorage` below ships with its own, for the same reason. See
[the runtime engine's data doc](../../../../core/docs/engine/data.md#invited-clouds) for what else defends
the domain.

The other domains are safe to move because the server refills them. `invite` is one of them because
its list call always revalidates; `meta` is one because it holds sync cursors, and losing those costs
a single full re-sync.

## Check 0: invited clouds in a plain tab live with the tab's guest

An invited cloud can only be entered by the device user that accepted the invite — the server grants
the cloud to that `delegatorId` and nobody else. In a plain browser tab that device user is the tab's
guest, kept in `sessionStorage`: each tab starts its own, and it is gone when the tab is. A row kept in
IndexedDB outlived it and reached every later tab's list, where only the `acceptedBy` filter in
apps/web kept it out, and a row written before that field existed could not be kept out at all.

So the row is stored where its only user is: `sessionStorage`, routed ahead of every other check. The
test is whether `@chatic/bridge-*`' host profile found a bridge, not whether it is the phone app's, because it is the
same answer the app entry points use to choose `sessionStorage` for the session itself — the row and the guest share a
lifetime by construction. Inside a desktop shell the session is in `localStorage`, so the shell's
invited clouds stay in IndexedDB; inside the mobile shell they stay native. A reload keeps the tab's
`sessionStorage`, so it keeps both the guest and its clouds; "duplicate tab" copies both together.

`KeyValueTable` (`@chatic/data-*`, over the `tab` store) keeps the partition as one JSON value and does not interpret query options, which
is right for this domain — a handful of rows, no paging — and wrong for most others.

**The import.** A tab open across the deploy that made this move has its guest in `sessionStorage`
already but its accepted clouds still in IndexedDB, and on the web nothing can rebuild them (the push
recovery runs in the native shell only). `InvitedCloudImportStorage` wraps the tab store: on the first
call in a tab it copies the IndexedDB rows the tab can be shown to own — those whose `acceptedBy`
names this tab's guest, and those the tab's session holds a uid in (desktop-web writes no
`acceptedBy`, so the recorded uid is its only proof). Both records live in the tab's own
`sessionStorage`. Any other row stays behind: those are the ones that leaked between guests. Once a
pass ran with a guest id it sets `chatic-invitecloud-imported` in `sessionStorage`, so a row the tab
later removes is not brought back; a pass with no guest id (an account session, the reload after a
logout) leaves it unset, and a later boot with the returning guest tries again. The IndexedDB rows
are left in place, since a tab still on the previous build reads them there. A tab opened after the
deploy has a new guest, entered nothing, and imports nothing.

The import is temporary: it serves only tabs that were open across that deploy, so once those are
gone it and the IndexedDB `invitecloud` rows can be removed together.

Moving the domain also changes the browser's routing fingerprint (`invitecloud:session`), which
retires its sync cursors and costs a reloaded tab one full re-sync of its other domains. While an
old-build tab and a new-build tab share an account, each retires the other's cursors, so that repeats
until the last old-build tab reloads.

## Moving a domain retires its cursors

`meta` is the awkward case: it is a cursor **about other domains**. Move a domain's storage and the
cursor survives, still claiming "synced up to T" over a store that is empty — so the next sync asks
only for the delta after T and the gap never fills.

That is closed in code rather than by discipline. Each cursor is written with the **routing
fingerprint** in force at the time, and a read whose fingerprint differs falls back to `0`, a full
re-sync. The fingerprint is assembled from the decisions actually made as the storages are built, so
a cache type added later is covered without anyone updating a list. Cursor kinds are composed as
strings at the call site (`channel-sync:${cid}`), so a kind-to-domain mapping table would silently
miss later additions — the fingerprint therefore covers **every** domain. The price is
over-invalidation: an unrelated domain's routing change retires the cursors too. One full re-sync is
the same cost a TTL expiry already imposes routinely.

## A cache query the shell may not have: the room media index

Routing answers "which store holds this domain". The room media index messages
(`FetchChatMediaCacheData`, `CountChatMediaCacheData`, `SaveChatMediaCacheData`) ask a different
question: the chat rows are in the shell either way, but a shell built before the index has no handler
for them. The index is used only when all three are listed. A
domain edition would be the wrong tool — raising `chat`'s would move every user's chats to web
storage on an older shell, and the index has to live wherever the chat rows live, never apart from
them.

So the question goes to the handshake's request list instead. `setNativeCacheSupport` keeps the
reply's `supportedWebMessages`, and `isCacheMessageHandledBy(report, type)` answers from it.
`webLocalCachePorts` hands every `NativeDBAdapter` it builds a check that asks it of the recorded
report, and the adapter asks that check on each media read rather than once: the reply is asynchronous and the storage can exist before it
lands, so a verdict fixed at construction would keep "not known yet" for the session. Until the reply
— and on a shell that predates the list — the answer is no, and `@chatic/data-*` reads the room from
plain chat rows, which gives the same page, only slower. `apps/web` needs no change: it already
passes the whole reply.

## Raising a domain's edition

1. **App first.** Raise the domain's version and ship. Add a migration only if the change actually needs one — the point of separating the logical edition from the physical schema number is that a no-op migration is never needed just to move a gate.
2. **Web second**, once the new app has spread: set `REQUIRED_DOMAIN_VERSION[domain]`.
3. Older apps route that one domain to web storage and the server refills it. Nothing else is affected.
4. Doing it in the other order sends **every** user's copy of that domain to web storage for a while. That is a delay, not an incident — except for the local-authority domain, which has no such slack.

The comparison is one-directional (`>=`), so it can express "this edition or newer" and cannot
express "not too new". The discipline that covers the gap: **a version bump must stay compatible with
older web bundles. If it would break one, make a new `CacheType` instead.**

There is one emergency lever — the pin table turns a domain off for every app version with a web
deploy alone — and it is a stopgap with the durability cost above.

## Verifying a change here

- `localCache/invitedCloudImport.spec.ts` fixes the import — only this guest's rows, once per tab, a held row wins, a failed read retries next boot.
- `localCache/indexedDbCache.spec.ts`, `shellSqliteCache.spec.ts`, `webStorageCache.spec.ts` and `routedCachePorts.spec.ts` fix each store and the composer on their own, with the host handed in.
- `localCache/routing.spec.ts` fixes the routing table as a full **type × environment** matrix (with a desktop-shell case for `invitecloud`), plus a **report-shape × type** matrix (nothing reported / names only / names and versions / a partial migration). That second matrix asserts the verdicts are unchanged for a shell that reports nothing, which is the safety condition of the whole design: an old app must route exactly as it did before the negotiation existed.
- `localCache/mediaQuerySupport.spec.ts` fixes that the native chat storage asks the handshake per media read: no before the reply, yes once all three handlers are listed, no again if a later reply drops them.
- `localCache/nativeCacheSupport.spec.ts` fixes the gate itself — the floor holds when a shell omits a legacy type, a reported version is honoured, a shortfall routes to web, and the local-authority domain stays native under every report shape.
- The fingerprint is checked from both ends: the cursor read drops to `0` on a mismatch (in `libs/core/data`), and @chatic/runtime's `data/factories/localFactory.test.ts` asserts the fingerprint follows the routes the port answered and is derived from the storages actually built rather than a hand-kept list. `localCache/fallbackReport.spec.ts` fixes the one-line fallback report `routed()` makes.

## Further reading

- [the runtime engine's data doc](../../../../core/docs/engine/data.md) — the assembly that asks for this verdict, and the invited-cloud defences
- [`libs/db`](../../../../../db/README.md) — the adapters behind `web`, `native` and `session`
- [`libs/core/data`](../../../../../core/data/README.md) — the cache partition key, and the sync-cursor data source that reads the fingerprint
