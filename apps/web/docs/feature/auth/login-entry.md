# Login entry

**Signing in is one screen, it asks once before a phone number could split someone's account, and right
after it the clouds joined on this device can move to the account.** This page covers the one-screen
login, the question before a phone sign-in, the move screen, and the account help page.

| Flag                          | Turns on                                                                           |
| ----------------------------- | ---------------------------------------------------------------------------------- |
| `feature.auth.oneScreenLogin` | The one-screen login, the question before a phone sign-in, the help page           |
| `feature.auth.guestCloudSave` | The move screen after a sign-in (see [invite](../invite/cloud-invite-and-save.md)) |

Both are off in production and on in LOCAL and DEV. With `oneScreenLogin` off, `/mypage/login` shows the
earlier login screen and `/auth/help` goes home.

## Flow

```mermaid
flowchart LR
    login["One-screen login<br/>Google · Apple · phone · QR"] -->|phone| ask{"Asked before?"}
    ask -->|no| question["Have you used DoU<br/>with Google or Apple?"]
    ask -->|yes| phone["Phone sheet"]
    question -->|first time| phone
    question -->|Google / Apple| signedIn["Signed in"]
    login -->|Google / Apple| signedIn
    phone --> signedIn
    signedIn -->|device clouds left| move["Move screen"]
    login -.-> help["/auth/help"]
```

## One-screen login

`features/auth/components/login/OneScreenLogin.tsx`, rendered by `features/mypage/pages/LoginPage.tsx`
when the flag is on. Google and Apple come first, the phone number third, and QR sign-in under an "or"
line. Google and Apple are drawn only where the shell offers native sign-in, QR only where
`feature.auth.devicePairing` is on, and email only where `feature.auth.emailLogin` is on (developer
stages). The line under the buttons says that a first sign-in makes an account and a method used
before returns to it. Social sign-in goes through `useProviderSignIn`, and leaving goes through
`useLeaveLogin`, the same `returnTo` rule the earlier screen uses.

## The question before a phone sign-in

The decision and its alternatives are
[ADR-0412](../../../../../docs/adr/0412-a-phone-sign-in-asks-about-google-and-apple-before-the-code.md).

A phone number that has never signed in makes a new account, and accounts cannot be merged. Someone who
used Google or Apple before and now types their number ends up with two accounts.

The server cannot say in advance which way a phone sign-in will go. Its login verify step reports only
that the code is valid, on purpose: whether the number continues an account or makes one can change
before the confirm, so the confirm answers it (`isNew`). By then the account exists and the number
belongs to it. Asking after the confirm would be too late.

So the app asks before the code is sent, as a question rather than a statement, since it cannot know
whether an account exists. `newAccountCheckFor` in `features/auth/utils/newAccountCheck.ts` decides:

- the device has signed in with a phone number before: no question;
- Google or Apple is available here: ask, with buttons for both;
- a browser with QR sign-in: ask, and offer QR (the phone app is where Google and Apple live);
- nothing else to offer: no question.

"Signed in with a phone before" is remembered per device in `features/auth/stores/usePhoneSignInMemory.ts`
once a phone sign-in from this screen completes. If the server later reports whether a number already has
an account before the code is confirmed, the question can be asked only when the answer is "no".

## Move screen

`features/auth/components/LinkCloudsScreen.tsx` is a full screen mounted by
`features/invite/components/GuestCloudSaveRunner.tsx` when a sign-in lands and clouds joined on this
device are left to move, or when the My page row opens it. Each row shows the cloud, "joined without
signing in" and a checkbox, all checked. The main button counts the checked rows ("Move 2 clouds") and
calls `link-guest` for each. Every row then shows its outcome: moved, a blocked row with the reason in
place (another account or this account already holds it there), or a dropped connection with a retry
for those rows only. A cloud the server has no record of drops from the list. "Signed in" shows above
the title only when a sign-in opened the screen. The screen closes once everything moved, on "Later", or
on the app's back button: it is an open dialog (`data-state="open"`), so `useBackHandler` sends Escape to it
instead of moving the page underneath.

The app does not know before the call which rows will be blocked, so every row starts checkable and the
reason appears after the attempt.

## Account help

`features/auth/pages/AccountHelpPage.tsx` at `/auth/help`. Three cards explain the DoU account, a cloud
and this device, and three common questions open in place (`<details>`). The login screen links to it.
The account card says a method added to the account signs in to it and a new method makes a new account,
in line with the question before a phone sign-in.

## How to verify

```bash
../../node_modules/.bin/jest -c jest.config.js --no-watchman src/app/features/auth
../../node_modules/.bin/playwright test src/specs/login-entry.spec.ts
```

The second runs from `apps/web-e2e` and covers the question before a phone sign-in, the help page, and
moving a cloud joined without signing in after a Google sign-in.
