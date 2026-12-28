# ADR-0472: Each browser project runs its scenarios in six CI jobs

> Status: Accepted · Decided: 2026-12-28 · Implemented: `ci/e2e-six-shards`
> · Amends: [ADR-0300](./0300-web-e2e-runs-in-playwrights-image-one-job-per-browser.md) (jobs per browser) · Scope:
> `.github/workflows/verify.yml`, `apps/web-e2e/README.md`

## Context

A pull request waits for the slowest job of `verify.yml`, which is nearly always a web e2e job. With four jobs per
browser project the whole run took a median of 7.5 minutes (six runs, 7.0 to 8.1), and the slowest e2e job 6.7. The
other jobs were done after 5.2.

## Decision

**`webkit-ios` and `chromium-android` each run in six jobs instead of four.** The scenarios, the two Playwright
workers per job, zero retries and the unsharded `visual` job stay as they are.

The change had to pass four limits over five runs of one commit, or go back to four jobs:

| Measure                           | Limit     | Six jobs                            |
| --------------------------------- | --------- | ----------------------------------- |
| Median time of the whole run      | 7.0 min   | 6.7 min                             |
| Longest wait for a runner         | 1 min     | 0.6 min                             |
| E2e failures caused by the change | 0         | 0                                   |
| Scenarios per project             | unchanged | 352 and 356 passed, 8 and 4 skipped |

## Alternatives

- **More workers per job**: the scenarios would compete for the runner's CPU, and those that wait on time would fail.
- **More than six jobs**: the jobs outside e2e already take over 5 minutes, so the run would hardly get shorter.
- **Build the app once and hand it to the e2e jobs**: the build is about 26 seconds a job, less than waiting for a
  separate build job.

## Consequences

- A run uses more runner time, a median of 71.8 minutes against 62.5, because every job prepares and builds for itself.
- More jobs meet more runner trouble. Two of the five runs took 20.8 and 50.2 minutes because `actions/checkout` hung
  in one e2e job. It hung for over two minutes in 7 of 1,933 checkouts of recent runs, including runs with four jobs
  and jobs outside e2e, so the split does not cause it, but each added job is one more chance.
- One of the five runs failed, in the invite scenario X7. It enters the new code before the answer to Resend arrives,
  and the app clears the field when it does. The same scenario failed the same way with four jobs.
- The four-job runs were measured before a fix to an emoji sheet scenario; the six-job runs include it.
