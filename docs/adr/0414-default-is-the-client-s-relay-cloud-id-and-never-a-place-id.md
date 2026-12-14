# ADR-0414: 'default' is the client's relay cloud id and never a place id

> Status: Accepted · Decided: 2026-12-09 · Builds on: [ADR-0115](./0115-a-socket-slot-is-keyed-by-the-cloud-it-serves.md), [ADR-0117](./0117-socket-auth-is-keyed-by-the-slot-s-cloud.md) · Scope: `libs/core/data/model/`, `tools/eslint-rules/`, every app and core library that handles a cloud id

## Context

The client names the home (relay) cloud with the string `'default'`. It is written into IndexedDB and SQLite rows
(`cid`), cloud-scoped keys (`<cloudId>:<placeId>`), stored selections and copied message links, so changing it would
strand data already on devices. `RELAY_CLOUD_ID` in `channelScope.ts` held the value, but about a hundred places wrote
the literal by hand — as a fallback (`cid || 'default'`), a test (`selectedCloudId === 'default'`) or a tile id.

A bare literal says nothing about what it means, and one reader took it for something else: desktop-web used
`'default'` as the selected place on the home cloud, so a cloud socket was sent `auth.switch '<uid>@default'` and the
server refused the site. The backend's own default site id is `'0000'`, a different thing with a similar name.

## Decision

1. **`'default'` is a cloud id only.** It names the relay cloud on the client. It is never a place id or a site id,
   and nothing sends it to the server as one.
2. **One definition.** `RELAY_CLOUD_ID` and `isRelayCloud(id)` live in `libs/core/data/model/src/channelScope.ts`.
   Apps take them from `@chatic/runtime-react`, core libraries from `@chatic/data-model`, `apps/cli` and
   `libs/agent-tools` from `@chatic/runtime`.
3. **The value does not change.** It stays `'default'`, so stored rows, keys and links keep working with no migration.
4. **A lint rule holds the line.** `@nx/workspace-relay-cloud-literal` reports a `'default'` that is compared with,
   defaulted onto, assigned to or passed as a value named like a cloud. Tests are exempt: asserting the stored value
   there checks the contract.

## Alternatives

- **Rename the value** (for example to `'relay'`). Every device's cache, every stored selection and every link already
  carries `'default'`; a rename needs a migration on each platform and a period of reading both.
- **`no-restricted-syntax` in the root ESLint config.** The config sets that rule's options per block, and a later
  block replaces an earlier one's list, so the ban would silently drop out of some files.
- **Ban every `'default'` literal.** Themes, font sizes, payment methods, notification sounds and router keys use the
  same word; a blanket ban would need dozens of exceptions.
- **Leave the literals and rely on review.** The desktop-web bug passed review because the literal looked deliberate.

## Consequences

- A new cloud-id `'default'` fails lint with a message naming `RELAY_CLOUD_ID` and `isRelayCloud`.
- The rule judges by name, so a cloud id held under a neutral name (`c.id`, `selectedId`) is not seen; those were
  converted by hand and remain a review question.
- `'default'` as a user id fallback (`uid || 'default'`) and as a channel scope fallback is a different sentinel and is
  untouched.
