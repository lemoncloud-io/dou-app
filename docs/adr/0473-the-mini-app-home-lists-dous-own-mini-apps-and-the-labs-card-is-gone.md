# ADR-0473: The mini app home lists DoU's own mini apps, and the Lab's card is gone

> Status: Accepted · Decided: 2026-12-29 · Implemented: `feat/mini-app-home-dou-pages`
> · Builds on: [ADR-0460](./0460-the-mini-app-tab-becomes-an-icon-grid-any-member-registers-into.md)
> · Scope: `apps/web`, `libs/mini-app/protocol`

## Context

DoU's games (Raise DoU, Closer Word, Sky 45) were rows of the Lab's mini app card, under Settings. The mini app tab is
on in production as a list, and its first row opens the mini app home, which showed only what the cloud's owner had
added. The grid that lists the games on the tab itself is still off in production. The Default Cloud had no way to the
mini app home at all.

## Decision

- **The web hands the mini app home DoU's own mini apps first, then the cloud's active ones.** The home already draws
  the list it is handed and closes with the chosen id, so it is not changed or redeployed.
- **The row that opens the home is drawn on the Default Cloud too.** The home is told the cloud is DoU Home, with no
  owner, and lists the games alone.
- **The Lab's mini app card is deleted, with its launcher.** Lists it kept on phones are neither moved nor removed.

## Consequences

- A person in production finds the games in the mini app home, on every cloud.
- In a browser the home asks for the app, so the games have no on-screen way in there. Links to them still open.
- With `feature.miniApp.tab` turned off there is no on-screen way to a mini app.
- A mini app under development is added on the mini app tab, where the cloud's members see it.
