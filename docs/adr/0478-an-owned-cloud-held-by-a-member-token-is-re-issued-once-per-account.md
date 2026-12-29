# ADR-0478: An owned cloud held by a member's token is re-issued once per account

> Status: Accepted · Decided: 2026-12-29 · Implemented: `fix/owned-cloud-after-guest`
> · Scope: `libs/core/auth/src/socket/reclaimOwnedClouds.ts` ·
> `libs/core/auth/src/session/delegationClaims.ts` · `libs/core/auth/src/session/cloudTokens.ts`
> · Amends: [ADR-0223](./0223-an-owned-cloud-also-cached-as-invited-is-re-issued-once-per-account.md) decision 1
> · The module doc is [libs/auth docs/socket](../../libs/core/auth/docs/socket/README.md#an-owned-cloud-held-as-its-invitee)

## Context

A device that used a cloud as a guest and then signed in as the cloud's owner kept showing "no places".
It replayed the guest's cached cloud token and never asked `delegate-cloud` as the owner. ADR-0223
repairs this only when the device still has the cloud's invited row, and named the gap itself: a guest's
token without a row is not repaired, and nothing in the app was known to produce it. It was then
reported on a device. A test that holds an ordinary guest token and no row reproduces it.

Two facts were not used before. The relay signs the role it issued for (`owner` or `member`) into the
delegation token, which the device keeps next to the cloud token. And the memo of a refused identity
change was keyed by cloud alone, so a refusal the guest got also answered the owner, with no request.

## Decision

1. **An owned cloud whose held delegation token says `member` is reclaimed too**, with the rules of
   ADR-0223: once per relay user, recorded only after a renewal asked as that user, 30 minutes of
   backoff after a failure.
2. **Anything else is not a mark.** A token that says `owner`, has no role or cannot be read is left
   alone, so the first run of a release makes no extra calls for clouds that are held correctly.
   ADR-0169 and ADR-0207 did not want to depend on how the server spells a role. The dependency is
   accepted here because it fails safe: an unknown spelling turns this mark off, and the other two stay.
3. **A refused identity change is remembered per relay user.** Another user signing in asks again.
4. **Only a failure of the user's own request backs off.** A renewal can join an exchange the guest
   started. When that one fails, the next trigger asks again at once.

## Alternatives

- **Drop every cloud token when the signed-in user changes.** The simplest rule, but it also drops the
  tokens of clouds the user is only invited into. The relay does not always lead an account back to the
  guest that accepted the invite: it may refuse, or the cloud may create a new empty user. Those clouds
  would be lost. ADR-0207 and ADR-0223 rejected it for the same reason.
- **Stamp each token with the relay user it was issued for.** This is ADR-0207. Entries without a stamp
  made every owned cloud ask at once, and it was rolled back.
- **Compare the delegation token's `uid` with the signed-in user.** The relay issues for the guest an
  account is linked to, so the two differ for correct tokens as well.

## Consequences

- One extra `delegate-cloud` exchange per account for an owned cloud held as a member. An owned cloud
  held as its owner costs one local decode.
- The app now reads a claim of the delegation token. It only decides whether to ask the relay again; the
  relay still decides who the user is.
- One narrow gap remains. A guest's exchange still on the wire when the catalog arrives, with nothing
  cached and no invited row, shows no mark until the cloud is opened.
- The gap ADR-0223 lists, a cloud socket that stays the guest's because it was mid-handshake at the
  re-issue, is closed. It was not rare: signing in binds the cloud's socket with the guest's token just
  before the new one arrives. `reauthenticateActiveSocket` now drops a connection that is still
  verifying the previous identity and opens a new one with the new token. It costs one reconnect. Asking again
  on the same connection was tried first, but the server may finish the guest's request last.
- The background place read is limited to once in ten minutes per user, no longer per socket. The guest's
  empty answer otherwise kept the owner's first read from being sent.
- A transient failure at sign-in still leaves the owner as a member for up to 30 minutes, as under
  ADR-0223.
