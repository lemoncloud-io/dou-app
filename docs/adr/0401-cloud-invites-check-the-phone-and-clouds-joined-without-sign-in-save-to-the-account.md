# ADR-0401: Cloud invites check the phone, and clouds joined without sign-in save to the account

> Status: Accepted (decision 2 amended by [ADR-0407](./0407-the-cloud-invite-offers-sign-in-before-the-accept.md) on mobile and web; decisions 2 and 3 amended by [ADR-0409](./0409-the-sign-in-offer-for-a-cloud-joined-without-sign-in-moves-to-home.md)) · Decided: 2026-12-04 · Amends: [ADR-0245](./0245-no-desktop-logout-takes-the-invited-clouds.md)
> for a cloud saved to an account · Scope: `libs/core/auth` (`invite/`), `apps/web` `features/{invite,auth,home,mypage}`,
> `apps/desktop-web` `features/auth` and its joined-clouds store, `libs/foundation/config` (`feature.auth.*`)
> · The module docs are [libs/core/auth invite](../../libs/core/auth/docs/invite/README.md),
> [apps/web cloud invite and save](../../apps/web/docs/feature/invite/cloud-invite-and-save.md) and
> [apps/desktop-web auth](../../apps/desktop-web/docs/auth/README.md#cloud-invites-the-phone-check-and-saving-to-the-account)

## Context

A cloud invite is accepted on the strength of the link alone. Only the 1:1 relay invite asks the
invitee to prove the phone number it was sent to; a cloud invite forwarded to the wrong person lets
that person in.

A person who accepts without signing in holds the cloud through the device's guest
([ADR-0156](./0156-an-invited-cloud-is-entered-with-the-invite-login-answer.md)). The cloud is the
device's: the person's account on another device never sees it, and removing the app or losing the
phone loses it. Nothing on screen says so; the list shows the cloud like any other.

The relay now offers three things this app did not use:

- a texted code can be exchanged for an **accept token** for one cloud (`delegate-cloud` with
  `purpose: 'invite-accept'`), and the invite login takes that token, so the server can check that the
  number on the invite is the number that was proved;
- **`link-guest`** attaches the membership a device guest holds in a cloud to the signed-in account;
- the cloud entry answer carries `linkable`, a hint that `link-guest` would probably succeed there.

Accepting and signing in stay two separate server steps. A texted code is kept in the same store for
both and erased on first use, so one code cannot accept and then sign in.

## Decision

1. **A cloud invite sent to a phone number is accepted only after that number is proved.** The invite
   screen has one button, Accept. It leads to a phone step ("Accept invite · 2 / 3") that shows the
   last four digits of the invited number, texts a code, trades the code for an accept token and sends
   the token with the invite login. The same screens serve a signed-in person and one who is not. An
   invite sent to an email address skips the phone step and is accepted as before. Nothing of the
   proof outlives the screen: the accept token and the code are never written to the device, so an app
   closed or reloaded between the proof and the accept starts again at the invite screen, code included.
2. **A person who is not signed in accepts without signing in and enters the room first.** Sign-in is
   never asked for before entry. Once in the room, a card that can be dismissed offers sign-in, with
   Google, Apple and phone number in that order. Google and Apple come first because they text nothing;
   phone sign-in opens with the number already proved and sends its code at once. A dismissed card does
   not come back in that room; the My page save row stays.
3. **Signing in from that card saves that cloud to the account automatically**, with `link-guest`. The
   person signed in for this room, so the save screen is not shown for it. It is shown afterwards only
   when other clouds remain to save. A failed save leaves the room usable and says once that the cloud
   could not be saved.
4. **Right after a sign-in, one screen offers to save the clouds this device joined without signing
   in.** The candidates are the device's unsaved clouds that the server's joined list does not hold;
   owned clouds, another account's and clouds opened by QR are left out. They start checked, `linkable`
   or not: `linkable` is a hint and never decides the outcome. `link-guest` is called for each in turn.
   A 200 marks the record as the account's, re-issues that cloud's session (the user is the same; the
   cached delegation is dropped and asked for again) and re-reads the joined list. A 409 shows "cannot
   save" and removes it from later candidates. A 403 or 404 hides the row. A network error or a 5xx
   offers a retry, which is safe because a repeated 200 returns the same answer. "Later" leaves a row on
   My page that reopens the screen.
5. **Each cloud record on the device names whose it is**: not saved, account A's, another account's,
   or opened by QR. A saved cloud belongs to its account. It is listed only while that account is
   signed in, hidden after logout (one line under the list says how many come back after sign-in), and
   hidden from any other account that signs in on the device. The server's joined list is the source
   for an account's clouds; a cloud that leaves it (the person left or was removed) leaves the device
   list too. A cloud accepted while signed in is recorded as that account's from the start. A record
   from an older build has no owner and is read as not saved; when signed in, one that is also on the
   server list is adopted as the account's. A link or a notification that leads to a hidden cloud opens
   the sign-in sheet when nobody is signed in, and, when another account is signed in, says only `이 계정으로는 열 수 없어요`
   (en `This account can't open it`) without naming the cloud. In a browser with
   several tabs, a tab that did not sign out redraws the list the next time it gets focus.
6. **A cloud the device joined without signing in is labelled "로그인 없이 참여"** (en `Joined without
sign-in`), with an ⓘ and a "저장" (`Save`) button on each such row. The joined section is the
   server's joined list merged with the device records the current sign-in state may see. Save calls
   `link-guest` at once when signed in; when not, it opens the sign-in sheet and saves the cloud once
   the sign-in lands. Screens never say "guest".
7. **A 409 is explained in one sentence that covers both causes** — the account is already in the
   cloud as another user, or another account accepted or saved first — because the server does not yet
   say which. The two are told apart when the server adds a field for the cause.
8. **The new screens sit behind two flags**, off by default and on in LOCAL and DEV:
   `feature.auth.inviteAcceptPhoneVerify` (decisions 1 to 3) and `feature.auth.guestCloudSave`
   (decisions 4 to 6). With both off the screens are as they were. Production turns them on once this
   build is in the stores.

## Alternatives

- **A server change so that one code both accepts and signs in.** One text instead of two for a person
  who signs in by phone after entry. Rejected: it changes the server's code store and its sign-in
  contract for a saving the app gets without it. The app chains the two steps, and `link-guest` ties
  them together; Google and Apple, offered first, text nothing at all.
- **Ask for sign-in before accepting.** It would save the cloud to the account from the start. Rejected:
  it puts a decision between the person and the room they were invited to, and turns one Accept button
  into a choice. Sign-in is offered after entry, once the person has what they came for.
- **List other accounts' clouds on a shared device.** Nothing would disappear after a sign-out.
  Rejected: on a device more than one person uses, it shows one person's rooms to another, and entering
  one fails anyway, because the server never granted that account the cloud.

## Consequences

- A person who signs in by phone from the card receives a second text. The first code was spent on the
  accept and cannot be reused.
- [ADR-0245](./0245-no-desktop-logout-takes-the-invited-clouds.md) kept every invited cloud listed after
  logout. That still holds for a cloud that was never saved, which is the device's and is listed in
  every sign-in state. A saved cloud is the account's and is hidden after logout until that account
  signs in again; the device keeps its record.
- A cloud that was never saved is still lost with the device. That is why the label and the Save button
  are always shown, and why My page keeps a save row.
- The server will later refuse an invite login without an accept token, once this app is in the stores.
  An older app then gets `accept token required`, which this app reads as "update the app". A customer
  cloud that does not yet know the new accept keeps accepting the old way, and the app does not tell the
  difference.
- A web tab signed in by pairing gets 403 from `link-guest`, so a paired session never shows the save
  screen.
- A person who no longer uses the invited number cannot accept (`invite phone mismatch`); the inviter
  has to send a new invite.
