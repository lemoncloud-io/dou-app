# @chatic/cli

**DoU in a Node process, with no screen.** It boots [`@chatic/runtime-node`](../../libs/runtime/adapters/node/README.md) on a profile folder, signs in by device pairing and keeps the session and sockets alive. It is the runtime behind the desktop harness and, later, the MCP server.

Tags: `layer:app` · `platform:node` · `formfactor:any`.

```sh
yarn nx build cli
node dist/apps/cli/main.mjs --profile <dir> <command>
```

| Command                                                                        | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `login [--method pair] [--json]`                                               | signs in. In a terminal it lists the methods (another device's approval now; phone code and Google later), draws the pairing code as a QR on stderr and waits. Without a terminal it takes `--method` (default `pair`) and needs no input, so an agent can run it; the person still approves on another device. `--json` prints `{"event":"code","code","expiresAt"}`, then `{"event":"done","target"}` or `{"event":"ended","phase"}`. Exits 0 when signed in, 1 when the pairing ends otherwise, 2 for a method that is not available |
| `rooms [--tier t] [--allow ids] [--write ids] [--per-minute n] [--per-hour n]` | with no option prints `{settings, place}`. Otherwise writes `<dir>/settings.json` (mode 0600, atomically): `--allow` replaces the readable rooms and records the current cloud and place as `scope`, `--write` sets the rooms a write may go to (a subset of `--allow`). A change that widens what the agent may do (a higher tier, a new room, a new write room, a higher limit) needs a terminal and a yes; without one it exits 1 and writes nothing. Narrowing needs neither                                                        |
| `pair`                                                                         | requests a device pairing, prints `pairing code: <code>`, waits for an approval on another device, then prints `{"paired":true,"target":…}`. Exits 1 when denied, expired, lost or failed                                                                                                                                                                                                                                                                                                                                               |
| `whoami`                                                                       | prints `{signedIn, userId, delegatorId, activeServer}` as one JSON line                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `clouds`                                                                       | prints `{active, clouds:[{cloudId, name}]}` for the clouds the pairing entered                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `sites`                                                                        | prints `{cloudId, active, selected, sites:[{siteId, name}]}` for the places of the active cloud, after refreshing them over the cloud socket (waits up to 30 s for it). `active` is the place the session token names, `selected` the place chosen in this profile. Exits 1 when no cloud is active, it does not connect or the fetch fails                                                                                                                                                                                             |
| `serve`                                                                        | keeps the session and sockets, serves MCP on `<dir>/mcp.sock` ([docs/mcp](./docs/mcp/README.md)), re-checks paired clouds every `PAIRED_CLOUD_CHECK_INTERVAL_MS`, exits 0 on SIGINT or SIGTERM                                                                                                                                                                                                                                                                                                                                          |
| `serve --site <id>`                                                            | the same, after switching the session to place `<id>` (`auth.switch`) and waiting up to 10 s for the token to name it, before MCP starts. Prints `place switch to <id> failed: …` and exits 1 when the switch fails or does not land. The choice is kept in the profile, so a later `serve` without `--site` stays there                                                                                                                                                                                                                |

## Names

The app is `apps/cli` (`@chatic/cli`, Nx project `cli`) and its executable is `dou`, the command people type. The runtime name and the User-Agent it sends stay `dou-cli`, so servers see no change.

## Sidecar

`--parent-pipe` makes dou exit when its standard input closes: a parent that starts it with a pipe on stdin and keeps the write end open (the desktop shell does) ends it by dying, so no orphan keeps `mcp.sock`. `yarn nx run cli:build-sidecar` bundles the CLI again as CommonJS (a Node 22 single executable cannot load an ES module main) and turns that into a Node single executable named `dou-<target triple>` in `apps/desktop-tauri/src-tauri/binaries` (override with a folder argument). It needs a Node build with single-executable support (the official builds; Homebrew's lacks it), `rustc` for the triple, and fetches `postject` through `npx` on first use. On macOS it re-signs ad hoc.

## Push

`serve` receives FCM for the shell when `VITE_FCM_API_KEY`, `VITE_FCM_PROJECT_ID`, `VITE_FCM_SENDER_ID`, `VITE_FCM_APP_ID` and `VITE_FCM_PACKAGE` all have a value. Each comes from the runtime environment (or `--env-file`) first, then from the bundle: `yarn nx build cli` and `build-sidecar` bake the five in when the build environment has all of them, and bake nothing otherwise. It runs [`@chatic/push-desktop`](../../libs/push/desktop/README.md) with a Node host: credentials in `<dir>/node/fcm.json`, and a 30 s timer that reconnects when a tick comes more than 60 s late (the machine slept). It forwards over `shell.sock`:

| Method         | Params                                             | Sent                                                                                                                                        |
| -------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `push_token`   | `{token}`, `null` when FCM is not configured       | at start when not configured, then on every new token; retried every 2 s up to 30 tries until the shell answers, a newer token replacing it |
| `push_message` | `{title?, body?, deeplink?, data}` (one `FcmPush`) | on each push; dropped when the shell does not answer                                                                                        |

The log (stderr) carries the token length and error codes, never a value. Both builds inline the `.proto` files that `@liamcottle/push-receiver` loads from its own folder (`scripts/bundle-options.cjs`): neither an ES module bundle nor a single executable has that folder.

## Profile

`--profile <dir>` is one instance. Without it the profile follows the stage: `~/.dou/prod`, or `~/.dou/dev` with `--dev`. The first boot writes the stage to `<dir>/stage` and creates the folder with mode 0700; a profile of the other stage is refused (`<dir> is a prod profile; add --dev, or use another --profile`). The Node session files live in `<dir>/node` ([`storageFile`](../../libs/storage/file/README.md)).

The endpoints come from `VITE_*` variables, in this order: `--env-file <file>`, then the process environment, then the preset the build baked for the stage. The bundle step bakes presets from the env files named by `DOU_PRESET_PROD_ENV_FILE` and `DOU_PRESET_DEV_ENV_FILE`, keeping only the public endpoint keys (`PRESET_KEYS` in `scripts/bundle-options.cjs`); `VITE_DEBUG_CODE` and every other key are dropped. A public build names only the prod file, and `--dev` there exits with `This build has no dev preset. Use --env-file.` A build with no presets at all behaves as before: run outside the desktop shell, it needs `--env-file`, or `pair` fails with a bare `pairing failed`. `VITE_ENV` is `dev` when nothing sets it.

## Code layout

- `src/cli.ts` parses arguments and runs a command against a booted runtime (`runCli`, with `boot` injected so tests use a fake).
- `src/boot.ts` declares the runtime (`headlessModules`, file storage, memory cache).
- `src/mcp/` is MCP only: `server.ts` (protocol), `socket.ts` (`mcp.sock`), `shellLink.ts` + `harnessTools.ts` (`shell.sock`), `serveMcp.ts` (wiring).
- `src/settings/` reads and writes `settings.json` for both the MCP gate and `dou rooms`, and applies the `scope` against the session's place. Nothing outside `src/mcp/` imports it except `main.ts`.
- `src/sites.ts` lists the active cloud's places and switches the session to one; `sites`, `serve --site` and the `dou/sites` MCP method share it.
- `src/stage/` bakes and picks the endpoint presets; `src/tty/` holds the terminal prompt and the QR drawing (`qrcode-generator`).
- `src/commands/` holds one file per command. Code that MCP and the human CLI will share (boot, sign-in, tool execution) stays outside any MCP-only file.
- `src/push/` is push only: `sidecarPush.ts` (FCM config, forwarding to the shell) and `nodeHost.ts` (the Node `PushHost`). It takes the shell call as an argument, so it imports nothing from `src/mcp/`.
- `ServeHooks.onReady(booted, profile, env)` in `src/commands/serve.ts` is where `main.ts` starts the MCP server and push; it may return a function that `serve` calls on shutdown. `env` is the map the boot read (the process environment, under `--env-file` values).

## Limits

- Nothing approves a pairing here: approve the code from the web or the mobile app.
- The cache is memory only; there is no persistent db yet.
- One process per profile: `storage.file` overwrites when two processes share a folder.
- `serve` and `sites` start the session and the socket slots; `Booted.stop` ends them, and the other commands start neither. `sites` writes the profile's session like `serve` does, so do not run it beside a `serve` on the same profile; ask the running one with `dou/sites` instead.
- A place switch keeps the cloud: dou still enters only the cloud its pairing was approved for.
