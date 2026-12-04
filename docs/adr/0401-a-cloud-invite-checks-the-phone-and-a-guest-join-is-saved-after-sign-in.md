# ADR-0401: A cloud invite checks the phone, and a guest join is saved after sign-in

> Status: Accepted · Decided: 2026-12-04 · Scope: `libs/core/auth/`, `apps/web/`, `apps/desktop-web/`, `libs/foundation/config/`

## Context

A cloud invite link was enough to join: whoever held the link entered the cloud, whether or not they were the
person the invite was sent to. Joining also needed no account, so a cloud joined that way lived only on the device
that joined it. Signing in later did not carry it over, and the account's other devices never showed it.

The server now offers three things for this: a phone code bound to the invite (`send-code`, `issue-token`), an accept
call that takes the resulting token, and `link-guest`, which moves a cloud joined without an account onto the signed-in
account. It also lists the clouds an account joined.

## Decision

1. **A cloud invite that names a phone is accepted only after that phone receives and returns a code.** The code
   step sits between the invite screen and the accept call, and the token rides on the accept. Invites that name no
   phone, and invites with no cloud id, keep the old one-step accept.
2. **Accepting does not require signing in.** After a guest accept the room shows a card offering sign-in; once the
   person signs in, the clouds joined on this device are saved to the account with `link-guest`, one at a time.
3. **The device remembers which account a cloud was saved to** (`linkedAccount` on the cloud cache row). The cloud
   list joins the account's joined clouds with the device's, labels device-only clouds, and hides clouds saved to
   another account, with a count of how many are hidden.
4. **A 409 from `link-guest` gets one sentence covering both causes** (the cloud already holds this account as another
   member, or another account saved it first). The app does not ask the server which one it was.
5. **Both parts ship behind flags that default off**: `feature.auth.inviteAcceptPhoneVerify` and
   `feature.auth.guestCloudSave`, on in local and dev. With both off the screens are the ones before this change, and
   tests show it.

## Alternatives

- **Require an account before accepting.** Simplest to reason about, but it puts a sign-up in front of every
  first-time guest, which is the step the invite flow exists to avoid.
- **Save guest clouds silently at sign-in with no screen.** The person would not learn that a cloud moved to their
  account, and a cloud joined on a shared device would follow whoever signed in next.
- **Ask the server which 409 cause applied.** Both causes have the same remedy for the person, and the extra call
  would leak whether another account holds the cloud.

## Consequences

- The desktop app checks the phone on its invite preview and marks device-only clouds in the rail, but has no
  save screen yet; a desktop guest's clouds are saved when that person signs in on the web or mobile app.
- A device that never signs in keeps its guest clouds as before.
- Turning the flags on in production is a separate decision, after a person has walked through both flows.
