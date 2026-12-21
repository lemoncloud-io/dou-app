# Mini app deploy

`dou mini-app deploy` puts a built mini app on the shared site of a DoU cloud, and the MCP tool `mini_app_deploy` runs the same code for an agent, so a button in DoU Studio and a request to Claude take one path ([ADR-0435](../../../../docs/adr/0435-the-dou-engine-deploys-a-mini-app-to-its-cloud-with-the-access-key.md)). The code is `src/deploy/`; it needs no DoU session and no AWS CLI.

```sh
dou mini-app pack <site folder>
dou mini-app deploy <site folder> --project <name> --aws-profile <profile> [--stage dev|prod] [--region <region>] [--replace] [--resume <receipt.json>]
```

The site folder is the build output that holds `index.html` (for example `dist`). `dou` does not run the build.

## Steps

| Step        | What happens                                                                                                                                                                                                                                                                                                                                                   | Stops with (exit code)                                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| input       | the folder has a regular `index.html`; the project name is 2 to 39 of `a-z`, `0-9`, `-` and starts with a letter; the stage is `dev` or `prod` (default `dev`; `prod` only when named); a profile is given (`--aws-profile`, else `AWS_PROFILE`). Nothing is read from AWS yet                                                                                 | `bad-input`, `no-index`, `project-required` (with a suggested name), `bad-project`, `profile-required` (2)               |
| pack        | the folder is zipped as the deploy will send it, before any key is read: see [Packing](#packing)                                                                                                                                                                                                                                                               | `too-many-files`, `artifact-too-large`, `absolute-paths`, `request-too-large` (2)                                        |
| credentials | the profile's `credential_process` in the AWS config (`AWS_CONFIG_FILE`, else `~/.aws/config`) runs without a shell, for at most 35 s, and must print `Version: 1` keys. When it fails, the message ends with the last line it wrote to stderr: one line, at most 300 characters, an access key id or a long mixed-case run with digits replaced by `[hidden]` | `no-profile`, `not-a-grant-profile`, `credential-process-failed`, `credentials-expired` (1)                              |
| find        | signed STS `GetCallerIdentity`, then the one API named `<stage>-eureka-deploy-api` in the region, then the one CloudFront distribution in front of a `*-sites` bucket tagged `deploy-managed=true`                                                                                                                                                             | `credentials-rejected`, `forbidden`, `tool-failed`, `no-installer`, `many-installers`, `no-site`, `many-sites` (1)       |
| check       | the installer lists every tool the deploy calls, and `lemon.deploy.resolve-names@1` answers the project's folder                                                                                                                                                                                                                                               | `installer-tool-missing`, `forbidden`, `tool-failed` (1)                                                                 |
| upload      | `resolve-names`, a name check on the folder address, `begin`, `aws.s3.sync-archive@1` (keeps files of an earlier deploy), `aws.s3.put-object@1` for `index.html` with `no-store`, `aws.cloudfront.create-invalidation@1`, unsigned GETs until the address serves the new files, `end`                                                                          | `name-taken` (2), `locked`, `site-refused`, `invalidation-timeout`, … (1), `unknown-outcome`, `invalidation-running` (3) |

Every call to AWS and the installer is signed with SigV4; only the GETs of the public site address are not. The installer refuses unsigned calls itself, so changing this code does not open it. The tool names and the installer name are the installer's contract and stay as they are.

One run is limited to 100 s from its start, so it ends inside an agent's tool time limit. The wait for the address is at most 60 s of that.

## Packing

- Dot files and folders are never packed, at any depth, except `.well-known/`; neither are key files (`*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa` and the like). Symlinks are not followed.
- At most 500 files and 128,000,000 bytes before zipping.
- `src` and `href` values in `.html` files that start with one `/` are made relative to the page, because the site is served from a folder (`/<deployId>/<stage>/<region>/`). A `.js`, `.mjs` or `.css` file that names a site asset from the root stops the deploy (`absolute-paths`): set the build's base path to `./` (Vite `base: './'`).
- **Request limit.** The installer takes at most 4,000,000 bytes in one request. The zip and `index.html` each travel in one request, so either over that limit stops the deploy before any key is read (`request-too-large`). `dou mini-app pack` and `mini_app_pack` print the sizes and the limit without credentials, so an author can check a build first. The installer is the only place that enforces the limit; the file and byte limits above are this command's own.

## Results and receipts

stdout gets one JSON line: `{ status: "completed", url, deployId, receipt, project, stage, region, profile, files, bytes, zipBytes }`. A stop prints what is wrong and what to do on stderr, and its last line is `failed: <stage> <reason>`. The exit code is 2 for a wrong input (nothing was called), 1 for a planned stop (an open round was closed as aborted) and 3 when the outcome is unknown.

Each run writes `.dou-deploy/run-<UTC stamp>/receipt.json` in the parent of the site folder (mode 0600), before and after every installer call: the project, stage, region, account, profile name, the zip's hash and size, the shared-site folder, every step with its HTTP status and time, and the final status. It holds no keys. A run that ended 3 with a known round can be resumed once with `--resume <receipt.json>` and the same folder, project, stage, region and access key; the receipt must be one under that `.dou-deploy/` folder; a later run of the same folder, project, stage and account does not count its own earlier upload as a name clash.

## Credentials

Only a `credential_process` profile is used: the form an access key a cloud owner issued for that cloud takes in the AWS config. Environment keys (`AWS_ACCESS_KEY_ID`, …) and profiles with stored keys are not read. A profile without `credential_process` stops with `not-a-grant-profile`.

The MCP tool `cloud_grant_use` writes such a profile, `dou-<stage>-<cloudId>`, whose process is `dou aws-credential` ([docs/access-keys](../access-keys/README.md)). That tool writes `~/.aws/config` of the engine's home, while the deploy reads `AWS_CONFIG_FILE` first: a shell that sets it does not see the profile. The deploy still takes any `credential_process` profile; it does not check that the process gives a DoU access key.

## MCP tools

| Tool              | Does                                                                                                         | Tier needed | Claude Code rule |
| ----------------- | ------------------------------------------------------------------------------------------------------------ | ----------- | ---------------- |
| `mini_app_pack`   | `dou mini-app pack` (`folder`)                                                                               | read        | allow            |
| `mini_app_deploy` | `dou mini-app deploy` (`folder`, `project`, `awsProfile`, `stage` (required), `region`, `replace`, `resume`) | write       | ask              |

Both tools take `folder` as an absolute path, since the engine's working folder is not the author's. A stop is the tool error named after its reason with `-` turned into `_` (`name_taken`, `request_too_large`), and its text says what to do next. `mini_app_deploy` publishes to a public address, so `dou connect claude` puts it under `permissions.ask` and Claude Code asks every time.

## Not here

- Building the project. The author's own build makes the site folder.
- Deleting a deploy, and a sub-domain per mini app; both belong to the installer and its site.
- The keys themselves: issuing them is the cloud owner's.
