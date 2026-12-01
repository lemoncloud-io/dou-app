# ADR-0393: The desktop app installer ships first, and Homebrew follows

> Status: Superseded by [ADR-0395](./0395-the-cli-ships-first-as-a-signed-download-with-an-install-script.md) · Decided: 2026-12-01 · Builds on: [ADR-0389](./0389-the-cli-bakes-public-endpoints-and-public-builds-know-only-prod.md) · Scope: `.github/workflows/build-desktop-tauri.yml`, `apps/desktop-tauri/`, `apps/cli/`

## Context

The desktop app's installer already carries `dou` and `dou-mcp`, but CI uploads it only as an unsigned run artifact: there is no public download, no signature and no update feed. People who want only the command line have no package at all.

## Decision

1. **The signed app installer is the first public package.** A prod `.dmg` goes to a GitHub release, signed and notarised with the company's Apple Developer certificate; a dev build goes to a pre-release for the team. The updater feed is turned on with the release signing key.
2. **The app installs the command.** An "Install Command Line Tool" menu item links `dou` into the user's `PATH`, falling back to `~/.local/bin` without administrator rights, and never overwrites an existing file of that name.
3. **Homebrew follows on the same release.** A cask installs the app and links `dou`; a formula installs only `dou` and `dou-mcp` for machines without the app.
4. **No npm package.** The engine is a single executable; npm would add a Node requirement for nothing.
5. **The app's name and identifier are fixed before the first public release.** The identifier decides the data folder and the keychain entry, and the app's path is written into agent registrations; neither may change after people install it.

## Alternatives

- **Homebrew first.** Most people who do not develop have no Homebrew.
- **A stand-alone `.pkg` for the cli.** Another signing and update path to keep.
- **Clone and build.** For developers of this repository only.

## Consequences

- CI needs the signing certificate, the notarisation credentials, the release signing key and the preset files as secrets.
- The command and the app update together through the app's updater; a Homebrew install updates through Homebrew.
