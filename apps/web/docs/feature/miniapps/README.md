# miniapps — the mini app tab, registration and the management screens

`apps/web/src/app/features/miniapps` is the mobile web's top-level mini app tab: the hub first, then
the open cloud's mini apps as its server keeps them, and a screen where the cloud's owner adds, edits,
turns on and off, and removes them. It reads and writes the list through `CloudRepository`'s
`listMiniApps` · `addMiniApp` · `updateMiniApp` · `removeMiniApp` · `listFavoriteMiniApps` · `changeFavoriteMiniApps`, which go over the socket to the
connected cloud (`@chatic/data-*`'s [mini app](../../../../../libs/core/data/docs/remote/socket.md#mini-app)).

## Layout

```text
features/miniapps/
├── index.ts                   MiniAppRoutes, for PrivateRoutes
├── routes/index.tsx           /miniapps and the addresses under it, behind the toggles
├── pages/
│   ├── MiniAppsPage.tsx       the tab as a list — /miniapps
│   ├── MiniAppManagePage.tsx  the owner's list — /miniapps/manage
│   ├── MiniAppGridPage.tsx    the tab as an icon grid — /miniapps
│   ├── MiniAppSearchPage.tsx  finding a mini app by name — /miniapps/search
│   ├── MiniAppDetailPage.tsx  what one mini app is — /miniapps/detail/:id
│   ├── MiniAppFavoritesPage.tsx  my favorites — /miniapps/favorites
│   ├── MiniAppArrangePage.tsx  the order of the tab and what it hides — /miniapps/arrange
│   ├── MiniAppRegisterPage.tsx  two-step registration — /miniapps/register
│   ├── MiniAppEditPage.tsx    editing one I registered — /miniapps/edit/:id
│   └── MyMiniAppsPage.tsx     the mini apps I registered — /miniapps/manage
├── components/
│   ├── MiniAppGrid.tsx        the three-column tiles, their placeholders, the failed-read line
│   ├── MiniAppLauncherDialogs.tsx  the consent question a press may raise
│   ├── RecentMiniAppSearches.tsx   the kept keywords under an empty search box
│   ├── MiniAppFavoritesCard.tsx  the first favorites, on the tab
│   ├── MiniAppFavoritesSwitchCard.tsx  that card while arranging, with its switch
│   ├── MiniAppArrangeGrid.tsx  tiles that can be dragged and marked; the hidden ones
│   ├── MiniAppRegistrant.tsx  who registered it: the photo and name they use in that place
│   ├── MiniAppGridTile.tsx    one tile of the grid: the thumbnail or initial, name, the DoU or Mine badge
│   ├── MiniAppDetailsFields.tsx  the fields registration and editing share
│   ├── MiniAppImageField.tsx  one image: its box, the album or camera, the crop
│   ├── MiniAppSheet.tsx       add / edit / remove, with the save errors under their fields
│   ├── MiniAppConsentDialog.tsx  the first-open question for a site DoU does not run
│   ├── MiniAppCardRow.tsx     one row of the tab: the initial, name and host
│   └── MiniAppParts.tsx       the thumbnail or initial tile, the off / on hold chip, the host under a name
├── hooks/
│   ├── useCloudMiniApps.ts    the list query, who owns the cloud, the three writes
│   ├── useMiniAppFavorites.ts  my favorites: the read, the heart, taking several out
│   ├── useMiniAppArrangement.ts  the order and the hidden ones kept on this device
│   ├── useArrangementDraft.ts  what the arrange screen changed and has not saved
│   ├── useMiniAppLauncher.ts  the grid's tiles and what pressing one does, for the tab and the search
│   ├── useMiniAppOpener.ts    opening the hub and a mini app, the consent, the hub's result
│   ├── useMiniAppEditor.ts    the owner's sheet: what it edits, what a save sends
│   ├── useMiniAppDetails.ts   the shared fields: values, problems, the uploads and the save
│   └── useMiniAppRegister.ts  the two steps: checking the link, then the details
├── utils/
│   ├── miniAppDetails.ts      the fields, their limits and what is wrong with one
│   ├── bakeMiniAppImage.ts    a cropped photo → a JPEG within the server's limit
│   ├── arrangement.ts         placing, hiding, undoing and what counts as a change
│   ├── matchMiniAppName.ts    whether a name has the typed keyword
│   ├── realName.ts            a person's name, or null for a stand-in
│   ├── saveError.ts           a refusal → its field and message
│   └── forgetMiniAppMeta.ts   removing the card values an earlier version kept on the device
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

`feature.miniApp.tabV2` is on in local and dev builds and off in production. With it on, the eight
addresses draw the screens in this section; with it off, they draw the list, the owner's list and no
registration, editing, detail, favorites, arrange or search address, exactly as the sections below describe. The first toggle still decides whether
there is a tab at all.

### The tab — `/miniapps`

- **The header** is the title, a search button and, in a cloud, a button to the mini apps I registered.
- **The banner** under it goes to registration. Every member sees it; on the Default Cloud there is
  none, as there is no list to add to.
- **Favorites** is a card of my favorites, four to a row and without badges, in the order the server keeps
  (the last added first) until one is chosen on this device. It shows seven; from the seventh on, a last cell opens
  [the favorites](#favorites--miniappsfavorites). Without one, when they cannot be read, or when
  turned off while arranging, there is no card. Hidden mini apps are left out and not counted.
- **All** is one three-column grid of tiles: an icon, a name, a badge.
    - DoU's own pages (Raise DoU, Closer Word, Sky 45) come first, badged **DoU**. They open by app id
      (`useMiniAppOpener`'s `openDouMiniApp`), and are drawn whatever the cloud — also while the list loads
      or cannot be read. The list is `DOU_MINI_APPS` in `bridge/inAppPages.ts`.
    - Then the cloud's mini apps, **newest first**: the server answers in registration order and the
      grid reverses it.
    - Once [arranged](#arranging--miniappsarrange), the order chosen on this device replaces that one, a mini app
      it does not know comes first, and hidden ones are left out.
    - A member sees the active ones and their own that are off or on hold; the owner sees every one. A
      tile that is not active is dimmed and carries its chip.
    - **Mine** marks a mini app whose `addedBy` is my id in this cloud. An answer that names nobody
      gets no badge.
- **Pressing a tile** opens an active mini app at once, by the rules of [Opening](#opening).
  One of mine that is not active goes to the mini apps I registered; another member's cannot be
  pressed. There is no hub row; the hub's "add a mini app" answer, should one arrive, goes to
  registration.
- A tile is the registered name over its thumbnail, or over the first character of the name while the image
  loads, when it cannot be read and for one registered without any. The mini app's page is not read
  ([ADR-0477](../../../../../docs/adr/0477-the-mini-app-screens-no-longer-read-a-mini-apps-page.md)).

### Searching — `/miniapps/search`

- **What is searched** is what the tab's grid holds, in its order: DoU's own pages, then the open cloud's
  mini apps newest first, or the order chosen on this device, hidden ones included, with the same badges, chips and dimming. No request of its own is sent; the list
  query is the tab's.
- **A match** is a name that contains the keyword, whatever the case, the spaces and the Unicode form
  (`matchMiniAppName`). Spaces alone are no keyword.
- **Pressing a result** does what pressing it on the tab does: both screens take their tiles, the consent
  question and the running menu's edit and delete from `useMiniAppLauncher`.
- **Until the list is read** neither the count nor "no match" is said, since the cloud's mini apps are not
  known yet; DoU's own that match are drawn. A failed read offers **Try again** in the same place.
- **"No match" fades in after a quarter second**, so it does not flash between two syllables being typed.
- **Recent searches** show while the box is empty, newest first, ten at most, and nothing is drawn without
  any. A keyword is kept on Enter or when a result is pressed, never while typing. They are the
  `ui.recentMiniAppSearches` config row on this device, apart from the main search's `ui.recentSearches`;
  `useRecentKeywords` (`app/hooks`) serves both.
- **The keyword is in `?q=`**, written with `replace`, so coming back from the mini apps I registered finds
  the same results. The box takes the focus only when the screen opens without one.

### Registering — `/miniapps/register`

1. **The link.** **Next** checks the address with `checkMiniAppUrl` and says what is wrong under the
   field; the button stays off until the address changes. A valid one goes straight to the details:
   the page behind it is not asked for anything.
2. **The details**, [below](#the-details). Only the name is needed. **Register** uploads the images, then calls
   `addMiniApp`. Then [its details](#the-details-of-one--miniappsdetailid) in place of the form, with a toast.

Back from the details returns to the link and keeps what was filled in. Back from the link asks before leaving once something
was typed. On the Default Cloud the address returns to the tab.

### The details

Registration and editing draw the same fields (`MiniAppDetailsFields` over `useMiniAppDetails`).

| Field             | Limit                             | Sent as         |
| ----------------- | --------------------------------- | --------------- |
| Thumbnail image   | cropped 1:1, at most 512×512      | `uploadId`      |
| Cover image       | cropped 16:9, at most 1280×720    | `coverUploadId` |
| Mini app name     | 30 characters                     | `name`          |
| Address           | set in the first step, never here | `url`           |
| Short description | 30 characters                     | `summary`       |
| Full description  | 500 characters, line breaks kept  | `description`   |
| Who can see it    | **Public** at first, or Private   | `enabled`       |

- **A character is what a person counts**: an emoji is one, not two. A text that is too long is kept and says so
  while typing; an empty name says so once it was left. The button is off until nothing is wrong.
- **The images and both descriptions are optional**, and their labels say so
  ([ADR-0484](../../../../../docs/adr/0484-a-mini-app-needs-a-name-and-a-link-alone-and-runs-under-its-thumbnail.md)).
  Without a thumbnail the icon is the first character of the name.
- **An image** is picked from the album or the camera, up to 10MB, and cropped on a screen of its own
  (`PhotoCropScreen`). It is drawn on white as a JPEG, never enlarged, and its quality is lowered until it is
  within 1MB, the server's limit. The sizes written under a box are advice: a smaller photo is taken.
- **Images are uploaded on the press of Register or Save**, not when picked, so one that is dropped leaves
  nothing on the server. They go to the open cloud as public uploads (`uploadPublicImage`). When one fails its
  field says so and nothing is saved; the next press does not send again what already arrived.
- **A cloud switched during the uploads** saves nothing: the ids belong to the cloud left behind.

### Editing — `/miniapps/edit/:id`

- It opens from a row of the mini apps I registered and from the running menu. An id that is not one of mine,
  the Default Cloud and a cloud switched meanwhile go to the tab.
- **The link is locked**, with a note that it cannot change after registering.
- **A save sends only what changed**, and is off until something did.
- **A description may be emptied; the name may not.** An image can be replaced, not removed.
- **Turning it private asks first.** A held one's choice is locked, since an admin decides there.
- **Delete mini app** asks first, naming it. A server refusal to delete says who may.
- Going back asks once something changed. The form keeps the values it opened with, so the list being read
  again does not change what is being typed.

### The details of one — `/miniapps/detail/:id`

- It opens from **Details** in the running menu and after registering. An id the list does not have, and the
  Default Cloud, go to the tab.
- **From the top**: the cover, the icon with the name and the short description, the day it was registered,
  who registered it, and the full description. A part with no value is not drawn.
- **Who registered it** is the photo and name that person uses in the place they registered it from
  (`<place>@<user>`), then the account's name the server sends. With neither the line is left out.
- **Mine** adds the badge and **Public** or **Private**; a private one also says only I can see it.
- **The heart** turns at once and turns back, with a message, when the save fails. It takes no other press
  meanwhile. It is not drawn when the favorites cannot be read.
- **Start** opens it as the tile does, and is off for one that is not active.

### Favorites — `/miniapps/favorites`

- Every favorite in the server's order, or the one chosen here, opened by a press. One that was deleted or turned private by someone else
  stays in the server's ids but is left out here, and out of the count.
- **Edit** shows a minus on each and lets them be dragged as [arranging](#arranging--miniappsarrange) does. Taking one out says so with **Undo**; nothing is sent until **Done**, which
  sends them together and then keeps the order on this device. A save that fails stays in editing.
- **Back while editing** asks once something was taken out or moved, and otherwise just stops editing.
- **They are read apart from the list** (`listFavoriteMiniApps`), so a shell that holds the session and does
  not know the method loses the favorites, not the mini apps.

### Arranging — `/miniapps/arrange`

- It opens from **Arrange** beside **All**, on every cloud, once the list has been read. An order saved from a list
  that could not be read would lose the cloud's mini apps, so there is no **Done** then.
- **Dragging** starts at once with a mouse, after a fifth of a second's hold with a finger (a plain swipe scrolls),
  and with Space and the arrow keys on a keyboard. A screen reader is told each place.
- **A minus hides**, a plus under **Hidden** shows again. The latest hidden is first there; one shown again goes last.
  Each says so with **Undo**, which returns it to the place it had, also after other changes. Hiding does not undo a
  favorite.
- **The favorites switch** keeps the card off the tab. It is drawn only when there is a favorite.
- **Pressing an icon** opens its details, except for DoU's own, which have none. What was changed goes into the
  history entry, so coming back finds it.
- **Nothing is kept until Done.** Back asks once something differs from what is kept; moved away and back is no
  difference. The device's own back leaves without asking, as on the other forms here.
- **What is kept** is `ui.miniAppArrangement`, one row for each cloud (`home` for the Default Cloud): `order`,
  `hidden`, `favoritesOff`, `favoriteOrder`. An order is written only when it was changed, so hiding alone leaves new
  mini apps where they would be. It stays on this device, whoever is signed in.
- **A favorite added again on this device** loses its old place and comes first (`forgetFavoritePlace`).

### Motion

`components/motion.ts` holds the class strings these screens share, all from `tailwindcss-animate`, none
driven by script. Grid tiles and the rows of the registered list fade and rise in one after another, 35ms
apart and capped at the twelfth so a long list does not wait. Tiles, the banner and the entry button shrink
slightly while pressed. A badge pops in after its tile. In registration a bar fills from half to full, the
second step slides in from the right. Every one of these is switched
off under `prefers-reduced-motion`. Entrances fill backwards only, so the pressed scale still applies once
an entrance has ended.

### The mini apps I registered — `/miniapps/manage`

Every member may open it; it lists only the ones whose `addedBy` is mine, the cloud's owner included.
A row opens [the edit screen](#editing--miniappseditid). One that is off is marked **Private** here and in the grid.

**The runtime that holds the session decides whether anything is listed.** The server names the registrant as
`uid`, and that runtime reads it into `addedBy`. In a browser, and in a phone app launch where the page owns the
session, it is this page's own. Elsewhere it ships with the shell, and one built before the field was read drops it:

- **DoU Studio** before 0.9.0, or any Studio attached to a separately started `dou` (0.5.0 and earlier drop it).
- **The phone app** before 0.34.0, when [its own runtime holds the session](../../../../mobile/docs/runtime/README.md#who-owns-the-session).

There the registrant too sees an empty list, no **Mine** badge, none of their own off or held mini apps in the
tab (the cloud's owner still sees every one), and no edit or delete in the running mini app's menu, however new
the web is. The web does not guess an owner for such an answer; updating that shell or `dou` brings the list back.

### The menu over a running mini app

Pressing a tile sends the shell the registered name, `mine` for one I registered, `detail`, and `favorite` (whether
it is one now) when the favorites could be read. With a thumbnail it also
sends `icon`, the signed https address of the image (`uploadedImageAddress`), read at the press. The mini app opens without it when
there is none within a second or the shell would refuse it (not https, or over 2048 characters). The shell's menu closes the mini app with a choice and `useMiniAppOpener` hands
it to the grid as `onMenuAction`: `detail` opens the details, `edit` the edit screen, `delete` deletes at once,
since the shell has already asked. A favorite changed in the menu arrives with the close as `favorite` and is
saved then (`onFavoriteChange`). A choice is dropped when the cloud has changed, and an edit or delete when the mini app is no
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
  Each row is the first character of the registered name, the name and the address's host.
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

Card values an earlier version read from the pages and kept under `dou.miniAppMeta.*` in the device store
are removed when the list is read (`utils/forgetMiniAppMeta.ts`).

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
- **The list card** is headed "<cloud>'s mini apps" and the number of mini apps. Each row is the name (with its chip),
  the host, and a switch for whether members see it. The switch sends `updateMiniApp(id, { enabled })`;
  it shows the asked-for state and takes no other press while the change is out — it stays
  focusable, and the row says it is busy (`aria-busy`), so focus is not dropped mid-toggle — and a
  refused change falls back and says "Couldn't change it". A held mini app's switch is locked off and says why. Pressing
  the row opens its edit sheet.
- **Add a mini app** is drawn once the list has loaded, however many there are. The web keeps no cap:
  a server that has one refuses the save, and the sheet shows that under the address (`tooMany`).
- **Every write that succeeds is written into the list query from its answer** — added to the end,
  replaced by id, or dropped — rather than reading the list again. A write first cancels a read of the
  list still in flight, which would otherwise land after it with the list as it was.
- **The hub's "add a mini app"** arrives as location state `{ add: true }`: the add sheet opens once
  the owner is known and the list has loaded, and the state is taken off the history entry as it is
  used, so going back to that entry does not open it again.

## The sheet

Add or edit: the name, the address, and **Show to members**; editing adds **Delete mini app**, which
removes at once, without asking. A held mini app says at the top that an admin holds
it, and its switch is locked. An edit sends only the fields that changed, and never a held mini app's
switch.

Before sending, the sheet checks with the shared `checkMiniAppLink`, the rule the server applies too.
The edit screen and registration read a refusal the same way, with two more:
`summaryTooLong` and `descriptionTooLong`, each under its own description.

A refusal from the server is read with `miniAppSaveProblemOf(error)` — never `instanceof`: where the
shell's runtime owns the session the error arrives across the bridge as a plain `Error`, and the
helper reads the `name` and `code` that survive that. The message goes under its field:

| Reason        | Field   | Message                                                        |
| ------------- | ------- | -------------------------------------------------------------- |
| `nameMissing` | name    | Enter a name.                                                  |
| `nameTooLong` | name    | Names can be up to 30 characters.                              |
| `invalidUrl`  | address | Enter an https address without a port or sign-in details.      |
| `hubUrl`      | address | The mini app home opens on its own. Enter a different address. |
| `tooMany`     | address | This cloud can't take any more mini apps.                      |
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
- Carrying the order or the hidden ones to another device, and searching by description.
- Details of DoU's own mini apps, or making one a favorite: they run without the menu.
- Drawing the bar and menu over a running mini app, or its loading and failure screens: the native
  shell does ([sub-webview.md](../../../../mobile/docs/webview/sub-webview.md)).
