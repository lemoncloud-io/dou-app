# @chatic/feature-pairing

**The part of device pairing that does not depend on a screen**: the approval flow (look a code up, then
approve or decline it), the eight-digit code's rules, the two ways an app lets the person pick what to
approve, and the react-query keys and options of the device and approved-pairing lists. apps/web and
apps/desktop-web draw their own screens over it; before this package each app held its own copy.

Tags: `layer:feature` · `platform:any` · `formfactor:any`. A feature package takes the foundation, the
contracts and the runtime, and no React
([ADR-0444](../../../docs/adr/0444-ui-bridge-feature-and-app-layers-take-only-the-layers-they-use.md)), so
the approval flow is a plain controller with `subscribe` and `getState`, and each app wraps it in a hook
of a few lines with `useSyncExternalStore`. Why the package exists and what stays in the apps:
[ADR-0446](../../../docs/adr/0446-a-feature-shared-by-two-apps-keeps-its-headless-logic-in-a-feature-package.md).

| File                   | Holds                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `pairingApproval.ts`   | `createPairingApproval` — input → checking → confirm → deciding, stale lookups and decisions dropped, refused clouds kept |
| `pairingCode.ts`       | `PAIRING_CODE_LENGTH`, `AUTO_RENEWALS`, `normalizePairingCode`, `formatPairingCode`, `formatRemaining`                    |
| `everyCloudTargets.ts` | approve the account and every cloud at once, or a picked set (web's sheet)                                                |
| `oneTargetChoice.ts`   | approve the whole account or one cloud (desktop-web's radio list)                                                         |
| `pairingQueries.ts`    | `devicesKeys`, `pairingsKeys`, `deviceListQuery`, `approvedPairingsQuery`                                                 |

## The approval controller

`createPairingApproval({ repository, classifyError, refusedCloudIds, onDecided })`:

- `repository()` is read on every call, so the app hands the current pairing repository and a session
  switch needs no new controller.
- `classifyError` and `refusedCloudIds` are the runtime's `classifyPairingError` and
  `refusedCloudIdsOf`; the app passes them in from `runtime.session`, so the controller's tests run
  without a runtime.
- `onDecided('approved' | 'denied')` is the screen's: what happens after a decision differs by app.
  The controller stays on `deciding` after it. A decision still on its way when the code is changed or
  `reset()` runs is dropped when it lands: no `onDecided`, and a failure does not bring the old code's
  confirm step back. The server may still have recorded it.

A code is looked up as soon as it has eight digits, and not again while it is unchanged. Cutting it short,
or `reset()`, drops any lookup still on its way, so a late answer never replaces what the field shows.
A `targetRefused` failure keeps the refused cloud ids (`refusedIds`) and adds to them on the next one, until
another code is looked up or `reset()` runs.

## Tests

The package's own tests run with `npx nx test @chatic/feature-pairing` (jest, no runtime needed). apps/web's
jest finds the package through one mapper line, `^@chatic/feature-(.*)$` → `libs/features/$1/src/index.ts`;
it fits any package named `@chatic/feature-<feature>` that lives in `libs/features/<feature>`, so a new
feature package keeps that name and folder pair. desktop-web's vitest reads `tsconfig.base.json` and needs
no line of its own.

## What each app still chooses

These differ on purpose and stay in each app's screens; they are open product questions, not drift:

| Choice                    | web                                               | desktop-web                            |
| ------------------------- | ------------------------------------------------- | -------------------------------------- |
| What to approve           | `everyCloudTargets` — the account and every cloud | `oneTargetChoice` — the account or one |
| The requesting device     | named by its kind                                 | `client.name`, or "unknown browser"    |
| The code's separator      | `formatPairingCode(code, ' ')` on the code screen | `formatPairingCode(code, '-')`         |
| A declined request offers | "New code"                                        | "Try again"                            |
| The requester, approved   | the done screen, then where sign-in was started   | a toast and the home screen            |
