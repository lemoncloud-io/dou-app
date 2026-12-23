# ADR-0458: Social sign-in is a subpath of host-mobile

> Status: Accepted · Decided: 2026-12-23 · Implemented: `refactor/sign-in-into-host-mobile`
> · Scope: `libs/host/mobile/src/signIn` (`@chatic/host-mobile/signIn`), the importers in `apps/mobile`
> · Amends: the `sign-in/mobile` family of
> [ADR-0375](./0375-platform-implementations-live-in-libs-as-families-of-one-port.md) decision 3 and its family
> list, and the `sign-in/` line of the folder layout in
> [ADR-0377](./0377-every-project-carries-a-layer-a-platform-and-a-form-factor-tag-and-folders-group-families.md).
> The rest of both stands.

## Context

ADR-0375 gave every capability that brings an external SDK a family of its own, so an app that does not use it does
not install it, and listed `sign-in/mobile` among them. That family held one service, the native Google and Apple
sign-in, with the same tags as `host/mobile` (`layer:adapter`, `platform:mobile`, `formfactor:any`). Its one app is
`apps/mobile`, which installs both SDKs and every other `host/mobile` SDK too, so the folder separated nothing an app
chooses today and left `libs/sign-in` as a top-level folder for one package.

## Decision

1. **Social sign-in lives in `libs/host/mobile/src/signIn`, reached as `@chatic/host-mobile/signIn`.** The subpath is
   a package export of its own, like `@chatic/host-mobile/links`, and the root index does not re-export it.
2. **What the subpath avoids is loading, not installing.** Importing the other host services does not load the
   Google or Apple SDK. Building `host/mobile` now resolves both SDK packages, and an app that imports the subpath
   lists both in its own `package.json` so React Native autolinks them.
3. **`OAuthService` and `IOAuthService` move unchanged.** The native service is the shell's end of the provider
   sign-in bridge; it does not implement `SignInPort`, which the web host already implements.
4. **The pickers' rule applies to sign-in too:** it moves back to a family of its own when an app needs
   `host/mobile` without the sign-in SDKs.

## Alternatives

- **Keep `libs/sign-in/mobile`.** It keeps the install-level separation no app uses, at the cost of a top-level folder
  for one package.
- **Re-export it from the `@chatic/host-mobile` root.** The mobile app's services barrel re-exports that root, so
  every importer of a host service would load both SDKs.
- **Implement `SignInPort` natively.** The port describes what the web sees (session scope, pairing, a start and a
  result event); the native service has none of those and has a `logout` the port lacks, so it would need a port
  change.

## Consequences

- `libs/` has no `sign-in/` folder; ADR-0375's family list and ADR-0377's layout keep it as history.
- A second React Native app that hosts the web without social sign-in still installs the sign-in SDKs only if it
  imports the subpath, but a build of `host/mobile` needs them present.
