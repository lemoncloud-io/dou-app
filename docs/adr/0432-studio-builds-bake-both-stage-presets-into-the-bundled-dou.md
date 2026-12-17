# ADR-0432: Studio builds bake both stage presets into the bundled dou

> Status: Accepted · Decided: 2026-12-17 · Scope: `.github/workflows/build-desktop-studio.yml` ·
> `apps/desktop-studio/src-tauri/src/sidecar.rs` · `apps/desktop-studio/src-tauri/src/studio/env_file.rs` ·
> `apps/desktop-studio/ui/studio/tabs/env.js` · Amends: [ADR-0389](./0389-the-cli-bakes-public-endpoints-and-public-builds-know-only-prod.md)
> decision 2, for the `dou` bundled in DoU Studio only · Builds on: [ADR-0427](./0427-a-studio-profile-carries-its-own-stage-and-changes-its-web-source-in-place.md)

## Context

ADR-0427 gave every Studio profile its own stage: a `dev` profile opens the deployed dev web and runs its engine
with `--dev`, in a prod Studio too. ADR-0389 decision 2 keeps the dev preset out of public builds, and the prod
Studio build baked only the preset of the stage it was built for. A dev profile in the installed prod Studio
therefore started an engine that exited at once with `This build has no dev preset. Use --env-file.`; the shell
restarted it eight times and gave up, and the only way out was an env file placed in the profile folder by hand.

The Studio does not put its bundled `dou` on `PATH`. The `dou` on `PATH` comes from the stand-alone install script,
which installs the `release-cli` build. The Claude connector registers the bundled `dou` by its absolute path inside
the app.

## Decision

1. **Every Studio build bakes the prod and the dev preset** into its bundled `dou`, whatever stage the build is for.
   The workflow writes both preset files from the repository secrets the web deploy uses, checks that the prod one
   says `VITE_ENV=PROD` and the dev one does not, and runs the bundled `dou` once with `--dev` to check that it does
   not print `has no dev preset`. The FCM values stay those of the build's stage; an engine of the other stage runs
   with push off, as ADR-0427 decided.
2. **The stand-alone `dou` keeps ADR-0389.** `release-cli` still bakes only the prod preset into a public build and
   still fails a prod build that carries a dev preset (decision 5).
3. **An engine with no server address stops at once.** When the engine's last output lines hold
   `This build has no dev preset` or `This build has no server address for the <stage> stage`, the shell does not
   restart it: the profile stays open, its engine is marked failed with the reason `no_server`, and the Studio panel
   and the DoU window say so. Every other exit keeps the restart backoff.
4. **A profile can be given an env file from the Studio.** The Environment tab picks a file, takes only `VITE_*`
   keys, writes it to the profile's `dou.env` (mode 0600, written whole and renamed into place) and restarts that
   profile's engine only; Clear removes it. `shell.sock` `env_file` does the same. Its values never reach a log or a
   screen. The MCP hub gets no tool for it, so an agent does not handle a file of secrets.
5. **The Environment tab leads with the stage and the web; the rest is Advanced.** Its first choices are the stage
   (`prod` or `dev`) and the web (that stage's deployed site or a local address). Choosing the other stage shows a
   profile of that stage in the pane, the hosted one or that stage's default folder, and leaves this folder's
   `stage` file alone: ADR-0427 decision 2 stands, as a folder's account belongs to one stage. The env file and the
   other sources (the other stage's web, a folder) sit in a collapsed Advanced section, opened by itself when the
   engine has no server address.

## Alternatives

- **Keep the prod Studio prod-only and require an env file for dev profiles.** ADR-0427 made dev profiles a feature
  of the installed Studio; a hand-placed file is the manual step ADR-0389 set out to remove.
- **Ship a separate internal Studio build.** A second app, feed and identifier for the same people.
- **Bake the dev preset into the stand-alone `dou` too.** Its users are not the Studio's, and ADR-0389's reason for
  keeping it out still holds for them.

## Consequences

- Anyone who installs the prod Studio can run its bundled `dou` with `--dev` and reach the development backend. This
  is the outcome ADR-0389's alternatives turned down; it is accepted for the Studio, a development tool whose users
  work on dev, and the dev endpoints are public endpoints as ADR-0389 states.
- The prod Studio build reads the `WEB_DEV_*` secrets as well, and the dev build the `WEB_PROD_*` ones. No new secret
  is needed, but both sets must stay readable by the workflow: moving either into a GitHub environment scoped to one
  stage breaks the step that writes the presets.
- If the CLI changes the wording of either no-server message, a test fails: the shell's phrases are checked against
  `apps/cli/src/stage/presets.ts`. Without that test the shell would fall back to the eight restarts. The build's
  dev-preset check greps the same phrases, and a test reads the workflow to keep them in step.
