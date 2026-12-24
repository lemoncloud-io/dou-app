# place-profile — the identity home shows, and the name it shows it under

A profile is **per place**: a nick and a photo scoped to one site, not to the account. Home is where
that profile is _read_ — the top-right avatar, the name in the profile dropdown — and where its
absence is announced: in the empty name slot, and by a banner that opens the create form.

This document owns home's three rules: which source the header identity comes from, when the banner
shows, and how a place's name is turned into something a user should see. The form itself and the
room-settings nudge belong to [place](../place/README.md) and [channels](../channels/README.md).

## Header identity — one tier, chosen whole

`features/home/lib/resolveHeaderProfile.ts` picks an identity tier and takes the name and the image
from the same tier. There is no cross-source mixing: an empty field is never back-filled from a
lower tier, because a name from one source beside a photo from another is a person who does not
exist.

| Tier        | Chosen when                             | Home passes it          |
| ----------- | --------------------------------------- | ----------------------- |
| `'site'`    | the place profile has a nick or a photo | yes                     |
| `'account'` | the account record has a name or photo  | **no** — see below      |
| `'setup'`   | neither                                 | the fallback that fires |

**Home never supplies the account tier.** `HomePage` calls the resolver with `siteName` and
`siteImageUrl` only, so on home the resolver has exactly two outcomes: the place profile, or the
setup prompt. The account tier exists in the function for other callers; reading the resolver alone
would suggest home falls back to the account name, and it does not.

That refusal is the point. The account record's `name` is `***<last 4 digits>` for a phone signup
and a raw UUID otherwise — never something to print where a person's name belongs. The avatar
follows the same rule: `displayImageUrl` is `myProfile?.thumbnail` with no account-photo fallback,
and `ProfileAvatar` draws its own default glyph when that is empty.

## The nudge — where a missing profile is announced

`kind === 'setup'` renders `homePage.setupProfile` ("프로필을 설정해주세요" / "Set up your profile")
in place of the name, in the header pill and at the top of the profile dropdown.

