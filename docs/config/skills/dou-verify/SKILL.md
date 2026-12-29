---
name: dou-verify
description: >-
    Pick and run the right verification for a change in this repo, and produce an HTML verification report with
    screenshots and command output. Use as soon as code under apps/, libs/ or tools/ has changed and before saying it
    works, is done or is ready to commit; when asked to "check", "verify", "test this" or "does it work"; and
    when the Stop hook sends you back. Routes to dou-e2e, dou-chaos, dou-load, dou-property or a device check.
---

# dou-verify

A green unit suite is not the end. Choose by what the change touches, run it, and report what you saw.

| Method            | Choose when                                                                                        | How                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Gate (always)     | every change                                                                                       | `yarn gate`; [`references/unit-tests.md`](./references/unit-tests.md) for new logic |
| Web e2e (default) | a screen, flow, bridge request or app event changed                                                | [`dou-e2e`](../dou-e2e/SKILL.md)                                                    |
| Runtime check     | no scenario yet, or exploring, in DoU Studio; promote it to a scenario after                       | [`references/runtime-check.md`](./references/runtime-check.md)                      |
| Scenario book     | a screen of `apps/web` changed: update its file in `apps/web/scenarios/` in the same PR            | [`dou-scenario-run`](../dou-scenario-run/SKILL.md) with `--changed`                 |
| In-app shell      | scripted bridge and routing: virtual push tap, link, back, resume, virtual store                   | [`references/shell.md`](./references/shell.md)                                      |
| Chaos             | session, transport, sync, outbox, retry                                                            | [`dou-chaos`](../dou-chaos/SKILL.md)                                                |
| Load              | lists, caches, paging, rendering cost                                                              | [`dou-load`](../dou-load/SKILL.md)                                                  |
| Property          | state transitions, merging, ordering, parsing                                                      | [`dou-property`](../dou-property/SKILL.md)                                          |
| Device            | real store purchase, OS deep link entry, OS push, camera, keyboard, safe area, splash, native code | [`references/device.md`](./references/device.md)                                    |

- Pick the smallest set that would catch the change being wrong; docs- or comment-only changes need the gate alone. A hand check runs in DoU Studio, not a plain browser tab (none installed: offer the install); the virtual shell and a simulator only for their rows. Find and press elements by role and name, and move between screens by address, per [`references/locating.md`](./references/locating.md).
- Check the result against the plan page: its scope, its non-goals, and the methods it chose.
- Long runs (changed e2e specs, chaos, load) go to the `dou-verifier` agent, whose report you read, not its logs; the full e2e suite is CI's.
- A test written for a bug must fail without the fix: revert, watch it fail, restore, and say so. A flaky test is never skipped, slept or retried: find the cause, or delete it and record why (commit, module doc).

## The report

Publish `verify-report-<topic>.html` (the Stop hook looks for that name) per [`references/report.md`](./references/report.md),
linking the plan page; show it in the session, not from the PR. Nothing verifiable: the report says why and what to check.
