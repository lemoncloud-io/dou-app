# web, desktop-web, block-kit-builder

Canonical: [`scripts/web-release/README.md`](../../../../../scripts/web-release/README.md). The three apps deploy
the same way; `<app>` below is one of them.

## Status

```bash
git fetch origin develop 'refs/tags/<app>-dev-v*:refs/tags/<app>-dev-v*' 'refs/tags/<app>-prod-v*:refs/tags/<app>-prod-v*'
node scripts/web-release latest-tag --app <app> --env dev --merged origin/develop
node scripts/web-release latest-tag --app <app> --env prod
gh run list --workflow web-release.yml --limit 5
gh run list --workflow deploy-dev.yml --branch develop --limit 1
gh run list --workflow verify.yml --branch develop --event push --limit 1
```

Until `deploy-dev` loses its web jobs, every `develop` push still deploys all three apps to dev, so dev serves
the `develop` tip, not the last dev tag. Say which one dev shows; a check "on dev" before prod must be of the
tagged build, so redeploy the dev tag first when they differ (§ Redeploy).

## Baselines

The tag route needs a dev tag to count from. `web` and `desktop-web` have baselines (`web-*-v0.106.0`,
`desktop-web-*-v0.67.0`). `block-kit-builder` has none, and `web-cut` refuses it until one exists: tag
`block-kit-builder-dev-v<version in apps/block-kit-builder/package.json>` on a commit `develop` contains. On a
commit that has `web-release.yml`, that push is itself a dev deploy. It needs no prod baseline: the prod guard
passes when no prod release exists. `force-deploy` has no block-kit-builder input.

A baseline commit has no `web-release.yml`, so it can never be redeployed or rolled back to.

## Dev

```bash
gh workflow run web-cut.yml --ref develop -f app=<app> -f bump=auto
```

`web-cut` bumps the version, commits it to `develop` and pushes `<app>-dev-v<version>`; that tag push starts
the `web-release` run, which is the deploy to follow. `web-cut` skips, saying why in its run summary, when
nothing since the last dev tag touches the app, and only warns when `verify` on the tip failed, so check
`verify` first.

Propose `bump` from `version-update.js`, which also rewrites `apps/<app>/package.json`, so run it in a
throwaway worktree and remove that worktree afterwards:

```bash
git worktree add --detach "$TMPDIR/web-plan" origin/develop
(cd "$TMPDIR/web-plan" && node scripts/version-update.js --since <last dev tag> --bump auto --output "$TMPDIR/plan.json" <app>)
git worktree remove --force "$TMPDIR/web-plan"
```

`plan.json` holds `oldVersion`, `newVersion`, `level` and the `basis` commits.

## Prod

Only on the commit of the same-version dev tag whose dev deploy succeeded. Run the guard on the local tag
before pushing; a pushed tag cannot be taken back:

```bash
git tag -a <app>-prod-v<x.y.z> <app>-dev-v<x.y.z>^{} -m "<app> prod <x.y.z>"
node scripts/web-release guard --tag <app>-prod-v<x.y.z>
git push origin <app>-prod-v<x.y.z>
```

A guard failure: delete the local tag (`git tag -d`) and report why.

## Redeploy and roll back

```bash
gh workflow run web-release.yml --ref <app>-dev-v<x.y.z>
gh workflow run web-release.yml --ref <app>-prod-v<older> -f rollback=true
```

Only to a tag whose commit has `web-release.yml`. Back past that, revert on `develop` and cut a patch release.

A web prod change also changes what mobile and Studio prod show, since both load the deployed web.
