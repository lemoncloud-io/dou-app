# ADR-0411: The Electron desktop hands its session to an engine it starts

> Status: Accepted · Decided: 2026-12-09 · Decision 8 amended by [ADR-0436](./0436-the-electron-desktop-runs-its-engine-on-windows-in-the-dev-app-first.md): Windows production activation requires upgrade verification · Builds on: [ADR-0400](./0400-the-tauri-app-is-one-desktop-app-whose-engine-holds-the-one-session.md), [ADR-0309](./0309-the-phone-shell-may-own-the-session-settled-per-launch.md), [ADR-0363](./0363-a-page-asks-a-shell-whose-runtime-already-holds-the-session.md), [ADR-0293](./0293-session-tokens-live-in-the-device-vault-and-lemon-web-core-keeps-none.md) · Scope: `apps/desktop/`, `apps/desktop-web/`, `apps/cli/`, `libs/runtime/`, `libs/core/session/`

## Context

The Electron desktop app ran the session in its page: the tokens in the device vault (ADR-0293), the rest of the
session (selection, clouds, device id, guest id) in the page's `localStorage`. Nothing outside the window could use
it, so Claude could not reach DoU through MCP as it can through the Tauri app (ADR-0400) and `dou`. Moving the
session anywhere else had one hard condition: an update or a rollback of the app must never sign a person out,
register a new device or lose the clouds they had.

## Decision

1. **The engine is `apps/cli`'s runtime, started by the shell.** The main process forks the bundled engine
   (`engine.mjs`) in an Electron utility process. Its secret store is the shell's device vault, reached over the
   utility process port, so the engine reads the session the page left there and keeps no copy of its own. It
   serves the runtime bridge (`dou/runtime`) and MCP on `userData/engine/mcp.sock`, without push.
2. **The whole session moves into the vault first.** A page in a shell that keeps the session in the vault writes
   the plain session keys to the vault as well (vault first, both written) and marks the move. The engine takes a
   vault only when it can trust it: readable, not reset, moved, and holding a relay token; otherwise it declines
   and the page keeps the session as before. It never signs in as a guest of its own.
3. **The engine starts on the page's first hello, after a backup.** The shell offers `CHATIC_APP_RUNTIME` and starts
   the engine only when the page says `RuntimeHello`, so a page that does not ask keeps the session. Before the
   first start `secrets.bin` is copied once to `secrets.engine-backup.bin`, never overwritten and removed whenever
   the vault is cleared. A declined, failed or unreachable engine leaves the session to the page.
4. **One owner per launch.** While the engine holds the session the shell forwards the page's runtime requests to
   it, and refuses the page's vault reads and writes. A page that reads the vault without a hello is one that runs
   its own runtime: the shell stops the engine first (it flushes) and the session is the page's for the launch. A
   lost engine is restarted at most three times a minute, then the page gets the session. Quitting and the update
   restart wait for the engine to stop.
5. **desktop-web mirrors the engine as apps/web mirrors the phone.** Its declaration's engine is `engine.mirror`; when
   no owner settles it shows the error screen and never boots a second runtime. The runtime contract lets
   `connection.onServerMessage` cross as a stream, which the desktop page's list refreshes need.
6. **A sign-out keeps the device.** The engine's sign-out clears the vault and puts back the device id and the move
   mark; a page that hears it forgets its own copies of the session keys. A later launch the page owns therefore
   shows the sign-out and the same device, never the account that left.
7. **Claude runs the app itself.** The engine registers `/usr/bin/env ELECTRON_RUN_AS_NODE=1 <the app binary>
<Resources/engine/main.mjs> mcp --profile <userData/engine>`, a pipe to the socket, through the tray's Connect
   Claude Code (the same registration as `dou connect claude`) or Copy Claude Code command. Closing the window hides
   it, so MCP answers until Quit.
8. **Engine build switch.** Both channels use `MAIN_VITE_ENGINE_SESSION=on`. Production Windows also requires
   the rollout approval defined in [ADR-0436](./0436-the-electron-desktop-runs-its-engine-on-windows-in-the-dev-app-first.md#release-verification).

## Alternatives

- **Copy the session to the engine.** Two copies of the tokens drift and a refresh in one signs the other out.
- **Let the engine read the page's `localStorage`.** Chromium's storage is not a store another process can share, and
  a rollback would find the page's copy behind the engine's.
- **Start the engine at launch.** A deployed web that does not mirror would then meet an engine holding its session.
- **A separate `dou` install for Claude.** One more install, and a second engine on the same session.
- **Keep `onServerMessage` local and rewrite desktop-web's list refreshes.** A larger change to screens that work, for a
  stream only a subscribing page pays for.

## Consequences

- A person who updates keeps their sign-in, device and clouds; the upgrade check (`apps/desktop/scripts/upgrade-check`)
  proves it for a guest and an account, with the engine on and off.
- The desktop release must give the engine build its server presets; without them the engine declines and the page
  keeps the session.
- An app run from a temporary copy (macOS App Translocation) is not registered with Claude until it is moved to
  Applications.
