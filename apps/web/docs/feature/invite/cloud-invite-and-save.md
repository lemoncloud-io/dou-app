# Cloud invites with a phone check, and saving clouds to the account

The screens of two flows whose decisions live in `libs/core/auth`
([its invite doc](../../../../../libs/core/auth/docs/invite/README.md)): accepting a cloud invite after the
invited number is proved, and saving a cloud this device joined without signing in to the account. The
reasoning is [ADR-0401](../../../../../docs/adr/0401-cloud-invites-check-the-phone-and-clouds-joined-without-sign-in-save-to-the-account.md),
and sign-in before the accept is [ADR-0407](../../../../../docs/adr/0407-the-cloud-invite-offers-sign-in-before-the-accept.md).

| Flag                                   | Screens it turns on                                                                                                              |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `feature.auth.inviteAcceptPhoneVerify` | Invite confirm with the phone step, its error dialogs, the sign-in card                                                          |
| `feature.auth.guestCloudSave`          | The save screen, the Save button on list rows, the My page save row, sign-in first on invite confirm (with the phone-check flag) |
| `feature.auth.accountScreens`          | With the save flag, My page's card of clouds joined without sign-in with Link per row, and the move row in the clouds group      |

Both are off by default and on in LOCAL and DEV. With a flag off, the screens it gates are the ones
[the cloud accept pipeline](./README.md#accepting-a-cloud-invite) describes.

## Accepting

```mermaid
flowchart LR
    confirm["Invite confirm<br/>Decline · Accept"] -->|phone invite| phone["Phone step<br/>Accept invite · 2 / 3"]
    confirm -->|sign in first| signin["Sign-in<br/>Google · Apple · phone"]
    signin -->|signed in| phone
    confirm -->|email invite| enter
    phone --> enter["Enter the room"]
    enter -->|not signed in| card["Sign-in card<br/>Google · Apple · phone"]
    card -->|signed in| save["Save this cloud<br/>automatically"]
    save -->|other candidates| screen["Save screen"]
```

- **Invite confirm** (`InviteConfirmScreen`) sits on the same lime invitation gradient as the older
  screen (`InviteGlassSurface`), with only a close button on top. The
  heading says who invited you to a chat room (or to a cloud, for an invite with no room). One card holds
  the room (or the room kind when it has no name) and, under it, the cloud name and the time left in its
  largest unit (`23시간 남음`), red in the last minutes. Above the buttons one line says the phone number
  will be checked once, with no ⓘ. Signed in, Decline is filled grey (`bg-action-soft`) and Accept is
  filled green at twice its width;
  there is no "accept on this device only". With the flag off the older invite screen
  (`InviteAcceptScreen`) stays as it was.
- **Sign in first.** When the person is not signed in and both flags are on, the bottom of invite
  confirm changes: a line ("sign in to see this chat on your other devices too"), then "Sign in and accept"
  (filled green, full width, the main action), then "Accept without signing in" (white-filled outline,
  full width) with the phone-check line under it, since only that path checks the number, then Decline as
  a centred text button. "Sign in and accept" opens a bottom sheet (`InviteSignInSheet`, on the kit's
  `BottomSheet`) titled "Sign in and accept" with "Continue with Google", "Continue with Apple" and
  "Continue with phone number" as white outlined pills, and one line under them saying a phone sign-in
  texts one more code. The sheet closes once the sign-in lands.
  A cloud saved after entry belongs to whichever account signs in then, and a phone account cannot hand
  it to the same person's Google account later, so the account is offered before the accept. Once the
  sign-in lands, the accept carries on by itself, with the Accept button busy: it waits for the account
  and its joined list (or for the list to fail), then either enters a cloud the account already joined,
  with a short "You're already in this cloud" toast, or runs the signed-in accept with its phone step. The save screen that the sign-in opens waits until the
  person leaves invite confirm, so it never covers the phone step. The
  phone button fills no number: the preview carries the whole invited number (the screen shows only its
  last four digits), and the app does not write that number out on a screen that anyone holding the link
  can open. So a phone sign-in texts twice. A cancelled or failed sign-in leaves invite confirm as it was.
- **A paired session** (signed in through another device, the whole account or one cloud) cannot accept
  an invite: the server answers 403. Invite confirm shows no sign-in, says "You're signed in through
  another device. Log out first to accept this invite." above the buttons, and swaps Accept for Log out,
  which logs out and keeps the invite link. The phone-check line is hidden then, since nothing will be checked. A cloud the paired account already joined is entered as
  before.
- **The phone step** reuses the phone verification fields (`PhoneVerifyFields`) under a back button with
  "Accept invite · 2 / 3" beside it and a progress bar. The title and the line naming the last four digits
  of the invited number (in bold) are left-aligned; then the number field (filled from the account when
  signed in), the code field with its timer, Resend, and a green Confirm at the bottom. It has no line
  offering sign-in. The code is still sent with the field's own button, since the fields are shared with
  sign-in. Closing or reloading the app after the code and before the accept starts again
  at invite confirm with a new code: the accept token is never stored.
- **Errors** are a centred dialog with one cause line and one action, as the lib's failure table names
  them. The title is red unless nothing went wrong on the person's side (an unfinished accept, an old
  app, their own cloud).

    | Cause                                    | Title                        | Action                    |
    | ---------------------------------------- | ---------------------------- | ------------------------- |
    | 403 invite phone mismatch                | `초대받은 번호가 아니에요`   | Close · Verify again      |
    | 403 invite account mismatch              | `쓸 수 없는 초대예요`        | OK                        |
    | 409 (either cause)                       | `이 초대로 참여할 수 없어요` | OK                        |
    | 5xx or lost connection on the accept     | `수락을 마무리하지 못했어요` | Close · Try again         |
    | 403 accept token required                | `앱을 업데이트해 주세요`     | Close · Update (app only) |
    | Code or accept token could not be had    | `인증하지 못했어요`          | Close · Try again         |
    | Ended invite (on the accept or the read) | `끝난 초대예요`              | OK                        |
    | Own cloud                                | `내가 만든 클라우드예요`     | Close · Open cloud        |
    | Cloud released or deleted                | `더 이상 없는 클라우드예요`  | Close                     |
    | Invite already used (on the read)        | `이미 참여한 초대예요`       | OK                        |

    The read's reason (`grace-timeout` for a used invite, `timeout` for an ended one) is in the reply
    body, not the error message, so both are read before choosing a title. The read-error dialog leaves
    for home once, whether OK or the dialog closing fires first.

    The dialog for an unfinished accept closes as soon as Try again sends the accept again, so Close cannot leave mid-request. Verify again goes back to the number step with the code cleared. Try again after a failed check goes
    back to the code step while the code is live. A failed send shows only the dialog, not a second line
    under the number field. A wrong, expired or locked code stays a line under the code field.

