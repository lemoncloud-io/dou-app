# ADR-0440: The dou engine holds cloud access keys and hands them to AWS through credential_process

> Status: Accepted · Decided: 2026-12-21 · Implemented: `feat/cloud-keys-cli`
> · Scope: `apps/cli` (`src/aws/`, `cloud_grants_list`, `cloud_grant_use`, `dou/aws-credential`, `dou aws-credential`)

## Context

A cloud owner issues access keys (grants) in the DoU app. A grant turns into a one-hour AWS key that the
relay returns sealed to a public key of the caller. The app and the admin console never receive that key:
only a tool on the person's own computer does. `dou mini-app deploy` ([ADR-0435](./0435-the-dou-engine-deploys-a-mini-app-to-its-cloud-with-the-access-key.md))
already signs with a `credential_process` AWS profile, but nothing in DoU wrote one, so a developer had to
build that profile by hand. The shared agent tools in `libs/agent-tools` touch neither files nor sockets,
and the engine already holds the signed-in session that the relay calls need.

## Decision

**The engine receives, opens and keeps the AWS key in memory; AWS reaches it only through a
`credential_process` profile that asks the running engine.**

- **Two tools in `apps/cli`.** `cloud_grants_list` (read tier) lists the person's own grants per cloud,
  `cloud_grant_use` (write tier) receives a key and writes the profile. They check the tier the way the
  harness tools do (`tierGate`); the room gate's actions are not widened, since no room is involved.
- **Asked every time.** `dou connect claude` allows `cloud_grants_list` and puts `cloud_grant_use` under
  Claude Code's `permissions.ask`.
- **Same path as the app.** The tools call the runtime's cloud repository, so the relay calls are signed
  the way the app signs them; no tool calls HTTP itself.
- **Keys live in memory only.** One key per cloud, received again when less than five minutes are left,
  shared by questions that arrive together, dropped when another grant is asked for. No file, setting,
  log, tool result or stderr line carries a key value.
- **The profile is two lines.** `[profile dou-<stage>-<cloudId>]` in `~/.aws/config` with `region` and
  `credential_process = dou aws-credential --cloud <id> --grant <id> --profile <dir>`. The grant id is in
  the line, so a restarted engine receives a new key for the same grant. A section DoU did not write is
  never changed (`profile_conflict`), and `~/.aws/credentials` is only read. `<stage>` is `dev` or `prod`,
  so the dev and prod engines of one cloud each keep their own section.
- **The engine serves only the grant in its profile.** `dou/aws-credential` answers for the grant its own
  section names and refuses any other (`grant_not_in_profile`) before asking the relay, so switching keys
  goes through `cloud_grant_use` and its approval.
- **A thin client for AWS.** `dou aws-credential` does not boot the runtime: it asks `dou/aws-credential`
  on `mcp.sock`, prints the AWS JSON line and nothing else on stdout, and never starts the engine.
- **Opening uses `node:crypto` only** (ECDH P-256, HKDF-SHA-256, AES-256-GCM bound to the requested cloud,
  the grant and the key's end), checked against a shared test vector.

## Consequences

- AWS commands and `dou mini-app deploy` work with `AWS_PROFILE=dou-<stage>-<cloudId>` while the engine runs, and
  keep working across key ends without the person doing anything.
- Any program of the same user can ask the socket for the key of the grant already in the profile. It lasts
  an hour, and a revoked grant gives no next key.
- Shell keys (`AWS_ACCESS_KEY_ID`, …) and `AWS_CONFIG_FILE` in the person's shell still win over the
  profile; the tool says so in a fixed sentence because the engine cannot see that shell.
- The shared cloud repository gains `receiveCloudGrantKey` (relay `use-grant`, signed like the other grant
  calls); a sub WebView may not call it.
- Removing a profile, waking the engine from `aws-credential`, and signing installer calls are not here.
