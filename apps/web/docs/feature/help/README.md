# help — one page, a section per question people ask

`apps/web/src/app/features/help` is the help page at `/help`. It is one scrolling page titled Help: a
row of chips under the header, one per section, and the sections below in the same order. Each section
has a heading, a few short cards and its own common questions. It explains how the product works for
someone who is about to sign in or is not sure where their clouds went, so it opens before an account
is signed in, the same as the login page.

| Section                   | Anchor          | Cards                                                                       |
| ------------------------- | --------------- | --------------------------------------------------------------------------- |
| Accounts and clouds       | `#account`      | DoU account, cloud, this device                                             |
| Ways to sign in           | `#sign-in`      | ways you can sign in, linking another method                                |
| Sign in on another device | `#other-device` | connecting with a QR or a code in three steps, signed-in devices            |
| Clouds you're invited to  | `#invited`      | accepting an invite, linking it to the account, clouds that can't be linked |

## Layout

- `topics.ts` — the section list: each section's slug, its cards and its questions. A card has a body,
  or numbered steps (`steps: 3`); only the accounts-and-clouds cards carry a coloured dot. The page holds
  no copy of its own; adding a section is a row here plus its `help.sections.<id>` strings.
- `pages/HelpPage.tsx` — the page. The chips are design-system `FilterChip`s; tapping one marks it and
  scrolls its section to just under the sticky header, measured at the moment (the header is taller under
  an iOS safe area). Questions are `<details>` rows that open in
  place.
- `routes/` — mounted under `/help/*` inside the app shell, like the login page that links to it, so the
  page is the scroll container and the header and chips stay put. `/help/<slug>`
  from before the page was one screen redirects to `/help#<slug>`; the page scrolls to the section the
  hash names when it mounts, through a ref callback rather than an effect. An unknown slug goes to the
  top of `/help`.

Questions live in a shared `help.faq` pool, so the same question can sit under two sections with one
copy. A question stays only where the app's behaviour gives it a true answer; there is no leaving a
cloud, so that is not asked. Without a phone, a signed-in desktop app approves the code instead.

Terms follow the MY screen: a sign-in method is linked (`연동`), signing in elsewhere is "Sign in on another
device · Connect with a QR or a code", and moving a cloud joined without signing in is "Link to account".

## Entry points

- The one-screen login's "Help" link opens `/help` at the top ([login entry](../auth/login-entry.md)).
- Settings › support › Help is added on the MY side, not here.

## Flag

The page sits behind `feature.auth.oneScreenLogin` with the login that links to it; with the flag off
`/help` goes home.

## How to verify

```bash
../../node_modules/.bin/jest -c jest.config.js --no-watchman src/app/features/help
../../node_modules/.bin/playwright test src/specs/login-entry.spec.ts
```

The jest suite also checks that every string the page reads exists in Korean and English. The e2e
taps every chip and checks its section lands under the header, opens every question, and follows every
old `/help/<slug>` link.
