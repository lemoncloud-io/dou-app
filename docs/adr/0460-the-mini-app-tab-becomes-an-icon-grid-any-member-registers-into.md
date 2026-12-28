# ADR-0460: The mini app tab becomes an icon grid any member registers into

> Status: Accepted · Decided: 2026-12-24 · Implemented: `feat/mini-app-tab-v2`
> · Scope: the web's mini app tab (`apps/web/src/app/features/miniapps`), `DomainMiniApp.addedBy`
> (`libs/core/data`), `feature.miniApp.tabV2` (`libs/foundation/config`)
> · Follows: [ADR-0442](./0442-the-mini-app-tab-shows-a-card-read-from-each-mini-apps-meta-tags.md)

## Context

The tab listed a cloud's mini apps as rows and let only the cloud's owner add one, from a sheet. The
new design draws the tab as a grid of icons that open on a press, marks DoU's own mini apps and the
ones the member registered, and lets every member register one in two steps: a link, then the details
read from it.

The design asks for more than the server keeps. A mini app there is a name, an address, a status and
the id of who added it, at most ten a cloud. It has no image, description, privacy, favourites or
search, and the bar over a running mini app belongs to the native shell. The server already lets any
member add a mini app and lets only that member (or an admin) change or remove it; the web was the
one limiting it to the owner. The answer already carried who added each mini app and the web dropped
it.

## Decision

**The web draws what the present server contract supports, behind a second toggle, and leaves the
rest of the design out rather than faking it.**

- **`addedBy` is read, never sent.** The data source maps the answer's `uid` to `DomainMiniApp.addedBy`
  when it is non-empty text. "Mine" is `addedBy` equal to the member's id in that cloud. A mini app
  whose answer names nobody is nobody's: no badge, and it is not in the member's own list.
- **Ownership of a mini app replaces ownership of the cloud for editing.** A member edits and removes
  what they registered. The cloud's owner still sees every mini app, including the ones that are off,
  but no longer gets an edit sheet for another member's: the server would refuse it.
- **A member also sees their own mini apps that are off or on hold**, so a mini app they turned off
  does not vanish from their grid.
- **Newest first is the reverse of the server's order.** The server answers in registration order
  and has no sort; the cap of ten makes one read the whole list, so there is no paging.
- **DoU's own pages are the "DoU" mini apps.** The three pages the Lab lists are drawn first in the
  grid and open the way the Lab opens them. The hub row is gone from the grid.
- **Registration reads the link the way the card does** (ADR-0442), in the page, and sends the server
  the name and the address only. The icon and description it read are shown as a preview and rebuilt
  from the page on each device, as the card's are. A page that cannot be read falls back to typing the
  name.
- **The link cannot be changed after registering.** The edit sheet disables it and never sends it.
- **Deleting asks first.** The list's sheet removed at once; this one names the mini app in a
  question.
- **`feature.miniApp.tabV2` gates all of it**: on in local and dev, off in production, where
  `feature.miniApp.tab` is on. The list screens stay as they were until the second toggle is on, so
  production does not change with this merge.

## Alternatives

- **Wait for the server to keep images, descriptions, privacy and favourites, then ship the whole
  design.** Rejected: the grid, the badges, opening on a press and member registration need none of
  it, and the rest can be added screen by screen as the contract grows.
- **Rewrite the list screens in place under the first toggle.** Rejected: that toggle is on in
  production, so an unfinished design would reach every user.
- **Keep the description and icon a member confirms by sending them to the server.** Rejected for
  now: the server has no fields for them, and ADR-0442 already rebuilds them from the page.
- **Let the cloud's owner edit any mini app from the web.** Rejected: the server allows it only to
  the member who added it and to admins, and the web cannot tell whether the owner is an admin there.
- **Sort by a time field.** Rejected: the answer carries none the web reads; registration order is
  the only order there is.

## Consequences

- A cloud's ten mini apps are now shared by every member. A member cannot count the ones that are off
  and belong to others, so the cap is only met as the server's refusal on **Register**.
- The owner-only screens (`MiniAppsPage`, `MiniAppManagePage`, `MiniAppSheet`, `useMiniAppEditor`) and
  the grid screens live side by side until the second toggle is on everywhere; the first set is then
  removed.
- Reading a link in the page needs the mini app's site to answer with CORS headers, as in ADR-0442.
  Without them every registration goes through **Enter by hand** and every tile is the initial tile.
- "The mini apps I registered" is an entry the design does not have. It stands in for the menu over a
  running mini app, which needs the native shell, and goes when that menu exists.
- The Lab's page list moved to `bridge/inAppPages.ts` so two features can read it without importing
  each other.
