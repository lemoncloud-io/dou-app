# desktop-tauri

The Tauri shell that shows `apps/web` on macOS and Windows. Why it loads the deployed web and answers the bridge from Rust is in [ADR-0384](../../docs/adr/0384-the-tauri-shell-loads-the-deployed-web-and-answers-the-bridge-from-rust.md). The Electron desktop (`apps/desktop`, `apps/desktop-web`) is separate and untouched.

Desktop v2 logic runs in TypeScript on `@chatic/runtime` in a Node process the shell starts per profile; this app is the shell and dev harness. The Rust engine that once ran inside it was removed. The decision and its alternatives are in [ADR-0387](../../docs/adr/0387-desktop-v2-runs-the-ts-runtime-in-node-and-rust-is-the-shell.md).

## Layout

| Path                    | What it is                                                                                                                                                                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src-tauri/`            | the Tauri app crate (`dou-tauri`)                                                                                                                                                                                                                                                      |
| `ui/`                   | local pages the app serves itself: the offline page shown when the web cannot be reached                                                                                                                                                                                               |
| `crates/bridge-host`    | the bridge envelope in Rust, free of any UI toolkit                                                                                                                                                                                                                                    |
| `crates/agent-settings` | validation of the MCP permission settings                                                                                                                                                                                                                                              |
| `crates/connectors`     | registering the launcher with Claude Desktop and Claude Code                                                                                                                                                                                                                           |
| `crates/vault`          | the encrypted `nativeSecure` store                                                                                                                                                                                                                                                     |
| `crates/subview`        | the mini-app window's rules: trust, navigation, manifest, titles, the page protocol                                                                                                                                                                                                    |
| `crates/capture`        | PNG of the main webview, taken by the webview itself (the only crate allowed `unsafe`)                                                                                                                                                                                                 |
| `scripts/`              | `check-bridge-contract.mjs`; `stage-dou-mcp.mjs`; `release-files.mjs` (names the release files and writes `latest.json`); `smoke/` (a fixture page and a server for the CI smoke run); `bench-desktop.sh`, `bench-proxy.mjs`, `bench-window.swift` (the Tauri vs Electron measurement) |
| `docs/`                 | [agent](./docs/agent/README.md), [bridge](./docs/bridge/README.md), [storage](./docs/storage/README.md), [shell](./docs/shell/README.md), [perf](./docs/perf/README.md), [release](./docs/release/README.md)                                                                           |

## Commands

The Rust targets are named `rust-build`, `rust-test` and `rust-lint` so the repo-wide `-t build`, `-t test` and `-t lint` gate does not run a Rust toolchain.

```sh
npx nx run desktop-tauri:rust-build
npx nx run desktop-tauri:rust-test
npx nx run desktop-tauri:rust-lint
npx nx run desktop-tauri:dev      # cargo tauri dev; needs: cargo install tauri-cli --locked --version '^2'
```

`DOU_WEB_URL` and `DOU_STAGE` at build time pick the web address and the stage; `DOU_UPDATE_FEED` with `DOU_UPDATE_PUBKEY` turns the updater on and `DOU_BUILD_NUMBER` sets the build number (see [shell](./docs/shell/README.md)).

## Running instances

`dou-tauri --profile <dir> [--app <folder|URL>]` runs one instance per folder, so two profiles run side by side with separate storage. `--app` loads a built web folder (for example a worktree's `apps/web` dist) or a dev server URL instead of the deployed web and remembers it in `<dir>/app.json`. `dou-shellctl --profile <dir> screenshot out.png` (also `reload`, `focus`, `app-source`, `logs`) talks to the running shell. Details: [shell](./docs/shell/README.md).

For a production bundle that sits beside the dev one, add `--config src-tauri/tauri.prod.conf.json` (the path is relative to `apps/desktop-tauri`, where `cargo tauri build` runs) and leave `DOU_WEB_URL` and `DOU_STAGE` unset: it opens `https://dou.chatic.io`, uses the production relay, registers `dou-tauri://` (the default config registers only `dou-tauri-dev://`), and keeps its app data, agent profile and keychain entry under the `.prod` identifier, apart from the dev app. Without them a debug build opens `https://dou-dev.chatic.io` and a release build `https://dou.chatic.io`. A release build without `tauri.prod.conf.json` is on the prod stage but registers only `dou-tauri-dev://`, so social sign-in cannot return to it: add the overlay, or set `DOU_STAGE=dev`. It logs that mismatch to `shell.log` at start.

