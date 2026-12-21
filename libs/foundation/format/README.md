# @chatic/format

**Pure helpers that turn one value into another**: an encoded invite link into its target, a typed phone
number into E.164, a timestamp into a display string in the app's language, a resource name into its react-query keys. Every
front end reads the same rules from here — mobile, web and desktop-web — so two apps cannot
decode the same link to different servers or call the same number valid in one and not the other.

Tags: `layer:foundation` · `platform:any` · `formfactor:any`. Foundation, because it depends on nothing
but [`@chatic/config`](../config/README.md) (the phone helpers remember the last country picked),
`libphonenumber-js` and `i18next` (the locale date labels read its current language). It has no React, no DOM it cannot do without and no React Native, so a phone shell and
a browser load it as it is. Folders and tags follow
[ADR-0377](../../../docs/adr/0377-every-project-carries-a-layer-a-platform-and-a-form-factor-tag-and-folders-group-families.md).

| File                 | Holds                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| `inviteLink.ts`      | `readInviteLink`, `decodeInviteLink`, `isEncodedInviteUrl` — the encoded invite link decoder     |
| `phoneNumber.ts`     | mobile-number checks, E.164, the country list and the remembered country (`ui.phoneCountry`)     |
|                      | `parseInvitePhone` — a typed invite number to E.164: international form first, then Korean local |
| `formatDate.ts`      | `formatDate(timestamp, fallback)` — locale string, or the fallback for a missing value           |
| `localeDate.ts`      | clock, short, long, full, day-heading and list-time labels in the i18next language; `HH:MM`      |
| `createQueryKeys.ts` | `createQueryKeys(resource)` — `all`, `list`, `detail` and `invalidateList` keys for one resource |
| `storeUrls.ts`       | `STORE_URLS` and `getStoreUrl(platform)` — the phone app's App Store and Google Play listings    |

The entry `@chatic/format` holds `inviteLink`, `formatDate`, `createQueryKeys` and `storeUrls`; the phone helpers are the
subpath `@chatic/format/phone` and the locale date labels the subpath `@chatic/format/locale-date` (see
below). Its consumers import this package.

## What the files do not tell you

- **`inviteLink.ts` is the only decoder of the encoded invite link `/i?t=<base64url(JSON)>`.** Mobile,
  web and desktop-web all call it, because a decoder that drifted would send one link to a different
  server than its siblings do. `readInviteLink` returns the target plus the token's shape — `failedAt` (the
  step that refused it), `length` and `ignoredChars` — and never the token, which holds the invite code;
  `decodeInviteLink` is the same call returning the target alone. It reads `t` only up to the first
  character outside base64url, because a link pasted into a chat can arrive with text glued onto its end
  (`…/i?t=eyJ…입니다`, a closing `)`) and the server never writes such characters into a token. A truncated
  token cannot be helped this way and still fails. Its UTF-8 step refuses what a strict `TextDecoder`
  refuses — an overlong form such as `C0 80`, a surrogate half — and `inviteLink.property.test.ts` checks the
  two agree on random bytes. It never throws, React Native included: that platform's query parser throws on
  a malformed `%` escape, and the decoder then reads `t` from the raw query instead.
- **The invite decoder avoids `atob` and `TextDecoder`.** `atob` rejects the url-safe `-` and `_` and React
  Native may not ship it; `TextDecoder` is absent from jsdom and not guaranteed on device. Decoding by hand
  behaves the same in every engine, and a latin1 shortcut would mangle the Korean cloud and place names a
  payload usually carries. The decoder checks nothing about the payload's authenticity: anyone holding a
  link can edit the address in it and re-encode it, which is equally true of the older `/s` link.
- **The phone helpers are mobile-only and E.164.** `libphonenumber-js/mobile` is imported, not `/min`,
  because the flow delivers a code by SMS and `/min` calls a Korean landline valid. E.164 is the wire value:
  the backend's phone hasher reads `countryCode` only for a local (`0…`) number and ignores it once the
  string starts with `+`, and E.164 cannot collide across countries the way local forms can. A missing
  country is "not yet answerable", not "invalid". The default country is the last explicit pick, then the
  caller's preferred one, then the device locale's region, then none; an empty picker with a disabled
  button says "pick one" without accusing the user of a mistake.
- **The phone helpers are a subpath, `@chatic/format/phone`, because they carry libphonenumber's
  metadata.** An entry on an app's eager path must not pull that in, and Metro, which bundles the phone
  shell, does not tree-shake: the invite decoder reaches the shell through this entry, and with the
  phone helpers in it the shell would carry the metadata too. The web phone screens and the desktop phone
  sign-in load the subpath from lazy routes.
  The alias is in `tsconfig.base.json`'s `paths`; a jest config maps it ahead of `@chatic/format`.
- **The locale date labels are a subpath, `@chatic/format/locale-date`, because they import `i18next`.**
  The same Metro reasoning as the phone helpers: the entry reaches the phone shell,
  and the shell's own code does not import i18next, so the entry must not bring it in. The labels read `i18next.language` at call time, so a label follows a
  language switch without a re-render hook, and an empty language falls back to the runtime's default
  locale. A missing or unparseable timestamp gives `''`, never `Invalid Date`. `formatListTime` prints the
  clock time for today and the short date otherwise; the short date drops the year inside the current year.
  `parseHourMinute` takes a 24-hour `HH:MM` (one-digit hour allowed) and returns minutes since midnight or
  `null`; `formatHourMinute` hands a malformed input back unchanged. Desktop-web is the only caller today.
- **`parseInvitePhone` needs no country.** It reads an international number first and falls back to a
  Korean local form, accepting the fallback only when it lands in Korea; anything else is
  `{ error: 'invalid' }`, never a throw. It is the desktop invite dialog's rule and differs from
  `readMobileNumber`, which needs the country the picker chose.
- **`readLocaleCountry` reads `navigator.language` when there is a `navigator`**, and returns `null`
  otherwise, so the package stays loadable where there is none.

## Store links

`STORE_URLS` holds the App Store and Google Play listings of the phone app; `getStoreUrl(platform)` returns
the listing for `'ios'` or `'android'` and `undefined` for anything else. desktop-web points users to the phone
app with them, and the phone shell's update prompt opens them (`apps/mobile`, `@chatic/host-mobile`). They live
here, not in a host package, because both a `platform:web` app and the `platform:mobile` shell read them.

## Verify

```bash
npx nx run-many -t lint,typecheck,test -p @chatic/format
```

The jest config maps `@chatic/config/*` ahead of the generic `@chatic/*` rule, and runs on the shared jsdom
environment because the phone tests set `navigator.language`.
