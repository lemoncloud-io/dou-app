# desktop-studio (DoU Studio)

Canonical: [`apps/desktop-studio/README.md` § Releases and install](../../../../../apps/desktop-studio/README.md#releases-and-install).
The app lives in `apps/desktop-studio` and its tags are `desktop-studio-<env>-v<x.y.z>`. Releases up to v0.2.0 were
tagged `dou-studio-<env>-v*`; those tags stay as history and no longer start a run.

## Status

```bash
for t in desktop-studio-dev-v desktop-studio-prod-v dou-studio-dev-v dou-studio-prod-v; do
  git fetch -q origin "refs/tags/$t*:refs/tags/$t*"
done
for e in dev prod; do   # highest version across the new and the old tag names
  git tag -l "desktop-studio-$e-v*" "dou-studio-$e-v*" | sed -E 's/^(.*)-v([0-9.]+)$/\2 \1-v\2/' | sort -V | tail -1
done
for f in desktop-studio-dev desktop-studio-prod dou-studio-dev dou-studio-prod; do   # the version installed apps update to
  echo "$f: $(curl -sL "https://github.com/lemoncloud-io/dou-app/releases/download/$f-updates/latest.json" | jq -r .version)"
done
gh run list --workflow build-desktop-studio.yml --limit 4
```

## Before the first release of a change

- Sign-in hand-off: when the change touches sign-in, desktop-web must be deployed to the stage first
  ([`web.md`](./web.md)); then check the hand-off page's open-the-app link per the runbook.
- Try the commit: `gh workflow run build-desktop-studio.yml --ref develop -f stage=<env>` builds the installers
  as run artifacts with no release.

## Release

Dev first, then prod on the same commit, each with a version higher than that stage's last one:

```bash
git tag desktop-studio-dev-v<x.y.z> "$c" && git push origin desktop-studio-dev-v<x.y.z>     # $c: common.md § Pick the commit
# after the dev release installs and updates on a Mac
git tag desktop-studio-prod-v<x.y.z> desktop-studio-dev-v<x.y.z>^{} && git push origin desktop-studio-prod-v<x.y.z>
```

The run builds a macOS arm64 `.dmg` (Apple silicon only) and a Windows installer, signs and notarizes the Mac build,
signs the updater archives, creates the release (a pre-release for dev) and uploads `latest.json` to both
update feeds: `desktop-studio-<env>-updates`, which builds from this route read, and the old
`dou-studio-<env>-updates`, which installed v0.1.0 and v0.2.0 apps read until they update. A release that already
exists stops the run. The release body starts with `<!-- desktop-studio-release status=success -->`.

A prod tag runs the prod guard (`node scripts/web-release guard --product desktop-studio --strict true`) before any build, and stops when the
same-version dev tag is missing or on another commit, the dev release lacks that success marker, or the version
is not above the highest `desktop-studio-prod-v*` release. Prod runs queue and never overlap. A manual run
(`gh workflow run build-desktop-studio.yml -f stage=<env>`) builds run artifacts only and never releases.

## Check

Download the `.dmg` from the release, install it, open it, and confirm an older install offers the update.

## Roll back

The updater never installs a lower version, so a rollback is a fix forward. With the person's yes, first stop
the spread by putting the previous release's feed back on both feeds:

```bash
gh release download <previous release tag> -p latest.json -D "$TMPDIR/feed"   # desktop-studio-<env>-v… or dou-studio-<env>-v…
for feed in desktop-studio-<env>-updates dou-studio-<env>-updates; do
  gh release upload "$feed" "$TMPDIR/feed/latest.json" --clobber
done
```

Then tag the last good commit, or the fix, with a higher version. The runbook allows deleting the bad release
and its tag once the feed no longer points at them; keep them unless the person asks, and never reuse the
version. Never delete the feed releases, old or new, or replace the updater key; installed apps would stop
updating.
