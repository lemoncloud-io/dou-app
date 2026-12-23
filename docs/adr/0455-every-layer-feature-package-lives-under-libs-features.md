# ADR-0455: Every layer:feature package lives under libs/features

> Status: Accepted · Decided: 2026-12-23 · Implemented: `refactor/agent-tools-features-folder`
> · Scope: `libs/features/agent-tools` (`@chatic/agent-tools`), the root `workspaces`
> · Amends: the consequence "`libs/agent-tools` keeps its place" of
> [ADR-0446](./0446-a-feature-shared-by-two-apps-keeps-its-headless-logic-in-a-feature-package.md). The rest of
> ADR-0446 stands.

## Context

`libs/` mixed layer folders (`core`, `foundation`, `host`, `storage`, `runtime`, `contracts`, `features`) with
single packages sitting directly under it. `@chatic/agent-tools` was the only package with no folder above it, and
it already carried `layer:feature`. ADR-0446 kept it there because it is a tool list rather than a feature two apps
draw, which left the one `layer:feature` package outside the one `layer:feature` folder.

## Decision

1. **A package tagged `layer:feature` lives under `libs/features/`**, whether or not two apps draw it. The folder
   names the layer; ADR-0446 still decides when shared screen logic becomes such a package.
2. **`@chatic/agent-tools` keeps its name.** ADR-0446's `@chatic/feature-<feature>` name is for the headless logic of
   a screen feature; the tool list is not one, so the CLI, its docs and the plugin keep the name they know. Its own
   jest mapper in `apps/cli` pairs the name with the folder.
3. **The root `workspaces` drop `libs/*`.** No package sits directly under `libs/` any more.

## Alternatives

- **Leave it at `libs/agent-tools`.** The layer would keep two homes, and the top of `libs/` would keep a folder that
  is a package rather than a layer.
- **Rename it `@chatic/feature-agent-tools`.** It would match ADR-0446's naming, and churn every CLI import and doc
  for a package that no app screen draws.

## Consequences

- `libs/` holds layer and domain folders only; `ls libs` no longer lists a package.
- A name and its folder can differ for a `layer:feature` package, so an app's jest config maps such a package by
  its full name rather than by a `feature-*` pattern.
