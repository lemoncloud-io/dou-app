# signing — what goes into a packet, and what comes back out

The SDK asks for two things it does not understand: an `authId` at registration, and a `sign`
callback it invokes per packet. It forwards both to the server, which looks up the auth model by that
id and recomputes the same HMAC. When the two disagree the session fails — permanently, and quietly,
because the failure surfaces as a generic server rejection.

Everything on this page is keyed by the socket's **slot** — the cloud it serves — never by which
slot is active, and never by the role `cloud`.

## Why the slot's cloud, and not the active server

Every slot runs its refresh loop at the same time as the others. A refresh packet carries an
`authId` and a signature that the server checks against each other, and both have to correspond to
_that_ socket's server. Branching on a global "active server" routes a relay refresh into cloud
storage whenever a cloud session is up, and the relay credential goes stale while nothing reports a
problem. Branching on the role `cloud` is the same mistake one step later: it can only ever name the
committed cloud, so a slot serving any other cloud would sign with a token that is not its own.

So the slot key is fixed in a closure at slot boot — `bootstrapSocketConnection` takes it from
`config.cid` and never re-derives it. The SDK's `AuthTokenView.cloudId` is not a substitute: a relay
token can carry one.

## The material, per server

[`sessionAuthAdapter`](../../src/session/sessionAuthAdapter.ts) is the only thing that reads it.
It takes the cloud id; the relay's is `RELAY_CLOUD_ID`.

|             | register token                                          | `authId` — the HMAC's outer key                  |
| ----------- | ------------------------------------------------------- | ------------------------------------------------ |
| **relay**   | `relayStore.getIdentityToken()`                         | `relayStore.getRelayToken()?.$auth?.id`          |
| **a cloud** | `cloudStore.getCloudTokenOf(cid)?.Token?.identityToken` | `cloudStore.getCloudTokenOf(cid)?.Token?.authId` |

`getCloudTokenOf(cid)` is the session store's own token while `cid` is the committed cloud and the
per-cloud cache entry otherwise — read with `peekCachedCloudTokens`, which applies no expiry margin,
because a socket keeps signing with the token it registered until something renews it and a read
that deleted a nearly-expired entry would leave it with nothing to sign from.

**The relay `authId` is `$auth.id`, not `Token.authId`.** The relay server looks the auth model up by
`$auth.id` and keys the signature on it; `Token.authId` is the id the HTTP refresh path uses. Sending
the HTTP one makes the server compute a different signature and fail with `no auth model`, forever.
Cloud is the other way round — a token minted by `exchange-token` is keyed by `Token.authId`.

`getAuthRegistration` returns `null` when either field is missing, so the caller defers `register`
rather than seeding a half-registration. It also carries a diagnostic `signing: { accountId,
identityId }` — not used for anything, but present in the warnings below, because the question that
follows a signature rejection is always _which of the three keys does the server disagree with_, and
answering it once cost a production database read.

## The signature does not depend on the token

`calcSignature` hashes `{ authId, accountId, identityId }` with `current` (an ISO timestamp) and
the user agent, nesting the HMAC keys `authId → accountId → identityId`. **The identity-token slot
is always the empty string**, so the payload carries no token at all.

The user agent is the transport's `device().userAgent` port — `navigator.userAgent` in a page — and
not a value of this package's own. The server checks it against the User-Agent of the socket's
handshake, and in a native process the socket is opened by the same platform adapter that answers
`device()`, so both come from one string.

Two consequences:

- The `token` the SDK passes into `sign` is **ignored**. The signature is computed from that server's stored material, by cloud id.
- `ctx.target` — present only on a site switch — does not change the signature either. The SDK carries `target` in the `auth.switch` packet alone.

Relay picks its inputs with more care than cloud, because a site switch makes them disagree:

- `accountId` prefers `$auth.accountId` and falls back to `Token.accountId`. Today those are the same value, so this pins the _source_ rather than the value — and it stops being a no-op the moment the backend uses its `accountId` override, which rewrites `Token.accountId` alone. A mismatch between the two is logged.
- `identityId` is taken from `Token`, because the wire never carries `$auth.identityId` even though the type declares it — the serializer emits that field only on a branch this response does not take. Reading it there would typecheck and be `undefined` forever.

Missing fields throw rather than sign with a blank: `Missing relay token fields for socket auth
signature`.

## The formula

[`src/signing/`](../../src/signing/index.ts) holds the lemon HMAC and nothing else:

```text
data      = [current, accountId, identityId, '', userAgent].join('&')
signature = hmac(hmac(hmac(data, authId), accountId), identityId)     // hmac = base64 HMAC-SHA256
```

