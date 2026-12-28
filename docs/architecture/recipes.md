# Recipes

Each recipe is one generator command, then the calls the generator cannot make. Decide where the code goes first:
[placement](./placement.md). The generators live in `tools/generators`; each one writes the code, tests and registry
entries the new piece needs. The adapter, feature and app generators make a project tagged on all three axes and run
`nx sync`; the port and runtime-module generators edit existing projects. Docs are left to you. Pass `--dry-run` to
see the files first.

## Add a port

```bash
npx nx g @chatic/tools:port <name>
```

`<name>` is camelCase, as features read it (`runtime.ports().<name>`; only the older ports are also `runtime.<name>`). The port starts as `{ readonly kind }` with a stub on every host and a contract suite that checks only the kind.
Then:

- Give the port its methods in `libs/contracts/ports/src/host/<name>.ts`, and each stub a real body.
- Add the cases that define the port to `<NAME>_PORT_CONTRACT_CASES` in the runtime's `testing/<name>PortContract.ts`,
  and run `describe<Name>Contract` from every family that implements it.
- If the port crosses the bridge, add its messages as [`bridge-messages`](../../libs/foundation/bridge-messages/README.md)
  says. The `host-port-kind` lint rule reads its ports from `HOST_PORT_NAMES`, so it needs no edit.
- Add the port to the docs that list host ports by name: `libs/contracts/ports/README.md`, `libs/host/README.md`,
  `libs/runtime/core/README.md` and `libs/runtime/core/docs/`. The phone's shell is not edited by the generator.

## Add an adapter

```bash
npx nx g @chatic/tools:adapter <name> --family=<storage|host|checkout|push|runtime> --platform=<web|mobile|desktop|node|any>
```

Add `--layer=foundation` only when a core package must import the adapter (the family README says which). A db
adapter starts from a copy of `libs/db/memory`; the generator refuses `db`. Then:

- Fill in the skeleton. Storage and host packages get a test that runs the family's contract suite: make it pass.
  Checkout, push and runtime have no suite yet, so their test only checks the package; write the behaviour's tests.
- Add the package to the family README's table, and to the app that declares it in `src/config`.

## Add a runtime module

```bash
npx nx g @chatic/tools:runtime-module <name>
```

`<name>` is camelCase; the value becomes `<name>Module()`. The module starts with no ports and needs `session`. Then:

- Set the ports it needs and the modules it needs in `engine/modules.ts`, and what it adds to the runtime.
- Decide which presets carry it. The generator adds it to `allModules` only, and to the `presets.test.ts` lists that
  name every module.
- Describe it in the row the generator added to `libs/runtime/core/docs/declare/modules.md`, and update the presets
  table there.

## Add a feature

```bash
npx nx g @chatic/tools:feature <name>
```

This makes `libs/features/<name>` for logic that does not depend on a screen, and an empty page in both web and
desktop-web. Then:

- Keep state, rules and repository calls in the library; keep markup in the pages.
- Route the pages: web's and desktop-web's routers are not edited by the generator.
- Describe the feature in `apps/web/docs/feature/<name>/README.md`.

## Add an app

```bash
npx nx g @chatic/tools:app <name>
```

This makes a headless Node app whose `src/config/runtime.ts` declares the runtime and starts it, and whose
`src/config/env.ts` lists the env keys it reads. Then:

- Swap the memory adapters for the ones the app ships with, and its modules for the preset it needs.
- Give it build and serve targets.
- When it ships env files, add it to `APPS` in `scripts/env-keys.js` so `check:env` holds its keys to the other apps'.
- A web or mobile app is still made by hand: copy `apps/web/src/config` or `apps/desktop-web/src/config`.
