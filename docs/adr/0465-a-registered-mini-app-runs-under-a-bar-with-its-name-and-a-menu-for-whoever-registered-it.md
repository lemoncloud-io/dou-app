# ADR-0465: A registered mini app runs under a bar with its name, and a menu for whoever registered it

> Status: Accepted · Decided: 2026-12-24 · Implemented: `feat/mini-app-run-screen`
> · Amends, for a mini app registered in a cloud only:
> [ADR-0290](./0290-a-sub-webview-page-has-no-title-bar-unless-its-manifest-asks-for-one.md) (no bar by
> default, no back control in it) and
> [ADR-0297](./0297-sub-webview-opens-any-https-with-three-trust-tiers.md) ·
> [ADR-0408](./0408-an-external-sites-sub-webview-follows-it-across-https-origins.md) (an external site's
> bar shows its host)
> · Follows: [ADR-0460](./0460-the-mini-app-tab-becomes-an-icon-grid-any-member-registers-into.md)
> · Scope: `apps/mobile` (`features/subWebView`, `subWebView`, `services/subWebView`), `OpenSubWebView`
> and `OnSubWebViewClosed`, `apps/web/src/app/features/miniapps`

## Context

The mini app design draws a running mini app under a bar with back, its icon, its name, a menu and
close, and gives it a loading and a failure screen. The shell shows a sub WebView full screen over the
web, so the web can draw none of it. The shell had no loading screen, and a failed load showed the
WebView library's own English error page with no way to try again.

Three earlier decisions stood against the design: a page has no bar unless it asks for one, the bar
has no back control, and an external site's bar shows its host so that a site cannot pass for another.

## Decision

**The web names the mini app when it opens it, and the shell draws the bar only then.**

- `OpenSubWebView` carries `miniApp: { name, icon?, mine? }`. The mini app tab sends it for a mini app
  registered in the cloud. DoU's own pages, the hub and links do not, and look as they did.
- **The bar is there whatever `display` the page asks for**, and the page is told `titled`.
- **It shows the registered name and icon, not the host**, for an external site too. Neither the page's
  title nor `SetSubWebViewTitle` changes it.
- **Back in the bar is Android's back**: the page's if it claimed it, else the page's history, else
  close, on iOS as well.
- **The menu is for the member who registered it**: edit and delete. The shell closes the view with
  the choice in `OnSubWebViewClosed.action`, and the web edits or deletes. The shell asks before a
  delete, so the web does not ask again. The page cannot send `action`.
- **Loading and failure screens cover every sub WebView.** The first page is covered until it loads.
  A network error, or an HTTP status of 400 and up on the first page, shows the failure screen. Retry
  makes a new WebView on the opened address.

## Alternatives

- **The name with the host under it.** It keeps the impersonation guard and was the recommendation.
  Rejected by the product owner in favour of the design.
- **Keep the page open and send the menu choice as an event.** Rejected: the web's edit sheet would
  open under the full-screen view.
- **A handshake flag for the new bar.** Rejected: nothing in the web depends on it. An older app ignores
  `miniApp` and draws what it drew.
- **`reload()` for retry.** Rejected: a WebView whose first load failed has no page to reload on iOS.

## Consequences

- **A member can register a site under any name, and the bar no longer says which host it is.** What
  is left is the question asked before an external site first opens, which names the host.
- The shell ships through the stores, the web does not. Until the app is updated the bar is the old one
  and there is no menu, so "the mini apps I registered" and its entry stay.
- The shell checks the icon's address, not its bytes, which the web has read and checked before sending.
- The desktop shells do not read `miniApp` and keep their own bar.
- Favourites, privacy, details and sharing are left out of the menu until the server can keep them.
