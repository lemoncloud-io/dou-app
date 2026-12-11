# cli (`dou`)

Canonical: [`apps/cli/docs/release/README.md`](../../../../../apps/cli/docs/release/README.md).

## Status

```bash
git fetch origin 'refs/tags/cli-v*:refs/tags/cli-v*'
git tag -l 'cli-v*' --sort=-v:refname | head -3
gh release view cli --json name,assets -q '.name'           # what install.sh serves now
gh run list --workflow release-cli.yml --limit 3
git log --oneline <last cli tag>..origin/develop -- apps/cli libs
```

## Try before a release

`gh workflow run release-cli.yml --ref develop -f stage=dev` builds an internal `dou-dev-darwin-<arch>` that
also knows the dev service (`dou --dev`); it is never published, the files stay as run artifacts. `stage=prod`
builds the release build without publishing it.

## Release

A tag is a prod release: there is no dev tag for the CLI yet.

```bash
git tag cli-v<x.y.z> "$c"     # $c from common.md § Pick the commit
git push origin cli-v<x.y.z>
```

`release-cli` builds on Apple silicon and Intel, signs and notarizes, checks `dou --version` prints the tag's
version and that `dou --dev` refuses, then creates `cli-v<x.y.z>` and moves the rolling `cli` release that
`install.sh` downloads from. Check afterwards without replacing the person's own `dou`:

```bash
gh release download cli -p "dou-darwin-$(uname -m | sed 's/x86_64/x64/').tar.gz" -D "$TMPDIR/dou-check"
tar -xzf "$TMPDIR"/dou-check/*.tar.gz -C "$TMPDIR/dou-check" && "$TMPDIR"/dou-check/dou --version
```

Updating the person's install (`install.sh`, then `dou start` for a running engine) is their call.

## Roll back

`cli` is a rolling release; never delete it. To point people at an older build, they run the install script
with `DOU_RELEASE_TAG=cli-v<older>`. A broken release is fixed by the next patch tag.

The plugin's skills call `dou` from the install script, so a CLI change they depend on ships here first.
Studio builds its own `dou` sidecar from the tagged commit and does not wait for a CLI release.
