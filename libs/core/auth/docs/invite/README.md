# invite — accepting a cloud invite with a phone check, and saving clouds to the account

`invite/` holds the decisions behind two flows that have screens in apps/web and apps/desktop-web but
no screen of their own here: **accepting a cloud invite after proving the invited phone number**, and
**saving a cloud the device joined without signing in to the signed-in account**. The calls themselves
(`delegate-cloud` with `purpose: 'invite-accept'`, the invite login with its accept token, `link-guest`,
the joined list) are `AuthRepository`'s; this package decides the order, the state and what a failure
means. Why the flows look like this is
[ADR-0401](../../../../../docs/adr/0401-cloud-invites-check-the-phone-and-clouds-joined-without-sign-in-save-to-the-account.md).

Both flows are behind flags in `@chatic/config`. The phone check is off by default and on in LOCAL and DEV;
the cloud save is on in every stage, and the server can turn it off:

| Flag                                   | Turns on                                                                                                                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `feature.auth.inviteAcceptPhoneVerify` | The phone step before a cloud invite is accepted, the auto-save after a sign-in                                                                                                                                                      |
| `feature.auth.guestCloudSave`          | The save screen after sign-in, the Save button on each unsaved row, the merged cloud list, the sign-in card on home ([ADR-0409](../../../../../docs/adr/0409-the-sign-in-offer-for-a-cloud-joined-without-sign-in-moves-to-home.md)) |

With a flag off the screens it gates are as they were, and nothing here runs for them.

## Accepting a cloud invite

`inviteAcceptFlow.ts` is the state machine, with no React in it; `inviteAcceptErrors.ts` names its
failures by the step they happened in (`send` the code, trade it for the `token`, `accept`).

```mermaid
stateDiagram-v2
    [*] --> confirm
    confirm --> phone: Accept, invite has a phone number
    confirm --> accepting: Accept, email invite
    phone --> code: code texted
    code --> code: wrong or expired code
    code --> accepting: accept token issued
    accepting --> entered: invite login with the token
    accepting --> phone: accept token expired
    accepting --> accepting: 503, same accept again
    accepting --> failed
    code --> failed: too many wrong codes
    entered --> [*]
```

- **One path for everyone.** A signed-in person and one who is not go through the same steps; the
  phone field is filled from the account when there is one. Whether the person is signed in decides
  only whose the cloud is recorded as afterwards (below).
- **The accept token is asked for the invite's own cloud**, the `cloudId` of the invite lookup, and
  never with `?aid=`. An invite sent to an email address has no number to prove, so it skips the phone
  and code steps (`needsInvitePhoneVerify`). That check also needs `last4`; a cloud's invite lookup sends
  only the full `phone`, so the data source fills `last4` from it (`AuthHttpDataSource.fetchInviteInfo`).
- **Wrong codes are counted here**, and the flow stops at five (`INVITE_ACCEPT_MAX_OTP_MISSES`), which is
  where the server stops too (`otp mis-matched`).
- **A 503 or a lost connection on the accept is retried with the same token**; the code is not asked
  for again while the token lives. Neither says whether the server took the accept, and a repeated
  accept with the same token is safe. An expired token (`invalid accept token`) goes back to the phone step with the number
  kept.
- **Nothing of the proof is stored.** The accept token and the code live in the flow's memory only, so
  an app closed or reloaded after the proof and before the accept starts again at the invite screen,
  and texts a new code.

What each failure becomes:

| Server answer                        | Failure                                                   |
| ------------------------------------ | --------------------------------------------------------- |
| `timeout by invite`, `grace-timeout` | The invite has ended                                      |
| invite into a cloud the person owns  | The person's own cloud; open it instead                   |
| wrong code, expired code             | One line under the field; resend                          |
| `invite phone mismatch`              | Not the invited number                                    |
| `invalid accept token`               | Back to the phone step                                    |
| 503, network error on the accept     | Retry the same accept                                     |
| cloud ended or deleted               | The cloud no longer exists                                |
| `accept token required`              | Update the app (an older build only)                      |
| `invite account mismatch`            | This invite cannot be used; ask for a new one             |
| 409 `member conflict`                | Cannot join with this invite, both causes in one sentence |

An invite into a cloud the device already belongs to skips the accept and enters; the joined list
decides that, since the server has no "already accepted" answer.

