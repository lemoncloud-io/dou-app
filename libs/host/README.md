# host — the `host/*` family

**The host ports, one package per place a page or a process can run.** A feature asks the host for what only
the platform can do — open a link, pick a photo, copy an image, sign in with a provider, show a badge — as
`runtime.<port>`, or `runtime.ports().<port>` for a port added later, and never asks which host it is on. Each package here fills the same contract its own way, and
the app's runtime declaration picks one
([ADR-0375](../../docs/adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md)).

## Ports

`HostPorts` in [`@chatic/ports`](../contracts/ports/README.md) (`libs/contracts/ports/src/host/`): `checkout` ·
`media` · `files` · `links` · `appShell` · `signIn` · `diagnostics` · `push`. The list itself is
`HOST_PORT_NAMES` in `@chatic/runtime/api`, and a type check fails when it and `HostPortName` disagree. A member a
host cannot do is `null` there; `checkout.kind` is `'none'`.

## Implementations

| Package                                                           | Folder               | Runs                                                     | Platform |
| ----------------------------------------------------------------- | -------------------- | -------------------------------------------------------- | -------- |
| [`@chatic/host-web-browser`](./web/browser/README.md)             | `web/browser/`       | in a browser tab with no shell; also the web checkout    | web      |
| [`@chatic/host-web-mobile-shell`](./web/mobile-shell/README.md)   | `web/mobile-shell/`  | in the page inside the phone app; asks the shell         | web      |
| [`@chatic/host-web-desktop-shell`](./web/desktop-shell/README.md) | `web/desktop-shell/` | in the page inside the desktop app; asks the shell       | web      |
| [`@chatic/host-node`](./node/README.md)                           | `node/`              | in a Node process; most members `null`                   | node     |
| [`@chatic/host-mobile`](./mobile/README.md)                       | `mobile/`            | the shell end in the React Native app, behind the bridge | mobile   |
| [`@chatic/host-desktop`](./desktop/README.md)                     | `desktop/`           | the shell end in the Electron main process               | desktop  |

All are `layer:adapter` and `formfactor:any`. The three `web/*` packages are what a page publishes; the shell
ends answer the bridge messages those pages send, so their contract is the message vocabulary in
[`@chatic/bridge-messages`](../foundation/bridge-messages/README.md). `@chatic/runtime-hybrid-web` picks
between the `web/*` packages when a page learns which host it is in.

## Contract suite

`runHostPortsContract` in `@chatic/runtime/testing` (re-exported by `@chatic/runtime-react/testing`): every port
present, no member `undefined`, a known `kind`, `os` only on a shell, a known checkout kind. It runs in
`node/src/hostPorts.test.ts`, in the runtime's own test of its `browserHostPorts` fixture, and in the apps' declaration tests
for each host they publish (`apps/web/src/config/webBrowser.test.ts`, `webHybrid.test.ts`,
`apps/desktop-web/src/config/desktop-web.spec.ts`).
