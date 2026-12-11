# mobile

Canonical: [`apps/mobile/docs/release/deploy.md`](../../../../../apps/mobile/docs/release/deploy.md). Builds and
uploads run on the deploying person's Mac only; GitHub writes the release and the card afterwards.

## Before anything

The run needs the deploy keys and `.env` in `apps/mobile/fastlane/` and the keystore in
`apps/mobile/android/app/` (deploy.md § Keys), fastlane, and a UTF-8 locale for CocoaPods:

```bash
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
```

The tree must be clean. Keys missing on this Mac: stop and
tell the person which files; never ask for their contents in the chat.

## Status and plan

```bash
git fetch origin 'refs/tags/mobile-v*:refs/tags/mobile-v*'
yarn mobile:release status
yarn mobile:release plan --json                              # dev: version, bump and why, build number, team notes
yarn mobile:release plan --env prod --tag mobile-v<x.y.z>-<n>  # prod: every PR since the last prod release
```

Show the proposed bump with its reasons, and write the store notes: English, 1–500 characters, about what a
tester sees. Prod notes are written anew for the whole prod range. Write notes outside the tree (an untracked
file fails the clean-tree preflight) and check them with `yarn mobile:release check-notes "$TMPDIR/store-notes.txt"`.

## Dev

```bash
yarn mobile:release dev all --notes-file "$TMPDIR/store-notes.txt" --dry-run
yarn mobile:release dev all --notes-file "$TMPDIR/store-notes.txt"
```

The run reads the store build numbers, uploads iOS then Android, tags `mobile-v<version>-<build>` and starts
`mobile-release-finish` (release, card, PR comments). iOS waits for TestFlight
processing, so a run takes long: run it in the background and follow its output.

## Prod

Only a build the dev app already has, after the person checked it there:

```bash
git switch --detach mobile-v<x.y.z>-<n>
yarn mobile:release prod all --tag mobile-v<x.y.z>-<n> --notes-file "$TMPDIR/prod-notes.txt" --dry-run
yarn mobile:release prod all --tag mobile-v<x.y.z>-<n> --notes-file "$TMPDIR/prod-notes.txt"
```

It creates or checks `release/mobile-<major>.<minor>` and uploads to TestFlight and the Play internal track.
Submitting for review and releasing stay in App Store Connect and Play Console; `--submit` is refused.

## When a step failed

- Upload succeeded, finish failed: rerun only `yarn mobile:release finish <tag>` (prod, the first time:
  `finish <tag> --env prod --results ios=uploaded,android=uploaded`). Never rerun `dev`: it takes a new build.
- A platform recorded `failed` or `skipped`: `dev --tag <tag>`, or `prod <platform> --tag <tag>` for prod.
  Never upload again a platform recorded `uploaded` or `incomplete`.

## Hotfix

Merge the fix into `develop`, cherry-pick it onto `release/mobile-<major>.<minor>`, push the branch, then
`yarn mobile:release dev` on that branch (always a patch) and `prod` with its tag after checking it.

`dev` refuses any branch but `develop` or a release branch, so it runs in the checkout that holds the keys,
on `develop` at `origin/develop`, not in a worktree on another branch. Switch that checkout back to `develop`
after a detached prod run.
