# Release

`dou` reaches people as a signed macOS executable on GitHub releases, installed by a script ([ADR-0395](../../../../docs/adr/0395-the-cli-ships-first-as-a-signed-download-with-an-install-script.md)).

## Install and update

```sh
curl -fsSL https://github.com/lemoncloud-io/dou-app/releases/download/cli/install.sh | sh
```

The script installs into `~/.local/bin` (`DOU_INSTALL_DIR` changes it) and checks the archive against `SHA256SUMS` before touching anything. `DOU_RELEASE_TAG=cli-prod-v0.4.0` installs a given version (older versions: `cli-v0.3.0`), and `DOU_RELEASE_TAG=cli-dev-v0.4.0` installs a dev build. `DOU_DOWNLOAD_BASE` points it at another folder of assets (`file://` works), which is how the script is tried before a release. Running it again updates in place; after an update, `dou start` restarts a running engine.

## Publishing a version

A version goes out in two tags on one commit: first dev, then prod.

```sh
git tag cli-dev-v0.4.0 <commit>
git push origin cli-dev-v0.4.0
# after that run succeeded:
git tag cli-prod-v0.4.0 <commit>
git push origin cli-prod-v0.4.0
```

Tag a commit whose message has no `[skip ci]`. GitHub runs no workflow for a push whose commit carries it, a tag push included, and the bot's root version bump (`chore(release): bump root version … [skip ci]`) often sits at the tip of `develop`. Pick the merge commit below it (`git log --oneline -3 origin/develop`). If a tag already landed on such a commit and started no run, delete it (`git push origin :refs/tags/<tag>`) and set it again. A tag that started a run is never moved.

[`release-cli.yml`](../../../../.github/workflows/release-cli.yml) reads the stage and version from the tag, then:

1. for a prod tag, runs the prod guard before any build ([`scripts/web-release`](../../../../scripts/web-release/README.md#other-products)): it stops unless `cli-dev-v<version>` exists on the same commit, its release body carries `<!-- release-cli status=success -->`, and the version is higher than the highest `cli-prod-v*` release; prod runs queue one at a time;
2. builds `dou` with [`build-sidecar.mjs`](../../scripts/build-sidecar.mjs) on an Apple silicon and an Intel runner (`DOU_TARGET_TRIPLE` names the file, so no Rust toolchain is needed), baking the presets, the push config and the version (`DOU_VERSION`, shown by `dou --version`). A prod tag bakes the prod preset only; a dev tag adds the dev preset and takes push from `FIREBASE_DEV_*` (`io.chatic.dou.dev`). The prod tag rebuilds instead of reusing the dev build, because the presets are baked in;
3. signs it with the Developer ID (hardened runtime, [`entitlements.plist`](../../release/entitlements.plist) for Node's JIT) and notarizes it, when the signing secrets are present;
4. fails if `dou --version` does not print the tag's version, or if `dou --dev` does not match the stage: a prod build refuses it ([ADR-0389](../../../../docs/adr/0389-the-cli-bakes-public-endpoints-and-public-builds-know-only-prod.md)), a dev build accepts it;
5. creates the release of the tag with the assets below and the success marker, never marked latest: a dev tag as a pre-release `DoU CLI v<version> (dev)`, a prod tag as `DoU CLI v<version>`;
6. for a prod tag only, moves the rolling release `cli` that `install.sh` downloads to the same files. A dev tag never touches it: both stages use the same asset names.

Dev and prod releases carry the same asset names, so `install.sh` installs either; the tag tells them apart, and an installed build answers `dou --dev` only when it is a dev build.

Running the workflow by hand builds and signs without publishing; the files stay as run artifacts. Its `stage` input picks the build:

- **`prod`** (default): the same build as a release, named `dou-darwin-<arch>`.
- **`dev`**: the dev build, named `dou-dev-darwin-<arch>` so it never passes for a release build. Team members download it from the run's artifacts.

| Asset                     | What                                             |
| ------------------------- | ------------------------------------------------ |
| `dou-darwin-arm64.tar.gz` | `dou` for Apple silicon                          |
| `dou-darwin-x64.tar.gz`   | `dou` for Intel Macs                             |
| `install.sh`              | [`release/install.sh`](../../release/install.sh) |
| `SHA256SUMS`              | checksums of the three files above               |

The secrets are the ones the desktop and web prod builds already use: `WEB_PROD_*` for the preset, `FIREBASE_PROD_*` for push (a dev build also reads `WEB_DEV_*` and `FIREBASE_DEV_*`), `MAC_CSC_LINK` and `MAC_CSC_KEY_PASSWORD` for signing, `APPLE_API_*` for notarization.
