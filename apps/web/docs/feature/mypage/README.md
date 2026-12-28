# mypage — the account hub and the tree below it

`apps/web/src/app/features/mypage` owns the MY tab and the tree behind it: **21 pages** across four
depths, from the identity card at `/mypage` down to policy text and the Lab (experiments and the debug
unlock). It is the
app's settings surface, and it is also where three different kinds of profile meet — which is the
single thing most likely to be got wrong here.

The feature holds no session and no repository of its own. Every read is a hook from `app/hooks/` or
[`@chatic/runtime-react`](../../../../../libs/runtime/core/README.md); the chrome around it — the
floating nav, safe areas, keyboard insets — belongs to
[shell/layout-shell.md](../../shell/layout-shell.md).

## Layout

Pages, components, hooks and one `lib/` helper. The route table declares one route per page here,
plus feedback's, whose screen lives in another feature.

### The four depths

| Page                                                            | Route (`ROUTES.mypage.*`)        | What it is                                                                                                                                      |
| --------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `MyPage`                                                        | `/mypage`                        | the tab — identity, subscription, clouds                                                                                                        |
| `LoginPage`                                                     | `/mypage/login`                  | sign-in, reached when a guest taps the hub card; the one-screen login when `feature.auth.oneScreenLogin` is on ([auth](../auth/login-entry.md)) |
| `EmailLoginPage`                                                | `/mypage/login/email`            | email + password sign-in, development stages only (`feature.auth.emailLogin`)                                                                   |
| `AccountInfoPage`                                               | `/mypage/account`                | account hub — edit, social links                                                                                                                |
| `SignInMethodsPage`                                             | `/mypage/account/sign-ins`       | the sign-in methods and the sheet that attaches one (`feature.auth.accountScreens`)                                                             |
| `ProfileEditPage`                                               | `/mypage/edit`                   | the account (relay) profile: name and photo                                                                                                     |
| `CloudManagePage`                                               | `/mypage/cloud-manage`           | owned clouds under the plan that allows them                                                                                                    |
| `CloudHubPage`                                                  | `/mypage/cloud-manage/:id`       | one cloud's menu — profile, information, places, keys, usage                                                                                    |
| `CloudEditPage`                                                 | `…/:id/edit`                     | the cloud **entity's** name, owner-only                                                                                                         |
| `CloudDetailPage`                                               | `…/:id/detail`                   | the cloud's facts, its recovery email, and where it is released                                                                                 |
| `CloudPlacesPage`                                               | `…/:id/places`                   | the places the cloud holds                                                                                                                      |
| `CloudKeysPage`                                                 | `…/:id/keys`                     | the cloud's access keys — members, active and ended keys, issue, change, revoke                                                                 |
| `CloudUsagePage`                                                | `…/:id/usage`                    | the cloud's spend by hour and by period, where it went, and today's counts                                                                      |
| `MyKeysPage`                                                    | `/mypage/keys`                   | the access keys the signed-in user holds, by cloud                                                                                              |
| `SettingsPage`                                                  | `/mypage/settings`               | device and app preferences, version, logout                                                                                                     |
| `NotificationSettingsPage`                                      | `/mypage/settings/notifications` | push mute and message preview                                                                                                                   |
| `AppPermissionsPage` ([permissions](../permissions/README.md))  | `/mypage/settings/permissions`   | the five device permissions and their state; the row is drawn only in an app that can say                                                       |
| `LabPage`                                                       | `/mypage/settings/lab`           | experiments, the mini app card with DoU's games, debug-only pages, the debug unlock                                                             |
| `PolicyListPage` · `TermsPage` · `PrivacyPage` · `LicensesPage` | `/mypage/policy/*`               | the legal text; terms and privacy read the published edition through `PolicyEditionView` and offer a retry when it cannot be read               |

`/mypage` is the only one of these the floating nav appears on: `UnifiedLayout` matches that path
exactly, so every depth below it is nav-free without needing its own opt-out.

## Responsibilities

**In** — the hub's rows and their state branches, the settings tree, the account profile editor,
cloud management, and the policy screens.

**Out** —