### After entry, when the person is not signed in

Accepting and signing in are separate on the server. The flow joins them after entry, and `link-guest`
is the link between them. On mobile and web, invite confirm also offers sign-in before the accept, next to
"Accept without signing in", and a sign-in there carries on with the signed-in accept
([ADR-0407](../../../../../docs/adr/0407-the-cloud-invite-offers-sign-in-before-the-accept.md)); a paired
session is asked to log out instead, since the server refuses its accept and `link-guest` with 403:

```mermaid
sequenceDiagram
    participant P as Person
    participant A as App
    participant R as Relay
    P->>A: Accept
    A->>R: text a code to the invited number
    P->>A: code
    A->>R: delegate-cloud (purpose invite-accept)
    R-->>A: accept token
    A->>R: invite login with the token
    A-->>P: the room; home offers sign-in
    P->>A: sign in (Google, Apple or phone)
    A->>R: link-guest for this cloud
    R-->>A: 200, or a code the save table below names
    A-->>P: saved, or "could not save" once
```

- The card is shown once per room; dismissing it is final for that room.
- Phone sign-in from the card texts a **second** code. The accept spent the first, and the server erases
  a code on first use.
- A failed auto-save does not take the room away.
- The save screen follows only when other candidates remain.

## Saving clouds to the account

The candidates are the device's records marked **not saved** that the server's joined list does not
hold. A cloud the person owns, one recorded as another account's, and one opened by QR are never
candidates. `linkable` from a cloud entry pre-checks a row and decides nothing else: the outcome is the
`link-guest` answer.

`link-guest` is called once per chosen cloud, in turn:

| Answer              | Row            | Then                                                                                                                                                                                        |
| ------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 200                 | Saved          | The record becomes this account's; the cloud's session is re-issued and the joined list re-read                                                                                             |
| 409                 | Cannot save, ⓘ | Another account saved it first: the record becomes another account's and is hidden. The account is already in the cloud as another user: only the server row stays. Never a candidate again |
| 403 · 404           | Hidden         | Never a candidate again                                                                                                                                                                     |
| network error · 5xx | Disconnected   | Retry; a repeated 200 gives the same answer                                                                                                                                                 |

After a 200 the cloud's member changes from the device guest's record to the account's. The person is
the same, but the cached delegation for that cloud is dropped and asked for again.

A web tab signed in by pairing gets 403 from `link-guest`; the save screen is not offered there.

## Whose a cloud record is

Each cloud the device keeps names whose it is, and the sign-in state decides what is listed:

| Record                             | Not signed in          | Signed in as A                      | Signed in as B                      |
| ---------------------------------- | ---------------------- | ----------------------------------- | ----------------------------------- |
| Not saved (accepted signed out)    | Joined without sign-in | Joined without sign-in, candidate   | Joined without sign-in, candidate   |
| A's (saved by A, or accepted as A) | Hidden                 | Joined (the server row)             | Hidden                              |
| Another account's (409)            | Hidden                 | Hidden                              | Hidden                              |
| Opened by QR                       | Only this one open     | Only this one open, not a candidate | Only this one open, not a candidate |

- The server's joined list is the source for an account's clouds. A cloud that leaves it leaves the
  device list too.
- A record from an older build has no owner and reads as not saved. While signed in, one that is also on
  the server list is adopted as the account's.
- After logout a line under the list counts the saved clouds that come back after sign-in.
- A link or a notification that leads to a hidden cloud opens the sign-in sheet when nobody is signed
  in; signing in as the cloud's account opens it. When another account is signed in it says only that
  this account cannot open it, without the cloud's name.
- In a browser with several tabs, the other tabs follow a sign-out or a sign-in the next time they get
  focus: the list is worked out again from the records then, not pushed to every tab at once.

In code: `mergeJoinedClouds` builds the joined section and the hidden count, `guestSaveCandidates` the
save screen's rows, `guestSaveConflictOf` tells the two 409 causes apart from the server's message, and
`hiddenCloudAccess` answers a link into a cloud with open, sign in, or another account. "Opened by QR"
is not written on the record: the app passes the paired cloud ids in as `qrOpenedIds`.

## Further reading

- [docs/session/](../session/README.md) — entering a cloud, which the accept and the re-issue after a save go through
- [docs/pairing/](../pairing/README.md) — the paired sessions that never save
