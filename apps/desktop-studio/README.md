# desktop-studio

The Tauri shell that shows `apps/web` on macOS and Windows. Why it loads the deployed web and answers the bridge from Rust is in [ADR-0384](../../docs/adr/0384-the-tauri-shell-loads-the-deployed-web-and-answers-the-bridge-from-rust.md). The Electron desktop (`apps/desktop`, `apps/desktop-web`) is separate and untouched.

Desktop v2 logic runs in TypeScript on `@chatic/runtime` in a Node process the shell starts per profile; this app is the shell and dev harness. The Rust engine that once ran inside it was removed. The decision and its alternatives are in [ADR-0387](../../docs/adr/0387-desktop-v2-runs-the-ts-runtime-in-node-and-rust-is-the-shell.md).

The product is named **DoU Studio** (the dev build **DoU Studio Dev**); before its first release it was DoU Tauri, and accepted ADRs keep that name. Everything it ships carries the new name: the bundle identifiers `io.chatic.dou.studio` (prod) and `io.chatic.dou.studio.dev`, the `dou-studio:` and `dou-studio-dev:` deep-link schemes, and the `dou-studio` crate and binary. The repository folder, the Nx project, the workflow files, the release tags `desktop-studio-<stage>-v*` and the update feeds `desktop-studio-<stage>-updates` are named `desktop-studio`; until v0.2.0 they were `desktop-tauri`, `dou-studio-<stage>-v*` and `dou-studio-<stage>-updates`, the name accepted ADRs and the changelog keep. The profile folders do not follow the identifier (`~/.dou/<stage>`, shared with the `dou` command), so the engine sign-in, the profiles and their settings carry over, and the vault key is copied from the DoU Tauri entry on the first start ([storage](./docs/storage/README.md)). What follows the identifier starts fresh: on macOS the WebKit data store, the open-at-login item and the Claude connector registration.

## Layout

| Path                 | What it is                                                                                                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src-tauri/`         | the Tauri app crate (`dou-studio`)                                                                                                                                                                             |
| `ui/`                | local pages the app serves itself: the Studio panel (`ui/studio/`), the start page and the offline page shown when the web cannot be reached                                                                   |
| `crates/bridge-host` | the bridge envelope in Rust, free of any UI toolkit                                                                                                                                                            |
| `crates/vault`       | the encrypted `nativeSecure` store                                                                                                                                                                             |
| `crates/subview`     | the mini-app window's rules: trust, navigation, manifest, titles, the page protocol                                                                                                                            |
| `crates/capture`     | PNG of a webview, taken by the webview itself, and the composite of two (one of three crates allowed `unsafe`)                                                                                                 |
| `crates/shell-data`  | what the DoU window keeps in the shell: preferences, config, the log queue, boot records, shell-owned files, transfers, the voice recorder's rules and each mini-app origin's storage and device answers       |
| `crates/media`       | the microphone permission, the voice recorder and video frames through AVFoundation (macOS only; allowed `unsafe`)                                                                                             |
| `crates/os-notify`   | whether macOS lets the app show notifications, read without asking for permission (allowed `unsafe`)                                                                                                           |
| `scripts/`           | `check-bridge-contract.mjs`; `stage-dou-mcp.mjs`; `smoke/` (a fixture page and a server for the CI smoke run); `bench-desktop.sh`, `bench-proxy.mjs`, `bench-window.swift` (the Tauri vs Electron measurement) |
| `docs/`              | [studio](./docs/studio/README.md), [agent](./docs/agent/README.md), [bridge](./docs/bridge/README.md), [storage](./docs/storage/README.md), [shell](./docs/shell/README.md), [perf](./docs/perf/README.md)     |

## Commands

The Rust targets are named `rust-build`, `rust-test` and `rust-lint` so the repo-wide `-t build`, `-t test` and `-t lint` gate does not run a Rust toolchain.

```sh
npx nx run desktop-studio:rust-build
npx nx run desktop-studio:rust-test
npx nx run desktop-studio:rust-lint
npx nx run desktop-studio:dev      # cargo tauri dev; needs: cargo install tauri-cli --locked --version '^2' (or cargo binstall tauri-cli)
```

`DOU_WEB_URL` and `DOU_STAGE` at build time pick the web address and the stage; `DOU_UPDATE_FEED` with `DOU_UPDATE_PUBKEY` turns the updater on (a release run sets both from the config) and `DOU_BUILD_NUMBER` sets the build number (see [shell](./docs/shell/README.md)).

## Running instances

`dou-studio --profile <dir> [--app <folder|URL>]` opens one folder as one profile with its own storage; a plain start hands the folder to a shell of the same build and stage that already runs, so one window hosts both profiles ([shell § Profile](./docs/shell/README.md#profile)). `--app` loads a built web folder (for example a worktree's `apps/web` dist) or a dev server URL instead of the deployed web and remembers it in `<dir>/app.json`; a release build takes only the DoU web or, from `--app` or `shell.sock`, a loopback URL (`localhost`, `127.0.0.1`) that it does not reuse on a plain start, never a folder. `dou-shellctl --profile <dir> screenshot out.png` (also `reload`, `focus`, `app-source`, `env-file`, `logs`, `studio`) talks to the running shell. Every build's bundled `dou` carries both stages' presets, so a `dev` profile runs a dev engine in the prod app; a profile can also take its own `dou.env` from the Environment tab ([Env file](./docs/shell/README.md#env-file)). Details: [shell](./docs/shell/README.md).

For a production bundle that sits beside the dev one, add `--config src-tauri/tauri.prod.conf.json` (the path is relative to `apps/desktop-studio`, where `cargo tauri build` runs) and leave `DOU_WEB_URL` and `DOU_STAGE` unset: it opens `https://dou.chatic.io`, uses the production relay, registers `dou-studio://` (the default config registers only `dou-studio-dev://`), and keeps its app data, agent profile and keychain entry under the `.prod` identifier, apart from the dev app. Without them a debug build opens `https://dou-dev.chatic.io` and a release build `https://dou.chatic.io`. A release build without `tauri.prod.conf.json` is on the prod stage but registers only `dou-studio-dev://`, so social sign-in cannot return to it: add the overlay, or set `DOU_STAGE=dev`. It logs that mismatch to `shell.log` at start.

