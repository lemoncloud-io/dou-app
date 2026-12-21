# ADR-0435: The dou engine deploys a mini app to its cloud with the access key

> Status: Accepted · Decided: 2026-12-17 · Implemented: `feat/cli-mini-app-deploy`
> · Scope: `apps/cli` (`src/deploy/`, `dou mini-app`, `mini_app_pack`, `mini_app_deploy`)
> · Amended by: [ADR-0443](./0443-agent-deploys-are-off-per-profile-and-studio-deploys-through-engine-methods.md) — an agent's deploy is off per profile; Studio deploys through engine methods

## Context

A mini app is deployed by default to the shared site of the customer's own cloud: a developer uploads it
with an access key the cloud owner issued, and the owner registers the address. The cloud runs a deploy
installer, an API Gateway API named `<stage>-eureka-deploy-api` whose signed tools write to the shared
site's bucket and invalidate its CloudFront cache. The command that drives those tools was a one-file
script outside this repository. A developer who installs DoU Studio or `dou` did not have it, and a
Studio button and an agent would have needed two ways to deploy.

## Decision

**`dou mini-app deploy` and the MCP tool `mini_app_deploy` are one deploy in the engine, signed only with
a `credential_process` profile.**

- **One path.** The command and the tool call the same `src/deploy/` code, so a Studio button that runs
  the engine and an agent take the same steps and write the same receipt.
- **The input is a built folder.** `dou` packs the folder that holds `index.html` and never runs the
  project's build. Finding a project, building it, single-HTML upload and zip input stay out.
- **Only an access key profile signs.** Keys come from the named profile's `credential_process`, run
  without a shell. Environment keys, stored keys and an interactive AWS sign-in are not read, so a
  developer's own administrator keys cannot deploy by accident. No AWS CLI is needed.
- **The installer is the contract.** The tool names (`lemon.deploy.*@1`, `aws.s3.*@1`,
  `aws.cloudfront.create-invalidation@1`) and the installer name stay as the installer defines them. Every
  installer call is SigV4-signed; the installer refuses unsigned calls, so this public code opens nothing.
- **The request limit is checked first.** The installer takes at most 4,000,000 bytes per request. The zip
  and `index.html` each go in one request, so a larger build stops before any key is read, and
  `mini_app_pack` reports the sizes without keys.
- **Production is named, never assumed.** `dou mini-app deploy` deploys to `dev` unless `--stage prod` is
  given, and `mini_app_deploy` has no default stage: the caller names `dev` or `prod` every time, so a
  forgotten flag never publishes to the production address.
- **A deploy is asked every time.** `mini_app_deploy` needs the write tier, and `dou connect claude` puts it
  under Claude Code's `permissions.ask`: it publishes to a public address.
- **Planned stops keep their reasons and exit codes.** 2 for a wrong input (nothing called), 1 for a stop
  that closed the round, 3 for an unknown outcome, which a receipt can resume once.

## Consequences

- The deploy works on any machine with `dou` and an access key profile, the same for a person and an agent.
- The deploy reads no DoU session; a profile written by another tool works too, until the engine writes
  the profile itself.
- The installer stays the only place that enforces upload size; the file and byte limits in `pack.ts` are
  the command's own and a changed copy can skip them.
- Deleting a deploy and a sub-domain per mini app are not here; they belong to the installer and its site.
