# @chatic/design-system-components

The UI pieces that behave the same on every form factor. `apps/web` (mobile) and `apps/desktop-web`
(desktop) both import this package. The form-factor sets sit beside it, in
[`mobile`](./mobile/README.md) and [`desktop`](./desktop/README.md), the same way
[`@chatic/design-system-tokens`](../tokens/README.md) holds the shared values above its mobile and desktop layers.

| Tags                                       | Depends on |
| ------------------------------------------ | ---------- |
| `layer:ui` `platform:web` `formfactor:any` | `react`    |

## Layout

`hooks(1)`. `src/index.ts` re-exports the groups. The hook notes are in [`docs/hooks`](./docs/hooks/README.md).

## Rules

- Behaviour only: no markup, no class names, no copy, nothing from `@chatic/runtime*` or `@chatic/host-*`.
  A piece that renders, or reads app data, goes to a form-factor package or stays in the app.
- `formfactor:any`, so lint refuses an import from `-mobile` or `-desktop` here. The nested `mobile/` and
  `desktop/` folders are separate projects; this project's jest, lint and typecheck look at `src/` only.
- Differences between the apps are options with the old value passed by each caller, not two copies.

## Verify

```bash
npx nx run-many -t lint,typecheck,test -p @chatic/design-system-components
```
