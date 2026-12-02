# Release

`dou` reaches people as a signed macOS executable on GitHub releases, installed by a script ([ADR-0395](../../../../docs/adr/0395-the-cli-ships-first-as-a-signed-download-with-an-install-script.md)).

## Install and update

```sh
curl -fsSL https://github.com/lemoncloud-io/dou-app/releases/download/cli/install.sh | sh
```

The script installs into `~/.local/bin` (`DOU_INSTALL_DIR` changes it) and checks the archive against `SHA256SUMS` before touching anything. `DOU_RELEASE_TAG=cli-v0.1.0` installs a given version. `DOU_DOWNLOAD_BASE` points it at another folder of assets (`file://` works), which is how the script is tried before a release. Running it again updates in place; after an update, `dou start` restarts a running engine.

## Publishing a version

```sh
git tag cli-v0.2.0 <commit>
git push origin cli-v0.2.0
```

Tag a commit whose message has no `[skip ci]`. GitHub runs no workflow for a push whose commit carries it, a tag push included, and the bot's root version bump (`chore(release): bump root version … [skip ci]`) often sits at the tip of `develop`. Pick the merge commit below it (`git log --oneline -3 origin/develop`). If a tag already landed on such a commit, delete it (`git push origin :refs/tags/cli-vX`), move it (`git tag -f`) and push it again.

[`release-cli.yml`](../../../../.github/workflows/release-cli.yml) then:

1. builds `dou` with [`build-sidecar.mjs`](../../scripts/build-sidecar.mjs) on an Apple silicon and an Intel runner (`DOU_TARGET_TRIPLE` names the file, so no Rust toolchain is needed), baking the prod preset, the push config and the version (`DOU_VERSION`, shown by `dou --version`);
2. signs it with the Developer ID (hardened runtime, [`entitlements.plist`](../../release/entitlements.plist) for Node's JIT) and notarizes it, when the signing secrets are present;
3. fails if `dou --version` does not print the tag's version;
4. creates the release `cli-v<version>` and moves the rolling release `cli` to the same files, neither marked latest.

Running the workflow by hand builds and signs without publishing.

| Asset                     | What                                             |
| ------------------------- | ------------------------------------------------ |
| `dou-darwin-arm64.tar.gz` | `dou` for Apple silicon                          |
| `dou-darwin-x64.tar.gz`   | `dou` for Intel Macs                             |
| `install.sh`              | [`release/install.sh`](../../release/install.sh) |
| `SHA256SUMS`              | checksums of the three files above               |

The secrets are the ones the desktop and web prod builds already use: `WEB_PROD_*` for the preset, `FIREBASE_PROD_*` for push, `MAC_CSC_LINK` and `MAC_CSC_KEY_PASSWORD` for signing, `APPLE_API_*` for notarization.
