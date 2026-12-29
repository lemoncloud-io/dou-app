# ADR-0476: The mini app screens no longer read a mini app's page

> Status: Accepted · Decided: 2026-12-29 · Implemented: `feat/mini-app-screens-without-meta`
> · Supersedes: [ADR-0442](./0442-the-mini-app-tab-shows-a-card-read-from-each-mini-apps-meta-tags.md)
> · Changes: [ADR-0460](./0460-the-mini-app-tab-becomes-an-icon-grid-any-member-registers-into.md) (registration)
> · Scope: `apps/web` (`features/miniapps`), `libs/mini-app/host`

## Context

The tab drew each mini app from the meta tags of its own page, and registration filled the name, icon and
description from them. That needs the site to allow cross-origin reads, which most do not, so the values
were usually missing, and what the tab showed could differ from what the person registered. The name,
images and descriptions are to be entered by the person who registers and kept by the server.

## Decision

- **No mini app screen reads a mini app's page or icon.** The list and the grid draw the registered name,
  its first character as the icon and, in the list, the address's host.
- **Registration asks for the name.** The link step checks the address and goes on; nothing is filled in.
- **The card code is deleted**, in the web and in `libs/mini-app/host`. Card values kept on a device are
  removed when the list is read.
- **The shells keep reading the tags.** Permissions, display and orientation still come from the page's
  meta tags or manifest when it opens
  ([ADR-0434](./0434-the-shells-read-a-mini-apps-meta-tags-before-its-manifest.md)). The author of the page
  declares those, not the person who registers it.

## Consequences

- A mini app whose page could be read loses its icon, description and "Uses: …" line in the list until the
  server keeps images and descriptions.
- A name changed on the page no longer shows in the list; the registered name has to be edited.
- The running mini app's menu gets the registered name and no icon. The bridge still accepts one.