## CI

`.github/workflows/desktop-studio.yml` runs on `macos-latest` and `windows-latest`: fmt, clippy, tests, a debug build, then the app is started against `scripts/smoke/page.html` served on `http://localhost:4173`. On a `develop` push it also runs `release-cache`, which builds the release binaries for the release workflow's Rust cache (see Releases and install). The page performs the bridge handshake and a vault save and read; the run passes when the page reports back. Run it by hand: `DOU_WEB_URL=http://localhost:4173 DOU_STAGE=dev DOU_VAULT_KEY_FILE=1 cargo build`, `node scripts/smoke/server.mjs`, then `target/debug/dou-studio`. The bridge contract check runs in `verify.yml` and `yarn gate`, not here.

## Updater, local run

`scripts/update-check` serves a page and a feed. Build version 0.0.2 and copy its `.app.tar.gz` and `.sig` into a feed directory with a `latest.json` (`version`, `platforms.darwin-aarch64.signature` and `.url`), build 0.0.1 and copy it to a real path (not under a symlink such as `/tmp`; the updater refuses those), then run `node scripts/update-check/server.mjs 4174 <feed dir> 0.0.2` and start the 0.0.1 app. Both builds use `TAURI_SIGNING_PRIVATE_KEY=<key file>`, `DOU_WEB_URL=http://localhost:4174`, `DOU_UPDATE_FEED=http://localhost:4174/latest.json` and `cargo tauri build --bundles app --config '{"version":"<v>","plugins":{"updater":{"dangerousInsecureTransportProtocol":true}},"bundle":{"createUpdaterArtifacts":true}}'`. The release CSP lets the offline page fetch only the two hub hosts, so a build with another `DOU_WEB_URL` must also pass a second `--config <file>.json` holding `{"app":{"security":{"csp":"<the release csp from tauri.conf.json with http://localhost:4174 appended to connect-src>"}}}`. The server exits 0 when the page loads again as 0.0.2.

## Releases and install

`.github/workflows/build-desktop-studio.yml` builds the app with the `dou` and `dou-mcp` sidecars inside. It runs only for a release or by hand, like the CLI release, never on a pull request: `desktop-studio.yml` checks every pull request.

