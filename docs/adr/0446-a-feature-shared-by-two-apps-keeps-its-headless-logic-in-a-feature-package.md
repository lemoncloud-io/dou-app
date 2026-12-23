# ADR-0446: A feature shared by two apps keeps its headless logic in a feature package

> Status: Accepted · Decided: 2026-12-21 · Implemented: `refactor/hardening-p5-pairing-feature`
> · Scope: `libs/features/pairing` (`@chatic/feature-pairing`), the pairing folders of `apps/web` and
> `apps/desktop-web`
> · Amended by: [ADR-0455](./0455-every-layer-feature-package-lives-under-libs-features.md) (`libs/agent-tools` moved under `libs/features`)
> · Builds on: [ADR-0444](./0444-ui-bridge-feature-and-app-layers-take-only-the-layers-they-use.md) (the
> `layer:feature` allow-list)

## Context

apps/web and apps/desktop-web each had a `features/pairing` folder. Their approval hooks were the same
flow line for line, both pages renewed an expired code the same five times, and the code helpers, target
rules and query keys existed twice. The two copies had drifted in 22 places; the product decided which
of those were bugs and which were choices, and the bugs were aligned first, with no move. What remained
the same in both was still kept twice, so the next fix would have to be made twice again.

ADR-0444 gave `layer:feature` its allow-list (foundation, contracts, runtime, other features; no React).
The one package with the tag, `libs/agent-tools`, is the MCP tool list for AI agents, which no app screen
draws; there was no place for logic that two apps' screens share.

## Decision

**When a feature is drawn by more than one app, the logic that does not depend on a screen goes into
`libs/features/<feature>`, tagged `layer:feature`, and each app keeps only its screens.** Pairing is the
first.

- **No React in the package.** A flow with state is a plain controller (`subscribe`, `getState` and
  actions); each app wraps it in a hook with `useSyncExternalStore`. Pure rules, constants and
  react-query keys and options are plain exports.
- **What a controller calls out to arrives as arguments.** The repository and the pairing error
  classification are passed in by the app, which reaches them through `runtime.session` and
  `runtime.data` as every app screen does, so the controller's tests need no runtime.
- **A choice the product made per app is an explicit parameter or a separate export**, never a flag the
  package reads on its own: what to approve is two modules (`everyCloudTargets`, `oneTargetChoice`), the
  code's separator is an argument, and what follows a decision is the app's `onDecided`.
- **Tests move with the logic.** The package's own Jest suite tests the controller and the rules; the
  apps keep the tests of their screens.

## Alternatives

- **Keep both copies and align them by review.** They had already drifted in 22 places.
- **Put React hooks in the package.** `layer:feature` bans React (ADR-0444), so the package would run
  only under a React app and could not be tested without one; the wrapper is a few lines per app.
- **Move the screens as well.** The two apps draw pairing with different form factors (a phone page with
  a bottom sheet; a desktop window with a radio list), and the screens are where they differ.

## Consequences

- A fix to the approval flow, the code rules or the list keys lands once, in the package. apps/web's
  sign-out confirm, outside the pairing folder, reads the approved pairings through the package's
  `approvedPairingsQuery` too, so the keys live only in the package.
- `libs/agent-tools` keeps its place: it is a tool list, not a feature two apps draw.
- Each app holds a short `usePairingApproval` wrapper; the two are alike, and that is the cost of a
  React-free package.
- The next shared feature follows the same shape: `libs/features/<feature>` named
  `@chatic/feature-<feature>`, `layer:feature`, `platform:any`, `formfactor:any`, a README naming what
  each app still chooses. apps/web's jest maps `@chatic/feature-*` to that folder by name, so the name and
  the folder stay paired.
