# release

How a public installer is built, signed and published, and how an installed app finds its next version. The decisions behind it: public builds know only prod (ADR-0389), and the signed app installer is the first public package (ADR-0393).

## Starting a release

`.github/workflows/release-desktop-tauri.yml` runs on either:

- **Actions → release-desktop-tauri → Run workflow** with `stage` (`prod` or `dev`) and `version` (`MAJOR.MINOR.PATCH`). The release tag is created on the commit the run is started from.
- **A pushed tag**: `tauri-v<version>` releases prod, `tauri-dev-v<version>` releases dev, from the tagged commit.

The version is plain `MAJOR.MINOR.PATCH` because the updater compares it as semver and the Windows installer refuses suffixes. Prod and dev count separately (they are different apps with different feeds); each must be higher than that stage's last release, or the updater ignores it.

| Stage  | Tag                | GitHub release                                              | Feed release      | Endpoint presets baked |
| ------ | ------------------ | ----------------------------------------------------------- | ----------------- | ---------------------- |
| `prod` | `tauri-v1.2.3`     | normal, not marked latest (the Electron desktop keeps that) | `tauri-feed-prod` | prod only              |
| `dev`  | `tauri-dev-v1.2.3` | pre-release                                                 | `tauri-feed-dev`  | prod and dev           |

## Jobs

1. **preflight** works out stage, version and tag, refuses a version whose release or tag already exists, and checks every secret below. A missing one fails the run before any runner builds, with one `missing repository secret` error per name.
2. **build** calls `build-desktop-tauri.yml` with `release: true` on `macos-latest` (Apple silicon) and `windows-latest`. Besides what a normal build does, it
    - writes the preset secrets to files under the runner's temp folder and names them in `DOU_PRESET_PROD_ENV_FILE` / `DOU_PRESET_DEV_ENV_FILE` for the sidecar bundle step, then deletes them;
    - on macOS imports the Developer ID certificate into a throwaway keychain and passes its identity and the App Store Connect API key to `cargo tauri build`, which signs every binary in the app (the `dou` and `dou-mcp` sidecars included) with the hardened runtime, notarises the app and staples the ticket;
    - adds a generated `--config` holding the version, `bundle.createUpdaterArtifacts` and the signing identity, and bakes `DOU_UPDATE_FEED`, `DOU_UPDATE_PUBKEY` and `DOU_BUILD_NUMBER` (the run number);
    - checks the app with `codesign --verify --deep --strict`, `stapler validate` and `spctl --assess`, and the app inside the `.dmg` with `stapler validate`;
    - renames the files with `scripts/release-files.mjs collect` and uploads them with one `updater-<platform>.json` holding the updater signature.
3. **publish** writes `latest.json` from those files (`release-files.mjs feed`, which fails unless both `darwin-aarch64` and `windows-x86_64` are present), creates the versioned release with the installers, the updater files and `latest.json`, then uploads `latest.json` to the stage's feed release, creating it the first time. The feed moves last, so an installed app never sees a version whose files are not up yet.

The Windows installer is not code-signed: SmartScreen warns once (see the install steps in the app README). Intel Macs have no build yet; the `.dmg` is Apple silicon only.

## Release files

| File                                         | What it is                                                   |
| -------------------------------------------- | ------------------------------------------------------------ |
| `DoU_<v>_macos-aarch64.dmg`                  | the installer people download                                |
| `DoU_<v>_macos-aarch64.app.tar.gz` (+`.sig`) | what the macOS updater downloads, and its minisign signature |
| `DoU_<v>_windows-x64-setup.exe` (+`.sig`)    | the installer, also what the Windows updater runs            |
| `latest.json`                                | the feed for this version                                    |

A dev release names them `DoU-Dev_…`. The names do not follow `productName`.

## Update feed

A release build bakes `DOU_UPDATE_FEED=https://github.com/<owner>/<repo>/releases/download/tauri-feed-<stage>/latest.json`. That URL never changes; each release replaces the one `latest.json` asset of the feed release, whose URLs point at the versioned release. The repository's "latest release" is the Electron desktop's, which is why the feed has its own tag. The shell checks the feed every 30 minutes ([shell](../shell/README.md#updater-and-build-values)) and verifies a download against `DOU_UPDATE_PUBKEY` before installing it.

To roll back, upload an older release's `latest.json` to the feed release: apps already on the newer version ignore it (the updater only moves up), new installs and older apps stop at it.

## Repository secrets

| Secret                                                                               | What it holds                                                                                                                    |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `MAC_CSC_LINK`                                                                       | the "Developer ID Application" certificate with its private key, as a base64 `.p12` (shared with the Electron desktop build)     |
| `MAC_CSC_KEY_PASSWORD`                                                               | the `.p12` password                                                                                                              |
| `APPLE_API_KEY`                                                                      | the App Store Connect API key (`AuthKey_<id>.p8`) as base64, used to notarise                                                    |
| `APPLE_API_KEY_ID`                                                                   | that key's id                                                                                                                    |
| `APPLE_API_ISSUER`                                                                   | the issuer id of the App Store Connect team                                                                                      |
| `TAURI_SIGNING_PRIVATE_KEY`                                                          | the release updater key: the content of the private key file `cargo tauri signer generate` writes                                |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`                                                 | its password (generate the key with one)                                                                                         |
| `TAURI_UPDATER_PUBKEY`                                                               | the content of the matching `.pub` file; baked as `DOU_UPDATE_PUBKEY`                                                            |
| `DOU_PRESET_PROD_ENV`                                                                | an env file with the prod `VITE_*` endpoints the cli preset keeps; every release bakes it                                        |
| `DOU_PRESET_DEV_ENV`                                                                 | the same for dev; only dev releases bake it, and only dev releases require it                                                    |
| `FIREBASE_<STAGE>_API_KEY`, `_PROJECT_ID`, `_MESSAGING_SENDER_ID`, `_ANDROID_APP_ID` | the FCM values the sidecar is built with (already set for the Electron build); required for a release so the app receives pushes |

The first five already exist if the Electron desktop's signed build works. The preset files are read through an allow-list, so a key outside it (a debug code, for example) never reaches the build; keep them to endpoints anyway. A build that is not a release (a pull request, or a manual `build-desktop-tauri` run) never reads the signing or updater secrets; a pull request reads no presets either, since its run artifacts are public.

### The release updater key

Generate it once, on a trusted machine, and keep the private file and its password in the team's secret store as well as in the repository secrets:

```sh
cargo tauri signer generate -w dou-release.key
```

Losing it, or replacing it, strands every installed app: an app accepts only updates signed by the key it was built with, so people would have to download the next version by hand. Changing it is a release of its own: ship a version built with the new public key, signed with the old one, then switch the private key.

For a local updater run (see the app README) generate a separate key; never use the release key outside CI.
