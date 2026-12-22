# @chatic/http

**Everything about making an HTTP request, and nothing about what the request is for.** It owns the
two request executors and the policy wrapped around them — failure classification, credential
attribution, recover-and-retry-once, structured network logging and the `bypass` opt-out — plus the
request transport they run on (with its SigV4 signer) and the per-domain wire vocabulary in
`gateways/`.

The other side of this boundary is [`libs/core/data`](../../core/data/docs/remote/http.md), which describes the
same gateways from the caller's side: which methods each domain `Pick<>`s and what it does with the
response.

## Purpose

This lib is a leaf. It imports **nothing** from `@chatic/*` and reads **no** environment, so it can
be built and tested without a session, a config, a logger or a browser. Everything it cannot know
for itself arrives through `HttpRuntimePorts`.

```bash
grep -rn "from '@chatic/" --include='*.ts' libs/foundation/http/src    # must print nothing
grep -rn "import.meta" --include='*.ts' libs/foundation/http/src       # must print nothing
```

Consumers see the `@chatic/http` barrel and nothing else. `tsconfig.base.json` maps
`@chatic/http` alone — there is no `@chatic/http/*` entry, so a deep import does not resolve.

What this lib does **not** own: endpoints, credentials, sessions and the log sink implementation
(`libs/runtime/core`, injected as ports); domain mapping and caching (`@chatic/data-*`); the lemon HMAC
signature ([`@chatic/auth`](../../core/auth/docs/socket/signing.md#the-formula)); the socket transport
(`@lemoncloud/chatic-sockets-lib`).

## Design principles

1. **Zero `@chatic/*` runtime dependencies.** Endpoint resolution, credential staleness, credential
   recovery, the log sink and the logout reaction are all `HttpRuntimePorts` members.
   The third-party runtime dependencies are `axios` (the request itself) and `@noble/hashes` (the
   signature's hashing).
2. **No env read, no stored credential.** `createRequestTransport` takes `RequestSigningPorts` —
   `credential()`, `identityToken()`, `region()` and an optional `onUnsigned()` — and calls them at
   send time, so the transport keeps no copy of anything. The bindings and the singleton live in
   `transport/src/http/transport.ts`, which points them at the session's relay token. A token the
   socket renewed is therefore the one the very next request signs with.
3. **No HTTP refresh exists.** The transport has no refresh, no expiry clock and no token store.
   Refresh ownership belongs to the socket `AuthController`, whose writeback re-mints the credential
   the ports read. `gateways/refreshAbsence.spec.ts` makes the matching check on path strings: no
   gateway source file may contain a `/refresh` route.
4. **Destination and signing are independent.** `HttpRoute` picks the signing material, `baseURL`
   picks the host. There is no `'cloud'` route — a request to a cloud backend is relay-signed (or
   unsigned) and carries its own `baseURL`. The one request that ever signed with a delegated cloud
   credential was the cloud HTTP refresh; ADR-0070 deleted it, and the SigV4 executor and its
   credential ports went with it.
5. **Side effects go behind a port.** The lib decides `shouldLogout` and reports it through
   `onAuthFailure`. It never alerts, redirects, logs out or writes to a store.
6. **Fields reach the sink raw.** `redactSensitive`/`truncate` live in `@chatic/logger`, which this
   lib may not import, so `withNetworkLog` passes unmodified values and the sink applies them. This
   is a deliberate departure from ADR-0070's folder sketch, taken to keep the dependency rule above.
7. **Contracts are interfaces, implementations are classes with constructor injection.**
   `HttpClientImpl` never escapes `createHttpClient`; consumers hold `HttpClient`.

## Scope

**In** — the request path (`client.ts`), the request-builder surface it drives, error
classification and credential attribution/recovery, the structured network log and the `bypass`
contract, the request transport and its SigV4 signer, and the wire vocabulary for 7 domains — plus `TelemetryPolicyHttpGateway`,
the port the statistics sampling policy is read through. The server has no route for it yet, so its
only implementation is a static stand-in that answers "statistics off"
(`createStaticTelemetryPolicyHttpGateway`); the HTTP one replaces it behind the same port.

**Out** — `HttpRuntimePorts` implementations (`libs/core/transport/src/http/`), view→domain mapping and
cache writes (`@chatic/data-*`), `calcSignature` (`@chatic/auth`), and the socket axis entirely.

## Structure

```mermaid
flowchart TD
    classDef ext fill:#ffffff,stroke:#d9d9d9,stroke-width:2px,color:#595959,stroke-dasharray: 5 5;

    DS["HttpDataSource × 7<br/>@chatic/data-*"]:::ext
    SA["@chatic/auth · @chatic/runtime report"]:::ext
    HM["HttpManager · transport.ts<br/>@chatic/transport"]:::ext
    AX["axios"]:::ext

    GW["gateways/ × 7<br/><i>path · method · pinned params</i>"]
    CL["client.ts — HttpClient<br/><i>attribute · recover once · report</i>"]
    ERR["error/<br/><i>classify · stamp · recover</i>"]
    LOG["log/withNetworkLog"]
    AD["adapters/HttpExecutor"]
    TR["transport/RequestTransport<br/><i>build · sign at send time</i>"]
    SG["signing/sigV4"]
    PORTS["ports.ts — HttpRuntimePorts"]

    DS --> GW
    SA --> GW
    GW -->|"resolveEndpoint · execute*"| CL
    CL --> ERR
    CL --> LOG
    CL --> AD
    CL -.->|"reads"| PORTS
    HM -.->|"implements"| PORTS
    HM --> TR
    AD -.->|"RequestSurface"| TR
    TR --> SG
    TR --> AX
```

**The request path never reads credential material.** `client.ts` only drives the
`RequestSurface` it was handed; the closest it gets is asking a port the yes/no question "was this
route's credential already past its expiry?". That is why `HttpRuntimePorts` has no `getCredential`
and no `getIdentityToken`, and why an unsigned request can never be attributed to a lapsed
credential. The credential is read in one place only: `RequestTransport`, through
`RequestSigningPorts`, at the moment a signed request is sent. The one session value the client holds
is the `sessionKey` it compares before a replay; it is never logged or sent.

**The signer is a port, not a library.** `signing/sigV4.ts` (`signRequest`) reproduces the output,
byte for byte, of the SigV4 client that lemon-web-core 1.5 vendored and this app signed with before
it. That client is not textbook SigV4 — it signs `Accept` and `Content-Type` alongside `host` and
`x-amz-date`, hashes the body as `JSON.stringify` of whatever was passed, and escapes the query and
path by its own rules. The gateway has accepted exactly those bytes for years, and a rejected
signature surfaces only as a status-less network failure, so `sigV4.spec.ts` pins the output against
signatures lemon-web-core itself produced. Hashing is `@noble/hashes`, synchronous, because Web
Crypto exists only in a secure context and a development build on an Android emulator
(`http://10.0.2.2`) is not one. A signed request also carries the identity token as
`x-lemon-identity`; with no credential at all it goes out unsigned and `onUnsigned` is told.

`policy/retry.ts` is not on the arrows above. `withRetry` and `withTimeout` are exported and
**nothing in the repo calls either** — `apps/web` and `apps/mobile` each carry their own unrelated
`withTimeout`. The retry the request path actually performs is the recover-once in `client.ts`.

```bash
grep -rn "withRetry\|withTimeout" --include='*.ts' --include='*.tsx' apps libs | grep -v node_modules
```

### A signed request whose credential has lapsed

```mermaid
sequenceDiagram
    participant G as gateway
    participant C as HttpClientImpl
    participant P as HttpRuntimePorts
    participant L as withNetworkLog
    participant E as HttpExecutor

    G->>C: executeSignedRelayRequest({ method, baseURL, body })
    C->>L: wrap (unless bypass: ['networkLog'])
    L->>E: buildSignedRequest → setParams → setBody → execute
    E-->>L: rejects with a status-less ERR_NETWORK
    C->>P: isCredentialStale('relay')?
    P-->>C: true
    C->>C: stamp the error (staleCredentialMarker)
    L->>P: logSink.error(NET, "… failed (ERR_NETWORK)", fields)
    C->>P: recoverCredential('relay')
    P-->>C: true
    C->>E: send the SAME request once more
    E-->>C: { data }
    C-->>G: throwIfApiError(data)
```

If the replay fails too, `run` stops there — a second failure after a successful re-mint means the
credential was not the problem. Only then does `reportAuthFailure` run, and only if
`classifyError` says `shouldLogout`.

The replay also stays inside the session that sent the request. `run` reads `sessionKey(route)` before
the first send and again after `recoverCredential` answers `true`. Renewal can wait for a relay
handshake, and a logout followed by another account's sign-in can happen during that wait. The replay
is signed when it is sent, with whatever credential is current, so it would go out as the new session.
When the two keys differ, `run` throws the request's first error and does not replay it. That error is
the stale-credential one, which never reports a logout, so the new session is left alone. `run` logs one
`debug` line carrying `SESSION_CHANGED_ERROR_CODE` and no key (none when the request bypasses the network
log), and the transport's sink does not count that line as a request sample. Only signed requests read
the key. Without the port, or when the first key is `null` (no session yet), the replay goes out as before.

### The request surface

Two interfaces are defined by what they leave out.

| Interface          | Has                                   | Deliberately absent                                            |
| ------------------ | ------------------------------------- | -------------------------------------------------------------- |
| `RequestBuilder`   | `setBody` · `setParams` · `execute`   | anything that cancels, aborts or times out a request in flight |
| `RequestTransport` | `buildRequest` · `buildSignedRequest` | login, logout, refresh, a token store — any session state      |

**There is no request cancellation anywhere in this lib.** No `AbortSignal` reaches the builder, and
`withTimeout` (unused, see above) rejects the caller's promise while the request keeps running. A
caller that must discard a late response guards it with a generation check of its own; it cannot
call the request off.

### Directories

```text
libs/foundation/http/src/
├── index.ts                     public barrel — 14 `export *` lines, no named re-exports
├── client.ts                    HttpClient, HttpRequestOptions, createHttpClient, throwIfApiError
├── ports.ts                     HttpRoute + HttpRuntimePorts — the whole injection surface
├── adapters/requestExecutor.ts  the 3-method RequestBuilder surface + HttpExecutor
├── transport/requestTransport.ts createRequestTransport — plain and signed requests, signing ports
├── signing/sigV4.ts             signRequest — the SigV4 signature, pinned by golden tests
├── gateways/                    7 domain gateways + the telemetry-policy port + types.ts + index.ts
├── error/                       classify · credentialStale · attribution · recovery (4 files)
├── log/networkLog.ts            withNetworkLog + the HttpLogSink contract
├── log/apiRequest.ts            endpointTemplateOf · apiBackendOf · statusClassOf · toApiRequestSample · createPerMinuteCap
├── policy/                      bypass.ts · retry.ts
└── utils/browserNetwork.ts      isBrowserOffline — the only place this lib reads `navigator`
```

26 production files, 19 spec files. Names you cannot guess from a filename:

- **`gateways/pairingTypes.ts` is temporary.** It holds the `/pairings/**` wire types, copied from
  the backend because no published `@lemoncloud/chatic-backend-api` carries them yet. The app keeps no
  copies of server types otherwise: when a release with them is published, the file is deleted and
  its importers switch to the package. It must not grow past what the server declares.
- **`RelayCloudView` / `RelayCloudBody` (`gateways/clouds.ts`) are temporary too.** They add the one
  field the relay put on a cloud after the backend types this app is pinned to — `miniAppUrl`, the
  owner's mini app link. Only the next major of `@lemoncloud/chatic-backend-api` declares it; when the
  app moves to it, the two aliases go and `CloudView` / `CloudBody` are used as they are.
- **`HttpClientImpl` has no file of its own.** It is private to `client.ts`, and `createHttpClient`
  is the only thing that constructs it.
- **`HttpLogSink`, `NetworkLogFields` and `HttpMethod` live in `log/networkLog.ts`**, not in
  `ports.ts`, even though `logSink` is a port member.
- **`HttpGatewayExecutor` (`gateways/types.ts`) is an alias for `HttpClient`.** There is no separate
  executor type for gateways to be built against, and no route-dispatching `request()`.
- **`staleCredentialMarker` (`error/credentialStale.ts`) is a process-wide singleton.** It is
  stateless — the stamp lives on the error object under a non-enumerable key — so any client
  instance's stamp is readable by `classifyError`.
- `RequestSigningPorts`, `RequestTransport` and `TransportRequestBuilder` all live in
  `transport/requestTransport.ts`; `SigningCredential` lives in `signing/sigV4.ts`.

## Constraints worth knowing

- **A body-less command still sends `{}`.** The signer signs a missing body as `{}`, so a `DELETE`
  sent with no body fails the gateway's signature check, and the refusal reaches a
  browser without CORS headers, so it looks like a bare network error. The relay gateway also refuses a
  `POST` with no body at all, so the `/pairings` commands send an empty object too.
- **An error carrying a record is opt-in.** The default stays "an `error` in a 200 body is a failure";
  only a caller that passes `allowRecordError` gets the body untouched. `POST /clouds/{id}/release`
  does, because the response is the record and a cloud that failed provisioning keeps its trace in its
  own `error` field. `POST /clouds/{id}/workspace` does not: a failed slot request comes back as a
  record carrying `error` and is rejected like any other API error, since the caller has nothing to
  read from a failed retry.
- **A signature failure with no status is not retried and not a logout.** A server-side "signature
  verification" failure arrives as a plain `Error` with no HTTP status, so it is judged from the
  message. Re-signing the same material fails the same way, so retry is cut off, but the session is
  not torn down: if the socket's refresh renews the material the state is recoverable. A 403 that does
  carry a status keeps the logout policy. A client-side timeout (`TIMEOUT:` prefix) is a different case.
- **Recovery never replaces the original failure.** If re-minting the credential throws, that is a
  failed recovery, and the caller still gets the request's own error; swapping it would hide why their
  call failed behind a detail of the refresh path.
- **The stale stamp is invisible and best effort.** It lives under a non-enumerable key so it never
  reaches a JSON-serialised report or a log field, and stamping a non-object throw (a string, `null`)
  is a silent no-op, because failing to annotate must never replace the original failure.
- **The network log stays small and readable.** Successful entries carry no response body (they are
  bulk, and every entry is now a candidate for upload); failures keep theirs. The status or transport
  code is put in the message itself, because a breadcrumb line is read without expanding fields and
  "failed" alone does not say whether the server refused the call or it never left.
- **`api_request` statistics are templated and capped.** `endpointTemplateOf` keeps the path only and
  replaces id segments (numbers, `0` included, UUIDs, prefixed ids such as `U:1002053`, long opaque
  tokens) with `:id`; the host is left out because cloud backends each have their own and one group per
  cloud would split the statistic. `apiBackendOf` says `relay` or `cloud` instead, so the same path on
  the relay and on a cloud backend stay apart; a cloud backend that shares the relay's host reads
  `relay`, and the OAuth and in-app-purchase hosts get no `backend`. `createPerMinuteCap` is a fixed
  one-minute window that keeps the first requests, so run start and foreground return are
  over-represented; read the statistic with that in mind. Attribute values are cut at 100 characters.
- **Admin calls may name another stage's relay; the app's own never do.** Only the admin gateways
  take `options.endpoint`, so the console can compare stages. A call the app makes about its own
  account must not leave the relay it authenticated against, which is why the override is per call and
  not a client mode.
- **Subscription and membership rules the gateway pins.** `memberships/0/drops` takes the final set of
  clouds to drop, not a delta: a cloud left out has its mark cleared and an empty list clears all, and
  the relay answers 403 when a listed cloud is not the caller's. The admin cloud list is a separate
  gateway method from `CloudHttpGateway.list` (which pins `view: 'mine'`), sets `valid: 0` to override
  a server default that hides expired clouds, and filters by `ownerId`; the relay reads `userId` only
  in its `mine` branch, so an admin list filtered by it would return everyone. The admin refund is a
  full refund of the last paid charge with immediate expiry, no partial and no undo; the relay answers
  409 when there is nothing paid to refund and refuses an empty `reason` with 400. A card the company
  declines on `start` answers 403 `INVALID PAYMENT` with nothing saved.
- **`?sandbox` is a per-call development tool.** On a payer-scoped call it sends the request to the
  payment server's mock provider (any card accepted, nothing charged, the subscription marked mock),
  and the relay does not refuse it on production, so a caller sends it only where it means to. Card
  calls read it per call, not from a record, so every card call of a sandboxed payer needs it; `start`
  also takes `interval` (`10m`, `1h`, `1d`), read only together with `sandbox`.
- **Cloud limits.** A cloud update body for an owner is limited by the relay (an owner may change
  `miniAppUrl` alone), and `POST /clouds/0/make`
  pins `auto: 1` because the default `auto=0` would create the record without enqueueing provisioning.
- **Log upload address is read per call.** A deep link (`?_backend=`) can point the session at another
  relay after the gateway is built, and its logs must follow it to that relay's archive stage, so the
  configured archive address is empty while the relay is replaced and the address is derived from
  the live relay. A configured archive belongs to the build's relay, and a dev session's logs must not
  land in prod.

## Usage

Consumers do not call `HttpClient` directly. **The entry point is a gateway**, which owns the path,
the method and any parameter the caller is not allowed to choose.

```ts
import { createCloudHttpGateway } from '@chatic/http';

const clouds = createCloudHttpGateway(httpClient);

// GET {relay}/clouds/0/list?view=mine — `view` is pinned by the gateway, not the caller
const { list } = await clouds.list({ page: 1 });
```

Building the client itself is a one-liner, and `@chatic/runtime` is its only intended caller.

```ts
import { createHttpClient, type HttpRuntimePorts } from '@chatic/http';

const ports: HttpRuntimePorts = {
    resolveEndpoint: route => ENDPOINT_RESOLVERS[route](),
    // Every member below is optional. Omitting them costs a feature, never a request:
    // no attribution, no recovery, no logging, no logout report.
    isCredentialStale: route => credentials.isStale(route),
    recoverCredential: route => credentials.recover(route),
    sessionKey: route => credentials.sessionKey(route),
    logSink,
    onAuthFailure,
};

const client = createHttpClient(requestSurface, ports);
```

### Wiring

This lib assembles nothing of its own. `libs/core/transport/src/http/` is the composition root.

```text
transport.ts   createRequestTransport(ports)  → the relay transport, bound to relayStore (lazy singleton)
factory.ts     createHttpManager(webTransport, new SessionCredentialAdapter(credentialFreshness))
                 └─ HttpManager.ts  binds resolveEndpoint / logSink / onAuthFailure
                      └─ createHttpClient(requestSurface, ports)   ← this lib
gateways.ts    create*HttpGateway(getHttpManager())  → one instance per domain, cached
```

`SessionCredentialAdapter` exists because the two sides key differently: the port asks by
`HttpRoute`, session freshness answers by credential owner, and relay is the only signed route — so
the adapter folds every route onto relay. Its `sessionKey` is the stored relay token's `$auth.id`: an
`auth.refresh` keeps it (the refresh merge holds the stored `$auth`), while a logout clears it and every
new sign-in, a guest's move to an account included, writes a new one. `@chatic/data-*`'s `httpFactory` consumes the same gateway
instances through `Pick<>`s.

## Scenarios

### 1. An unsigned relay call

`oauthGateway.login` → `executeRelayRequest` → `buildRequest`. No credential is involved, so a
failure is never attributed to one no matter what `isCredentialStale` says. Login, registration,
alias lookup and invite login are the whole unsigned set.

### 2. A signed request that lands on somebody else's host

`oauthGateway.exchangeToken({ baseURL, body })` posts to `{baseURL}/oauth/exchange-token` — the
target cloud's backend, which is not the session's own host and is not yet selected. It is signed
with the **relay** credential through `executeSignedRelayRequest`. `inviteInfo` and `loginInvite`
work the same way. This is principle 4 in one call: the host came from the caller, the signature
came from the route.

### 3. A 200 body that carries `error`

`throwIfApiError` turns `{ error: 'NOT_FOUND' }` in a successful response into a thrown `Error`, and
`withNetworkLog` escalates that entry from `debug` to `warn`. Two endpoints opt out with
`allowRecordError`, because for them `error` is a column rather than a verdict:

- `POST /clouds/{id}/release` — a cloud keeps its last provisioning trace in its own `error` field,
  and the response **is** that record.
- `POST /hello/report-bulk` — the body reports per-entry drops (`{ total, dropped, list }`).
  Promoting it would make the uploader resend a batch the collector already accepted. This route and
  `/hello/report` go to the archive service, not the relay, and keep the relay signature. The address
  is the caller's `archiveEndpoint` option when it returns one; otherwise `archiveEndpointFor` swaps
  the relay address's `/dou-<stage>` segment for `/arc-<stage>`, and a relay with no such segment (a
  local backend) is used as it is.

### 4. A lapsed credential, attributed and recovered

The failure this exists to catch does not look like an auth failure. API Gateway rejects a stale
SigV4 signature at its IAM layer, and that 403 carries no `access-control-allow-origin` header — so
the browser withholds the response and the app sees a status-less `ERR_NETWORK`. No status-based
rule can tell it from an outage.

Route, signedness and credential state are known only at the moment of the call, so
`CredentialFailureAttributor` records the verdict on the error itself and everything downstream
reads it back: `classifyError` turns the stamp into `refreshRoute`, `PortCredentialRecoverer` acts
on it, and `client.run` replays the request once. Three things disqualify a failure from the stamp —
an unsigned request, a credential the port says is still good, and `navigator.onLine === false`
(offline kills every request the same way, and chasing a refresh the app cannot complete is worse
than reporting an outage).

Replaying a POST is safe here **only** because the rejection happened before any handler ran. That
is why the retry is gated on the stale-credential verdict rather than on the HTTP method.

### 5. A refusal the app has to act on

`onAuthFailure` fires only after the recovery branch has been decided, and only when
`classifyError` returns `shouldLogout: true` — an `INVALID_TOKEN`, an expired signature, or a 403
that survived whatever recovery was available. A lapsed AWS credential classifies as
`shouldLogout: false` on purpose: an hour-old tab is not a dead session. Network failures and 5xx
never reach the port at all.

The order matters and is part of the contract. While the store still reports the credential as
stale, even a 403 classifies as expiry (the stamp is checked ahead of every status rule), so the
same 403 only becomes a refusal on the attempt that follows a successful re-mint.

### 6. The one request that must not be logged

`reportGateway.uploadLogBatch` carries `bypass: ['networkLog']`. Logging it would close a loop: an
upload failure becomes an error entry, that entry joins the queue this call drains, and the next
flush carries the record of its own last failure — growing the queue on exactly the runs that cannot
empty it. It used to be a comment telling callers to assemble a different request; now callers do
not assemble requests at all, so there is nothing left to get wrong. It is the only `bypass` user in
the repo, and `networkLog` is the only rule the type allows.

## How to verify

```bash
npx tsc -b libs/foundation/http/tsconfig.json --force   # lib + specs, via the two project references
npx jest --config libs/foundation/http/jest.config.js   # 18 suites, 153 cases
```

- Type checking must be `tsc -b`. Inside a lib, `tsc --noEmit` checks zero files and succeeds, so
  passing it proves nothing.
- **The spec project is a separate program on purpose.** `tsconfig.lib.json` excludes `*.spec.ts`,
  and jest does not type check at all — the base sets `isolatedModules`, so ts-jest transpiles. A
  mock that no longer matches its interface surfaces as `… is not a function` at runtime unless the
  spec project is checked. `tsconfig.spec.json` emits to its own `dist/out-tsc/http-spec` so the two
  programs never write the same `.d.ts` path, and it must not set `module: "commonjs"` — the base's
  `moduleResolution: bundler` rejects it with TS5095.
- A stale `dist`/`out-tsc` produces phantom errors after a file moves or is deleted. `tsc -b` does
  not clean orphaned `.d.ts` files; `rm -rf dist/out-tsc` and look again.
- Jest runs under `jsdom`, so `navigator` exists. `isBrowserOffline` is written to read a missing
  global as "cannot tell" rather than as offline, because an offline verdict _suppresses_ credential
  attribution — a wrong one would silently disable it in every non-browser runtime.
- Downstream: a changed barrel identifier reaches `@chatic/data-*` and `@chatic/runtime` directly
  (14 import sites), and through them `apps/web`, `apps/desktop-web`,
  `libs/db` and `@chatic/mobile`. `.github/workflows/verify.yml` type checks all of
  those except `@chatic/mobile` — that one is for you to run by hand.

```bash
npx nx run-many -t typecheck --exclude=block-kit-builder,@chatic/mobile,chatic-deferred-link-cleanup
```
