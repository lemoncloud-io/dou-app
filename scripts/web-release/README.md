# Web release

`web`, `desktop-web` and `block-kit-builder` deploy by pushing an environment tag:

| Tag                   | Deploys                                                           |
| --------------------- | ----------------------------------------------------------------- |
| `<app>-dev-v<x.y.z>`  | the tagged commit, built with the dev values, to the dev server   |
| `<app>-prod-v<x.y.z>` | the same commit, rebuilt with the prod values, to the prod server |

A prod tag goes only on the commit of the same-version dev tag, and only after that dev deploy succeeded.
Pushing a tag is the deploy, so a tag is never moved, deleted or pushed again.

## Workflows

- **`web-cut`** cuts a dev release from the tip of `develop`. It bumps the app version with
  `scripts/version-update.js --since <last dev tag>`, commits the bump to `develop` (no `[skip ci]`: a tag on a
  skip-ci commit wakes no workflow) and pushes the commit and an annotated `<app>-dev-v<version>` tag together.
  Inputs: `app`, and `bump` (`auto` follows the commit types). It skips, with the reason in the run summary
  only, when no commit since the last dev tag touches the app. The first tag-driven dev and prod deploys of
  `web` passed, so the weekday schedule (`0 1,5,8 * * 1-5`, 10:00 · 14:00 · 17:00 KST) is on for `web`; the
  other apps are cut by hand until their own first tag deploy. A scheduled run also skips when `verify` on the
  tip of `develop` has not succeeded. Runs for one app queue behind each other (`web-cut-<app>`).
- **`web-release`** runs on those tags. It reads app, environment and version from the tag, runs the prod
  guard for a prod tag, builds and deploys with `yarn <app>:deploy:<env>` (the `scripts/deploy-*.sh` scripts),
  keeps the source maps as an artifact, creates or updates the tag's GitHub release and posts a card to the
  DoU channel. Runs for one app and environment queue behind each other (`web-release-<app>-<env>`); the prod
  job runs in the `web-prod` Environment.

The last dev tag is the highest one `develop` contains. The new version counts up from the higher of the app's
`package.json` and its highest dev tag anywhere, so a hotfix tag on a release branch is never cut again.

GitHub keeps only one waiting run per concurrency group: a third run cancels the one waiting. A cancelled
deploy gets a "cancelled" card and no release row; redeploy it with `--ref <tag>`. A `develop` push no longer
deploys `web`; `deploy-dev` still deploys `desktop-web` and `block-kit-builder` to dev, in the same
`web-release-<app>-dev` group.

## Redeploy and rollback

The run ref is the target tag; there is no tag input.

```bash
gh workflow run web-release --ref web-dev-v0.106.0                    # redeploy (cache retry, failed dev deploy)
gh workflow run web-release --ref web-prod-v0.105.0 -f rollback=true  # go back to an older prod
```

A run on a branch ref stops at the first step. The workflow file runs from the tag's commit, so a fix to this
workflow does not reach an older tag, and a tag on a commit without this workflow cannot be redeployed: cut a
patch release instead.

## Prod guard

A prod tag stops before the build when:

- the same-version dev tag does not exist;
- the two tags point at different commits;
- the dev release is missing, or records its last deploy as anything but `success`;
- the version is lower than the highest prod release of the app, unless the run is a `rollback`.

## Releases

One GitHub release per tag, always created and edited with `--latest=false` (`Latest` belongs to the desktop
app). A dev release is a pre-release. A prod release becomes a full release once a deploy of it succeeds, and
stays one after that. The body starts with a status marker and a table with one row per deploy (time, kind,
actor, run, commit, status); a redeploy or rollback adds a row and updates the marker, which is what the
guard reads. The notes list the commits since the previous tag of the same app and environment that touch
the app's deploy paths — the same commits `version-update.js` counts for the bump.

## Which commits count

A commit counts for an app when it changes one of the app's deploy paths (`apps/<app>/src`, its build config,
`libs/**`, `assets/**`; the list is in `apps.js`). The bump level is `minor` when a counted commit is a `feat`
with no scope or the app's scope, `major` for a breaking change with that scope, `patch` otherwise.

## Other products

Products released by their own workflow with the same `<product>-<env>-v<x.y.z>` tags reuse the prod guard
through `product-resolve` and `product-guard`. `--product` names the tag prefix and `--marker` the source of the
`<!-- <marker> status=<status> -->` line the product's dev release body carries. The guard is the one above
with two differences: there is no rollback, and a version equal to the current prod release also stops.
`build-desktop-studio` uses it with `--product desktop-studio --marker desktop-studio-release`.

## Commands

```bash
node scripts/web-release resolve --ref refs/tags/web-dev-v0.106.0
node scripts/web-release latest-tag --app web --env dev
node scripts/web-release guard --tag web-prod-v0.106.0 [--rollback true]
node scripts/web-release product-resolve --product desktop-studio --tag desktop-studio-prod-v0.3.0
node scripts/web-release product-guard --product desktop-studio --marker desktop-studio-release --tag desktop-studio-prod-v0.3.0
node scripts/version-update.js --since web-dev-v0.105.0 --bump auto --output plan.json web
```

Tests: `npx jest --config scripts/jest.config.js scripts/__tests__/web-release`.
