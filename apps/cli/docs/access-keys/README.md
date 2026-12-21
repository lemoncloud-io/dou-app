# Cloud access keys for AWS

A cloud owner issues an access key (a grant) to a member, or to themselves, in the DoU app. The app never receives the AWS key behind it. The engine does: an agent calls `cloud_grant_use`, the engine receives a one-hour AWS key from the relay, keeps it in memory and writes an AWS profile `dou-<stage>-<cloudId>` whose `credential_process` asks the engine again. AWS commands and `dou mini-app deploy` then run with `AWS_PROFILE=dou-<stage>-<cloudId>` ([ADR-0440](../../../../docs/adr/0440-the-dou-engine-holds-cloud-access-keys-and-hands-them-to-aws-through-credential-process.md)).

```mermaid
flowchart LR
  C["Claude"] -->|"cloud_grants_list<br/>cloud_grant_use"| E["dou serve<br/>(key store in memory)"]
  E -->|"signed relay calls"| R["relay /clouds/:id/grants · use-grant"]
  E -->|"two lines"| F["~/.aws/config<br/>[profile dou-&lt;cloudId&gt;]"]
  A["aws CLI · SDK · dou mini-app deploy"] -->|"credential_process"| K["dou aws-credential"]
  K -->|"dou/aws-credential on mcp.sock"| E
```

The code is `src/aws/` (`seal.ts`, `grantKeys.ts`, `awsConfig.ts`), `src/mcp/cloudGrantTools.ts` and `src/commands/awsCredential.ts`. The relay calls go through the runtime's cloud repository, the same signed path the app uses (`fetchCloudCatalog`, `fetchCloudGrants`); the tools never call HTTP themselves.

## MCP tools

| Tool                | Does                                                                                                                                                                                                                                                                            | Tier needed | Claude Code rule |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------- |
| `cloud_grants_list` | `{ cloudId? }`. Without it, every cloud of the account (`fetchCloudCatalog({ limit: -1, joined: 1 })`, the relay itself left out); per cloud `fetchCloudGrants(id, { mine: true })`. Answers `{ clouds [{ cloudId, name, enabled, grants }], hint }`                            | read        | allow            |
| `cloud_grant_use`   | `{ cloudId, grantId? }`. Without `grantId`, the one `active` grant of mine; none is `no_grant`, several is `choose_grant` with their ids and names. Receives the key, writes the profile, answers `{ profile, region, expiresAt, refresh: "auto", shell, canCreateApps, apps }` | write       | ask              |

- A grant row is `{ id, name, kind, status, expiresAt, usedAt, canCreateApps, apps [{ app, perms }] }`. Times are ISO strings or `null` (no end, not used yet). `canCreateApps` and `apps` are what the relay sent, `false` and `[]` when it sent none; the engine fills in nothing, so an agent can tell before asking for a key whether it may work on an app or create one.
- A cloud whose list fails carries `error` (the tool error code) instead of `enabled` and `grants`; the others are still listed.
- No result carries a key value, the sealed box or another person's id. `expiresAt` in the `cloud_grant_use` answer is this key's end, not the grant's. `canCreateApps` and `apps` there are the grant's values when the key was received; an owner's later change applies to the installer at once, so they may be out of date.
- `shell` is a fixed sentence: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_SESSION_TOKEN` in a shell override any profile. The engine runs under launchd or another terminal and cannot see the agent's shell, so it says so instead of checking.
- `cloud_grant_use` has no write rate limit of its own; the relay counts key requests per grant. `dou connect claude` puts it under `permissions.ask`, so Claude Code asks every time.
- Errors: `tier_off`, `tier_read_only`, `bad_params`, `no_grant`, `choose_grant`, `grant_ended` (revoked or expired), `grant_disabled`, `rate_limited`, `aws_failed`, `seal_failed`, `profile_conflict`, `signed_out`, and `http_<status>` for other relay answers. Known codes carry a fixed sentence, never the server's text.
- `MCP_INSTRUCTIONS` tells the agent the order (list, use, then AWS with the profile) and what `apps` and `canCreateApps` mean.

## The key store

`createGrantKeys` keeps one key per cloud in the engine's memory: `{ grantId, region, expiresAt, key }`. Nothing of it is written to a file, a setting or a log.

| Case                  | Rule                                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| receiving             | a fresh P-256 key pair, `use-grant` with `{ grantId, seal$, seconds: 3600 }`, open the box, keep the key                                                                 |
| refreshing            | a key with less than 5 minutes left is received again; 5 minutes or more is answered from memory                                                                         |
| two questions at once | for the same cloud and grant they wait on one request                                                                                                                    |
| another grant         | a question for another grant of the same cloud drops the kept key                                                                                                        |
| the engine restarts   | the store is empty; the next question carries `--grant`, so the same grant gives a new key                                                                               |
| a failed request      | the kept key stays. On `rate_limited` a key that still lives is answered; any other failure, a revoked grant included, is passed on. The engine does not retry by itself |

### Opening the sealed key (`seal v1`)

The relay returns the key sealed to the public key the engine sent: ECDH P-256, HKDF-SHA-256 (`info` `dou-seal/v1`, salt the two raw public points), AES-256-GCM. The additional data binds the cloud id the engine asked for, the grant id and kind from the answer, and this key's end time, so a box for another cloud or another grant does not open. `seal.ts` uses `node:crypto` alone. A box with another `v` or `alg`, a bad length, a failed tag or a plaintext without `accessKeyId`, `secretAccessKey` and `sessionToken` is `seal_failed`, and nothing of it is kept. The private key lives only for one request. `src/aws/testing/sealVector.ts` holds the shared test vector, whose keys come from public labels, and `seal.test.ts` checks it.

## The AWS profile

| Item     | Rule                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| file     | `~/.aws/config` of the engine's home. `AWS_CONFIG_FILE` is not read, since the engine's environment is not the shell's; a shell that sets it does not see the profile                                                                                                                                                                                                                                    |
| new file | the `.aws` folder `0700`, the file `0600`                                                                                                                                                                                                                                                                                                                                                                |
| name     | `dou-<stage>-<cloudId>`, `<stage>` being `dev` or `prod`, so the dev and prod engines of one cloud never share a section (`dou-dev-1000001`)                                                                                                                                                                                                                                                             |
| section  | `[profile dou-<stage>-<cloudId>]` with `region = <region>` and `credential_process = <dou> aws-credential --cloud <cloudId> --grant <grantId> --profile <dir>` (`--dev` for dev). `<dou>` is the program `dou connect claude` registers; a word with anything but letters, digits and `_./:@%+=,-` is single-quoted (double-quoted when it holds a `'`), since AWS SDKs may run the line through a shell |
| ours     | the section's `credential_process` runs `aws-credential` with `--cloud <cloudId>`, this engine's `--profile <dir>`, and `--dev` exactly when this engine is dev, so another DoU profile or stage never takes over the section. Then only those two lines change; every other byte of the file, line ends (`\n` or `\r\n`) and mode stay                                                                  |
| not ours | nothing is written: `profile_conflict`, naming the profile and saying to remove or rename that section. A `[dou-<stage>-<cloudId>]` section in `~/.aws/credentials`, which would shadow the profile, is the same; that file is only read                                                                                                                                                                 |
| writing  | a temporary file in the same folder, then `rename` (onto the target of a symlinked config, so the link stays); writes in one engine wait for each other                                                                                                                                                                                                                                                  |
| order    | `cloud_grant_use` checks for a conflict before it asks the relay for a key, so a refused profile spends no key request                                                                                                                                                                                                                                                                                   |
| removing | not done. A revoked grant leaves the profile, and `aws-credential` says the key was revoked                                                                                                                                                                                                                                                                                                              |

