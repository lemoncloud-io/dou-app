# ADR-0483: A log entry names the app it came from

> Status: Accepted · Decided: 2026-12-30
> · Scope: `libs/foundation/logger/` · `libs/host/mobile/src/log/` · `apps/web/src/app/runtime/logging/` · `apps/web/src/app/runtime/telemetry/policy.ts`
> · Amends: [ADR-0229](./0229-statistics-are-turned-on-by-a-policy-the-web-app-ships.md), on where statistics are collected
> · The module doc is [apps/web telemetry](../../apps/web/docs/observability/telemetry.md#the-log-context)

## Context

Several DoU apps run the same web. The log context told the phone apps apart by `platform` and called every
other shell `web`, so DoU Studio's logs could not be separated from a browser tab's, and no statistics rule
could name Studio. More apps are going to send logs to the same service.

## Decision

1. **`LogContext` has an `app` field**, and it alone says which product an entry came from. It is an open
   string: an older app has to pass on a value it does not know.
2. **A shell the web cannot name is `unknown-shell`, never `web`.** Falling back to `web` is what hid Studio.
3. **`platform` is `desktop` inside a desktop shell.** The injected `CHATIC_APP_PLATFORM` does not change;
   push and checkout read it.
4. **The statistics policy can match on `app`**, and the built-in one collects in Studio at the rates the
   other apps have.
5. **The page fills in a missing `app` when it empties the shell's queue.** Phone apps already installed
   copy only the fields they know and would drop it.

## Alternatives

- **Widen `platform` with a value for each product.** Studio and the Electron app share an OS, and the CLI has
  no shell; one field would answer two questions.
- **Derive the app from `host`, `platform` and `os` in the console.** Every reader would repeat the rule, and
  Studio and the Electron app would still look the same.

## Consequences

- Studio's logs move from `platform: web` to `desktop` at the web deploy, without a new Studio version.
- Entries uploaded before the deploy have no `app`. Ones still in a shell's queue get it and keep their old
  `platform`.
- Studio's queue keeps logs and statistics in one list, so statistics can push out older logs when it cannot
  upload for long. A share of its own needs a change in the Studio shell.
- A new shell shows up as `unknown-shell` until `logApp.ts` names it.
