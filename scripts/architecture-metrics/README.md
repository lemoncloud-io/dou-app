# Architecture metrics

Counts that say how far the code is from the intended module structure. Each structural change quotes the values
before and after it, so a change that claims to tighten a boundary shows the number it moved.

```bash
yarn arch:metrics             # table, then one line of JSON with every value
yarn arch:metrics --details   # table, then every finding behind each value
yarn arch:metrics --json      # the full result as JSON, for CI or a PR body
```

It reads the working tree (tracked and untracked files that git does not ignore; A10 runs `jscpd` over it), so a value measured before a
commit already includes it. It is a measurement, not a gate: nothing fails when a value goes up.

## The metrics

Lower is better for all but A5.

| Id  | Counts                                                                                                                                                                                                                                              |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | `eslint-disable` lines for `@nx/enforce-module-boundaries` in code under `apps/` and `libs/`, counted by the boundary-disable ratchet. The value leaves test files out; `withTests` counts them too.                                                |
| A2  | `layer:*` tags some project carries that no `sourceTag` in `eslint.config.mjs` constrains. Every layer is constrained, so the floor is 0.                                                                                                           |
| A3  | Lines in `apps/*/src/**/features/**` (not tests) that call a platform API directly (`navigator.clipboard`, `navigator.share`, `window.open(`, …), plus files there importing `@chatic/bridge-client`, counted by the platform API ratchet.          |
| A4  | Imports inside `libs/contracts/ports/src` of a package outside the repo, or of a project tagged as an adapter, bridge, UI, runtime, binding, app or feature, or with a platform other than `platform:any`.                                          |
| A5  | Ports of `RuntimePorts` whose implementation family holds a `*.contract.test.*` file. Higher is better.                                                                                                                                             |
| A6  | Feature folders that `apps/web` and `apps/desktop-web` both have.                                                                                                                                                                                   |
| A7  | Hand-kept lists that no test or check reads: workflow path filters, the `paths` globs in `REVIEW.md` (with the globs that match no file), the storage regex copied into Jest configs, tsconfig references.                                          |
| A8  | Markdown mentions, outside `docs/adr/` and changelogs, of a top-level `apps/<x>` or `libs/<x>` folder that does not exist (a move inside a folder that still exists is not seen), or of an `@chatic/<name>` that no package or path alias declares. |
| A9  | Module-level `let` in non-test code under `libs/runtime/core/src`.                                                                                                                                                                                  |
| A10 | Lines `jscpd` finds in clones with one side in `apps/web/src` and the other in `apps/desktop-web/src` (not tests), counted by the web ↔ desktop-web duplication ratchet; `parts` gives the clone count.                                            |

A8 skips a line, or the line after one, whose prose outside code spans speaks of history (`was`, `until`, `renamed`, `does not exist`, …), so
a sentence recording a rename is not counted as a stale reference.

## Changing a metric

Every definition lives in [`metrics.js`](./metrics.js), one entry per id; the CLI in [`index.js`](./index.js) only
reads the working tree and prints. A change to a definition changes the baseline too: measure the base branch with
the new definition and quote both numbers. The tests are in
[`scripts/__tests__/architecture-metrics.test.js`](../__tests__/architecture-metrics.test.js).
