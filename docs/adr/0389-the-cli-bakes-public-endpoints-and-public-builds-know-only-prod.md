# ADR-0389: The cli bakes its public endpoints, and public builds know only prod

> Status: Accepted · Decided: 2026-12-01 · Amended by: [ADR-0432](./0432-studio-builds-bake-both-stage-presets-into-the-bundled-dou.md) decision 2 (the `dou` bundled in DoU Studio carries both presets) · Builds on: [ADR-0387](./0387-desktop-v2-runs-the-ts-runtime-in-node-and-rust-is-the-shell.md) · Scope: `apps/cli/`, `apps/desktop-tauri/`

## Context

`dou` (`apps/cli`) reads its stage and endpoints from `VITE_*` variables. Outside a development checkout nothing supplies them: the desktop shell passes `--env-file` only when the profile holds a `dou.env`, and the bundle bakes only the five `VITE_FCM_*` values. An installed app or a bare `dou` therefore cannot pair (`pairing failed`) unless someone places an env file from the team's private files on the machine. The goal is that a person installs one file and signs in, with no repository and no secrets.

The values the engine reads are public endpoints. One key, `VITE_DEBUG_CODE`, is not.

## Decision

1. **The build bakes presets.** The bundle step reads two env files named by `DOU_PRESET_PROD_ENV_FILE` and `DOU_PRESET_DEV_ENV_FILE`, keeps only an allow-list of the keys the engine's config adapter reads, and bakes a `prod` and a `dev` preset. Keys outside the allow-list, `VITE_DEBUG_CODE` included, are dropped.
2. **Public builds carry only the prod preset.** Internal builds carry both. In a build without a dev preset, `--dev` exits with `This build has no dev preset. Use --env-file.`
3. **Precedence:** `--env-file`, then the process environment, then the preset. The shell's `dou.env` keeps working as an override.
4. **Prod endpoints are not expected to change.** There is no forced-update or remote endpoint refresh; `--env-file` (`dou.env` in the app's profile) is the emergency override.
5. **A test fails the build output** when it contains a dev endpoint in a public build or the `VITE_DEBUG_CODE` key in any build.

## Alternatives

- **Commit the presets to the repository.** The repository is public, and changing an endpoint would need a PR.
- **Fetch the configuration at first run.** A new place to trust and to keep up.
- **Keep the env file manual.** People who do not develop cannot do it.
- **Put the dev preset in public builds.** Anyone could point `--dev` at the development backend; external developers who need it get the team's env file on approval and use `--env-file`.

## Consequences

- CI needs the two preset files as repository secrets, the way it already holds the FCM values.
- A changed prod endpoint reaches people only through an app or CLI update.
- The desktop sidecar and a stand-alone `dou` read the same presets because they are the same executable.