It exports one contract (`IAuthSigner`), one implementation (`LemonHmacSigner`) and the three types
they pass between them. [`calcSignature`](../../src/session/utils/calcSignature.ts) holds the one
shared signer instance and returns the signature string alone; `sessionAuthAdapter` is its only caller.
Everything above this section — which `authId`, where `accountId` and `identityId` come from, which
user agent — is chosen by the caller and handed in as arguments. The folder decides none of it.

Getting the formula wrong is not a degraded experience: the server recomputes the HMAC with its own
copy of the material and rejects the socket outright. So it has one owner, and that owner is a leaf.

**The folder is a leaf inside this package.** It imports `crypto-js` and nothing else — no
`@chatic/*` or `@lemoncloud/*` package, no file from the rest of `libs/core/auth`, not even through a
dynamic `import()` — and reads no global:
`current` and `userAgent` are required arguments with no default, because a default would have to read
`new Date()` or `navigator`, and the formula runs under React Native as well as a page. It has no
network, no storage and no knowledge of the refresh endpoint. `purity.test.ts` holds all of that by
reading the folder's sources (comments stripped, since the rules are described in prose beside the
fields they protect), and it also pins the list of files it scans, so a gate that has stopped seeing
the formula fails instead of passing on nothing.

That is what lets the formula move in one step if it ever leaves the repository — into the sockets
SDK, whose `ClientSocketAuth` is the thing that asks for a signature. It would take `crypto-js` with
it, not a session or an HTTP stack.

**Why a folder and not a package of its own.** It was `@chatic/auth-sign` until the folder took it
in. The package existed so the formula had a home that neither the HTTP layer nor the socket
authentication would drag the other into: it was meant to serve both, and putting it in
`@chatic/http`, beside the SigV4 signer, would have made socket signing depend on the request stack.
Two things made that moot. The HTTP side never used it — every credential refresh is the sockets
SDK's, and the HTTP signing done in-house is SigV4, a different signature — so the socket path is its
only caller; and this package, the socket path's home, already depends on `@chatic/http` for other
reasons. One consumer and no cycle to prevent left a package that cost a project, a tsconfig
reference and a path alias for 54 lines. The leaf rule is kept by the gate instead of by the package
boundary, which was the part of the separation worth keeping.

The formula carries an old name: it lived in web-core as `calcSignature`, next to the SigV4 signer
it has nothing to do with. That name survives in `session/utils/calcSignature.ts` and on this page,
so a review comment about "calcSignature" is about this formula.

**Verifying the formula.** `LemonHmacSigner.test.ts` pins the exact signature string for a relay
material set and a cloud one, as literals rather than snapshots. They were computed independently
with Node's own `crypto`, so a change to the formula turns them red instead of quietly re-baselining.
The test signs with an explicit user agent that differs from any global and asserts the fixed value;
it does not assert that `navigator` is absent, because Node 21 and later ship one and that check
tested the runtime rather than the code.

## Writeback

`commitRefreshedToken(cid, view)` is the **only** path by which a refreshed token reaches the store,
and relay and cloud are deliberately asymmetric.

**a cloud — persist where that cloud's material lives, and level the cache.** `mergeRefreshedCloudToken`
is a shallow merge over the stored view (so profile fields on a slim refresh view are not lost) and
then a single write. Nothing signs HTTP with a cloud credential: the one request that did was the
cloud HTTP refresh, which no longer exists, and requests bound for a cloud host are relay-signed.
What the cloud token still owes is the socket signature, and that reads the material live on every
packet — so persisting is the whole job.

_Where_ it persists is decided when the writeback runs, by whether `cid` is the committed cloud at
that moment. For the committed cloud: the session store, then the per-cloud token cache in the same
breath, because that cache is the _other_ copy of this token and serves a later re-entry into the same
cloud — leaving it behind lets a re-entry install the pre-refresh credential and re-open the window
this writeback just closed. For any other cloud: the cache entry alone, with no store write, no
identity rebuild and no session signal. A refresh can arrive on a slot that was committed when it
booted and is not any more, and writing it into the store then would hand the committed cloud
another cloud's token. Either way the cloud identity map records the uid the merged token names.

**relay — merge by rule, then check the AWS credential.** `mergeRefreshedRelayToken` spreads
the stored view first (a socket refresh view is not guaranteed to be a full user view, and the relay
token is also the account-profile display source — without the merge a slim refresh blanks the
profile header mid-session), then the fresh one, then puts four things back by hand.