- **Tag push** `desktop-studio-dev-v<version>` or `desktop-studio-prod-v<version>`: a GitHub Release tagged with it, built from the tagged commit, a pre-release for `dev` (the runbook below has the steps). It holds `dou-studio-<stage>-<version>-macos-arm64.dmg`, `-windows-x64-setup.exe`, the updater archives with their `.sig` files and `latest.json`, and its body starts with `<!-- desktop-studio-release status=success -->`. The run then uploads that `latest.json` to two feed releases of the stage: `desktop-studio-<stage>-updates`, which this and later builds read, and `dou-studio-<stage>-updates`, which installed v0.1.0 and v0.2.0 apps read until they update. Do not delete either feed release. A release that already exists stops the run, so each release needs a higher version. The `dou-studio-<stage>-v*` tags of v0.1.0 and v0.2.0 stay as history and start no run.
- **Prod guard:** a prod tag stops before any build unless the same-version dev tag exists on the same commit, the dev release carries the success marker, and the version is above the highest `desktop-studio-prod-v*` release (`node scripts/web-release guard --product desktop-studio --strict true`, see `scripts/web-release/README.md`). Runs queue per stage and never overlap.
- **Manual run:** a macOS arm64 `.dmg` and a Windows NSIS `.exe` as run artifacts for the `stage` you pick (`dev` or `prod`), to try a branch before a release. It never creates a release or touches a feed.

macOS ships for Apple silicon only, as one arm64 disk image: the `dou` sidecar is a Node single executable made from the runner's own Node, so the runner builds its own architecture natively and runs the bundled `dou` once before upload. v0.3.0 is the last Intel build: an Intel install of v0.3.0 or older finds no `darwin-x86_64` entry in the feed and stays on its version, so reinstall it on Apple silicon or use the web.

