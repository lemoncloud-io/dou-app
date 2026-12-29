# ADR-0407: The cloud invite offers sign-in before the accept

> Status: Accepted · Decided: 2026-12-08 · Amended: 2026-12-29 (decisions 2 and 4: an unused invite to a room is accepted
> even in a joined cloud) · Amends: [ADR-0401](./0401-cloud-invites-check-the-phone-and-clouds-joined-without-sign-in-save-to-the-account.md)
> decision 2 and its rejected alternative "Ask for sign-in before accepting" · Scope: `apps/web`
> `features/invite` (`accept/`), `libs/runtime/react` (`useRelaySessionUser`) · The module docs are
> [apps/web cloud invite and save](../../apps/web/docs/feature/invite/cloud-invite-and-save.md) and
> [libs/core/auth invite](../../libs/core/auth/docs/invite/README.md)

## Context

ADR-0401 let a person who is not signed in accept a cloud invite first and offered sign-in only after
entry, from a card above the room. Signing in from that card saves the cloud to whichever account signs
in. A person who picks phone sign-in there gets the cloud saved to the phone number's account. When the
same person later signs in with Google, the server refuses to save the cloud again (409, the cloud is
already another account's), and nothing on the device can undo it.

A paired session (signed in through another device) cannot accept an invite or link a guest at all: the
server answers 403 to both. Before this change invite confirm still offered Accept, and with saving on
it would have offered sign-in too, so a person could start an accept or a sign-in that ends in an error
and mixes the approving account's clouds with a new account on one device.

## Decision

1. **Invite confirm offers sign-in before the accept** when the person is not signed in and
   `feature.auth.guestCloudSave` is on. One line ("sign in and accept to see this chat on your other
   devices too") and the Google, Apple and phone sign-in buttons sit above the buttons, which become
   Decline and "Accept without signing in". Accepting without signing in stays, and leads to the room and
   the sign-in card as ADR-0401 decisions 2 and 3 describe.
2. **A sign-in from invite confirm carries on with the accept.** The accept waits for the account and its
   joined list (or for that list to fail), then runs the signed-in accept with its phone step. It enters
   a cloud the account already joined without the accept only when the invite was used, names no room, or
   the account owns the cloud: the server puts a person into the invited room only in the accept, so
   skipping it for every joined cloud left them in the place without the room. The Accept button shows as busy while it waits. The save screen
   that a sign-in opens waits until the person leaves invite confirm.
3. **The phone sign-in on invite confirm fills no number.** The invite preview carries the whole invited
   number, and anyone holding the link can open this screen, so the app shows only its last four digits
   and does not prefill sign-in with it. A phone sign-in here texts twice: once to sign in, once to prove
   the invited number.
4. **A paired session is asked to log out.** Invite confirm offers no sign-in and no accept; one line says
   the device is signed in through another device and the invite needs a log-out first, and the button is
   Log out. A cloud the paired account already joined is entered as before, unless the invite is an
   unused one to a room: that needs the accept, which the server refuses.
5. **Only the mobile and web app change.** The desktop app keeps ADR-0401's order for now.

## Alternatives

- **Keep sign-in after entry (ADR-0401 decision 2).** The wrong-account save cannot be undone by the
  person, and the case is common: phone sign-in is offered on every card.
- **Only sign-in before accepting, no "Accept without signing in".** Puts a sign-in between the person
  and the room they were invited to, which ADR-0401 rejected for good reasons; the accept without sign-in
  stays.
- **Prefill the phone sign-in with the invited number.** Saves one text, but writes a full number on a
  screen anyone with the link can open.
- **Let a paired session accept and show the server's 403.** The person learns why only after trying,
  and a sign-in started from there leaves two accounts on one device.

## Consequences

- ADR-0401's rejected alternative "Ask for sign-in before accepting" is now taken, as an offer next to
  the accept, not instead of it.
- The signed-in account id is read from the session store with a subscription
  (`runtime.session.useRelaySessionUser`), so a sign-in that changes only the relay user is seen at
  once, also when the native app owns the session.
- The desktop app and the web app differ in this order until the desktop follows.