- **The feedback screen.** Its URL is `/mypage/feedback` and its route is declared here, but the
  page belongs to [feedback](../feedback/README.md).
- **The debug panel.** Lab hosts the unlock gesture; [debug](../debug/README.md) owns the gate and
  everything behind it.
- **The sub WebView pages.** The pages the Lab opens in the sub WebView are `IN_APP_PAGES` in
  `consts/inAppPages.ts`, games so far but not only games. Each names an app id, resolved for this
  build's stage by the same list a page link uses (`bridge/subWebViewApps.ts`), and a tap opens it with
  `openSubWebView` and that id — so what the page shares names the app. Each names its `surface`: a
  `miniApp` page is a row in Lab's Mini apps card for everyone (Raise DoU, Closer Word, Sky 45 — see
  [The mini app card](#the-mini-app-card)), a `debug` page stays in the "In-app" card that only debug
  mode draws (Echo) — the flask's unlock shows it in a store build too; LOCAL and DEV start unlocked. What the
  sub WebView is, and what it allows, is the phone shell's
  ([sub-webview.md](../../../../mobile/docs/webview/sub-webview.md)).
- **What an experiment does.** Lab holds the switch; the feature behind it, and the rule that reads
  the switch, belong to that feature — the place invite's to
  [invite/place-invite.md](../invite/place-invite.md), the chat input lock's to
  [channels/chat-room.md](../channels/chat-room.md#the-input-lock-a-lab-experiment).
- **Logout itself.** The row opens a dialog and navigates to `ROUTES.auth.logout`;
  [auth](../auth/README.md)'s `LogoutPage` does the cache teardown and session end.
- **Social link detail.** [account](../account/README.md) is the canon; `useSocialLinks` here is the
  screen's orchestration only.
- **Place profiles.** Editing your nickname inside a place is [home](../home/README.md)'s overlay.
- **Subscription screens.** The row routes into [subscription](../subscription/README.md).

## The shared contract

### Three profiles meet here, and only one of them is "your profile"

This is the section to read before touching anything on these screens.

| What                  | Where it is edited                 | Scope                                        |
| --------------------- | ---------------------------------- | -------------------------------------------- |
| **Account profile**   | `ProfileEditPage` (`/mypage/edit`) | the relay account — name, photo, email       |
| **Cloud entity name** | `CloudEditPage`                    | the cloud organization itself                |
| **Place profile**     | home's `PlaceProfileEditDialog`    | your nickname and thumbnail inside one place |

The hub's card, the header name and everything `/mypage/account` leads to are the **first** one, and
it is always the relay account's — the same record whichever cloud is connected.

Its source is the stored relay token, not the user cache, and that is deliberate. A cloud session
mints a different uid on a different backend, and the cache is physically keyed
`${type}:${cid}:${uid}:${id}` and read by the repositories under the live scope — so while a cloud is
active, the relay `user` row is out of their reach. `useMyUser()` reads the token;
`useUpdateProfile()` writes through `user.update` pinned to the relay slot and patches the server's
response back into that token. **Read and write share one scope**, which is the invariant an earlier
attempt inside the data layer could not hold — see [place](../place/README.md) for that history.

The editor's name field takes up to 30 characters, and its hint states that number from the same
constant (`profileEdit.nameHint` interpolates `{{max}}`) — the place profile's 20 is a different limit.
A save that went through says `profileEdit.saveSuccess` before going back; a failed one stays put.

### The hub asks about the account; the settings depth asks about the session

`useIsAccountGuest()` is what the hub branches on. Every row on it is account-scoped — your profile,
your subscription, the clouds you own — so it must answer for the same subject the header name shows.
`runtime.session.useRuntimeProfile().isGuest` answers a different question: what the **currently
connected cloud's delegated user** is allowed to do. Use that one on a hub row and a signed-in person
sees a "sign in" card the moment they enter a cloud.

The hub is not its only caller. Anything the relay account does whatever cloud is open asks the same
question — the relay invite's phone proof picks `login` or `link` from it, because a guest who has
joined a cloud reads there as that cloud's member.

`SettingsPage`'s logout row gates on `useRuntimeProfile().isGuest` when both `feature.auth.guestCloudSave`
and `feature.auth.accountScreens` are off, and on `useIsAccountGuest` when either is on. The two can disagree while
a cloud session is active, so that is the hook to look at first if the logout row goes missing for
someone who is plainly signed in.

### Two rows change their destination, not their label

- **Subscription.** Always the subscription list — it has a state for everyone, and its empty
  state is what leads to the guide. Branching here on `isValid` sent a scheduled cancellation,
  still paid for, to the pitch.
  The row shows for an account, and for a guest where the host hands the buyer to the website
  (`runtime.checkout.kind === 'web'`, a browser tab): the website signs the buyer in itself, whereas
  where the host sells in its app store a guest signs in here first and so waits for an account. The
  list and the guide still open there; the hand-off to the website starts at the plan picker.
- **Version.** It goes to the store **only when an update is actually pending**, and the
  up-to-date / update-available label shows on iOS only, because Android has no live-version source
  and a label there would be a guess. Otherwise the row is inert — it is informational and carries
  no hidden action.

### The cloud row shows for every signed-in account

Cloud management has a state for everyone: an empty card that starts a subscription (where the host
sells in its app store, `runtime.checkout.kind === 'store'`; elsewhere the card says a subscription
takes the app), the list, and the lapsed list whose leftover clouds still need releasing. It used to
be gated on owning a cloud, which hid the first of those — and gating on `isCloudActive` ("currently
switched into a non-default cloud") would be worse still, hiding the only release path from exactly the people who need it: a
user over their allowance after a downgrade, or a lapsed subscriber, both sitting on DoU Home.

Invited clouds never appear in it. The list is the relay catalog (`view: 'mine'`), and you cannot
release someone else's cloud.

### The account screens split My page by sign-in state

`feature.auth.accountScreens` (off by default, on in LOCAL and DEV) swaps the hub's body for one of three
groups in `components/MyPageAccountSections.tsx`, picked in this order:

| State                               | What the hub shows                                                                                                                                                                                                   | Where it ends                                    |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Opened by QR (`useIsPairedSession`) | the name, "signed in from another device", one line that logging out there ends this one, subscription, the clouds row and my keys                                                                                   | Settings' logout, this computer only             |
| No account (`useIsAccountGuest`)    | "Link to an account" with two benefits and a Sign in button, the card of clouds joined without signing in with Link on each row, a line on how to leave a cloud                                                      | no logout; a cloud is left from its own settings |
| Signed in                           | the profile with the sign-in method, then "my account" (sign-in methods, subscription), "clouds" (made and joined counts, my keys, the move row), "other devices" (signing in another device by QR or code, devices) | Settings' logout                                 |

The profile's "signed in with" line names the method this sign-in used (`runtime.session.useSessionSignInMethod`,
recorded at login), email included; only a session that never recorded one falls back to the first
attached method. The sign-in methods list still shows the attached methods only.

With the flag on, Settings' support section starts with a Help row that opens `/help`, the help topics, signed in or not.

The card and the row say "연동" (link to the account), never "옮기기" or "저장"; the sheets they open (`GuestCloudLoginSheet`, `GuestCloudSaveSheet`)
and the toasts after signing in take their words from the shared `guestCloud.*` copy. The card and the move row live in
invite's `GuestCloudSaveRow.tsx` beside the old rows, and also need `feature.auth.guestCloudSave`, which
supplies their data. Signed out, Link opens the sign-in sheet for that cloud; signed in, the row opens
the move sheet.

The QR view cannot name the kind of device that approved it (phone, tablet, desktop, web): the
pairing claim carries only the approver's name, taken from its user agent, so the line stays generic.

The method in the profile line is a guess from what is attached, social first, then the phone: the
server keeps no record of which one this session used.

**Sign-in methods.** `/mypage/account/sign-ins` lists Google, Apple and the phone number, each attached
or not. Attaching opens `SignInAttachSheet` before anything happens, because an attached method cannot
be removed; it then shows either what now signs in, or that the method already belongs to another DoU
account, with "leave it" and a switch that goes through the logout dialog. An account holds one social
method, so with Google attached the Apple row says so and has no button. A browser cannot sign in with
Google or Apple, so those rows say the phone app adds them. The phone goes through the code sheet in
link mode, which shows its own error when the number belongs to another account; the blocked sheet is
reached by Google and Apple. The page sends anyone without an account, or with the flag off, back to My
page. With the flag on, the old block in account info is hidden.

**Logout.** `AccountLogoutDialog` replaces the confirm and the separate pairing dialog. It lists what
stays (chats and clouds after signing back in, the clouds joined without signing in) and how many devices
signed in from this one log out with it, counted by device name, with the cloud caveat when a cloud approval
is among them. The list is `@chatic/feature-pairing`'s `approvedPairingsQuery`, the same cache entry the
devices screen fills and invalidates. Confirm waits until that list has been read and revokes exactly the
approvals it showed; a
list that could not be read shows no devices and revokes none. The dialog stays open, without a cancel,
until the revokes settle, then goes to the logout page. A device opened by QR says only it logs out. Without the flag, Settings keeps both old dialogs.

### Cloud management is one list and one tree per cloud

`/mypage/cloud-manage` lists the owned clouds under the subscription that allows them. What the
subscription has to say — the banner for a block, a lapse or a queued downgrade, the `used / limit`
figure, the current plan card — is composed from [subscription](../subscription/README.md)'s barrel
(`CloudManageBanner`, `CurrentPlanCard`, `useCloudManageScene`, `useCloudQuota`); this feature
derives nothing about the membership itself. A row's badge comes from `resolveCloudRowState` in
`app/utils`, and its name from `cloudDisplayName` beside it — the same two home's switcher draws,
so a cloud never reads one way in the sheet and another here. The rows come from `useOwnedClouds`,
which lets a locally cached name win over the catalog's, as home's header does: the catalog re-reads
on every mount, and the relay can still answer with the old name for a moment after a rename, which
is exactly when closing the profile screen remounts these screens. The add button raises `stores/useAddCloudRequest` like home does, and is away
while a banner is up — that is the state in which the server would refuse the cloud, and the
banner is what explains it.

A row opens the cloud's hub, which fans out into three screens that follow the `place` vocabulary:
`edit` writes, `detail` reads (the word `info` is not used — it reads as both), `places` lists.

**Only the places screen switches into the cloud.** The place list is the cloud's own cache, filled
by its own sync — the relay holds the catalog row and nothing below it. So `CloudPlacesPage` calls
`useEnsureCloudSession`, which switches the whole app into the cloud on entry (once per cloud id,
with a retry on failure) and keeps the user there afterwards; `CloudSessionGate` holds the body until
it is live. The rename does not switch: `cloud.update` is sent to the relay whichever cloud is
active, because the name it changes is that catalog row, so `CloudEditPage` edits from wherever the
session already is. It is drawn on the shared edit frame ([create and edit frames](../../shell/create-and-edit-frames.md)):
the header's save is off until the name changes, and leaving with an unsaved name asks first. The
save counts only when the answer carries the name that was sent, and the list cache takes the
answered name ([subscription](../subscription/README.md) has the rule). The hub still disables both rows for a cloud that is not ready to be entered —
one still provisioning, one that failed, one the relay holds — and keeps the information screen,
which is where that state is explained and where the cloud is released.

**A cloud whose setup failed gets a retry row on the hub.** It asks the relay to set the cloud up
again (`useRetryCloudSetup` → `CloudRepository.retryCloudSetup`, the relay's workspace route), re-reads
the catalog so every cloud screen shows the cloud as provisioning, and says so in a toast. The relay
takes a retry only while the cloud is `init` or `error`, only from its owner, and only while the cloud
holds no workspace slot — so a cloud that failed after its slot was assigned (`slotId` or `accountNo`
on the catalog row) gets no retry row (`canRetryCloudSetup`). A refusal that still comes back is the
failure toast, and releasing the cloud on the information screen is what is left. The button sits on the hub rather than on the
switcher's row, which explains the state and leads here.

**The recovery email is set on the information screen, nowhere else.** Creating a cloud asks for
no address and entering one never checks for it, so a cloud without one is an ordinary cloud, not an
unfinished one — the address only matters on a new device or after a reinstall, which is when the
cloud would otherwise be lost. The field reads "not registered", offers to register, and says what
the address is for in one line, without pressing for it. Registering raises
`stores/useEmailBindRequest`; the dialog that answers it (`EmailBindRequestHost`) belongs to
[subscription](../subscription/README.md) and binds the address to this cloud with `verify-email`'s
`confirm` step. Before this, the email was asked for while adding a cloud, the switcher refused to
enter a cloud without one, and "구독 관리" carried a banner listing those clouds — three places
pressing for something optional, and the user had no way to say "no".

**Releasing lives on the information screen, nowhere else.** It is irreversible and cascades, so it
sits at the foot of the read-only facts behind a confirm, not on a list row. Releasing the ACTIVE
cloud ends the cloud session and reloads: the session's tokens name a cloud that no longer exists.

**Two designed things are not drawn.** The profile screen's photo slot — the cloud model has no
image field, and a slot that could not save is worse than none — and the payment-failure banner,
for the same reason the subscription screens leave it out: the relay has no grace-period signal.

### Language defaults to the device, and only a choice is remembered

The language sheet lists **Device language** first, then `한국어` and `English`, and ticks the stored
choice (`ui.language`, default `system`) — not `i18n.language`. With `system` the two differ in
meaning even when they show the same language, and the tick has to say which one the person picked.
`useLanguagePreference` writes the choice and switches the screen at once; the row's trailing label
reads `mypage.language.<choice>`.

How `system` becomes a language, and how the choice reaches the native shell the way the theme does,
is in [state/stores.md](../../state/stores.md#the-language-choice--uilanguage).

### The font is the DoU font or the device's own

The font row opens a sheet with **DoU default** and **Device font** (`ui.font`, default `dou`, kept on this
device). `useFontChoice` stores the pick and marks the root with it, so the screen changes at once. What the
mark does is in [shell/build-and-test-config.md](../../shell/build-and-test-config.md#fonts). The language and
font sheets are both a `ChoiceSheet`.

### Clear cache keeps what the server cannot give back

The **Clear cache** row has no subtitle and no confirm dialog: the tap itself calls
`useClearLocalCaches`, which runs `runtime.data.clearLocalCaches()` across every cloud this device
holds a partition for. Invited clouds and invite dismissals survive — the cache is the only copy of
both — and so do the session and tokens. Unsent messages do not, and nothing on screen warns about
that any more; the row is a plain "clear cache" by product choice. What is swept, and why the sync
cursors go last, is in
[`libs/runtime/core`'s data doc](../../../../../libs/runtime/core/docs/engine/data.md#clearing-the-cache).

A clean sweep **reloads the page**. Screens and react-query still hold what they already read, so
without the reload the old data would stay on screen until each one happened to refetch. A partial
failure does not reload: an error toast stays, and a retry repeats the whole sweep. While the sweep
runs the row is disabled and shows a spinner in place of its chevron, so a second tap cannot start
another sweep.

### The unlock moved off the version row

Tapping the app version ten times used to open the debug gate, which meant one row had to be both a
store link and a hidden gesture — and a tap that navigates to the store can never complete a ten-tap
count. The gesture now lives on `LabPage`, on the flask icon inside the intro card: `aria-hidden`,
`tabIndex={-1}`, advertised nowhere. `useDebugUnlock(runtime.settings.get('debug.entryCode'))` owns
the counting and the code challenge; see [debug](../debug/README.md).

Once unlocked, Lab shows a single destructive row that opens the panel at full size.

### Lab is where experiments are switched on

An experiment is a feature that works but is not ready to be on for everyone. Each one is a config
key on the registry's `labs` surface — default off, and declared killable by the server — and Lab
draws a hand-built row for it in the **Experiments** card. No renderer walks the registry; a new
experiment adds its own row, as a `user` key does in Settings.

Every switch sits in the one **Experiments** card, so a person sees the whole list in one place.
DoU's own sub WebView pages are not here: they have nothing to turn on, and are rows of the Mini apps
card below. Today there are two:

- **Place invite** (`feature.placeInvite`), through `usePlaceInviteExperiment` — see
  [invite/place-invite.md](../invite/place-invite.md).
- **Chat input lock** (`feature.chatInputLock`), through `useChatInputLockExperiment` — see
  [channels/chat-room.md](../channels/chat-room.md#the-input-lock-a-lab-experiment). Turning it on
  only adds a row to each room's settings; no room is locked until that row says so.

A row's subtitle is one short line because `ListRow` truncates a subtitle to a single line, and there
is no note under the card: what a switch does is the feature's own doc.

The switch only lets the feature in. Who may use it, and where, is still the feature's own rule —
turning on Place invite does not give a non-owner the menu entry. The value lives in this device's
local storage, so another device of the same person starts with it off.

### The mini app card

Below the Experiments card, **Mini apps** holds two things. DoU's own pages are rows in it for
everyone, wherever the card is drawn — on any app, on the Default Cloud, and with the mini app tab on:

- **Raise DoU** (`두유 키우기` in Korean), the raising game.
- **Closer Word** (`가까운 말` in Korean), a word-guessing game played in a chat room the page itself
  asks for.
- **Sky 45** (`두유, 하늘에서 45초` in Korean), a short dodging game with no data or permissions.

They are `IN_APP_PAGES` with `surface: 'miniApp'`, handed to the card as its rows by `LabPage`, which
also opens them (see "The sub WebView pages" above); with the launcher they sit right under its **Open
mini apps** row, above the owner's rows. The rest of the card is the cloud's launcher, drawn
around those rows only where the bullets below allow; with no launcher and no page the card is not
drawn at all.

While `feature.miniApp.tab` is on — every build by default — the launcher is left out and only
DoU's pages stay: the cloud's mini apps live in the mini app tab instead, kept on the server
([miniapps](../miniapps/README.md)). The Lab reads only that setting, not the tab's code. A build
where the setting is turned off keeps the launcher as described here.

The launcher opens DoU's hub for the active cloud in the sub WebView,
with who is looking and the cloud's mini apps, and the hub opens the one chosen
(`components/MiniAppCard.tsx`, `hooks/useMiniAppLauncher.ts`). It is the phone's half of the feature
the desktop web carries in its settings, and behaves the same way:

- **Where it shows.** Only in an app whose handshake says `subWebViewOpenScope: 'anyHttps'`: an older
  app would refuse an owner's link, and a browser tab has no sub WebView. The launcher is never
  drawn on the Default Cloud (Home), which is the relay's — no owner, no mini apps; DoU's own pages
  still are.
- **The way in.** One **Open mini apps** row, first in the card, for everyone, always opens the hub
  (`https://apps.chatic.io/`, `apps-dev` in a development build). The hub gets `MiniAppLaunchParams`:
  the cloud, the open place, my id _in this cloud_ and name (the place nick, else the cloud profile's
  name), `isOwner`, and `miniApps` — each mini app's id, name and host, never its address. A second
  press while the first open is out sends nothing.
- **Opening the one chosen.** When the hub closes with `result = { action: 'openMiniApp', id }`, the
  card looks the id up in its own list and opens that address. An id the list does not hold opens
  nothing, so the hub can only name a mini app the owner saved. That page gets the cloud, the place
  and my id and name — no `isOwner` and no list; telling a third party who owns the cloud, or which
  other sites it uses, is information it was never asked to hold.
- **A site DoU does not run** is opened only after the user agreed to hand it those names, once per
  account and host (`dou.miniAppConsent.<accountId>.<host>`). Declined, nothing opens.
- **The owner's list.** Only the owner sees the cloud's mini apps here, as manage rows (the name, then
  "host · Edit") that open the edit sheet, plus **Add mini app** while there is room (up to
  `MINI_APP_LINK_LIMIT` = 10). A mini app needs a name of at most `MINI_APP_LINK_NAME_MAX` = 30
  characters and an address the shell opens — plain https, no port, no sign-in part, and not on the
  hub's own host, which would hand that page the hub's `isOwner` and list. Both are checked
  by the shared `checkMiniAppLink`, the same rule the desktop uses, and `parseMiniAppLinks` drops any
  stored entry that no longer passes it. When the hub closes with
  `result.action = 'openMiniAppLinkSettings'`, the add sheet opens, for the owner only.
- **Where it is kept.** On this phone only, as one JSON list per cloud through the device store
  under `dou.miniAppLinks.<cloudId>` (an empty list removes the key). Another cloud never shows it,
  and members do not see it until the list moves to the server. The list is read while rendering, not
  in an effect, so a press in the commit right after a cloud switch cannot send the previous cloud's
  list with the new cloud's params.
- **Whose result counts.** The hub's result counts only for the view this card opened on the hub, and
  only while the same cloud is open: a site that closes with the same result does nothing, and so
  does a hub that closes after a cloud switch. A switch also drops an open sheet and an unanswered
  consent question, so agreeing cannot hand one cloud's site the next cloud's names.

Who owns a cloud is read from positive evidence only: the cloud is in the account's owned catalog
(`useCloudSessionCatalog`). "Not in the invited list" is not used — that list starts empty on each
mount and fills in later — so the owner's controls and `isOwner` stay off until the catalog answers.
The tiers, the consent and the params are decided in ADR-0297; what the shell does with each tier is
[sub-webview.md](../../../../mobile/docs/webview/sub-webview.md#where-it-may-go).

### The hub's header follows the other tabs, and the screens answer by touch

**The header.** `/mypage` is its own scrollport, so its header is `sticky` and carries the safe-area
inset itself — padding on the container would scroll away with the cards and leave them passing
under the status bar. Once the cards move, `useScrollChrome` flips `scrolled`: the header's hairline
appears and the title steps from 22px to 20px, as home's divider and the notifications inbox's title
do, so the three tabs behave alike. The border is always drawn and only changes colour, and the 36px
gear sets the bar's height, so neither change moves the cards by a pixel. Both transitions stop
under reduced motion.

**Haptics.** Through `haptics.play` in `app/bridge/haptics.ts`. `selection`, `warning` and `success`
mean what they already mean on home and in the notifications inbox; `error` is first used here, for a
failure the screen also reports with a toast:

| Moment                                                                                    | Kind        |
| ----------------------------------------------------------------------------------------- | ----------- |
| A switch flips — dark mode, push, message preview, each Lab experiment                    | `selection` |
| A different language or font is picked (picking the one in use plays nothing)             | `selection` |
| A destructive confirm opens — logout, releasing a cloud                                   | `warning`   |
| The account profile or the cloud name is saved; a cloud is released                       | `success`   |
| Saving the profile or cloud name, releasing a cloud or changing push fails (with a toast) | `error`     |

Navigation rows play nothing: the page change is the feedback. The app icon sheet plays nothing
either — iOS answers an icon change with its own alert. The pairing logout confirm that can follow
the logout one plays nothing more, so one logout warns once.

### UI comes from web-ui-kit, and missing pieces are added there first

`MenuCard` (rounded card with an optional section header), `ListRow` (leading/trailing/subtitle
slots), `Switch`, `IconChevronRight`, `IconSettings` — all from
[the mobile design system](../../../../../libs/design-system/components/mobile/docs/guide/README.md). `PageHeader` is the app's own, from
`ui/components`. When a screen needs a primitive the design system lacks, it is defined in the
library first and imported, never written locally and never reached for through `@chatic/design-system-primitives`.

**Scrolling is the page's own job.** None of these screens use a fixed-height layout with an inner
scroller; each is `overflow-y-auto`. `/mypage` clears the floating nav with `BottomNavSpacer` at the
end of its content rather than padding on the container, and the depths need only a tail padding
because they have no nav.

## Usage

The feature exports its route table, which the router mounts under `/mypage/*`. Screens read state
through hooks and never touch a core object: `useIsAccountGuest` for the hub's branch, `useMyUser`
for the account profile, `useOwnedClouds` for owned clouds (the catalog with cached names over it;
`useOwnedCloud` narrows that to the cloud a URL names), `useEnsureCloudSession` to make that cloud the live session (the places screen),
`useActiveCloudPlaces` for its places, `runtime.session.useSessionSelection` and `useRuntimeProfile`
for the session, `useDevicePushMute` for the mute toggle, `useLanguagePreference` for the language
sheet, `useFontChoice` for the font sheet and `useClearLocalCaches` for the clear-cache row.

### What not to do

- **Do not branch a hub row on `useRuntimeProfile().isGuest`.** See above.
- **Do not add a settings row to `/mypage`.** The tab is an identity screen; the gear exists so it
  can stay short. A device or app preference goes in `SettingsPage`.
- **Do not give the version row a side effect again.** It is informational unless an update is
  pending.
- **Do not write the account profile through the active cloud's facade.** `useUpdateProfile` is
  relay-pinned, and it does not write the repository cache either — a relay row written while a
  cloud is active is one the repositories would not read back.
- **Do not put a hardcoded colour or a local card component on these screens.** Add it to
  web-ui-kit.

## Notes for implementers and tests

- **Specs sit beside the files they cover**, and most of the feature has one. What has none yet:
  three hooks (`useDeleteCloud`, `useMiniAppLauncher`, `useOwnedCloud` — the last two run inside
  the specs of `MiniAppCard` and the cloud pages, which leave them unmocked), six components
  (`AppIconSelectSheet`, `CloudIdentity`, `CloudSessionGate`, `LogoutDialog`,
  `SectionLabel`, `SocialProviderIcons`), and seven pages
  (`AccountInfoPage`, `CloudPlacesPage`, `EmailLoginPage` and the four policy pages), which are
  checked in the browser preview.

    ```bash
    npx jest --config apps/web/jest.config.js features/mypage
    ```

- **The account-guest rule cannot be exercised from a guest boot.** Every boot rewrites the relay
  token through guest keepAlive, so a seeded signed-in storage state is overwritten. The judgement
  itself is unit-tested in
  [`useMyUser.test.ts`](../../../src/app/hooks/useMyUser.test.ts) (roles, missing relay session, no
  role assigned); the on-screen behaviour while a cloud is connected needs a real account.
- **`useDevicePushMute` has no read endpoint behind it.** The displayed state is the `ui.pushMuted`
  config key ([`@chatic/config`](../../../../../libs/foundation/config/README.md)); each toggle writes
  optimistically, sends `device.update-remote`, then reconciles to the server's echo or rolls back
  with a toast. The toggle is supported only under the push-registration gate — the push port has a
  `deviceToken` and the shell injected its platform — and is disabled anywhere else, where the device
  was never registered and the write would 404.
- **There is no unlink control and no withdrawal screen.** Neither has a server call behind it, and a
  control that cannot do what it says is left out rather than drawn disabled, answered with a "coming
  soon" toast, or — as the old withdrawal screen did — answered by signing out while the warning
  promised deletion. Each returns with its endpoint. `AccountLinkSection` additionally hides itself
  when `link$` reads `'unknown'` — an account-security control that can lie is worse than one that
  admits it does not know.
- **`CloudEditPage` is reachable only through the cloud's hub.** The account tree deliberately does
  not link it: a cloud's name is not an account attribute. Every screen under `/mypage/cloud-manage/
:id` leaves for the list on its own once the catalog says the id is not an owned cloud, rather
  than trusting the caller — but only once the catalog has answered, so an in-flight fetch does not
  bounce a legitimate owner.

## Further reading

- [shell/layout-shell.md](../../shell/layout-shell.md) — the nav, safe areas and
  keyboard insets these screens sit inside.
- [account](../account/README.md) — social links and the account-credential story.
- [invite/place-invite.md](../invite/place-invite.md) — the place invite, one of Lab's experiments.
- [channels/chat-room.md](../channels/chat-room.md#the-input-lock-a-lab-experiment) — the chat input
  lock, the other.
- [debug](../debug/README.md) · [feedback](../feedback/README.md) — the two features Lab and
  Settings hand off to.
- [subscription](../subscription/README.md) — where the subscription row goes.
- [login-and-settings-notes.md](./login-and-settings-notes.md) — the login, profile, icon and settings rules.
