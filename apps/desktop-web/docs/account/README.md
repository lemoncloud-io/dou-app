# account

The account hub (`src/app/features/account/`): who the signed-in person is, the clouds they own, and
the terms and privacy policy. It is reached from the **Account** card at the top of the Settings page
and leaves through its back button, one level up each time.

| Route                                 | Page                       | Shows                               |
| ------------------------------------- | -------------------------- | ----------------------------------- |
| `/account`                            | `AccountHubPage`           | identity card and the entries below |
| `/account/clouds`                     | `CloudListPage`            | the clouds the account owns         |
| `/account/clouds/:cloudId`            | `CloudHubPage`             | rename, places entry, release       |
| `/account/clouds/:cloudId/places`     | `CloudPlacesPage`          | the places of that cloud            |
| `/account/clouds/:cloudId/leaves`     | `CloudLeavesPage`          | who left the cloud, letting back in |
| `/account/policies`                   | `PolicyListPage`           | terms, privacy                      |
| `/account/policies/terms`, `/privacy` | `TermsPage`, `PrivacyPage` | the policy text                     |
| `/account/devices`                    | `DevicesPage`              | devices and approved sign-ins       |

## The account is the relay account

"Account" here means the relay account, not the session's user inside whichever cloud is active. The
name and photo come from the relay token (`useRelayAccount`): reading it costs no request. Once per
relay verification the hook asks the relay gateway for the profile and patches the token with the
name, photo, email and linked sign-in slot (`link$`) that come back; if that call fails the token's
value stays on screen. The sign-in card below reads the `link$` that refresh brings. Screens that
ask what the person may do in the current cloud read the session's profile instead.

## The hub

- **Signed in** (the token names a relay user that is not a guest): an identity card with the photo (the name's initial
  when there is none), the name (or "unnamed" — also when the name is the bare UUID an account gets before it sets one, which the edit dialog does not prefill), and **Edit profile**. Below it, an entry for the
  owned clouds, then Notifications and Policies.
- **Guest** (no relay user, or a relay user whose `userRole` is `guest` — a guest does have one): where
  the build offers a sign-in, one card holds both ways out of being a guest — signing in first, then
  **Join with invite** as a link at its foot, which opens the join dialog. Two cards side by side gave
  no order between them. Where no sign-in is on, or the relay user has not loaded, a plain prompt with
  the **Join** button stands in. There is no clouds entry, since a guest owns none. Notifications and
  Policies are still offered. A signed-in account that can join by invite does so from the profile
  menu in the rail; the hub keeps the join link on the guest card only.

