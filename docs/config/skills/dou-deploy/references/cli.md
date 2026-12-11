# cli (`dou`)

Canonical: [`apps/cli/docs/release/README.md`](../../../../../apps/cli/docs/release/README.md).

## Status

New tags are `cli-dev-v*` and `cli-prod-v*`; `cli-v*` (up to `cli-v0.3.0`) is the record before them. Read both
and report the highest version.

```bash
git fetch origin 'refs/tags/cli-dev-v*:refs/tags/cli-dev-v*' 'refs/tags/cli-prod-v*:refs/tags/cli-prod-v*' 'refs/tags/cli-v*:refs/tags/cli-v*'
git tag -l 'cli-dev-v*' --sort=-v:refname | head -3
git tag -l 'cli-prod-v*' --sort=-v:refname | head -3
git tag -l 'cli-v*' --sort=-v:refname | head -1                 # old names; compare versions by hand
gh release view cli --json name,assets -q '.name'           # what install.sh serves now
gh run list --workflow release-cli.yml --limit 3
git log --oneline <last prod tag>..origin/develop -- apps/cli libs
```

## Try before a release

`gh workflow run release-cli.yml --ref develop -f stage=dev` builds an internal `dou-dev-darwin-<arch>` that
also knows the dev service (`dou --dev`); it is never published, the files stay as run artifacts. `stage=prod`
builds the release build without publishing it.

## Release

A version goes out in two tags on one commit: dev, then prod. The version is the tag's; no commit bumps it.

```bash
git tag cli-dev-v<x.y.z> "$c"     # $c from common.md § Pick the commit
git push origin cli-dev-v<x.y.z>
```

The dev run builds with the dev preset beside the prod one, checks that `dou --dev` answers, and publishes the
pre-release `cli-dev-v<x.y.z>` with the same asset names as prod (`dou-darwin-<arch>.tar.gz`, `install.sh`,
`SHA256SUMS`). It does not touch the `cli` channel. To try it without replacing the person's own `dou`:

```bash
gh release download cli-dev-v<x.y.z> -p "dou-darwin-$(uname -m | sed 's/x86_64/x64/').tar.gz" -D "$TMPDIR/dou-check"
tar -xzf "$TMPDIR"/dou-check/*.tar.gz -C "$TMPDIR/dou-check" && "$TMPDIR"/dou-check/dou --version
```

Installing it in place is `curl -fsSL …/releases/download/cli-dev-v<x.y.z>/install.sh | DOU_RELEASE_TAG=cli-dev-v<x.y.z> sh`;
there is no rolling dev channel.

Once the dev run succeeded, tag the same commit for prod:

```bash
git tag cli-prod-v<x.y.z> "$c"
git push origin cli-prod-v<x.y.z>
```

The prod guard runs before any build and stops the run when `cli-dev-v<x.y.z>` is missing or on another
commit, when its release body lacks `<!-- release-cli status=success -->`, or when `<x.y.z>` is not higher
than the highest `cli-prod-v*` release (the same version is never run again). Then `release-cli` rebuilds with
the prod preset, signs and notarizes, checks `dou --version` and that `dou --dev` refuses, creates
`cli-prod-v<x.y.z>` and moves the rolling `cli` release that `install.sh` downloads from. Check it the same way
with `gh release download cli …`.

Updating the person's install (`install.sh`, then `dou start` for a running engine) is their call.

## Roll back

`cli` is a rolling release; never delete it. To point people at an older build, they run the install script
with `DOU_RELEASE_TAG=cli-prod-v<older>` (or `cli-v<older>` for versions before the environment tags). The
guard refuses a lower prod tag, so a broken release is fixed by the next patch version, dev then prod.

The plugin's skills call `dou` from the install script, so a CLI change they depend on ships here first.
Studio builds its own `dou` sidecar from the tagged commit and does not wait for a CLI release.