## CI

`.github/workflows/desktop-tauri.yml` runs on `macos-latest` and `windows-latest`: the contract check, fmt, clippy, tests, a debug build, then the app is started against `scripts/smoke/page.html` served on `http://localhost:4173`. The page performs the bridge handshake and a vault save and read; the run passes when the page reports back. Run it by hand: `DOU_WEB_URL=http://localhost:4173 DOU_STAGE=dev DOU_VAULT_KEY_FILE=1 cargo build`, `node scripts/smoke/server.mjs`, then `target/debug/dou-tauri`.

## Updater, local run

`scripts/update-check` serves a page and a feed. Build version 0.0.2 and copy its `.app.tar.gz` and `.sig` into a feed directory with a `latest.json` (`version`, `platforms.darwin-aarch64.signature` and `.url`), build 0.0.1 and copy it to a real path (not under a symlink such as `/tmp`; the updater refuses those), then run `node scripts/update-check/server.mjs 4174 <feed dir> 0.0.2` and start the 0.0.1 app. Both builds use `TAURI_SIGNING_PRIVATE_KEY=<key file>` from a key you generate for this run (never the release key), `DOU_WEB_URL=http://localhost:4174`, `DOU_UPDATE_FEED=http://localhost:4174/latest.json` and `cargo tauri build --bundles app --config '{"version":"<v>","plugins":{"updater":{"dangerousInsecureTransportProtocol":true}},"bundle":{"createUpdaterArtifacts":true}}'`. The release CSP lets the offline page fetch only the two hub hosts, so a build with another `DOU_WEB_URL` must also pass a second `--config <file>.json` holding `{"app":{"security":{"csp":"<the release csp from tauri.conf.json with http://localhost:4174 appended to connect-src>"}}}`. The server exits 0 when the page loads again as 0.0.2.

## Releases

`.github/workflows/release-desktop-tauri.yml` builds the prod or dev installers, signs and notarises the macOS app, and publishes them with the update feed to a GitHub release (prod a release, dev a pre-release). How to start one, what it checks and the secrets it needs: [release](./docs/release/README.md).

## Install an unsigned build

CI (`.github/workflows/build-desktop-tauri.yml`) builds a macOS `.dmg` and a Windows NSIS `.exe`, each carrying the `dou` and `dou-mcp` sidecars, and uploads them as run artifacts (the `stage` input picks `dev`, the default, or `prod`) (`dou-tauri-dmg`, `dou-tauri-nsis`). Neither is signed by a certificate authority, so the system warns once. A pull request builds them when it touches `apps/desktop-tauri`, `apps/cli`, the root `package.json` or `yarn.lock`, or a library that `nx show projects --affected` counts toward either; otherwise the first job skips the installers.

- **macOS:** open the `.dmg` and drag the app to Applications. Right-click the app, choose **Open**, then **Open** again in the dialog. If macOS still refuses, run `xattr -dr com.apple.quarantine /Applications/"DoU Tauri.app"` once.
- **Windows:** run the `.exe`. At the SmartScreen "Windows protected your PC" screen click **More info**, then **Run anyway**. The installer is per user and needs no administrator rights.
- **Use:** start the app, open the Agent window, sign in and pair, then register the connector with Claude Code. Check it with `claude -p "list my dou rooms"`.
