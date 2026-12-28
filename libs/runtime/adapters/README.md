# runtime/adapters — the runtime adapter family

**The runtime's own ports, one package per process the runtime runs in.** The engine (`@chatic/runtime`)
borrows a socket, a sign-in location and a foreground signal from the platform, and stores and a cache through
the storage and db families. Each package here holds what is true of one process and hands it on as the adapters
an app's runtime declaration plugs in
([ADR-0375](../../../docs/adr/0375-platform-implementations-live-in-libs-as-families-of-one-port.md)).

## Ports

`RuntimePorts` in [`@chatic/ports`](../../contracts/ports/README.md) (`libs/contracts/ports/src/runtime.ts`):
`transport` · `auth` · `foreground` are implemented here; `storage` and `db` come from
[`libs/storage/`](../../storage/README.md) and [`libs/db/`](../../db/README.md), assembled here.

## Implementations

| Package                                                | Folder        | Runs                                                         | Platform |
| ------------------------------------------------------ | ------------- | ------------------------------------------------------------ | -------- |
| [`@chatic/runtime-web`](./web/README.md)               | `web/`        | a browser-only page                                          | web      |
| [`@chatic/runtime-hybrid-web`](./hybrid-web/README.md) | `hybrid-web/` | a page that also runs inside a shell; re-exports the web one | web      |
| [`@chatic/runtime-mobile`](./mobile/README.md)         | `mobile/`     | React Native's JS process                                    | mobile   |
| [`@chatic/runtime-node`](./node/README.md)             | `node/`       | a Node process (the CLI, a local MCP server)                 | node     |

All are `layer:adapter` and `formfactor:any`.

## Contract suite

None yet. The fakes a test plays the platform with are `fakeTransportPorts` in `@chatic/transport/testing/platform`
and `fakeAuthPorts` in `@chatic/auth/testing/platform`; `src/modules/presets.test.ts` in `@chatic/runtime`
boots the engine on them.
