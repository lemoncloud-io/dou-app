# ADR-0479: A revoked sign-in ends on the first socket answer that says so

> Status: Accepted · Decided: 2026-12-29 · Implemented: `fix/revoked-device-signs-out`
> · Scope: `libs/core/auth/src/socket/watchRevokedSignIn.ts` · `libs/core/auth/src/socket/revokedSession.ts` ·
> `libs/core/auth/src/socket/bootstrapSocketConnection.ts` · `libs/core/auth/src/socket/sessionDelegate.ts` ·
> `apps/web/public/locales/` · `apps/desktop-web/src/locales/`
> · Amends: [ADR-0081](./0081-revoked-relay-session-ends-on-auth-switch.md) decisions 2 and 4
> · The module docs are [libs/auth docs/socket](../../libs/core/auth/docs/socket/README.md#ending-a-session)
> and [apps/web pairing](../../apps/web/docs/feature/pairing/README.md)

## Context

Signing another device out from the devices screen left that device signed in, while the screen said it
was signed out right away. Two things cause it.

1. **The server does not tell the device.** A revoke marks the session revoked and takes the device from
   its owner, but the open connection is neither closed nor notified.
2. **The app did not listen when it was told.** After a reconnect the relay refuses the sign-in and names
   the reason: `auth.update` answers `state: 'failed'` with `error: '403 NOT ALLOWED - session revoked …'`,
   and `auth.refresh` is refused with the same text. ADR-0081 found that only `auth.switch` carries the
   reason, because the SDK's controller drops it for the other two. The device then went through retries and
   confirmation windows, and a reconnect in between could start them over.

## Decision

1. **The relay slot reads the answers to `auth.update`, `auth.refresh` and `auth.switch` itself** and ends the
   sign-in on the first one that says `session revoked`, `pairing revoked` or `device unlinked`. A
   `device unlinked` from a refresh is asked again with `auth.update`, which clears the server's mark, once per token.
2. **Nothing else ends it there.** A timeout, a 5xx, `invalid sign` or an expired token keeps the retries.
3. **The answer must be about the sign-in held now.** The token is noted when the request goes out, and both
   the controller and the store must still hold it when the answer comes. That is why the client's `request` is
   wrapped: an incoming message does not say which sign-in it answers.
4. **The guard against a second teardown follows the session, not the page.** It was a flag for the page's
   life. The native runtime outlives a sign-out, so a second revoke there would have been ignored.
5. **A cloud's answer never ends the account.** `switchSite` ended it on any `session revoked`, also when
   the active slot was a cloud's. That check is gone; the relay slot's own covers the relay.
6. **The copy says what happens**: the device is signed out the next time it connects. "Right away" can
   return when the server closes the connection.

## Alternatives

- **Wait for the SDK to keep the server's error.** ADR-0081's next step. The answer is
  available now in the client's `request`, and an SDK change would only move the same text match.
- **Listen with `onMessage` and check that the controller failed.** Tried first. A new sign-in that failed
  for its own reason was ended by a late refusal of the previous one.
- **Ask the relay on a short timer whether the sign-in still stands.** It would sign an idle device out
  sooner. It costs every device a request at that rate for a rare event, and the server can push instead.
- **End the sign-in on any 403.** `invalid sign` is a 403 that a fresh registration repairs, so people
  would be signed out for a recoverable fault.

## Consequences

- A revoked device signs out as soon as it reloads, reconnects or comes back to the front with a new
  connection. An approver's sign-out now reaches its secondary devices the same way.
- A device whose connection stays up is still signed in until its next renewal. Only the server can
  shorten that, by closing the connection when it revokes.
- The match is on text, as in ADR-0081. If the server rewords it, the device falls back to the slower
  expiry path; it is never signed out by mistake.
