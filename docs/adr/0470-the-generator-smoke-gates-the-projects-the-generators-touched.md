# ADR-0470: The generator smoke gates the projects the generators touched

> Status: Accepted · Decided: 2026-12-28 · Implemented: `ci/verify-one-check-list`
> · Builds on: [ADR-0299](./0299-the-verify-gate-checks-affected-projects-only.md) · Scope: `scripts/gate.js`,
> `.github/workflows/harness-smoke.yml`

## Context

`harness-smoke.yml` makes an example port and an example feature and gates them. The generators register both in
`tsconfig.base.json` and `tsconfig.json`, and a changed root file sends the gate to every project (ADR-0299). So the
job linted, typechecked and tested the whole workspace again, beside a `verify` run that had already done it, and took
13 to 22 minutes.

## Decision

**The job runs `yarn gate --base HEAD --touched`: lint and test cover the projects that hold a file the generators
wrote or edited, and typecheck covers those projects and everything that depends on them.**

- Typecheck keeps the dependents because a new port can break a project that only consumes the ports.
- The document and script checks still run in full, since the generators write documents too.
- The gate prints both project lists and the changed files that belong to no project.
- The rule for a plain `yarn gate` and for `verify.yml` is unchanged: a changed root file still means every project.
  A `--touched` run is never remembered as a full pass, so the commit hook does not reuse it.

## Consequences

- A test that breaks in a project the generators did not touch is no longer caught by this job. `verify` tests every
  project the pull request itself affects.
- `--touched` ignores root files on purpose. It fits only a caller that knows its root edits, as this job does.