| Preserved        | Why                                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$auth`          | Kept, not adopted — see below. Keyed on `.id` being present, so a stored `$auth` with no id still loses to the view                                                                   |
| `identityToken`  | A refresh view may omit it, but relay requires it: signed HTTP sends it as `x-lemon-identity` and the next `register` reads it back                                                   |
| `identityPoolId` | Routinely omitted, so without this line the pool id is lost after the first socket refresh                                                                                            |
| `credential`     | This copy is the credential signed HTTP reads on every request. Dropping it leaves those requests unsigned, and the credential clock reports "cannot measure" for exactly that window |

**Preserving `$auth` is a workaround for a backend defect, and it should be reverted when the backend
is fixed.** A site switch makes the backend mint a _child_ auth model and return it as `$auth`, while
`Token` in the same response comes from a refresh issued against the parent. The child is written
without an `identityId`. Adopting it leaves the store signing with the child's `authId` and the
parent's `identityId`, while the server recomputes the same HMAC with `identityId` of `''` — and
every later refresh returns `403 NOT ALLOWED - invalid sign` against that child id, permanently,
until a new login. The session then dies in silence, because log upload dies with the credential.
Preserving is a no-op on the ordinary refresh branch, which returns the same `$auth` it loaded; a
genuinely new session does not come through here at all (`relaySession` writes the view wholesale).
When the server does return a different `$auth.id`, the merge says so in a warning rather than
dropping it silently.

The credential has its own check. `credential` is optional on the wire; when the view carries no
access key the merge keeps the previous one, so signed HTTP — which reads the stored token on every
request — keeps signing with it. That is exactly the state that 403s once it lapses, and nothing
downstream can detect it, so the writeback warns loudly and writes the store either way. It reads the
credential off the **view**, not off the merged result — the merged one always carries a credential,
so asking it would silence the one warning that matters.

Relay and the committed cloud end with `rebuildSessionIdentity()`, which re-derives uid and identity
from what was just written and emits `identity` only if something actually moved. A non-committed
cloud's writeback does not: nothing the session derives has changed.

## The `authId` registry

A refresh packet carries two things from different places: the `authId` is the SDK controller's own
private field, assigned at construction, at `register()` and at `logout()` and never touched by a
refresh response; the signature is recomputed by the sign callback from the **store** on every
packet. When the store's `$auth.id` moves and the controller does not, the server _finds_ the auth
model by the stale id — so the error is not `no auth model` — and verifies a signature keyed on it
against one keyed on the fresh id: `403 NOT ALLOWED - invalid sign @refreshAccessToken(<stale
authId>)`. Nothing re-seeds the controller afterwards, so the session 403s on every refresh until the
user logs in again.

[`authIdRegistry`](../../src/socket/authIdRegistry.ts) mirrors what each slot was last registered
with, one entry per slot, and `resync` corrects a drift. Three properties are load-bearing:

- **A bare `register()` is the whole correction.** On an active controller it swaps the token, id and sign callback and sends nothing. `reauthenticateActiveSocket`'s `logout → register` would be wrong here — the identity did not change, only the id the packets quote, and revoking a live backend session to fix a field would log the user out over bookkeeping.
- **An unrecorded slot is not drift.** A divergence that was never observed cannot be proved, and guessing would fire a needless register on every boot.
- **It re-closes the activation gate** when the client is not connected, so the `device.save:ok` ordering survives the correction.

`resync` runs on every writeback and inside `reauthenticateActiveSocket`'s no-op branch. The recorded id is
also what `bootstrapSocketConnection` re-seeds a failed controller with on `device.save:ok`
([socket README § the failure budget](./README.md#the-failure-budget-is-per-connection)). It logs the
recorded id, the current one and the signing material — this is the only place the divergence is
observable at all. Now that the relay merge preserves the stored `$auth`, the relay drift it was
built for no longer originates in the writeback; what remains is rotation from elsewhere (a re-login,
which writes the view wholesale) and cloud, whose merge still adopts.

## Verifying a change here

Nothing on this page can be checked by reading the client alone — the other half is a server that
recomputes the same hash.

- `getAuthRegistration(cid)` reads the right id per server: `$auth.id` for relay, `Token.authId` for a cloud — and reads the cloud it is asked about, through `getCloudTokenOf`, not the committed one.
- `signAuth(cid, target?)` produces the same signature with and without `target`.
- `commitRefreshedToken(cid, view)` routes to the right place: relay rebuilds the credential cache only when the view carries one; the committed cloud goes to the store and the cache; any other cloud to its cache entry alone, with the store, the identity and the signal untouched.
- A relay refresh arriving while cloud is active lands in the relay store, never the active one.
- A failed `auth.switch` leaves the stored token and site untouched — no writeback runs.

The tests that fix these are `sessionAuthAdapter.test.ts`, `tokenMerge.test.ts`,
`authIdRegistry.test.ts` and `cloudStore.test.ts`; the formula itself is `signing/LemonHmacSigner.test.ts`
and `signing/purity.test.ts`.

## Further reading

- [README.md](./README.md) — the state machine, the boot gate, and the renewers that trigger a refresh
- [docs/session/](../session/README.md) — the stores this reads and writes
- [The formula](#the-formula) — the HMAC itself, and why it is a leaf
