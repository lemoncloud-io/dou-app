# ADR-0412: A phone sign-in asks about Google and Apple before the code

> Status: Accepted · Decided: 2026-12-08 · Scope: `apps/web` `features/auth`, `features/mypage` (`LoginPage`)
> · The module doc is [apps/web login entry](../../apps/web/docs/feature/auth/login-entry.md)

## Context

A phone number that has never signed in makes a new DoU account, and accounts cannot be merged. A person
who used Google or Apple before and now signs in with their number ends up with two accounts, their chats
and clouds split between them. Until now the login screen only carried a line of text asking people with
an account to use social sign-in first.

The obvious fix is to ask only when the number has no account. The server cannot say that in advance. Its
login verify step reports only that the code is valid, on purpose: whether the number continues an account
or makes one can change between verify and confirm, so the confirm answers it (`isNew`). By then the account
exists and the number belongs to it.

## Decision

1. **The one-screen login asks before the code is sent.** Tapping "continue with phone number" opens a sheet
   that asks whether the person has used DoU with Google or Apple, with buttons for both, a link to continue
   with the number, and one line saying an account made with a number cannot be merged later.
2. **It is a question, not a statement.** The app cannot know whether an account exists, so the copy does not
   say "no account uses this number".
3. **A device asks once.** After a phone sign-in from this screen completes, the device remembers it and goes
   straight to the number next time.
4. **A browser offers QR.** Where Google and Apple are not available (outside the phone app), the sheet offers
   QR sign-in from a signed-in phone instead. With neither available, it does not ask.
5. **The whole screen sits behind `feature.auth.oneScreenLogin`**, off in production for now.

## Alternatives

- **Ask after confirm when `isNew` is true.** Too late: the number already belongs to the new, empty account,
  and adding it to the Google account later fails because it is taken.
- **Ask every time.** People who sign in with their number on purpose would answer the same question on every
  device and every sign-in after a logout.
- **Ask the server for an existence check first.** Not available today and would reveal whether a number has
  an account to anyone who types it. If the server adds a safe signal, the question can be asked only when the
  answer is "no account".