The Rust build starts warm. The `release-cache` job of `desktop-studio.yml` builds the release binaries on every `develop` push that matches its paths and, when the key is new, saves the cargo registry and the compiled dependencies under the shared key `desktop-studio-release`, per runner OS and architecture. The release run restores that cache and never saves one, because a tag run cannot read a cache saved on another tag. The key holds the `rustc` version and the Cargo files, so a new Rust stable or a dependency change since the last such push, or eviction (least recently used, or 7 days unread), means a cold build. `scripts/stage-dou-mcp.mjs` builds `dou-mcp` with the feature (`tauri/custom-protocol`) and, on macOS, the deployment target (`MACOSX_DEPLOYMENT_TARGET`, Tauri's default `10.13` unless `bundle.macOS.minimumSystemVersion` is set) that `cargo tauri build` uses, so the installer build reuses its `target/release` dependencies instead of compiling them again.

Signing:

- **macOS:** signed with the Developer ID and notarized (the app, then the disk image, stapled). A `prod` release fails at the start when the signing or notarization secrets are missing. A `dev` release without them is ad-hoc signed and warns.
- **Windows:** not signed yet. SmartScreen warns once.
- **Updates:** the Tauri updater verifies every download with the public key in `src-tauri/tauri.conf.json`. A release run signs the updater archives with the matching private key. A `prod` release fails without it. A `dev` release without it has no `latest.json`, and installed apps do not update to it.

Repository secrets the release reads:

| Secret                                                      | What it holds                                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`                      | the Developer ID Application certificate as a base64 `.p12`, and its password                    |
| `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`     | the App Store Connect API key (`.p8`, base64), its key ID and its issuer ID, for notarization    |
| `DOU_STUDIO_UPDATER_KEY`, `DOU_STUDIO_UPDATER_KEY_PASSWORD` | the private key file from `cargo tauri signer generate` (its text, as written), and its password |

To replace the updater key, generate a new pair, put the new public key in `plugins.updater.pubkey` of `src-tauri/tauri.conf.json` and the private half in the secrets. Apps installed before the change cannot verify updates signed with the new key, so they must be reinstalled by hand.

### Release runbook

1. **Secrets, once.** Store the updater key pair's private file and its password: `gh secret set DOU_STUDIO_UPDATER_KEY < <key file>` and `gh secret set DOU_STUDIO_UPDATER_KEY_PASSWORD < <password file>` (or type the password at the prompt). Check its public half equals `plugins.updater.pubkey` first; a mismatch builds and publishes, but every installed app refuses the update. Keep a copy of the private file somewhere safe: without it no installed app can update again.
2. **Hand-off page.** The sign-in hand-off page must know `app=studio` before a release reaches anyone: deploy desktop-web to the stage first, then open `https://desktop.dou.chatic.io/auth/oauth-response?app=studio&provider=google` (`desktop.dou-dev.chatic.io` for dev) and check that its open-the-app link is `dou-studio://open` (`dou-studio-dev://open` on dev). Without it Google and Apple sign-in open the Electron app instead.
3. **Try the commit.** `gh cache list --key v0-rust-desktop-studio-release` should list a `Darwin-arm64` and a `Windows_NT-x64` entry; if not, re-run the newest `desktop-studio` run on `develop` first, or expect a cold Rust build. Run the workflow by hand for each stage you release (`gh workflow run build-desktop-studio.yml --ref develop -f stage=prod`), and open the run artifacts.
4. **Tag the merged commit**, from `origin/develop`, never a local branch, with a version higher than the stage's last one: dev first, then prod on the same commit once the dev release is out. Tag the newest commit whose message has no `[skip ci]`: the tip of `develop` is often the root version bump, which carries `[skip ci]`, and GitHub then starts no run for the tag push either.

    ```bash
    git fetch origin develop
    c=$(git log origin/develop --format='%H %s' | grep -v -m1 '\[skip ci\]' | cut -d' ' -f1)
    git tag desktop-studio-dev-v0.3.0 "$c" && git push origin desktop-studio-dev-v0.3.0
    # after the dev run is green and the dev build installs and updates
    git tag desktop-studio-prod-v0.3.0 "$c" && git push origin desktop-studio-prod-v0.3.0
    ```

    No run under Actions a minute after the push means the tag sits on a `[skip ci]` commit: delete it (`git push origin :refs/tags/<tag> && git tag -d <tag>`) and tag again.

    Dev and prod keep separate version lines and feeds. Each tag gives one GitHub Release (dev a pre-release, neither marked Latest, so the Electron release stays Latest) holding the arm64 disk image, the Windows installer, the updater archives with their `.sig` files and `latest.json`, and copies that `latest.json` to `desktop-studio-<stage>-updates` and `dou-studio-<stage>-updates`.

5. **Verify** once the run is green (`gh run watch`):
    - `gh release download desktop-studio-prod-v0.3.0 -p '*macos-arm64.dmg'`, then `spctl -a -t open --context context:primary-signature -v <dmg>` and `xcrun stapler validate <dmg>` both pass. Mount it, `codesign -dv --verbose=2` on the app names `Developer ID Application`, and the app opens with no Gatekeeper warning on a Mac that never ran it.
    - `curl -sL https://github.com/lemoncloud-io/dou-app/releases/download/desktop-studio-prod-updates/latest.json`, and the same for `dou-studio-prod-updates`, show the new `version` and the `darwin-aarch64` and `windows-x86_64` platforms, each URL pointing at this release.
    - An app on the previous version (v0.2.0 reads the old feed) shows the update within 30 minutes or at its next start, and comes back on the new version after the restart. The first release of a stage has nothing to update; check it at the second.
6. **Roll back.** The updater never installs a version lower than the installed one, so a rollback is a fix forward. To stop a bad release from spreading at once, put the previous release's feed back on both feed releases: `gh release download <previous release tag> -p latest.json`, then `gh release upload desktop-studio-<stage>-updates latest.json --clobber` and the same for `dou-studio-<stage>-updates`. Apps that already updated stay on the bad version until the next release: tag the last good commit, or the fix, with a higher version, dev then prod (`git tag desktop-studio-<stage>-v<next> <good commit> && git push origin desktop-studio-<stage>-v<next>`). Delete the bad release and its tag only after neither feed points at it, and never reuse its version.

Install:

- **macOS:** open the `.dmg` and drag the app to Applications. A notarized build opens without a warning. For an ad-hoc signed build (a run without a version, or a `dev` release without the Apple secrets), right-click the app, choose **Open**, then **Open** again in the dialog. If macOS still refuses, run `xattr -dr com.apple.quarantine /Applications/"DoU Studio.app"` once (`"DoU Studio Dev.app"` for a `dev` build). The app is separate from the Electron DoU desktop app: its own name, identifier and settings.
- **From a DoU Tauri build:** quit DoU Tauri, turn its **Open at Login** off in the tray first (deleting the app leaves its login item behind), and delete `DoU Tauri.app` (`DoU Tauri Dev.app` for a `dev` build) or uninstall it on Windows. Never run both on one stage: they share the profile folder, and a second start hands itself to the one already running. Then open DoU Studio, sign in on the page if it asks, turn Open at Login on again if you want it, and register the Claude connector again from the Studio Agent tab.
- **Windows:** run the `.exe`. At the SmartScreen "Windows protected your PC" screen click **More info**, then **Run anyway**. The installer is per user and needs no administrator rights.
- **Use:** start the app, open the Studio panel (`CmdOrCtrl+Shift+A`) and its Agent tab, sign in and pair, then register the connector with Claude Code. Check it with `claude -p "list my dou rooms"`.