`dou mini-app deploy` reads such a profile with its own `credential_process` runner (`src/deploy/awsProfile.ts`); `deployProfile.test.ts` writes a profile here and loads it there, quoted paths included.

## `dou aws-credential`

```sh
dou aws-credential --cloud <cloudId> --grant <grantId> [--profile <dir>] [--dev]
```

The `credential_process` program. `src/main.ts` sends it straight to `src/commands/awsCredential.ts`, before anything else of the CLI is evaluated (a help flag or a wrong option goes through the full command line for its usage message, with the same exit code 2): it connects to `<dir>/mcp.sock`, sends one JSON-RPC line `dou/aws-credential { cloudId, grantId }`, skips any channel notice, and reads the answer with id 1. It never wakes or starts the engine.

On success stdout is one line and nothing else:

```json
{
    "Version": 1,
    "AccessKeyId": "<access-key-id>",
    "SecretAccessKey": "<secret-access-key>",
    "SessionToken": "<session-token>",
    "Expiration": "2027-01-15T08:00:00.000Z"
}
```

| Case                                   | Exit | stderr                                                                                                                    |
| -------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------- |
| a key                                  | 0    | nothing                                                                                                                   |
| a wrong or missing argument            | 2    | what is wrong and the usage                                                                                               |
| no engine (no socket)                  | 1    | `DoU is not running for <dir>. Run: dou start`                                                                            |
| a socket that refuses                  | 1    | `cannot reach the DoU MCP server of <dir>: <reason>. Run: dou start`                                                      |
| agent access is off for the profile    | 1    | `Agent access is off for this DoU profile, so it gives no AWS keys.`                                                      |
| a grant the AWS profile does not name  | 1    | `This DoU profile gives AWS keys only for the access key its AWS profile names. To use another one, run cloud_grant_use.` |
| signed out                             | 1    | `Sign in again: dou login`                                                                                                |
| the grant was revoked or expired       | 1    | `This DoU access key was revoked or expired. Ask the cloud's owner for a new one.`                                        |
| access keys are off for the cloud      | 1    | `Access keys are turned off for this cloud.`                                                                              |
| too many requests and no live key left | 1    | `Too many key requests. Try again later.`                                                                                 |
| AWS issued no key                      | 1    | `AWS did not issue a key. Try again.`                                                                                     |
| the box did not open                   | 1    | `The key could not be opened.`                                                                                            |
| an engine without the method           | 1    | `This DoU engine cannot give AWS keys yet. Update DoU, then run: dou start`                                               |
| no answer in 30 s                      | 1    | `DoU did not answer in time. Try again.`                                                                                  |

stderr is one line, at most 300 characters, and never a key value or a response body. The engine method answers JSON-RPC error `-32000` with the sentence above and the code in `data.code`.

## Limits

- **Same-user callers.** `mcp.sock` is mode `0600`, but any program of the same user may ask `dou/aws-credential`. The engine answers only for the grant that this DoU profile's own `dou-<stage>-<cloudId>` section names, so a grant never passed through `cloud_grant_use` gets `grant_not_in_profile` and no relay call; tier `off` refuses everything. A program of the same user can still get a key for the grant already in the profile, which lasts an hour; a revoked grant gives no next key.
- **Pass-through to the deploy.** When the `credential_process` fails, `dou mini-app deploy` shows the last line it wrote to stderr after the exit code, so a revoked grant reads as revoked ([docs/deploy](../deploy/README.md)).
- **Windows** uses the named pipe for the socket; file modes and quoting there have not been checked.
- **Out of scope:** removing a profile, waking the engine from `aws-credential`, and signing installer calls (`dou mini-app deploy` does that with the profile, [docs/deploy](../deploy/README.md)).
