# Cloud access — the phone check, the sign-in card and saving guest clouds

Behind two flags, both off by default: `feature.auth.inviteAcceptPhoneVerify` and `feature.auth.guestCloudSave`
(on in local and dev). With both off every screen here is the one that came before. The decision is
[ADR-0401](../../../../../docs/adr/0401-a-cloud-invite-checks-the-phone-and-a-guest-join-is-saved-after-sign-in.md);
the state machine is in [@chatic/auth's invite doc](../../../../../libs/core/auth/docs/invite/README.md).

## The phone check

`CloudInviteAccept` reads the flag in its outer component and renders `VerifiedInviteAcceptScreen` only when it is on,
so the old tree runs no new hooks. The verified screen shows the invite with a note that accepting checks the phone
once, then `InvitePhoneVerifyScreen` (step 2 of 3) with the invited number's last four digits. A number that does not
end in them is refused before a code is sent.

`useInviteAcceptVerify` wraps the shared flow: wrong, expired and locked codes show under the field; everything else
(`phoneMismatch`, `retryAccept`, `ownCloud`, `memberConflict` and the rest) opens `InviteAcceptFailureDialog`. An
invite already joined enters the cloud without the check.

## The sign-in card and the save

- After a guest accept with the save flag on, `useGuestCloudStore` records a card for the room, and
  `GuestSignInCard` shows under the room header with Google, Apple and phone sign-in.
- `GuestCloudSaveRunner` watches for the sign-in and opens `GuestCloudSaveSheet` with the device's candidates; the
  person can save or skip each. `useGuestCloudSave` calls `link-guest`, writes `linkedAccount` on each cloud row,
  refreshes cloud tokens and invalidates the joined list.
- MyPage has one row, `GuestCloudSaveRow`, that reopens the sheet while candidates remain.

## The merged list

`MergedInvitedCloudSection` in the cloud sheet replaces the invited section when the save flag is on. It lists the
account's joined clouds and the device's unsaved ones; device-only rows carry a tag and a save action, and a signed-out
list says how many saved clouds come back on sign-in.
