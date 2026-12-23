# ADR-0452: Pull request screenshots share one evidence branch

> Status: Accepted · Decided: 2026-12-23 · Implemented: `ci/pr-evidence-images`
> · Scope: `apps/web-e2e/scripts/pr-verification.mjs`, `docs/config/skills/dou-ship/references/pr-assets.mjs`,
> `.github/workflows/{verify,pr-assets-cleanup,revert-ratchet}.yml`, `scripts/revert-ratchet`
> · Replaces: the branch sentences of [ADR-0370](./0370-web-e2e-runs-chaos-in-ci-load-locally-and-visual-regression-as-a-signal.md) § 5
> ("to the pull request's own `pr-assets/pr-<n>` branch", "deleted when the pull request closes") and of
> [ADR-0369](./0369-agent-gates-start-in-observe-and-escalate-to-a-person.md) item 9. The rest of both stands.

## Context

Each pull request pushed its screenshots to an orphan branch of its own, `pr-assets/pr-<n>`. A merged pull
request keeps its images, because its body and comment go on linking them, so the branches only grew: 175 of
about 200 remote branches were screenshots, 24 MB in all.

The workflow that deleted the branch of an abandoned pull request, and the one that opens an issue for a
merged revert, both ran on `pull_request_target`. GitHub now blocks that event on public repositories by
default, so since the start of December both ended in `startup_failure` every time.

## Decision

1. **One orphan branch, `pr-evidence`, one folder per pull request, `pr-<n>/`.** CI and `pr-assets.mjs` write
   through one function, and each changes only its own files in its own folder. The name is not `pr-assets`:
   git cannot hold a branch of that name while any `pr-assets/*` branch exists.
2. **A push is a fast-forward on the tip just fetched, never forced.** The fetch leaves the images out. A push
   that loses the race starts again from the new tip, up to 12 times, then fails. With eight pull requests
   publishing at once into a copy of today's images, the slowest needed seven tries and none was lost.
3. **A merged pull request's folder stays, with no time limit.** A daily job removes the folders of pull
   requests closed without merging. A folder whose pull request is open, or whose state could not be read, stays.
4. **Neither workflow uses `pull_request_target`.** The cleanup runs on a schedule and by hand, the revert issue
   on the push to `develop`. Both run only code from `develop`.

## Alternatives

- **Allow `pull_request_target` in the organization's Actions policy.** It would restore both workflows with no
  code, and reopen for every workflow the event GitHub closed because it hands a write token to a run that a
  stranger's pull request starts.
- **Squash the branch's history to keep it small.** That needs a force push, which can drop images another pull
  request pushed a moment earlier.
- **Delete a merged pull request's images after some months.** The number of branches no longer grows with them,
  and 24 MB is not worth broken images in old pull requests.
- **Write through the GitHub contents API.** Not needed: fetching without the images takes 32 KB instead of 24 MB.

## Consequences

- The remote gains no branch per pull request. The existing `pr-assets/pr-*` branches are not touched by this
  change; their images and links move in a separate step.
- Replaced and removed images stay in the branch's history, so the repository grows slowly.
- An abandoned pull request's images live up to a day longer than before.
- A pull request's results job now fails if it loses the race 12 times; running it again is enough.
- GitHub can switch a schedule off in a repository with no activity for a long time.
