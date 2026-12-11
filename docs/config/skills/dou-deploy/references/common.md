# Common steps

## Fetch what the origin has

Local `develop` can carry unpushed commits and stale tags. Read the origin, and fetch tags by prefix: some
rolling tags move, so a bare `git fetch --tags` can fail or clobber.

```bash
git fetch origin develop
git fetch origin 'refs/tags/<prefix>*:refs/tags/<prefix>*'
git tag -l '<prefix>*' --sort=-v:refname | head -3
gh release list --limit 20
```

Filter by the whole prefix up to `-v` (`web-dev-v`, `desktop-web-dev-v`, `cli-prod-v`): `desktop-web-` and the older
`desktop-dev` share their first letters with other prefixes, and the old `cli-v*` does not match the new CLI tags.

## Pick the commit

Tag a commit on `origin/develop` (or a release branch for a hotfix), never a local-only commit. GitHub starts no
workflow for a push whose commit message carries `[skip ci]`, a tag push included, and the bot's root version
bump at the tip of `develop` carries it:

```bash
c=$(git log --first-parent origin/develop --format='%H %s' | grep -v -m1 '\[skip ci\]' | cut -d' ' -f1)
```

No run under Actions a minute after a tag push means the tag sits on such a commit and started nothing. Only
then may it be deleted and set again: `git push origin :refs/tags/<tag> && git tag -d <tag>`.

## Follow a run

```bash
gh run list --workflow <file>.yml --limit 3
gh run watch <run-id> --exit-status
gh run view <run-id> --log-failed | tail -80
```

Runs of `release-cli` and `build-desktop-studio` take 10 to 35 minutes; run the watch in the background.

## Releases

Every release is created with `--latest=false`; `Latest` belongs to the Electron desktop app. A dev release is
a pre-release. Do not delete rolling releases (`cli`, `desktop-studio-<env>-updates`, `dou-studio-<env>-updates`, `desktop-dev`, `desktop-prod`): installers and installed
apps read them.
