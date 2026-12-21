# ADR-0437: The apps read the terms and privacy policy from published policy data

> Status: Accepted · Decided: 2026-12-21 · Scope: `libs/runtime/core/src/api/data/`, `libs/runtime/react/src/data/`, `apps/web/src/app/features/mypage/`, `apps/desktop-web/src/app/features/account/`, `libs/policy-content/` (removed) · Related: [ADR-0377](./0377-every-project-carries-a-layer-a-platform-and-a-form-factor-tag-and-folders-group-families.md) (which left `libs/policy-content` for this work to retire), [ADR-0419](./0419-the-admin-console-and-the-subscription-website-live-in-their-own-repository.md)

## Context

The terms of service and the privacy policy were TypeScript modules in `libs/policy-content`, compiled into each app.
Since the subscription website moved to its own repository ([ADR-0419](./0419-the-admin-console-and-the-subscription-website-live-in-their-own-repository.md)),
that repository also keeps the legal text and publishes it as JSON on the website's host, under `policy-data/v1/`:

- `index.json` lists every edition, `{ doc, effective, langs, sha256 }`, cached for five minutes.
- `<doc>/<effective>.<lang>.json` holds one edition, one `PolicyContent` with a single version, cached as immutable.

Both hosts send `Access-Control-Allow-Origin: *`. Keeping a second copy here meant a legal-text change had to land in
two repositories and wait for an app release, and nothing checked that the two copies agreed.

## Decision

1. **The app screens read the published editions.** `readPolicyEdition(document, language)` in
   `@chatic/runtime/api/data` reads `index.json`, picks the newest edition whose effective date is on or before the
   device's local date, and reads that edition. A language the index does not list for that edition falls back to the
   Korean original. `runtime.data.usePolicyEdition` wraps it in a query for the screens.
2. **The base address is `net.policy.baseUrl`.** The key already existed with the website's host per stage, is
   internal, and nothing may write it, so a person, a mini app or a stored value cannot point the screens elsewhere.
   Only its `https` origin is used; any path it carries is dropped.
3. **The page reads it itself, not through a repository.** On the phone the page's repository calls cross to the
   native runtime, and an installed app that predates a new repository method answers it with
   `RUNTIME_NOT_AVAILABLE`. A plain `fetch` from the page works on every installed shell.
4. **The reader trusts nothing it reads.** It sends no credentials, gives up on each read after ten seconds and does not
   retry a timeout, refuses a file longer than 1,000,000 characters, builds an edition's address only from a known document, a `YYYY-MM-DD` date and `ko` or `en`, and refuses a
   file whose titles, contents and dates are not strings. The screens render the text as React text, never as HTML.
5. **No copy ships in the app.** An offline device sees a retry screen unless it read the policy in the last few
   minutes; a screen already showing the text keeps it when a later refetch fails.
6. **`libs/policy-content` is removed.**

## Alternatives

- **A repository method on the data layer.** It is where reads usually go, but a phone on an older installed app
  would answer it with `RUNTIME_NOT_AVAILABLE` until every user updates.
- **A repository method with a page `fetch` fallback.** Two paths to keep and test for a read that needs no session.
- **A `fetch` in each app.** The same validation twice, and the two would drift.
- **Keep a bundled copy as the offline fallback.** It is the second copy this removes; an offline first open of the
  terms is rare, and a stale copy shown as current is worse than a retry.

## Consequences

- A legal-text change goes out when its repository publishes it, with no app release.
- Whoever can write the website's bucket can change the text the apps show. They cannot run code through it, and the
  same bucket already serves the web app.
- The child safety policy is published too but has no screen in the apps.
- The index's `sha256` is not checked: it is not the hash of a published file.
