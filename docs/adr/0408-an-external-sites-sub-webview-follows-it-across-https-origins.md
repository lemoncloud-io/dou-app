# ADR-0408: An external site's sub WebView follows it across https origins

> Status: Accepted (the host in the bar amended by [ADR-0465](./0465-a-registered-mini-app-runs-under-a-bar-with-its-name-and-a-menu-for-whoever-registered-it.md) for a mini app registered in a cloud) · Decided: 2026-12-08 · Implemented: `fix/sub-webview-external-navigation`
> · Amends: [ADR-0297](./0297-sub-webview-opens-any-https-with-three-trust-tiers.md) "only the opened
> origin loads in the view" for the `external` tier, and
> [ADR-0289](./0289-a-sub-webview-page-asks-the-os-for-the-camera-and-microphone-with-no-limit-of-its-own.md)
> on iOS for that tier · Scope: `apps/mobile/src/app/subWebView/` (`subWebViewNavigation.ts`,
> `SubWebView.tsx`), `apps/mobile/src/app/features/subWebView/SubWebViewScreen.tsx`,
> `libs/mini-app/host` (`desktopSubWebViewPolicy.ts`), `apps/desktop/src/main/subWebView/`
> · The module docs are [apps/mobile sub WebView](../../apps/mobile/docs/webview/sub-webview.md) and
> [apps/desktop](../../apps/desktop/README.md)

## Context

A cloud's owner saves a link to any plain https site as a mini app (ADR-0297's `external` tier). The
view loaded only the origin it was opened on and handed every other top-level https navigation to the
OS browser. Ordinary sites leave their first origin all the time: `https://www.naver.com` answers a
phone with a redirect to `https://m.naver.com`, and a sign-in passes through a host of its own. Each
of those left the view blank and the user in Safari or Chrome, so a saved link to such a site never
showed inside DoU.

The opened-origin rule protects a tier the shell judged. The hub and reviewed pages were judged: a
reviewed page that walked the view to another site would carry that judgement somewhere it was never
made. An external site was never judged, so the rule protected nothing for it while breaking it.

## Decision

**In an `external` site's view, a top-level navigation to any plain https origin loads in the view.
The hub and reviewed pages keep the opened-origin rule.**

- **Plain https only**, as `subWebViewOriginOf` reads it: no port, no IP literal, no userinfo or
  backslash. `http`, the OS schemes and the app's own links are decided as before.
- **DoU's own hosts are not followed.** Any `*.chatic.io` and `*.eureka.codes` origin (the app, the hub, reviewed pages, the
  sign-in relay) still goes to the OS browser from an
  external view. On the phone the two WebViews share storage kept apart by origin alone, so following
  a third party's link to the web app's host would boot a second, signed-in copy of the app on a route
  that third party picked; the hub and reviewed pages would load without the judgement their tier
  depends on.
- **Nothing the page reaches gets the bridge.** The page host answers the opened origin alone, the
  context script defines nothing elsewhere, and storage is the opened origin's.
- **The bar names the page shown.** An external view's bar shows the host of the last committed
  top-level page, not the opened host, and names nothing while a load toward another origin has not
  committed. A navigation that never commits (a 204, a download, a stalled server, a redirect the gate
  refuses) therefore leaves no foreign host over the page on screen. A long host is cut at its start,
  so its registrable domain stays visible.
- **iOS asks before an external view's page reaches the camera or microphone.** The view sets
  `mediaCapturePermissionGrantType` to `prompt` for the `external` tier, so WebKit's prompt names the
  requesting host. The other tiers keep `grantIfSameHostElseDeny`.

## Alternatives

- **Follow only the same site (registrable domain).** Keeps `www` → `m` and most redirects, but a
  sign-in on another domain still leaves the view, and it needs a public-suffix list in both shells.
- **Keep the grant silent and follow everything.** ADR-0289's reason for the silent grant is that the
  owner chose the link. Once the view follows the site, the origin that asks for the camera may be one
  the owner never chose, so that reason no longer holds there.
- **Leave the OS browser as it was.** The reported problem stays: the saved link never shows in DoU.

## Consequences

- An external link behaves like a small browser tab under DoU's bar. The owner answers for the site
  they linked; the bar answers for where it went.
- Android still grants the camera and microphone to the page shown whenever DoU holds the permission:
  `react-native-webview` has no per-origin setting there. That was already true of frames on every
  tier and is now true of the pages an external view reaches.
- The desktop shell follows the same rule; its session per opened origin is kept for the pages the
  view reaches, and it refuses every device request as before.
