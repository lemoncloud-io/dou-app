# ADR-0419: The admin console and the subscription website live in their own repository

> Status: Accepted · Decided: 2026-12-14 · Scope: `apps/admin` and `apps/landing` (removed) · `package.json` ·
> `scripts/env-keys.js` · `scripts/version-update.js` · `scripts/ratchet/` · `eslint.config.mjs` · `.prettierrc`

## Context

`apps/admin` (the operators' console) and `apps/landing` (the public site, the policy pages, the invite bounce
page and the subscription account surface) were built, tested and deployed from this repository. Both moved to a
repository of their own, which now builds and deploys them to the same buckets and distributions. The deploy
workflows here stopped shipping them first; the source stayed, so the gate still type checked and tested two apps
nobody shipped from here, every change to a shared library had to keep them green, and the docs listed them as
consumers.

## Decision

1. `apps/admin` and `apps/landing` are deleted from this repository, with their deploy scripts and their `yarn`
   scripts. Changes to either app are made in their own repository.
2. Every library they imported is still imported by an app here, so no library is removed. The other repository
   has libraries of its own and imports none of these, so a change to a library here does not reach it.
3. The env table (`scripts/env-keys.js`), the version bump script, the ratchet baselines, the lint and format
   overrides and the module docs stop naming the two apps.
4. The ADRs written for the two apps keep their files and their numbers. Links from them into the two
   apps are left as plain text; they describe code that now lives in the other repository.

## Consequences

- The gate runs two fewer projects, and a shared library no longer has to keep an app that ships from elsewhere
  green.
- Behaviour the two sides must agree on, such as the session the website shares with the web app or the report
  shape the console reads, is no longer type checked across them. A change to it is made in both repositories.
- Code here that only the admin console used stays for now and has no caller in this repository: the `admin`
  app type of a diagnostics report, `authFailureReaction`, and the subscription gateway's admin calls. Removing
  it is a separate change.
