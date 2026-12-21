# ADR-0443: Agent deploys are off per profile, and DoU Studio deploys through engine methods

> Status: Accepted · Decided: 2026-12-21 · Implemented: `feat/studio-key-deploy-tabs`
> · Scope: `apps/cli` (`src/deploy/history.ts`, `src/deploy/agentDeploy.ts`, `src/deploy/ownKeys.ts`, `src/mcp/deployTools.ts`,
> `src/mcp/cloudGrantTools.ts`), `apps/desktop-studio` (Keys, Deploy and Agent tabs, `agent_mini_app`)
> · Amends: [ADR-0435](./0435-the-dou-engine-deploys-a-mini-app-to-its-cloud-with-the-access-key.md)

## Context

[ADR-0435](./0435-the-dou-engine-deploys-a-mini-app-to-its-cloud-with-the-access-key.md) made the engine
the one place that deploys a mini app, for the `dou mini-app deploy` command and the MCP tool
`mini_app_deploy`. Two callers were still missing: the Keys and Deploy tabs of a DoU Studio mini-app profile,
and a way to read what a deploy did after it returned.

A deploy publishes to a public address with the cloud owner's access key, so an agent should not do it
unless the person said so for that profile. The person, though, deploys from the Studio Deploy tab, and
must not have to give an agent anything to press their own button. Studio and an agent reach the same
engine socket; an agent reaches it only through MCP `tools/call`, while Studio also calls the engine's
own JSON-RPC methods (`dou/...`), as it already does for `dou/settings/set` and pairing.

## Decision

**An agent's `mini_app_deploy` is off for each profile until the person turns it on in Studio. Studio's
tabs call engine methods that run the same deploy code, and every deploy, by either, goes into one
history in the profile folder.**

- **A per-profile switch, off by default.** `deploy.json` in the profile folder holds `agentDeploy`.
  Without the file, or with anything but `true`, `mini_app_deploy` answers `deploy_off` before it reads
  any input. The tier still applies on top (write for the deploy). Only the engine method
  `dou/mini-app/agent-deploy` changes the switch, and only Studio's Agent tab calls it; no MCP tool turns
  it on, the same as the Studio areas an agent may only turn off.
- **The person's path is engine methods, not tools.** `dou/mini-app/pack`, `dou/mini-app/deploy`,
  `dou/mini-app/deploy/status`, `dou/mini-app/deploys`, `dou/mini-app/grants` and
  `dou/mini-app/grant/use` take the same parameters as the tools and run the same handlers. They are not
  in `tools/list`, so an MCP client never sees them, and they skip the agent gates (tier and the deploy
  switch). Studio reaches them through one command, `agent_mini_app`, that passes only those method
  names.
- **Start, then status.** `dou/mini-app/deploy` starts a run and answers its id at once; the Deploy tab
  reads `dou/mini-app/deploy/status` once a second, so the 100-second deploy does not hold a socket
  request. A second start of the same folder while one runs answers `busy`. The agent tool still waits
  for the end, as before, and answers the run id with the result.
- **One history.** Each run, by the person or an agent, is a row in `deploys.json` in the profile
  folder (mode 0600, newest first, at most 100): who started it, its state (`running`, `completed`,
  `failed`, `unknown`), the step it reached, the folder, project, stage, region, profile name, address,
  deploy id, receipt path and the stop reason. A run the engine left running reads as `unknown` with
  `engine-stopped` after a restart. The MCP tools `mini_app_deploy_status` and `mini_app_deploys` read it
  (read tier, allowed in Claude Code); the status adds a summary of the receipt's steps.
- **The key comes from the engine that holds it.** A deploy run in the engine reads the AWS profile's
  `credential_process`; when that line is this engine's own `aws-credential` for this profile folder
  and names the grant this profile wrote, the engine answers the keys in process instead of starting
  `dou aws-credential`. Any other command runs as before.
- **An agent deploys only with this profile's own AWS profile.** `mini_app_deploy` answers
  `not_this_profile` when the AWS profile takes its keys from another DoU profile or another tool, so
  one profile's switch cannot spend another profile's key. A second start of a folder whose run is open
  answers `busy` for the agent as for the person.
- **No secrets in answers.** Rows and receipt summaries carry the profile name and region, never key
  values or the account number the receipt holds.

## Consequences

- A person deploys from Studio with the agent switch off; an agent deploys only after the person turned
  the switch on for that profile, and Claude Code still asks before each `mini_app_deploy`.
- The person's deploy works while the profile's agent access tier is `off`, because the engine serves
  its own key in process. `dou/aws-credential` keeps its tier check for every outside caller
  ([ADR-0440](./0440-the-dou-engine-holds-cloud-access-keys-and-hands-them-to-aws-through-credential-process.md)),
  so a terminal `dou mini-app deploy` of such a profile still needs the tier.
- Any local process of the same user can call the engine methods or write `deploy.json`, as it can run
  `dou mini-app deploy` itself; the switch gates the MCP surface, not the machine.
- Signing out keeps `deploys.json` and `deploy.json`; whether they should go with the account is open.
- The receipt next to the site folder stays the record of one run; the history points at it and does
  not copy it.
