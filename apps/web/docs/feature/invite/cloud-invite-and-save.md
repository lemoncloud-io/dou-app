# Cloud invites with a phone check, and saving clouds to the account

The screens of two flows whose decisions live in `libs/core/auth`
([its invite doc](../../../../../libs/core/auth/docs/invite/README.md)): accepting a cloud invite after the
invited number is proved, and saving a cloud this device joined without signing in to the account. The
reasoning is [ADR-0401](../../../../../docs/adr/0401-cloud-invites-check-the-phone-and-clouds-joined-without-sign-in-save-to-the-account.md),
sign-in before the accept is [ADR-0407](../../../../../docs/adr/0407-the-cloud-invite-offers-sign-in-before-the-accept.md),
and the sign-in offer on home is [ADR-0409](../../../../../docs/adr/0409-the-sign-in-offer-for-a-cloud-joined-without-sign-in-moves-to-home.md).

| Flag                                   | Screens it turns on                                                                                                                                                         |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `feature.auth.inviteAcceptPhoneVerify` | Invite confirm with the phone step, its error dialogs                                                                                                                       |
| `feature.auth.guestCloudSave`          | The home sign-in card and its link screen, the save screen, the Save button on list rows, the My page save row, sign-in first on invite confirm (with the phone-check flag) |
| `feature.auth.accountScreens`          | With the save flag, My page's card of clouds joined without sign-in with Link per row, and the move row in the clouds group                                                 |

`inviteAcceptPhoneVerify` and `accountScreens` are off by default and on in LOCAL and DEV; `guestCloudSave` is on in every stage, production included, and the server can turn it off. With a flag off, the screens it gates are the ones
[the cloud accept pipeline](./README.md#accepting-a-cloud-invite) describes.

## Accepting

```mermaid
flowchart LR
    confirm["Invite confirm<br/>Decline · Accept"] -->|phone invite| phone["Phone step<br/>Accept invite · 2 / 3"]
    confirm -->|sign in first| signin["Sign-in<br/>Google · Apple · phone"]
    signin -->|signed in| phone
    confirm -->|email invite| enter
    phone --> enter["Enter the room"]
    enter -->|not signed in| home["Home card<br/>Sign in"]
    home --> move["Sign-in screen<br/>cloud to link · Google · Apple · phone"]
    move -->|back| home
    move -->|signed in| save["Link this cloud<br/>automatically, back to home"]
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
  and its joined list (or for the list to fail), then runs the signed-in accept with its phone step, or
  enters directly (below). The save screen that the sign-in opens waits until the
  person leaves invite confirm, so it never covers the phone step. The
  phone button fills no number: the preview carries the whole invited number (the screen shows only its
  last four digits), and the app does not write that number out on a screen that anyone holding the link
  can open. So a phone sign-in texts twice. A cancelled or failed sign-in leaves invite confirm as it was.
- **An account already in the cloud** enters directly, with a short "You're already in this cloud" toast,
  only when there is nothing left to accept: the invite was used (`checkedAt`), it names no room, or the
  account owns the cloud. An unused invite that names a room runs the whole accept, with the phone step when the invite carries a number.
  Issuing an invite puts the person in the place, but only `login-invite` puts them in the room, so
  entering without it led somebody invited back to a room into the place and not the room. Accepting
  again is safe for the same cloud user; an account that is in the cloud as another user gets the server's 409.
- **A paired session** (signed in through another device, the whole account or one cloud) cannot accept
  an invite: the server answers 403. Invite confirm shows no sign-in, says "You're signed in through
  another device. Log out first to accept this invite." above the buttons, and swaps Accept for Log out,
  which logs out and keeps the invite link. The phone-check line is hidden then, since nothing will be checked. A cloud the paired account already joined is entered
  when nothing is left to accept; an unused room invite into it asks for the log-out too, because the
  server refuses that accept.
- **The phone step** reuses the phone verification fields (`PhoneVerifyFields`) under a back button with
  "Accept invite · 2 / 3" beside it and a progress bar. The title and the line naming the last four digits
  of the invited number (in bold) are left-aligned; then the number field (filled from the account when
  signed in), the code field with its timer, Resend, and a green Confirm at the bottom. It has no line
  offering sign-in. The code is still sent with the field's own button, since the fields are shared with
  sign-in. A code typed while a resend is unanswered is kept, as in
  [phone verification](../auth/phone-verification.md#resend-extend-and-the-cap). Closing or reloading the app after the code and before the accept starts again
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

- **The home card** (`HomeCloudMoveCard`) sits on home above the room list while this device holds a
  cloud joined without sign-in that is not linked to an account yet, the person is not signed in and the
  session is not paired. The room just entered shows no card. It says
  "로그인하면 다른 기기에서도 이 대화를 볼 수 있어요" and has one button, "로그인하기" (en `Sign in`), and
  a close icon. Closed, it never comes back on home; My page keeps the clouds joined without sign-in,
  each with Save.
- **The sign-in screen** (`/invite/move/:cloudId`, `CloudMoveSignInPage`) is titled "로그인", says the cloud
  below is linked to the account, and shows that cloud with "연동할 클라우드". Google, Apple and phone number
  follow in that order, with a line saying a phone sign-in texts one more code. Phone opens sign-in with
  the proved number filled when this device proved it on accept. The card picks the cloud that is open,
  else the one joined most recently. Back returns to home and links nothing: leaving without a sign-in
  clears the pending link. The pending link is held in memory only, never in device storage, so a
  reload or a killed app drops it, and a later sign-in from another screen cannot link the cloud
  unasked. Every link sign-in finishes on this screen: the native provider answers it there, and phone
  sign-in runs in it.
- After the sign-in lands, the screen returns to home and the cloud is linked to the account without
  asking (`link-guest`). Success shows "계정에 연동했어요", and the card and the "로그인 없이 참여" tag go
  away. Any other outcome shows "계정에 연동하지 못했어요. 이 휴대폰에서는 그대로 쓸 수 있어요." If other clouds
  are left to link, the save screen opens next.

## Saving

- **The move screen** (`features/auth/components/LinkCloudsScreen.tsx`, a full screen) opens once,
  right after a sign-in, when there are candidates. A sign-in counts when it lands within ten minutes of
  a login screen or a guest sign-in button starting it (`signInStartedAt` in the guest cloud store); a
  session the app restores on start is not one, so a signed-in app start never opens the screen. Its copy says "연동" (link): "2곳 연동하기" on the
  button, "나중에" (Later) under it. Rows start checked. The button calls `link-guest` for each in turn
  and marks every row with its outcome; a blocked row shows its reason in place. All moved closes the
  screen; any failure shows the partial result ("2곳 중 1곳 연동됨") with a retry for the rows that
  lost the connection. "Later" closes it; My page keeps a row (title "이 휴대폰에만 있는 클라우드 N곳", with the hint "계정에 연동하면 다른 기기에서도 볼 수 있어요" under it, so nothing is cut off) that counts the clouds only on this phone
  and reopens the screen. Details are in [auth/login-entry.md](../auth/login-entry.md#move-screen).
- **The cloud list** (`CloudSessionSheet`) is titled "클라우드" (en `Clouds`) and has three sections:
  "기본" (`Default`, DoU Home), "내 클라우드" (`My clouds`) and "초대받은 클라우드" (`Invited clouds`), with "클라우드 만들기"
  (`Create a cloud`) under the whole list. Invited clouds is the server's joined list merged with the device records
  the current sign-in state may see.
- **Cloud kinds** are defined once, in `home/components/cloud-session/cloudKinds.ts`: made by you, joined,
  joined without signing in, only this one is linked, and can't link. Each has one name and one ⓘ text, and
  `CloudKindTag` / `CloudKindInfo` draw them in the cloud list; other screens that name a kind should draw it
  the same way so the words match. The section heads carry the ⓘ of their kind; a row carries a tag only when it differs from its
  section.
- **A row only this device holds** carries the "로그인 없이 참여" tag (en `Joined without signing in`) with
  the ⓘ inside it, and a "연동" (`Link`) button. Signed in, the button links it to the account at once and says
  "계정에 연동했어요"; signed out, it opens a sign-in sheet (Google, Apple, phone) and links that cloud once
  the sign-in lands, then opens the move screen if other candidates remain. A link the server refuses (409)
  turns the row into "연동할 수 없음" (`Can't link`) with no button for that account only (kept per account on the
  device); another account still sees the button. A 403 or 404 only says it can't be linked now. Signed in, the button waits
  until the joined list has been read, and Invited clouds shows a placeholder, not "nothing joined", while it loads.
  A cloud the account owns never gets the button, whatever the device record says: `mergeJoinedClouds` skips it, whether
  the server marks it `isOwner` or the caller passes its id in `ownedIds`.
