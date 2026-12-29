# ADR-0442: The mini app tab shows a card read from each mini app's meta tags

> Status: Superseded by [ADR-0476](./0476-the-mini-app-screens-no-longer-read-a-mini-apps-page.md) · Decided: 2026-12-21 · Implemented: `feat/mini-app-meta-card`
> · Scope: `libs/mini-app/host` (`fetchMiniAppMeta`, `miniAppCardOf`, `checkMiniAppIcon`), the web's mini app
> tab (`apps/web/src/app/features/miniapps`)
> · Follows: [ADR-0434](./0434-the-shells-read-a-mini-apps-meta-tags-before-its-manifest.md)

## Context

A mini app declares its name, description, icon and the capabilities it uses as meta tags in its built
`index.html` (ADR-0433), and the shells read them before a page opens (ADR-0434). The server keeps only what
the owner registered: a name, an address and a status. The tab still drew each mini app as its registered
name, the first character in a coloured tile and the host, so a member could not tell what a mini app is or
what it uses before opening it. The values come from a site DoU does not run and are shown to every member
of the cloud, so they need the same care as in the shells, plus checks on the icon itself, which the shells
never load.

## Decision

**The web reads each listed mini app's meta tags itself, keeps them on the device per cloud and mini app,
checks them again before drawing them, and draws a card: icon, name, description, and what it uses.**

- **Nothing is sent to the server.** The tags stay the page's; the card is rebuilt from them on each device.
  The registered name is what the card shows when the page declares none, or when what it declares fails.
- **The document read is the shell's.** `fetchMiniAppMeta` reads `<origin>/index.html`, whatever path the
  mini app was registered with, through `parseSubWebViewMetaTags`, so the tags that count, the name limit
  (100), the description limit (500, dropped rather than cut) and the same-origin icon rule are the ones the
  shells apply. A page with none of the shell's own tags has no card values.
- **The icon is downloaded and checked before it is shown, and what is shown is what was checked**: PNG, WebP
  or JPEG only (no SVG, no GIF), square, 64 to 1024 pixels a side, at most 256 KiB, and still on the mini
  app's origin after redirects. The body is not read for another type or a declared length over the limit,
  and reading stops as soon as it passes the limit. The size comes from the file's header, never from decoding
  it, so a small file that claims a huge image costs nothing. The card draws those checked bytes, not the
  icon's address, which a server could answer with a different file. An icon that fails is left out and the
  tile drawn instead; the rest of the card stays.
- **Kept values are checked again on the way out.** `miniAppCardOf` repeats the name, description, origin and
  permission checks on whatever was kept, and the icon file is read and checked again each session, so an
  entry written by an older build or edited on the device draws no more than a fresh read would.
- **Kept per cloud, mini app and address.** An entry is ignored when the mini app's address has changed, is
  read again after an hour, and is kept when a read fails on the network so the card does not flicker back to
  the registered name; the failed read still counts as the hour's read. Entries for mini apps no longer in the
  cloud's list are removed when the list loads.
- **Only active mini apps are read.** The owner sees off and held ones under their registered names, as the
  edit sheet does, and the device asks nothing of a site an admin holds.
- **The host stays on the card.** The page chooses its name, icon and description; the address's host under
  the name says whose site it is.
- **The capabilities are the declared permissions** a shell knows, in the shell's order, each with a label.
  They say what the page asks for; consent per mini app is a separate decision.

## Alternatives

- **Store the meta on the server when the owner registers the mini app.** Rejected: the page is the source of
  its own values, a copy goes stale on every deploy, and the server would have to check them as well.
- **Ask the native shell for the meta it already reads.** Rejected for this change: it needs a new bridge
  message and a native release, and does nothing for the web in a browser. It can be added later behind the
  same `fetchMiniAppMeta` result.
- **Show the icon by its address, after checking it.** Rejected: an `<img>` makes its own request, which the
  server can tell apart and answer with another file, and sends that site's cookies.
- **Decode the icon to measure it.** Rejected: decoding cannot be stopped, and a small, highly compressed file
  can claim an image large enough to exhaust the page's memory.
- **Cut a long name or description to fit.** Rejected, as in ADR-0434: a cut text can say something the
  author did not write. The card shortens only how much it shows (two lines of description).

## Consequences

- **The web's reads are cross-origin.** A browser lets the web read another site's `index.html` and icon only
  when that site answers with CORS headers. A site that does not gets the registered-name card, the same as a
  site with no tags. DoU's own mini app hosts have to send those headers before their cards fill in; that is
  host configuration outside this repository.
- Each active mini app costs one document request an hour per device, answered or not, and one icon request per
  session, each within the shells' 3-second limit.
- The hub, the management screen and the shells' own titles are unchanged: they keep the registered name.
- The Electron desktop window and the desktop web keep their own lists and draw no card.
