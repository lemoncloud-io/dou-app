# ADR-0471: A CI job skips yarn when nothing an install reads has changed

> Status: Accepted · Decided: 2026-12-28 · Implemented: `ci/lighter-install-cache`
> · Amends: [ADR-0386](./0386-the-verify-gate-runs-as-parallel-jobs.md) (what the cache holds) · Scope:
> `.github/actions/setup-workspace/`, `.github/workflows/verify.yml`, `.github/workflows/cli-windows.yml`

## Context

Every job of `verify.yml` restored one 2.6 GB cache that held both the yarn cache folder and `node_modules`, so
each package was in it twice, and then ran `yarn install --offline` to link the workspaces. That took a median of 67
seconds a job (405 jobs), most of it unpacking. Dropping only the yarn cache folder does not work: some
dependencies of `apps/mobile` are not hoisted, so yarn runs a full install step and looks up every package in the
folder that is no longer there. The e2e jobs kept a second copy of the cache for the Playwright image.

## Decision

**The cache holds the `node_modules` of the root and of every workspace, and its key covers everything an install
reads. When the key matches, yarn does not run. When it does not, `yarn install --frozen-lockfile` runs in full.**

- `install-key.js` hashes the platform, the architecture, the action itself, `.nvmrc`, `yarn.lock`,
  every workspace's place and `package.json`, `.npmrc` and `.yarnrc` files, patch files, and the files that an install
  script names in its command.
- Going from one plain `x.y.z` version to another does not change the key, because release bumps are frequent and yarn
  links the workspace the same way. A missing or prerelease version counts, since yarn then skips the workspace or
  does not match it with `*`, and so does the version of a workspace that another one asks for by any other range.
- There are no fallback keys: a near match would be a tree nobody installed.
- The e2e containers use the same cache. The runner is Ubuntu 26.04 and the Playwright image is 24.04, but an install
  writes the same files in both, because native packages arrive prebuilt. A key with the glibc version in it would keep
  the two apart for nothing.
- Only a develop push or a manual run saves the cache, as before.
- Windows keeps the yarn cache folder. `cli-windows.yml` now shares the key of `desktop-studio.yml` instead of saving
  2 GB for every pull request.

## Alternatives

- **Keep the yarn cache folder and leave out `node_modules`**: each job would link the whole tree again.
- **Hash whole `package.json` files**: simpler, but every release bump would make all jobs install in full.

## Consequences

- In a trial on the runners, a restored job was ready in a median of 18 seconds (16 jobs, 16 to 22), from a 0.5 GB
  cache. The restored tree matched a fresh install in all 135,384 files and links, and all eight e2e shards passed on it.
- A pull request that changes a dependency installs in every job from the registry: 92 to 114 seconds in the trial.
- A package that compiles on the runner during install could ask for a newer glibc than the Playwright image has. The
  e2e jobs would then fail when they load it, and the image would need a cache of its own again.
- A new input to an install has to be added to `install-key.js`. A file that an install script reaches through another
  command is not found: the root postinstall runs `yarn mobile:pod`, but only on macOS, where no job uses this action.
- The deploy workflows keep their own `yarn` cache, which `verify.yml` no longer saves for them. A tag cannot
  read a cache that another tag saved, so after a `yarn.lock` change every release tag installs in full until a
  `deploy-dev` run on develop has saved the new entry.
