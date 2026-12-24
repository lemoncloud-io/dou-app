# Review

## What is reviewed

Everything not yet on `develop`: committed on this branch, staged, unstaged, untracked.

```bash
git fetch origin develop
git --no-pager diff --stat origin/develop
git --no-pager status --porcelain
```

## Gates

- `npx nx show projects --affected --base=origin/develop` names the projects; run lint, typecheck and test for
  those (`yarn gate` does it). A full `run-many` is not worth its wall-clock.
- Typecheck a lib with `tsc -b libs/<name>/tsconfig.json`; `tsc --noEmit` checks zero files there.
- Phantom type errors after a move or a dependency bump: `rm -rf` the stale `dist`/`out-tsc` and recheck.
- A new workspace lib dependency needs `nx sync`; CI's script tests fail on a project reference `nx sync:check`
  reports beyond the known gaps in `scripts/__tests__/hand-kept-lists.test.js`.
- `apps/web` test files are outside `web:typecheck`; typecheck them with `tsc -p` and a scratch build-info file.
- After integrating parallel work, run the gate again: pieces that each pass can fail together.
- Read the exclusions in `.github/workflows/verify.yml` every time. An affected project on that list is run by
  hand and the PR says "CI does not check this project", pass or fail.

## What the reviewer checks

| Check          | Against                                                                    |
| -------------- | -------------------------------------------------------------------------- |
| Architecture   | the touched modules' `README.md`/`docs/` and [Architecture](#architecture) |
| Structure      | [Structure](#structure): splits, wrappers and abstractions the change adds |
| Quality        | bugs, simpler ways, hidden side effects, missing tests for changed logic   |
| Docs, ADRs     | module docs current, ADR shaped and numbered, no working notes committed   |
| Public surface | English, no internal paths or private issue numbers, no secrets            |
| Branch name    | carries the domain noun of the work                                        |

### Architecture

Lint (`@nx/workspace-project-tags`) already rejects a dependency against the tag direction; do not repeat it. Check
where the new code sits, which lint cannot see. Cite the ADR or module doc a finding breaks.

| #   | Question                                                                                                                                                                                                                                        | From      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| A1  | Do the `layer:`, `platform:` and `formfactor:` tags of a new or moved project match its code? Does a temporary widening (for example `platform:any`) say why and when it ends?                                                                  | ADR-0377  |
| A2  | Did a platform implementation land inside an app? It belongs in the `libs/` family of its port (`host`, `storage`, `db`, `checkout`, `push`, `runtime/adapters`, `mini-app`, `design-system`)                                                   | ADR-0375  |
| A3  | Did React, the DOM, `@tanstack/*` or `zustand` reach the headless `@chatic/runtime`?                                                                                                                                                            | ADR-0376  |
| A4  | Is a hook added to `@chatic/runtime-react` used by two apps or more? Count the app folders under `apps/` that import it, this change included. A hook one app uses stays in that app                                                            | ADR-0378  |
| A5  | Is a new package, port or family needed, or would an existing family or port do the job?                                                                                                                                                        | ADR-0375  |
| A6  | When the change moves a boundary, did the touched modules' `README.md` and `docs/` move with it?                                                                                                                                                | AGENTS.md |
| A7  | Is each new file where [`docs/architecture/placement.md`](../../../../architecture/placement.md)'s first "yes" puts it? A new port, adapter or family package: is it in its family's README, and does its test run the family's contract suite? | placement |

### Structure

S1 to S5 look for a split that does not pay for itself; S6 looks the other way. Each finding gives the count it
rests on (call sites, implementations) from `git grep`; a finding without a count is unverified. S1 to S5 are
simplifications, not bugs, unless the extra layer blurs a boundary in A2 or A5.

| #   | Signal                                                                                   | Not a finding when                                                                                  |
| --- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| S1  | A function or component the change adds is called from one place and is only a few lines | its name explains a step, a test calls it directly, or it is public API                             |
| S2  | A wrapper that passes its arguments through or only renames                              | it is a port implementation or bridge handler at a boundary, or it narrows a type                   |
| S3  | A file that only re-exports                                                              | it is a module's public `index.ts`, or a compatibility re-export with its removal step written down |
| S4  | An interface, type, port or factory with one implementation                              | it is a port contract (ADR-0375), or a test double is the second implementation                     |
| S5  | A hook that only calls one other hook                                                    | it fixes query keys or options that several callers share                                           |
| S6  | A function or file the change grows that mixes concerns, or a helper that already exists | it was that size before and this change did not grow it                                             |

When a new file departs from the shape of an example in `AGENTS.md` § Copy these, not prose, name the example.

Diff-triggered questions: `node docs/config/skills/dou-ship/references/review-items.mjs` prints the `REVIEW.md`
items the diff fires, read from `origin/develop` so a PR cannot edit its own checklist. Each fired item is answered
with evidence or marked not applicable with the reason.

Rounds: one reviewer. Each new round gets the previous round's findings, what was applied, and any gate or test
failures since, so it checks the fixes instead of starting over.

Hand back one list in the session. A finding without a `file:line` is marked unverified. Do not commit a
review note as a file; what was applied goes in `Changes`, what was left alone goes in `To Reviewers`.
