# desktop-tauri

The Tauri shell that shows `apps/web` on macOS and Windows. Why it loads the deployed web and answers the bridge from Rust is in [ADR-0384](../../docs/adr/0384-the-tauri-shell-loads-the-deployed-web-and-answers-the-bridge-from-rust.md). The Electron desktop (`apps/desktop`, `apps/desktop-web`) is separate and untouched.

Desktop v2 logic runs in TypeScript on `@chatic/runtime` in a Node process the shell starts per profile; this app is the shell and dev harness. The Rust engine that once ran inside it was removed. The decision and its alternatives are in [ADR-0387](../../docs/adr/0387-desktop-v2-runs-the-ts-runtime-in-node-and-rust-is-the-shell.md).

The product is named **DoU Studio** (the dev build **DoU Studio Dev**); before its first release it was DoU Tauri, and accepted ADRs keep that name. The rename changed what people see (the bundle name, the app menu, the GitHub Release titles) and, on Windows, the install folder and the Apps entry, which follow the product name. The bundle identifiers, the `dou-tauri:` and `dou-tauri-dev:` deep-link schemes, the folder and Nx project, the `dou-tauri` crate and binary and the `desktop-tauri-<stage>-v*` and `desktop-tauri-<stage>-updates` tags keep the old name, because the keychain vault entry, the WebKit data store, the data folders, stored OAuth redirects and the update feed are keyed by them.

## Layout

| Path                 | What it is                                                                                                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src-tauri/`         | the Tauri app crate (`dou-tauri`)                                                                                                                                                                              |
| `ui/`                | local pages the app serves itself: the Studio panel (`ui/studio/`), the start page and the offline page shown when the web cannot be reached                                                                   |
| `crates/bridge-host` | the bridge envelope in Rust, free of any UI toolkit                                                                                                                                                            |
| `crates/vault`       | the encrypted `nativeSecure` store                                                                                                                                                                             |
| `crates/subview`     | the mini-app window's rules: trust, navigation, manifest, titles, the page protocol                                                                                                                            |
| `crates/capture`     | PNG of a webview, taken by the webview itself, and the composite of two (one of two crates allowed `unsafe`)                                                                                                   |
| `crates/shell-data`  | what the DoU window keeps in the shell: preferences, config, the log queue, boot records, shell-owned files, transfers, the voice recorder's rules and each mini-app origin's storage and device answers       |
| `crates/media`       | the microphone permission, the voice recorder and video frames through AVFoundation (macOS only; the other crate allowed `unsafe`)                                                                             |
| `scripts/`           | `check-bridge-contract.mjs`; `stage-dou-mcp.mjs`; `smoke/` (a fixture page and a server for the CI smoke run); `bench-desktop.sh`, `bench-proxy.mjs`, `bench-window.swift` (the Tauri vs Electron measurement) |
| `docs/`              | [studio](./docs/studio/README.md), [agent](./docs/agent/README.md), [bridge](./docs/bridge/README.md), [storage](./docs/storage/README.md), [shell](./docs/shell/README.md), [perf](./docs/perf/README.md)     |

## Commands

The Rust targets are named `rust-build`, `rust-test` and `rust-lint` so the repo-wide `-t build`, `-t test` and `-t lint` gate does not run a Rust toolchain.

```sh
npx nx run desktop-tauri:rust-build
npx nx run desktop-tauri:rust-test
npx nx run desktop-tauri:rust-lint
npx nx run desktop-tauri:dev      # cargo tauri dev; needs: cargo install tauri-cli --locked --version '^2' (or cargo binstall tauri-cli)
```

`DOU_WEB_URL` and `DOU_STAGE` at build time pick the web address and the stage; `DOU_UPDATE_FEED` with `DOU_UPDATE_PUBKEY` turns the updater on (a release run sets both from the config) and `DOU_BUILD_NUMBER` sets the build number (see [shell](./docs/shell/README.md)).

## Running instances

`dou-tauri --profile <dir> [--app <folder|URL>]` opens one folder as one profile with its own storage; a plain start hands the folder to a shell of the same build and stage that already runs, so one window hosts both profiles ([shell § Profile](./docs/shell/README.md#profile)). `--app` loads a built web folder (for example a worktree's `apps/web` dist) or a dev server URL instead of the deployed web and remembers it in `<dir>/app.json`. `dou-shellctl --profile <dir> screenshot out.png` (also `reload`, `focus`, `app-source`, `logs`, `studio`) talks to the running shell. Details: [shell](./docs/shell/README.md).

For a production bundle that sits beside the dev one, add `--config src-tauri/tauri.prod.conf.json` (the path is relative to `apps/desktop-tauri`, where `cargo tauri build` runs) and leave `DOU_WEB_URL` and `DOU_STAGE` unset: it opens `https://dou.chatic.io`, uses the production relay, registers `dou-tauri://` (the default config registers only `dou-tauri-dev://`), and keeps its app data, agent profile and keychain entry under the `.prod` identifier, apart from the dev app. Without them a debug build opens `https://dou-dev.chatic.io` and a release build `https://dou.chatic.io`. A release build without `tauri.prod.conf.json` is on the prod stage but registers only `dou-tauri-dev://`, so social sign-in cannot return to it: add the overlay, or set `DOU_STAGE=dev`. It logs that mismatch to `shell.log` at start.

## CI

`.github/workflows/desktop-tauri.yml` runs on `macos-latest` and `windows-latest`: the contract check, fmt, clippy, tests, a debug build, then the app is started against `scripts/smoke/page.html` served on `http://localhost:4173`. The page performs the bridge handshake and a vault save and read; the run passes when the page reports back. Run it by hand: `DOU_WEB_URL=http://localhost:4173 DOU_STAGE=dev DOU_VAULT_KEY_FILE=1 cargo build`, `node scripts/smoke/server.mjs`, then `target/debug/dou-tauri`.

