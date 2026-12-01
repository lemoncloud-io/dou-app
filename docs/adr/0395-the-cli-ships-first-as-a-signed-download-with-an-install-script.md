# ADR-0395: The cli ships first as a signed download with an install script

> Status: Accepted · Decided: 2026-12-01 · Supersedes: [ADR-0393](./0393-the-desktop-app-installer-ships-first-and-homebrew-follows.md) · Builds on: [ADR-0389](./0389-the-cli-bakes-public-endpoints-and-public-builds-know-only-prod.md), [ADR-0394](./0394-the-cli-pipes-mcp-itself-and-starts-the-engine-on-demand.md) · Scope: `.github/workflows/release-cli.yml`, `apps/cli/`

## Context

ADR-0393 made the desktop app's installer the first public package and the carrier of `dou`. The desktop app is on hold until its name and identifier are settled, and since ADR-0394 the cli serves agents on its own, so nothing reaches people while the cli waits for the app.

## Decision

1. **A `cli-v<version>` tag publishes the cli.** CI builds a single executable for Apple silicon and Intel Macs with the prod preset only, signs it with the company's Developer ID, notarizes it and checks that `dou --version` prints the tag's version.
2. **Two GitHub releases carry it.** The versioned release `cli-v<version>` keeps every build; the rolling release `cli` always holds the newest one, so its download links never change. Neither is marked the repository's latest release, which stays the desktop app's.
3. **`install.sh` installs and updates.** `curl -fsSL https://github.com/lemoncloud-io/dou-app/releases/download/cli/install.sh | sh` picks the archive for the processor, checks it against `SHA256SUMS`, runs it once and moves it into `~/.local/bin` (or `DOU_INSTALL_DIR`) without administrator rights. Running it again updates in place; the path stays the same, so the launchd agent and agent registrations keep working.
4. **Homebrew and npm wait.** A tap needs a repository of its own; npm needs Node on the machine. Either can be added on the same release later.

## Alternatives

- **The desktop app first (ADR-0393).** Blocked on the app's name and identifier.
- **A Homebrew tap first.** Another repository and token before anyone can install; most people who do not develop have no Homebrew.
- **An npm package.** Requires Node; the engine is already a single executable.
- **A `.pkg` installer.** Needs a separate installer certificate and gives no update path the script does not.

## Consequences

- Windows and Linux have no download yet.
- An update replaces the file; a running engine keeps the old one until `dou start` restarts it.