- **The sign-in card** sits above the room for a person who is not signed in, with Google, Apple and
  phone number in that order. Phone opens sign-in with the proved number filled and sends the code at
  once; its ⓘ says a second code will be texted. Dismissed, it does not return in that room.
- After the sign-in lands, the cloud just accepted is saved without asking. Success shows a short
  confirmation; failure replaces the card with one line saying the cloud was not saved and that the
  room works as before on this phone.

## Saving

- **The move screen** (`features/auth/components/LinkCloudsScreen.tsx`, a full screen) opens once,
  right after a sign-in, when there are candidates. Its copy says "연동" (link): "2곳 연동하기" on the
  button, "나중에" (Later) under it. Rows start checked. The button calls `link-guest` for each in turn
  and marks every row with its outcome; a blocked row shows its reason in place. All moved closes the
  screen; any failure shows the partial result ("2곳 중 1곳 연동됨") with a retry for the rows that
  lost the connection. "Later" closes it; My page keeps a row that counts the clouds only on this phone
  and reopens the screen. Details are in [auth/login-entry.md](../auth/login-entry.md#move-screen).
- **The cloud list** (`CloudSessionSheet`) has three sections: the default home, clouds I made, and
  joined. Joined is the server's joined list merged with the device records the current sign-in state
  may see. A row only this device holds carries the "로그인 없이 참여" tag (en `Joined without
sign-in`) with an ⓘ, and a "저장" (`Save`) button. Signed in, Save saves at once; signed out, it opens
  a sign-in sheet (Google, Apple, phone) and saves that cloud once the sign-in lands, then opens the
  save screen if other candidates remain. The section heads carry an ⓘ with the same copy as every other
  screen that names a cloud kind.
- **After logout** a saved cloud is hidden, and one line under the list says how many come back after
  sign-in. A cloud never saved stays listed, tagged.
- **A link or a notification into a hidden cloud** opens the sign-in sheet when signed out. Signed in as
  another account, it shows "이 계정으로는 열 수 없어요" (en `This account can't open it`) and
  "이 클라우드를 저장한 계정으로 로그인해 주세요." without naming the cloud. The check sits in
  `usePushNavigate` (`guardHiddenCloud`) before any cloud switch; `HiddenCloudPromptHost` in the layout
  draws the sheet or the alert, and after a sign-in from the sheet the same path is opened again.
- **Other tabs** redraw the list when they next get focus after one tab signs out or in:
  `useSignedInAccountId` reads the account again on window focus, and the joined list refetches then.
- **Signed in or not is the account session alone** (`useIsAccountGuest`), never the user of the cloud
  that is open. Signed out, My page lists the clouds joined without sign-in under
  "로그인 없이 참여한 클라우드 N곳", each with Save, and Settings has no logout. Logout ends only the account sign-in: the
  account tokens go, clouds saved to the account are hidden, and the device's records of clouds joined
  without sign-in stay. The logout confirm adds one line saying how many of those stay usable. With `feature.auth.accountScreens` on,
  My page draws them as described in [mypage](../mypage/README.md#the-account-screens-split-my-page-by-sign-in-state), and the action is "연동".
- A cloud opened by QR on a computer is tagged as the only one open there and is never a candidate.

The words on these screens never say "guest".

## How to verify

```bash
npx jest --config libs/core/auth/jest.config.js --testPathPatterns invite
npx jest --config apps/web/jest.config.js --testPathPatterns "features/invite|features/home|features/mypage"
```

On the dev channel, with both flags on: accept signed out, sign in from the card and check the cloud is
saved; sign out and check it is hidden; sign in as another account and check it stays hidden; accept
while signed in and check the save screen does not offer that cloud.