## Updater, local run

`scripts/update-check` serves a page and a feed. Build version 0.0.2 and copy its `.app.tar.gz` and `.sig` into a feed directory with a `latest.json` (`version`, `platforms.darwin-aarch64.signature` and `.url`), build 0.0.1 and copy it to a real path (not under a symlink such as `/tmp`; the updater refuses those), then run `node scripts/update-check/server.mjs 4174 <feed dir> 0.0.2` and start the 0.0.1 app. Both builds use `TAURI_SIGNING_PRIVATE_KEY=<key file>`, `DOU_WEB_URL=http://localhost:4174`, `DOU_UPDATE_FEED=http://localhost:4174/latest.json` and `cargo tauri build --bundles app --config '{"version":"<v>","plugins":{"updater":{"dangerousInsecureTransportProtocol":true}},"bundle":{"createUpdaterArtifacts":true}}'`. The release CSP lets the offline page fetch only the two hub hosts, so a build with another `DOU_WEB_URL` must also pass a second `--config <file>.json` holding `{"app":{"security":{"csp":"<the release csp from tauri.conf.json with http://localhost:4174 appended to connect-src>"}}}`. The server exits 0 when the page loads again as 0.0.2.

## Releases and install

`.github/workflows/build-desktop-tauri.yml` builds the app with the `dou` and `dou-mcp` sidecars inside. It runs only for a release or by hand, like the CLI release, never on a pull request: `desktop-tauri.yml` checks every pull request.

- **Tag push** `desktop-tauri-dev-v<version>` or `desktop-tauri-prod-v<version>`: the release below for that stage, built from the tagged commit. `git tag desktop-tauri-dev-v0.1.0 && git push origin desktop-tauri-dev-v0.1.0`.
- **Manual run without a version:** a macOS arm64 `.dmg`, a macOS x64 `.dmg` and a Windows NSIS `.exe` as run artifacts for the `stage` you pick (`dev` or `prod`), to try a branch before a release.
- **Manual run with a version** (`X.Y.Z`): a GitHub Release tagged `desktop-tauri-<stage>-v<version>`, a pre-release for `dev`. It holds `dou-desktop-<stage>-<version>-macos-arm64.dmg`, `-macos-x64.dmg`, `-windows-x64-setup.exe`, the updater archives with their `.sig` files and `latest.json`. The run then uploads that `latest.json` to the stage's feed release, `desktop-tauri-dev-updates` or `desktop-tauri-prod-updates`, where installed apps look for updates. Do not delete the feed releases. A release that already exists stops the run, and so does a manual run whose tag exists, so each release needs a higher version.

macOS ships as two disk images, one per architecture, not one universal app: the `dou` sidecar is a Node single executable made from the runner's own Node, so each runner builds its own architecture natively and runs the bundled `dou` once before upload.

Signing:

- **macOS:** signed with the Developer ID and notarized (the app, then the disk image, stapled). A `prod` release fails at the start when the signing or notarization secrets are missing. A `dev` release without them is ad-hoc signed and warns.
- **Windows:** not signed yet. SmartScreen warns once.
- **Updates:** the Tauri updater verifies every download with the public key in `src-tauri/tauri.conf.json`. A release run signs the updater archives with the matching private key. A `prod` release fails without it. A `dev` release without it has no `latest.json`, and installed apps do not update to it.

Repository secrets the release reads:

| Secret                                                            | What it holds                                                                                    |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`                            | the Developer ID Application certificate as a base64 `.p12`, and its password                    |
| `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`           | the App Store Connect API key (`.p8`, base64), its key ID and its issuer ID, for notarization    |
| `DESKTOP_TAURI_UPDATER_KEY`, `DESKTOP_TAURI_UPDATER_KEY_PASSWORD` | the private key file from `cargo tauri signer generate` (its text, as written), and its password |

To replace the updater key, generate a new pair, put the new public key in `plugins.updater.pubkey` of `src-tauri/tauri.conf.json` and the private half in the secrets. Apps installed before the change cannot verify updates signed with the new key, so they must be reinstalled by hand.

Install:

- **macOS:** open the `.dmg` and drag the app to Applications. A notarized build opens without a warning. For an ad-hoc signed build (a run without a version, or a `dev` release without the Apple secrets), right-click the app, choose **Open**, then **Open** again in the dialog. If macOS still refuses, run `xattr -dr com.apple.quarantine /Applications/"DoU Studio.app"` once (`"DoU Studio Dev.app"` for a `dev` build). The app is separate from the Electron DoU desktop app: its own name, identifier and settings.
- **From a DoU Tauri build:** drag `DoU Studio.app` in, quit and delete the old `DoU Tauri.app` (`DoU Studio Dev.app` and `DoU Tauri Dev.app` for a `dev` build), then open DoU Studio once. On Windows, install DoU Studio, then uninstall DoU Tauri with **Delete the application data** left unticked, because that folder is keyed by the identifier both share. The identifier is the same, so the data, the sign-in and the profiles carry over. Opening the app rewrites its open-at-login item to the new path; a profile that runs in its own process (Open in a New Window or `--profile`) has its own item, rewritten the next time it is opened that way.
- **Windows:** run the `.exe`. At the SmartScreen "Windows protected your PC" screen click **More info**, then **Run anyway**. The installer is per user and needs no administrator rights.
- **Use:** start the app, open the Studio panel (`CmdOrCtrl+Shift+A`) and its Agent tab, sign in and pair, then register the connector with Claude Code. Check it with `claude -p "list my dou rooms"`.
