# desktop-studio (DoU Studio)

Canonical: [`apps/desktop-studio/README.md` § Releases and install](../../../../../apps/desktop-studio/README.md#releases-and-install).
The app lives in `apps/desktop-studio` and its tags start with `dou-studio-`.

## Status

```bash
git fetch origin 'refs/tags/dou-studio-*:refs/tags/dou-studio-*'
git tag -l 'dou-studio-dev-v*' --sort=-v:refname | head -2
git tag -l 'dou-studio-prod-v*' --sort=-v:refname | head -2
for e in dev prod; do   # the version installed apps update to
  curl -sL "https://github.com/lemoncloud-io/dou-app/releases/download/dou-studio-$e-updates/latest.json" | jq -r .version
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
git tag dou-studio-dev-v<x.y.z> "$c" && git push origin dou-studio-dev-v<x.y.z>     # $c: common.md § Pick the commit
# after the dev release installs and updates on a Mac
git tag dou-studio-prod-v<x.y.z> dou-studio-dev-v<x.y.z>^{} && git push origin dou-studio-prod-v<x.y.z>
```

The run builds macOS arm64 and x64 `.dmg` files and a Windows installer, signs and notarizes the Mac builds,
signs the updater archives, creates the release (a pre-release for dev) and uploads `latest.json` to
`dou-studio-<env>-updates`. A release that already exists stops the run. Nothing checks yet that the prod tag
sits on the dev tag's commit: check it yourself before pushing.

## Check

Download the `.dmg` from the release, install it, open it, and confirm an older install offers the update.

## Roll back

The updater never installs a lower version, so a rollback is a fix forward. With the person's yes, first stop
the spread by putting the previous release's feed back:

```bash
gh release download dou-studio-<env>-v<previous> -p latest.json -D "$TMPDIR/feed"
gh release upload dou-studio-<env>-updates "$TMPDIR/feed/latest.json" --clobber
# first release of a stage, no previous feed:
gh release delete-asset dou-studio-<env>-updates latest.json
```

Then tag the last good commit, or the fix, with a higher version. The runbook allows deleting the bad release
and its tag once the feed no longer points at them; keep them unless the person asks, and never reuse the
version. Never delete the feed releases or replace the updater key; installed apps would stop updating.
