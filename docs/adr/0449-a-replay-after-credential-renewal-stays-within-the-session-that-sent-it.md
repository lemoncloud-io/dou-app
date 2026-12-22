# ADR-0447: A replay after credential renewal stays within the session that sent it

> Status: Accepted · Decided: 2026-12-22 · Implemented: `fix/credential-retry-session-guard`
> · Scope: `libs/foundation/http` (`client.ts`, `ports.ts`), `libs/core/transport` (`HttpManager.ts`,
> `factory.ts`), `libs/core/auth` (`relaySession.ts`, `utils/coalescer.ts`)

## Context

The HTTP client replays a relay-signed request once when it failed on a lapsed credential and
`recoverCredential` renewed it. The replay is signed when it is sent, with whatever credential the
store holds at that moment. Since [ADR-0441](./0441-relay-renewal-waits-for-a-handshake-in-progress-on-a-live-link.md),
renewal can wait up to 10 s for a relay handshake.

If the user logs out and a different account signs in during that wait, the first session's request
is replayed with the new session's credential: a test that swapped the credential inside the recovery
port saw the signing keys `['OLD', 'NEW']`. The web app reloads the page on logout, which ends the
pending request, but the Node runtimes (desktop, CLI) and the native runtime keep memory across a
logout, and a guest's sign-in to an account does not reload the web page either.

Separately, `resetRelayRefreshCoalescing()` had no production caller, so a renewal answer memoized
for one session could be handed to the next for up to 3 seconds. Calling it was not enough on its own:
`Coalescer.reset()` only cleared its fields, so an attempt still waiting for the handshake wrote its
answer into the memo when it settled, and cleared the in-flight attempt the next session had started.

## Decision

**The client replays only if the session is still the one that sent the request.**

- `HttpRuntimePorts` gains an optional `sessionKey(route): string | null`. `run()` reads it before the
  first send and again after renewal answers `true`. When the keys differ, the client throws the
  request's first error and does not replay it.
- A dropped replay does not call `reportAuthFailure`. The first error is a stale-credential error,
  which never reports a logout, so the new session is not torn down. One `debug` line records the drop
  with `SESSION_CHANGED_ERROR_CODE`; the key is never logged, the line honours the network-log bypass,
  and the transport's sink does not count it as a request sample.
- Only signed requests read the key: an unsigned request is never attributed to a lapsed credential,
  so it is never replayed.
- Without the port, or when the first key is `null` (signed out), behaviour is unchanged.
- The key is the stored relay token's `$auth.id`. An `auth.refresh` keeps it: the backend reissues
  tokens against the same auth record, and the client's refresh merge keeps the stored `$auth`. A
  logout clears it, and every sign-in (another account, or a guest moving to an account) writes the
  view wholesale with an auth record the backend minted for that sign-in. `identityToken` is not used:
  it changes on every refresh, so the guard would drop the replays the renewal exists for.
- `relaySession.clearAndRedirect()` calls `resetRelayRefreshCoalescing()`, which drops the memoized
  renewal answer and the shared attempt.
- `Coalescer.reset()` starts a new generation. An attempt that started before the reset still answers
  its own callers when it settles, but it no longer writes the memo or clears the in-flight attempt of
  the generation after it. `forgetResult()` keeps the generation, so an attempt in flight stays shared.
  The relay renewal is the only caller of `reset()`; the other `Coalescer` users never reset and are
  unchanged.

## Consequences

- A request from an ended session fails with its own error instead of running as the next account.
- A replay is still sent at most once, and the cold-start replay of ADR-0441 is unaffected: the same
  session keeps the same `$auth.id` across the renewal.
- A sign-in that links the current session to an account also writes a new `$auth`, so a replay that
  races it is dropped. The caller sees the original failure, as it would without a renewal.
- The key relies on the refresh merge keeping the stored `$auth`, including across a site switch
  (`auth.switch`), which runs right after the handshake. If that merge ever adopts the `$auth` a
  refresh returns, the key has to stay stable across a site switch, or the cold-start replay of
  ADR-0441 is dropped.
- No HTTP renewal path is added.