Where device pairing is on, a signed-in account also gets **Devices**, its devices and the browser
sign-ins it approved ([pairing](../pairing/README.md#devices-accountdevices)). A guest does not: its
only device is this one.

Notifications is a link to `/settings`, where the notification controls live; the hub holds none of
its own.

## How the account signs in

Under the identity card, `AccountSignInCard` says how the account signs in, read off the relay
user's `userRole` and `link$` (`linkedSignInOf`):

| Relay user                             | The card shows                                                                                                                                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userRole: guest`                      | **Sign in with phone number** ([auth](../auth/README.md#phone-number-sign-in)) first, then **Continue with Google** and **Continue with Apple** with the note for phone sign-ups ([auth](../auth/README.md#social-login)) |
| any of social, phone, email in `link$` | each one, social first: "Google · a\*\*\*@example.com", the last four digits of a number, the email hint, and **Link Google** / **Link Apple** while no social account is linked                                          |
| a `link$` with none of them            | that no sign-in method is linked, and **Link Google** / **Link Apple**                                                                                                                                                    |
| no relay user, or no `link$` at all    | nothing                                                                                                                                                                                                                   |

A missing `link$` is not read as "nothing linked": the profile may not have arrived yet, or the
server never built the slot for an older account, and saying "no sign-in method" to a signed-in
person would be wrong. An account can hold one method of each kind — a number it signed up with and
the Google or Apple linked to it — so the card lists them all. **Link Google** and **Link Apple** start the
browser round trip ([auth](../auth/README.md#linking-google-or-apple)); the card itself never calls the account-linking
endpoints. While that round trip (or a guest's Google or Apple sign-in) is out in the browser, the button is
held and the card says it is waiting, with ways to open the browser again or give up. A link that does
not go through is shown on the card until dismissed — for an occupied account, with what that means. The server keeps one social slot per account, so the button goes once any social account
is linked, and they are hidden where the build turns social sign-in off. The guest's buttons are the
same sign-ins the Welcome page starts; each is hidden where the build turns it off, and the card is
left out when both are.

## Editing the profile

`AccountProfileDialog` edits the name (30 characters at most) and the photo. Save stays off until the
trimmed name is non-empty and differs from the account's, or the photo changed, and while a photo is
being read. A photo over 10 MB is refused before it is read; one that cannot be encoded is refused
after, and either way the dialog says so in place. The photo is resized as a profile photo is
(`prepareImage` with `AVATAR_IMAGE`). The dialog can replace a photo but not remove one.

The save goes through the relay-pinned gateway (`updateAccount`) and then patches the token from the
server's answer, falling back to the values sent when the answer is thin, so the hub updates at once.
The photo is uploaded to the relay on Save, and only when it changed
([avatars](../../../../libs/core/data/docs/uploads/avatars.md)). A refusal keeps the dialog open with what was typed, shows
the error in the dialog and as a toast. Escape, the close button and the backdrop do nothing while
the save runs, so a failure always has someone to read it. The form is seeded from the account on the
opening edge only: the relay user object is rebuilt on every session notify, and reseeding off it
mid-edit would wipe a half-typed name and photo.

## Owned clouds

`CloudListPage` lists the clouds from the relay catalog (`useCloudSessionCatalog`, a react-query
read of `fetchCloudCatalog`). The catalog holds owned clouds only, so a cloud being listed is what
makes it owned. Clouds joined by invite are not here, and neither is buying: a new cloud is made in
the mobile app, and the empty state says so.

The list refetches on every mount. A read that fails shows an error with a **Retry** button. Because
the read can start before the relay socket has verified, which fails on a credential that is healthy
seconds later, the app's one catalog resync reads again once per relay verification after a failure
before leaving the error on screen ([cloud rail](../shell/cloud-rail.md#when-the-cloud-list-cannot-be-loaded)).

`CloudHubPage` is one cloud:

1. **Rename.** A name field (20 characters at most) with Save, off until the trimmed name differs.
   `useRenameCloud` writes through the cloud repository, which updates its cached row, and patches
   the new name into the catalog query too, because a refetch right after the write could still
   return the old one. Success and failure are each a toast.
2. **Places.** An entry to the cloud's places page.
3. **Notifications.** "This cloud's notifications" sets one level for every place of the cloud, the
   same choice as a place level ([notifications](../chat/notifications.md#place-and-cloud-levels)):
   the place the session is in is written at once, every other place when it is next opened. Only
   the cloud the session is in offers it; any other cloud shows a line saying to switch first.
4. **Release.** A destructive action in its own section, behind a confirmation that names the cloud
   and says everything in it goes away for everyone and cannot be undone.

A cloud id the catalog does not list is not owned, or is a stale link: once the catalog has loaded,
the page redirects to the list. While it loads the page keeps its header and back button around a spinner: a bare spinner names
nowhere, and back has to work before the cloud it returns from is known.

### Releasing a cloud

Confirming calls `useRemoveCloud().deleteOwnedCloud`, which asks the repository to release the cloud
with a cascade, drops its cached row and refetches the catalog. Then:

- **A release the backend says already happened** (a 404 naming the cloud, or a 409 "already
  expired") counts as done: a retry could only fail the same way. The toast says "already released"
  instead of "released".
- **Any other refusal** is a toast ("could not release"); the page stays, and the cloud is still
  listed.
- **A cloud the session is not in** is released with a "released" toast, and the person lands back on the list.
- **Releasing the cloud the session is in** leaves nothing to stand in, so the account is logged out
  instead: the account-scoped local state is cleared (`useAccountResetOnLogout`) and then the session
  logs out. A signed-in account keeps its invited clouds through that reset — see
  [Invites and logout for a signed-in account](../auth/README.md#invites-and-logout-for-a-signed-in-account).
  There is no toast and no redirect; the logout is the result.

The confirmation closes when its button is pressed, since it is an alert dialog whose action closes
it; the outcome arrives as the toast or the navigation.

## A cloud's places

`CloudPlacesPage` lists a cloud's places, but only for the cloud the session is in. A place list is
read through a cloud's own session, so another cloud's places cannot be shown, and entering one
silently would pull the reader out of the cloud they are in. For any other cloud the page shows a
line saying to switch, and a **Switch cloud** button. That button is the explicit switch: it
runs the same flow as the cloud rail (`useCloudSwitchFlow`, which clears the selected channel first
and reports a failed switch as a toast with its cause), and the list appears when the session lands
in the cloud. The page's back button reads as the cloud (its name from the catalog, the id while the
catalog loads). While the switch runs the button is disabled.

On the active cloud the rows come from the place cache (`usePlaces`), the same one the place rail
reads, and an empty list says so. Picking a row opens that place's settings page; see
[`../places/`](../places/README.md).

## People who left

`CloudLeavesPage` (**People who left** on the hub) lists the latest 100 people who left the cloud or
were removed from it, newest first (`cloud.list-leave`), with the day it ended and, for anyone who came
back, the day and how (lifted or a new invite). Like a cloud's places it is read through the cloud's
own session, so for any other cloud the page asks to switch first. Only the session that is the
cloud's owner reads it; anyone else sees a line saying so and nothing is asked of the server.

**Let back in** (`cloud.rejoin`) is on a removed person who has not come back. Someone who left on
their own comes back only with a new invite, so their row has no button. A refusal is a toast with its
cause; `503 … relay not confirmed` changed nothing and can be tried again. A cloud whose server has not
been updated refuses the list, and the page says so with a retry.

Removing someone is done from their full profile, not from here (see
[`../chat/direct-messages.md`](../chat/direct-messages.md)).

## Policies

`PolicyListPage` offers two entries, **Terms** and **Privacy**. `TermsPage` and `PrivacyPage` share
`PolicyProsePage`, which reads the edition in effective today through `runtime.data.usePolicyEdition` (the
published policy data, see [the runtime's data docs](../../../../libs/runtime/core/docs/data/README.md#policy-editions))
and renders the effective date, then each section's title, paragraphs and subsections. While it reads, the page
says so; when the read fails, it offers a retry. The language is Korean when the app
language is Korean and English for every other language. The body of the app does not allow
selecting text (`user-select: none`), so the prose opts back in: terms and privacy are read, copied and
quoted. There is no licenses page: the desktop build
does not produce the license list it would show.
