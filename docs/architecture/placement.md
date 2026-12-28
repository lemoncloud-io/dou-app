# Where code goes

**Ask the questions below in order; the first "yes" decides the folder.** Lint checks the direction of every
import once the code is somewhere, but it cannot tell whether that somewhere is right: a platform call inside a
screen, or a hook only one app uses inside the binding, passes lint and still makes the next change harder. This
page is the part lint cannot see. Once the folder is known, [`recipes.md`](./recipes.md) makes the piece with one
generator command.

Where a _task_ runs (which model, which effort) is another question, answered in
[`dou-plan`'s task placement reference](../config/skills/dou-plan/references/placement.md).

## The questions

| #   | Question                                                                                                                                                                               | Yes → the code goes in                                                                                                                                                                                                                                                                        | Tags of a new project there                                                                                      |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | Does it call a platform API — a browser API beyond plain JavaScript and rendering, a React Native module, Electron or Node, or a shell across the bridge — for something a port names? | the family package of the port it implements ([Port families](#port-families)). No port fits: add the port to [`@chatic/ports`](../../libs/contracts/ports/README.md) first, then its implementation                                                                                          | the tags the family's README gives its packages; otherwise `layer:adapter`, the API's platform, `formfactor:any` |
| 2   | Is it React that is not a screen?                                                                                                                                                      | a hook over the runtime that two apps or more use: [`@chatic/runtime-react`](../../libs/runtime/react/README.md) (`layer:binding`). A component that draws what it is given: the design system (`layer:ui`). Anything else: the app that uses it                                              | `layer:binding` or `layer:ui`, `platform:web`                                                                    |
| 3   | Is it feature logic that does not depend on the form factor (the same rule on the phone web and the desktop web)?                                                                      | `libs/features/<feature>`: headless, no React, reads the foundation, the runtime and the ports only ([ADR-0446](../adr/0446-a-feature-shared-by-two-apps-keeps-its-headless-logic-in-a-feature-package.md), [ADR-0455](../adr/0455-every-layer-feature-package-lives-under-libs-features.md)) | `layer:feature`, `platform:any`, `formfactor:any`                                                                |
| 4   | Is it a screen?                                                                                                                                                                        | the app: `apps/<app>/src/app/features/<feature>/pages/`, with its components and hooks beside it. A React Native screen stays in `apps/mobile`                                                                                                                                                | the app's own                                                                                                    |
| 5   | Is it a wire format — a message, a payload or a part that crosses between a page and a shell?                                                                                          | [`@chatic/bridge-messages`](../../libs/foundation/bridge-messages/README.md), following its [Adding a message](../../libs/foundation/bridge-messages/README.md#adding-a-message)                                                                                                              | `layer:foundation`, `platform:any`, `formfactor:any`                                                             |

No "yes": a domain rule with no platform in it (sessions, sync, data, subscriptions) goes in its `libs/core/*`
package (`layer:core-lib`); a helper with no domain in it (format, logger, http, config) in `libs/foundation/*`
(`layer:foundation`). A new port's type is `layer:contract` and lives in `@chatic/ports`.

Two answers that look like "yes" and are not:

- **A port member that only some hosts have** is still one member. It is `null` on the hosts that lack it; a
  feature never asks `runtime.<port>.kind` which side does the work (`@nx/workspace-host-port-kind`). The one
  exception is `checkout`, whose `kind` names the method (store, web, none), not the side.
- **A hook one app uses** stays in that app, even when it reads the runtime (A4 in
  [`dou-ship`'s review reference](../config/skills/dou-ship/references/review.md#architecture)).

## The three tags

Every project under `apps/` and `libs/` carries at least one tag on each axis, and lint
(`@nx/workspace-project-tags`) fails a project that misses one. The constraints live in the root `eslint.config.mjs`.

| Axis           | Values                                                                                                           | Rule                                                                                                                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `layer:*`      | `contract` · `foundation` · `core-lib` · `runtime` · `adapter` · `bridge` · `ui` · `binding` · `feature` · `app` | a project takes only the layers its allow-list names ([ADR-0444](../adr/0444-ui-bridge-feature-and-app-layers-take-only-the-layers-they-use.md), [ADR-0447](../adr/0447-port-contracts-have-one-source-and-two-error-conventions.md)) |
| `platform:*`   | `any` · `web` · `mobile` · `desktop` · `node`                                                                    | a project takes `platform:any` and its own platform; `web` never pulls React Native in                                                                                                                                                |
| `formfactor:*` | `any` · `mobile` · `desktop`                                                                                     | `mobile` and `desktop` never depend on each other; `any` on neither                                                                                                                                                                   |

The layers, lowest first: `contract` → `foundation` → `core-lib` → `runtime` → `adapter` → `app`. Beside that
line, `bridge` stands on the foundation, `ui` on the foundation and `core-lib`, `binding` on the runtime, the
bridge and `ui`, and `feature` on the foundation, the contract and the runtime. `app` takes every library layer
and never another app.

## Port families

A port is a type in [`@chatic/ports`](../../libs/contracts/ports/README.md); its implementations are a family
of packages, one per platform ([ADR-0375](../adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md)).
Where a family has a contract suite, a new package in it runs the suite in its own tests; the table says where
each suite runs today. [`port-family-matrix.test.js`](../../scripts/__tests__/port-family-matrix.test.js) holds
that rule: it fails a package of a family with a suite when no test runs the suite on it, an adapter outside every
family, and a family this table does not list. A gap that is meant to stay is named, with its reason, in
[`port-family-matrix-allowlist.json`](../../scripts/port-family-matrix-allowlist.json), and that list may only shrink.

| Port                                                                                            | Contract                                                         | Family                                                            | Contract suite                                                                                            |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `storage` (`secret` · `plain` · `device` · `tab`)                                               | `libs/contracts/ports/src/storage.ts`                            | [`libs/storage/`](../../libs/storage/README.md)                   | `KEY_VALUE_STORE_CONTRACT_CASES` in `@chatic/storage-compose/testing`, run by every store                 |
| `db`                                                                                            | `libs/contracts/ports/src/db/`                                   | [`libs/db/`](../../libs/db/README.md)                             | `runChatMediaContractCase` in `@chatic/bridge-messages/testing`, and `globalCacheSearch.contract.test.ts` |
| `transport` · `auth` · `foreground`                                                             | `libs/contracts/ports/src/transport.ts`, `auth.ts`, `runtime.ts` | [`libs/runtime/adapters/`](../../libs/runtime/adapters/README.md) | none yet; fakes in `@chatic/transport/testing/platform`, `@chatic/auth/testing/platform`                  |
| host: `media` · `files` · `links` · `appShell` · `signIn` · `diagnostics` · `push` · `checkout` | `libs/contracts/ports/src/host/`                                 | [`libs/host/`](../../libs/host/README.md)                         | `runHostPortsContract` in `@chatic/runtime/testing`, run on each host the apps publish                    |
| the native end of `checkout`                                                                    | `libs/contracts/ports/src/host/checkout.ts`                      | [`libs/checkout/`](../../libs/checkout/README.md)                 | none yet                                                                                                  |
| the native end of `push`                                                                        | `libs/contracts/ports/src/host/push.ts`                          | [`libs/push/`](../../libs/push/README.md)                         | none yet                                                                                                  |

The page and the shell meet over the bridge: the transport is [`libs/bridge/`](../../libs/bridge/README.md), the
vocabulary `@chatic/bridge-messages`.

## Where platform code from the apps goes

Some platform code predates the families and is moving out of the apps one service at a time. Its destination
is fixed, so new code of the same kind goes there directly:

| Code                                                             | Goes to                                                                     |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------- |
| a device service in `apps/mobile` with no family of its own      | `@chatic/host-mobile` (logging in a `log/` folder of its own)               |
| a store, a cache engine or a runtime adapter in `apps/mobile`    | its family: `libs/storage/`, `libs/db/`, `libs/runtime/adapters/`           |
| the push avatar renderer                                         | `@chatic/push-mobile`                                                       |
| the sub web view: what is decided about a page (manifest, trust) | `@chatic/mini-app-host`                                                     |
| a web checkout method                                            | `@chatic/host-web-browser` (a tab) · `@chatic/runtime-hybrid-web` (a shell) |

The app keeps its composition root (the place it builds every service and hands them out) and its screens.
