# ADR-0441: Relay renewal waits for a handshake in progress on a live link

> Status: Accepted · Decided: 2026-12-21 · Implemented: `fix/cold-start-credential-renewal`
> · Scope: `libs/core/auth` (`requestRelaySessionRefresh`), `apps/web-e2e` (`chaos/boot-expired-credential.spec.ts`)

## Context

`requestRelaySessionRefresh()` is the single entry point for renewing the relay credential. The HTTP
client calls it when a relay-signed request fails with an expired token, and replays the request once
when it answers `true`. It decided on the same tick: unless the relay slot could carry `auth.refresh`
right now, it returned `false`.

A user who comes back to the app after the stored credential lapsed starts with that credential. The
first signed reads (`GET clouds/0/list`, `GET memberships/0/mine`) go out while the relay socket is
already connected but still in its `auth.update` handshake. They fail with an expired token, the
recovery finds the slot `handshaking`, answers `false` at once, and the reads fail for good, although the
handshake finishes moments later and a refresh would then succeed. Production error logs showed this
cold-start 403 as most of the network errors on one mobile version.

## Decision

**When the link is `connected` and the relay slot is `handshaking`, renewal waits for the slot to verify,
bounded at `RELAY_HANDSHAKE_WAIT_MS` (10 s), reads the snapshot again and then decides as before.**

- The wait uses the socket manager's existing `waitUntilSlotVerified`; no new waiting mechanism.
- Every other case still decides on the same tick: a `verified` or `stale` slot starts `auth.refresh()`
  immediately, and `absent`, `expired`, a closed or connecting link, or a controller that settled as
  `failed` or `disconnected` (no verify will follow) answers `false` at once.
- The wait runs inside the attempt the `Coalescer` shares, so requests that fail together and the
  post-handshake staleness guard share one renewal.
- The wait ends only when the slot verifies or the bound runs out. A handshake that is rejected during
  the wait is seen only at the bound; the answer is then `false` with the same warning as before.
- No HTTP renewal path is added. `false` still means "get a socket back".

## Consequences

- A returning user's first signed reads are replayed once on the renewed credential instead of failing.
- A request that hits an expired token during a handshake now waits up to 10 s before it fails or
  replays. The bound equals the socket manager's default verify timeout (`DEFAULT_VERIFY_TIMEOUT_MS`).
- The boot order does not change; the wait is local to the renewal entry point.
- A web-e2e chaos scenario (`boot-expired-credential.spec.ts`) reproduces the cold start: a lapsed
  credential, a delayed handshake, and a server that refuses the lapsed credential until it is renewed.
