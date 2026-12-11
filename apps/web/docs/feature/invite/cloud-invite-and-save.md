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

- **Invite confirm** names who invited, the room, the cloud and the time left. One body line says the
  phone number will be checked once, with an ⓘ for why. The buttons are Decline and Accept; there is no
  "accept on this device only".
- **Sign in first.** When the person is not signed in and both flags are on, invite confirm puts a line
  ("sign in and accept to see this chat on your other devices too") and the Google, Apple and phone
  sign-in buttons above the buttons, which become Decline and "Accept without signing in", both outlined.
  A cloud saved after entry belongs to whichever account signs in then, and a phone account cannot hand
  it to the same person's Google account later, so the account is offered before the accept. Once the
  sign-in lands, the accept carries on by itself, with the Accept button busy: it waits for the account
  and its joined list (or for the list to fail), then either enters a cloud the account already joined or
  runs the signed-in accept with its phone step. The save screen that the sign-in opens waits until the
  person leaves invite confirm, so it never covers the phone step. The
  phone button fills no number: the preview carries the whole invited number (the screen shows only its
  last four digits), and the app does not write that number out on a screen that anyone holding the link
  can open. So a phone sign-in texts twice. A cancelled or failed sign-in leaves invite confirm as it was.
- **A paired session** (signed in through another device, the whole account or one cloud) cannot accept
  an invite: the server answers 403. Invite confirm shows no sign-in, says "You're signed in through
  another device. Log out first to accept this invite." above the buttons, and swaps Accept for Log out,
  which logs out and keeps the invite link. A cloud the paired account already joined is entered as
  before.
- **The phone step** reuses the phone verification screen (`PhoneVerifyScreen`) with a progress bar and
  the header "Accept invite · 2 / 3". It shows the last four digits of the invited number, the number
  field (filled from the account when signed in), the code field with its timer, and Resend. It has no
  line offering sign-in. Closing or reloading the app after the code and before the accept starts again
  at invite confirm with a new code: the accept token is never stored.
- **Errors** are one cause line and one action, as the lib's failure table names them: an ended invite
  asks the inviter to send it again, the person's own cloud offers to open it, a 503 offers Retry, and a
  409 shows one sentence covering both causes.
- **The sign-in card** sits above the room for a person who is not signed in, with Google, Apple and
  phone number in that order. Phone opens sign-in with the proved number filled and sends the code at
  once; its ⓘ says a second code will be texted. Dismissed, it does not return in that room.
- After the sign-in lands, the cloud just accepted is saved without asking. Success shows a short
  confirmation; failure replaces the card with one line saying the cloud was not saved and that the
  room works as before on this phone.

## Saving

- **The move screen** (`features/auth/components/LinkCloudsScreen.tsx`, a full screen) opens once,
  right after a sign-in, when there are candidates. Its copy says "옮기기" (move): "2곳 옮기기" on the
  button, "나중에" (Later) under it. Rows start checked. The button calls `link-guest` for each in turn
  and marks every row with its outcome; a blocked row shows its reason in place. All moved closes the
  screen; any failure shows the partial result ("2곳 중 1곳을 옮겼어요") with a retry for the rows that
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
