# socket — staying authenticated on every socket

Each socket slot authenticates independently, with its own SDK `AuthController`, and everything the
app signs — socket packets and HTTP requests alike — depends on the credential those loops keep
fresh. This layer is the wiring around them: what gets registered and when, how the answer "is this
slot authenticated" is computed, what renews a lapsing credential, and what ends a session that
cannot be renewed.

Everything here is addressed by the **slot** — the cloud the socket serves, the relay's being
`RELAY_CLOUD_ID` — and never by "the cloud" as a role. There is one relay credential, and one cloud
credential _per cloud_: the committed cloud's lives in the session store, every other cloud's in the
per-cloud token cache, and `cloudStore.getCloudTokenOf(cid)` answers for either. That is what lets a
slot for a cloud the user is not looking at seed, sign, refresh and renew on its own (ADR-0117).

It is spread over two folders of this package and one of `@chatic/runtime`, and the split follows
dependency direction rather than subject: `socket/` holds the wiring and the policy (20 source files,
18 tests), `session/` holds the material it reads and writes ([docs/session/](../session/README.md)),
and the two guards that _trigger_ renewal are runtime engine classes in its `session/`, which an app
starts through @chatic/runtime-react's hooks
([the runtime engine's session doc](../../../../runtime/core/docs/engine/session.md#the-credential-guards)). The renewers live
in `socket/` because `socket → session` is an existing edge and the reverse is not; putting them under
`session/` would close a cycle.

## Who owns what

| Concern                                                                              | Owner                                                                     |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| The current token (SSoT), refresh cadence, reconnect re-auth, backoff, serialization | **SDK `AuthController`**, one per client per slot                         |
| Boot sequencing, subscription wiring, same-connection re-auth                        | `socket/` — plain functions, no controller class                          |
| The login token, the `authId`, the HMAC signature, the refresh writeback             | `session/` through `SocketSessionDelegate`                                |
| When to renew, and what to do when renewal is impossible                             | `ICredentialRenewer` (relay, and one per cloud) + the two guards          |
| The signature formula, and the backend refresh endpoint                              | `src/signing/` and the server. The SDK forwards both without reading them |

**Nothing in this package calls a refresh endpoint and nothing builds an `auth.update` packet.**
[`refreshAbsence.test.ts`](../../../../runtime/core/src/refreshAbsence.test.ts) and
[`authUpdateAbsence.test.ts`](../../../../runtime/core/src/authUpdateAbsence.test.ts) walk @chatic/runtime's source and
every package cut from it, this one included,
strip comments, and fail on the string. Absence checks, not lint rules: a path-based rule was tried
first and died silently the moment the symbols moved, letting a violating file pass.

A second `auth.update` sender would be worse than duplicated work. Every input to the controller's
state machine — the failure count, the terminal `expired`, the refresh timing — is keyed to packets
it sent itself, so a packet it did not send makes it plan a renewal for a session it did not open.
That is why the socket data-source bundle has no `update` slot either.

### The controller's own surface

`createClientSocketV2` attaches it as `client.auth`. This package never hands it to a screen.

| Member                              | Used for                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------- |
| `register({ token, authId, sign })` | Seeds the loop. Idempotent, and the resume path out of `expired` / `logout` |
| `refresh(): Promise<AuthTokenView>` | Manual renewal. Single-flight with the periodic timer                       |
| `switch(target, handlers?)`         | Site switch. One-shot, explicit                                             |
| `logout()`                          | Local teardown plus a best-effort server notice. Never throws               |
| `onAuthState` · `onTokenRefresh`    | The two subscriptions this layer wires                                      |
| `token` · `state`                   | The current identity token and `AuthControllerState`                        |

`AuthControllerState` is `'' | pending | validating | authenticated | failed | disconnected |
expired`. **The controller never emits `disconnected`** — a server that answers `disconnected`
surfaces as `failed`, and a closed socket leaves the state at its last value. Do not write a mapping
that waits for it; derive disconnection from the transport instead.

`start()` and `stop()` are public on the SDK's implementation but absent from the `AuthController`
interface, so this package reaches them through a structurally typed
`AuthActivationGate { start(): void; stop(): void }`. That cast is the layer's one real SDK coupling
and the first thing to check on an SDK upgrade.

### `AUTH_OPTIONS`

Every client gets the same options, from [`socket/constants.ts`](../../../transport/src/socket/constants.ts):

```ts
export const AUTH_OPTIONS = { refreshRatio: 0.8, maxFailures: 3, refreshIntervalMs: 5 * 60 * 1000 } as const;
export const SDK_REFRESH_CYCLE_MS = AUTH_OPTIONS.refreshIntervalMs;
```

- `refreshRatio 0.8` — refresh at 80% of the reported `expiresIn`. Relative, so no clock sync is needed.
- `maxFailures 3` (SDK default 5) — reach the terminal `expired` sooner, because the confirmation window below absorbs the false positives that buys. The budget is [per connection](#the-failure-budget-is-per-connection).
- `refreshIntervalMs 5min` (SDK default 30min) — the **fallback** cadence, used only when the auth response omits `expiresIn`, which it currently does. Thirty minutes is long enough for the relay AWS credential to lapse first, and then signed HTTP 403s while the socket still reports `authenticated`. Five minutes stays well under the roughly one-hour credential lifetime. The real fix is the server reporting `expiresIn`, which retires the fallback.

`SDK_REFRESH_CYCLE_MS` exists so three margins can read the cadence instead of restating `5 * 60_000`
— `deriveAuthStatus`, the relay staleness guard and the cloud credential guard. They all rest on one
piece of reasoning: **a healthy socket re-mints its credential every cycle, so a credential with less
than a cycle left proves its socket is not keeping up.** `constants.ts` (in `@chatic/transport`) holds
the cadence, so @chatic/runtime-react's credential guards in `session/hooks/app/**` read the same number.

## The status truth table

One pure function answers "what is this slot's auth state", and any file that recombines the sources
itself is a regression. [`authStatus.ts`](../../src/socket/authStatus.ts) exports the type, the
function, two predicates and the two collectors.

```ts
export type AuthStatus = 'absent' | 'handshaking' | 'verified' | 'stale' | 'expired';
```

`AuthSignals` carries six readonly fields — `hasToken`, `verifiedOnThisConnection`, `controller`,
`credentialMs`, `marginMs`, `storedSessionExpired` — and the branch order is the contract:

```ts
if (!signals.hasToken) return 'absent';
if (signals.controller === 'expired') return 'expired';
if (!signals.verifiedOnThisConnection) return 'handshaking';
if (signals.storedSessionExpired === true) return 'stale';
if (signals.credentialMs == null || signals.credentialMs <= signals.marginMs) return 'stale';
return 'verified';
```

An unmeasurable credential reads as `stale`, deliberately: the token view does not always carry one,
and refreshing needlessly is cheaper than signing with a credential nobody checked.

```mermaid
stateDiagram-v2
    [*] --> absent : no token
    absent --> handshaking : token committed
    handshaking --> verified : device.save:ok → auth.update ok
    handshaking --> handshaking : wake kick
    verified --> stale : credential ≤ one refresh cycle
    stale --> verified : renew() succeeded
    verified --> handshaking : transport reconnected
    handshaking --> expired : maxFailures exhausted
    stale --> expired : renewal kept failing
    expired --> handshaking : resume, throttled
    expired --> absent : onTerminalExpiry() confirmed
    verified --> absent : logout
```

There is no `wedged` state ("unverified for a long time"). Persistence needs a clock, and this is a
read-only projection with no timer of its own; what stands in for it is the self-loop — the wake kick
that `needsSocketKick` drives. The kick owns the clock it needs: it reads from the socket manager when
the slot's first connection began, and leaves a young one alone (below).

Two predicates keep the callers from re-deriving conditions:

```ts
canRefreshThroughSocket(status); // 'verified' | 'stale'   — a refresh can reach the controller
needsSocketKick(status); // 'handshaking' | 'expired' — the socket, not the credential, is the problem
```

`getAuthStatus(kind, deps?)` and `getAuthSnapshot(kind, deps?)` collect the signals and derive.
There is **no class and no singleton**: sources arrive through an optional `AuthSignalDeps` whose
defaults are resolved lazily, so a test injects `deps` instead of resetting a module. `deriveAuthStatus`
itself needs neither a socket nor a store.

## Booting a slot

[`bootstrapSocketConnection({ manager, config, delegate })`](../../src/socket/bootstrapSocketConnection.ts)
is an async function that returns its own cleanup. `SocketBinder` calls it per slot whenever that
slot's config changes. The slot is `key = slotKeyOf(config.cid)`, and the delegate is addressed by
that same key — it seeds, signs and writes back for the cloud the slot serves. `kindOf(key)` appears
only in the log lines. The order is the contract:

1. `manager.ensure(config)` — creates the client, which attaches the controller. A slot with no `auth` logs an error, connects anyway, and returns a no-op cleanup.
2. Attach `observeSocketVerify` — the `socket_verify` sample ([transport docs/socket/](../../../transport/docs/socket/README.md#how-long-a-slot-takes-to-verify-socket_verify)) — before connecting, so the first attempt's `connecting` is seen.
3. Subscribe `onAuthState` → `manager.setAuthenticated(key, state === 'authenticated')`; `'authenticated'` resets the resume throttle; `'expired'` calls `delegate.onAuthExpired?.(key)` only while the client is `connected` (see [the failure budget](#the-failure-budget-is-per-connection)).
4. Subscribe `onTokenRefresh` → `delegate.commitRefreshedToken(key, view)`, then re-read the registration and hand it to the `authId` registry ([signing.md](./signing.md#the-authid-registry)).
5. `delegate.getAuthRegistration(key)` → `auth.register({ token, authId, sign })`, then **`gate.stop()` immediately** — before connecting.
6. Subscribe `client.onMessage` for `device.save:ok`, which calls `gate.start()` — or re-seeds a `failed` controller, or one that expired while closed (see [the failure budget](#the-failure-budget-is-per-connection)); and `client.onState` for `closed` / `closing` / `idle`, which calls `gate.stop()` again.
7. `manager.connect(key)`.

**Why the gate exists.** The backend refuses `auth.update` on a connection with no registered device,
and the SDK sends `device.save` and `auth.update` from two independent `connected` listeners with
`auth.update` first. The first `auth.update` is not retried — the SDK's backoff re-runs
`auth.refresh`, which cannot establish a session that was never established — so the default
handshake ends at `expired`. Registering with the controller stopped, then starting it when
`device.save:ok` arrives, puts the two in the required order. Re-closing the gate on every disconnect
is what makes reconnections keep it. `device.save:ok` is a _response_, so it arrives on `onMessage`
and never on `onType`.

**This is still true on the pinned SDK.** The check is two lines in the SDK's own dist: the auth
controller's constructor subscribes `client.onState` and sends an update on `connected`, and
`create-device-runtime` subscribes `client.onState` and saves the device on `connected`. Neither
waits for the other; ordering falls out of subscription order alone. The gate can only be removed
together with an SDK version that offers a device-gated handshake explicitly.

**`client.auth.ready()` is never called at boot.** A consumer that needs to wait for authentication
observes the state itself — sync has its own `requiresAuth` gate, and the UI reads
`useRuntimeSocketState().isVerified`.

The `expired` slot has one extra rule: `device.save:ok` may only re-open the gate if a per-bootstrap
`Throttle` grants it — 30 seconds growing to a 5-minute ceiling, reset on `authenticated`. Without
it, a terminally expired slot retries its handshake on every reconnect.

### The failure budget is per connection

The SDK counts an `auth.update` or `auth.refresh` that rejects because the socket closed (`499`, or
`503` for a reauth timer that fires while closed) exactly like one the server refused, and keeps the
count across connections. Besides a success, only `register()` on an inactive controller resets it.
Left alone, a link that drops faster than the handshake completes reaches `expired` (the count
exceeding `maxFailures`, so the fourth failure) within seconds, and the relay verdict below signs the
session out a minute later with nothing wrong on the server. Two rules keep that from happening:

- **`expired` on a closed socket is not terminal.** A reauth timer armed by the closing `499` keeps
  running while the socket is down and can burn the rest of the budget with nobody connected.
  `onAuthState('expired')` with `client.state !== 'connected'` skips `onAuthExpired` and marks the slot.
- **`device.save:ok` re-seeds a slot that is `failed`, or `expired` with that mark,** instead of
  opening the gate: `stop()`, then `register()` with the controller's own `token` and the `authId`
  [`authIdRegistry`](./signing.md#the-authid-registry) recorded. This bypasses the resume throttle, which is
  for terminal expiry only. With no recorded `authId` or no token (after `logout()`) it falls back to
  the plain path.

So a terminal `expired` needs the budget spent on one connection that stays up — a server that keeps
refusing, which does not close the socket, gets there in about 7–9 s (`auth.update` plus three
refreshes at 1, 2 and 4 s). The trade-off: a refused credential on a link that cycles faster than
that never reaches `expired`; its signed HTTP calls keep failing until a reconnect lasts long enough.
This applies to cloud slots too, whose terminal expiry drops the committed cloud immediately.

## Re-authenticating without a reboot

The SDK's bare `register` swaps the token silently on an active controller and does not re-send
`auth.update`, so the old identity survives.
[`reauthenticateActiveSocket`](../../src/socket/reauthenticateActiveSocket.ts) is what corrects
that. It always addresses the slot it is given — `manager.getClient(slot)` — never the active facade.

- **The no-op guard comes first.** If `registration.token === auth.token`, nothing changed — it only re-syncs the `authId` and returns. Without it, the SDK's own refresh writeback lands in the store and bounces straight back as a re-authentication, and the loop never settles.
- When the identity really changed — and the slot was verified — it fires `auth.logout()` fire-and-forget to revoke the old backend session **and forces `setAuthenticated(slot, false)`**. That deliberate dip is what makes verification-gated consumers re-anchor on the new user.
- When the slot was connected but not verified, a request for the old identity may still be unanswered, so it drops the connection (`identity-changed`), registers, and connects again. A new `auth.update` on the same connection is not enough: the server may finish the old one last and keep the connection on the old identity, and the SDK's single refresh would still belong to the old one.
- Then it registers unconditionally. `logout → register` is the SDK's resume path for re-sending `auth.update` on a live connection. If the client is not connected it closes the gate again, so the `device.save:ok` ordering holds on the next connect.

Two situations reach it, and only one is watched automatically:

1. **Guest promoted to a social or email login.** The relay token is replaced while `url|deviceId|wssType` is unchanged, so `SocketBinder` does not reboot and `SocketReauthBinder` sees the slot's `identityToken` move.
2. **A cloud token re-issued for a cloud whose slot is up.** No binder sees it — a cloud slot deliberately carries no `identityToken`, and a non-committed cloud's writeback emits no session signal at all — so `renewCloudSession(cid)` calls this function directly, on that cloud's slot.

**A cloud _switch_ is in neither list.** The cid is the slot's key, so a switch either lands on a
cloud with no slot — `SocketBinder` boots it fresh and it registers from scratch — or on a cloud whose
background slot is already up. In the second case the switch commits **the tokens that slot
registered with**, as they are: [`switchCloudSession`](../../src/socket/switchCloudSession.ts) — the
selection's switch, the runtime engine's `switchCloud` command — tells `cloudSession.switchTo` the slot is
live, and the switch reads the cache margin-blind instead of re-issuing a token it would otherwise
consider too close to expiry. The committed store then holds exactly what the socket signs with, so
there is nothing to re-authenticate either way. A lapsing token on that slot is the credential
guard's to renew, and the guard re-registers as it re-issues.

`switchSite` refuses `RELAY_CLOUD_ID` (`default`) before anything is applied or sent, and
`alignSessionSite` never switches back to it: it is the Default Cloud's id, not a place, and a server
answers `auth.switch('uid@default')` with `@siteId[default] is invalid (not found)`.

**Tokens the server already issued** (an invite login's answer, `issuedTokens`) are committed as
they are and re-register a live slot. They are signed for the site the server chose — the cloud's
default — so committing them into the cloud already selected also clears the selected site, as a
cloud change does. Otherwise the selection keeps naming a place the socket has left, and the next
`switchSite` into that place returns early as a no-op while every site-scoped call lands on the
default site.

[`applySessionToken($token, options?)`](../../src/socket/applySessionToken.ts) commits a token view,
re-authenticates the relay slot, and waits up to 10s for `auth.ready()`, then asserts `auth.token`
actually became the new identity token. It **throws** when `$token.$auth.id` is missing, because relay
registration is impossible without it and failing at the source beats failing on every later refresh.
It is no longer app-facing: a screen must not hold the token it takes.

[`phoneLogin.ts`](../../src/socket/phoneLogin.ts) is the app-facing phone login built on it.
`confirmPhoneLogin(phone, code, { countryCode })` proves the code in login mode and applies the
`$token` the confirm answers with, answering only `{ isNew }`. It throws what the check throws (the
socket error's status tells a wrong, spent or expired code), `PHONE_LOGIN_NO_TOKEN` when the confirm
carried no session token, and `PHONE_LOGIN_SWITCH_FAILED` when the switch failed — the token is then
kept here, and `retryPhoneLogin()` re-runs the switch without proving the spent code again. One login
waits at a time: a new confirm replaces it, and `cancelPhoneLogin()` drops it — the phone screens call
it when they close. A retry with nothing waiting throws `PHONE_LOGIN_NOTHING_PENDING`, and the screen
goes back to the code.

## Renewal: two strategies, one renewer per server

```ts
interface ICredentialRenewer {
    readonly cid: string; // the relay's is RELAY_CLOUD_ID
    timeToExpiry(now?: number): number | null;
    renew(): Promise<boolean>;
    onTerminalExpiry(): Promise<void> | void;
}
```

|                    | relay                                           | a cloud                                                                       |
| ------------------ | ----------------------------------------------- | ----------------------------------------------------------------------------- |
| The token's parent | none — a login is the only issuer               | the relay identity, via `delegate-cloud`                                      |
| Renewal            | **refresh** through the socket's own controller | **re-issue** — `delegate-cloud` + `exchange-token`                            |
| With no socket     | impossible; waiting is the only option          | fine, as long as relay is alive                                               |
| On terminal expiry | the session is over — log out                   | committed: leave the cloud; any other: drop its cached tokens. Relay survives |

`credentialRenewers.relay` is the one relay renewer; `credentialRenewers.forSlot(key)` answers it for
the relay slot and a `CloudCredentialRenewer(cid)` for a cloud — one instance per cloud, memoised,
because the single-flight behind `renew()` has to be per cloud too. Two clouds renew side by side;
one cloud's timer and foreground trigger collapse onto one exchange.

**Relay `renew()`** is [`requestRelaySessionRefresh()`](../../src/socket/requestRelaySessionRefresh.ts),
the single entry point for "make the relay credential fresh". It reads the snapshot; when the link is
`connected` but the slot is still `handshaking`, it first waits up to `RELAY_HANDSHAKE_WAIT_MS` (10 s) for
the slot to verify and reads the snapshot again (not when the controller has settled as `failed` or
`disconnected`: no verify follows those). It then returns `false` unless
`canRefreshThroughSocket(status)`, and otherwise awaits `auth.refresh()`. The wait exists for a returning
user's first relay-signed requests: they go out with the credential that lapsed while the app was away,
fail with an expired token while the socket that would renew it is mid-handshake, and without the wait
the recovery gave up and the requests failed for good. With it the recovery renews after the handshake
and the HTTP client replays them once. A closed or connecting link does not wait: there is no handshake
under way to wait for. It takes no
`SocketKind` — relay is in the name. **There is no HTTP fallback**; `false` means "get a socket
back", and the caller's answer is a foreground wake pass (`recoverSocketsOnResume`, or `recoverUnverifiedSockets` in admin). A `Coalescer` shares an attempt in
flight and memoizes a settled answer for 3 seconds; the SDK's own single-flight covers the rest.
One memoized answer is dropped early: a "the socket is still handshaking" `false` stops answering once
the relay slot reports verified. On a live link such an answer now comes only from a wait that ran
out; it also comes from a link that was closed or still connecting when asked. The verified edge is
the moment the staleness guard asks, so honouring the memo there would swallow the guard's refresh
and leave the expired credential in place past the handshake. A refresh
the socket actually ran and lost keeps its full 3 seconds.
A logout drops the memoized answer and the shared attempt (`relaySession.clearAndRedirect()` calls
`resetRelayRefreshCoalescing()`). `Coalescer.reset()` starts a new generation: an attempt still running,
such as one waiting for a handshake, answers its own callers when it settles but leaves the next
session's memo and in-flight attempt alone. The "still handshaking" mark behind the early drop follows
the same rule: an attempt that started before the reset does not write it, so it can neither drop the
next session's memo early nor keep a "still handshaking" answer in place past that session's verify.
A sign-in that does not go through a logout resets nothing;
it still cannot replay a request into the new session, because the HTTP client compares the session key
before it replays.

**Relay `onTerminalExpiry()`** is the only path in this runtime that can end a session without the server saying that it was revoked, so
it does not act on the first `expired`. That state means two different things at once: a signature
that is genuinely stuck, and a spent budget on one connection whose link stopped answering without
closing (drops between failures no longer add up — [the failure budget](#the-failure-budget-is-per-connection)). The verdict needs
two answers:

1. **Is the link dead?** `navigator.onLine === false` means the failures are not the session's fault. Hold. This is the one offline check that does **not** go through `isLinkKnownDown()` ([transport socket § When is the link down](../../../transport/docs/socket/README.md#when-is-the-link-down)): a socket that still reads verified right after a real drop must not be enough to end the session, so a latched `false` here only postpones the verdict. If it is still stuck when the link returns, `expired` arrives again, online this time.
2. **Is it still `expired` after two 30-second rounds?** A stuck signature persists by definition; an exhausted backoff does not. `'handshaking'` is deliberately **not** counted as resolved — the point is to see the slot actually recover, not to see it try.

The window schedules nothing and kicks nothing. It buys time for the recovery paths that already
exist — the first resume after a reconnect, a foreground `recoverSocketsOnResume` — to be observed,
and repeated `expired` reports join one verdict through a `Coalescer`. Only then does it call
`relaySession.clearAndRedirect()`.

**A cloud's `renew()`** is [`renewCloudSession(cid)`](../../src/socket/renewCloudSession.ts):
`reissueCloudTokens(cid)` — cache bypassed — then `reauthenticateActiveSocket` on that cloud's slot.
**Re-registering the socket is not optional.** Without it the SDK keeps resending the expired token,
burns `maxFailures`, and `onAuthExpired` drops the cloud — the HTTP problem gets fixed and the place
is lost anyway. Where the re-issued tokens land is decided inside `reissueCloudTokens`, at write time,
by whether `cid` is the committed cloud then: the session store (plus the cache) if it is, the cache
alone if it is not. A renewal that started while a cloud was committed and finishes after a switch
away therefore cannot hand the new cloud the old one's token.

**A re-issue is not asked for a place, and the server picks one.** Measured against the dev server: a
committed cloud on place `10005` was re-issued a token for `10012`, another place of the same cloud,
and the re-registration moved the socket there while the selection still said `10005`. Nothing kept
the two equal, so the screen named one place while every site-scoped call — a place invite, a profile
save — landed on the other, and a reload kept both, because a connect registers with the stored token
and writes nothing back.

[`alignSessionSite`](../../src/socket/alignSessionSite.ts) closes that. It compares the place a
token names (`$site.id`) with the selected place and, when they differ, `auth.switch`es the session
back to the selection — the place the user chose and the screen shows. If that switch fails the
selection follows the session instead, so the two at least agree. It runs at three points: after a
renewal re-registers, on every token writeback, and each time a slot authenticates (the delegate's
`onAuthenticated`, which is what catches a mismatch carried across a reload). It acts only for the
committed cloud — a background slot has no selection — never for the relay, whose token names a
personal place (`P…`) that is never the selected id, and never while a place switch is in flight
(`isSiteSwitchInFlight`), when a token may still name the place being left. One alignment runs at a
time, because its own switch writes a token back. The session's real place is readable as
`getCommittedSessionSiteId()` for anything the server files under it.

**A cloud's `onTerminalExpiry()`** drops that cloud's cached tokens — they are the ones that expired
— and, for the committed cloud only, also runs `cloudSession.clearStores()`: losing a cloud is
recoverable by walking back in, so it is not a teardown signal. For any other cloud the store is left
alone, because it describes the committed cloud. No other cloud's cached tokens are touched: those
clouds keep background sessions that sign from them. The cloud identity map keeps every uid either
way. The drop announces nothing, so the renewer calls `backgroundClouds.invalidate()` to make the slots
re-derive — without it, a background slot whose tokens are gone would stay bound on an expired
token, and nothing would issue it a fresh one.

## Tokens for a background slot, before it boots

A background slot signs with its cloud's cached entry, so that entry has two owners, split by whether
the slot is bound, and never both at once:

- **Not bound yet** — [`BackgroundCloudTokens`](../../src/socket/backgroundCloudTokens.ts),
  driven by the runtime engine's connection controller (its background half, which the host starts). It issues (`delegate-cloud` + `exchange-token`, cache bypassed)
  when the entry is missing or has less than one refresh cycle left, and the slot is derived only once
  `isBackgroundCloudReady` says the entry is good. Booting on a nearly lapsed entry and re-issuing
  under it would leave the socket registered with one token and signing with another.
- **Bound** — the credential guard above, whose renewal re-registers the socket in the same step.
  The preparer never touches a bound cloud.

A failed issue backs off per cloud — 60 seconds, doubling, capped at 15 minutes — and an offline
device does not spend an attempt. The usual causes are a dropped link and a relay credential being
refreshed. A cloud the relay refuses with a 403 is not backed off but left alone — see
[A cloud the relay refuses to delegate](#a-cloud-the-relay-refuses-to-delegate).
Two outcomes that are not rejections back off the same way, because retrying them at once would
loop: an issue that lands but still leaves the cloud unusable (no `wss`, or a credential already
inside the margin), and a cloud whose socket session just expired terminally
(`backgroundClouds.noteExpired`, from the renewer). Every cloud token is minted from the relay
identity, so nothing is prepared without a relay session.

The split rests on one more rule, in `issueCloudTokens`: **a cloud's exchange runs once at a time.**
A switch, the preparer and a renewal can ask for the same cloud together, and two exchanges would
each write the cache, the later one winning while the earlier one's tokens may already be committed
or registered. A second caller joins the exchange in flight instead.

## A cloud the relay refuses to delegate

The joined-cloud list and the relay's `delegate-cloud` can disagree: the catalog still names a cloud
the relay now refuses (the account was removed, the grant or the pairing was revoked, the cloud was
deleted). Retrying that on a backoff never ends — 15 minutes apart forever, and from the start again
on every launch, because the backoff lived only in memory — and the push recovery asked again on every
push the cloud sent.

So a refusal from `delegate-cloud` is remembered ([`delegateRefusals.ts`](../../src/session/delegateRefusals.ts)).
`withDelegateRefusal` wraps each call — the exchange in `issueCloudTokens` and the push recovery's
`recoverInvitedCloudIfMissing`, the only two. On a refusal it records the cloud with the relay user
that asked and the time (`cloudStore.setDelegateRefusal`, plain storage, so it outlives a restart); on
a success it drops the record. Entering the cloud any other way drops it too: `recordCloudIdentity`
runs on every token a cloud is entered or renewed with, an invite login's included.

**Only a refusal about the cloud counts** (`isCloudRefusal`): a 403 whose body names the cloud's
permission, approval or availability, the pairing or its approver, or a membership that ended (`member leaved`,
`member banned`), and a 404 for a cloud that is
gone. The same call also answers 403 for reasons that are the session's — a revoked session, a relay
user or auth the server cannot match, a lapsed credential — and recording those would hold every
background cloud for a day after the session recovers. Those, a 401, a 5xx and a dropped link keep the
ordinary backoff above.

`delegateRefusedUntil(cloudId)` answers for 24 hours (`DELEGATE_REFUSAL_RETRY_MS`) and only for the
relay user it was recorded for; a record for another relay user, one past its window, or one dated in
the future (a clock set back) is dropped on read, and logout clears all of them. The background
preparer holds a refused cloud until that time — a timer, so the cloud is asked again on its own when
the window ends — and lets it go at once if the record goes earlier. Every `recoverInvitedCloudIfMissing`
caller skips a refused cloud, the push runners and desktop's selection recovery alike. A switch the
person asks for, and the paired-cloud check, still call `delegate-cloud` themselves: the first should
show the refusal, and the second reads the 403 as the end of the pairing.

## An owned cloud held as its invitee

The per-cloud token cache is keyed by cloud id alone, so a device holds one identity per cloud. An
invite login is entered with its own answer — the invitee's token, with an assembled delegation half
whose JWT is the empty string — and that answer takes the cloud's one slot. When the account also
**owns** that cloud, every later entry replays the invitee: a switch serves the cache, a background
slot signs from it, and the owner walks into their own cloud as a member. Two ways lead there: the
owner opening their own invite link on this device, and a guest accepting an invite and later
signing in to the account that owns the cloud. The server is not at fault — `delegate-cloud` answers
an owner as the owner — the device has simply stopped asking it.

[`reclaimOwnedClouds(ownedCloudIds, alsoInvitedCloudIds)`](../../src/socket/reclaimOwnedClouds.ts),
driven by `connection.useReclaimOwnedClouds` with the app's owned catalog, re-issues an owned cloud
on any of three marks:

- **Its held delegation half is an invite entry** (`isInviteLoginEntry` in `session/cloudTokens`).
  "Held" is the session store's copy while the cloud is committed and the cache's otherwise, the same
  split `getCloudTokenOf` makes.
- **The device has also cached it as an invited cloud, and it has not been re-issued for the relay
  user signed in now.** An invite entry does not stay one. Before a sign-in, the credential guard
  and the background preparer re-issue it through `delegate-cloud` as the guest, and the server
  answers the guest as the invitee with an ordinary signed token. The invited row
  (`alsoInvitedCloudIds`, from the app's invited cache) says the device entered it as a guest. Such a
  cloud is re-issued once per relay user, and `cloudStore.setReclaimedFor` records it
  (`chatic-reclaimed-clouds`, cleared at logout with the token cache). If the device holds no token
  for it and no exchange for it is on the wire, it is recorded without an exchange, because its next
  entry asks `delegate-cloud` as the account anyway. A failed renewal is not recorded, and neither is
  one whose relay user signed out while it ran.
- **Its held delegation token says `role: member`** (`isMemberDelegation` in
  [`session/delegationClaims.ts`](../../src/session/delegationClaims.ts)), and it has not been
  re-issued for the relay user signed in now. The invited row can be missing while the guest's token
  is still held: the invited cache is a separate store and does not travel with the token. The relay
  writes the role it issued for into the delegation token, so the token itself says that a member was
  issued. The same once-per-relay-user record bounds it: when the relay keeps answering the account
  as the same member, the cloud is recorded and not asked again. An answer that names another member is
  refused by the identity guard and backs off like any failure.

An owned cloud with none of the marks is left alone. Re-issuing every owned cloud is what a withdrawn
attempt at this repair shipped and rolled back, after the relay refused the calls.
The re-issue is a renewal (`renewCloudSession`), not a cache drop,
because the committed cloud's store and a live slot's socket both hold the invitee too, and only a
renewal replaces all three — the socket included, since a cloud slot is never re-authenticated on its
own.

- **Detection never asks the server.** It reads what the device already holds. A delegation token whose
  role is missing, `owner` or unreadable is not a mark, so a change in how the server spells it turns
  the third mark off instead of re-issuing more clouds. An empty delegation JWT
  is written by the invite entry and by nothing else. An invited row is written when this device
  entered the cloud as a guest: by an invite accept, or by the push recovery
  (`recoverInvitedCloudIfMissing`), which re-caches a cloud a push names when the cache has no row
  for it. The recovery can also write one for a cloud the account owns. That cloud then goes through
  the second mark once per account, which costs at most one exchange.
- **A cloud held by a delegate-cloud issue costs nothing**, unless it is also cached as invited or was
  issued as a member, and is not yet recorded for this relay user. Otherwise the check is a storage read.
- **A renewal is recorded only when its exchange was asked as the account.** A renewal joins an
  exchange already in flight for the cloud. One the guest started before the sign-in still answers for
  the guest, because `delegate-cloud` answers for the relay user that signed the request. So
  `issueCloudTokens` remembers, in memory, which relay user each cloud's latest exchange was asked as
  (`lastIssuedForOf`), read when the exchange started. The reclaim records a renewal only when that is
  the relay user signed in now. Otherwise it leaves the cloud unrecorded, and the next trigger starts
  a fresh exchange as the account.
- **It runs on two triggers**, because either can come second: the owned list changing (a catalog
  resolving after an invite entry was already held, or a sign-in to the owning account), and a
  committed cloud token (`cloud:token` — an invite entry committed after the catalog resolved, which
  no list change would follow). A change in the invited overlap triggers it too. It cannot loop: a
  successful renewal removes the empty JWT the first check looks for, and writes the record the
  other two look for.
- **A failed renewal backs off for 30 minutes.** It leaves the invitee in place. The committed cloud's
  own refresh commits a cloud token every few minutes, so a renewal that cannot succeed (a refusal, or
  a cloud backend that is gone) would otherwise call `delegate-cloud` at that rate until logout. The
  backoff is in memory, so a reload clears it. It counts only a failure of a request made as the
  signed-in user (`lastAskedAsOf`): a renewal can join one the guest started, and the guest's refusal
  must not hold the owner back.
- **Over the committed cloud, the re-issue replaces rather than merges** when it names another user.
  `reissueCloudTokens` merges a renewal into the stored view, because a re-issue may omit profile
  fields. Over another user that would be an identity change, and a merge would keep the previous
  user's `$user` and role wherever the owner's answer has no field. "Another user" means an invite
  entry, or a stored token whose uid differs from the re-issued one's; the uid is the only thing that
  still tells a guest's ordinary issue apart. In both cases it also drops the selected place, which
  was the other user's.
- **The invited row is kept.** `useInvitedClouds` hides it while the cloud is owned. The device's
  guest is still a member on the server, and the row is how that guest gets back in after the account
  signs out.

## Ending a session

| Entry                                     | What it does                                                                                                                                                                                                                                             |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `logoutSession(options?)`                 | `auth.logout()` on **every bound** slot, then `relaySession.clearAndRedirect()`                                                                                                                                                                          |
| `logoutCloudSession()`                    | Back to relay. `auth.logout()` on the committed cloud's slot **only if it is no longer joined or its tokens are gone** (a joined cloud past the cap is signed off by `SocketBinder` as its slot goes), then `cloudSession.clearStores()`. Relay survives |
| `RelayCredentialRenewer.onTerminalExpiry` | The confirmed-`expired` path above                                                                                                                                                                                                                       |
| `handleRevokedRelaySession(scope)`        | Immediate, once per relay session                                                                                                                                                                                                                        |

The socket notice comes first and is fire-and-forget, so local teardown and redirect keep their
timing. These two are the public names because they are the ones that notify a socket
(`logoutCloudSession` only for a cloud it leaves that has no session left to keep); the store-only halves live as
methods (`clearAndRedirect`, `clearStores`) and have no global name at all.

**A cloud socket signed out takes its cached tokens with it.** `auth.logout()` ends the token on the
server, so `notifySocketLogout` drops that cloud's cached tokens as it sends the notice — for
`logoutCloudSession` and for the slots `SocketBinder` signs off past the cap. Kept, they would be
replayed on the next entry to the same cloud: the new socket's auth fails and the entry times out.

**A revoked session is the one auth failure nothing can renew.** The backend stamps it on logout and
then refuses every refresh and every issue with `403 NOT ALLOWED - session revoked`. Refresh 403s,
and `delegate-cloud` — the first step of a cloud switch — is relay-signed, so it 403s too. Without a
verdict the runtime reads a revoked session as an authenticated one, because `isAuthenticated` is a
session-_existence_ probe: the dead token is still in the store, guest keep-alive never re-logs in,
and every screen shows its own generic failure until the terminal-expiry path ends the session 30
seconds later with no attribution.

**The sign-in requests are watched for it**, because the SDK's controller drops the reason: it
ignores the `error` of an `auth.update` answer, and `auth.refresh()` rejects with a bare
`Error('auth.refresh failed: server')`. [`watchRevokedSignIn`](../../src/socket/watchRevokedSignIn.ts), installed by
`bootstrapSocketConnection`, wraps the slot client's `request` and reads each answer itself: an `auth.update`
that comes back with `state: 'failed'` and an `error`, or a rejected `auth.refresh` or `auth.switch`. It matches on the message, because the message is
the only place the fact exists: the socket carries the server error as text, with no status and no code.

- **Only a definite answer counts**: `session revoked` (the approver's too), `pairing revoked`, `device unlinked`. A
  timeout, a 5xx, `invalid sign`, an expired token or a socket that is down never ends a sign-in here; those keep
  the SDK's retries and the terminal-expiry path.
- **Only an answer about the sign-in held now counts.** The token is noted when the request goes out, and
  the answer is dropped unless the controller and the session store both still hold it. A guest session is
  logged out on purpose when its person signs in, so a late answer about the guest is ordinary, and the
  controller's own state does not tell it apart: the new sign-in can be `failed` for a reason of its own.
- **`device unlinked` is confirmed with `auth.update`.** Only that request clears the server's mark; ending on
  the refusal of a refresh would leave the mark for the next sign-in on this device. It is
  asked once per token: when that update fails for a reason of its own, the next such refusal ends the sign-in.
- **Only the relay slot ends the account.** The delegate's `onSignInRevoked` ignores a cloud's answer; a
  cloud's credential is issued again from the relay. `switchSite` does not judge the refusal, because it runs on whichever slot is active.

Signed HTTP still cannot tell: the API Gateway 403 that carries the reason has no CORS header and reaches
the browser as a network failure. Nor is a revoke pushed: a device whose connection stays up learns of it at its next
renewal.

## Waking a wedged socket

[`recoverUnverifiedSockets(deps?)`](../../src/socket/recoverUnverifiedSockets.ts) is what an app
calls on its own foreground signal. It walks both kinds, skips unbound slots, and acts only where
`needsSocketKick(status)` holds — a slot that looks `verified` is left alone, because churning a warm
connection costs more than it fixes. For each one — except a slot on its first connection, below —
it disconnects with code 1000, re-registers from
the delegate when the slot was terminally expired (and closes the gate again), and reconnects. It
marks the slot with `noteResumeKick` before disconnecting and clears the mark after reconnecting, so
`socket_verify` records that attempt as a `resume` and no later one inherits it. Concurrent calls
share one pass through a `Coalescer`.

**A slot's first connection is left to finish.** A `handshaking` slot that has not begun to connect
yet (`idle`), or whose first connection since it was bound began less than `FIRST_CONNECT_GRACE_MS`
(10 s) ago, is skipped, with one log line, `[recoverUnverifiedSockets] leaving a first connect`,
carrying `firstConnectAgeMs`. The first connection belongs to whoever bound the slot — the boot, a
cloud switch — and an app's first foreground report arrives while it is under way: on a cold start
the phone shell reports `active` as soon as the page listens. Kicking there closed the boot's own
connect — a 499 for everything waiting on it — only to open the same connection again, and an `idle`
slot kicked while its boot was still fetching the registration opened its socket before the
`device.save:ok` listener was attached.

- **A reconnect is kicked however young.** It is the SDK's backoff-driven retry, and the kick is what
  restarts it at once with the backoff reset — after a network comes back, say.
- **The grace is ten seconds.** A first connection that opens normally is verified in a second or
  two. One older than that has stalled — on a link that is not up, or waiting for a handshake reply
  the SDK would give half a minute — or was under way when the app was suspended. The age comes from
  the socket manager's `firstConnectSince(key)`, read on the wall clock so a suspension counts, and
  such a slot is kicked as before.
- **An `expired` controller is kicked whatever its age**, and so is a `closed` slot waiting out its
  reconnect backoff, since connecting it now is the point.

[`recoverSocketsOnResume(deps?)`](../../src/socket/recoverUnverifiedSockets.ts) is the same pass
plus a **liveness probe** for the `verified` and `stale` slots it leaves alone (`needsLivenessProbe`;
a first connection it spares is not probed either), and it is what apps/web and the phone shell's
runtime call. After a suspension a half-open connection keeps the flags of
the handshake it completed before, so it reads verified while nothing reaches the server; left to the
SDK keep-alive it closes 40–80 s later, and every refetch sent on that foreground fails with it.

- **One `system.ping` per verified slot, 3 s timeout** (`RESUME_PROBE_TIMEOUT_MS`). All probes are
  sent before the first kick and run side by side, so the pass waits one timeout, not one per slot.
  The app's own throttle (5 s) and the shared `Coalescer` keep it to one ping per slot per foreground.
- **Only silence recycles.** A slot is recycled when its ping timed out (408), no frame at all arrived
  from it during the wait, and the slot still holds the same client reading `connected`. A refusal is
  an answer; a 499 or 503 means the socket already closed and its reconnect controller has it.
- **The recycle is the kick's**: `noteResumeKick`, disconnect, connect, `clearResumeKick` — with close
  code 1000 and reason `wake-probe` instead of `wake-recovery`, so `socket_request` can tell a probe's
  recycle from a kick's ([transport socket § closeReason](../../../transport/docs/socket/README.md#why-a-socket-closed-closereason)).
  A verified slot's controller is not `expired`, so nothing is re-seeded.
- **Nothing waits for the probe.** The app's foreground refetches go out at once. On a zombie they fail
  when the probe recycles the slot, about 3 s in, and the re-verify edge the screens already listen to
  fetches again. Waiting would add a round trip to every healthy resume to save one failed request on
  a rare one. The trade-off and the alternatives are in ADR-0213.
- **One log line per pass**, `[recoverUnverifiedSockets] probed`, with each probe's `kind`, `cid`,
  `outcome` (`answered`, `heard`, `closed`, `refused`, `recycled`) and round trip. A false recycle of
  an idle slot rejects no request, so `socket_request` never sees it; this line is where the timeout
  is judged.
- **A failed re-seed still reconnects.** The disconnect stopped the SDK reconnect controller and only
  `connect()` re-arms it, so an error from `getAuthRegistration` is logged and the reconnect runs
  anyway rather than leaving the slot closed.

`recoverUnverifiedSockets` keeps its narrower behaviour for the callers that use it (admin).

## What not to do

- **Do not add a second `auth.update` or refresh sender.** The absence tests will fail, and the reason they exist is in "Who owns what".
- **Do not branch on `disconnected` in `onAuthState`.** The controller does not emit it.
- **Do not remove the `device.save:ok` gate** until the SDK offers a device-gated handshake. The first `auth.update` is not retried, so getting it wrong ends at `expired` with no recovery.
- **Do not drop the `token === auth.token` guard** in `reauthenticateActiveSocket`. Removing it turns every SDK refresh writeback into a re-authentication.
- **Do not give the relay guard a `kind` option**, and do not point the cloud guard at a refresh. The two recover by different means and each has a hook that says so.
- **Do not act on the first `expired`.** Offline and stuck look identical at that moment, and one of them costs the user their session.
- **Do not restate `5 * 60_000`.** Read `SDK_REFRESH_CYCLE_MS`, so changing the cadence moves all three margins with it.
- **Do not address auth by kind.** `'relay'`/`'cloud'` name a role, and the role `cloud` names one cloud only when one is committed. Pass the slot key; the kind is `kindOf(key)` when a log needs it.
- **Do not write a non-committed cloud's refresh into the session store.** The store is the committed cloud's; `commitRefreshedToken` decides where a writeback lands when it runs, and the cache is the only right answer for any other cloud.

## Notes for implementers and tests

- Twenty of the twenty-two source files in `socket/` have a matching `*.test.ts`; `reauthDelegate.ts` and `types.ts` do not. The command is what answers whether they pass.
- Everything takes its dependencies as an argument with a lazily resolved default — `AuthSignalDeps`, `RecoverUnverifiedSocketsDeps` (shared by both wake passes), `RequestRelaySessionRefreshDeps`, `RelayExpiryDeps`. A test injects; it does not reset a module. The one that does need a reset seam exposes it, `resetRelayRefreshCoalescing()`, which also runs at logout.
- `deriveAuthStatus` is pure and its test is a truth table. If you change a branch, change the table — it is the drawing above in executable form.
- The terminal-expiry confirmation uses real waits. Inject `wait` and `readStatus` through `RelayExpiryDeps` rather than reaching for fake timers across a `Coalescer`.
- Nothing in this package imports the package barrel — eslint refuses it — so in-package callers import by concrete path, which is what keeps the barrel out of the cycle `sessionDelegate → renewers → renewCloudSession → sessionDelegate`. The barrel leaves out what nothing above imports: `alignSessionSite.ts`, `authIdRegistry.ts`, `revokedSession.ts`, `watchRevokedSignIn.ts` and `renewCloudSession.ts`. `reauthDelegate.ts` exists only to hold the seed-and-sign half of the delegate outside that ring.
- The per-cloud paths — a registration, a signature, a writeback, a renewal or a terminal expiry for a cloud that is not committed — have no caller in a running app until something binds such a slot. They are proved by the unit tests of `sessionAuthAdapter`, `cloudTokens`, `renewers`, `renewCloudSession`, `CloudCredentialGuard` and `cloudStore`; a change there is a change to a contract the next steps build on.

## Further reading

- [signing.md](./signing.md) — the per-server `authId`, the signature, the writeback, and the `authId` registry
- [transport docs/socket/](../../../transport/docs/socket/README.md) — the slots these controllers sit on, and the binders that call this wiring
- [docs/session/](../session/README.md) — where the registration material and the writeback land
- [transport docs/http/](../../../transport/docs/http/README.md) — the staleness port that asks this layer whether a signature can be trusted
- [signing.md § The formula](./signing.md#the-formula) — the HMAC itself
