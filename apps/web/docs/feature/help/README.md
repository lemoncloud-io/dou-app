# help — topics people ask about, one page each

`apps/web/src/app/features/help` is the help screen at `/help`. Its first level lists topics; each topic
opens `/help/<topic>` with a few short cards and the common questions for it. It explains how the
product works for someone who is about to sign in or is not sure where their clouds went, so it is
reachable without signing in.

| Topic                     | Path                 | Cards                                                  |
| ------------------------- | -------------------- | ------------------------------------------------------ |
| Accounts and clouds       | `/help/account`      | DoU account, cloud, this device                        |
| Ways to sign in           | `/help/sign-in`      | ways you can sign in, linking a method                 |
| Sign in on another device | `/help/other-device` | QR sign-in in three steps, signed-in devices           |
| Clouds you're invited to  | `/help/invited`      | accepting an invite, moving it, clouds that can't move |

## Layout

- `topics.ts` — the topic list: each topic's slug, its cards and its questions. A card has a body, or
  numbered steps (`steps: 3`); only the accounts-and-clouds cards carry a coloured dot. The screens hold no copy
  of their own; adding a topic is a row here plus its `help.topics.<id>` strings.
- `pages/HelpPage.tsx` — the topic list, design-system `ListRow`s in a `MenuCard`.
- `pages/HelpTopicPage.tsx` — one topic: its cards, then the questions as `<details>` rows
  that open in place. An unknown slug goes back to the list.
- `routes/` — mounted under `/help/*` from the app's common routes, next to `/auth/*`.

Questions live in a shared `help.faq` pool, so the same question can sit under two topics with one copy.
A question stays only where the app's behaviour gives it a true answer; there is no leaving a cloud, so
that is not asked. Without a phone, a signed-in desktop app approves the code instead.

## Entry points

- The one-screen login's "About accounts and clouds" link opens `/help/account`
  ([login entry](../auth/login-entry.md)).
- No Settings row yet. The natural place is the support section of `mypage/pages/SettingsPage.tsx`.

## Flag

The whole screen sits behind `feature.auth.oneScreenLogin` with the login that links to it; with the flag
off both paths go home.

## How to verify

```bash
../../node_modules/.bin/jest -c jest.config.js --no-watchman src/app/features/help
../../node_modules/.bin/playwright test src/specs/login-entry.spec.ts
```

The jest suite also checks that every string the topics read exists in Korean and English.
