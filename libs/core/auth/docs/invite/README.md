# invite — accepting a cloud invite, and saving guest clouds to an account

The two pure use cases behind cloud access: the accept flow with its phone check, and the save of clouds joined
without an account. Neither touches React or the network directly; the caller hands in the repository calls.
The decision is [ADR-0401](../../../../../docs/adr/0401-a-cloud-invite-checks-the-phone-and-a-guest-join-is-saved-after-sign-in.md).

## The accept flow

`createInviteAcceptFlow(deps, options)` is a small state machine: `confirm` → `phone` → `code` → `accepting` →
`entered`, or `failed`. `needsInvitePhoneVerify(invite, enabled)` decides whether the phone steps run: the flag must be
on and the invite must carry both the last four digits and a cloud id. Without them `begin()` accepts at once.

- **Errors are classified once**, by stage, in `classifyInviteAcceptError`. A 5xx on the accept call is `retryAccept`,
  which re-sends the same token; a 429 is `otpCooldown`; the server's reason strings map to the rest.
- **Five wrong codes lock the step** (`INVITE_ACCEPT_MAX_OTP_MISSES`). An expired token sends the flow back to the code
  step rather than failing it.
- **`afterEntry` is `signInCard`** when the person accepted without signing in, which is the cue for the save card.

## Saving guest clouds

- `guestSaveCandidates` picks the device's invited clouds that are not owned, not already joined by the account, not
  skipped and not paired.
- `saveGuestClouds` calls `link-guest` for each, in order, and `classifyLinkGuestError` sorts failures: 409 is a
  conflict, 403 and 404 hide the row, anything else can be retried. `summarizeGuestSave` counts the outcome.
- `linkedAccountAfterSave` gives the value written to the cloud cache row's `linkedAccount`: the account after a
  save, `other` after a conflict.

## Joining the lists

`mergeJoinedClouds({ server, device, accountUid })` returns the rows a cloud list shows: every cloud the account
joined, then device clouds the account has not saved. A device cloud saved to another account is left out and counted
in `hiddenSavedCount`, which a signed-out list uses to say clouds will come back on sign-in.
`adoptJoinedDeviceClouds` marks device rows the server already lists as saved to this account.
