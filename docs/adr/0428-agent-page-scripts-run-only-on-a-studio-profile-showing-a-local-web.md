# ADR-0428: Agent page scripts run only on a Studio profile showing a local web

> Status: Accepted · Decided: 2026-12-15 · Amends: [ADR-0426](./0426-agents-drive-studio-through-per-profile-page-scripts-and-a-closed-profile-stays-stopped.md) decision 2 (the 5 s `page_timeout`, which `page.eval` sets per call) · Builds on: ADR-0426 decisions 1 and 4, [ADR-0404](./0404-studio-controls-go-through-one-shell-state.md) · Scope: `apps/desktop-studio/`, `apps/cli/`

## Context

ADR-0426 gave agents fixed page actions (scroll, click, type, key, query) in a profile's DoU webview. Developing the web app in Studio also needs reading app state and calling code the fixed actions cannot reach: the current route, a store's value, a repository call, a timing. Today that means editing code or a person opening Web Inspector by hand, which an agent cannot do.

A script that runs in the page runs with everything the page holds: the native bridge, the signed-in account's vault tokens, storage and conversations. On a profile showing the deployed web, that is a real account, usually the person's own.

## Decision

1. **`page.eval { script, timeoutMs? }` runs an agent's script in one profile's page.** It reuses the page-script path of ADR-0426: the shell evaluates a script in `main:<id>` behind the `location.origin` check, and it answers through `page_reply` by request id. The script is an expression or an async function body. The answer is the returned value as JSON, at most 64 KB; a thrown error answers `script_failed` with its name, message and stack, and no answer within `timeoutMs` (default 5 s, at most 30 s) answers `page_timeout`.
2. **It needs a permission area of its own, `eval`, off by default.** Turning it on in the Studio permission table says the agent can read and change everything this profile's account and storage hold. An agent can turn it off, never on.
3. **It runs only on a profile whose page is a local web.** The shell accepts it only when the profile's current web origin is `localhost` or `127.0.0.1` (a local dev server, or a local folder served on `127.0.0.1`). Any other origin, the deployed web (prod, dev or desktop) included, is refused with `not_allowed` even with the area on, in every build, debug and the Dev build included.
4. **Claude asks before every call.** `dou connect claude` puts `page_eval` in Claude Code's `permissions.ask`, like `page_type` and `page_key`, and the MCP tool is annotated as acting on the world. Its whole answer is wrapped as untrusted text, since every string in it comes from the page.

## Alternatives

- **Allow it on every profile.** Hands an agent the real account's bridge and vault tokens on a profile showing the deployed web.
- **Also accept any non-deployed origin in a debug build.** A non-loopback origin is always a remote https host, and a deny-list of deployed hosts misses some (the desktop web); the exception adds nothing a local web needs.
- **Open it for the deployed dev web in the Dev build.** The dev web still signs in to real dev accounts that other people share, and a local web gives the same reach for development.
- **Turn on Web Inspector in release builds.** Only a person can use it, an agent cannot, and it opens every profile.
- **Put it under the `input` area.** `input` is for actions a person can do by hand; reading tokens and calling private code is a wider grant and gets its own switch.
- **Do not build it.** Debugging the local web keeps needing code edits to read state.

## Consequences

- An agent can read and drive a local web build of DoU in Studio without code changes, next to the person's own deployed-web profile, whose page stays out of reach.
- The gate guards the page, not the account. The vault belongs to the profile, so a profile signed in on the deployed web and then switched to a local web keeps that account, and `page_eval` reaches it there. The warning and the docs say to use a test profile; profiles carry their own stage since ADR-0427, so refusing a `prod`-stage profile, or one whose session was made under another origin, is the next step and is left as a follow-up.
- A profile's eligibility follows its current app source: the in-place source change of [ADR-0427](./0427-a-studio-profile-carries-its-own-stage-and-changes-its-web-source-in-place.md) retargets the bridge origin the gate reads, so switching to the deployed web refuses the next call.
- A script that never settles keeps running in the page after `page_timeout`; reloading the page stops it.
