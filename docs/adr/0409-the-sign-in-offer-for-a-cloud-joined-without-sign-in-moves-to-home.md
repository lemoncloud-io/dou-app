# ADR-0409: The sign-in offer for a cloud joined without sign-in moves to home

> Status: Accepted · Decided: 2026-12-08 · Amends: [ADR-0401](./0401-cloud-invites-check-the-phone-and-clouds-joined-without-sign-in-save-to-the-account.md)
> decisions 2 and 3 · Scope: `apps/web` `features/invite`, `features/home`, `features/channels` · The module doc is
> [apps/web cloud invite and save](../../apps/web/docs/feature/invite/cloud-invite-and-save.md)

## Context

ADR-0401 put a dismissable card above the room a person had just entered without signing in, with the
Google, Apple and phone sign-in buttons on it. The card sat between the person and the chat they came
for, it showed once per room rather than once per device, and it had no room to say which cloud a
sign-in would link to the account.

## Decision

1. **Home carries one card, the room none.** While the device holds a cloud joined without sign-in that
   is not linked to an account, the person is not signed in and the session is not paired, home shows one
   card above the room list with one button, "로그인하기", and a close icon. Closed, it does not come back
   on home. The My page row stays.
2. **The button opens a sign-in screen that names the cloud.** The screen shows the cloud that will be linked
   (the one open, else the one joined most recently) and the Google, Apple and phone sign-in buttons.
   Back returns to home and links nothing.
3. **A sign-in there links that cloud and returns to home.** The link is the same automatic `link-guest`
   as ADR-0401 decision 3. Its result is a toast; the save screen follows when other clouds remain.
4. **The action is called "연동" (link to the account)** in the copy this change adds; "옮기기"
   and "저장" are not used for it there.

## Alternatives

- **Keep the card in the room.** It covers the conversation the person was invited to, and a card per
  room repeats the same offer for every room of the cloud.
- **Put the sign-in buttons on the home card.** Three buttons in a card above the room list crowd home,
  and the card cannot also show which cloud is linked.

## Consequences

- A failed link is a toast, not a line replacing the card, because the card is on another screen.
- The phone number proved on accept is kept per cloud, not per room, so the sign-in screen can fill it.
