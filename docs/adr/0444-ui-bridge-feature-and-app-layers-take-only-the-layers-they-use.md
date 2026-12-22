# ADR-0444: The ui, bridge, feature and app layers take only the layers they use

> Status: Accepted · Decided: 2026-12-21 · Implemented: `refactor/hardening-p1-layer-rules`
> · Scope: the `layer:ui`, `layer:bridge`, `layer:feature` and `layer:app` module boundary constraints in
> the root `eslint.config.mjs`, and the three imports they turned up
> · Amends: [ADR-0377](./0377-every-project-carries-a-layer-a-platform-and-a-form-factor-tag-and-folders-group-families.md)
> decision 1 (the order of the `layer:*` axis)
> · Amended by: [ADR-0445](./0445-port-contracts-have-one-source-and-two-error-conventions.md) (`layer:contract`
> moves below the foundation)

## Context

ADR-0377 put every project on a `layer:*` axis ordered `foundation · core-lib · contract · runtime · binding ·
adapter · feature · ui · app`, with "a project depends on its own layer or a lower one". Lint enforced that
for the foundation, core-lib, contract, runtime, adapter and binding layers. The other four carried tags
that constrained nothing about their own imports: `layer:ui` and `layer:bridge` were only refused by the
layers below them, and `layer:feature` and `layer:app` were free. Architecture metric A2 counted those four.

Three imports grew in that gap. `@chatic/design-system-theme` imported `@chatic/bridge-client` to tell the
shell the chosen theme. `@chatic/design-system-patterns-mobile`'s `GlobalLoader` read `useGlobalLoader` from
`@chatic/runtime-react`, so a UI library depended on the binding while the binding depends on UI libraries.
And `@chatic/design-system-primitives` switched the rule off for the whole project, because its files
imported their own package by its alias.

## Decision

**Each of the four layers gets an allow-list, and the order puts `ui` below the binding.**

| Layer           | May depend on                                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `layer:ui`      | `foundation`, `core-lib` (meant for `@chatic/data-model`'s types), `ui`; no adapter, runtime, binding, bridge or feature even through another package |
| `layer:bridge`  | `foundation`, `bridge`                                                                                                                                |
| `layer:feature` | `foundation`, `contract`, `runtime`, `feature`; no React or React Native                                                                              |
| `layer:app`     | every library layer; never another app                                                                                                                |

A UI library draws what it is given. What it needs from the runtime or the shell arrives as props or
callbacks the app fills: `GlobalLoader` takes `isLoading`, and `ThemeProvider` takes `onThemeChange`, which
desktop-web and block-kit-builder fill with the `SavePreference` post the library used to make. The
binding stays above the UI libraries it renders; ADR-0377's `binding · adapter · feature · ui` order
becomes `ui` below `binding`, with `feature` and `ui` unrelated.

A package imports its own files relatively, never through its own alias, so no project needs the rule
off.

## Alternatives

- **Keep the four layers free and count them in A2.** The three imports above show what grows when a
  layer has no list.
- **Let `layer:ui` reach the binding.** A UI library would then need the runtime to render in a test or a
  Storybook, and the binding already depends on UI libraries, so the two would form a cycle.
- **Allow one exception per import with an `eslint-disable`.** The boundary-disable ratchet only lets that
  count fall.

## Consequences

- A2 is 0: every `layer:*` tag in use has constraints.
- A new UI library that needs runtime state takes it as a prop; a new bridge package builds on the
  foundation alone; a feature package stays headless.
- `@chatic/design-system-primitives` is linted like every other project.
