# miniapps — the mini app tab, registration and the management screens

`apps/web/src/app/features/miniapps` is the mobile web's top-level mini app tab: the hub first, then
the open cloud's mini apps as its server keeps them, and a screen where the cloud's owner adds, edits,
turns on and off, and removes them. It reads and writes the list through `CloudRepository`'s
`listMiniApps` · `addMiniApp` · `updateMiniApp` · `removeMiniApp`, which go over the socket to the
connected cloud (`@chatic/data-*`'s [mini app](../../../../../libs/core/data/docs/remote/socket.md#mini-app)).

## Layout

```text
features/miniapps/
├── index.ts                   MiniAppRoutes, for PrivateRoutes
├── routes/index.tsx           /miniapps, /miniapps/manage and /miniapps/register, behind the toggles
├── pages/
│   ├── MiniAppsPage.tsx       the tab as a list — /miniapps
│   ├── MiniAppManagePage.tsx  the owner's list — /miniapps/manage
│   ├── MiniAppGridPage.tsx    the tab as an icon grid — /miniapps
│   ├── MiniAppRegisterPage.tsx  two-step registration — /miniapps/register
│   └── MyMiniAppsPage.tsx     the mini apps I registered — /miniapps/manage
├── components/
│   ├── MiniAppIconTile.tsx    one tile of the grid: icon, name, the DoU or Mine badge
│   ├── MiniAppEditSheet.tsx   editing one I registered: the link locked, delete after a question
│   ├── MiniAppSheet.tsx       add / edit / remove, with the save errors under their fields
│   ├── MiniAppConsentDialog.tsx  the first-open question for a site DoU does not run
│   ├── MiniAppCardRow.tsx     one row of the tab: the card read from the mini app's page
│   └── MiniAppParts.tsx       the initial tile, the off / on hold chip, the host under a name
├── hooks/
│   ├── useCloudMiniApps.ts    the list query, who owns the cloud, the three writes
│   ├── useMiniAppOpener.ts    opening the hub and a mini app, the consent, the hub's result
│   ├── useMiniAppCard.ts      one row's card: the kept meta at once, read again after an hour
│   ├── useMiniAppEditor.ts    the owner's sheet: what it edits, what a save sends
│   └── useMiniAppRegister.ts  the two steps: checking and reading the link, then the save
├── utils/
│   ├── saveError.ts           a refusal → its field and message
│   └── miniAppMeta.ts         reading a mini app's page and icon, and the meta kept on the device
└── testing/                   the page tests' router + query client harness, and the grid screens' mocks
```

## Behind a toggle

Everything here sits behind `feature.miniApp.tab`: on in every build, production included. Turned off
locally, a build is as it was before the tab — three tabs, no routes, and no way in to a mini app but a link.

- **The tab.** `BottomNavigation` adds mini apps as the second tab (chat · mini apps · notifications ·
  MY), and `UnifiedLayout` adds `/miniapps` to the paths that show the nav. Both read the toggle; the
  nav is drawn by the layout's path list, so the two always change together.
- **The routes.** `miniapps/*` is registered in `routes/PrivateRoutes.tsx` whatever the toggle says,
  and the routes read it themselves: with it off, any address under `/miniapps` goes home. Hiding only
  the tab would leave the screens one typed address away.
- The toggle's `persist` is `session`: one turned off from the debug panel comes back at the next
  session.

## The icon grid, behind a second toggle

`feature.miniApp.tabV2` is on in local and dev builds and off in production. With it on, the three
addresses draw the screens in this section; with it off, they draw the list, the owner's list and no
registration address, exactly as the sections below describe. The first toggle still decides whether
there is a tab at all. Nothing here needs a server change: the screens use the four calls the list
uses.

### The tab — `/miniapps`

- **The header** is the title and, in a cloud, a button to the mini apps I registered.
- **The banner** under it goes to registration. Every member sees it; on the Default Cloud there is
  none, as there is no list to add to.
- **All** is one three-column grid of tiles: an icon, a name, a badge.
    - DoU's own pages (Raise DoU, Closer Word, Sky 45) come first, badged **DoU**. They open by app id
      (`useMiniAppOpener`'s `openDouMiniApp`), and are drawn whatever the cloud — also while the list loads
      or cannot be read. The list is `DOU_MINI_APPS` in `bridge/inAppPages.ts`.
    - Then the cloud's mini apps, **newest first**: the server answers in registration order and the
      grid reverses it.
    - A member sees the active ones and their own that are off or on hold; the owner sees every one. A
      tile that is not active is dimmed and carries its chip.
    - **Mine** marks a mini app whose `addedBy` is my id in this cloud. An answer that names nobody
      gets no badge.
- **Pressing a tile** opens an active mini app at once, by the rules of [Opening](#opening).
  One of mine that is not active goes to the mini apps I registered; another member's cannot be
  pressed. There is no hub row; the hub's "add a mini app" answer, should one arrive, goes to
  registration.
- The icon and name are the [card](#the-card)'s; the description and capabilities are not drawn.

### Registering — `/miniapps/register`

1. **The link.** **Next** checks the address with `checkMiniAppUrl` and says what is wrong under the
   field; the button stays off until the address changes. A valid one is read with the card's
   `readMiniAppMeta` and `readMiniAppIcon`, a note saying so while it runs. A page that declares
   nothing and one that cannot be reached look the same: a note, and the button becomes **Enter by
   hand**. A read that finishes after the address changed is dropped.
2. **The details.** The name, filled from the link and editable, and the link, read-only. What was
   read of the icon and description is shown as a preview and not sent — the server keeps a name and
   an address. A name over 30 characters is kept as read and refused, never cut. **Register** calls
   `addMiniApp` with the name and the link; a refusal goes under its field as in [the sheet](#the-sheet).
   Then the tab, with a toast.

Back from the details returns to the link. Back from the link asks before leaving once something
was typed. On the Default Cloud the address returns to the tab.

### Motion

`components/motion.ts` holds the class strings the three screens share, all from `tailwindcss-animate`, none
driven by script. Grid tiles and the rows of the registered list fade and rise in one after another, 35ms
apart and capped at the twelfth so a long list does not wait. Tiles, the banner and the entry button shrink
slightly while pressed. A badge pops in after its tile. In registration a bar fills from half to full, the
second step slides in from the right, and the note under the link fades in. Every one of these is switched
off under `prefers-reduced-motion`. Entrances fill backwards only, so the pressed scale still applies once
an entrance has ended.

### The mini apps I registered — `/miniapps/manage`

Every member may open it; it lists only the ones whose `addedBy` is mine, the cloud's owner included.
A row opens the edit sheet: the name, the link disabled with a note that it cannot change after
registering, and **Show to members**. A save sends only what changed, never the link and never a held
mini app's switch. **Delete mini app** asks first, naming it. A server refusal to delete says who may.

**The runtime that holds the session decides whether anything is listed.** The server names the registrant as
`uid`, and that runtime reads it into `addedBy`. In a browser, and in a phone app launch where the page owns the
session, it is this page's own. Elsewhere it ships with the shell, and one built before the field was read drops it:

- **DoU Studio** before 0.9.0, or any Studio attached to a separately started `dou` (0.5.0 and earlier drop it).
- **The phone app** before 0.34.0, when [its own runtime holds the session](../../../../mobile/docs/runtime/README.md#who-owns-the-session).

There the registrant too sees an empty list, no **Mine** badge, none of their own off or held mini apps in the
tab (the cloud's owner still sees every one), and no edit or delete in the running mini app's menu, however new
the web is. The web does not guess an owner for such an answer; updating that shell or `dou` brings the list back.

### The menu over a running mini app

Pressing a tile sends the shell the card's name, the icon once it has been read and checked, and `mine`
for one I registered. The shell's menu closes the mini app with a choice and `useMiniAppOpener` hands
it to the grid as `onMenuAction`: `edit` opens the edit sheet over the grid, `delete` deletes at once,
since the shell has already asked. A choice is dropped when the cloud has changed or the mini app is no
longer in my list. The list under the first toggle sends none of this.

## The tab as a list — `/miniapps`

- **The header** is the title, and for the cloud's owner a button (labelled "Manage mini apps") to the
  management screen.
- **The hub row** opens DoU's hub, on every cloud. The hub draws the mini apps it is handed, in that
  order: DoU's own (`DOU_MINI_APPS`: Raise DoU, Closer Word, Sky 45), then the cloud's **active** ones,
  each as an id, a name and a host — never an address, and never one its owner turned off or an admin
  holds. A new page of DoU's own appears there once it is in that list; the hub needs no change.
- **The list** is headed by the cloud's name and how many rows it shows. A member sees the active
  mini apps; the owner sees every one in the server's order, the ones members do not see marked
  **Off** (grey) or **On hold** (red) before the name, with a note that members do not see them.
  Each row is a card read from the mini app's own page (below).
- **Pressing a row** opens an active mini app. For the owner, a row that is off or on hold opens its
  edit sheet instead: there is nothing for anyone to open.
- **States.** While the list loads, two placeholder rows; when it cannot be read, a line and **Try
  again**; an empty list says so differently to a member (the owner adds them) and to the owner (with
  **Add a mini app**, which opens the add sheet here).
- **The Default Cloud** (Home) is the relay's, with no owner and no list: under the hub row the tab
  shows a member's empty list, and asks the relay nothing. The hub opened there is told the cloud is
  DoU Home and lists DoU's own mini apps alone.
- The list query is keyed by the cloud (`[...cloudsKeys.detail(cloudId), 'miniApps']`) and re-read
  each time the tab opens (`staleTime: 0`), so a change made on another device shows on the next
  visit. A switch never shows the previous cloud's rows for a frame: their key is a different query,
  and pressing such a row would open it with the new cloud's params.

## The card

Each active mini app's row is drawn from the meta tags in its built `index.html`, read by this device.
Nothing is sent to the server, which keeps only the registered name, address and status.

- **What it shows.** The icon, else the tile with the name's first character; the name; the address's host,
  always, so a page cannot hide whose site it is behind a name of its own choosing; the description in up to
  two lines; and "Uses: …", the capabilities the page declares, when it declares any. The chip for an owner's
  off or held mini app stays in front of the name.
- **Where the values come from.** `readMiniAppMeta` asks `<origin>/index.html` (the origin root, whatever path
  was registered) with `mode: 'cors'`, no credentials and no referrer, through `@chatic/mini-app-host`'s
  `fetchMiniAppMeta`, which holds the shells' name and description limits and same-origin icon rule.
- **The icon.** `readMiniAppIcon` asks the icon the same way, once per session per address, through
  `fetchMiniAppIcon`: a PNG, WebP or JPEG file, square, 64–1024 pixels a side and at most 256 KiB, measured
  from its header without decoding it. The body is not read when the type is wrong or the declared length is
  over the limit, and reading stops as soon as it passes the limit. The row draws the checked bytes as a
  `data:` address, never the icon's address, so the file shown is the file that passed
  ([`libs/mini-app/host` § Mini app cards](../../../../../libs/mini-app/host/README.md#mini-app-cards)).
- **When there is nothing to show.** A page with none of the shell's tags, one that cannot be read, a
  site that does not allow cross-origin reads (no CORS headers), and a value that fails its check all leave
  the registered name, the tile and the host.
- **What is kept.** Under `dou.miniAppMeta.<cloudId>/<miniAppId>` (each part URI-encoded) in the device store:
  the address read, the values and when. The row draws the kept values at once and reads the page again once
  they are an hour old. A read that fails on the network keeps the values and still records the time, so a
  site that never answers is asked once an hour, not on every visit. An entry for another address is ignored,
  and when the list loads the entries for mini apps no longer in it are removed. Kept values pass through
  `miniAppCardOf` before drawing; the icon file is checked again on every read.
- **Off and held mini apps** are not read: the owner sees them under their registered names, as the edit sheet
  does.
- **What it does not change.** The hub is still handed the registered names, the consent question and the
  management screen use them too, and pressing a row opens it exactly as before.

## Opening

`useMiniAppOpener` holds the rules for both shapes of the tab.

- The trust tier is the shell's (`subWebViewTrustOf`), the page is opened with `openSubWebView`, and
  its params are `buildMiniAppLaunchParams` — the hub gets `isOwner` and the list, any other
  page neither.
- **DoU's own mini apps** open by app id with no params and no question, from a grid tile and from the
  hub's result alike.
- **The hub refuses params with a blank name.** For the hub alone, a person with no name yet is called
  "DoU user" and an open place with no name is left out. Any other page gets what the session knows.
- **A site DoU does not run** (`external`) is asked about the first time: "Open the '<name>' mini app?
  This mini app receives your name and your details in this cloud.", Cancel or Open. A yes is kept
  per account and host under `dou.miniAppConsent.<accountId>.<host>`, so another mini app on the same
  host is not asked about at all. The Lab's old mini app card wrote the same key, so a yes given there
  still counts.
- **The hub's result** counts only for the view this screen opened on it, and only while the same
  cloud is open. `openMiniApp` is looked up by id among DoU's own mini apps and then the active ones, so the
  hub can only name one members may open. `openMiniAppLinkSettings` takes the owner to the management screen with
  the add sheet open (location state `{ add: true }`).
- One open at a time; switching clouds drops a consent question still waiting, so agreeing cannot
  hand one cloud's site the next cloud's names.
- An older app that opens the page in the OS browser (`outside`), and a failed open, are said in a
  toast. The tab does not hide itself on such an app.

### Details that are easy to break

- **The consent question is cleared while rendering, not in an effect.** It is held with the cloud it was
  raised in, and a render for another cloud drops it. An effect would leave one commit in which the previous
  cloud's question is still up, and agreeing in it would hand that site this cloud's names.
- **The user the page is told about is the person in this cloud.** The id comes from the session for the open
  cloud, never another's, so a page cannot receive one cloud's uid labelled as another's. The session's name
  for the person ignores its stand-ins (the runtime's `Unknown` and a guest's UUID), and a session with no id
  for the person in this cloud yet fails the open with a message instead of doing nothing.
- **The hub's close is remembered only for a hub this screen opened.** The view id and cloud are set when the
  open's reply arrives (the shell answers as it adds the view, before the page has loaded, so the hub cannot
  close and hand a result back before this runs), and only for the shell's own hub. The latest list and
  cloud are copied into refs after each commit, never while rendering, so a render React throws away cannot
  leave its own cloud and list behind for the hub's answer; the result is read through a ref rather than
  re-subscribing on every change. A host with no sub web view opens the hub in a tab, which never reports a
  close, so there is nothing to hear.
- **A hub that closes after a cloud switch answers for a cloud no longer open**, so nothing happens; a hub that
  closes asking to add a mini app before the catalog has named the person the owner opens nothing.
- **The edit sheet keeps what it last showed while it slides away.** Its content stays mounted during the
  close animation, so it keeps that mini app (or the blank add form) until then instead of turning into
  another form on its way out; the form is keyed by what it edits, so each opening starts from that mini app
  on its first paint.
- **The sheet's rules are the server's.** The name and address are checked with the same rule the server applies,
  so most mistakes are caught before a round trip, and there is no confirmation on delete because the list is
  the owner's and a removed one is quickly added again.

## The owner's list — `/miniapps/manage`

- **Who may be here.** The cloud's owner, read from positive evidence only: the cloud is in the
  account's owned catalog. Until the catalog has answered the screen waits, so an owner is not
  bounced; once it has, anyone else is sent back to `/miniapps`.
- **The list card** is headed "<cloud>'s mini apps" and "n / 10". Each row is the name (with its chip),
  the host, and a switch for whether members see it. The switch sends `updateMiniApp(id, { enabled })`;
  it shows the asked-for state and takes no other press while the change is out — it stays
  focusable, and the row says it is busy (`aria-busy`), so focus is not dropped mid-toggle — and a
  refused change falls back and says "Couldn't change it". A held mini app's switch is locked off and says why. Pressing
  the row opens its edit sheet.
- **Add a mini app** ("Up to 10") is drawn while the cloud has fewer than 10.
- **Every write that succeeds is written into the list query from its answer** — added to the end,
  replaced by id, or dropped — rather than reading the list again. A write first cancels a read of the
  list still in flight, which would otherwise land after it with the list as it was.
- **The hub's "add a mini app"** arrives as location state `{ add: true }`: the add sheet opens once
  the owner is known and the list has room, and the state is taken off the history entry as it is
  used, so going back to that entry does not open it again.

## The sheet

Add or edit: the name, the address, and **Show to members**; editing adds **Delete mini app**, which
removes at once, without asking. A held mini app says at the top that an admin holds
it, and its switch is locked. An edit sends only the fields that changed, and never a held mini app's
switch.

Before sending, the sheet checks with the shared `checkMiniAppLink`, the rule the server applies too.
A refusal from the server is read with `miniAppSaveProblemOf(error)` — never `instanceof`: where the
shell's runtime owns the session the error arrives across the bridge as a plain `Error`, and the
helper reads the `name` and `code` that survive that. The message goes under its field:

| Reason        | Field   | Message                                                        |
| ------------- | ------- | -------------------------------------------------------------- |
| `nameMissing` | name    | Enter a name.                                                  |
| `nameTooLong` | name    | Names can be up to 30 characters.                              |
| `invalidUrl`  | address | Enter an https address without a port or sign-in details.      |
| `hubUrl`      | address | The mini app home opens on its own. Enter a different address. |
| `tooMany`     | address | Each cloud can have up to 10 mini apps.                        |
| `notAllowed`  | address | Only the person who added this mini app can change it.         |
| anything else | address | Couldn't save. Please try again.                               |

`notAllowed` is the cloud server refusing a change to a mini app someone else added. The screens
still treat the cloud's owner as the one who manages the list, so an owner who is not an admin on
the cloud server can meet it on another person's mini app. Deleting still says "Couldn't delete the
mini app" and the switch "Couldn't change it", whatever the reason.

The copy says the list is seen by everyone in the cloud.

## Not here

- The desktop web, which keeps the cloud's single mini app link (`fetchMiniAppUrl` / `saveMiniAppUrl`).
- The native shell: the tab is web. It is not hidden by the shell's `subWebViewOpenScope`.
- The lists the Lab's old mini app card kept on phones (`dou.miniAppLinks.<cloudId>`): nothing reads,
  moves or removes them.
- Reordering and search.
- What the icon grid's design also draws and the server cannot keep yet: a detail screen, favourites,
  uploaded images and descriptions, a private mini app, and paging past the cap of 10.
- Drawing the bar and menu over a running mini app, or its loading and failure screens: the native
  shell does ([sub-webview.md](../../../../mobile/docs/webview/sub-webview.md)).