- **A link that fails says why**, in a red line under the row that stays until the next try (`useMoveFailureStore`,
  memory only): another account is already linked, this account is already a member as another user, the cloud is gone
  or not open to this account (403, 404), any other 409, or a lost connection. Only the lost connection leaves a button,
  and it reads "다시 시도" (`Try again`). A cloud another account has linked leaves the list at once, so that reason also
  shows as a toast. A cloud linked by another account is hidden from this account, so the account that signs in
  after "A links, logs out" never sees it or a Link button.
- **A cloud opened by QR** on a computer sits under Invited clouds, tagged "이것만 연동됨" (`Only this one is linked`),
  and never offers to link. It no longer has a section of its own while the flag is on. A browser opened by QR
  is not signed in to an account, so these rows only appear in the signed-out column.
- **What each sign-in state sees.** The device remembers which account each cloud was moved to:

    | Record on this device | Signed out                        | Signed in as that account | Another account     |
    | --------------------- | --------------------------------- | ------------------------- | ------------------- |
    | Not moved             | Joined without signing in · Link  | same                      | same                |
    | Moved to account A    | hidden, counted in the line below | Invited clouds            | hidden, not counted |
    | Another account's     | hidden                            | hidden                    | hidden              |
    | Opened by QR          | Only this one is linked           | (not signed in)           | (not signed in)     |

- **After logout** a moved cloud is hidden, and one line under Invited clouds says
  "계정에 연동한 클라우드 N곳은 로그인하면 다시 보입니다." A cloud never moved stays listed, tagged.
- **A link or a notification into a hidden cloud** opens the sign-in sheet when signed out. Signed in as
  another account, it shows "이 계정으로는 열 수 없어요" (en `This account can't open it`) and
  "이 클라우드를 연동한 계정으로 로그인하면 열 수 있습니다." without naming the cloud. The check sits in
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

On the dev channel, with both flags on: accept signed out, go home, sign in from the card and check the
cloud is linked; sign out and check it is hidden; sign in as another account and check it stays hidden; accept
while signed in and check the save screen does not offer that cloud.
