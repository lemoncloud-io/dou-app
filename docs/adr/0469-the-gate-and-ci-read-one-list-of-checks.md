# ADR-0469: The gate and CI read one list of checks

> Status: Accepted · Decided: 2026-12-28 · Implemented: `ci/verify-one-check-list`
> · Builds on: [ADR-0386](./0386-the-verify-gate-runs-as-parallel-jobs.md) · Scope: `scripts/gate-checks.js`,
> `scripts/gate.js`, `.github/workflows/verify.yml`, `.github/workflows/desktop-studio.yml`

## Context

`yarn gate` and the `checks` job of `verify.yml` each kept their own list of document checks, script tests and
ratchets, so a new check had to be added twice. Two had drifted. The module boundary `eslint-disable` ratchet ran
in the local gate only, and the desktop bridge contract ran in CI only: in `verify.yml`, and again on macOS and
Windows in `desktop-studio.yml`, the only place its own tests ran.

## Decision

**`scripts/gate-checks.js` is the one list of checks and ratchets. `yarn gate` runs it locally, and the `checks` job
runs it through `node scripts/gate.js ci --only checks` and `--only ratchets`.**

- Both sides use the same names, so a check that fails in CI is found under that name locally.
- In CI a failing check does not stop the ones after it. The failed names go into the job summary and out as error
  annotations.
- Judging is unchanged. CI runs each ratchet from the checkout of the compare base, against that commit's baselines;
  a ratchet that commit does not know is judged by the tree under review. Without a judge the command fails instead
  of judging itself. CI never lowers or stages a baseline.
- "Baselines only go down" stays a step of its own in `verify.yml`, under the name the gate uses, because CI walks it
  merge by merge.
- The bridge contract and its tests joined the list and left `desktop-studio.yml`. They only compare names in source
  text; both runner systems gave the same result in the eight most recent runs before this change.

## Alternatives

- **Keep a workflow step per check and test that the two lists match**: every check is still written twice.
- **Generate the workflow from the list**: a generated file to keep in step, for the sake of one line per check in
  the job page. The summary table shows the same.

## Consequences

- The job page shows two steps instead of fifteen; the result of each check is in the job summary and in a log group.
- One edit could now drop a check everywhere. Script tests fail when a `scripts/check-*.js` or a ratchet in
  `scripts/ratchet/modes.json` is missing from the list, and CI still runs a ratchet that the compare base knows and
  the tree under review dropped.
