# ADR-0481: A mini app has a detail screen, and each person their favorites

> Status: Accepted · Decided: 2026-12-30 · Implemented: `feat/mini-app-detail-favorites`
> · Scope: `apps/web/src/app/features/miniapps/` · `apps/mobile/src/app/features/subWebView/` · `libs/mini-app/host/src/mobile/` ·
> `libs/contracts/ports/src/host/links.ts` · `libs/core/data/`
> · The module docs are [apps/web miniapps](../../apps/web/docs/feature/miniapps/README.md#the-details-of-one--miniappsdetailid)
> and [the shell's sub WebView](../../apps/mobile/docs/webview/sub-webview.md)

## Context

[ADR-0480](./0480-a-mini-app-is-registered-with-its-images-and-descriptions.md) collected a cover and a full
description that only the edit screen showed. The server now also keeps each person's favorites. Pressing a tile
opens the mini app at once, so nothing on the tab leads to a page about it.

## Decision

1. **The details open from the menu over the running mini app, and after registering.** The menu is therefore
   shown on every mini app of the cloud, no longer only to the person who registered it
   ([ADR-0465](./0465-a-registered-mini-app-runs-under-a-bar-with-its-name-and-a-menu-for-whoever-registered-it.md)).
   Edit and delete stay theirs alone.
2. **The web says what the menu may offer.** `miniApp.detail` and `miniApp.favorite` in `OpenSubWebView` each add
   an item. An older web sends neither, so a newer shell shows nothing it could not answer.
3. **A favorite changed in the menu is saved when the mini app closes.** The shell keeps the last value and puts it
   in `OnSubWebViewClosed`, only when it differs from the one the view opened with. The web saves it.
4. **Favorites are read apart from the list**, by asking `miniapp.list` for one row and keeping `favoriteIds`. When
   that read fails, the heart, the card and the menu item are not drawn, and the mini apps still are.
5. **All of the web part stays behind `feature.miniApp.tabV2`.**

## Alternatives

- **Return the favorites with the list.** One request fewer. It changes what `listMiniApps` answers, and a shell
  that holds the session and was built before would still answer the old shape.
- **Send the favorite as an event while the mini app runs.** It would survive the app being killed. It is one more
  message for both shells, and ADR-0465 turned that down for the other choices.
- **Open the details from the tile.** Then every start takes two presses.

## Consequences

- Until a phone app with this menu is released, the details are reached only right after registering, and another
  person's mini app cannot be made a favorite.
- A favorite changed in the menu is lost when the app is killed before the mini app closes.
- DoU's own mini apps have no menu, so no details and no favorite.