It is one of two signals on home; the other is [the banner](#the-banner--a-missing-profile-on-home)
below.

- **Entering a place forces nothing.** Switching into an existing place does not open a setup dialog.
  A user with no place profile uses the app normally; the nudge sits in a name slot that was empty
  anyway. The exception is a place being **created**: home's create flow has a profile step for it,
  which can be skipped ([place-channel-create](./place-channel-create.md)); the cloud invite asks for
  one for the place it enters, and that step is required until a save fails
  ([invite](../invite/README.md#cloud-invites-the-profile-comes-after-the-place)).
- **This label reads the cache.** It shows while my row has not reached the device, too. It is a
  fallback for an empty name slot, not a verdict — the prompts that act on "no profile" ask the
  server instead (the banner below, and channels' room settings).
- **Only my own profile is nudged.** Someone else's missing profile is not something I can fix, so
  there is nowhere for a tap to go. Other people's rows keep their normal fallbacks.

The dropdown's single action is `플레이스 설정` → `ROUTES.place.settings(selectedSiteId)`, and the
profile form is reached from that hub. The entry is `disabled` when no site is active, because the
route is keyed by a site id and there would be nothing to open. It works on the relay too — relay
still supplies a `selectedSiteId`.

The other place a missing profile is announced is my own member row in room settings, which taps
straight through to the create dialog. That row and the dialog are owned by
[channels](../channels/README.md); it prompts only on the server's answer that I have no profile in
the active place, never on a local cache that does not hold my row yet.

## The banner — a missing profile on home

The entry steps ask whoever enters a place from now on. They leave people behind: members from
before they existed, anyone who left the step (the create flow's `Maybe later`; a cloud invite is
already accepted when it asks, and a failed save makes its step closable), and anyone whose profile
read failed open at that moment. The
banner is where they are asked again. `usePlaceProfileNudge` decides; `PlaceProfileBanner` renders.

- **It shows only on the server's answer.** `usePlaceProfileAbsent` — `profile.get-mine` answering
  `active: false` with no nick — as room settings uses. A cache without my row shows nothing.
- **The read waits for the socket and for a settled place.** Home mounts before the socket is
  verified on a cold start, and mid-switch the session can still be on the place being left. A read
  sent then fails or answers for the wrong place, the judgement fails open, and the banner would be
  missing on the cold start it exists for. A switch is any in flight app-wide (the shared mutation
  keys), not only home's own: a push tap or the search screen switches places while home stays
  mounted.
- **A cached nick holds the read as well as the banner.** Someone with a profile can never see it, and
  re-asking on every return to home and every reconnect would only cost requests — or, on a read
  that fails open after a reconnect, take down a banner that was right.
- **A nick in the cache hides it at once**, so a save from anywhere (the banner's form, place
  settings) takes it down without another read.
- **It moves only when it changes on screen.** `isSettled` says the verdict is in (the read answered,
  or a nick, a dismissal or a switch decides it without one); until then the banner is not decided, so
  the card that is there when home opens does not slide in. Closing it collapses it, and the rooms
  below slide up (`CollapsePresence`, [motion](../../../../../libs/design-system/patterns/mobile/docs/components/motion.md)).
- **The form outlives the card.** That optimistic nick hides the card before the server answers, so
  the form is mounted beside it, not inside it — a failed save keeps its error on screen. The form
  (`PlaceProfileCreateDialog`: the profile step, then a done step) can be left, by `Maybe later` or by
  close with the unsaved-changes guard: the banner is an invitation, not a gate.
- **Closing it lasts until the app starts again**, per place and person (`${sid}@${uid}`, in an
  in-memory store). Persisted, it would become a one-time notice and leave the people it is for
  without a name; in component state, leaving home for a room would bring it back.
- **Under the chat tabs.** In both homes it sits under the chat tabs, above the rooms (in a cloud,
  the place chips and the tabs both come first). On the relay it takes the cloud promo's slot while it
  shows — one banner at a time. With no tabs drawn (no place yet) it leads the guidance instead.

Places I never open are not asked about. The server writes a profile to the place the session is in,
so the banner can only ask about the active one.

## Place display name — never the backend string

The relay's personal place is named `default`/`#default` at the backend and has site id `0000`. That
string must not reach a screen. `apps/web/src/app/utils/resolvePlaceDisplayName.ts` is the single
pure function that decides. It takes the place, an `isDefaultCloud` flag and the translator, and
returns the branded `placeList.defaultPlace` label ("DoU Home" in both languages) when `isDefaultCloud`
is true **or** `place.id === HOME_PLACE_ID` (`'0000'`), and `place.name` otherwise.

Two signals rather than one, because the callers hold different things. A hook that knows the
session knows `selectedCloudId`; a list row holds only a place object. `HOME_PLACE_ID` is the real
runtime sid, so the row still resolves correctly on its own — the home place row's chips
(`PlaceChipRow`) pass `isDefaultCloud: false` and rely entirely on the id, since the place row is not
rendered on the relay at all.

`useActivePlaceName` is the hook form: it observes the active place row and runs the same function,
falling back to `{ id: sid }` when the row is not cached yet so a dialog title never flashes empty.
It drops the previous row on **every** sid change — keeping it would go on answering "DoU Home" after
a switch away from the relay, because the retained row still has id `0000`.

Keeping this a pure function rather than a hook is what stops the list row and the dialog title from
drifting apart.

## Notes for implementers and tests

- Do not add an account-name fallback to the home header. The value it would print is a masked phone
  number or a UUID, and it would appear exactly when the nudge is most useful.
- A profile edit reaches home through the observed cache, not through a session refresh, so no
  re-login or re-fetch is needed to see it.
- `PlaceChipRow` hard-codes `isDefaultCloud: false`. If the place row ever renders on the relay,
  that argument has to become real or the home place will print `default`.

## Further reading

- [README](./README.md) — the header, dropdown and place rail these values feed
- [ADR-0162](../../../../../docs/adr/0162-home-asks-for-a-missing-place-profile-with-a-banner.md) — why
  a banner, and why it is not a gate
- [place](../place/README.md) — the profile form, the settings hub and its routes
- [channels](../channels/README.md) — the room-settings member row and its nudge
- [`libs/core/data`](../../../../../libs/core/data/README.md) — the profile cache and `setMyProfile`
